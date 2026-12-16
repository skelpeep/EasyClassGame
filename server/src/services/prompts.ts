import type { GamePlan } from '@teacher-gen/shared';
import type { ChatMessage, MessageContentPart } from './llm.js';

export interface ConversationTurn {
  role: 'user' | 'assistant';
  content: string;
}

const DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/;

/**
 * Validates and limits uploaded textbook/worksheet image data URLs (max 3 images, <= 2.5MB each).
 */
export function sanitizeImageDataUrls(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const valid: string[] = [];
  let totalLen = 0;
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!DATA_IMAGE_RE.test(trimmed)) continue;
    if (trimmed.length > 2_800_000) continue;
    if (totalLen + trimmed.length > 6_000_000) break;
    valid.push(trimmed);
    totalLen += trimmed.length;
    if (valid.length >= 3) break;
  }
  return valid;
}

function sanitizeHistory(history?: ConversationTurn[], maxTurns = 8): ChatMessage[] {
  if (!Array.isArray(history) || history.length === 0) return [];
  return history
    .filter(
      (h) =>
        h &&
        (h.role === 'user' || h.role === 'assistant') &&
        typeof h.content === 'string' &&
        h.content.trim().length > 0,
    )
    .slice(-maxTurns)
    .map((h) => ({
      role: h.role,
      content: h.content.trim().slice(0, 1200),
    }));
}

export function buildStage1Messages(
  userPrompt: string,
  history?: ConversationTurn[],
  previousPlan?: GamePlan | null,
  templateBlueprint?: string | null,
  images?: string[],
): ChatMessage[] {
  const hasImages = Boolean(images && images.length > 0);
  const visionRule = hasImages
    ? `\n6. 教师上传了 ${images!.length} 张教材/课本/试卷/板书照片，请仔细识别图片中的题目、算式、生字词、英文单词或核心知识点，优先直接提取图片里的内容改编成白板互动题库（仔细核对每题答案，可补全干扰选项；如图片题量较少，可紧扣同一知识点补充至 8~10 题）。`
    : '';

  const messages: ChatMessage[] = [
    {
      role: 'system',
      content: `你是一位经验丰富的中国小学教研员兼课堂互动游戏策划师。
根据教师的对话需求（结合上下文历史${hasImages ? '与上传的教材/习题图片' : ''}），快速输出一份清晰、准确、适合小学教室电子白板互动的课堂小游戏策划与题库 JSON。

要求：
1. 严格输出合法 JSON 对象，不要包含任何解释性前后缀文字。
2. 如果上下文中已经有之前的玩法或题库方案，而教师发出了“继续”“修改第几题”“换成别的主题”等追问，必须严格延续上下文中的年级、学科和主题进行调整，绝不能抛弃前文另编一个无关的游戏。
3. 知识点必须 100% 准确且符合对应小学年级教学进度（严禁超纲、错别字、算术错误）。
4. 题目数量默认 8~12 题（如果老师指定了数量则按老师要求），如果是纯模拟演示类玩法可给 4~6 组演示数据或步骤。
5. 规则简单直观，小学生 10 秒能看懂。${visionRule}

JSON 格式：
{
  "title": "简短有趣的游戏标题（6~14字）",
  "grade": "例如：二年级",
  "subject": "例如：数学",
  "playMode": "single | dual-pk | class | demo",
  "summary": "一句话说明课堂怎么玩",
  "rules": ["规则1", "规则2"],
  "theme": "视觉主题（例如：童趣森林 / 奇妙太空 / 糖果乐园 / 深海探险）",
  "items": [
    {
      "id": 1,
      "question": "题干或待分类物品名称",
      "options": ["选项A", "选项B", "选项C", "选项D"],
      "answer": "正确答案（必须与 options 中某一项完全一致，分类题填类别名）",
      "category": "可选，分类题或配对题辅助字段",
      "hint": "可选，答错时的温和鼓励提示"
    }
  ]
}`,
    },
  ];

  const cleanHistory = sanitizeHistory(history, 8);
  if (cleanHistory.length > 0) {
    messages.push(...cleanHistory);
  }

  let finalUserContent = userPrompt;
  if (templateBlueprint) {
    finalUserContent = `${templateBlueprint}\n\n教师具体教学需求：${finalUserContent}`;
  }
  if (previousPlan) {
    finalUserContent = `上一轮已确认/草拟的策划与题库参考：
\`\`\`json
${JSON.stringify(previousPlan, null, 2)}
\`\`\`

教师本轮新消息：${finalUserContent}

请结合上述上下文输出更新后的完整 JSON 策划方案。`;
  }

  if (hasImages) {
    const parts: MessageContentPart[] = [
      { type: 'text', text: finalUserContent },
      ...images!.map((url) => ({
        type: 'image_url' as const,
        image_url: { url },
      })),
    ];
    messages.push({ role: 'user', content: parts });
  } else {
    messages.push({ role: 'user', content: finalUserContent });
  }
  return messages;
}

const WHITEBOARD_HTML_RULES = `你是一位专精小学教室电子白板 HTML5 互动游戏的前端工程师。
请生成一个**完整、自包含、开箱即用**的单文件 HTML5 课堂小游戏。

## 必须严格遵守的工程规范（违反任意一条都会导致教室白板不可用）：
1. **单文件、零外部依赖**：
   - 仅输出完整的 \`<!DOCTYPE html>...</html>\` 代码，不要输出任何额外解释文字。
   - **严禁**引用任何外部图片 URL、外部音频、外部字体或第三方 CDN（如 Tailwind CDN、jQuery、Phaser CDN 等）。
   - 所有视觉图形使用 **内联 SVG、Canvas 2D、CSS3 圆角渐变与动效、标准 Emoji** 绘制，确保 100% 离线可用且在 4K 白板上清晰锐利。

2. **代码与题库热分离（极其重要）**：
   - 必须在 \`<script>\` 顶部使用**精确注释标记**定义 \`window.GAME_DATA\`，且其中的值必须是严格合法的 JSON（双引号 key，无尾逗号，无注释）：
     \`\`\`javascript
     /* === GAME_DATA_START === */
     window.GAME_DATA = {
       "title": "...",
       "timeLimit": 60,
       "items": [ ... ]
     };
     /* === GAME_DATA_END === */
     \`\`\`
   - 游戏逻辑必须完全读取 \`window.GAME_DATA\` 驱动题目与标题，这样老师后续修改 \`GAME_DATA\` 里的题目即可无缝生效。

3. **教室白板人体工学与触控体验**：
   - 页面固定铺满视口 \`100vw × 100vh\`，\`overflow: hidden\`，绝对不能出现滚动条。
   - **大字号高对比**：题干使用 \`clamp(24px, 3.2vw, 48px)\`，按钮选项使用 \`clamp(20px, 2.4vw, 34px)\`，保证教室最后一排也能一眼看清。
   - **小学生身高友好**：把主要点击/拖拽互动区放在屏幕**中下半部分**，顶部放标题、计分、进度条（且右上角留出至少 70px 空白给教师控场图标）。
   - **大热区防误触**：所有可点击按钮最小高度 \`>= 68px\`，间距 \`>= 14px\`；不依赖 \`:hover\` 触发功能。
   - **多点触控**：如果是双人同屏 PK 或拖拽玩法，务必使用 \`pointerdown\` / \`pointermove\` / \`pointerup\` 并通过 \`e.pointerId\` 独立跟踪触点，让两名学生在白板左右半屏同时触控互不干扰。

4. **集成已内置的白板运行时 SDK（\`window.WB\`）**：
   宿主会自动注入 \`window.WB\` 对象（为了防报错请使用 \`window.WB?.xxx\` 安全调用）：
   - 音效：\`window.WB?.sfx.click()\`、\`window.WB?.sfx.correct()\`、\`window.WB?.sfx.wrong()\`、\`window.WB?.sfx.win()\`、\`window.WB?.sfx.pop()\`
   - 语音朗读（低年级或英语题建议提供喇叭按钮或在出题时调用）：\`window.WB?.speak("文本", "zh-CN")\` 或 \`"en-US"\`
   - 错题记录（每次学生答错时务必调用）：\`window.WB?.recordMistake({ question: "...", chosen: "...", answer: "..." })\`
   - 游戏结束结算（本轮结束时调用，自动展示礼花和错题复盘）：\`window.WB?.showSummary({ score: 8, total: 10, message: "太棒了！" })\`
   - 监听重新开始：\`window.WB?.onRestart(() => startGame())\`
   - 监听暂停状态：\`window.WB?.onPauseChange((isPaused) => { paused = isPaused; })\`

5. **完整三段式状态与正向激励**：
   - 开始封面页（清晰标题 + 2 句玩法说明 + 超大“开始游戏”按钮）→ 互动游戏主屏 → 结算页（除自有庆祝画面外同时调用 \`window.WB?.showSummary(...)\`）。
   - 配色采用柔和护眼背景（浅蓝、浅绿、暖米黄、淡紫等童趣渐变）+ 高对比卡片，答对有星星/礼花/弹跳动画，答错温和晃动提示，严禁使用 \`alert()\` / \`confirm()\`。`;

export function buildStage2Messages(
  userPrompt: string,
  plan: GamePlan,
  templateBlueprint?: string | null,
): ChatMessage[] {
  const blueprintBlock = templateBlueprint ? `\n\n选定的游戏模板交互规范（请重点遵循）：\n${templateBlueprint}` : '';
  return [
    { role: 'system', content: WHITEBOARD_HTML_RULES },
    {
      role: 'user',
      content: `教师原始需求：${userPrompt}${blueprintBlock}

已确认的教学策划与题库 JSON：
\`\`\`json
${JSON.stringify(plan, null, 2)}
\`\`\`

请严格按照策划和题库数据生成完整、好玩、稳定、适合教室白板直接使用的单文件 HTML5 课堂小游戏。`,
    },
  ];
}

export function buildEditMessages(
  currentHtml: string,
  editRequest: string,
  history?: ConversationTurn[],
): ChatMessage[] {
  const cleanHistory = sanitizeHistory(history, 6);
  const historySummary =
    cleanHistory.length > 0
      ? `\n近期对话背景（仅供参考上下文）：\n${cleanHistory
          .map((m) => `- ${m.role === 'user' ? '教师' : '助手'}：${m.content}`)
          .join('\n')}\n`
      : '';

  return [
    {
      role: 'system',
      content: `${WHITEBOARD_HTML_RULES}

## 当前任务：增量修改已有课堂小游戏
请基于教师的新修改要求，在保持原有优点和 \`/* === GAME_DATA_START === */ ... /* === GAME_DATA_END === */\` 数据块规范的前提下，输出修改后的完整单文件 \`<!DOCTYPE html>...</html>\` 代码。不要省略任何代码，不要使用“此处省略”占位符。`,
    },
    {
      role: 'user',
      content: `当前游戏完整 HTML 代码：
\`\`\`html
${currentHtml}
\`\`\`
${historySummary}
教师本轮提出的修改要求：
${editRequest}

请直接输出修改后的完整 HTML5 代码。`,
    },
  ];
}

export function buildRepairMessages(
  brokenHtml: string,
  errorInfo: string,
): ChatMessage[] {
  return [
    {
      role: 'system',
      content: `${WHITEBOARD_HTML_RULES}

## 当前任务：紧急修复课堂小游戏运行故障
下方 HTML5 游戏在白板沙盒中运行时出现异常或交互问题。请精准定位并修复错误，确保零报错、可正常显示和点击交互，并保留 \`/* === GAME_DATA_START === */ ... /* === GAME_DATA_END === */\` 数据块。直接输出完整修复后的 \`<!DOCTYPE html>...</html>\` 代码。`,
    },
    {
      role: 'user',
      content: `检测到的错误/问题描述：
${errorInfo}

待修复的 HTML5 代码：
\`\`\`html
${brokenHtml}
\`\`\`

请输出修复后的完整 HTML5 代码。`,
    },
  ];
}
