/* tests/skills-rules.test.mjs
 * 运行：node --test tests/skills-rules.test.mjs
 * 覆盖：训练段/单集判定、升级降档、复习池排序、周期提醒、今日计划、备份校验与迁移（47 条断言组）。
 * 全部断言使用固定日期，不依赖系统时钟。
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  APP_ID,
  SCHEMA_VERSION,
  DEFAULT_ENGLISH_SETTINGS,
  createEpisode,
  createDefaultSegments,
  createInitialState,
} from '../docs/skills/skills-schema.js';

import {
  evaluateSegment,
  evaluateEpisode,
  computeProgressionAdvice,
  rankReviewPool,
  getCycleReminders,
  getTodayPlan,
  safeJsonParse,
  validateBackup,
  migrateState,
} from '../docs/skills/skills-rules.js';

const TODAY = '2026-11-02';

function makeEpisode({
  seq = 1,
  stage = 1,
  durationSec = 360,
  splitMode = 'full',
  effortLevel = 'normal',
  status = 'active',
  completedAt = null,
  review = null,
  errorCounts = null,
} = {}) {
  const ep = createEpisode({ seq, stage, durationSec, splitMode });
  ep.status = status;
  ep.completedAt = completedAt;
  ep.effortLevel = effortLevel;
  ep.criteria = {
    dictation: { done: true, hasTranscript: true, markedBlockers: true },
    verification: { done: true, blockerCategories: ['vocab'], noBlockersConfirmed: false },
    shadowing: { sawScriptFirst: true, offScriptInSync: true, note: '' },
    retelling: { done: true, durationSec: 60, note: '' },
  };
  if (splitMode === 'split') {
    ep.segments = createDefaultSegments(durationSec).map((s) => ({ ...s, done: true }));
  }
  if (review) ep.review = review;
  if (errorCounts) ep.errorCounts = errorCounts;
  return ep;
}

const completed = (seq, extra = {}) =>
  makeEpisode({ seq, status: 'completed', completedAt: '2026-11-01', ...extra });

/* ============================ 1. 训练段与单集判定 ============================ */

test('createDefaultSegments 把 6 分钟单集按半切分，并带未完成标记', () => {
  const segs = createDefaultSegments(360);
  assert.equal(segs.length, 2);
  assert.equal(segs[0].label, '0:00–3:00');
  assert.equal(segs[1].label, '3:00–6:00');
  assert.equal(segs[0].endSec, 180);
  assert.equal(segs[1].startSec, 180);
  assert.equal(segs[0].done, false);
  assert.equal(segs[1].retellDone, false);

  const short = createDefaultSegments(300);
  assert.equal(short[0].label, '0:00–2:30');
  assert.equal(short[1].label, '2:30–5:00');
});

test('createEpisode 默认阶段一拆段、阶段二整集，且时长被夹到 60–3600 秒', () => {
  const split = createEpisode({ seq: 7 });
  assert.equal(split.id, 'EP007');
  assert.equal(split.splitMode, 'split');
  assert.equal(split.segments.length, 2);

  const full = createEpisode({ seq: 2, stage: 2, durationSec: 9999, splitMode: 'full' });
  assert.equal(full.splitMode, 'full');
  assert.deepEqual(full.segments, []);
  assert.equal(full.durationSec, 3600);
  assert.equal(createEpisode({ seq: 3, durationSec: 10 }).durationSec, 60);
});

test('evaluateSegment：done 直接通过；否则四个小勾必须全为 true', () => {
  const four = { dictationDone: true, verifyDone: true, offScriptDone: true, retellDone: true };
  assert.equal(evaluateSegment({ done: true }), true);
  assert.equal(evaluateSegment(four), true);
  assert.equal(evaluateSegment({ ...four, retellDone: false }), false);
  assert.equal(evaluateSegment(null), false);
});

test('evaluateEpisode：整集 4 条全过 → passed / canMarkComplete，窗口 [60,120]', () => {
  const res = evaluateEpisode(makeEpisode({ durationSec: 360 }));
  assert.equal(res.ok, true);
  assert.equal(res.passed, true);
  assert.equal(res.canMarkComplete, true);
  assert.deepEqual(res.codes, []);
  assert.deepEqual(res.retellWindowSec, [60, 120]);
  assert.equal(res.isSplit, false);
});

test('evaluateEpisode：split 模式必须两段都完成，否则 SEGMENTS_INCOMPLETE（拆段不各算 1 篇）', () => {
  const ep = createEpisode({ seq: 1, stage: 1 });
  const res = evaluateEpisode(ep);
  assert.equal(res.passed, false);
  assert.equal(res.isSplit, true);
  assert.deepEqual(res.segmentProgress, { done: 0, total: 2 });
  assert.ok(res.codes.includes('SEGMENTS_INCOMPLETE'));

  const doneBoth = makeEpisode({ splitMode: 'split' });
  assert.equal(evaluateEpisode(doneBoth).passed, true);
  assert.deepEqual(evaluateEpisode(doneBoth).segmentProgress, { done: 2, total: 2 });
});

test('evaluateEpisode：复述窗口按时长分档，≤240 秒为 [30,60]', () => {
  const ep = makeEpisode({ durationSec: 240 });
  ep.criteria.retelling.durationSec = 30;
  const res = evaluateEpisode(ep);
  assert.deepEqual(res.retellWindowSec, [30, 60]);
  assert.equal(res.passed, true);

  const ep241 = makeEpisode({ durationSec: 241 });
  assert.deepEqual(evaluateEpisode(ep241).retellWindowSec, [60, 120]);
});

test('evaluateEpisode：复述 59 / 121 秒分别命中过短与过长', () => {
  const short = makeEpisode();
  short.criteria.retelling.durationSec = 59;
  const r1 = evaluateEpisode(short);
  assert.equal(r1.passed, false);
  assert.ok(r1.codes.includes('RETELL_TOO_SHORT'));
  assert.equal(r1.canMarkComplete, false);

  const long = makeEpisode();
  long.criteria.retelling.durationSec = 121;
  const r2 = evaluateEpisode(long);
  assert.ok(r2.codes.includes('RETELL_TOO_LONG'));
  assert.match(r2.suggestedAction, /60–120/);
});

test('evaluateEpisode：正确率 <0.5 触发 lowAccuracyHint，0.5 不触发', () => {
  const low = makeEpisode();
  low.dictationAccuracy = 0.4;
  assert.equal(evaluateEpisode(low).lowAccuracyHint, true);

  const edge = makeEpisode();
  edge.dictationAccuracy = 0.5;
  assert.equal(evaluateEpisode(edge).lowAccuracyHint, false);
});

test('evaluateEpisode：已完成篇目幂等，非法入参不抛异常', () => {
  const done = evaluateEpisode(completed(1));
  assert.equal(done.passed, true);
  assert.equal(done.alreadyCompleted, true);
  assert.equal(done.canMarkComplete, false);

  const bad = evaluateEpisode(null);
  assert.equal(bad.ok, false);
  assert.equal(bad.passed, false);
  assert.ok(bad.codes.includes('INVALID_EPISODE'));
});

test('evaluateEpisode：零卡点需显式确认，非法归类值不计入', () => {
  const noBlocker = makeEpisode();
  noBlocker.criteria.verification = { done: true, blockerCategories: [], noBlockersConfirmed: true };
  assert.equal(evaluateEpisode(noBlocker).checks.verification, true);

  const illegal = makeEpisode();
  illegal.criteria.verification = { done: true, blockerCategories: ['grammar'], noBlockersConfirmed: false };
  const res = evaluateEpisode(illegal);
  assert.equal(res.checks.verification, false);
  assert.ok(res.codes.includes('VERIFICATION_NO_CATEGORY'));
});

/* ============================ 2. 升级 / 降档判定 ============================ */

test('3 篇连续达标且不吃力 → upgrade 到阶段二', () => {
  const settings = { ...DEFAULT_ENGLISH_SETTINGS, stage: 1 };
  const advice = computeProgressionAdvice([completed(1), completed(2), completed(3)], [], settings);
  assert.equal(advice.decision, 'upgrade');
  assert.equal(advice.toStage, 2);
  assert.equal(advice.remainingForUpgrade, 0);
  assert.equal(advice.counters.passStreak, 3);
  assert.ok(advice.signals.some((s) => s.code === 'UPGRADE_TO_STAGE2'));
});

test('只有 2 篇达标 → hold，还需 1 篇', () => {
  const advice = computeProgressionAdvice([completed(1), completed(2)], [], { ...DEFAULT_ENGLISH_SETTINGS, stage: 1 });
  assert.equal(advice.decision, 'hold');
  assert.equal(advice.remainingForUpgrade, 1);
  assert.equal(advice.counters.passStreak, 2);
});

test('最后一篇标记 hard 会打断 passStreak', () => {
  const advice = computeProgressionAdvice(
    [completed(1), completed(2), completed(3, { effortLevel: 'hard' })],
    [],
    { ...DEFAULT_ENGLISH_SETTINGS, stage: 1 },
  );
  assert.equal(advice.decision, 'hold');
  assert.equal(advice.counters.passStreak, 0);
  assert.equal(advice.remainingForUpgrade, 3);
});

test('连续 2 篇脱稿失败 → downgrade，阶段一提示拆段、阶段二提示回退', () => {
  const failShadow = (seq) => {
    const ep = completed(seq);
    ep.criteria.shadowing.offScriptInSync = false;
    return ep;
  };
  const s1 = computeProgressionAdvice([failShadow(1), failShadow(2)], [], { ...DEFAULT_ENGLISH_SETTINGS, stage: 1 });
  assert.equal(s1.decision, 'downgrade');
  assert.equal(s1.toStage, 1);
  assert.ok(s1.signals.some((s) => s.code === 'DOWNGRADE_SPLIT_SEGMENT'));

  const s2 = computeProgressionAdvice([failShadow(1), failShadow(2)], [], { ...DEFAULT_ENGLISH_SETTINGS, stage: 2 });
  assert.equal(s2.decision, 'downgrade');
  assert.equal(s2.toStage, 1);
  assert.ok(s2.signals.some((s) => s.code === 'DOWNGRADE_TO_STAGE1'));
});

test('连续 2 周未闭环 → blocksUpgrade，即使 3 篇达标也不升级', () => {
  const reviews = [
    { weekNo: 1, meetsCompletion: false },
    { weekNo: 2, meetsCompletion: false },
  ];
  const advice = computeProgressionAdvice(
    [completed(1), completed(2), completed(3)],
    reviews,
    { ...DEFAULT_ENGLISH_SETTINGS, stage: 1 },
  );
  assert.equal(advice.blocksUpgrade, true);
  assert.equal(advice.decision, 'hold');
  assert.equal(advice.counters.noCloseWeeks, 2);
  assert.ok(advice.signals.some((s) => s.code === 'NO_CLOSE_2_WEEKS'));
});

test('阶段二连续 5 篇 easy → 解锁可选挑战但仍是 hold', () => {
  const eps = [1, 2, 3, 4, 5].map((seq) => completed(seq, { stage: 2, effortLevel: 'easy' }));
  const advice = computeProgressionAdvice(eps, [], { ...DEFAULT_ENGLISH_SETTINGS, stage: 2 });
  assert.equal(advice.challengeUnlocked, true);
  assert.equal(advice.decision, 'hold');
  assert.equal(advice.toStage, 2);
  assert.equal(advice.counters.easyStreak, 5);
  assert.ok(advice.signals.some((s) => s.code === 'CHALLENGE_UNLOCKED'));
});

test('当前篇正确率 <50% 产出 LOW_ACCURACY_SHORTEN 信号；同时满足升级时 summary 优先展示主决策', () => {
  const active = makeEpisode({ seq: 4 });
  active.dictationAccuracy = 0.4;
  const adviceOnlyLow = computeProgressionAdvice([active], [], { ...DEFAULT_ENGLISH_SETTINGS, stage: 1 });
  assert.ok(adviceOnlyLow.signals.some((s) => s.code === 'LOW_ACCURACY_SHORTEN'));
  assert.equal(adviceOnlyLow.decision, 'hold');

  const adviceBoth = computeProgressionAdvice(
    [completed(1), completed(2), completed(3), active],
    [],
    { ...DEFAULT_ENGLISH_SETTINGS, stage: 1 },
  );
  assert.equal(adviceBoth.decision, 'upgrade');
  assert.match(adviceBoth.summary, /升级/);
});

test('非法阶段配置返回 ok:false / INVALID_STAGE', () => {
  const advice = computeProgressionAdvice([completed(1)], [], { ...DEFAULT_ENGLISH_SETTINGS, stage: 3 });
  assert.equal(advice.ok, false);
  assert.equal(advice.error, 'INVALID_STAGE');
  assert.equal(advice.decision, 'hold');
});

/* ============================ 3. 复习池排序 ============================ */

test('复习池：未复习（tier 3）压过卡点多的已复习篇（tier 1）', () => {
  const heavy = completed(1, {
    review: { lastReviewedAt: '2026-11-20', reviewCount: 2, retellScore: 5 },
    errorCounts: { vocab: 30, liaison: 0, structure: 0, attention: 0 },
  });
  const never = completed(2, { review: { lastReviewedAt: null, reviewCount: 0, retellScore: null } });
  const ranked = rankReviewPool([heavy, never], '2026-12-01');
  assert.equal(ranked[0].episodeId, 'EP002');
  assert.equal(ranked[0].tier, 3);
  assert.equal(ranked[0].reason, 'never_reviewed');
  assert.ok(ranked[0].score > ranked[1].score);
});

test('复习池：同 tier 时卡点多的优先', () => {
  const few = completed(1, {
    review: { lastReviewedAt: '2026-11-30', reviewCount: 1, retellScore: 3 },
    errorCounts: { vocab: 1, liaison: 0, structure: 0, attention: 0 },
  });
  const many = completed(2, {
    review: { lastReviewedAt: '2026-11-30', reviewCount: 1, retellScore: 3 },
    errorCounts: { vocab: 5, liaison: 2, structure: 2, attention: 0 },
  });
  const ranked = rankReviewPool([few, many], '2026-12-01');
  assert.equal(ranked[0].episodeId, 'EP002');
  assert.equal(ranked[0].blockers, 9);
  assert.equal(ranked[0].reason, 'many_blockers');
});

test('复习池：同 tier 同卡点，时间久的优先', () => {
  const recent = completed(1, { review: { lastReviewedAt: '2026-11-28', reviewCount: 1, retellScore: 5 } });
  const old = completed(2, { review: { lastReviewedAt: '2026-11-11', reviewCount: 1, retellScore: 5 } });
  const ranked = rankReviewPool([recent, old], '2026-12-01');
  assert.equal(ranked[0].episodeId, 'EP002');
  assert.equal(ranked[0].daysSince, 20);
  assert.equal(ranked[0].reason, 'stale');
});

test('复习池：today 早于完成日时 daysSince 夹到 0，不出现负分', () => {
  const ep = completed(1, { completedAt: '2026-11-01', review: { lastReviewedAt: null, reviewCount: 0, retellScore: null } });
  const [row] = rankReviewPool([ep], '2026-10-01');
  assert.equal(row.daysSince, 0);
  assert.equal(row.score, 3 * 1000000);
});

test('复习池：只收 completed；同分按 seq 升序，不修改入参', () => {
  const active = makeEpisode({ seq: 9 });
  const a = completed(2);
  const b = completed(1);
  const eps = [active, a, b];
  const snapshot = structuredClone(eps);
  const ranked = rankReviewPool(eps, '2026-12-01');
  assert.equal(ranked.length, 2);
  assert.deepEqual(ranked.map((r) => r.episodeId), ['EP001', 'EP002']);
  assert.deepEqual(eps, snapshot);
});

/* ============================ 4. 周期提醒 ============================ */

test('周序号：周期首日 2026-10-28 落在第 1 周周三，锚点周一 10-26', () => {
  const info = getCycleReminders([], DEFAULT_ENGLISH_SETTINGS, '2026-10-28');
  assert.equal(info.ok, true);
  assert.equal(info.week1Monday, '2026-10-26');
  assert.equal(info.weekNo, 1);
  assert.equal(info.dayOfWeek, 3);
  assert.equal(info.completedCount, 0);
  assert.deepEqual(
    { due: info.every4.due, batchEnd: info.every4.batchEnd, next: info.every4.nextDueAtCount },
    { due: false, batchEnd: 0, next: 4 },
  );
});

test('每 4 篇滚动复习：满 4 未复习则 due，全部复习后顺延到第 8 篇', () => {
  const four = [1, 2, 3, 4].map((seq) => completed(seq));
  const due = getCycleReminders(four, DEFAULT_ENGLISH_SETTINGS, '2026-12-01');
  assert.equal(due.every4.due, true);
  assert.equal(due.every4.batchEnd, 4);
  assert.equal(due.every4.remaining, 4);
  assert.equal(due.every4.nextDueAtCount, 8);
  assert.deepEqual(due.every4.batchEpisodeIds, ['EP001', 'EP002', 'EP003', 'EP004']);
  assert.ok(due.reminders.some((r) => r.code === 'REVIEW_4_DUE'));

  const reviewed = four.map((ep) => {
    ep.review = { lastReviewedAt: '2026-12-01', reviewCount: 1, retellScore: 3 };
    return ep;
  });
  const done = getCycleReminders(reviewed, DEFAULT_ENGLISH_SETTINGS, '2026-12-01');
  assert.equal(done.every4.due, false);
  assert.equal(done.every4.remaining, 0);
  assert.equal(done.every4.nextDueAtCount, 8);
});

test('每 4 篇批次里只差 1 篇未复习 → remaining 为 1', () => {
  const four = [1, 2, 3, 4].map((seq) => completed(seq));
  four.slice(0, 3).forEach((ep) => {
    ep.review = { lastReviewedAt: '2026-11-30', reviewCount: 1, retellScore: 3 };
  });
  const info = getCycleReminders(four, DEFAULT_ENGLISH_SETTINGS, '2026-12-01');
  assert.equal(info.every4.due, true);
  assert.equal(info.every4.remaining, 1);
});

test('第 12 周为缓冲复习周，第 13 周恢复', () => {
  const w12 = getCycleReminders([], DEFAULT_ENGLISH_SETTINGS, '2027-01-11');
  assert.equal(w12.weekNo, 12);
  assert.equal(w12.bufferWeek.isBufferWeek, true);
  assert.equal(w12.bufferWeek.nextBufferWeekNo, 12);
  assert.ok(w12.reminders.some((r) => r.code === 'BUFFER_WEEK'));

  const w13 = getCycleReminders([], DEFAULT_ENGLISH_SETTINGS, '2027-01-18');
  assert.equal(w13.weekNo, 13);
  assert.equal(w13.bufferWeek.isBufferWeek, false);
  assert.equal(w13.bufferWeek.nextBufferWeekNo, 24);
});

test('周期未开始 → notStarted 且 weekNo 0', () => {
  const info = getCycleReminders([], DEFAULT_ENGLISH_SETTINGS, '2026-10-20');
  assert.equal(info.notStarted, true);
  assert.equal(info.weekNo, 0);
  assert.ok(info.reminders.some((r) => r.code === 'CYCLE_NOT_STARTED'));
});

test('里程碑按篇数点亮：12 篇时 M12 命中、M30 仍差 18 篇', () => {
  const eps = Array.from({ length: 12 }, (_, i) => completed(i + 1));
  const info = getCycleReminders(eps, DEFAULT_ENGLISH_SETTINGS, '2026-12-01');
  const m12 = info.milestones.find((m) => m.target === 12);
  const m30 = info.milestones.find((m) => m.target === 30);
  assert.equal(info.completedCount, 12);
  assert.equal(m12.reached, true);
  assert.equal(m12.remaining, 0);
  assert.equal(m30.reached, false);
  assert.equal(m30.remaining, 18);
});

test('非法日历日期（2026-02-30）→ INVALID_DATE，不抛异常', () => {
  const info = getCycleReminders([], DEFAULT_ENGLISH_SETTINGS, '2026-02-30');
  assert.equal(info.ok, false);
  assert.equal(info.error, 'INVALID_DATE');
});

/* ============================ 5. 今日计划 ============================ */

test('周一标准模式：30 分钟，三件套 盲听/听写/卡点', () => {
  const plan = getTodayPlan({
    dayOfWeek: 1,
    activeEpisode: makeEpisode({ seq: 1 }),
    recentCheckins: [],
    requestedMode: 'normal',
    today: TODAY,
  });
  assert.equal(plan.ok, true);
  assert.equal(plan.mode, 'normal');
  assert.equal(plan.countsAsFull, true);
  assert.equal(plan.totalMinutes, 30);
  assert.deepEqual(plan.tasks.map((t) => t.id), ['blind_listen', 'dictation', 'blocker_note']);
  assert.equal(plan.tasks.reduce((s, t) => s + t.minutes, 0), 30);
});

test('周六 normal 自动升级为 90 分钟综合块（30 验收 + 60 可选加练）', () => {
  const plan = getTodayPlan({
    dayOfWeek: 6,
    activeEpisode: makeEpisode({ seq: 1 }),
    recentCheckins: [],
    requestedMode: 'normal',
    today: '2026-11-07',
  });
  assert.equal(plan.mode, 'saturday_combo');
  assert.equal(plan.totalMinutes, 90);
  assert.equal(plan.countsAsFull, true);
  assert.equal(plan.tasks.reduce((s, t) => s + t.minutes, 0), 90);
  assert.ok(plan.tasks.some((t) => t.optional === true));
});

test('10 分钟轻练与 15 分钟快速复习都不计完整训练、且不新开听写', () => {
  const light = getTodayPlan({
    dayOfWeek: 1,
    activeEpisode: makeEpisode({ seq: 1 }),
    recentCheckins: [],
    requestedMode: 'light',
    today: TODAY,
  });
  assert.equal(light.mode, 'light');
  assert.equal(light.countsAsFull, false);
  assert.equal(light.totalMinutes, 10);
  assert.ok(light.warnings.includes('LIGHT_MODE_NO_NEW_DICTATION'));
  assert.ok(!light.tasks.some((t) => t.id === 'dictation'));

  const quick = getTodayPlan({
    dayOfWeek: 1,
    activeEpisode: makeEpisode({ seq: 1 }),
    recentCheckins: [],
    requestedMode: 'quick_review',
    today: TODAY,
  });
  assert.equal(quick.mode, 'quick_review');
  assert.equal(quick.countsAsFull, false);
  assert.equal(quick.totalMinutes, 15);
  assert.ok(quick.warnings.includes('QUICK_REVIEW_MODE'));
});

test('连续 3 天未打卡自动切 recovery 并给 INTERRUPTION_3D 提示', () => {
  const plan = getTodayPlan({
    dayOfWeek: 3,
    activeEpisode: makeEpisode({ seq: 1 }),
    recentCheckins: [{ date: '2026-11-24', actualMinutes: 30 }],
    requestedMode: 'normal',
    today: '2026-11-27',
  });
  assert.equal(plan.mode, 'recovery');
  assert.equal(plan.recovery.daysSinceStudy, 3);
  assert.ok(plan.warnings.includes('INTERRUPTION_3D'));
  assert.deepEqual(plan.tasks.map((t) => t.id), ['blind_listen', 'shadow_script', 'retell']);
  assert.equal(plan.totalMinutes, 30);
});

test('中断 2 天不触发 recovery，仍走周三标准节奏', () => {
  const plan = getTodayPlan({
    dayOfWeek: 3,
    activeEpisode: makeEpisode({ seq: 1 }),
    recentCheckins: [{ date: '2026-11-25', actualMinutes: 30 }],
    requestedMode: 'normal',
    today: '2026-11-27',
  });
  assert.equal(plan.mode, 'normal');
  assert.equal(plan.recovery.triggered, false);
  assert.deepEqual(plan.tasks.map((t) => t.id), ['verify', 'classify']);
});

test('周日未闭环 → 补齐项全部标记 makeup，绝不出现听写', () => {
  const failing = createEpisode({ seq: 1, stage: 1 });
  const plan = getTodayPlan({
    dayOfWeek: 7,
    activeEpisode: failing,
    recentCheckins: [],
    requestedMode: 'normal',
    today: '2026-11-08',
  });
  assert.equal(plan.mode, 'normal');
  assert.equal(plan.totalMinutes, 30);
  assert.deepEqual(plan.tasks.map((t) => t.id), ['shadow_offscript', 'retell', 'weekly_review']);
  assert.equal(plan.tasks[0].makeup, true);
  assert.equal(plan.tasks[1].makeup, true);
  assert.ok(!plan.tasks.some((t) => t.id === 'dictation'));
});

test('周日已闭环 → 滚动复习 + 周复盘，同样不新开听写', () => {
  const plan = getTodayPlan({
    dayOfWeek: 7,
    activeEpisode: makeEpisode({ seq: 1 }),
    recentCheckins: [],
    requestedMode: 'normal',
    rankedPool: [{ episodeId: 'EP000', title: '旧篇' }],
    today: '2026-11-08',
  });
  assert.deepEqual(plan.tasks.map((t) => t.id), ['review', 'weekly_review']);
  assert.ok(!plan.tasks.some((t) => t.id === 'dictation'));
});

test('承接昨日：carriedOver 取最近一条 nextStart；无当前篇给 NO_ACTIVE_EPISODE', () => {
  const plan = getTodayPlan({
    dayOfWeek: 4,
    activeEpisode: null,
    recentCheckins: [{ date: '2026-11-01', actualMinutes: 30, nextStart: '明天从 0:40 继续听写' }],
    requestedMode: 'normal',
    today: TODAY,
  });
  assert.equal(plan.carriedOver, '明天从 0:40 继续听写');
  assert.ok(plan.warnings.includes('NO_ACTIVE_EPISODE'));
  assert.equal(plan.episode, null);
});

test('缓冲周优先清复习池；非法星期返回 INVALID_DAY_OF_WEEK', () => {
  const plan = getTodayPlan({
    dayOfWeek: 3,
    activeEpisode: makeEpisode({ seq: 1 }),
    recentCheckins: [],
    requestedMode: 'normal',
    rankedPool: [{ episodeId: 'EP002', title: '旧篇' }],
    today: TODAY,
    isBufferWeek: true,
  });
  assert.ok(plan.warnings.includes('BUFFER_WEEK_ACTIVE'));
  assert.equal(plan.totalMinutes, 30);
  assert.ok(plan.tasks.some((t) => t.id === 'review'));

  assert.equal(getTodayPlan({ dayOfWeek: 8 }).error, 'INVALID_DAY_OF_WEEK');
  assert.equal(getTodayPlan({ dayOfWeek: 0 }).error, 'INVALID_DAY_OF_WEEK');
});

/* ============================ 6. 备份校验与迁移 ============================ */

test('safeJsonParse：正常解析 / 语法错误 / 原型污染三类输入', () => {
  const ok = safeJsonParse('{"a":1}');
  assert.equal(ok.ok, true);
  assert.equal(ok.data.a, 1);

  const broken = safeJsonParse('{bad json');
  assert.equal(broken.ok, false);
  assert.equal(broken.code, 'INVALID_JSON');

  const polluted = safeJsonParse('{"__proto__":{"polluted":true}}');
  assert.equal(polluted.ok, false);
  assert.equal(polluted.code, 'PROTOTYPE_POLLUTION');

  assert.equal(safeJsonParse(123).ok, false);
});

test('validateBackup：初始状态可通过，且统计篇数为 1', () => {
  const res = validateBackup(createInitialState('2026-10-28'), null, '2026-11-28');
  assert.equal(res.ok, true);
  assert.equal(res.errors.length, 0);
  assert.equal(res.stats.episodes, 1);
  assert.equal(res.stats.completed, 0);
  assert.equal(res.needsReductionConfirm, false);
  assert.equal(res.normalized.schemaVersion, SCHEMA_VERSION);

  const badRoot = validateBackup(null, null, '2026-11-28');
  assert.equal(badRoot.ok, false);
  assert.equal(badRoot.errors[0].code, 'INVALID_ROOT');
});

test('validateBackup：schemaVersion 高于当前版本直接拒绝', () => {
  const state = createInitialState('2026-10-28');
  state.schemaVersion = SCHEMA_VERSION + 1;
  const res = validateBackup(state, null, '2026-11-28');
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'BACKUP_TOO_NEW'));
});

test('validateBackup：重复 EP id 与非法日历日期都进 errors', () => {
  const dup = createInitialState('2026-10-28');
  dup.english.episodes.push(structuredClone(dup.english.episodes[0]));
  const r1 = validateBackup(dup, null, '2026-11-28');
  assert.equal(r1.ok, false);
  assert.ok(r1.errors.some((e) => e.code === 'DUPLICATE_EP_ID'));

  const badDate = createInitialState('2026-10-28');
  badDate.english.episodes[0].startedAt = '2026-02-30';
  const r2 = validateBackup(badDate, null, '2026-11-28');
  assert.equal(r2.ok, false);
  assert.ok(r2.errors.some((e) => e.code === 'INVALID_DATE'));
});

test('validateBackup：复述评分越界 / 断链引用 / 多篇 active 均被拦截', () => {
  const badScore = createInitialState('2026-10-28');
  badScore.english.episodes[0].review.retellScore = 9;
  assert.ok(validateBackup(badScore, null, '2026-11-28').errors.some((e) => e.code === 'INVALID_RETELL_SCORE'));

  const brokenRef = createInitialState('2026-10-28');
  brokenRef.english.dailyCheckins = [{ date: '2026-10-29', episodeId: 'EP999', actualMinutes: 30 }];
  assert.ok(validateBackup(brokenRef, null, '2026-11-28').errors.some((e) => e.code === 'BROKEN_REF'));

  const twoActive = createInitialState('2026-10-28');
  twoActive.english.episodes.push(createEpisode({ seq: 2, stage: 1 }));
  assert.ok(
    validateBackup(twoActive, null, '2026-11-28').errors.some((e) => e.code === 'MULTIPLE_ACTIVE_EPISODES'),
  );
});

test('validateBackup：完成篇数减少 → needsReductionConfirm 与 DATA_REDUCTION 警告', () => {
  const incoming = createInitialState('2026-10-28');
  incoming.english.episodes[0].status = 'completed';
  incoming.english.episodes[0].completedAt = '2026-11-01';

  const currentState = {
    english: {
      episodes: [
        { id: 'EP001', status: 'completed' },
        { id: 'EP002', status: 'completed' },
      ],
    },
  };
  const res = validateBackup(incoming, currentState, '2026-11-28');
  assert.equal(res.ok, true);
  assert.equal(res.needsReductionConfirm, true);
  assert.ok(res.warnings.some((w) => w.code === 'DATA_REDUCTION'));
  assert.equal(res.stats.completed, 1);
});

test('migrateState：v0 旧档补齐 schemaVersion、总系统与默认设置', () => {
  const { state, migration } = migrateState({ schemaVersion: 0, english: {} });
  assert.equal(state.schemaVersion, SCHEMA_VERSION);
  assert.equal(migration.from, 0);
  assert.equal(migration.steps.length, 1);
  assert.equal(state.skillSystem.skills.length, 3);
  assert.equal(state.english.settings.annualTargetMin, 30);
  assert.deepEqual(state.english.episodes, []);
  assert.equal(APP_ID, 'raymond-skill-system');
});
