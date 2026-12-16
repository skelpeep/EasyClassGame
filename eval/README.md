# Eval Harness — 本地自动化评测与模型对比工具

本目录为「小学课堂 AI 教学游戏工作台」的本地离线评测回归框架（不打包进生产 Docker 镜像），直接复用生产编译产物（`shared/dist` 与 `server/dist`）中的真实 Prompt、数学验算器、静态语法校验器与 `WhiteboardSDK`，并通过零依赖原生 Node 24 CDP 驱动本机 Chrome/Edge 在 **1280×720 白板视口**下真实渲染并模拟点击体检。

## 目录结构
- [cases.mjs](cases.mjs)：15 条覆盖数学 / 语文 / 英语 / 科学 / 通用及自由描述的代表性基准用例。
- [browser-probe.mjs](browser-probe.mjs)：基于 Node 24 原生 `WebSocket` + Chromium DevTools Protocol 的零依赖无头浏览器体检器。
- [run-eval.mjs](run-eval.mjs)：主评测运行器与 Markdown / JSON 对比报告生成器。
- `reports/`：每次评测自动生成的对比报告（`report.md`、`results.json` 与可直接双击试玩的离线 `.html` 成品）。

## 评分标准（满分 100%）
| 维度 | 分值 | 判定标准 |
| :--- | :---: | :--- |
| Stage 1 策划与题量 | 20% | 输出合法 JSON 策划且题目数达到用例最低要求 |
| Stage 2 静态预检 | 20% | 一次通过 `node:vm` 语法、HTML 闭合与 `GAME_DATA` 校验（自动静默修复通过得 12%） |
| 真浏览器零异常 | 15% | 1280×720 渲染与点击全程零 JS Runtime 异常 |
| 零外链断网可用 | 10% | 监控 CDP Network 事件，无任何外部域名资源请求 |
| 首屏与白板防溢出 | 10% | 首屏非白屏且无横向/纵向滚动条溢出 |
| 真实点击交互活性 | 15% | 模拟点击「开始游戏」后页面 DOM/状态推进且点击后无溢出 |
| 白板触控热区友好 | 10% | 主要互动按钮高度 ≥ 44px 且达标率 ≥ 70% |

## 常用命令

执行前先确保本地已编译过一次 `npm run build`。接口地址与 Key 默认读取项目根目录 `.env` 中的 `EVAL_BASE_URL` / `EVAL_API_KEY`（或 `LLM_BASE_URL` / `LLM_API_KEY`），也可通过命令行参数传入：

```bash
# 1. 快速抽测前 3 条基准用例（fast 模式）
npm run eval -- --models deepseek-v4.1-flash-1017 --mode fast --limit 3

# 2. 横向对比多个模型（输出对比表报告）
npm run eval -- --models deepseek-v4.1-flash-1017,glm-5.3-flash --mode fast --cases math-tug-pk,cn-whack-hanzi,en-memory-flip

# 3. 评测双模型路由组合（Stage 1 固定快/视觉模型，Stage 2 测代码模型）
npm run eval -- --plan-model glm-5.3-flash --models deepseek-v4.1-flash-1017,kimi-k2.7-code --limit 5

# 4. 跑完整 15 条全学科回归（改 Prompt 或新增模板前强烈推荐）
npm run eval -- --models deepseek-v4.1-flash-1017 --mode fast
```
