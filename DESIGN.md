# 小学课堂 AI 教学游戏工作台 — 产品与技术设计文档

> **版本**：v2.0（需求访谈定稿版）  
> **目标用户**：小学各学科教师（语文、数学、英语、科学、道法等）  
> **使用终端**：教师电脑/平板备课 + 教室电子白板大屏上课（纯 Web 浏览器即用，零本地安装）  
> **部署基线**：2C2G CPU 服务器（轻量全栈单体 + SQLite，支持小团队试用并平滑升级扩容）

---

## 1. 产品定位与核心原则

### 1.1 一句话定位
一款面向小学教师的**极简、零门槛**教室白板小游戏生成工作台：教师像聊天一样说出**“几年级、什么学科、课堂怎么玩”**，即可一键生成**立即可用的 HTML5 课堂互动小游戏**，支持白板短链接/课堂码免登录直达，也支持一键导出**独立离线 `.html` 文件**双击即玩。

### 1.2 核心设计原则
1. **极简创作（不堆复杂表单）**：类 ChatGPT 对话式输入 + 几个高频示例模板，说出需求即生成，不追求重型游戏编辑器，优先保证“快、稳、能直接上课用”。
2. **教室白板原生体验**：无论在线播放还是导出的独立 `.html`，均自动内联白板运行时 SDK（大屏触控、双人多点触控、离线合成音效、语音朗读、教师控场条、错题汇总）。
3. **2C2G 极致轻量架构**：前端 Vite+React 与后端 Node.js (Hono) + SQLite 合体部署，单进程内存控制在 ~150MB 内；大模型推理全部通过云端 OpenAI 兼容 API 完成。
4. **可控成本（轻量账号 + Token 积分制）**：开放/引导注册即送初始积分，每次 AI 生成与修改按**真实 Token 消耗**折算扣减积分，配套极简管理后台管理用户积分与模型配置。

---

## 2. 完整用户旅程

```mermaid
flowchart LR
    A["1. 教师注册/登录工作台"] --> B["查看当前积分余额"]
    B --> C["输入一句话（年级+学科+玩法）或点示例"]
    C --> D["AI 自动生成题库 + HTML5 游戏"]
    D --> E["右侧白板沙盒实时试玩"]
    E --> F{"需要微调?"}
    F -- "改玩法/画风" --> G["继续发消息对话修改（按Token扣分）"]
    F -- "只改错字/换题" --> H["轻量改题浮窗直改（0 Token 免费）"]
    G --> E
    H --> E
    F -- "满意可用" --> I["2. 教室白板投放"]
    I --> J["方式A：短链接 / 6位课堂码免密全屏打开"]
    I --> K["方式B：导出独立 .html 文件离线双击打开"]
```

---

## 3. 核心功能模块设计

### 3.1 创作工作台（极简双栏布局）

界面对标 ChatGPT / Claude Artifacts 的极简心智，隐藏复杂参数：

```text
+-------------------------------------------------------------------------+
| [Logo] 小学课堂游戏工坊   [我的游戏]  [余额: 185 积分]  [管理后台*] [退出] |
+---------------------------+---------------------------------------------+
| 左侧：极简对话创作区 (36%) | 右侧：白板沙盒实时预览区 (64%)               |
|                           | 顶部工具条：[16:9] [改题] [历史] [修复]       |
|  （空状态时展示 4 个示例） |            [课堂码分享] [导出HTML] [全屏上课] |
|  · 二年级数学：乘法双人PK  | +-----------------------------------------+ |
|  · 三年级语文：生字打地鼠  | |                                         | |
|  · 四年级英语：单词消消乐  | |          实时 HTML5 游戏运行画布         | |
|  · 五年级科学：分类大挑战  | |      （已自动注入白板运行时 SDK）        | |
|                           | |                                         | |
|  [对话气泡流 + 生成进度]   | +-----------------------------------------+ |
|  · 本次消耗：2,480 tokens  | 底部状态：运行正常 | 声音开 | 重来           |
|    扣除 3 积分             |                                             |
|                           |                                             |
|  [□ 先审题再生成]          |                                             |
|  [输入：几年级、学科、玩法] |                                             |
+---------------------------+---------------------------------------------+
```

- **极简输入**：只有一个核心提示词输入框 + 空状态 4~6 个一键可点示例（点击直接填入或触发生成）。
- **“先审题再生成”可选开关（默认关闭）**：
  - 默认关闭：点击发送后，一气呵成自动完成“题库策划 → HTML5 生成 → 沙盒体检”。
  - 开启时：AI 先输出玩法说明与题库清单卡片，教师可先删改题目，确认无误后再点“开始制作游戏”，避免浪费生成 Token。
- **零成本微调与容错**：
  - **轻量改题抽屉**：自动识别代码中的 `GAME_DATA` 数据块，提供简单表单供老师改错别字或替换题目，**本地热更新、0 Token、不扣积分**。
  - **一键修复画面**：沙盒捕获报错时自动静默修复；老师肉眼发现布局或点击问题时，也可点“修复”回传问题修复。
  - **版本历史栈**：每次对话修改保留快照，改坏一键回退。

### 3.2 教室白板双重投放（全免登录）

1. **在线快投（短链接 + 6 位数字课堂码）**
   - 教师点击“课堂码分享”，生成永久/可设有效期的 **6 位数字码（如 `528419`）** 与直达短链接（`/play/:shortCode`）。
   - 上课时在白板浏览器打开首页点“输入课堂码”或直接访问短链接，**无需登录账号、无需输入密码**，直接进入全屏上课模式。
2. **离线兜底（一键导出独立 `.html` 文件）**
   - 将当前游戏 HTML 与内置的 `WhiteboardSDK`（音效/朗读/控场条/错题汇总）打包合并为**单个纯离线 `.html` 文件**下载。
   - 无任何外部 JS/CSS/图片/音频依赖，U盘拷贝或微信发到教室电脑，双击浏览器即可在断网环境下完美运行。

### 3.3 轻量账号与 Token 积分体系

- **注册与登录**：极简用户名 + 密码（可选昵称），注册成功自动发放后台配置的**初始体验积分**（如 100 积分）。
- **按真实 Token 消耗扣减积分**：
  - 每次 AI 调用前校验余额（`credits > 0`），余额不足时提示联系管理员充值。
  - 调用结束后，读取上游 OpenAI 兼容接口返回的真实 `usage`（`prompt_tokens`、`completion_tokens`），按后台配置的换算规则扣减积分并写入流水表：
    $$\text{扣除积分} = \left\lceil \frac{\text{prompt\_tokens} \times w_{\text{in}} + \text{completion\_tokens} \times w_{\text{out}}}{\text{tokens\_per\_credit}} \right\rceil$$
  - 若部分兼容接口未在流式响应末尾返回 `usage`，使用服务端字符/Token 估算公式兜底计费。
  - **体验保护规则**：Stage 3 沙盒自动报错触发的静默修复、本地 `GAME_DATA` 表单改题、导出 HTML、白板播放均**不扣积分**。

### 3.4 极简管理后台（Admin Panel）

仅管理员账号可见（首启通过环境变量初始化默认管理员账号），包含 4 个紧凑面板：
1. **用户与积分管理**：搜索/查看用户列表、手动增减积分（带备注记录流水）、启用/禁用账号、调整“新用户注册赠送积分”。
2. **Token 计费规则配置**：配置 `tokens_per_credit`、输入/输出 Token 权重（支持按不同模型配置不同倍率）。
3. **大模型 API 配置**：内置常用预设（DeepSeek / 通义千问 / 智谱 / Gemini / OpenAI 兼容），可随时切换默认模型、更新 Base URL 与 API Key（服务端加密或环境变量存储，前端不可见），支持一键测试连通性。
4. **用量看板**：查看总用户数、总生成游戏数、今日/累计 Token 消耗与积分流水日志。

---

## 4. AI 自由生成 HTML5 核心技术方案

### 4.1 三阶段生成流水线

```mermaid
sequenceDiagram
    participant U as 教师浏览器
    participant S as Node.js 后端 (2C2G)
    participant M as 云端 LLM API
    participant B as 预览沙盒 (iframe)

    U->>S: POST /api/generate (SSE 流式) + 校验积分 > 0
    S->>M: Stage 1: 生成教学策划 + 结构化题库 JSON
    M-->>S: 返回 JSON + usage_1
    S->>S: 数学题表达式自动验算修正
    S-->>U: SSE 推送：玩法摘要 + 题库卡片
    Note over U,S: 若开启“先审题再生成”，此处暂停等待确认
    S->>M: Stage 2: 基于白板规范流式生成单文件 HTML5
    M-->>S: 流式代码块 + usage_2
    S-->>U: SSE 推送生成进度与最终 HTML
    S->>S: 合并 usage_1 + usage_2 结算扣减积分 + 保存版本至 SQLite
    U->>B: 注入 WhiteboardSDK 并在沙盒渲染
    B->>B: Stage 3: 2秒运行时体检（监听 JS 异常 / 白屏）
    alt 捕获到运行时异常
        B-->>U: 上报错误栈
        U->>S: POST /api/repair (自动修复，免扣积分，最多2次)
        S->>M: 携带错误栈修复 HTML5
        M-->>U: 更新沙盒渲染
    end
```

### 4.2 「代码与数据热分离」约定

在 Stage 2 System Prompt 中强制规定，凡含题库或可调参数的游戏，必须将其置于标准标记块内：

```html
<script id="game-data-script">
/* === GAME_DATA_START === */
window.GAME_DATA = {
  "title": "乘法口诀双人拔河",
  "timeLimit": 60,
  "items": [
    { "question": "7 × 8 = ?", "options": ["54", "56", "48", "64"], "answer": "56" }
  ]
};
/* === GAME_DATA_END === */
</script>
```

- 工作台前端正则提取 JSON 渲染为“改题浮窗”，修改后直接字符串替换写回后端新版本，**不经过大模型，0 Token 消耗**。
- 对于纯演示/模拟类小游戏（无传统题库），`GAME_DATA` 可只包含基础文案与参数，不影响自由发挥。

### 4.3 内置「白板运行时 SDK」（在线播放与导出 HTML 统一内联）

约 6~8KB 零依赖原生 JS + CSS，由系统自动注入到每个生成的游戏 `<head>` / `<body>` 中，确保即使 AI 生成的游戏逻辑很朴素，上白板依然稳定好用：

| 内置能力 | 实现方式（100% 离线零外链） | 课堂效果 |
| :--- | :--- | :--- |
| **1. 白板大屏适配与防误触** | 注入基础 CSS（`100vw×100vh; overflow:hidden; touch-action:none; user-select:none`）+ Prompt 强制大字号（`≥32px`）、大热区（`≥68px`）、中下半屏交互区、多点触控按 `pointerId` 追踪 | 后排看得清、低年级够得着、双人同时拍白板不冲突 |
| **2. 免外链合成音效** | 基于 Web Audio API 振荡器与包络合成：`WB.sfx.correct()`、`WB.sfx.wrong()`、`WB.sfx.win()`、`WB.sfx.click()`、`WB.sfx.tick()` | 零音频文件依赖，永不 404，断网也能响，响应零延迟 |
| **3. 角落隐形教师控场条** | 注入半透明悬浮小圆点（默认收起在右上角），点击展开：`全屏切换`、`静音开关`、`暂停遮罩`、`重新开始`、`查看错题` | 不遮挡学生视线，老师随时控场 |
| **4. 浏览器语音朗读** | 封装 `window.speechSynthesis`：`WB.speak(text, lang)`，自动兼容中文普通话与英语，带朗读队列打断防重叠 | 低年级识字少可听题，英语课可直接读单词 |
| **5. 结束错题汇总弹窗** | 游戏调用 `WB.recordMistake({ question, chosen, answer })` 和 `WB.showSummary({ score, total })`；SDK 自动渲染带礼花与错题清单的讲评弹窗 | 游戏结束直接进入课堂讲评，省去老师黑板抄错题 |

### 4.4 AI 代码生成硬约束与沙盒安全
- **零外部资源**：严禁引用外链图片、外链字体、外链音频和外部 CDN；所有图形采用**内联 SVG、Canvas 2D、CSS 动效、Emoji**。
- **沙盒安全隔离**：工作台预览区使用 `<iframe sandbox="allow-scripts">`（不给 `allow-same-origin`，防止 AI 生成代码窃取教师登录 Cookie 或调用管理接口），通过白名单 `postMessage` 与宿主通信。

---

## 5. 2C2G 轻量全栈技术架构

### 5.1 技术选型

| 层级 | 选型 | 2C2G 适配与升级优势 |
| :--- | :--- | :--- |
| **前端工作台** | Vite + React 19 + TypeScript + Tailwind CSS | 构建为纯静态资源由后端直接托管，无需 SSR 吃内存 |
| **后端服务** | Node.js 22 + Hono（极简 Web 框架） | 启动快、内存占用极低（~60MB），原生支持 SSE 流式输出 |
| **数据库** | SQLite（`better-sqlite3` + WAL 模式） | 零独立数据库进程开销，单文件备份极简单；未来升级服务器可平滑迁至 PostgreSQL |
| **认证方式** | JWT（HttpOnly Cookie）+ bcrypt 密码哈希 | 无状态轻量鉴权，无需额外 Redis |
| **部署方式** | 单容器 Docker / PM2 + Nginx（反向代理与 HTTPS） | 一键部署上线，数据全部落在挂载卷 `./data/app.db` |

### 5.2 资源预算估算（2C2G CPU）
- **空闲常驻内存**：Node.js 单进程 + SQLite 约 **80 ~ 150 MB**，Nginx 约 **20 MB**，系统剩余 >1.5GB 内存余量。
- **并发支撑**：AI 生成阶段属于网络 I/O 等待（SSE 流转发云端 API），几乎不占本机 CPU，2C2G 可轻松支撑 **20~50 位教师日常并发使用**。

### 5.3 数据库表结构（SQLite）

```mermaid
erDiagram
    USERS ||--o{ GAMES : owns
    USERS ||--o{ CREDIT_LEDGER : records
    GAMES ||--o{ GAME_VERSIONS : contains

    USERS {
        int id PK
        string username UK
        string password_hash
        string role
        int credits
        boolean is_active
        datetime created_at
    }

    GAMES {
        string id PK
        int user_id FK
        string title
        string short_code UK
        int current_version_id
        int play_count
        datetime created_at
        datetime updated_at
    }

    GAME_VERSIONS {
        int id PK
        string game_id FK
        int version_num
        string edit_type
        text prompt
        text plan_json
        text html_code
        int prompt_tokens
        int completion_tokens
        int credits_cost
        datetime created_at
    }

    CREDIT_LEDGER {
        int id PK
        int user_id FK
        string game_id
        string action_type
        int delta_credits
        int balance_after
        int prompt_tokens
        int completion_tokens
        string remark
        datetime created_at
    }

    SYSTEM_SETTINGS {
        string key PK
        text value
        datetime updated_at
    }
```

> `SYSTEM_SETTINGS` 存储动态配置：`llm_base_url`、`llm_api_key`、`llm_model`、`initial_register_credits`、`tokens_per_credit`、`input_token_weight`、`output_token_weight`、`allow_registration`。

---

## 6. 核心 API 契约概览

| 分类 | 接口 | 说明 |
| :--- | :--- | :--- |
| **认证** | `POST /api/auth/register` / `login` / `logout` / `GET /api/auth/me` | 注册送积分、登录、获取当前用户与积分余额 |
| **游戏创作** | `POST /api/games/plan` | （可选）仅执行 Stage 1 生成玩法与题库（供“先审题再生成”） |
| **游戏创作** | `POST /api/games/generate` | SSE 流式生成新游戏或基于某版本对话修改，结束自动按 Token 扣积分 |
| **游戏创作** | `POST /api/games/:id/repair` | 沙盒运行报错自动/手动修复（免扣积分，带频率保护） |
| **游戏管理** | `GET /api/games` / `GET /api/games/:id` / `PATCH /api/games/:id/data` | 我的游戏列表、版本历史、`GAME_DATA` 免费直改保存 |
| **白板播放** | `GET /play/:shortCode` & `GET /api/games/:id/export` | **免登录**白板全屏播放页 / 导出内联 SDK 的独立离线 `.html` 文件 |
| **管理后台** | `GET/PATCH /api/admin/users` / `POST /api/admin/credits` / `GET/PUT /api/admin/settings` | 用户管理、手工充值/扣减积分、模型与计费参数配置、统计报表 |

---

## 7. 项目目录结构规划（Monorepo 单仓）

```text
teacher_gen/
├── DESIGN.md                 # 本设计文档
├── Dockerfile                # 单容器生产镜像（构建前端 + 运行后端）
├── docker-compose.yml        # 2C2G 一键启动配置（挂载 ./data 持久化 SQLite）
├── package.json              # Workspace 根配置
├── shared/                   # 前后端共享类型与 WhiteboardSDK 源码
│   ├── types.ts
│   └── whiteboard-sdk.ts     # 零依赖白板运行时 SDK（同时用于预览与导出拼接）
├── server/                   # Hono + SQLite 极简后端
│   ├── src/
│   │   ├── index.ts          # 入口（API + 托管静态前端 + /play/:code）
│   │   ├── db/               # SQLite 初始化、建表与查询封装
│   │   ├── routes/           # auth / games / play / admin
│   │   ├── services/
│   │   │   ├── llm.ts        # OpenAI 兼容流式调用与 usage 统计
│   │   │   ├── prompts.ts    # Stage 1/2/3 白板游戏 System Prompt 工程
│   │   │   ├── credits.ts    # Token 换算扣费与事务流水
│   │   │   └── math-verify.ts# 数学题安全验算校验器
│   │   └── middleware/       # JWT 鉴权、Admin 守卫
└── web/                      # Vite + React + Tailwind 极简前端
    └── src/
        ├── pages/            # Workbench / Login / MyGames / Admin / CodeEntry
        ├── components/       # ChatPanel / SandboxPreview / DataEditorModal / ExportButton
        └── lib/              # API 客户端、GAME_DATA 解析与热替换工具
```

---

## 8. 实施里程碑（MVP 开发顺序）

1. **Step 1：项目骨架 + SQLite + 认证与积分系统**
   - 搭建 `shared / server / web` 工程，跑通注册送积分、登录、JWT 鉴权、管理后台配置 LLM 与 Token 计费规则。
2. **Step 2：WhiteboardSDK + AI 三阶段生成引擎**
   - 编写零依赖 `whiteboard-sdk.ts`（触控防误触、Web Audio 合成音效、Web Speech 朗读、隐形教师控场条、错题汇总弹窗）。
   - 完成 Stage 1（题库 + 数学验算）→ Stage 2（白板规范 HTML5 流式生成）→ Stage 3（错误捕获与免费自愈）及真实 Token 扣费闭环。
3. **Step 3：极简工作台 UI + 改题/导出/课堂码播放**
   - 完成类 ChatGPT 对话界面、沙盒实时预览、轻量改题浮窗、版本回退、一键导出独立 `.html` 与免登录 `/play/:shortCode` 全屏上课页。
4. **Step 4：2C2G 部署打包与实测调优**
   - 输出 `Dockerfile` + `docker-compose.yml` + 环境变量示例，实测 3~5 个典型小学游戏 Prompt（数学 PK、语文识字、英语配对、科学分类）调优 System Prompt 稳定性。
