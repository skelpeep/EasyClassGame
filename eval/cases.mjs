/**
 * 15 curated elementary-school classroom game benchmark cases spanning all subjects,
 * play modes (dual-pk, single, class, drag-drop, audio), templates, and freeform prompts.
 */
export const BENCHMARK_CASES = [
  // ================= 数学（4） =================
  {
    id: 'math-tug-pk',
    name: '数学 · 二年级乘法双人拔河 PK',
    subject: '数学',
    grade: '二年级',
    templateId: 'tug-of-war-pk',
    minItems: 8,
    expectDualTouch: true,
    prompt:
      '面向二年级数学，练习表内乘法口诀。做一款双人同屏拔河PK游戏，左右两名同学同时在白板上抢答，答对一次绳子往自己那边拉一格，先拉到终点赢，共10道题。',
  },
  {
    id: 'math-balloon-pop',
    name: '数学 · 一年级 20 以内凑十法气球',
    subject: '数学',
    grade: '一年级',
    templateId: 'balloon-pop-rush',
    minItems: 8,
    prompt:
      '面向一年级数学，练习20以内进位加法和凑十法。做成游乐园气球大作战，顶部大字给出目标得数，下方飘起写着不同算式的大气球，拍破正确算式加分，共8轮。',
  },
  {
    id: 'math-fraction-pizza',
    name: '数学 · 三年级披萨切分认识分数',
    subject: '数学',
    grade: '三年级',
    templateId: 'math-fraction-pizza',
    minItems: 6,
    prompt:
      '面向三年级数学，初步认识几分之几。做成披萨涂色小游戏，顶部给出目标分数（如 3/8、2/5），中间是大号均分SVG披萨，学生点击扇区涂色后提交检验，共6题。',
  },
  {
    id: 'math-freeform-clock',
    name: '数学 · 自由描述（无模板）二年级钟表整点半点',
    subject: '数学',
    grade: '二年级',
    templateId: null,
    minItems: 8,
    prompt:
      '面向二年级数学认识钟表（整点与半点），做一个护眼卡通时钟认读游戏，中间画超大清晰带指针的SVG时钟，下方4个大按钮选时间，答对朗读时间并加分，共8题。',
  },

  // ================= 语文（3） =================
  {
    id: 'cn-whack-hanzi',
    name: '语文 · 三年级易错形近字打地鼠',
    subject: '语文',
    grade: '三年级',
    templateId: 'whack-a-mole-hanzi',
    minItems: 8,
    prompt:
      '面向三年级语文，辨析常见形近字与错别字（如辨/辩/瓣、已/己、在/再、带/戴）。做成森林打地鼠游戏，上方给出带空缺词语，地鼠举着候选汉字冒出，拍中正确的加分，共8题。',
  },
  {
    id: 'cn-sentence-blocks',
    name: '语文 · 二年级连词成句积木拼装',
    subject: '语文',
    grade: '二年级',
    templateId: 'cn-sentence-blocks',
    minItems: 6,
    prompt:
      '面向二年级语文，练习把词语连成通顺的完整句子。屏幕下方散落彩色词语积木，学生依次点击拼到上方句子横线上，拼完点检查并语音朗读整句，共6题。',
  },
  {
    id: 'cn-poetry-connect',
    name: '语文 · 四年级古诗词上下句连线',
    subject: '语文',
    grade: '四年级',
    templateId: 'poetry-match-connect',
    minItems: 6,
    prompt:
      '面向四年级语文，复习课内必背古诗词名句。做成国风诗句配对游戏，左侧展示上句、右侧展示打乱的下句，依次点击配对成功并朗读整联诗句，共6组。',
  },

  // ================= 英语（3） =================
  {
    id: 'en-memory-flip',
    name: '英语 · 四年级动物水果翻翻乐',
    subject: '英语',
    grade: '四年级',
    templateId: 'memory-flip-cards',
    minItems: 6,
    prompt:
      '面向四年级英语，练习常见动物和水果单词。做成翻翻乐配对消消乐，卡片一边是英文单词（翻开自动朗读发音），另一边是中文和Emoji图标，共6组12张卡片。',
  },
  {
    id: 'en-audio-bubble',
    name: '英语 · 三年级听音戳泡泡（颜色与文具）',
    subject: '英语',
    grade: '三年级',
    templateId: 'audio-bubble-pop',
    minItems: 8,
    prompt:
      '面向三年级英语，练习颜色与文具单词（red, blue, yellow, pen, book, ruler, bag, pencil）。每题自动朗读英文并支持重播，从飘浮的4个大泡泡中拍破对应单词，共8题。',
  },
  {
    id: 'en-dialogue-劇場',
    name: '英语 · 五年级日常情景对话补全',
    subject: '英语',
    grade: '五年级',
    templateId: 'en-dialogue-bubbles',
    minItems: 6,
    prompt:
      '面向五年级英语，练习校园日常交际对话（问候、点餐、问路、周末计划）。上方两个卡通角色对话气泡展示问句并朗读，下方3个大答句气泡选出最恰当应答，共6题。',
  },

  // ================= 科学（2） =================
  {
    id: 'sci-trash-drag',
    name: '科学 · 一年级垃圾分类拖拽小能手',
    subject: '科学',
    grade: '一年级',
    templateId: 'drag-classify-bins',
    minItems: 8,
    prompt:
      '面向一年级科学课，练习垃圾分类（可回收物、厨余垃圾、有害垃圾、其他垃圾）。学生用手指把常见生活物品图标拖进或点击送入下方四个彩色垃圾桶里，共8个物品。',
  },
  {
    id: 'sci-states-matter',
    name: '科学 · 三年级水的三态变化实验台',
    subject: '科学',
    grade: '三年级',
    templateId: 'sci-states-of-matter',
    minItems: 6,
    prompt:
      '面向三年级科学，认识固态、液态、气态及融化、蒸发、凝固现象。做成温度实验台互动挑战，给出生活中的物态变化情景，选出对应状态或变化名称并展示温度计动画，共6题。',
  },

  // ================= 通用（2） =================
  {
    id: 'gen-blind-box',
    name: '通用 · 课堂盲盒大挑战（混合常识）',
    subject: '通用',
    grade: '全年级',
    templateId: 'gen-blind-box-wall',
    minItems: 8,
    prompt:
      '面向小学班会安全教育课，做成9格趣味盲盒翻牌答题游戏（8道校园防溺水/交通/用电安全选择题 + 1个幸运免答加星盲盒），点击盲盒拆开答题赢星星。',
  },
  {
    id: 'gen-true-false-bridge',
    name: '通用 · 过河判断独木桥（易错辨析）',
    subject: '通用',
    grade: '三年级',
    templateId: 'gen-true-false-bridge',
    minItems: 8,
    prompt:
      '面向三年级综合复习课，做成小动物过河判断对错游戏。屏幕给出生活与学习常识陈述，下方超大绿色“对 ✓”和红色“错 ✗”两个按钮，答对小动物跳到下一块木板过河，共8题。',
  },

  // ================= 自由创意无模板（1） =================
  {
    id: 'freeform-multi-subject',
    name: '综合 · 自由描述（无模板）口算极速闯关',
    subject: '数学',
    grade: '四年级',
    templateId: null,
    minItems: 8,
    prompt:
      '面向四年级数学，练习三位数加减法与整十数口算。不用指定模板，请你设计一款童趣火车进站主题的课堂互动游戏，答对一题小火车向前开过一站，共8题，最后总结错题。',
  },
];
