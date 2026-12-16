export type TemplateSubject = '数学' | '语文' | '英语' | '科学' | '通用';

export interface GameTemplate {
  id: string;
  name: string;
  tagline: string;
  emoji: string;
  subject: TemplateSubject;
  grade: string;
  playMode: 'single' | 'dual-pk' | 'class' | 'demo';
  playModeLabel: string;
  duration: string;
  highlights: string[];
  accentBg: string;
  defaultPrompt: string;
  /** Structural guidance appended to AI prompts so the generated HTML5 follows this template's exact feel */
  blueprint: string;
}

export const GAME_TEMPLATES: GameTemplate[] = [
  // ======================== 数学（10套） ========================
  {
    id: 'tug-of-war-pk',
    name: '双人同屏拔河 PK',
    tagline: '左右分屏同时触控抢答，答对把绳子往自己这边拉一格，课堂气氛拉满',
    emoji: '🪢',
    subject: '数学',
    grade: '二年级',
    playMode: 'dual-pk',
    playModeLabel: '双人同屏 PK',
    duration: '3~5 分钟',
    highlights: ['双人多点触控', '实时拔河动画', '自动数学验算'],
    accentBg: 'from-[#e4efe9] to-[#f4f8f5]',
    defaultPrompt:
      '面向二年级数学，练习表内乘法口诀。做一款双人同屏拔河PK游戏，左右两名同学同时在白板上抢答，答对一次绳子往自己那边拉一格，先拉到终点赢，共12道题。',
    blueprint:
      '【模板结构：双人同屏拔河 PK】上方居中绘制大号横向拔河赛道与动态红旗/绳结SVG动画（范围-5到+5）；下半屏严格左右 50%/50% 对称分屏为蓝队（左）和红队（右），各自独立显示当前题目和4个大号选项按钮；必须用 pointerdown + pointerId 确保两名学生同时拍白板互不阻塞；答对拉绳+WB.sfx.correct()，答错短暂冻结0.8秒并记录错题，先拉满5格触发胜利礼花与WB.showSummary()。',
  },
  {
    id: 'space-rocket-climb',
    name: '太空火箭算术闯关',
    tagline: '每答对一题火箭点火飞升一级星球，全员合力冲刺登月放烟花',
    emoji: '🚀',
    subject: '数学',
    grade: '三年级',
    playMode: 'class',
    playModeLabel: '全班闯关',
    duration: '4~5 分钟',
    highlights: ['火箭升空动画', '阶梯星球进度', '护眼星空配色'],
    accentBg: 'from-[#e4efe9] to-[#e9f1f7]',
    defaultPrompt:
      '面向三年级数学，练习两位数乘一位数口算。做成太空火箭闯关游戏，左边是10级星球轨道和可爱小火箭，右边出题和4个大选项，答对一题火箭点火上升一级，全部答对成功登月放烟花，共10题。',
    blueprint:
      '【模板结构：太空火箭闯关】采用护眼深蓝渐变星空+柔和浅色答题卡；左侧约32%宽度绘制竖向阶梯轨道与可平滑移动的SVG小火箭（带喷火动画）；右侧68%为大号题目卡片与2×2超大选项按钮（位于中下半屏）；答对火箭升一格+WB.sfx.correct()，答错轻晃提示+WB.recordMistake()，全部完成登月放礼花并调用WB.showSummary()。',
  },
  {
    id: 'balloon-pop-rush',
    name: '凑十法气球大作战',
    tagline: '顶部给出目标得数，拍破写有对应算式的上升大气球，低年级超爱',
    emoji: '🎈',
    subject: '数学',
    grade: '一年级',
    playMode: 'single',
    playModeLabel: '节奏速算',
    duration: '3 分钟',
    highlights: ['气球上升动效', '凑十/口算专项', '节奏舒缓防焦虑'],
    accentBg: 'from-[#fbe9e5] to-[#fcf5f2]',
    defaultPrompt:
      '面向一年级数学，练习20以内加减法和凑十法。做成游乐园气球大作战，顶部大字给出目标得数（如“请拍破得数是 10 的气球”），屏幕下方缓慢飘起写着不同算式的大号彩色气球，拍破正确的气球加分，共10轮。',
    blueprint:
      '【模板结构：算术气球大作战】浅蓝晴空与白云背景；顶部醒目目标牌显示本轮目标得数；中下部4~5个超大彩色SVG气球（含气球绳与大字算式）缓慢轻柔上升浮动；拍中正确算式气球触发爆裂星星+WB.sfx.pop()+WB.sfx.correct()；拍错气球轻晃显示正确得数并WB.recordMistake()；共10轮结束结算。',
  },
  {
    id: 'math-clock-master',
    name: '拨动指针认时间',
    tagline: '大号可交互卡通钟表，支持看钟选时刻或按目标时间拨动分针时针',
    emoji: '⏰',
    subject: '数学',
    grade: '二年级',
    playMode: 'single',
    playModeLabel: '教具互动挑战',
    duration: '4~5 分钟',
    highlights: ['大号 SVG 时钟', '整点/半点/几分', '语音报时反馈'],
    accentBg: 'from-[#fcf1d4] to-[#f8f9f0]',
    defaultPrompt:
      '面向二年级数学，练习认识钟表（整点、半点、几时几分）。屏幕上展示超大清晰带刻度SVG卡通时钟，给出时间题目（如“请选出钟面表示的时间”或“3时30分”），下方提供4个大号电子时间选项，答对语音报时加分，共10题。',
    blueprint:
      '【模板结构：认识钟表互动】屏幕中上部居中渲染超大清晰SVG表盘（直径>=260px，清晰1~12数字、60小格刻度、粗短红时针、细长蓝分针，平滑旋转）；下半屏放置4个大号数字时刻选项按钮（支持朗读时间）；答对钟表欢快摇铃+WB.sfx.correct()+WB.speak()，答错高亮正确刻度并WB.recordMistake()。',
  },
  {
    id: 'math-fraction-pizza',
    name: '披萨切分认识分数',
    tagline: '点击给圆形披萨或巧克力块涂色，直观理解几分之一与几分之几',
    emoji: '🍕',
    subject: '数学',
    grade: '三年级',
    playMode: 'single',
    playModeLabel: '可视化涂色',
    duration: '4~5 分钟',
    highlights: ['点击扇区涂色', '直观分数概念', '即时图形校验'],
    accentBg: 'from-[#fcf1d4] to-[#fdf3e7]',
    defaultPrompt:
      '面向三年级数学，初步认识分数（几分之一、几分之几）。做成披萨涂色小游戏，顶部给出目标分数（如“请点击披萨块，涂出 3/8”），中间是大号均分SVG披萨，学生点击扇区上色或取消，点“我涂好了”判定对错，共8题。',
    blueprint:
      '【模板结构：分数披萨涂色】顶部大字展示标准竖排分数（分子/分数线/分母）与朗读按钮；中部绘制超大SVG均分圆形披萨或矩形蛋糕，每块扇区支持pointerdown独立点击切换选中高亮色，实时显示“已选 X 块 / 共 Y 块”；底部放超大“提交检验”按钮，对错即时反馈并调用WB.sfx与WB.recordMistake()。',
  },
  {
    id: 'math-scale-balance',
    name: '天平砝码等式平衡',
    tagline: '左右托盘放数字与未知数砝码，放入正确砝码让倾斜天平恢复平衡',
    emoji: '⚖️',
    subject: '数学',
    grade: '五年级',
    playMode: 'single',
    playModeLabel: '方程直观演示',
    duration: '4~5 分钟',
    highlights: ['动态倾斜天平', '简易方程求解', '等量代换思维'],
    accentBg: 'from-[#e4efe9] to-[#eff4f7]',
    defaultPrompt:
      '面向五年级数学，练习简易方程与等式性质（如 x + 12 = 25、3x = 24）。做成天平平衡小游戏，上方SVG天平左右托盘显示算式与数字，下方给出4个砝码选项，点击合适砝码放上托盘让天平恢复水平平衡，共10题。',
    blueprint:
      '【模板结构：天平平衡方程】中上部绘制动态SVG金属天平（根据重量差倾斜旋转动画），左盘放未知数/算式礼盒，右盘放目标数值砝码；下半屏4个大号砝码按钮供点击选择；选对砝码飞入托盘、横梁平稳归零变绿+WB.sfx.correct()，选错天平剧烈倾斜提示“太重/太轻”并WB.recordMistake()。',
  },
  {
    id: 'math-shape-builder',
    name: '几何图形分类与面积',
    tagline: '识别锐角直角钝角、三角形平行四边形特征或心算图形周长面积',
    emoji: '📐',
    subject: '数学',
    grade: '四年级',
    playMode: 'single',
    playModeLabel: '图形拖拽/判别',
    duration: '4 分钟',
    highlights: ['高清 SVG 几何图', '标清边长与角度', '拖拽或点击双操作'],
    accentBg: 'from-[#e6edf7] to-[#f1f6f3]',
    defaultPrompt:
      '面向四年级数学，复习角的分类（锐角、直角、钝角、平角）与常见平面图形特征。屏幕上呈现高清SVG几何图形卡片，学生将其拖入或点击送入下方对应的几何分类框，答对弹出性质小贴士，共10题。',
    blueprint:
      '【模板结构：几何图形实验室】方格纸淡色背景；中部展示带有清晰顶点、边长或角度弧线标注的大号SVG图形卡片；底部排布4个大号几何分类框（同时支持PointerEvents拖拽与点击投放）；答对展示简短几何结论+WB.sfx.correct()，答错高亮关键角度/边长特征并WB.recordMistake()。',
  },
  {
    id: 'math-supermarket-change',
    name: '小小超市算账找零',
    tagline: '生活购物情景买文具和水果，点击纸币硬币凑出正确总价或找零',
    emoji: '🛒',
    subject: '数学',
    grade: '二年级',
    playMode: 'single',
    playModeLabel: '生活情景应用',
    duration: '4~5 分钟',
    highlights: ['元角分生活题', '卡通货架商品', '趣味收银音效'],
    accentBg: 'from-[#fcf1d4] to-[#f2f7ec]',
    defaultPrompt:
      '面向二年级数学，练习人民币元角分计算与简单购物找零。做成小小超市收银员游戏，货架上给出1~2件带标价的商品（如铅笔1元5角、笔记本3元5角）及顾客付款金额，学生从下方4个金额牌中拍选正确的总价或应找零钱，共10题。',
    blueprint:
      '【模板结构：小小超市收银台】温馨童趣小卖部货架UI；中上部用大号商品卡片展示Emoji物品+醒目标价签+顾客付款提示；下半屏4个仿真价签/钱币按钮供大屏点击；答对响起清脆收银音效+WB.sfx.correct()，答错温和展示竖式拆解提示并WB.recordMistake()。',
  },
  {
    id: 'math-24-card-battle',
    name: '巧算 24 点卡牌挑战',
    tagline: '给出 4 张扑克数字牌，选出能凑成 24 的正确算式，锻炼巧算思维',
    emoji: '🂡',
    subject: '数学',
    grade: '四年级',
    playMode: 'class',
    playModeLabel: '全班思维挑战',
    duration: '5 分钟',
    highlights: ['大号扑克卡牌', '四则混合运算', '巧算思路提示'],
    accentBg: 'from-[#fbe9e5] to-[#f9f4eb]',
    defaultPrompt:
      '面向四年级数学，训练四则混合运算与思维敏捷度。做成巧算24点卡牌挑战，每题亮出4张大号卡通扑克数字牌（如 3、4、6、8），下方给出4个不同算式选项（只有1个结果等于24且用全了4张牌），并附“查看巧算提示”按钮，共8题。',
    blueprint:
      '【模板结构：24点卡牌挑战】绿色桌布护眼配色；上部横向展示4张大号圆角扑克牌（带花色与超大数字）；中部提供可选“💡 思考提示”按钮；下半屏2×2超大算式选项按钮（括号清晰）；答对扑克翻星+WB.sfx.correct()，答错展示算式得数并WB.recordMistake()。',
  },
  {
    id: 'math-racing-sprint',
    name: '双人赛车口算冲刺',
    tagline: '左右两名同学同屏答题加速，小赛车在双车道飞驰冲向终点线',
    emoji: '🏎️',
    subject: '数学',
    grade: '全年级',
    playMode: 'dual-pk',
    playModeLabel: '双人同屏竞速',
    duration: '3~4 分钟',
    highlights: ['双车道加速动画', '多点触控零冲突', '适合任意口算'],
    accentBg: 'from-[#e4efe9] to-[#fcf1d4]',
    defaultPrompt:
      '面向小学三年级数学，练习100以内加减法与表内乘除混合口算。做成双人同屏赛车冲刺游戏，顶部两条横向跑道分别有蓝车和红车，下半屏左右分屏同时答题，每答对一题赛车往前冲刺一格，先跑完8格冲过格子旗获胜，共16道题库。',
    blueprint:
      '【模板结构：双人赛车竞速】顶部约30%高度绘制双车道横向赛道、起点线、终点格子旗和两辆SVG卡通小赛车（带尾气加速动画）；下半屏严格左右50%/50%分屏，各自独立出题与4个大选项，强制用 pointerdown + pointerId 实现双人同时触控；率先抵达终点触发冠军奖杯动画与WB.showSummary()。',
  },

  // ======================== 语文（10套） ========================
  {
    id: 'whack-a-mole-hanzi',
    name: '森林打地鼠辨字',
    tagline: '顶部出词句空缺，地鼠举着候选字冒头，眼疾手快拍中正确生字',
    emoji: '🐹',
    subject: '语文',
    grade: '三年级',
    playMode: 'single',
    playModeLabel: '单人/轮流挑战',
    duration: '3~4 分钟',
    highlights: ['地鼠钻洞动效', '形近字/易错字', '趣味连击加分'],
    accentBg: 'from-[#fbe9e5] to-[#fdf4f1]',
    defaultPrompt:
      '面向三年级语文，辨析常见形近字和错别字（如“辨/辩/瓣”“已/己”“在/再”“像/象”等）。做成森林打地鼠小游戏，屏幕上方给出带空缺的词语和语音提示，地鼠冒出来举着候选字，拍中正确的加分，共10题。',
    blueprint:
      '【模板结构：森林打地鼠辨字】顶部横幅大字显示带括号空缺的词语（带喇叭按钮调用WB.speak朗读）；下方柔和绿草坪背景上排布6个大号圆润土洞（2行×3列），每次同时冒出3~4只可爱SVG地鼠举着不同候选字牌；拍中正确字牌弹出星星+WB.sfx.correct()，拍错地鼠晃头提示正确字并调用WB.recordMistake()。',
  },
  {
    id: 'poetry-match-connect',
    name: '古诗名句连连看',
    tagline: '左右两列上下句点击连线配对，配对成功高亮吟诵，适合语文复习',
    emoji: '📜',
    subject: '语文',
    grade: '五年级',
    playMode: 'class',
    playModeLabel: '上台配对连线',
    duration: '4~5 分钟',
    highlights: ['国风宣纸配色', 'SVG 彩线连接', '整句朗读复盘'],
    accentBg: 'from-[#f4efe4] to-[#faf7f0]',
    defaultPrompt:
      '面向五年级语文，复习必背经典古诗上下句配对。做成典雅国风宣纸风格的古诗连连看，左边5句上句，右边打乱顺序的5句下句，分两轮共10组诗句，点击左右卡片连线消除并朗读整句古诗。',
    blueprint:
      '【模板结构：古诗连连看】典雅暖宣纸底色配楷体大字；每轮屏幕左右两列各展示5张大号诗句书签卡片，中间留出SVG连线画布；先点左侧上句再点右侧下句，匹配成功绘制优美彩线并调用WB.speak(整句,"zh-CN")+WB.sfx.correct()，配错短红线闪动后消失并记录错题；分轮完成全部诗句后总结。',
  },
  {
    id: 'cn-pinyin-train',
    name: '拼音声韵母小火车',
    tagline: '把拼音卡片拖进“声母 / 韵母 / 整体认读”三节彩色车厢，一年级刚需',
    emoji: '🚂',
    subject: '语文',
    grade: '一年级',
    playMode: 'single',
    playModeLabel: '分类拖拽互动',
    duration: '3~5 分钟',
    highlights: ['四线三格大字', '点击自动读音', '拖拽+点击双操作'],
    accentBg: 'from-[#e4efe9] to-[#fcf1d4]',
    defaultPrompt:
      '面向一年级语文，练习汉语拼音分类（声母、单韵母/复韵母、整体认读音节）。做成拼音小火车游戏，屏幕中间出现带四线格的大号拼音卡片（点击可语音朗读），学生拖入或点击送入下方三节彩色火车车厢，共12个拼音。',
    blueprint:
      '【模板结构：拼音小火车分类】上方童趣轨道与车头；中部大号四线三格卡片展示拼音字母（超大无衬线清晰字体，注意a/g规范字形）；底部3节大号彩色车厢（声母、韵母、整体认读），同时支持PointerEvents拖拽和点击投放；分对车厢亮灯鸣笛+WB.sfx.correct()，分错弹回提示并WB.recordMistake()。',
  },
  {
    id: 'cn-radical-factory',
    name: '偏旁部首造字工坊',
    tagline: '把左侧偏旁和右侧独体字组合成田字格里的规范新汉字，识字超高效',
    emoji: '🧩',
    subject: '语文',
    grade: '二年级',
    playMode: 'class',
    playModeLabel: '合体造字互动',
    duration: '4 分钟',
    highlights: ['规范田字格呈现', '组词造句朗读', '识字规律强化'],
    accentBg: 'from-[#fbe9e5] to-[#f4efe4]',
    defaultPrompt:
      '面向二年级语文，练习“青、包、巴、马”等字族加偏旁识字（如氵+青=清、讠+青=请、日+青=晴）。做成偏旁造字工坊，给出词语提示和右侧基础字，学生从下方4个偏旁积木中拍选正确偏旁拼合进田字格变成新字并朗读词语，共10题。',
    blueprint:
      '【模板结构：偏旁造字工坊】书香作业本风格；顶部展示待补全的词语和含义提示；中部绘制超大红色虚线田字格，左边虚位等待偏旁、右边固定基础字；下方4个大号木质偏旁积木按钮，选对后偏旁飞入合成规范大字并WB.speak(新词,"zh-CN")+WB.sfx.correct()，选错轻晃提示并WB.recordMistake()。',
  },
  {
    id: 'cn-idiom-solitaire',
    name: '成语接龙闯关桥',
    tagline: '石桥连环出成语空缺，拍选正确汉字把成语桥一路铺到对岸',
    emoji: '🌉',
    subject: '语文',
    grade: '四年级',
    playMode: 'class',
    playModeLabel: '接龙闯关',
    duration: '4~5 分钟',
    highlights: ['首尾接龙可视化', '成语释义卡片', '水墨清新画风'],
    accentBg: 'from-[#e4efe9] to-[#f4efe4]',
    defaultPrompt:
      '面向四年级语文，积累常见四字成语与成语接龙。做成成语闯关桥游戏，每关展示一个缺1字的四字成语（首字承接上一题尾字）和简短释义，学生从下方4个汉字印章中拍中正确汉字填补空缺并推进石桥进度，共10个成语。',
    blueprint:
      '【模板结构：成语接龙桥】顶部展示横向已接通的成语接龙进度链；中部用4个超大田字格展示当前成语（其中1格闪烁问号）+ 一句话白话释义；下半屏4个大号汉字印章按钮；答对补全整词并WB.speak(成语,"zh-CN")+WB.sfx.correct()，答错展示正确字并WB.recordMistake()。',
  },
  {
    id: 'cn-polyphone-catcher',
    name: '多音字果园采摘',
    tagline: '看具体词语语境，点击摘下写着正确带调拼音的大苹果',
    emoji: '🍎',
    subject: '语文',
    grade: '三年级',
    playMode: 'single',
    playModeLabel: '语境辨音',
    duration: '3~4 分钟',
    highlights: ['标红多音字语境', '带声调标准拼音', '果篮收集动画'],
    accentBg: 'from-[#fbe9e5] to-[#e4efe9]',
    defaultPrompt:
      '面向三年级语文，辨析小学高频多音字（如“还 hái/huán、兴 xīng/xìng、假 jiǎ/jià、重 zhòng/chóng、发 fā/fà”等）。做成果园摘苹果游戏，上方给出完整词语并高亮标红多音字，下方大树挂着写有不同带调拼音的大苹果，拍中正确拼音收入果篮，共10题。',
    blueprint:
      '【模板结构：多音字果园】顶部大字展示词语（目标多音字放大加红底高亮）；下方绿色卡通果树挂着2~4个超大红苹果/金梨子，上面清晰写着带标准声调的拼音；拍中正确苹果落入底部果篮+WB.sfx.correct()+WB.speak(词语,"zh-CN")，拍错晃落提示正确读音并WB.recordMistake()。',
  },
  {
    id: 'cn-sentence-blocks',
    name: '连词成句积木火车',
    tagline: '按语序依次点击打乱的词语积木，拼成完整通顺的句子并朗读检验',
    emoji: '🧱',
    subject: '语文',
    grade: '二年级',
    playMode: 'single',
    playModeLabel: '语序拼接',
    duration: '4~5 分钟',
    highlights: ['点选自动归位', '支持撤回重排', '拼完朗读整句'],
    accentBg: 'from-[#fcf1d4] to-[#e4efe9]',
    defaultPrompt:
      '面向二年级语文，练习“把”字句、“被”字句与常见陈述句连词成句。做成积木拼句游戏，下方散落着5~6块打乱顺序的彩色词语积木，学生依次点击将词语送上上方答题槽拼成通顺句子（点错可点回重排），拼完点检查并朗读整句，共8题。',
    blueprint:
      '【模板结构：连词成句积木】上部为带横线的句子拼装槽（点击已选积木可退回）；下半屏散落大号彩色词语积木块（字体>=28px）；底部放“重置本句”和“检查句子”超大按钮；拼对后高亮标点并WB.speak(完整句子,"zh-CN")+WB.sfx.correct()，拼错展示参考语序并WB.recordMistake()。',
  },
  {
    id: 'cn-synonym-antonym-flip',
    name: '近反义词翻翻乐',
    tagline: '翻牌寻找近义词或反义词好朋友，全班接力配对消除记忆更牢',
    emoji: '🎴',
    subject: '语文',
    grade: '三年级',
    playMode: 'class',
    playModeLabel: '全班接力配对',
    duration: '3~5 分钟',
    highlights: ['3D 翻牌配对', '支持近/反义词', '词义配对朗读'],
    accentBg: 'from-[#f4efe4] to-[#fbe9e5]',
    defaultPrompt:
      '面向三年级语文，巩固常见反义词（如“谦虚-骄傲、寒冷-炎热、宽阔-狭窄、高兴-难过”等）。做成翻翻乐配对消除游戏，共6组12张大号卡片，翻开一对反义词即可消除并朗读这组词，全消放礼花。',
    blueprint:
      '【模板结构：语文词汇翻翻乐】3行×4列（12张）超大圆角纸牌网格铺满中下部；正面典雅书签纹样，翻开显示超大清晰汉字词语并WB.speak(词,"zh-CN")；配对成功金色闪光消除+WB.sfx.correct()，配错停留0.9秒自动盖回并记录错题；全消调用WB.showSummary()。',
  },
  {
    id: 'cn-punctuation-doctor',
    name: '标点符号小医生',
    tagline: '给缺少标点的句子“看病”，拍选逗号、句号、问号、感叹号填入空位',
    emoji: '🩺',
    subject: '语文',
    grade: '四年级',
    playMode: 'single',
    playModeLabel: '句子诊所互动',
    duration: '4 分钟',
    highlights: ['超大清晰标点', '语气语调朗读', '诊所徽章奖励'],
    accentBg: 'from-[#e6edf7] to-[#e4efe9]',
    defaultPrompt:
      '面向四年级语文，练习句末与句中标点符号（，。？！：）的正确使用。做成标点小医生游戏，上方病历本大字显示缺标点的句子（空位闪烁高亮），下方药箱里放着超大号标点按钮，拍选正确标点治好句子并朗读出语气，共10题。',
    blueprint:
      '【模板结构：标点小医生】清新童趣小诊所界面；中上部大号卡片展示完整句子（缺失标点处用醒目虚线方框标出）；下半屏横向排布5个超大圆形标点药丸按钮（， 。 ？ ！ ：），字号>=42px；选对标点跳入空位变绿+WB.sfx.correct()+WB.speak(整句)，选错提示语气特点并WB.recordMistake()。',
  },
  {
    id: 'cn-riddle-lantern',
    name: '红灯笼猜字谜大会',
    tagline: '点击点亮喜庆红灯笼弹出趣味字谜，猜中谜底灯笼绽放烟花',
    emoji: '🏮',
    subject: '语文',
    grade: '全年级',
    playMode: 'class',
    playModeLabel: '趣味文化导入',
    duration: '4~5 分钟',
    highlights: ['国风灯笼摇曳', '课前导入神器', '谜底拆字解析'],
    accentBg: 'from-[#fbe9e5] to-[#fcf1d4]',
    defaultPrompt:
      '面向小学中低年级语文趣味活动课，做成元宵红灯笼猜字谜游戏。界面挂着8盏喜庆摇曳的红灯笼，点击任意灯笼弹出经典字谜（如“一口咬掉牛尾巴——告”“太阳西边下，月亮东边挂——明”）和4个大汉字选项，猜对亮灯放烟花并显示拆字解释，共8个字谜。',
    blueprint:
      '【模板结构：红灯笼猜字谜】暖红金色节日背景；主屏悬挂8盏带编号与微摆动画的SVG红灯笼（已猜中变金色亮灯）；点击灯笼弹出大号谜面卡与4个田字格汉字选项；猜对展示趣味拆字解析+WB.sfx.correct()+WB.speak()，猜错记录错题；全亮后调用WB.showSummary()。',
  },

  // ======================== 英语（10套） ========================
  {
    id: 'memory-flip-cards',
    name: '双面图文翻翻乐',
    tagline: '翻开卡片配对消除，点击英文自动朗读发音，全部消除放礼花',
    emoji: '🃏',
    subject: '英语',
    grade: '四年级',
    playMode: 'class',
    playModeLabel: '全班接力',
    duration: '3~5 分钟',
    highlights: ['3D 翻牌动效', '点击语音朗读', '图文配对消除'],
    accentBg: 'from-[#e6edf7] to-[#f2f6fb]',
    defaultPrompt:
      '面向四年级英语，练习常见动物和水果单词。做成翻翻乐配对消消乐，卡片一边是英文单词（点击能读出发音）一边是中文和Emoji图标，全部配对成功放礼花，共8组单词。',
    blueprint:
      '【模板结构：双面图文翻翻乐】4×4（16张）响应式大卡片网格铺满中下部；CSS 3D flip翻转动画；翻开英文卡自动WB.speak(word,"en-US")；配对成功高亮锁定消除+WB.sfx.correct()，配错停留0.9秒自动翻回并记录错题；全消放礼花并调用WB.showSummary()。',
  },
  {
    id: 'audio-bubble-pop',
    name: '听音戳泡泡大作战',
    tagline: '自动播放英文读音，从飘浮的彩色大泡泡中拍破对应单词',
    emoji: '🫧',
    subject: '英语',
    grade: '三年级',
    playMode: 'single',
    playModeLabel: '听音反应训练',
    duration: '3~4 分钟',
    highlights: ['自动语音朗读', '泡泡飘浮动画', '戳破音效反馈'],
    accentBg: 'from-[#e6edf7] to-[#eef5fb]',
    defaultPrompt:
      '面向三年级英语，练习颜色和文具单词（red, blue, yellow, pen, book, ruler等）。做成听音戳泡泡小游戏，每题自动朗读英文单词并可点喇叭重播，屏幕中漂浮4个大号彩色泡泡，拍破写着对应单词的泡泡得分，共10题。',
    blueprint:
      '【模板结构：听音戳泡泡】顶部居中超大“🔊 听发音 / 重播”按钮与中文提示开关；主画布4个超大彩色半透明泡泡（直径>=130px）缓慢轻柔浮动不重叠；每题自动WB.speak(word,"en-US")；拍中正确泡泡产生爆裂粒子+WB.sfx.pop()+WB.sfx.correct()，拍错泡泡抖动变淡并WB.recordMistake()。',
  },
  {
    id: 'en-spelling-bee-blocks',
    name: '字母积木拼单词',
    tagline: '看图听英文发音，依次点击打乱的字母方块拼出完整单词',
    emoji: '🐝',
    subject: '英语',
    grade: '四年级',
    playMode: 'single',
    playModeLabel: '单词拼写强化',
    duration: '4~5 分钟',
    highlights: ['字母方块点击', '自动朗读拼读', '支持退格重拼'],
    accentBg: 'from-[#fcf1d4] to-[#eef5fb]',
    defaultPrompt:
      '面向四年级英语，训练核心词汇拼写（如 apple, tiger, school, pencil, water, sunny, family, friend）。做成小蜜蜂拼单词游戏，上方展示Emoji图+中文+喇叭发音按钮和字母空槽，下方给出打乱的彩色字母方块，依次点击拼出正确单词，共8个单词。',
    blueprint:
      '【模板结构：字母积木拼词】蜂蜜暖黄童趣主题；顶部Emoji+中文释义+🔊发音按钮；中部显示对应字母数的填字槽（点击槽内字母可退回）；下半屏展示打乱的大号彩色字母砖块（>=72px）；拼完自动判定，拼对WB.speak(word,"en-US")+WB.sfx.correct()，拼错标红提示正确拼写并WB.recordMistake()。',
  },
  {
    id: 'en-phonics-frog-jump',
    name: '自然拼读青蛙过河',
    tagline: '按相同元音或字母组合发音选荷叶，帮小青蛙一路跳到对岸',
    emoji: '🐸',
    subject: '英语',
    grade: '三年级',
    playMode: 'single',
    playModeLabel: '自然拼读辨音',
    duration: '4 分钟',
    highlights: ['CVC/字母组合', '青蛙跳跃动画', '逐词标准朗读'],
    accentBg: 'from-[#e4efe9] to-[#e6edf7]',
    defaultPrompt:
      '面向三年级英语自然拼读（Phonics），练习短元音 a/e/i/o/u 与常见字母组合（如 cat/hat/map, dog/box/hot）。做成青蛙过河游戏，顶部给出目标发音例词（如与 cat 含相同元音发音），池塘中3片荷叶写着不同单词（点喇叭可听读音），拍中正确荷叶让小青蛙跳过去，共10题。',
    blueprint:
      '【模板结构：自然拼读青蛙过河】清新池塘水面背景；顶部大号目标音素与例词卡（带发音按钮）；中下部绘制河道荷叶与可爱SVG小青蛙，每轮3~4片大号荷叶显示大字英文单词；拍对荷叶小青蛙弹跳落叶+WB.speak()+WB.sfx.correct()，拍错荷叶起水花提示并WB.recordMistake()。',
  },
  {
    id: 'en-dialogue-bubbles',
    name: '情景对话补全剧场',
    tagline: '两个卡通小人说日常英语对话，帮回答方选出最恰当的应答句',
    emoji: '💬',
    subject: '英语',
    grade: '五年级',
    playMode: 'class',
    playModeLabel: '口语情景演练',
    duration: '4~5 分钟',
    highlights: ['漫画气泡剧场', '真实校园情景', '全句英语朗读'],
    accentBg: 'from-[#e6edf7] to-[#f9f4f8]',
    defaultPrompt:
      '面向五年级英语，练习日常交际对话（问候、问路、购物、点餐、谈论周末计划）。做成情景对话小剧场，上方两位卡通角色气泡展示上句问话并自动朗读英文，下方给出3个大号英文答句选项，选对后角色朗读答句欢呼，共8组对话。',
    blueprint:
      '【模板结构：英语情景对话剧场】上部绘本舞台展示左右两位卡通角色和大号对话气泡（左方显示问句+🔊按钮，右方待填入）；下半屏3个全宽大号答句气泡按钮；选对后填入右气泡并调用WB.speak(答句,"en-US")+WB.sfx.correct()，选错温和解释原因并WB.recordMistake()。',
  },
  {
    id: 'en-word-category-truck',
    name: '英语词汇分类货车',
    tagline: '把英文单词卡片拖入对应的主题货车（Food / Animal / Body / Color）',
    emoji: '🚚',
    subject: '英语',
    grade: '四年级',
    playMode: 'single',
    playModeLabel: '词汇归类拖拽',
    duration: '4 分钟',
    highlights: ['主题词汇网络', '拖拽+点击双支持', '双语语音播报'],
    accentBg: 'from-[#e6edf7] to-[#fcf1d4]',
    defaultPrompt:
      '面向四年级英语，按主题归类核心单词（Food 食物、Animal 动物、Weather 天气、School 文具）。做成英语分类小货车游戏，屏幕中部出现英文单词卡片（自动朗读发音），学生拖入或点击送入下方4辆彩色主题货车，共12个单词。',
    blueprint:
      '【模板结构：英语词汇分类货车】中部超大英文单词卡片（配🔊朗读按钮与可选中文提示）；底部4辆大号SVG彩色主题货车（清晰英文+中文类名），同时支持PointerEvents手指拖拽与点选投放；分对货车前进闪灯+WB.sfx.correct()，分错弹回提示词义并WB.recordMistake()。',
  },
  {
    id: 'en-picture-bingo',
    name: '课堂英语宾果 Bingo',
    tagline: '听语音读出单词，在 3×3 图文九宫格中拍亮对应格子，连成一线赢 Bingo',
    emoji: '🎯',
    subject: '英语',
    grade: '三年级',
    playMode: 'class',
    playModeLabel: '九宫格听辨',
    duration: '3~4 分钟',
    highlights: ['3×3 大号九宫格', '听词找图/词', 'Bingo 连线庆祝'],
    accentBg: 'from-[#fcf1d4] to-[#e6edf7]',
    defaultPrompt:
      '面向三年级英语，复习身体部位或日常食物单词。做成3×3九宫格英语Bingo游戏，格子内是大号Emoji图案与单词，上方点击“🔊 播报下一个词”读出英文单词，学生上台拍亮对应格子，连成横/竖/斜一条线欢呼BINGO并可继续清空全部9格！',
    blueprint:
      '【模板结构：英语3×3宾果】顶部醒目播报条（大号🔊重播按钮+本轮目标提示）；中下部居中铺设3×3超大九宫格（每格含大Emoji与清晰英文单词）；拍中当前播报词变绿打星+WB.sfx.correct()，每连成一线放一次小礼花喊Bingo，9格全亮调用WB.showSummary()；拍错温和提示并WB.recordMistake()。',
  },
  {
    id: 'en-sentence-scramble',
    name: '英语句型排排队',
    tagline: '点击打乱的英文单词卡片，按正确语序拼出完整句子并朗读',
    emoji: '🔤',
    subject: '英语',
    grade: '五年级',
    playMode: 'single',
    playModeLabel: '句型语序训练',
    duration: '4~5 分钟',
    highlights: ['中英对照提示', '点击排序+撤回', '整句英语朗读'],
    accentBg: 'from-[#e6edf7] to-[#e4efe9]',
    defaultPrompt:
      '面向五年级英语，练习常见疑问句与陈述句语序（如 What would you like to eat? / She goes to school by bus.）。做成英语句子排排队，上方给出中文句意和填词槽，下方散落打乱的英文单词卡片，依次点击拼成正确英语句子并朗读，共8题。',
    blueprint:
      '【模板结构：英语句型排排队】顶部中文句意大字提示；中部横线句型拼装区（点击已选词卡可退回）；下半屏散落大号英文词卡；底部“重排”与“检查”大按钮；拼对后WB.speak(完整英语句,"en-US")+WB.sfx.correct()，拼错高亮正确语序并WB.recordMistake()。',
  },
  {
    id: 'en-verb-tense-rocket',
    name: '时态变形发射台',
    tagline: '根据时间标志词（yesterday / now / every day）拍选正确动词形式',
    emoji: '⚡',
    subject: '英语',
    grade: '六年级',
    playMode: 'single',
    playModeLabel: '语法专项突破',
    duration: '4 分钟',
    highlights: ['高亮时间标志词', '三单/过去/进行时', '小升初核心考点'],
    accentBg: 'from-[#e6edf7] to-[#fbe9e5]',
    defaultPrompt:
      '面向六年级英语，复习一般现在时、现在进行时与一般过去时的动词变化。做成时态能量发射台，上方给出带空缺的英文句子并标亮时间标志词（如 yesterday, look!, every morning），下方给出3~4个动词变形按钮，选对给火箭充能，共10题。',
    blueprint:
      '【模板结构：英语时态发射台】顶部能量进度条；中部大号英文句子卡（时间标志词用粉笔黄高亮底色，空位醒目下划线）；下半屏3~4个大号动词形态选项（如 go / goes / went / going）；答对补全整句并WB.speak(整句,"en-US")+WB.sfx.correct()，答错给出简短语法口诀并WB.recordMistake()。',
  },
  {
    id: 'en-dual-vocab-pk',
    name: '双人英语单词抢答 PK',
    tagline: '左右两名同学同屏抢答词义或听音选词，谁先答满 6 题夺冠军',
    emoji: '🏆',
    subject: '英语',
    grade: '全年级',
    playMode: 'dual-pk',
    playModeLabel: '双人同屏 PK',
    duration: '3~4 分钟',
    highlights: ['双人多点触控', '语音+词义双模式', '实时比分进度条'],
    accentBg: 'from-[#e6edf7] to-[#fcf1d4]',
    defaultPrompt:
      '面向小学中高年级英语单词复习，做成双人同屏词汇抢答PK游戏。顶部显示蓝队和红队比分条与当前英文单词（自动朗读发音），下半屏左右分屏各自有4个中文词义+Emoji选项，两名学生同时触控抢答，答对加分抢先进入下一词，共12词。',
    blueprint:
      '【模板结构：双人英语单词 PK】顶部横向红蓝对抗计分条 + 居中超大英文单词卡（带🔊按钮，切换词自动WB.speak(word,"en-US")）；下半屏严格左右50%/50%分屏，各有4个大号选项按钮，必须用 pointerdown + pointerId 保证双人同时触控；率先答对者得分并亮绿闪光进入下一词，答错自身短暂冻结0.8秒并记录错题，结束调用WB.showSummary()。',
  },

  // ======================== 通用（10套） ========================
  {
    id: 'treasure-map-adventure',
    name: '海岛寻宝大富翁',
    tagline: '拍骰子在童趣藏宝图上前进，每格解锁一道单元复习题，集齐宝箱',
    emoji: '🗺️',
    subject: '通用',
    grade: '四年级',
    playMode: 'class',
    playModeLabel: '单元复习串讲',
    duration: '5~8 分钟',
    highlights: ['趣味大骰子', '12 格寻宝地图', '全学科通用复习'],
    accentBg: 'from-[#fcf1d4] to-[#f4f7ec]',
    defaultPrompt:
      '面向四年级综合复习课，做成童趣海岛寻宝大富翁。屏幕是10格弯弯曲曲的藏宝地图，学生点击大号骰子让小探险家前进，走到格子弹出选择题，答对开宝箱得金币，走到终点打开大宝箱，共10道趣味百科与语文数学综合题。',
    blueprint:
      '【模板结构：海岛寻宝大富翁】铺满全屏的童趣海岛S形路线图（10~12个大圆格+终点大宝箱），可爱角色棋子平滑跳步移动；右下角超大“🎲 掷骰子”按钮；每步到达新格子弹出清晰大字答题卡片，答对得金币+WB.sfx.correct()，答错温和提示答案并WB.recordMistake()；抵达终点触发宝箱开启礼花与WB.showSummary()。',
  },
  {
    id: 'lucky-wheel-quiz',
    name: '课堂幸运转盘抽题',
    tagline: '一拍旋转超大彩色转盘，停下即弹出对应盲盒挑战题，随堂抽查神器',
    emoji: '🎡',
    subject: '通用',
    grade: '全年级',
    playMode: 'class',
    playModeLabel: '随堂随机抽查',
    duration: '随时使用',
    highlights: ['惯性减速转盘', '盲盒弹题', '支持全学科改题'],
    accentBg: 'from-[#e4efe9] to-[#fcf1d4]',
    defaultPrompt:
      '面向小学全年级课堂复习，做成超大彩色幸运转盘+盲盒抽题小工具。转盘分成8个彩色扇区（标有1~8号神秘题卡），一拍中心大按钮转盘丝滑旋转停下，弹出对应题目让全班或被点名同学作答，答完自动标记已抽过，共8题。',
    blueprint:
      '【模板结构：幸运大转盘盲盒抽题】Canvas或SVG绘制超大8扇区柔和彩虹转盘，中心放超大“开始抽题”按钮，顶部固定醒目指针；点击后带真实ease-out惯性减速旋转并伴随WB.sfx.tick()声效，停在未抽过的扇区后弹出大字盲盒题目卡；全部抽完调用WB.showSummary()。',
  },
  {
    id: 'gen-blind-box-wall',
    name: '神秘盲盒九宫格',
    tagline: '9 个彩色礼物盲盒任学生上台点选，拆开随机弹出挑战题或幸运加分卡',
    emoji: '🎁',
    subject: '通用',
    grade: '全年级',
    playMode: 'class',
    playModeLabel: '全班抽盲盒',
    duration: '5 分钟',
    highlights: ['拆盒惊喜动效', '含 1 个幸运免答奖', '全学科随时换题'],
    accentBg: 'from-[#fbe9e5] to-[#fcf1d4]',
    defaultPrompt:
      '面向小学全年级课堂巩固复习，做成神秘盲盒九宫格游戏。大屏整齐排布9个编号彩色礼物盲盒（其中8个藏着复习选择题，1个藏着“幸运大礼包直接加2分”惊喜彩蛋），学生轮流上台拍开盲盒答题赢星，答完自动标注已拆封。',
    blueprint:
      '【模板结构：神秘盲盒九宫格】居中3×3超大礼物盲盒网格（带编号与摇晃微动效，已拆开变半透明勾号）；点击未拆盲盒触发拆盒弹跳动画，幸运盒直接放星星加分+WB.sfx.win()，题目盒弹出大字选择题卡，答对加分+WB.sfx.correct()，答错记录WB.recordMistake()；全部拆完调用WB.showSummary()。',
  },
  {
    id: 'gen-true-false-bridge',
    name: '火眼金睛对错独木桥',
    tagline: '超大“✓ 对 / ✗ 错”双按钮快速判断，判断准确帮小熊安全走过独木桥',
    emoji: '🐻',
    subject: '通用',
    grade: '全年级',
    playMode: 'single',
    playModeLabel: '判断题快节奏',
    duration: '3 分钟',
    highlights: ['超大红绿判官钮', '易错概念辨析', '全年级零门槛'],
    accentBg: 'from-[#e4efe9] to-[#fbe9e5]',
    defaultPrompt:
      '面向小学全年级易错知识点辨析（可自由换成数学、语文或科学判断题），做成对错独木桥游戏。上方小熊踩着10块木板过河，中间大字出示一句话说法，下方左右超大“✅ 正确”和“❌ 错误”两个按钮，判对前进一块木板，共10道趣味易错判断题。',
    blueprint:
      '【模板结构：对错独木桥】顶部横向河面木桥进度条与可爱SVG小熊移动动画；中部醒目大字展示待判断陈述句；下半屏左右并排两个超大型高对比按钮（左绿“✓ 正确”、右红“✗ 错误”，高度>=100px）；答对小熊欢快迈步+WB.sfx.correct()，答错弹出简短纠错理由并WB.recordMistake()。',
  },
  {
    id: 'gen-team-scoreboard-quiz',
    name: '四大组积分擂台赛',
    tagline: '课堂四个学习小组轮流抢答，内置超大四组积分柱状擂台与颁奖台',
    emoji: '🏅',
    subject: '通用',
    grade: '全年级',
    playMode: 'class',
    playModeLabel: '小组合作对抗',
    duration: '5~8 分钟',
    highlights: ['四小组积分榜', '自由指定答题组', '公开课神器'],
    accentBg: 'from-[#fcf1d4] to-[#e6edf7]',
    defaultPrompt:
      '面向小学公开课小组竞赛，做成四大组积分擂台赛。顶部是第一组至第四组的彩色积分榜（点击可切换当前作答小组，也支持手动微调加分），中间出示课堂选择题，答对自动给当前选中小组加10分并放星星，共10题，结束展示小组冠军颁奖台。',
    blueprint:
      '【模板结构：四大组积分擂台赛】顶部4个大号彩色小组徽章计分卡（点击高亮选中为当前作答组）；中部展示当前大号题目；下半屏2×2大选项按钮；答对当前组分数弹跳+10并WB.sfx.correct()，答错提示正确选项并WB.recordMistake()；全部答完展示4组冠亚季军排行与WB.showSummary()。',
  },
  {
    id: 'gen-bomb-countdown',
    name: '趣味拆弹倒计时',
    tagline: '倒计时滴答作响，学生接力答题成功即可剪断引线拆弹，紧张又好玩',
    emoji: '⏱️',
    subject: '通用',
    grade: '中高年级',
    playMode: 'class',
    playModeLabel: '接力限时挑战',
    duration: '3~5 分钟',
    highlights: ['紧张滴答音效', '成功剪线动画', '适合全班开火车'],
    accentBg: 'from-[#fbe9e5] to-[#e6edf7]',
    defaultPrompt:
      '面向小学中高年级课堂“开火车”轮流答题，做成趣味拆弹倒计时游戏。每题有15秒温和倒计时和可爱卡通定时闹钟动画，学生答对立刻成功拆弹加分并自动进入下一题，超时或答错冒出一团搞笑彩烟（无惊吓）并公布答案，共10题。',
    blueprint:
      '【模板结构：趣味拆弹倒计时】顶部环形倒计时进度条与卡通可爱定时闹钟（最后5秒配合WB.sfx.tick()）；中部大号题目；下半屏4个彩色“剪线”选项按钮；答对剪线放星星+WB.sfx.correct()，答错或超时冒出童趣彩烟温和提示答案并WB.recordMistake()；响应WB.onPauseChange暂停倒计时。',
  },
  {
    id: 'gen-millionaire-ladder',
    name: '课堂智慧金字塔',
    tagline: '由易到难攀登 8 级智慧阶梯，附带“去掉一个错项”和“全场求助”锦囊',
    emoji: '🏔️',
    subject: '通用',
    grade: '五年级',
    playMode: 'class',
    playModeLabel: '阶梯冲关',
    duration: '5~6 分钟',
    highlights: ['两大课堂锦囊', '阶梯难度递增', '极具仪式感'],
    accentBg: 'from-[#e4efe9] to-[#fcf1d4]',
    defaultPrompt:
      '面向五年级综合知识复习，做成课堂智慧金字塔冲关游戏。右侧展示8级阶梯奖金/星星塔，左侧展示题目和4个选项，并提供“✂️ 去掉两个错项（50:50）”和“🙋 全班求助”两个每局各限1次的趣味锦囊，答对8关登顶王座，共8题。',
    blueprint:
      '【模板结构：课堂智慧金字塔】右侧26%宽度为8级阶梯亮灯塔，左侧74%上部为大字题目与2个锦囊按钮（50:50自动划掉两个错项；全班求助暂停让全班讨论），下半屏2×2大选项按钮；答对攀升一级+WB.sfx.correct()，答错温和提示可继续挑战并WB.recordMistake()，8题完成触发登顶结算。',
  },
  {
    id: 'gen-group-sort-match',
    name: '万能四格分类白板',
    tagline: '把任意学科知识点卡片拖进 2~4 个分类栏，复习课归纳梳理利器',
    emoji: '🗂️',
    subject: '通用',
    grade: '全年级',
    playMode: 'single',
    playModeLabel: '概念归类梳理',
    duration: '4~5 分钟',
    highlights: ['全学科通用归类', '拖拽+点击双模式', '归类清单复盘'],
    accentBg: 'from-[#e4efe9] to-[#f4efe4]',
    defaultPrompt:
      '面向小学全年级知识点归类复习，做成万能四格分类白板游戏（示范主题：春夏秋冬四季特征归类，共12张词卡）。学生把中间出现的词卡拖进或点进下方四个季节分类栏，全部归类完成展示清晰的四列知识汇总墙。',
    blueprint:
      '【模板结构：万能四格分类白板】中部待分类大号词卡（带进度指示）；底部4个大号彩色竖向分类栏（展示已成功归入的词条标签），同时支持PointerEvents拖拽与点选归类；分对词条落栏+WB.sfx.correct()，分错弹回温和提示并WB.recordMistake()；全完后展示完整分类总结与WB.showSummary()。',
  },
  {
    id: 'gen-flashcard-speed',
    name: '大屏极速闪卡抢答',
    tagline: '大字出题，学生口头作答后老师一拍翻面亮答案，并一键记“对 / 错”',
    emoji: '⚡',
    subject: '通用',
    grade: '全年级',
    playMode: 'class',
    playModeLabel: '教师控场闪卡',
    duration: '3~5 分钟',
    highlights: ['适合口头抽背', '一拍翻看答案', '自动统计错题'],
    accentBg: 'from-[#fcf1d4] to-[#f3f5ef]',
    defaultPrompt:
      '面向小学全年级背诵与口头抽查课（如古诗、乘法口诀、单词听写），做成大屏极速闪卡器。大屏居中超大卡片显示正面问题（带朗读按钮），学生口答后老师点击卡片翻面展示标准答案，底部超大“✅ 答对了”和“❌ 没答对（记错题）”两枚按钮一键推进，共12张闪卡。',
    blueprint:
      '【模板结构：极速教学闪卡】极简超高对比大屏闪卡（占屏65%，3D翻面动效）；正面超大题目+🔊朗读按钮+“点击翻看答案”提示；翻面后展示超大标准答案与解析；底部固定左右两枚大号教师判定钮（绿“✓ 答对加星”、红“✗ 记入错题”调用WB.recordMistake()）；刷完自动WB.showSummary()方便当堂重背错卡。',
  },
  {
    id: 'gen-gold-miner-quiz',
    name: '黄金矿工抓题库',
    tagline: '矿工钩子左右摆动，拍屏幕放出抓钩抓起大金块，弹出复习题答对收金',
    emoji: '⛏️',
    subject: '通用',
    grade: '全年级',
    playMode: 'single',
    playModeLabel: '街机趣味答题',
    duration: '4~5 分钟',
    highlights: ['Canvas 摆动抓钩', '抓金块弹题', '小学生超爱玩'],
    accentBg: 'from-[#fcf1d4] to-[#f4e8d1]',
    defaultPrompt:
      '面向小学中低年级课堂趣味复习，做成黄金矿工抓题库游戏。顶部小矿工钩子左右缓慢摆动，下方泥土中分布着8块闪亮大金块和宝石，学生拍屏幕任意位置放钩抓取，抓到金块即弹出复习选择题，答对把金块拉上来加金币，共8题。',
    blueprint:
      '【模板结构：黄金矿工抓题库】使用Canvas 2D绘制顶部小矿工与缓慢匀速摆动的抓钩，地下分布8块大号易抓的金块/宝石（大碰撞体确保小学生一抓就中）；点击屏幕或大号“放钩”按钮伸出抓钩，碰到金块即弹出大字题目弹窗，答对拉回金块+WB.sfx.correct()，答错金块留地并WB.recordMistake()；抓完或答完8题调用WB.showSummary()。',
  },

  // ======================== 科学（5套） ========================
  {
    id: 'drag-classify-bins',
    name: '垃圾分类拖拽小能手',
    tagline: '手指把生活物品拖进下方四个彩色垃圾桶，分对表扬并朗读环保提示',
    emoji: '🧺',
    subject: '科学',
    grade: '一年级',
    playMode: 'single',
    playModeLabel: '白板拖拽互动',
    duration: '3~5 分钟',
    highlights: ['流畅手指拖拽', '点击也可投放', '低年级语音播报'],
    accentBg: 'from-[#fcf1d4] to-[#fdf8e9]',
    defaultPrompt:
      '面向一年级科学和道法课，练习垃圾分类（可回收物、厨余垃圾、有害垃圾、其他垃圾）。学生用手指把常见生活物品图标拖进下方四个彩色垃圾桶里，分对表扬并朗读名称，共10个物品。',
    blueprint:
      '【模板结构：白板拖拽分类】屏幕中部展示当前待分类的大号物品卡片（Emoji+超大汉字+朗读按钮），底部横向排布4个大号彩色分类箱；同时支持PointerEvents手指自由拖拽松手投放 AND 点选卡片再点箱子；分对飞入箱子+WB.sfx.correct()，分错弹回原位温和提示并WB.recordMistake()。',
  },
  {
    id: 'sci-circuit-lab',
    name: '小灯泡电路连接实验',
    tagline: '认识串联、并联与导体绝缘体，点击接入不同材料测试小灯泡亮不亮',
    emoji: '💡',
    subject: '科学',
    grade: '四年级',
    playMode: 'demo',
    playModeLabel: '模拟实验互动',
    duration: '4~5 分钟',
    highlights: ['小灯泡发光动画', '导体/绝缘体实测', '零危险科学探究'],
    accentBg: 'from-[#fcf1d4] to-[#e6edf7]',
    defaultPrompt:
      '面向四年级科学《电》单元，探究导体与绝缘体。做成电路检测器互动实验，上方SVG完整绘制电池、开关、电流方向与小灯泡，中间留出测试缺口，下方提供铜钥匙、橡皮、铁钉、塑料尺、铅笔芯等8种生活物品，先让学生预测“会亮/不亮”再接入电路看小灯泡是否发光，共8轮。',
    blueprint:
      '【模板结构：导体绝缘体电路实验】中上部高清SVG电路图（干电池+导线+测试夹+大号小灯泡，通路时灯泡金黄发光+流动电子虚线动画）；下半屏先选择物品再点“预测会亮/预测不亮”，立即接入演示真实发光与否+WB.sfx.correct()，预测错误温和讲解材料导电性并WB.recordMistake()。',
  },
  {
    id: 'sci-food-chain',
    name: '草原食物链连线站',
    tagline: '按“谁被谁吃”能量流动方向，依次点击生物卡片排出正确食物链',
    emoji: '🦁',
    subject: '科学',
    grade: '五年级',
    playMode: 'single',
    playModeLabel: '生态排序互动',
    duration: '4 分钟',
    highlights: ['能量箭头连线', '草原/池塘生态', '科学概念强化'],
    accentBg: 'from-[#e4efe9] to-[#fcf1d4]',
    defaultPrompt:
      '面向五年级科学《生物与环境》，练习构建正确食物链（如 草→蝗虫→青蛙→蛇→鹰）。屏幕上方是带箭头方向的食物链空槽，下方给出打乱的动植物大卡片，学生按从生产者到消费者的顺序依次点击排列并检验，共6组不同生态食物链。',
    blueprint:
      '【模板结构：食物链排序】自然生态插画风格；中部横向展示带醒目红色箭头（被吃→吃）的4~5个圆角空槽；下半屏展示大号动植物Emoji+名称卡片；依次点选排入槽位并校验，排对箭头亮绿流动+WB.sfx.correct()，排错指出生产者/捕食关系错误并WB.recordMistake()。',
  },
  {
    id: 'sci-solar-system',
    name: '太阳系八大行星排位赛',
    tagline: '认识水金地火木土天海，按距太阳由近到远把行星拖到对应轨道上',
    emoji: '🪐',
    subject: '科学',
    grade: '六年级',
    playMode: 'single',
    playModeLabel: '轨道拖拽排布',
    duration: '4~5 分钟',
    highlights: ['八大行星特征卡', '点击+拖拽双支持', '天文趣味科普'],
    accentBg: 'from-[#e6edf7] to-[#e4efe9]',
    defaultPrompt:
      '面向六年级科学《宇宙》单元，练习太阳系八大行星排序与特征识别。左侧是发光的大太阳，向右依次排列8条轨道空位，学生将下方行星卡片放到正确轨道或回答每颗行星的趣味特征题，每放对一颗展示行星科普小知识，共8题。',
    blueprint:
      '【模板结构：太阳系轨道排位】深空护眼蓝底；中上部左侧画发光SVG太阳，右侧横向排列8个标有1~8序号的轨道位置；下半屏展示大号彩色SVG行星按钮，同时支持拖拽和点击放置；放对轨道亮起行星并弹出1句科普彩蛋+WB.sfx.correct()，放错提示口诀“水金地火木土天海”并WB.recordMistake()。',
  },
  {
    id: 'sci-states-of-matter',
    name: '水的三态变化温度计',
    tagline: '拖动超大温度计滑块观察冰、水、水蒸气转化，并回答物态变化小测验',
    emoji: '🌡️',
    subject: '科学',
    grade: '三年级',
    playMode: 'demo',
    playModeLabel: '交互实验+测验',
    duration: '4~5 分钟',
    highlights: ['拖动实时控温', '冰/液/汽动态演示', '探究+问答结合'],
    accentBg: 'from-[#e6edf7] to-[#fbe9e5]',
    defaultPrompt:
      '面向三年级科学《水》单元，探究水的三态变化（凝固、融化、蒸发、沸腾、凝结）。页面上半部提供可拖动超大温度计（-20℃到110℃）实时演示烧杯中冰块融化、液态水沸腾冒水蒸气的生动动画；下方配有8道配套情景选择题供课堂闯关巩固。',
    blueprint:
      '【模板结构：水的三态交互实验】上方交互烧杯+大号可拖动温度计滑块（<0℃冰块结晶、0~99℃液态水波纹、>=100℃沸腾气泡与上升白汽，温度大字实时更新）；下方切换“自由实验演示 / 课堂挑战答题”两模式，答题模式提供8道三态情景题并接入WB.sfx与WB.recordMistake()。',
  },
];

export function getTemplateById(id: string | null | undefined): GameTemplate | null {
  if (!id) return null;
  return GAME_TEMPLATES.find((t) => t.id === id) ?? null;
}

export function getTemplatesBySubject(subject: string | null | undefined): GameTemplate[] {
  if (!subject) return GAME_TEMPLATES;
  const matched = GAME_TEMPLATES.filter((t) => t.subject === subject);
  return matched.length > 0 ? matched : GAME_TEMPLATES;
}
