/* 静态指南、融合节奏表、B 站选材与排障规范、本地目录脚本生成器 */

export const FOUR_STAGE_METHOD = {
  title: '尚雯婕四阶外语训练法（完整实操）',
  corePrinciple:
    '选 20 分钟左右母语原声素材（访谈、TED、新闻都可以），不求速度，只求吃透，一篇可以花 2–3 周完成，完成 10 篇为一个完整周期。',
  adaptationNote:
    '本系统已按避坑第 2 条将起步素材适配为 3–6 分钟 B 站 6 Minute English（不硬啃 20 分钟），四阶训练动作原汁原味对应到周一至周日。',
  steps: [
    {
      num: '第一阶',
      title: '盲听 + 听写（不要先看原文！）',
      rhythmMap: '对应周一～周二',
      body: [
        '反复循环音频，尽量把听到的内容听写出来。',
        '一开始大概率只能听懂 20–30%，听不懂就反复复读，实在听不出，才打开原文对照。',
      ],
      warning: '禁忌：一上来就看字幕文稿，直接废掉盲听训练的意义。',
    },
    {
      num: '第二阶',
      title: '自主精读啃透全文',
      rhythmMap: '对应周三查证',
      body: [
        '对照原文，自己查词典、梳理生词、短语、连读弱读、长难句语法。',
        '不要依赖网课、别人的解析，全部自己搞懂每一处细节，标记发音要点。',
      ],
      warning: null,
    },
    {
      num: '第三阶',
      title: '脱稿完整背诵',
      rhythmMap: '对应周四跟读～周六背诵',
      body: [
        '全部理解之后，整篇脱稿背诵。',
        '不是断断续续念，做到可以完整复述整篇文本。',
      ],
      warning: null,
    },
    {
      num: '第四阶',
      title: '同速复述【灵魂关键！！】',
      rhythmMap: '对应周五脱稿跟～周六同速复述',
      body: [
        '背会远远不够！复述的语速、停顿、重音、语调，必须对齐原音频。',
        '只有跟原声同速输出，大脑才能形成真正的语感，实现脱口而出，而不是中式慢速背诵。',
      ],
      warning: '红线：只背不做同速复述 = 白练，这一步千万不能跳过。',
    },
  ],
  realExperience: {
    intro: [
      '刚开始做第一篇的时候非常挫败，听写大量内容写不出来，反复循环音频很磨心态。',
      '最痛苦的就是第四步同速复述，明明背下来了，但跟不上原声节奏，反反复复练很久。',
    ],
    gains: [
      { area: '听力', text: '对连读弱读敏感度大幅提升，不会再出现“单词认识，听不出来”。' },
      { area: '口语', text: '不再是中式慢悠悠的背诵，能自然模仿母语者节奏。' },
      { area: '语感', text: '看句子不用逐词翻译，大脑直接接收语义。' },
    ],
  },
  pitfalls: [
    '不要追求一天搞定一篇，质量 > 速度，允许一篇花费数天。',
    '零基础可以把素材缩短到 5–10 分钟（本系统阶段一起步 3–5 分钟），不要硬啃 20 分钟。',
    '只背不做同速复述 = 白练，这一步千万不能跳过。',
  ],
  screenshots: [
    { src: 'assets/four-stage-1.jpg', caption: '图 1 · 核心原则 & 第一阶：盲听 + 听写' },
    { src: 'assets/four-stage-2.jpg', caption: '图 2 · 禁忌 & 第二阶 / 第三阶 / 第四阶' },
    { src: 'assets/four-stage-3.jpg', caption: '图 3 · 同速复述原理 & 真实实操感受' },
    { src: 'assets/four-stage-4.jpg', caption: '图 4 · 避坑提醒 3 条' },
  ],
};

export const DAY_RHYTHM = [
  {
    day: 1,
    name: '周一',
    slot: '周中弹性 30 分钟',
    focus: '盲听 + 逐句听写',
    tasks: [
      { id: 'blind_listen', label: '关字幕盲听整段，抓大意与语速', minutes: 5 },
      { id: 'dictation', label: '0.75–1.0 倍速逐句听写', minutes: 20 },
      { id: 'blocker_note', label: '标记卡点位置（听到写不出处）', minutes: 5 },
    ],
    output: '听写稿第 1 段',
    flex: '当天只有 10 分钟 → 切「10 分钟轻练」，只跟读或复习当前篇，不新开听写。',
  },
  {
    day: 2,
    name: '周二',
    slot: '周中弹性 30 分钟',
    focus: '继续逐句听写',
    tasks: [
      { id: 'dictation', label: '承接昨天位置继续逐句听写', minutes: 25 },
      { id: 'blocker_note', label: '补充卡点记录并写明日续接点', minutes: 5 },
    ],
    output: '听写稿完成或推进',
    flex: '周二未写完 → 周三继续承接，查证顺延，最晚周六完成闭环，不机械跳步。',
  },
  {
    day: 3,
    name: '周三',
    slot: '周中弹性 30 分钟',
    focus: '对原文 + 查证',
    tasks: [
      { id: 'verify', label: '开英文字幕逐句对照，修订听写稿', minutes: 20 },
      { id: 'classify', label: '按 4 类归类卡点（生词/连读弱读/结构/注意力）', minutes: 10 },
    ],
    output: '修订稿 + 卡点清单',
    flex: '只处理影响理解的卡点，不逐词抄字典；若正确率 < 50% 可换更短片段（不算失败）。',
  },
  {
    day: 4,
    name: '周四',
    slot: '周中弹性 30 分钟',
    focus: '跟读模仿',
    tasks: [
      { id: 'shadow_script', label: '看英文字幕跟读（先 0.75 倍速再回原速）', minutes: 20 },
      { id: 'record', label: '录一条跟读音频存档', minutes: 10 },
    ],
    output: '跟读录音 1',
    flex: '跟不上就拆句降速，不硬追原速。',
  },
  {
    day: 5,
    name: '周五',
    slot: '周中弹性 30 分钟',
    focus: '影子跟读 + 脱稿跟',
    tasks: [
      { id: 'shadow_script', label: '看稿影子跟读，咬准节奏与连读', minutes: 15 },
      { id: 'shadow_offscript', label: '关字幕脱稿跟原声并录音', minutes: 15 },
    ],
    output: '跟读录音 2（脱稿）',
    flex: '脱稿全程追不上 → 记录具体卡点段，周六重点补。',
  },
  {
    day: 6,
    name: '周六',
    slot: '周六上午 08:00–09:30（90 分钟综合块，已含当日 30 分钟）',
    focus: '背诵 + 复述验收（30 分必做）+ 可选加练（60 分）',
    tasks: [
      { id: 'memorize', label: '08:00–08:15 分段背诵（按意群记骨架）', minutes: 15, mandatory: true },
      { id: 'retell', label: '08:15–08:30 关字幕复述并录音（1–2 分钟）', minutes: 15, mandatory: true },
      { id: 'review', label: '08:30–09:30 可选加练：回听录音自检、补周中卡点、滚动复习旧篇', minutes: 60, optional: true },
    ],
    output: '背诵/复述录音 + 4 项标准验收',
    flex: '不另加 30 分钟；仅在本周英语闭环且应做复习完成后，余量时间才用于销售/AI 副技能探索。',
  },
  {
    day: 7,
    name: '周日',
    slot: '周日缓冲 30 分钟（不学新材料）',
    focus: '整体复习 + 周复盘三问',
    tasks: [
      { id: 'review', label: '听一遍 → 跟一遍 → 试背一遍 → 复述一遍（未闭环则先补缺）', minutes: 25 },
      { id: 'weekly_review', label: '填写周复盘三问并定下周策略', minutes: 5 },
    ],
    output: '复习记录 + 周复盘',
    flex: '本周未闭环也照做周复盘；若已闭环则优先清复习池旧篇。',
  },
];

export const CHECKIN_MODES = {
  normal: {
    id: 'normal',
    label: '标准训练（30 分钟）',
    shortLabel: '标准 30m',
    defaultMinutes: 30,
    countsAsFull: true,
    description: '按周一~周日默认基线推进当前篇，计入完整训练。',
  },
  saturday_combo: {
    id: 'saturday_combo',
    label: '周六综合块（30 分验收 + 60 分可选加练）',
    shortLabel: '周六综合块',
    defaultMinutes: 90,
    countsAsFull: true,
    description: '对应周历 08:00–09:30：已包含当日 30 分钟背诵复述验收，不重复加量。',
  },
  light: {
    id: 'light',
    label: '10 分钟轻练（弹性保护）',
    shortLabel: '10m 轻练',
    defaultMinutes: 10,
    countsAsFull: false,
    description: '只做跟读或复习当前篇，不新开听写；单独标记，不混算为完整 30 分钟训练。',
  },
  quick_review: {
    id: 'quick_review',
    label: '15 分钟快速复习',
    shortLabel: '15m 复习',
    defaultMinutes: 15,
    countsAsFull: false,
    description: '快速回听与复述旧篇或当前篇；单独标记，不混算为完整训练。',
  },
  recovery: {
    id: 'recovery',
    label: '中断恢复（连续 ≥ 3 天未学）',
    shortLabel: '中断恢复',
    defaultMinutes: 30,
    countsAsFull: true,
    description: '回来先复习当前篇（听 10m + 跟 10m + 复述 10m），绝不逃避性换新材料。',
  },
};

export const TASK_LABELS = {
  blind_listen: '盲听',
  dictation: '逐句听写',
  blocker_note: '标记卡点',
  verify: '对原文查证',
  classify: '归类卡点',
  shadow_script: '看稿跟读',
  shadow_offscript: '脱稿跟读',
  record: '录音存档',
  memorize: '分段背诵',
  retell: '复述录音',
  review: '整体/滚动复习',
  weekly_review: '周复盘三问',
  onboard: '启动建库',
};

export const BLOCKER_LABELS = {
  vocab: '生词',
  liaison: '连读弱读',
  structure: '句子结构',
  attention: '注意力',
};

export const EFFORT_LABELS = {
  easy: '轻松达标',
  normal: '正常达标',
  hard: '吃力完成',
};

export const WEEKLY_DECISION_LABELS = {
  keep: '留篇补强（下周继续啃当前篇，重点补跟读和复述）',
  new_same_stage: '同档新篇（当前篇已闭环，下周开同阶段下一篇）',
  upgrade: '达标升级（已满足升级条件，进入下一阶段）',
};

export const WEEKLY_REVIEW_QUESTIONS = [
  { id: 'q1', title: '问题 1：本周实际学了几天？', placeholder: '例如：实际学了 5 天（4 天标准 30 分钟 + 1 天 10 分钟轻练），周四加班改轻练。' },
  { id: 'q2', title: '问题 2：这篇达到完成标准了吗？', placeholder: '对照 4 条硬标准写清楚：听写/查证/脱稿跟读/复述哪条达标，哪条仍卡住。' },
  { id: 'q3', title: '问题 3：下周是“留篇补强”“同档新篇”还是“达标升级”？', placeholder: '写明下周第一步从哪开始、重点攻哪类卡点。' },
];

export const STAGE_ROADMAP = [
  {
    stage: 1,
    name: '阶段一：跑通流程',
    duration: '3–5 分钟片段（6 分钟单集可拆为 0:00–3:00 与 3:00–6:00 两段）',
    targetEpisodes: '8–12 篇（按完整单集计数）',
    upgradeRule: '连续 3 篇完整单集达标且自评不吃力，经你确认后升级至阶段二。',
  },
  {
    stage: 2,
    name: '阶段二：稳定提升',
    duration: '完整 BBC 6 Minute English 单集（约 6 分钟）',
    targetEpisodes: '20–30 篇（按完整单集计数）',
    upgradeRule: '稳定完成单篇闭环；连续 5 篇明确记录“轻松达标”后解锁可选挑战。',
  },
  {
    stage: 'challenge',
    name: '可选挑战（非必须）',
    duration: '8–10 分钟较长英文访谈或播客片段',
    targetEpisodes: '视情况安排',
    upgradeRule: '仅在阶段二轻松稳定后按需开启，随时可退回完整 6 分钟单集。',
  },
];

export const MILESTONE_DEFINITIONS = [
  { id: 'M1', target: 1, title: '第 1 篇闭环', desc: '跑通盲听、听写、查证、跟读、复述完整链路。' },
  { id: 'M4', target: 4, title: '第 4 篇滚动复习', desc: '首次启动每 4 篇滚动复习池，验证留存。' },
  { id: 'M12', target: 12, title: '第 12 篇阶段评估', desc: '检验阶段一/二切换成效与主要卡点变化。' },
  { id: 'M30', target: 30, title: '第 30 篇年度评估', desc: '完成年度 30–40 篇下限，复盘全年听力与口语跃迁。' },
];

export const BILIBILI_GUIDE = {
  keywords: [
    '6 Minute English 合集',
    'BBC 6 Minute English 中英字幕',
    '6 Minute English 精听',
    '6 Minute English 听写',
    'BBC Learning English 6分钟英语',
  ],
  selection: [
    '有完整英文字幕或中英双语字幕；',
    '合集更新稳定、集数充足（建议收藏 2–3 个稳定 UP 主合集作为主库）；',
    '音质清晰、无过多无关片头广告；',
    '有配套文本、讲义或字幕文件便于查证；',
    '单集标题与期数清楚，便于按编号归档。',
  ],
  usage: [
    { step: '盲听 / 听写', rule: '必须关闭字幕，不用字幕“救”自己；倍速 0.75–1.0。' },
    { step: '对原文查证', rule: '打开英文字幕对照，只处理影响理解的卡点，不逐词抄字典。' },
    { step: '跟读模仿', rule: '先 0.75 倍速看英文字幕跟读，再回原速并尝试关字幕脱稿跟。' },
    { step: '背诵 / 复述', rule: '关闭字幕，用自己的话说清楚（6 分钟材料复述 1–2 分钟即可）。' },
    { step: '本地留档', rule: '把音频/视频、字幕文本、卡点笔记与录音存到本地，避免原视频失效。' },
    { step: '版权边界', rule: '仅作个人学习使用，尊重版权，不二次分发。' },
  ],
  folderFiles: [
    { name: 'audio.mp4 / .mp3', role: '本地保存的音频或视频文件' },
    { name: 'transcript.txt', role: '英文字幕原文或自己的修订听写稿' },
    { name: 'notes.md', role: '4 类卡点笔记、生词与连读记录' },
    { name: 'recordings/', role: '跟读录音 1、脱稿跟读录音 2、背诵/复述录音' },
    { name: 'archive.md', role: '单篇档案与复习留痕' },
  ],
};

export const FAQ_ITEMS = [
  { problem: '听写太慢', action: '不追求逐词完美；写关键词和句子骨架，卡住做标记后继续推进。' },
  { problem: '生词太多', action: '换短一档或拆段；查证只处理影响理解的词，不逐词抄字典；听写正确率 < 50% 换短段不算失败。' },
  { problem: '跟读跟不上', action: '先 0.75 倍速看稿跟，再影子跟，最后脱稿跟；一句一句拆开练。' },
  { problem: '背不下来', action: '按意群分段背，先背核心骨架，不追求一字不差。' },
  { problem: '复述说不出来', action: '先写 3 个关键词，再口头连成句；允许语法小错，先求流利达意。' },
  { problem: '想换材料', action: '只有达标或触发降档/正确率 < 50% 才换；逃避性换材料不允许。' },
  { problem: '中断几天', action: '连续 ≥ 3 天没学回来先复习当前篇（听/跟/复述各 10 分钟），不新开篇。' },
  { problem: 'B 站视频失效', action: '平时保存音频与字幕到本地目录；主库收藏 2–3 个合集备选。' },
  { problem: '复习池篇目变多不知先复习哪篇', action: '直接按「复习复盘」页自动排序执行：未复习/复述弱 > 卡点多 > 时间久，每次聚焦前 4 篇。' },
];

export function sanitizeFolderSlug(title = 'Title') {
  const cleaned = String(title || 'Title')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
  return cleaned.slice(0, 48) || 'Title';
}

export function buildFolderCommands({ seq = 1, title = 'Title', root = 'English/6ME', split = true } = {}) {
  const num = String(Math.max(1, Number(seq) || 1)).padStart(3, '0');
  const slug = sanitizeFolderSlug(title);
  const folder = `${root.replace(/[\\/]+$/, '')}/${num}_${slug}`;
  const segLines = split ? '- [ ] 0:00-3:00\n- [ ] 3:00-6:00' : '- [ ] 0:00-6:00 整集';

  const powershell = [
    `$dir = "${folder}"`,
    'New-Item -ItemType Directory -Force -Path $dir, "$dir/recordings" | Out-Null',
    'foreach ($f in "transcript.txt", "notes.md", "archive.md") { if (-not (Test-Path "$dir/$f")) { New-Item -ItemType File -Path "$dir/$f" | Out-Null } }',
    `@"\n# ${num} ${title}\n\n## 训练段\n${segLines}\n\n## 卡点清单（生词 / 连读弱读 / 句子结构 / 注意力）\n- \n"@ | Set-Content -Encoding utf8 "$dir/notes.md"`,
    'Write-Host "已创建材料目录: $dir"',
  ].join('\n');

  const bash = [
    `dir="${folder}"`,
    'mkdir -p "$dir/recordings"',
    'touch "$dir/transcript.txt" "$dir/notes.md" "$dir/archive.md"',
    `cat <<'EOF' > "$dir/notes.md"\n# ${num} ${title}\n\n## 训练段\n${segLines}\n\n## 卡点清单（生词 / 连读弱读 / 句子结构 / 注意力）\n- \nEOF`,
    'echo "已创建材料目录: $dir"',
  ].join('\n');

  return { folder, powershell, bash };
}
