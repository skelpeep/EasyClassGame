import { resolveModelConfig } from './settings.js';
import { validateOutboundLlmUrl } from './url-guard.js';

export type MessageContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | MessageContentPart[];
}

export interface TokenUsage {
  promptTokens: number;
  cachedTokens: number;
  cacheWriteTokens: number;
  completionTokens: number;
  reasoningTokens: number;
  estimated: boolean;
}

interface RawUsageShape {
  prompt_tokens?: number;
  completion_tokens?: number;
  prompt_cache_hit_tokens?: number;
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
  prompt_tokens_details?: {
    cached_tokens?: number;
    cached_read_tokens?: number;
    cache_creation_tokens?: number;
  };
  completion_tokens_details?: {
    reasoning_tokens?: number;
  };
}

function extractCachedTokens(usage: RawUsageShape | undefined, promptTokens: number): number {
  if (!usage) return 0;
  const raw =
    usage.prompt_cache_hit_tokens ??
    usage.prompt_tokens_details?.cached_tokens ??
    usage.prompt_tokens_details?.cached_read_tokens ??
    usage.cache_read_input_tokens ??
    0;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(promptTokens, Math.round(n));
}

function extractCacheWriteTokens(usage: RawUsageShape | undefined, promptTokens: number): number {
  if (!usage) return 0;
  const raw =
    usage.cache_creation_input_tokens ??
    usage.prompt_tokens_details?.cache_creation_tokens ??
    0;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(promptTokens, Math.round(n));
}

function extractReasoningTokens(usage: RawUsageShape | undefined, completionTokens: number): number {
  if (!usage) return 0;
  const raw = usage.completion_tokens_details?.reasoning_tokens ?? 0;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(completionTokens, Math.round(n));
}

export interface LLMResult {
  content: string;
  usage: TokenUsage;
  model: string;
  tier: 'main' | 'plan';
}

/**
 * Rough token estimator used only when an OpenAI-compatible provider omits `usage`.
 */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  let cjk = 0;
  let other = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0x4e00 && code <= 0x9fff) cjk++;
    else other++;
  }
  return Math.max(1, Math.ceil(cjk * 0.8 + other / 3.8));
}

function estimateMessagesTokens(messages: ChatMessage[]): number {
  let total = 0;
  for (const m of messages) {
    if (typeof m.content === 'string') {
      total += estimateTokens(m.content);
    } else if (Array.isArray(m.content)) {
      for (const part of m.content) {
        if (part.type === 'text') total += estimateTokens(part.text);
        else if (part.type === 'image_url') total += 512;
      }
    }
  }
  return Math.max(1, total);
}

function messagesContainImages(messages: ChatMessage[]): boolean {
  return messages.some(
    (m) => Array.isArray(m.content) && m.content.some((p) => p.type === 'image_url'),
  );
}

function ensureConfigured(target: 'main' | 'plan' = 'main') {
  const cfg = resolveModelConfig(target);
  if (!cfg.apiKey || !cfg.baseUrl || !cfg.model) {
    throw new Error('管理员尚未配置大模型 API（请管理员在「管理后台 -> 模型与计费设置」中填写 API Key）');
  }
  return cfg;
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 502 || status === 503 || status === 504 || status === 520 || status === 522 || status === 524;
}

async function sleep(ms: number) {
  await new Promise((r) => setTimeout(r, ms));
}

export interface StreamOptions {
  /** Which configured model tier to route to: 'main' (code/edit) or 'plan' (Stage 1 plan/vision). */
  target?: 'main' | 'plan';
  temperature?: number;
  /** Optional max_tokens; omitted when undefined so reasoning models are not prematurely cut off. */
  maxTokens?: number;
  timeoutMs?: number;
  reasoningEffort?: 'low' | 'medium' | 'high' | 'none';
  onStatus?: (message: string) => void;
  /** Optional external abort signal for user-initiated job cancellation. */
  signal?: AbortSignal;
}

function buildFetchSignal(timeoutMs: number, externalSignal?: AbortSignal): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  return externalSignal ? AbortSignal.any([timeoutSignal, externalSignal]) : timeoutSignal;
}

/**
 * Streaming-first OpenAI-compatible chat completion.
 * Using `stream: true` for ALL calls avoids proxy/Cloudflare HTTP 524 TTFB timeouts
 * on reasoning models and provides live thinking heartbeats to the UI.
 */
export async function streamLLM(
  messages: ChatMessage[],
  onDelta: (delta: string, accumulatedLength: number) => void,
  options: StreamOptions = {},
): Promise<LLMResult> {
  const cfg = ensureConfigured(options.target ?? 'main');
  const { apiKey, model, tier } = cfg;
  const baseUrl = await validateOutboundLlmUrl(cfg.baseUrl);
  const hasImages = messagesContainImages(messages);
  const timeoutMs = options.timeoutMs ?? 600000; // 10 minutes
  const maxRetries = 2;

  let lastError: Error | null = null;
  let currentReasoningEffort = options.reasoningEffort;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (options.signal?.aborted) {
      throw new Error('已手动取消本次生成');
    }
    if (attempt > 0) {
      options.onStatus?.(`上游网关繁忙，正在第 ${attempt} 次自动重试...`);
      await sleep(2000 * attempt);
      if (options.signal?.aborted) {
        throw new Error('已手动取消本次生成');
      }
    }

    const buildBody = (includeUsage: boolean, includeReasoning: boolean) => {
      const body: Record<string, unknown> = {
        model,
        messages,
        temperature: options.temperature ?? 0.5,
        stream: true,
      };
      if (options.maxTokens !== undefined) {
        body.max_tokens = options.maxTokens;
      }
      if (includeReasoning && currentReasoningEffort) {
        body.reasoning_effort = currentReasoningEffort;
      }
      if (includeUsage) {
        body.stream_options = { include_usage: true };
      }
      return JSON.stringify(body);
    };

    try {
      let res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: buildBody(true, true),
        redirect: 'error',
        signal: buildFetchSignal(timeoutMs, options.signal),
      });

      // Some OpenAI-compatible gateways reject stream_options or reasoning_effort with 400
      if (!res.ok && res.status === 400) {
        res = await fetch(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: buildBody(false, Boolean(currentReasoningEffort)),
          redirect: 'error',
          signal: buildFetchSignal(timeoutMs, options.signal),
        });
      }
      if (!res.ok && res.status === 400 && currentReasoningEffort) {
        res = await fetch(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: buildBody(false, false),
          redirect: 'error',
          signal: buildFetchSignal(timeoutMs, options.signal),
        });
      }

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        if (
          hasImages &&
          (res.status === 400 || res.status === 422) &&
          /image|vision|multimodal|content.*string|unsupported|expected a string/i.test(errText)
        ) {
          throw new Error(
            `当前策划/识题模型（${model}）暂不支持识别图片。请管理员在「管理后台 -> 模型与计费设置 -> 双模型路由」中为 Stage 1 策划/识题配置支持视觉的多模态模型（如 Gemini 2.5 Flash、Qwen-VL、GPT-4o 等）。`,
          );
        }
        const err = new Error(
          `大模型调用失败 (HTTP ${res.status})${errText ? `: ${errText.slice(0, 200)}` : ''}`,
        );
        if (isRetryableStatus(res.status) && attempt < maxRetries) {
          lastError = err;
          continue;
        }
        throw err;
      }

      const contentType = res.headers.get('content-type') || '';

      // Handle relays that return plain JSON instead of SSE
      if (contentType.includes('application/json')) {
        const json = (await res.json()) as {
          error?: { message?: string };
          choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>;
          usage?: RawUsageShape;
        };
        if (json.error?.message) {
          throw new Error(`大模型返回错误: ${json.error.message}`);
        }
        const rawContent = json.choices?.[0]?.message?.content;
        const content =
          typeof rawContent === 'string'
            ? rawContent
            : Array.isArray(rawContent)
              ? rawContent.map((p) => p?.text ?? '').join('')
              : '';
        if (!content.trim()) {
          throw new Error('大模型返回内容为空，请重试');
        }
        onDelta(content, content.length);
        const hasRealUsage =
          typeof json.usage?.prompt_tokens === 'number' &&
          typeof json.usage?.completion_tokens === 'number';
        const pt = hasRealUsage ? json.usage!.prompt_tokens! : estimateMessagesTokens(messages);
        const ct = hasRealUsage ? json.usage!.completion_tokens! : estimateTokens(content);
        return {
          content,
          model,
          tier,
          usage: {
            promptTokens: pt,
            cachedTokens: hasRealUsage ? extractCachedTokens(json.usage, pt) : 0,
            cacheWriteTokens: hasRealUsage ? extractCacheWriteTokens(json.usage, pt) : 0,
            completionTokens: ct,
            reasoningTokens: hasRealUsage ? extractReasoningTokens(json.usage, ct) : 0,
            estimated: !hasRealUsage,
          },
        };
      }

      if (!res.body) {
        throw new Error('上游未返回流式响应体');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      const startTime = Date.now();
      let lastHeartbeat = startTime;
      let buffer = '';
      let content = '';
      let thinkingChunks = 0;
      let promptTokens: number | null = null;
      let cachedTokens = 0;
      let cacheWriteTokens = 0;
      let completionTokens: number | null = null;
      let reasoningTokens = 0;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const dataStr = line.slice(5).trim();
          if (!dataStr || dataStr === '[DONE]') continue;

          try {
            const parsed = JSON.parse(dataStr) as {
              error?: { message?: string };
              choices?: Array<{
                delta?: {
                  content?: string | Array<{ text?: string }>;
                  reasoning_content?: string;
                };
                message?: { content?: string };
              }>;
              usage?: RawUsageShape;
            };
            if (parsed.error?.message) {
              throw new Error(`大模型返回错误: ${parsed.error.message}`);
            }
            const choice = parsed.choices?.[0];
            const rawDelta = choice?.delta?.content ?? choice?.message?.content;
            const delta =
              typeof rawDelta === 'string'
                ? rawDelta
                : Array.isArray(rawDelta)
                  ? rawDelta.map((p) => p?.text ?? '').join('')
                  : '';

            if (delta) {
              content += delta;
              onDelta(delta, content.length);
            } else {
              thinkingChunks++;
              const now = Date.now();
              if (content.length === 0 && now - lastHeartbeat >= 3000) {
                lastHeartbeat = now;
                const sec = Math.max(1, Math.round((now - startTime) / 1000));
                options.onStatus?.(`AI 正在深度思考中（已思考 ${sec} 秒）...`);
              }
            }

            if (parsed.usage) {
              if (typeof parsed.usage.prompt_tokens === 'number') {
                promptTokens = parsed.usage.prompt_tokens;
              }
              if (typeof parsed.usage.completion_tokens === 'number') {
                completionTokens = parsed.usage.completion_tokens;
              }
              if (promptTokens !== null) {
                const cHit = extractCachedTokens(parsed.usage, promptTokens);
                if (cHit > cachedTokens) cachedTokens = cHit;
                const cWrite = extractCacheWriteTokens(parsed.usage, promptTokens);
                if (cWrite > cacheWriteTokens) cacheWriteTokens = cWrite;
              }
              if (completionTokens !== null) {
                const rTok = extractReasoningTokens(parsed.usage, completionTokens);
                if (rTok > reasoningTokens) reasoningTokens = rTok;
              } else if (typeof parsed.usage.completion_tokens_details?.reasoning_tokens === 'number') {
                const rTok = Math.round(parsed.usage.completion_tokens_details.reasoning_tokens);
                if (rTok > reasoningTokens) reasoningTokens = rTok;
              }
            }
          } catch (err) {
            if (err instanceof Error && err.message.startsWith('大模型返回错误')) {
              throw err;
            }
          }
        }
      }

      if (!content.trim()) {
        // If thinking consumed all completion tokens, retry with lower reasoning effort
        const exhaustedByThinking =
          thinkingChunks > 0 &&
          reasoningTokens > 0 &&
          completionTokens !== null &&
          reasoningTokens >= completionTokens * 0.9;

        const err = new Error(
          exhaustedByThinking
            ? '模型深度思考耗尽了输出长度，未输出正文'
            : '大模型流式输出为空，请重试',
        );

        if (attempt < maxRetries) {
          lastError = err;
          if (exhaustedByThinking && !currentReasoningEffort) {
            currentReasoningEffort = 'none';
            options.onStatus?.('深度思考超长，正在自动切换快速直出模式重试...');
          }
          continue;
        }
        throw err;
      }

      const hasRealUsage = promptTokens !== null && completionTokens !== null;
      const finalPrompt = hasRealUsage ? promptTokens! : estimateMessagesTokens(messages);

      const finalCompletion = hasRealUsage ? completionTokens! : estimateTokens(content);
      return {
        content,
        model,
        tier,
        usage: {
          promptTokens: finalPrompt,
          cachedTokens: hasRealUsage ? Math.min(finalPrompt, cachedTokens) : 0,
          cacheWriteTokens: hasRealUsage ? Math.min(finalPrompt, cacheWriteTokens) : 0,
          completionTokens: finalCompletion,
          reasoningTokens: hasRealUsage ? Math.min(finalCompletion, reasoningTokens) : 0,
          estimated: !hasRealUsage,
        },
      };
    } catch (err) {
      if (options.signal?.aborted) {
        throw new Error('已手动取消本次生成');
      }
      const e = err instanceof Error ? err : new Error(String(err));
      lastError = e;
      const isNetworkOrTimeout =
        e.name === 'TimeoutError' ||
        e.name === 'AbortError' ||
        /fetch failed|ECONNRESET|socket|524|502|503|504/i.test(e.message);
      if (isNetworkOrTimeout && attempt < maxRetries) {
        continue;
      }
      throw e;
    }
  }

  throw lastError ?? new Error('大模型调用失败，请重试');
}

/**
 * Convenience wrapper for JSON/non-incremental calls (Stage 1 plan, Repair).
 * Uses streaming under the hood so relays with short non-stream TTFB limits (HTTP 524)
 * never drop the connection while the model is thinking.
 */
export async function callLLM(
  messages: ChatMessage[],
  options: {
    target?: 'main' | 'plan';
    temperature?: number;
    maxTokens?: number;
    jsonMode?: boolean;
    timeoutMs?: number;
    reasoningEffort?: 'low' | 'medium' | 'high' | 'none';
    onStatus?: (message: string) => void;
    signal?: AbortSignal;
  } = {},
): Promise<LLMResult> {
  return streamLLM(messages, () => {}, {
    target: options.target ?? 'main',
    temperature: options.temperature ?? 0.5,
    maxTokens: options.maxTokens,
    timeoutMs: options.timeoutMs ?? 600000,
    reasoningEffort: options.reasoningEffort,
    onStatus: options.onStatus,
    signal: options.signal,
  });
}

export function extractHtmlFromOutput(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/```(?:html)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  const docIdx = candidate.search(/<!DOCTYPE\s+html/i);
  if (docIdx >= 0) {
    return candidate.slice(docIdx).trim();
  }
  const htmlIdx = candidate.search(/<html/i);
  if (htmlIdx >= 0) {
    return `<!DOCTYPE html>\n${candidate.slice(htmlIdx).trim()}`;
  }
  return candidate;
}

export function extractJsonFromOutput(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return candidate.slice(firstBrace, lastBrace + 1);
  }
  return candidate;
}
