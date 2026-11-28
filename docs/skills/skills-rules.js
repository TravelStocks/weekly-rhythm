/* 技能系统纯函数规则引擎与备份校验器（零 DOM / localStorage / 系统时钟依赖） */

import {
  APP_ID,
  SCHEMA_VERSION,
  ENUMS,
  DEFAULT_QUARTER_CYCLE,
  DEFAULT_SKILLS,
  DEFAULT_ENGLISH_SETTINGS,
  createWeek1Checklist,
} from './skills-schema.js';
import { DAY_RHYTHM, MILESTONE_DEFINITIONS } from './skills-guides.js';

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;
const EP_ID_RE = /^EP\d{3,}$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/* ---------- 日期工具（纯 UTC 历法计算，不受本地时区夏令时偏移影响） ---------- */

export function parseYMD(ymd) {
  if (typeof ymd !== 'string' || !YMD_RE.test(ymd)) return null;
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt;
}

export function formatYMD(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function diffDays(fromYmd, toYmd) {
  const a = parseYMD(fromYmd);
  const b = parseYMD(toYmd);
  if (!a || !b) return null;
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

export function getIsoDayOfWeek(ymd) {
  const dt = parseYMD(ymd);
  if (!dt) return null;
  const raw = dt.getUTCDay();
  return raw === 0 ? 7 : raw; // 1=周一 ... 7=周日
}

export function getMondayOf(ymd) {
  const dt = parseYMD(ymd);
  if (!dt) return null;
  const dow = getIsoDayOfWeek(ymd);
  const monday = new Date(dt.getTime() - (dow - 1) * 86400000);
  return formatYMD(monday);
}

/* ---------- 1. 单集与训练段完成判定 ---------- */

export function evaluateSegment(seg) {
  if (!seg || typeof seg !== 'object') return false;
  if (seg.done === true) return true;
  return (
    seg.dictationDone === true &&
    seg.verifyDone === true &&
    seg.offScriptDone === true &&
    seg.retellDone === true
  );
}

export function evaluateEpisode(ep) {
  if (!ep || typeof ep !== 'object') {
    return {
      ok: false,
      error: 'INVALID_EPISODE',
      passed: false,
      canMarkComplete: false,
      codes: ['INVALID_EPISODE'],
      checks: { segments: false, dictation: false, verification: false, shadowing: false, retelling: false },
      retellWindowSec: [60, 120],
      suggestedAction: '篇目数据无效',
    };
  }

  const c = ep.criteria || {};
  const d = c.dictation || {};
  const v = c.verification || {};
  const s = c.shadowing || {};
  const r = c.retelling || {};

  const durationSec = Number(ep.durationSec);
  const validDuration = Number.isFinite(durationSec) && durationSec > 0;
  // 整集复述窗口：<=240 秒按 30-60 秒，>240 秒（如 6 分钟整集）按 60-120 秒（1-2 分钟）
  const retellWindowSec = !validDuration ? [60, 120] : durationSec <= 240 ? [30, 60] : [60, 120];
  const [lo, hi] = retellWindowSec;

  const isSplit = ep.splitMode === 'split' && Array.isArray(ep.segments) && ep.segments.length > 0;
  const totalSegments = isSplit ? ep.segments.length : 0;
  const doneSegments = isSplit ? ep.segments.filter(evaluateSegment).length : 0;
  const segmentsOk = !isSplit || doneSegments === totalSegments;

  const validBlockers = Array.isArray(v.blockerCategories)
    ? v.blockerCategories.filter((x) => ENUMS.blocker.includes(x))
    : [];

  const checks = {
    segments: segmentsOk,
    dictation: d.done === true && d.hasTranscript === true && d.markedBlockers === true,
    verification: v.done === true && (validBlockers.length > 0 || v.noBlockersConfirmed === true),
    shadowing: s.offScriptInSync === true,
    retelling:
      r.done === true &&
      Number.isFinite(Number(r.durationSec)) &&
      validDuration &&
      Number(r.durationSec) >= lo &&
      Number(r.durationSec) <= hi,
  };

  const codes = [];
  if (!checks.segments) codes.push('SEGMENTS_INCOMPLETE');
  if (!checks.dictation) codes.push('DICTATION_INCOMPLETE');
  if (!checks.verification) codes.push('VERIFICATION_NO_CATEGORY');
  if (!checks.shadowing) codes.push('SHADOWING_NOT_IN_SYNC');
  if (r.done !== true) codes.push('RETELL_MISSING');
  else if (!Number.isFinite(Number(r.durationSec)) || !validDuration) codes.push('RETELL_INVALID_DURATION');
  else if (Number(r.durationSec) < lo) codes.push('RETELL_TOO_SHORT');
  else if (Number(r.durationSec) > hi) codes.push('RETELL_TOO_LONG');

  const lowAccuracyHint =
    ep.dictationAccuracy !== null &&
    ep.dictationAccuracy !== undefined &&
    Number.isFinite(Number(ep.dictationAccuracy)) &&
    Number(ep.dictationAccuracy) >= 0 &&
    Number(ep.dictationAccuracy) < 0.5;

  const passed =
    checks.segments &&
    checks.dictation &&
    checks.verification &&
    checks.shadowing &&
    checks.retelling;

  const alreadyCompleted = ep.status === 'completed';

  let suggestedAction = '可标记整集完成（计入 1 篇）';
  if (passed && alreadyCompleted) {
    suggestedAction = '已完成整集闭环';
  } else if (!passed) {
    if (!checks.segments) {
      suggestedAction = `先完成全部训练段（${doneSegments}/${totalSegments}），两段均完成且整集 4 项硬标准通过才计 1 篇`;
    } else if (!checks.shadowing) {
      suggestedAction = '留篇一周，重点补跟读和脱稿跟原声';
    } else if (!checks.retelling) {
      suggestedAction = `补一条 ${lo}–${hi} 秒脱稿复述录音`;
    } else if (!checks.dictation) {
      suggestedAction = '补齐听写稿并标记卡点位置';
    } else {
      suggestedAction = '完成卡点归类（生词 / 连读弱读 / 句子结构 / 注意力）';
    }
  }

  return {
    ok: true,
    passed,
    alreadyCompleted,
    canMarkComplete: passed && !alreadyCompleted,
    isSplit,
    segmentProgress: { done: doneSegments, total: totalSegments },
    checks,
    codes,
    retellWindowSec,
    lowAccuracyHint,
    suggestedAction,
  };
}

/* ---------- 2. 升级 / 降档 / 挑战信号计算（只出建议，不擅自修改阶段） ---------- */

function countTrailing(list, predicate) {
  let count = 0;
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (predicate(list[i])) count += 1;
    else break;
  }
  return count;
}

export function computeProgressionAdvice(episodes = [], weeklyReviews = [], settings = DEFAULT_ENGLISH_SETTINGS) {
  const stage = Number(settings?.stage ?? 1);
  if (stage !== 1 && stage !== 2) {
    return {
      ok: false,
      error: 'INVALID_STAGE',
      decision: 'hold',
      fromStage: stage,
      toStage: stage,
      signals: [],
      counters: {},
      summary: '当前阶段配置无效，请检查阶段设置。',
    };
  }

  const upgradeStreakTarget = Number(settings?.upgradeStreak ?? 3);
  const challengeEasyTarget = Number(settings?.challengeEasyStreak ?? 5);
  const shadowFailTarget = Number(settings?.downgradeShadowFailStreak ?? 2);
  const noCloseTarget = Number(settings?.noCloseBlockWeeks ?? 2);

  const sortedEps = [...episodes].sort((a, b) => (a.seq || 0) - (b.seq || 0));
  const completedEps = sortedEps.filter((e) => e.status === 'completed');

  // 评估脱稿失败的集合：已结项或标记过周结/降档的篇目（排除 dropped）
  const evaluatedForFail = sortedEps.filter(
    (e) =>
      e.status === 'completed' ||
      (e.status !== 'dropped' && (Boolean(e.weekClosedAt) || e.progressionTag === 'downgrade'))
  );

  const passStreak = countTrailing(
    completedEps,
    (e) => evaluateEpisode(e).passed && e.effortLevel !== 'hard'
  );
  const easyStreak = countTrailing(
    completedEps,
    (e) => e.stage === 2 && evaluateEpisode(e).passed && e.effortLevel === 'easy'
  );
  const shadowFailStreak = countTrailing(
    evaluatedForFail,
    (e) => e.criteria?.shadowing?.offScriptInSync !== true
  );

  const sortedReviews = [...weeklyReviews].sort((a, b) => (a.weekNo || 0) - (b.weekNo || 0));
  const noCloseWeeks = countTrailing(sortedReviews, (r) => r.meetsCompletion !== true);

  const activeEps = sortedEps.filter((e) => e.status === 'active');
  const activeEp = activeEps.length > 0 ? activeEps[activeEps.length - 1] : null;
  const lowAccuracyActive =
    activeEp &&
    activeEp.dictationAccuracy !== null &&
    activeEp.dictationAccuracy !== undefined &&
    Number.isFinite(Number(activeEp.dictationAccuracy)) &&
    Number(activeEp.dictationAccuracy) < (settings?.minDictationAccuracy ?? 0.5);

  const signals = [];

  if (lowAccuracyActive) {
    signals.push({
      code: 'LOW_ACCURACY_SHORTEN',
      severity: 'warn',
      title: '当前篇听写正确率低于 50%',
      detail: '建议换更短片段或拆段推进，这属于正常难度保护，不算失败。',
      actionType: 'split_or_shorten',
    });
  }

  if (shadowFailStreak >= shadowFailTarget) {
    signals.push({
      code: stage === 1 ? 'DOWNGRADE_SPLIT_SEGMENT' : 'DOWNGRADE_TO_STAGE1',
      severity: 'alert',
      title: stage === 1 ? '连续 2 篇脱稿跟读未达标：建议拆段降压' : '连续 2 篇脱稿跟读未达标：建议回退阶段一',
      detail:
        stage === 1
          ? '已连续 2 篇周六无法脱稿跟原声，建议保持阶段一并将 6 分钟单集拆为 0:00–3:00 / 3:00–6:00 两段推进。'
          : '已连续 2 篇周六无法脱稿跟原声，建议确认退回阶段一（3–5 分钟片段）稳固节奏。',
      actionType: 'downgrade',
      toStage: 1,
    });
  }

  const blocksUpgrade = noCloseWeeks >= noCloseTarget;
  if (blocksUpgrade) {
    signals.push({
      code: 'NO_CLOSE_2_WEEKS',
      severity: 'warn',
      title: '连续 2 周未完成闭环：暂缓升级',
      detail: '规则要求先跑顺一周闭环节奏，本轮不建议升级（历史成绩与当前阶段不变）。',
      actionType: 'hold',
    });
  }

  let decision = 'hold';
  let toStage = stage;
  let challengeUnlocked = false;

  if (shadowFailStreak >= shadowFailTarget) {
    decision = 'downgrade';
    toStage = 1;
  } else if (!blocksUpgrade && stage === 1 && passStreak >= upgradeStreakTarget) {
    decision = 'upgrade';
    toStage = 2;
    signals.push({
      code: 'UPGRADE_TO_STAGE2',
      severity: 'success',
      title: '满足阶段一 → 阶段二升级条件',
      detail: `已连续 ${passStreak} 篇完整单集达标且不吃力，可由你确认升级至阶段二（完整 6 分钟单集）。`,
      actionType: 'upgrade',
      toStage: 2,
    });
  } else if (!blocksUpgrade && stage === 2 && easyStreak >= challengeEasyTarget) {
    challengeUnlocked = true;
    signals.push({
      code: 'CHALLENGE_UNLOCKED',
      severity: 'success',
      title: '已解锁 8–10 分钟可选挑战',
      detail: `阶段二已连续 ${easyStreak} 篇记录为“轻松达标”，可按需开启 8–10 分钟挑战（非必须）。`,
      actionType: 'enable_challenge',
      toStage: 2,
    });
  }

  const remainingForUpgrade =
    stage === 1
      ? Math.max(0, upgradeStreakTarget - passStreak)
      : Math.max(0, challengeEasyTarget - easyStreak);

  const primarySignal =
    signals.find((s) => s.actionType === 'downgrade') ||
    signals.find((s) => s.code === 'NO_CLOSE_2_WEEKS') ||
    signals.find((s) => s.actionType === 'upgrade') ||
    signals.find((s) => s.actionType === 'enable_challenge') ||
    signals[0] ||
    null;

  const summary =
    primarySignal
      ? primarySignal.title
      : stage === 1
        ? `阶段一稳步推进中：再连续达标 ${remainingForUpgrade} 篇完整单集即可触发升级建议。`
        : `阶段二稳定提升中：再连续 ${remainingForUpgrade} 篇记录“轻松达标”可解锁 8–10 分钟可选挑战。`;

  return {
    ok: true,
    decision,
    fromStage: stage,
    toStage,
    blocksUpgrade,
    challengeUnlocked,
    remainingForUpgrade,
    signals,
    counters: {
      completedCount: completedEps.length,
      passStreak,
      easyStreak,
      shadowFailStreak,
      noCloseWeeks,
    },
    summary,
  };
}

/* ---------- 3. 复习池确定性排序（未复习/复述弱 > 卡点多 > 时间久） ---------- */

export function rankReviewPool(episodes = [], today = '2026-10-28') {
  const completed = episodes.filter((e) => e && e.status === 'completed');

  const ranked = completed.map((ep) => {
    const rev = ep.review || {};
    const reviewCount = Number(rev.reviewCount) || 0;
    const retellScore = rev.retellScore == null ? null : Number(rev.retellScore);

    let tier = 1;
    let reason = 'stale';
    let reasonLabel = '常规轮换';

    if (reviewCount === 0) {
      tier = 3;
      reason = 'never_reviewed';
      reasonLabel = '已完成尚未复习';
    } else if (retellScore !== null && retellScore <= 2) {
      tier = 3;
      reason = 'weak_retell';
      reasonLabel = `复述偏弱（${retellScore}/5）`;
    } else if (retellScore === null || retellScore === 3) {
      tier = 2;
      reason = 'medium_retell';
      reasonLabel = retellScore === null ? '待补复述评分' : '复述一般（3/5）';
    }

    const ec = ep.errorCounts || {};
    const blockers = Math.max(
      0,
      Math.min(
        999,
        (Number(ec.vocab) || 0) +
          (Number(ec.liaison) || 0) +
          (Number(ec.structure) || 0) +
          (Number(ec.attention) || 0)
      )
    );

    const anchor = rev.lastReviewedAt || ep.completedAt || ep.startedAt || today;
    const rawDays = diffDays(anchor, today);
    const daysSince = rawDays == null ? 0 : Math.max(0, Math.min(999, rawDays));

    if (tier < 3 && blockers >= 8) {
      reason = 'many_blockers';
      reasonLabel = `卡点较多（${blockers} 处）`;
    } else if (tier === 1 && daysSince >= 14) {
      reason = 'stale';
      reasonLabel = `距上次已 ${daysSince} 天`;
    }

    const score = tier * 1000000 + blockers * 1000 + daysSince;

    return {
      episodeId: ep.id,
      seq: ep.seq || 0,
      title: ep.title,
      stage: ep.stage,
      completedAt: ep.completedAt,
      lastReviewedAt: rev.lastReviewedAt || null,
      reviewCount,
      retellScore,
      blockers,
      daysSince,
      tier,
      score,
      reason,
      reasonLabel,
    };
  });

  ranked.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.seq !== b.seq) return a.seq - b.seq;
    return String(a.episodeId).localeCompare(String(b.episodeId));
  });

  return ranked;
}

/* ---------- 4. 周期提醒（每 4 篇滚动复习、每 12 周缓冲周、4 大里程碑、独立年度进度） ---------- */

export function getCycleReminders(episodes = [], settings = DEFAULT_ENGLISH_SETTINGS, today = '2026-10-28') {
  const startDate = settings?.annualStartDate || '2026-10-28';
  const endDate = settings?.annualEndDate || '2027-10-27';
  const startDt = parseYMD(startDate);
  const endDt = parseYMD(endDate);
  const todayDt = parseYMD(today);

  if (!startDt || !endDt || !todayDt) {
    return { ok: false, error: 'INVALID_DATE', reminders: [] };
  }

  const week1Monday = getMondayOf(startDate);
  const daysFromStart = diffDays(startDate, today);
  const daysFromMonday = diffDays(week1Monday, today);
  const notStarted = daysFromStart < 0;
  const weekNo = notStarted ? 0 : Math.floor(daysFromMonday / 7) + 1;
  const dayOfWeek = getIsoDayOfWeek(today);

  const completed = [...episodes]
    .filter((e) => e && e.status === 'completed')
    .sort((a, b) => {
      const ca = a.completedAt || '';
      const cb = b.completedAt || '';
      if (ca !== cb) return ca.localeCompare(cb);
      return (a.seq || 0) - (b.seq || 0);
    });

  const completedCount = completed.length;
  const everyN = Number(settings?.reviewEveryEpisodes ?? 4);
  const batchEnd = Math.floor(completedCount / everyN) * everyN;
  const batchEpisodes = batchEnd > 0 ? completed.slice(batchEnd - everyN, batchEnd) : [];
  const unreviewedInBatch = batchEpisodes.filter((e) => (Number(e.review?.reviewCount) || 0) === 0);
  const every4Due = batchEpisodes.length > 0 && unreviewedInBatch.length > 0;

  const bufferEvery = Number(settings?.bufferEveryWeeks ?? 12);
  const isBufferWeek = weekNo > 0 && weekNo % bufferEvery === 0;
  const nextBufferWeekNo =
    weekNo <= 0
      ? bufferEvery
      : isBufferWeek
        ? weekNo
        : Math.ceil((weekNo + 1) / bufferEvery) * bufferEvery;

  const milestones = MILESTONE_DEFINITIONS.map((m) => ({
    ...m,
    reached: completedCount >= m.target,
    remaining: Math.max(0, m.target - completedCount),
  }));

  const totalAnnualDays = Math.max(1, diffDays(startDate, endDate) || 365);
  const timeProgressPct = Math.round(
    Math.max(0, Math.min(1, daysFromStart / totalAnnualDays)) * 1000
  ) / 10;

  const targetMin = Number(settings?.annualTargetMin ?? 30);
  const targetMax = Number(settings?.annualTargetMax ?? 40);
  const episodeProgressPct = Math.round(
    Math.max(0, Math.min(1, completedCount / targetMin)) * 1000
  ) / 10;

  const reminders = [];
  if (notStarted) {
    reminders.push({
      code: 'CYCLE_NOT_STARTED',
      level: 'info',
      text: `英语年度周期将于 ${startDate} 启动，可先完成第一周启动清单。`,
    });
  }
  if (every4Due) {
    reminders.push({
      code: 'REVIEW_4_DUE',
      level: 'action',
      text: `已完成第 ${batchEnd} 篇，触发每 ${everyN} 篇滚动复习：本批还有 ${unreviewedInBatch.length} 篇待完成“听+跟+复述 30 秒”。`,
    });
  }
  if (isBufferWeek) {
    reminders.push({
      code: 'BUFFER_WEEK',
      level: 'warn',
      text: `本周为第 ${weekNo} 周（每 ${bufferEvery} 周缓冲复习周）：不学新篇，集中清复习池。`,
    });
  }

  return {
    ok: true,
    notStarted,
    week1Monday,
    weekNo,
    dayOfWeek,
    completedCount,
    annual: {
      startDate,
      endDate,
      targetMin,
      targetMax,
      timeProgressPct,
      episodeProgressPct,
    },
    every4: {
      due: every4Due,
      batchEnd,
      remaining: unreviewedInBatch.length,
      batchEpisodeIds: batchEpisodes.map((e) => e.id),
      nextDueAtCount: batchEnd + everyN,
    },
    bufferWeek: {
      isBufferWeek,
      currentWeekNo: weekNo,
      nextBufferWeekNo,
    },
    milestones,
    reminders,
  };
}

/* ---------- 5. 今日训练计划生成（默认建议 + 承接昨日 + 弹性模式 + 3 天中断恢复） ---------- */

export function getDaysSinceLastStudy(recentCheckins = [], today = '2026-10-28') {
  if (!Array.isArray(recentCheckins) || recentCheckins.length === 0) return 0;
  const studiedDates = recentCheckins
    .filter((c) => c && parseYMD(c.date) && (Number(c.actualMinutes) || 0) > 0 && c.date <= today)
    .map((c) => c.date)
    .sort();
  if (studiedDates.length === 0) return 0;
  const latest = studiedDates[studiedDates.length - 1];
  const gap = diffDays(latest, today);
  return gap == null ? 0 : Math.max(0, gap);
}

export function getTodayPlan({
  dayOfWeek,
  activeEpisode = null,
  recentCheckins = [],
  requestedMode = 'normal',
  rankedPool = [],
  today = '2026-10-28',
  isBufferWeek = false,
} = {}) {
  const dow = Number(dayOfWeek);
  if (!Number.isInteger(dow) || dow < 1 || dow > 7) {
    return { ok: false, error: 'INVALID_DAY_OF_WEEK' };
  }

  const daysSinceStudy = getDaysSinceLastStudy(recentCheckins, today);
  const autoRecovery = daysSinceStudy >= 3;

  const sortedCheckins = [...recentCheckins]
    .filter((c) => c && c.date)
    .sort((a, b) => a.date.localeCompare(b.date));
  const latestCheckin = sortedCheckins.length > 0 ? sortedCheckins[sortedCheckins.length - 1] : null;
  const carriedOver = latestCheckin?.nextStart?.trim() || null;

  let mode = requestedMode || 'normal';
  const warnings = [];
  const notes = [];

  if (mode === 'normal' && autoRecovery) {
    mode = 'recovery';
    warnings.push('INTERRUPTION_3D');
    notes.push(`已连续 ${daysSinceStudy} 天未打卡，自动切换为「中断恢复模式」：先复习当前篇，不换新材料。`);
  }

  if (mode === 'normal' && dow === 6) {
    mode = 'saturday_combo';
  }

  if (!activeEpisode && mode !== 'light' && mode !== 'quick_review') {
    warnings.push('NO_ACTIVE_EPISODE');
    notes.push('当前尚无进行中的篇目，请先在「篇目档案」创建或激活一篇 6 Minute English。');
  }

  let tasks = [];
  let totalMinutes = 30;
  let countsAsFull = true;
  let headline = '';

  if (mode === 'light') {
    countsAsFull = false;
    totalMinutes = 10;
    warnings.push('LIGHT_MODE_NO_NEW_DICTATION');
    headline = '10 分钟轻练模式（单独标记，不新开听写）';
    tasks = [
      {
        id: dow === 7 ? 'review' : 'shadow_script',
        label: dow === 7 ? '快速复习当前篇或复习池首篇（10 分钟）' : '跟读当前篇熟段 10 分钟，保持手感不断档',
        minutes: 10,
      },
    ];
  } else if (mode === 'quick_review') {
    countsAsFull = false;
    totalMinutes = 15;
    warnings.push('QUICK_REVIEW_MODE');
    headline = '15 分钟快速复习（单独标记，不计完整训练）';
    tasks = [
      { id: 'review', label: '回听一遍 + 脱稿复述 30–60 秒', minutes: 15 },
    ];
  } else if (mode === 'recovery') {
    countsAsFull = true;
    totalMinutes = 30;
    headline = '中断恢复（30 分钟只复习当前篇，不换新材料）';
    tasks = [
      { id: 'blind_listen', label: '听一遍当前篇找回语感', minutes: 10 },
      { id: 'shadow_script', label: '看稿跟读当前篇', minutes: 10 },
      { id: 'retell', label: '尝试复述一遍当前篇', minutes: 10 },
    ];
  } else if (isBufferWeek) {
    countsAsFull = true;
    totalMinutes = 30;
    warnings.push('BUFFER_WEEK_ACTIVE');
    headline = '第 12 周缓冲复习周：不学新篇，集中清复习池';
    const topTitles = rankedPool.slice(0, 2).map((r) => `${r.episodeId}`).join(' / ') || '复习池篇目';
    tasks = [
      { id: 'review', label: `滚动复习优先篇目（${topTitles}）：听一遍 + 跟一遍 + 复述 30 秒`, minutes: 25 },
      { id: 'weekly_review', label: '更新复述评分与复习留痕', minutes: 5 },
    ];
  } else if (dow === 7) {
    countsAsFull = true;
    totalMinutes = 30;
    const epEval = activeEpisode ? evaluateEpisode(activeEpisode) : null;
    if (epEval && !epEval.passed) {
      headline = '周日缓冲日：优先补齐本周未达标项（绝不新开听写）';
      tasks = [
        { id: 'shadow_offscript', label: '针对未通过项补练跟读 / 脱稿跟原声', minutes: 15, makeup: true },
        { id: 'retell', label: '补录复述并检查 4 条完成标准', minutes: 10, makeup: true },
        { id: 'weekly_review', label: '完成周复盘三问（未闭环也照做）', minutes: 5 },
      ];
    } else {
      headline = '周日缓冲日：本周已闭环，滚动复习旧篇 + 周复盘三问';
      const nextReview = rankedPool[0] ? `${rankedPool[0].episodeId} ${rankedPool[0].title}` : '当前篇整体复习';
      tasks = [
        { id: 'review', label: `整体复习 / 复习池优先篇（${nextReview}）：听 + 跟 + 试背 + 复述`, minutes: 25 },
        { id: 'weekly_review', label: '完成周复盘三问，决定下周节奏', minutes: 5 },
      ];
    }
  } else if (mode === 'saturday_combo') {
    const sat = DAY_RHYTHM[5];
    countsAsFull = true;
    totalMinutes = 90;
    headline = '周六综合块（08:00–09:30）：30 分必做验收 + 60 分可选加练';
    tasks = sat.tasks.map((t) => ({ ...t }));
    notes.push('已包含当天 30 分钟训练基线，不另加 30 分钟；仅在本周英语闭环且复习完成后再做副技能探索。');
  } else {
    const dayInfo = DAY_RHYTHM[dow - 1];
    countsAsFull = true;
    totalMinutes = 30;
    headline = `${dayInfo.name}建议：${dayInfo.focus}（未完成顺延承接，不机械跳步）`;
    tasks = dayInfo.tasks.map((t) => ({ ...t }));
  }

  return {
    ok: true,
    dayOfWeek: dow,
    requestedMode,
    mode,
    headline,
    countsAsFull,
    totalMinutes,
    tasks,
    episode: activeEpisode
      ? {
          id: activeEpisode.id,
          title: activeEpisode.title,
          stage: activeEpisode.stage,
          splitMode: activeEpisode.splitMode,
        }
      : null,
    carriedOver,
    recovery: { triggered: autoRecovery, daysSinceStudy },
    warnings,
    notes,
  };
}

/* ---------- 6. 备份导入校验（14 条安全规则）与前向迁移 ---------- */

function hasForbiddenKeys(value) {
  if (!value || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some(hasForbiddenKeys);
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key)) return true;
    if (hasForbiddenKeys(value[key])) return true;
  }
  return false;
}

export function safeJsonParse(rawText) {
  if (typeof rawText !== 'string') return { ok: false, error: '备份内容必须是 JSON 字符串' };
  if (rawText.length > 5 * 1024 * 1024) return { ok: false, error: '备份文件超过 5 MB 上限' };
  // 检测原始文本中是否包含恶意原型污染键
  if (/"(__proto__|constructor|prototype)"\s*:/.test(rawText)) {
    return { ok: false, error: '检测到非法保留键名（原型污染防护拦截）', code: 'PROTOTYPE_POLLUTION' };
  }
  try {
    const parsed = JSON.parse(rawText);
    return { ok: true, data: parsed };
  } catch (err) {
    return { ok: false, error: `JSON 语法错误：${err.message}`, code: 'INVALID_JSON' };
  }
}

export function migrateState(raw) {
  const from = Number(raw?.schemaVersion ?? 0);
  const steps = [];
  const next = structuredClone(raw);

  if (from === 0) {
    next.app = APP_ID;
    next.schemaVersion = SCHEMA_VERSION;
    next.skillId = next.skillId || 'english';
    next.skillSystem = next.skillSystem || {
      quarterCycle: { ...DEFAULT_QUARTER_CYCLE },
      activeSkillId: 'english',
      skills: structuredClone(DEFAULT_SKILLS),
    };
    next.english = next.english || {};
    next.english.settings = { ...DEFAULT_ENGLISH_SETTINGS, ...(next.english.settings || {}) };
    next.english.episodes = Array.isArray(next.english.episodes) ? next.english.episodes : [];
    next.english.dailyCheckins = Array.isArray(next.english.dailyCheckins) ? next.english.dailyCheckins : [];
    next.english.weeklyReviews = Array.isArray(next.english.weeklyReviews) ? next.english.weeklyReviews : [];
    next.english.reviewLogs = Array.isArray(next.english.reviewLogs) ? next.english.reviewLogs : [];
    next.english.week1Checklist = Array.isArray(next.english.week1Checklist)
      ? next.english.week1Checklist
      : createWeek1Checklist();
    next.english.progressionLog = Array.isArray(next.english.progressionLog) ? next.english.progressionLog : [];
    steps.push('0->1: 补齐 schemaVersion、总系统字段与默认配置');
  }

  // 补齐新字段默认值，不做破坏性删除
  next.english.settings = { ...DEFAULT_ENGLISH_SETTINGS, ...(next.english.settings || {}) };
  next.english.progressionLog = Array.isArray(next.english.progressionLog) ? next.english.progressionLog : [];
  next.skillSystem.quarterCycle = { ...DEFAULT_QUARTER_CYCLE, ...(next.skillSystem.quarterCycle || {}) };
  if (!Array.isArray(next.skillSystem.skills) || next.skillSystem.skills.length === 0) {
    next.skillSystem.skills = structuredClone(DEFAULT_SKILLS);
  }
  for (const ep of next.english.episodes || []) {
    if (!ep.splitMode) ep.splitMode = Array.isArray(ep.segments) && ep.segments.length > 0 ? 'split' : 'full';
    if (!Array.isArray(ep.segments)) ep.segments = [];
    if (!ep.effortLevel) ep.effortLevel = 'normal';
    if (!ep.evidenceLinks) ep.evidenceLinks = { folder: '', transcript: '', shadow1: '', shadow2: '', retell: '' };
  }

  return { state: next, migration: { from, to: SCHEMA_VERSION, steps } };
}

export function validateBackup(raw, currentState = null, today = null) {
  const errors = [];
  const warnings = [];

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      errors: [{ code: 'INVALID_ROOT', path: '$', message: '备份顶层必须是 JSON 对象' }],
      warnings,
      stats: null,
      normalized: null,
    };
  }

  if (hasForbiddenKeys(raw)) {
    return {
      ok: false,
      errors: [{ code: 'PROTOTYPE_POLLUTION', path: '$', message: '检测到禁止的原型键名' }],
      warnings,
      stats: null,
      normalized: null,
    };
  }

  if (raw.app !== APP_ID) {
    errors.push({ code: 'INVALID_APP', path: '$.app', message: `应用标识不匹配（应为 ${APP_ID}）` });
  }

  const sv = raw.schemaVersion;
  if (!Number.isInteger(sv) || sv < 0) {
    errors.push({ code: 'INVALID_SCHEMA_VERSION', path: '$.schemaVersion', message: '缺少有效的 schemaVersion' });
  } else if (sv > SCHEMA_VERSION) {
    errors.push({
      code: 'BACKUP_TOO_NEW',
      path: '$.schemaVersion',
      message: `备份版本（v${sv}）高于当前应用版本（v${SCHEMA_VERSION}），已拒绝写入`,
    });
  }

  if (!raw.skillSystem || typeof raw.skillSystem !== 'object') {
    errors.push({ code: 'MISSING_SKILL_SYSTEM', path: '$.skillSystem', message: '缺少总系统数据 skillSystem' });
  }
  if (!raw.english || typeof raw.english !== 'object') {
    errors.push({ code: 'MISSING_ENGLISH', path: '$.english', message: '缺少英语子系统数据 english' });
  }

  if (errors.length > 0) {
    return { ok: false, errors, warnings, stats: null, normalized: null };
  }

  const eng = raw.english;
  const requiredArrays = ['episodes', 'dailyCheckins', 'weeklyReviews', 'reviewLogs', 'week1Checklist'];
  for (const field of requiredArrays) {
    if (!Array.isArray(eng[field])) {
      errors.push({ code: 'INVALID_COLLECTION', path: `$.english.${field}`, message: `${field} 必须是数组` });
    }
  }
  if (!eng.settings || typeof eng.settings !== 'object' || Array.isArray(eng.settings)) {
    errors.push({ code: 'INVALID_SETTINGS', path: '$.english.settings', message: 'settings 必须是对象' });
  }

  if (errors.length > 0) {
    return { ok: false, errors, warnings, stats: null, normalized: null };
  }

  // 校验 episodes
  const epIds = new Set();
  const epSeqs = new Set();
  let activeCount = 0;

  eng.episodes.forEach((ep, idx) => {
    const p = `$.english.episodes[${idx}]`;
    if (!ep || typeof ep !== 'object') {
      errors.push({ code: 'INVALID_EPISODE', path: p, message: '篇目条目必须是对象' });
      return;
    }
    if (typeof ep.id !== 'string' || !EP_ID_RE.test(ep.id)) {
      errors.push({ code: 'INVALID_EP_ID', path: `${p}.id`, message: `非法篇目编号：${ep.id}` });
    } else if (epIds.has(ep.id)) {
      errors.push({ code: 'DUPLICATE_EP_ID', path: `${p}.id`, message: `篇目编号重复：${ep.id}` });
    } else {
      epIds.add(ep.id);
    }

    if (!Number.isInteger(ep.seq) || ep.seq < 1) {
      errors.push({ code: 'INVALID_EP_SEQ', path: `${p}.seq`, message: '篇目序号必须是正整数' });
    } else if (epSeqs.has(ep.seq)) {
      errors.push({ code: 'DUPLICATE_EP_SEQ', path: `${p}.seq`, message: `篇目序号重复：${ep.seq}` });
    } else {
      epSeqs.add(ep.seq);
    }

    if (!ENUMS.episodeStatus.includes(ep.status)) {
      errors.push({ code: 'INVALID_STATUS', path: `${p}.status`, message: `非法篇目状态：${ep.status}` });
    }
    if (ep.status === 'active') activeCount += 1;
    if (ep.status === 'completed' && !parseYMD(ep.completedAt)) {
      errors.push({ code: 'MISSING_COMPLETED_AT', path: `${p}.completedAt`, message: '已完成篇目必须有合法完成日期' });
    }
    if (!ENUMS.stage.includes(ep.stage)) {
      errors.push({ code: 'INVALID_STAGE', path: `${p}.stage`, message: `非法阶段值：${ep.stage}` });
    }
    if (ep.startedAt && !parseYMD(ep.startedAt)) {
      errors.push({ code: 'INVALID_DATE', path: `${p}.startedAt`, message: `非法日期：${ep.startedAt}` });
    }
    const dur = Number(ep.durationSec);
    if (!Number.isFinite(dur) || dur < 1 || dur > 3600) {
      errors.push({ code: 'INVALID_DURATION', path: `${p}.durationSec`, message: '时长需在 1–3600 秒内' });
    }
    if (ep.errorCounts) {
      for (const k of ENUMS.blocker) {
        const val = Number(ep.errorCounts[k] ?? 0);
        if (!Number.isInteger(val) || val < 0) {
          errors.push({ code: 'INVALID_ERROR_COUNT', path: `${p}.errorCounts.${k}`, message: '卡点计数必须是非负整数' });
        }
      }
    }
    if (ep.review && ep.review.retellScore != null) {
      const rs = Number(ep.review.retellScore);
      if (!Number.isInteger(rs) || rs < 1 || rs > 5) {
        errors.push({ code: 'INVALID_RETELL_SCORE', path: `${p}.review.retellScore`, message: '复述评分需在 1–5 之间' });
      }
    }
    if (ep.dictationAccuracy != null) {
      const acc = Number(ep.dictationAccuracy);
      if (!Number.isFinite(acc) || acc < 0 || acc > 1) {
        errors.push({ code: 'INVALID_ACCURACY', path: `${p}.dictationAccuracy`, message: '听写正确率需在 0–1 之间' });
      }
    }
  });

  if (activeCount > 1) {
    errors.push({ code: 'MULTIPLE_ACTIVE_EPISODES', path: '$.english.episodes', message: '同一时刻最多允许 1 篇处于进行中（active）状态' });
  }

  // 校验 dailyCheckins
  const checkinDates = new Set();
  eng.dailyCheckins.forEach((ck, idx) => {
    const p = `$.english.dailyCheckins[${idx}]`;
    if (!ck || typeof ck !== 'object') {
      errors.push({ code: 'INVALID_CHECKIN', path: p, message: '打卡条目必须是对象' });
      return;
    }
    if (!parseYMD(ck.date)) {
      errors.push({ code: 'INVALID_DATE', path: `${p}.date`, message: `非法打卡日期：${ck.date}` });
    } else if (checkinDates.has(ck.date)) {
      errors.push({ code: 'DUPLICATE_CHECKIN_DATE', path: `${p}.date`, message: `打卡日期重复：${ck.date}` });
    } else {
      checkinDates.add(ck.date);
      if (today && parseYMD(today)) {
        const ahead = diffDays(today, ck.date);
        if (ahead != null && ahead > 1) {
          warnings.push({ code: 'FUTURE_CHECKIN_DATE', path: `${p}.date`, message: `打卡日期 ${ck.date} 晚于当前日期` });
        }
      }
    }
    if (ck.episodeId != null && ck.episodeId !== '' && !epIds.has(ck.episodeId)) {
      errors.push({ code: 'BROKEN_REF', path: `${p}.episodeId`, message: `打卡引用了不存在的篇目：${ck.episodeId}` });
    }
  });

  // 校验 weeklyReviews
  const reviewWeeks = new Set();
  eng.weeklyReviews.forEach((wr, idx) => {
    const p = `$.english.weeklyReviews[${idx}]`;
    if (!wr || typeof wr !== 'object') {
      errors.push({ code: 'INVALID_WEEKLY_REVIEW', path: p, message: '周复盘条目必须是对象' });
      return;
    }
    if (!Number.isInteger(wr.weekNo) || wr.weekNo < 1) {
      errors.push({ code: 'INVALID_WEEK_NO', path: `${p}.weekNo`, message: '周次必须是正整数' });
    } else if (reviewWeeks.has(wr.weekNo)) {
      errors.push({ code: 'DUPLICATE_WEEK_NO', path: `${p}.weekNo`, message: `周复盘周次重复：第 ${wr.weekNo} 周` });
    } else {
      reviewWeeks.add(wr.weekNo);
    }
    if (wr.episodeId != null && wr.episodeId !== '' && !epIds.has(wr.episodeId)) {
      errors.push({ code: 'BROKEN_REF', path: `${p}.episodeId`, message: `周复盘引用了不存在的篇目：${wr.episodeId}` });
    }
  });

  // 校验 reviewLogs
  const logIds = new Set();
  eng.reviewLogs.forEach((rl, idx) => {
    const p = `$.english.reviewLogs[${idx}]`;
    if (!rl || typeof rl !== 'object') {
      errors.push({ code: 'INVALID_REVIEW_LOG', path: p, message: '复习记录必须是对象' });
      return;
    }
    if (!rl.id || logIds.has(rl.id)) {
      errors.push({ code: 'DUPLICATE_LOG_ID', path: `${p}.id`, message: '复习记录 ID 缺失或重复' });
    } else {
      logIds.add(rl.id);
    }
    if (!parseYMD(rl.date)) {
      errors.push({ code: 'INVALID_DATE', path: `${p}.date`, message: `非法复习日期：${rl.date}` });
    }
    if (rl.episodeId && !epIds.has(rl.episodeId)) {
      errors.push({ code: 'BROKEN_REF', path: `${p}.episodeId`, message: `复习记录引用了不存在的篇目：${rl.episodeId}` });
    }
  });

  if (errors.length > 0) {
    return { ok: false, errors, warnings, stats: null, normalized: null };
  }

  const { state: normalized, migration } = migrateState(raw);
  const incomingCompleted = normalized.english.episodes.filter((e) => e.status === 'completed').length;
  const currentCompleted = currentState?.english?.episodes?.filter((e) => e.status === 'completed').length ?? 0;

  if (currentState && incomingCompleted < currentCompleted) {
    warnings.push({
      code: 'DATA_REDUCTION',
      path: '$.english.episodes',
      message: `导入后已完成篇数将从 ${currentCompleted} 篇减少为 ${incomingCompleted} 篇，请二次确认。`,
    });
  }

  return {
    ok: true,
    errors: [],
    warnings,
    needsReductionConfirm: currentState ? incomingCompleted < currentCompleted : false,
    stats: {
      episodes: normalized.english.episodes.length,
      completed: incomingCompleted,
      checkins: normalized.english.dailyCheckins.length,
      weeklyReviews: normalized.english.weeklyReviews.length,
      reviewLogs: normalized.english.reviewLogs.length,
      quarterLabel: normalized.skillSystem.quarterCycle.label,
    },
    normalized,
    migration,
  };
}
