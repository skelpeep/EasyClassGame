import type { GamePlan, GenerationJobSnapshot, GenerationMode } from '@teacher-gen/shared';

export class ApiError extends Error {
  status: number;
  data?: Record<string, unknown>;
  constructor(message: string, status: number, data?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(
      (data.error as string | undefined) || `请求失败 (${res.status})`,
      res.status,
      data,
    );
  }
  return data as T;
}

export interface StreamGenerateCallbacks {
  onStatus?: (data: { stage: string; message: string }) => void;
  onSession?: (data: { gameId: string; shortCode: string; title: string }) => void;
  onPlan?: (data: { plan: GamePlan; mathFixedCount: number }) => void;
  onProgress?: (data: { chars: number }) => void;
  onDone?: (data: {
    gameId: string;
    shortCode: string;
    title: string;
    versionId: number;
    versionNum: number;
    htmlCode: string;
    plan: GamePlan | null;
    promptTokens: number;
    cachedTokens: number;
    cacheWriteTokens?: number;
    completionTokens: number;
    reasoningTokens?: number;
    modelName?: string;
    officialYuan?: number;
    creditsCost: number;
    balanceAfter: number;
    staticFixed?: boolean;
  }) => void;
  onError?: (message: string) => void;
}

export interface ChatHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface StartJobPayload {
  prompt: string;
  userDisplayText?: string | null;
  gameId?: string | null;
  templateId?: string | null;
  mode?: GenerationMode;
  approvedPlan?: GamePlan | null;
  previousPlan?: GamePlan | null;
  history?: ChatHistoryTurn[];
  images?: string[];
}

export async function startGenerationJobApi(
  payload: StartJobPayload,
): Promise<{ job: GenerationJobSnapshot }> {
  return apiJson<{ job: GenerationJobSnapshot }>('/api/games/jobs', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getActiveJobApi(): Promise<{ job: GenerationJobSnapshot | null }> {
  return apiJson<{ job: GenerationJobSnapshot | null }>('/api/games/jobs/active');
}

export async function cancelGenerationJobApi(
  jobId: string,
): Promise<{ ok: boolean; cancelled: boolean }> {
  return apiJson<{ ok: boolean; cancelled: boolean }>(
    `/api/games/jobs/${encodeURIComponent(jobId)}/cancel`,
    { method: 'POST' },
  );
}

async function consumeSSEStream(
  res: Response,
  callbacks: StreamGenerateCallbacks,
): Promise<void> {
  if (!res.body) {
    throw new Error('服务器未返回流式数据');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  const dispatchBlock = (block: string) => {
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0 || eventName === 'ping') return;
    const raw = dataLines.join('\n');
    try {
      const parsed = JSON.parse(raw);
      if (eventName === 'status') callbacks.onStatus?.(parsed);
      else if (eventName === 'session') callbacks.onSession?.(parsed);
      else if (eventName === 'plan') callbacks.onPlan?.(parsed);
      else if (eventName === 'progress') callbacks.onProgress?.(parsed);
      else if (eventName === 'done') callbacks.onDone?.(parsed);
      else if (eventName === 'error') callbacks.onError?.(parsed.message || '生成出错');
    } catch {
      // ignore malformed chunk
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop() ?? '';
    for (const block of blocks) {
      if (block.trim()) dispatchBlock(block);
    }
  }
  if (buffer.trim()) {
    dispatchBlock(buffer);
  }
}

export async function subscribeJobStream(
  jobId: string,
  callbacks: StreamGenerateCallbacks,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch(`/api/games/jobs/${encodeURIComponent(jobId)}/stream`, {
    method: 'GET',
    credentials: 'include',
    signal,
  });

  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(data.error || `连接任务失败 (${res.status})`, res.status);
  }

  await consumeSSEStream(res, callbacks);
}
