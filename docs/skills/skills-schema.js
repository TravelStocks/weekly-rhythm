/* 技能总系统与英语精听精说子系统数据模型（纯模块，无 DOM / localStorage 副作用） */

export const APP_ID = 'raymond-skill-system';
export const SCHEMA_VERSION = 1;
export const STORAGE_KEY = 'raymond.skills.v1.state';
export const BACKUP_KEY = 'raymond.skills.v1.preImportBackup';

export const ENUMS = {
  skillStatus: ['running', 'planning'],
  stage: [1, 2],
  splitMode: ['split', 'full'],
  episodeStatus: ['active', 'completed', 'archived', 'dropped'],
  effortLevel: ['easy', 'normal', 'hard'],
  progressionTag: ['keep', 'pass', 'upgrade', 'downgrade'],
  blocker: ['vocab', 'liaison', 'structure', 'attention'],
  weeklyDecision: ['keep', 'new_same_stage', 'upgrade'],
  checkinMode: ['normal', 'saturday_combo', 'light', 'quick_review', 'recovery'],
  reviewType: ['listen', 'shadow', 'retell', 'full_cycle'],
  taskId: [
    'blind_listen',
    'dictation',
    'blocker_note',
    'verify',
    'classify',
    'shadow_script',
    'shadow_offscript',
    'record',
    'memorize',
    'retell',
    'review',
    'weekly_review',
    'onboard',
  ],
};

/* 文档第八节：技能总系统通用 11 项治理字段 */
export const SKILL_FIELD_META = [
  { key: 'name', label: '技能名称' },
  { key: 'dailyTask', label: '每日任务' },
  { key: 'weeklyTask', label: '周任务' },
  { key: 'mainMaterial', label: '主材料' },
  { key: 'completionCriteria', label: '完成标准' },
  { key: 'evidenceType', label: '证据类型' },
  { key: 'upgradeCondition', label: '升级条件' },
  { key: 'downgradeCondition', label: '降档条件' },
  { key: 'reviewQueue', label: '复习队列' },
  { key: 'milestones', label: '里程碑' },
  { key: 'failureProtection', label: '失败保护' },
];

export const DEFAULT_QUARTER_CYCLE = {
  id: 'CYCLE-2026Q4',
  label: '2026.10.28 — 2027.01.27',
  startDate: '2026-10-28',
  endDate: '2027-01-27',
  note: '总系统季度周期：每季锁定 1 个主攻技能，与每周日历、月季复盘对齐。',
};

export const DEFAULT_SKILLS = [
  {
    id: 'english',
    order: 1,
    status: 'running',
    primary: true,
    hasSubsystem: true,
    entryUrl: 'daily.html',
    name: '英语精听精说',
    subtitle: 'B 站 BBC 6 Minute English 主材料版（v1.1）',
    dailyTask: '每天 30 分钟，按周一至周日七步循环推进当前篇；未完成顺延承接，周日不学新材料只复习。',
    weeklyTask: '一周闭环 1 篇（盲听听写 → 原文查证 → 跟读模仿 → 脱稿跟读 → 背诵复述 → 周日整体复习 + 周复盘三问）。',
    mainMaterial: 'B 站 BBC 6 Minute English 稳定 UP 主合集（2–3 个为主库）；阶段一 3–5 分钟/单集拆两段，阶段二完整 6 分钟，可选 8–10 分钟挑战。',
    completionCriteria: [
      '听写完成：完整听写稿，卡点已标记',
      '查证完成：能说出主要卡点归类（生词 / 连读弱读 / 句子结构 / 注意力）',
      '脱稿跟得上：脱稿跟上原声节奏（允许小错，不允许全程追不上）',
      '能复述：用自己的话说清楚（6 分钟材料复述 1–2 分钟即可）',
    ],
    evidenceType: ['听写稿与卡点清单', '看稿/脱稿跟读录音', '背诵/复述录音', '每日打卡与单篇档案'],
    upgradeCondition: '阶段一 → 二：连续 3 篇完整单集达标且不吃力；阶段二 → 可选挑战（8–10 分钟）：连续 5 篇明确记录“轻松达标”。',
    downgradeCondition: '连续 2 篇周六无法脱稿跟原声 → 退回上一档或拆段；生词过多/听写正确率 < 50% → 换更短片段（不算失败）；连续 2 周未闭环 → 阻断升级，先跑顺一周循环。',
    reviewQueue: '每 4 篇滚动复习（听一遍 + 跟一遍 + 每篇复述 30 秒）；每 12 周设缓冲复习周（不学新篇只复习）；优先级：未复习/复述弱 > 卡点多 > 时间久。',
    milestones: ['第 1 篇闭环', '第 4 篇滚动复习', '第 12 篇阶段评估', '第 30 篇年度评估'],
    failureProtection: [
      '周二未写完 → 周三续写查证顺延，最晚周六闭环',
      '某天只有 10 分钟 → 切“10 分钟轻练”（只跟读或复习，不新开听写，单独标记）',
      '连续 ≥ 3 天没学 → 自动进入恢复模式，先复习当前篇，不换新材料',
      '周日为缓冲日：未闭环就补，已闭环则滚动复习旧篇；周复盘照常完成',
      '不达标 → 同一篇留篇一周，重点补跟读与复述',
    ],
  },
  {
    id: 'sales',
    order: 2,
    status: 'planning',
    primary: false,
    hasSubsystem: false,
    entryUrl: null,
    name: '销售与 Marketing',
    subtitle: '结合实际工作，练习销售思维与常见方案（规划中）',
    dailyTask: '待细化（仅在英语本周闭环且复习完成后，于周六余量或后续季度开启）',
    weeklyTask: '待细化（每周拆解 1 个真实客户/营销案例 + 沉淀 1 份方案框架）',
    mainMaterial: '待细化（工作实战案例库、经典销售与市场方法论）',
    completionCriteria: ['待细化：能独立输出可复用的客户沟通或营销方案'],
    evidenceType: ['待细化：案例拆解笔记、话术复盘、方案草稿'],
    upgradeCondition: '待细化',
    downgradeCondition: '待细化',
    reviewQueue: '待细化（复用总系统定期回顾机制）',
    milestones: ['待细化'],
    failureProtection: ['待细化：不挤占当前主攻技能每天 30 分钟基线'],
  },
  {
    id: 'ai',
    order: 3,
    status: 'planning',
    primary: false,
    hasSubsystem: false,
    entryUrl: null,
    name: 'AI 使用',
    subtitle: '周中弹性实践，周六综合运用（规划中）',
    dailyTask: '待细化（围绕真实工作流做小步工具实验）',
    weeklyTask: '待细化（每周落地 1 个可复用工作流或提示词模板）',
    mainMaterial: '待细化（官方文档、实际工作任务、自建工作流库）',
    completionCriteria: ['待细化：能在真实任务中稳定复现并提效'],
    evidenceType: ['待细化：工作流记录、前后对比样本、复盘摘要'],
    upgradeCondition: '待细化',
    downgradeCondition: '待细化',
    reviewQueue: '待细化（按月筛选保留高频模板）',
    milestones: ['待细化'],
    failureProtection: ['待细化：不挤占当前主攻技能基线'],
  },
];

/* 英语子系统独立年度配置（与总系统季度周期分离，不混用分母） */
export const DEFAULT_ENGLISH_SETTINGS = {
  annualStartDate: '2026-10-28',
  annualEndDate: '2027-10-27',
  stage: 1,
  challengeMode: false,
  dailyMinutes: 30,
  lightMinutes: 10,
  quickReviewMinutes: 15,
  saturdayComboMinutes: 90,
  annualTargetMin: 30,
  annualTargetMax: 40,
  stage1Range: [8, 12],
  stage2Range: [20, 30],
  upgradeStreak: 3,
  challengeEasyStreak: 5,
  downgradeShadowFailStreak: 2,
  noCloseBlockWeeks: 2,
  interruptionDays: 3,
  reviewEveryEpisodes: 4,
  bufferEveryWeeks: 12,
  minDictationAccuracy: 0.5,
  folderRoot: 'English/6ME',
};

export function createDefaultSegments(durationSec = 360) {
  const half = Math.max(60, Math.round(durationSec / 2));
  const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  return [
    {
      id: 'seg1',
      label: `0:00–${fmt(half)}`,
      startSec: 0,
      endSec: half,
      dictationDone: false,
      verifyDone: false,
      offScriptDone: false,
      retellDone: false,
      done: false,
      note: '',
    },
    {
      id: 'seg2',
      label: `${fmt(half)}–${fmt(durationSec)}`,
      startSec: half,
      endSec: durationSec,
      dictationDone: false,
      verifyDone: false,
      offScriptDone: false,
      retellDone: false,
      done: false,
      note: '',
    },
  ];
}

export function formatEpisodeId(seq) {
  return `EP${String(Math.max(1, Number(seq) || 1)).padStart(3, '0')}`;
}

export function createEpisode({
  seq = 1,
  title = '',
  sourceUrl = '',
  upName = '',
  collection = '',
  durationSec = 360,
  stage = 1,
  splitMode = stage === 1 ? 'split' : 'full',
  weekNo = 1,
  startedAt = '2026-10-28',
  status = 'active',
} = {}) {
  const safeDuration = Math.max(60, Math.min(3600, Number(durationSec) || 360));
  const mode = splitMode === 'split' ? 'split' : 'full';
  return {
    id: formatEpisodeId(seq),
    seq: Number(seq) || 1,
    title: title || `第 ${seq} 篇 6 Minute English（待填单集标题）`,
    sourceUrl,
    upName,
    collection,
    durationSec: safeDuration,
    splitMode: mode,
    segments: mode === 'split' ? createDefaultSegments(safeDuration) : [],
    stage: stage === 2 ? 2 : 1,
    weekNo: Math.max(1, Number(weekNo) || 1),
    status,
    startedAt,
    completedAt: null,
    weekClosedAt: null,
    criteria: {
      dictation: { done: false, hasTranscript: false, markedBlockers: false },
      verification: { done: false, blockerCategories: [], noBlockersConfirmed: false },
      shadowing: { sawScriptFirst: false, offScriptInSync: false, note: '' },
      retelling: { done: false, durationSec: 0, note: '' },
    },
    errorCounts: { vocab: 0, liaison: 0, structure: 0, attention: 0 },
    dictationAccuracy: null,
    effortLevel: 'normal', // easy | normal | hard
    review: { lastReviewedAt: null, reviewCount: 0, retellScore: null },
    progressionTag: 'keep', // keep | pass | upgrade | downgrade
    evidenceLinks: {
      folder: `English/6ME/${String(seq).padStart(3, '0')}_Title/`,
      transcript: '',
      shadow1: '',
      shadow2: '',
      retell: '',
    },
    notes: '',
  };
}

export function createWeek1Checklist() {
  return [
    { id: 'W1-1', step: 1, label: '在 B 站搜索并收藏 2–3 个稳定的 6 Minute English 合集为主库', why: '避免每天四处找散集', done: false, doneAt: null },
    { id: 'W1-2', step: 2, label: '选定第 1 集，下载音频/视频与英文字幕文本到本地目录', why: '防止 B 站视频失效，方便离线跟读', done: false, doneAt: null },
    { id: 'W1-3', step: 3, label: '建立单篇文件夹 English/6ME/001_Title/ 及 recordings/ 目录', why: '每篇留证据：听写稿、录音与卡点笔记', done: false, doneAt: null },
    { id: 'W1-4', step: 4, label: '阶段一确认拆段点（0:00–3:00 与 3:00–6:00），不硬撑整集', why: '3–5 分钟起步先跑通流程', done: false, doneAt: null },
    { id: 'W1-5', step: 5, label: '周一关闭字幕盲听并逐句听写，写不出标卡点跳过', why: '不用字幕“救”自己，先暴露真实听辨卡点', done: false, doneAt: null },
    { id: 'W1-6', step: 6, label: '周三开英文字幕对照查证，按 4 类归类卡点（不逐词抄字典）', why: '只处理影响理解的卡点，区分生词/连读/结构/注意力', done: false, doneAt: null },
    { id: 'W1-7', step: 7, label: '周四开始看稿跟读并录音，周五推进影子跟读与脱稿跟读', why: '先 0.75 倍速再回原速，留录音证据', done: false, doneAt: null },
    { id: 'W1-8', step: 8, label: '周六上午 08:00–08:30 分段背诵并录一段 1–2 分钟脱稿复述', why: '用自己的话说清楚才算真掌握', done: false, doneAt: null },
    { id: 'W1-9', step: 9, label: '周日整体复习一遍，并在「复习复盘」完成第一次周复盘三问', why: '无论是否闭环都复盘，决定下周留篇/新篇/升级', done: false, doneAt: null },
  ];
}

export function createInitialState(today = '2026-10-28') {
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : '2026-10-28';
  return {
    app: APP_ID,
    schemaVersion: SCHEMA_VERSION,
    skillId: 'english',
    createdAt: safeDate,
    updatedAt: new Date().toISOString(),
    skillSystem: {
      quarterCycle: { ...DEFAULT_QUARTER_CYCLE },
      activeSkillId: 'english',
      skills: structuredClone(DEFAULT_SKILLS),
    },
    english: {
      settings: { ...DEFAULT_ENGLISH_SETTINGS },
      episodes: [
        createEpisode({
          seq: 1,
          title: '6 Minute English · 第 1 篇（点击编辑填写 B 站标题）',
          durationSec: 360,
          stage: 1,
          splitMode: 'split',
          weekNo: 1,
          startedAt: safeDate,
          status: 'active',
        }),
      ],
      dailyCheckins: [],
      weeklyReviews: [],
      reviewLogs: [],
      week1Checklist: createWeek1Checklist(),
      progressionLog: [],
    },
  };
}
