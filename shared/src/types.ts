export type UserRole = 'admin' | 'teacher';
export type TeacherSubject = '' | '数学' | '语文' | '英语' | '科学' | '通用';
export type GenerationMode = 'fast' | 'deep';

export interface GenerationJobSnapshot {
  jobId: string;
  gameId: string | null;
  shortCode: string | null;
  title: string;
  mode: GenerationMode;
  status: 'running' | 'done' | 'error';
  stage: 'plan' | 'code' | 'edit' | 'verify' | 'done' | 'error';
  statusMessage: string;
  chars: number;
  plan: GamePlan | null;
  mathFixedCount: number;
  error: string | null;
  startedAt: number;
  updatedAt: number;
}

export const TEACHER_SUBJECTS: Array<{ value: TeacherSubject; label: string }> = [
  { value: '', label: '全部学科' },
  { value: '数学', label: '数学' },
  { value: '语文', label: '语文' },
  { value: '英语', label: '英语' },
  { value: '科学', label: '科学' },
  { value: '通用', label: '通用' },
];

export interface UserInfo {
  id: number;
  username: string;
  displayName: string;
  mustChangePassword: boolean;
  role: UserRole;
  subject: TeacherSubject;
  credits: number;
  isActive: boolean;
  createdAt: string;
}

export interface GamePlanItem {
  id?: string | number;
  question: string;
  options?: string[];
  answer: string;
  category?: string;
  hint?: string;
}

export interface GamePlan {
  title: string;
  grade: string;
  subject: string;
  playMode: 'single' | 'dual-pk' | 'class' | 'demo';
  summary: string;
  rules: string[];
  theme: string;
  items: GamePlanItem[];
}

export interface GameSummary {
  id: string;
  title: string;
  shortCode: string;
  currentVersionId: number | null;
  playCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface GameVersion {
  id: number;
  gameId: string;
  versionNum: number;
  editType: 'create' | 'chat_edit' | 'data_edit' | 'auto_repair' | 'manual_repair' | 'rollback' | 'clone';
  prompt: string;
  planJson: string | null;
  htmlCode: string;
  promptTokens: number;
  cachedTokens: number;
  cacheWriteTokens?: number;
  completionTokens: number;
  reasoningTokens?: number;
  modelName?: string;
  officialYuan?: number;
  creditsCost: number;
  createdAt: string;
}

export interface ModelPricingItem {
  model: string;
  inputPerM: number;
  cacheHitPerM: number;
  cacheWritePerM: number;
  outputPerM: number;
  note: string;
  updatedAt?: string;
}

export interface AvailableModelInfo {
  id: string;
  ownedBy?: string;
}

export interface TemplateDemo {
  templateId: string;
  gameId: string;
  shortCode: string;
  title: string;
  updatedAt: string;
}

export interface AdminGameOption {
  id: string;
  title: string;
  shortCode: string;
  username: string;
  playCount: number;
  updatedAt: string;
}

export interface GameMessage {
  id: number;
  gameId: string;
  role: 'user' | 'assistant' | 'system';
  tone?: 'success' | 'error' | 'repair' | 'data' | 'rollback' | 'info' | null;
  text: string;
  meta?: string | null;
  plan?: GamePlan | null;
  mathFixedCount?: number;
  createdAt: string;
}

export interface GameDetail extends GameSummary {
  currentVersion: GameVersion | null;
  versions: Array<Omit<GameVersion, 'htmlCode'> & { hasHtml: boolean }>;
  messages?: GameMessage[];
  latestPlan?: GamePlan | null;
}

export interface CreditLedgerItem {
  id: number;
  userId: number;
  username?: string;
  gameId: string | null;
  actionType: 'register_bonus' | 'generate' | 'chat_edit' | 'admin_adjust' | 'repair_free';
  deltaCredits: number;
  balanceAfter: number;
  promptTokens: number;
  cachedTokens: number;
  cacheWriteTokens?: number;
  completionTokens: number;
  reasoningTokens?: number;
  modelName?: string;
  officialYuan?: number;
  remark: string;
  createdAt: string;
}

export interface SystemSettings {
  llmBaseUrl: string;
  llmApiKey: string;
  llmModel: string;
  /** Optional dedicated Stage 1 (plan + vision OCR) model; empty = reuse main model */
  planLlmBaseUrl: string;
  planLlmApiKey: string;
  planLlmModel: string;
  planPriceInputPerM: number;
  planPriceCacheHitPerM: number;
  planPriceOutputPerM: number;
  initialRegisterCredits: number;
  priceInputPerM: number;
  priceCacheHitPerM: number;
  priceOutputPerM: number;
  creditsPerYuan: number;
  priceMarkup: number;
  allowRegistration: boolean;
  /** Optional invite code required during teacher registration; empty = open registration */
  registrationInviteCode: string;
}

export interface AdminStats {
  totalUsers: number;
  totalGames: number;
  totalVersions: number;
  totalPromptTokens: number;
  totalCachedTokens: number;
  totalCompletionTokens: number;
  totalCreditsSpent: number;
  todayTokens: number;
  todayGames: number;
}

export interface LLMPreset {
  id: string;
  name: string;
  baseUrl: string;
  defaultModel: string;
  suggestedModels: string[];
}

export const LLM_PRESETS: LLMPreset[] = [
  {
    id: 'deepseek',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    suggestedModels: ['deepseek-chat', 'deepseek-reasoner'],
  },
  {
    id: 'qwen',
    name: '通义千问 (阿里云百炼)',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen-plus',
    suggestedModels: ['qwen-plus', 'qwen-max', 'qwen-turbo', 'qwen3-coder-plus'],
  },
  {
    id: 'zhipu',
    name: '智谱清言 (BigModel)',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-4-plus',
    suggestedModels: ['glm-4-plus', 'glm-4-air', 'glm-4-flash'],
  },
  {
    id: 'kimi',
    name: 'Moonshot Kimi',
    baseUrl: 'https://api.moonshot.cn/v1',
    defaultModel: 'moonshot-v1-32k',
    suggestedModels: ['moonshot-v1-8k', 'moonshot-v1-32k'],
  },
  {
    id: 'gemini',
    name: 'Google Gemini (OpenAI 兼容)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-2.5-flash',
    suggestedModels: ['gemini-2.5-flash', 'gemini-2.5-pro'],
  },
  {
    id: 'openai',
    name: 'OpenAI / 自定义兼容接口',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    suggestedModels: ['gpt-4o-mini', 'gpt-4o'],
  },
];

export interface ExamplePrompt {
  label: string;
  subject: string;
  grade: string;
  prompt: string;
}

export const EXAMPLE_PROMPTS: ExamplePrompt[] = [
  {
    label: '乘法双人拔河 PK',
    subject: '数学',
    grade: '二年级',
    prompt: '面向二年级数学，练习表内乘法口诀。做一款双人同屏拔河PK游戏，左右两名同学同时在白板上抢答，答对一次绳子往自己那边拉一格，先拉到终点赢，共12道题。',
  },
  {
    label: '易错生字打地鼠',
    subject: '语文',
    grade: '三年级',
    prompt: '面向三年级语文，辨析常见形近字和错别字（如“辨/辩/瓣”“已/己”“在/再”等）。做成森林打地鼠小游戏，屏幕上方给出带空缺的词语和语音提示，地鼠冒出来举着候选字，拍中正确的加分。',
  },
  {
    label: '水果动物单词消消乐',
    subject: '英语',
    grade: '四年级',
    prompt: '面向四年级英语，练习常见动物和水果单词。做成翻翻乐配对消消乐，卡片一边是英文单词（点击能读出发音）一边是中文和Emoji图标，全部配对成功放礼花，共8组单词。',
  },
  {
    label: '垃圾分类拖拽小能手',
    subject: '科学',
    grade: '一年级',
    prompt: '面向一年级科学和道法课，练习垃圾分类（可回收物、厨余垃圾、有害垃圾、其他垃圾）。学生用手指把常见生活物品图标拖进下方四个彩色垃圾桶里，分对表扬并朗读名称，共10个物品。',
  },
];
