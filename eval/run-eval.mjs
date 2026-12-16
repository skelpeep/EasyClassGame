#!/usr/bin/env node
/**
 * Local Eval Harness for Elementary Classroom AI Game Workbench.
 * Reuses the exact production prompts, math verifier, HTML/JS static validator,
 * WhiteboardSDK injector, and runs a zero-dependency headless Chromium CDP probe
 * to benchmark pass rates, interactivity, latency, cache hit rate, and token cost across models.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BENCHMARK_CASES } from './cases.mjs';
import { BrowserProbe } from './browser-probe.mjs';

import {
  extractGameData,
  getTemplateById,
  injectWhiteboardSDK,
} from '../shared/dist/index.js';
import {
  buildRepairMessages,
  buildStage1Messages,
  buildStage2Messages,
} from '../server/dist/services/prompts.js';
import { verifyMathInPlan } from '../server/dist/services/math-verify.js';
import { validateGeneratedHtml } from '../server/dist/services/html-validator.js';
import {
  extractHtmlFromOutput,
  extractJsonFromOutput,
} from '../server/dist/services/llm.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

function loadDotEnv(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  for (const rawLine of fs.readFileSync(filePath, 'utf-8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim();
    const v = line.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
    out[k] = v;
  }
  return out;
}

function parseArgs(argv) {
  const args = {
    models: [],
    planModel: '',
    mode: 'fast',
    limit: 0,
    cases: [],
    baseUrl: '',
    apiKey: '',
    noBrowser: false,
    priceIn: 2,
    priceCache: 0.04,
    priceOut: 8,
    markup: 1.5,
    creditsPerYuan: 100,
    outDir: '',
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i] ?? '';
    if (a === '--models' || a === '--model') {
      args.models = next()
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (a === '--plan-model') {
      args.planModel = next().trim();
    } else if (a === '--mode') {
      args.mode = next() === 'deep' ? 'deep' : 'fast';
    } else if (a === '--limit') {
      args.limit = Math.max(0, Number(next()) || 0);
    } else if (a === '--cases') {
      args.cases = next()
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (a === '--base-url') {
      args.baseUrl = next().trim();
    } else if (a === '--api-key') {
      args.apiKey = next().trim();
    } else if (a === '--no-browser') {
      args.noBrowser = true;
    } else if (a === '--price-in') {
      args.priceIn = Number(next()) || 0;
    } else if (a === '--price-cache') {
      args.priceCache = Number(next()) || 0;
    } else if (a === '--price-out') {
      args.priceOut = Number(next()) || 0;
    } else if (a === '--out') {
      args.outDir = next().trim();
    } else if (a === '--help' || a === '-h') {
      console.log(`
小学课堂 AI 游戏工作台 — 本地 Eval Harness 评测工具

用法:
  npm run eval -- [参数]

常用参数:
  --models <m1,m2>      要评测/对比的模型列表（逗号分隔），默认读取 .env 中的 LLM_MODEL
  --plan-model <m>      可选：单独指定 Stage 1 策划模型（测双模型路由组合）
  --mode fast|deep      生成模式：fast（关闭思考，默认）或 deep（深度思考）
  --limit <n>           仅跑前 N 条基准用例（快速抽测推荐 --limit 3）
  --cases <id1,id2>     指定用例 ID 列表（见 eval/cases.mjs）
  --base-url <url>      OpenAI 兼容接口地址（默认读取 EVAL_BASE_URL / LLM_BASE_URL）
  --api-key <key>       API Key（默认读取 EVAL_API_KEY / LLM_API_KEY）
  --no-browser          跳过无头浏览器真机渲染体检（仅做静态预检）
  --out <dir>           自定义报告输出目录（默认 eval/reports/<timestamp>）
`);
      process.exit(0);
    }
  }
  return args;
}

function extractCached(usage, promptTokens) {
  if (!usage) return 0;
  const raw =
    usage.prompt_cache_hit_tokens ??
    usage.prompt_tokens_details?.cached_tokens ??
    usage.prompt_tokens_details?.cached_read_tokens ??
    usage.cache_read_input_tokens ??
    0;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.min(promptTokens, Math.round(n)) : 0;
}

async function evalStreamLLM({ baseUrl, apiKey, model, messages, reasoningEffort, temperature = 0.5 }) {
  const cleanUrl = baseUrl.replace(/\/+$/, '');
  const buildBody = (withUsage, withReasoning) =>
    JSON.stringify({
      model,
      messages,
      temperature,
      stream: true,
      ...(withReasoning && reasoningEffort ? { reasoning_effort: reasoningEffort } : {}),
      ...(withUsage ? { stream_options: { include_usage: true } } : {}),
    });

  const doPost = (withUsage, withReasoning) =>
    fetch(`${cleanUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: buildBody(withUsage, withReasoning),
      signal: AbortSignal.timeout(480000),
    });

  let res = await doPost(true, true);
  if (!res.ok && res.status === 400) res = await doPost(false, Boolean(reasoningEffort));
  if (!res.ok && res.status === 400 && reasoningEffort) res = await doPost(false, false);

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}: ${errText.slice(0, 200)}`);
  }

  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    const json = await res.json();
    const content = json.choices?.[0]?.message?.content ?? '';
    const pt = Number(json.usage?.prompt_tokens ?? 0);
    const ctTok = Number(json.usage?.completion_tokens ?? 0);
    return {
      content: typeof content === 'string' ? content : '',
      usage: { promptTokens: pt, cachedTokens: extractCached(json.usage, pt), completionTokens: ctTok },
    };
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let content = '';
  let promptTokens = 0;
  let cachedTokens = 0;
  let completionTokens = 0;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      try {
        const parsed = JSON.parse(payload);
        const piece = parsed.choices?.[0]?.delta?.content ?? parsed.choices?.[0]?.message?.content ?? '';
        if (typeof piece === 'string') content += piece;
        if (parsed.usage) {
          if (typeof parsed.usage.prompt_tokens === 'number') promptTokens = parsed.usage.prompt_tokens;
          if (typeof parsed.usage.completion_tokens === 'number') completionTokens = parsed.usage.completion_tokens;
          const hit = extractCached(parsed.usage, promptTokens);
          if (hit > cachedTokens) cachedTokens = hit;
        }
      } catch {
        // ignore malformed chunk
      }
    }
  }

  if (!content.trim()) {
    throw new Error('模型流式输出为空');
  }

  return {
    content,
    usage: { promptTokens, cachedTokens: Math.min(promptTokens, cachedTokens), completionTokens },
  };
}

function computeCost(usage, cfg) {
  const uncached = Math.max(0, usage.promptTokens - usage.cachedTokens);
  const officialYuan =
    (uncached * cfg.priceIn +
      usage.cachedTokens * cfg.priceCache +
      usage.completionTokens * cfg.priceOut) /
    1_000_000;
  const billedYuan = officialYuan * cfg.markup;
  const credits = officialYuan > 0 ? Math.max(1, Math.ceil(billedYuan * cfg.creditsPerYuan)) : 0;
  return { officialYuan, billedYuan, credits };
}

function scoreResult(r, useBrowser) {
  let score = 0;
  const maxScore = useBrowser ? 100 : 40;

  // 1. Stage 1 plan quality (20 pts)
  if (r.stage1Ok) {
    score += 12;
    if (r.itemCount >= r.minItems) score += 8;
    else if (r.itemCount > 0) score += 4;
  }

  // 2. Stage 2 static syntax & GAME_DATA (20 pts)
  if (r.firstPassStaticOk) score += 20;
  else if (r.finalStaticOk) score += 12;

  // 3. Headless Chromium whiteboard audit (60 pts)
  if (useBrowser && r.browser) {
    const b = r.browser;
    if (b.runtimeErrors.length === 0) score += 15;
    if (b.externalRequests.length === 0) score += 10;
    if (b.initial?.nonBlank && b.initial?.noOverflow) score += 10;
    else if (b.initial?.nonBlank) score += 5;

    if (b.interaction?.changed && b.interaction?.noOverflowAfterClick) score += 15;
    else if (b.interaction?.changed) score += 10;

    if ((b.initial?.maxBtnHeight ?? 0) >= 44 && (b.initial?.touchFriendlyRatio ?? 0) >= 0.7) {
      score += 10;
    } else if ((b.initial?.maxBtnHeight ?? 0) >= 36) {
      score += 5;
    }
  }

  return { score, maxScore, pct: Math.round((score / maxScore) * 100) };
}

async function runSingleCase({ testCase, baseUrl, apiKey, mainModel, planModel, mode, probe, artifactDir, pricing }) {
  const startedAt = Date.now();
  const template = getTemplateById(testCase.templateId);
  const reasoningEffort = mode === 'fast' ? 'none' : undefined;
  const totalUsage = { promptTokens: 0, cachedTokens: 0, completionTokens: 0 };

  const addUsage = (u) => {
    totalUsage.promptTokens += u.promptTokens;
    totalUsage.cachedTokens += u.cachedTokens;
    totalUsage.completionTokens += u.completionTokens;
  };

  const record = {
    caseId: testCase.id,
    caseName: testCase.name,
    subject: testCase.subject,
    templateId: testCase.templateId,
    minItems: testCase.minItems,
    model: mainModel,
    planModel: planModel || mainModel,
    mode,
    stage1Ok: false,
    itemCount: 0,
    mathFixedCount: 0,
    firstPassStaticOk: false,
    finalStaticOk: false,
    autoRepaired: false,
    staticIssues: [],
    hasGameData: false,
    htmlChars: 0,
    browser: null,
    error: null,
    durationSec: 0,
    usage: totalUsage,
    cost: { officialYuan: 0, billedYuan: 0, credits: 0 },
    score: 0,
    scorePct: 0,
  };

  try {
    // Stage 1: Plan + Math Verify
    const s1 = await evalStreamLLM({
      baseUrl,
      apiKey,
      model: planModel || mainModel,
      messages: buildStage1Messages(testCase.prompt, undefined, null, template?.blueprint),
      reasoningEffort,
      temperature: 0.5,
    });
    addUsage(s1.usage);

    let plan;
    try {
      const parsed = JSON.parse(extractJsonFromOutput(s1.content));
      const verified = verifyMathInPlan(parsed);
      plan = verified.plan;
      record.mathFixedCount = verified.fixedCount;
      record.stage1Ok = true;
      record.itemCount = Array.isArray(plan.items) ? plan.items.length : 0;
    } catch {
      plan = {
        title: testCase.name,
        grade: testCase.grade,
        subject: testCase.subject,
        playMode: 'single',
        summary: testCase.prompt,
        rules: ['点击屏幕答题互动'],
        theme: '童趣校园',
        items: [],
      };
    }

    // Stage 2: HTML5 Generation
    const s2 = await evalStreamLLM({
      baseUrl,
      apiKey,
      model: mainModel,
      messages: buildStage2Messages(testCase.prompt, plan, template?.blueprint),
      reasoningEffort,
      temperature: 0.5,
    });
    addUsage(s2.usage);

    let html = extractHtmlFromOutput(s2.content);
    const check1 = validateGeneratedHtml(html);
    record.firstPassStaticOk = check1.valid;
    record.staticIssues = check1.issues;

    // Stage 2.5: Free silent repair if static check failed (mirrors production jobs.ts)
    if (!check1.valid) {
      try {
        const rep = await evalStreamLLM({
          baseUrl,
          apiKey,
          model: mainModel,
          messages: buildRepairMessages(html, check1.issues.join('\n')),
          reasoningEffort: 'none',
          temperature: 0.25,
        });
        addUsage(rep.usage);
        const repairedHtml = extractHtmlFromOutput(rep.content);
        const check2 = validateGeneratedHtml(repairedHtml);
        if (check2.valid || check2.issues.length < check1.issues.length) {
          html = repairedHtml;
          record.autoRepaired = true;
          record.staticIssues = check2.issues;
        }
      } catch {
        // keep original html
      }
    }

    const finalCheck = validateGeneratedHtml(html);
    record.finalStaticOk = finalCheck.valid;
    record.staticIssues = finalCheck.issues;
    record.hasGameData = Boolean(extractGameData(html));
    record.htmlChars = html.length;

    const fullHtml = injectWhiteboardSDK(html, {
      mode: 'export',
      title: plan.title || testCase.name,
    });

    // Save standalone artifact for human spot-checking
    fs.mkdirSync(artifactDir, { recursive: true });
    fs.writeFileSync(path.join(artifactDir, `${testCase.id}.html`), fullHtml, 'utf-8');

    // Stage 3: Headless Chromium real whiteboard audit
    if (probe) {
      record.browser = await probe.inspectHtml(fullHtml);
    }
  } catch (err) {
    record.error = err instanceof Error ? err.message : String(err);
  }

  record.durationSec = Number(((Date.now() - startedAt) / 1000).toFixed(1));
  record.cost = computeCost(totalUsage, pricing);
  const scored = scoreResult(record, Boolean(probe));
  record.score = scored.score;
  record.scorePct = scored.pct;
  return record;
}

function buildMarkdownReport({ runMeta, summaries, allResults, useBrowser }) {
  const lines = [];
  lines.push(`# 小学课堂 AI 游戏工作台 — Eval Harness 评测报告`);
  lines.push('');
  lines.push(`- 评测时间：\`${runMeta.timestamp}\``);
  lines.push(`- 生成模式：\`${runMeta.mode}\`${runMeta.planModel ? ` · 固定 Stage 1 策划模型：\`${runMeta.planModel}\`` : ''}`);
  lines.push(`- 评测用例数：\`${runMeta.caseCount}\` 条 · 无头浏览器体检：\`${useBrowser ? '开启（1280×720 白板视口）' : '关闭'}\``);
  lines.push(`- 接口地址：\`${runMeta.baseUrl}\``);
  lines.push('');
  lines.push('## 一、模型横向汇总对比');
  lines.push('');
  lines.push(
    '| 模型 | 平均分 | 一次静态通过 | 自修后通过 | 零运行报错 | 零外链 | 点击可推进 | 无溢出 | 平均耗时 | 平均积分 | 缓存命中率 |',
  );
  lines.push('| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');

  for (const s of summaries) {
    lines.push(
      `| \`${s.model}\` | **${s.avgScorePct}%** | ${s.firstPassRate} | ${s.finalStaticRate} | ${s.zeroRuntimeErrRate} | ${s.zeroExtReqRate} | ${s.interactiveRate} | ${s.noOverflowRate} | ${s.avgDurationSec}s | ${s.avgCredits} | ${s.cacheHitRate} |`,
    );
  }

  lines.push('');
  lines.push('## 二、逐用例评测明细');
  lines.push('');
  lines.push(
    '| 模型 | 用例 | 得分 | 题数(验算修正) | 静态预检 | 浏览器零错 | 无溢出 | 点击推进 | 耗时 | Tokens (缓存) | 积分 | 备注 |',
  );
  lines.push('| :--- | :--- | ---: | :---: | :---: | :---: | :---: | :---: | ---: | ---: | ---: | :--- |');

  for (const r of allResults) {
    const statLabel = r.firstPassStaticOk
      ? '✅ 一次通过'
      : r.finalStaticOk
        ? '🛠️ 自修通过'
        : '❌ 未通过';
    const bErr = r.browser ? (r.browser.runtimeErrors.length === 0 ? '✅' : `❌(${r.browser.runtimeErrors.length})`) : '-';
    const bOvf = r.browser ? (r.browser.initial?.noOverflow ? '✅' : '⚠️溢出') : '-';
    const bClk = r.browser ? (r.browser.interaction?.changed ? '✅' : '❌无响应') : '-';
    const tokTotal = r.usage.promptTokens + r.usage.completionTokens;
    const notes = [
      r.error ? `错误: ${r.error.slice(0, 60)}` : '',
      !r.finalStaticOk && r.staticIssues.length ? `静态: ${r.staticIssues[0].slice(0, 50)}` : '',
      r.browser?.runtimeErrors?.[0] ? `运行: ${r.browser.runtimeErrors[0].slice(0, 50)}` : '',
      r.browser?.externalRequests?.length ? `外链: ${r.browser.externalRequests.length}` : '',
    ]
      .filter(Boolean)
      .join('；') || 'OK';

    lines.push(
      `| \`${r.model}\` | ${r.caseName} | **${r.scorePct}%** | ${r.itemCount}${r.mathFixedCount ? ` (改${r.mathFixedCount})` : ''} | ${statLabel} | ${bErr} | ${bOvf} | ${bClk} | ${r.durationSec}s | ${tokTotal.toLocaleString()} (${r.usage.cachedTokens.toLocaleString()}) | ${r.cost.credits} | ${notes} |`,
    );
  }

  lines.push('');
  lines.push('> 提示：本轮生成的所有独立可玩 HTML5 成品均已保存在同目录 `artifacts/<model>/<caseId>.html`，可直接双击在浏览器里体验复核。');
  return lines.join('\n') + '\n';
}

function summarizeByModel(results, useBrowser) {
  const byModel = new Map();
  for (const r of results) {
    if (!byModel.has(r.model)) byModel.set(r.model, []);
    byModel.get(r.model).push(r);
  }

  const pct = (n, d) => (d > 0 ? `${Math.round((n / d) * 100)}% (${n}/${d})` : '-');

  const summaries = [];
  for (const [model, list] of byModel.entries()) {
    const n = list.length;
    const avgScorePct = Math.round(list.reduce((a, r) => a + r.scorePct, 0) / n);
    const firstPass = list.filter((r) => r.firstPassStaticOk).length;
    const finalStatic = list.filter((r) => r.finalStaticOk).length;
    const zeroErr = list.filter((r) => r.browser && r.browser.runtimeErrors.length === 0).length;
    const zeroExt = list.filter((r) => r.browser && r.browser.externalRequests.length === 0).length;
    const interactive = list.filter((r) => r.browser && r.browser.interaction?.changed).length;
    const noOverflow = list.filter((r) => r.browser && r.browser.initial?.noOverflow).length;
    const avgDurationSec = (list.reduce((a, r) => a + r.durationSec, 0) / n).toFixed(1);
    const avgCredits = (list.reduce((a, r) => a + r.cost.credits, 0) / n).toFixed(1);
    const sumPrompt = list.reduce((a, r) => a + r.usage.promptTokens, 0);
    const sumCached = list.reduce((a, r) => a + r.usage.cachedTokens, 0);

    summaries.push({
      model,
      count: n,
      avgScorePct,
      firstPassRate: pct(firstPass, n),
      finalStaticRate: pct(finalStatic, n),
      zeroRuntimeErrRate: useBrowser ? pct(zeroErr, n) : '-',
      zeroExtReqRate: useBrowser ? pct(zeroExt, n) : '-',
      interactiveRate: useBrowser ? pct(interactive, n) : '-',
      noOverflowRate: useBrowser ? pct(noOverflow, n) : '-',
      avgDurationSec,
      avgCredits,
      cacheHitRate: sumPrompt > 0 ? `${Math.round((sumCached / sumPrompt) * 100)}%` : '0%',
    });
  }
  return summaries;
}

async function main() {
  const envFile = loadDotEnv(path.join(ROOT_DIR, '.env'));
  const args = parseArgs(process.argv.slice(2));

  const baseUrl =
    args.baseUrl || process.env.EVAL_BASE_URL || envFile.EVAL_BASE_URL || process.env.LLM_BASE_URL || envFile.LLM_BASE_URL || '';
  const apiKey =
    args.apiKey || process.env.EVAL_API_KEY || envFile.EVAL_API_KEY || process.env.LLM_API_KEY || envFile.LLM_API_KEY || '';
  const models =
    args.models.length > 0
      ? args.models
      : [process.env.EVAL_MODEL || envFile.LLM_MODEL || 'deepseek-chat'];

  if (!baseUrl || !apiKey) {
    console.error('❌ 缺少 API 配置：请通过 --base-url / --api-key 传参，或在项目根目录 .env 中设置 LLM_BASE_URL 与 LLM_API_KEY。');
    process.exit(1);
  }

  let selectedCases = BENCHMARK_CASES;
  if (args.cases.length > 0) {
    const wanted = new Set(args.cases);
    selectedCases = BENCHMARK_CASES.filter((c) => wanted.has(c.id));
  }
  if (args.limit > 0) {
    selectedCases = selectedCases.slice(0, args.limit);
  }
  if (selectedCases.length === 0) {
    console.error('❌ 未匹配到任何基准用例，请检查 --cases 参数。');
    process.exit(1);
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outDir = args.outDir ? path.resolve(args.outDir) : path.join(__dirname, 'reports', stamp);
  fs.mkdirSync(outDir, { recursive: true });

  let probe = null;
  if (!args.noBrowser) {
    probe = new BrowserProbe();
    const exe = await probe.start();
    console.log(`🌐 无头白板浏览器体检已就绪 (${path.basename(exe)}, 1280×720 CDP)`);
  }

  console.log(
    `🚀 开始 Eval Harness：${models.length} 个模型 × ${selectedCases.length} 条用例（模式: ${args.mode}）`,
  );

  const allResults = [];
  try {
    for (const model of models) {
      console.log(`\n=== 评测模型: ${model}${args.planModel ? ` (Stage1=${args.planModel})` : ''} ===`);
      const safeModelDir = model.replace(/[^a-zA-Z0-9._-]/g, '_');
      const artifactDir = path.join(outDir, 'artifacts', safeModelDir);

      for (let i = 0; i < selectedCases.length; i++) {
        const tc = selectedCases[i];
        process.stdout.write(`  [${i + 1}/${selectedCases.length}] ${tc.name} ... `);
        const res = await runSingleCase({
          testCase: tc,
          baseUrl,
          apiKey,
          mainModel: model,
          planModel: args.planModel,
          mode: args.mode,
          probe,
          artifactDir,
          pricing: {
            priceIn: args.priceIn,
            priceCache: args.priceCache,
            priceOut: args.priceOut,
            markup: args.markup,
            creditsPerYuan: args.creditsPerYuan,
          },
        });
        allResults.push(res);

        const icon = res.scorePct >= 90 ? '✅' : res.scorePct >= 70 ? '⚠️' : '❌';
        const errTag = res.error ? ` [${res.error.slice(0, 40)}]` : '';
        console.log(
          `${icon} ${res.scorePct}% | 静态:${res.firstPassStaticOk ? 'OK' : res.finalStaticOk ? 'FIX' : 'FAIL'} | 浏览器:${res.browser ? (res.browser.ok ? 'OK' : `ERR=${res.browser.runtimeErrors.length}/CLK=${res.browser.interaction?.changed}`) : 'SKIP'} | ${res.durationSec}s | ${res.cost.credits}分${errTag}`,
        );
      }
    }
  } finally {
    if (probe) await probe.close();
  }

  const summaries = summarizeByModel(allResults, Boolean(probe));
  const runMeta = {
    timestamp: new Date().toISOString(),
    mode: args.mode,
    planModel: args.planModel || null,
    baseUrl,
    caseCount: selectedCases.length,
    models,
  };

  const md = buildMarkdownReport({ runMeta, summaries, allResults, useBrowser: Boolean(probe) });
  const mdPath = path.join(outDir, 'report.md');
  const jsonPath = path.join(outDir, 'results.json');
  fs.writeFileSync(mdPath, md, 'utf-8');
  fs.writeFileSync(jsonPath, JSON.stringify({ runMeta, summaries, results: allResults }, null, 2), 'utf-8');

  console.log('\n==================== 评测汇总 ====================');
  for (const s of summaries) {
    console.log(
      `• ${s.model}: 均分 ${s.avgScorePct}% | 一次静态 ${s.firstPassRate} | 自修后 ${s.finalStaticRate} | 零错 ${s.zeroRuntimeErrRate} | 点击推进 ${s.interactiveRate} | 均耗 ${s.avgDurationSec}s | 均积分 ${s.avgCredits}`,
    );
  }
  console.log(`\n📄 完整报告已生成: ${mdPath}`);
}

main().catch((err) => {
  console.error('❌ Eval Harness 执行失败:', err);
  process.exit(1);
});
