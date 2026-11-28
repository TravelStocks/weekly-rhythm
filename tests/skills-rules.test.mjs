import test from 'node:test';
import assert from 'node:assert/strict';

import {
  APP_ID,
  SCHEMA_VERSION,
  DEFAULT_ENGLISH_SETTINGS,
  createInitialState,
  createEpisode,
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

function makePassingEpisode(overrides = {}) {
  const base = createEpisode({
    seq: overrides.seq ?? 1,
    title: overrides.title ?? '6 Minute English Test',
    durationSec: overrides.durationSec ?? 360,
    stage: overrides.stage ?? 1,
    splitMode: overrides.splitMode ?? 'full',
    weekNo: overrides.weekNo ?? 1,
    startedAt: overrides.startedAt ?? '2026-10-28',
    status: overrides.status ?? 'active',
  });
  base.criteria = {
    dictation: { done: true, hasTranscript: true, markedBlockers: true },
    verification: { done: true, blockerCategories: ['vocab'], noBlockersConfirmed: false },
    shadowing: { sawScriptFirst: true, offScriptInSync: true, note: '' },
    retelling: { done: true, durationSec: 90, note: '' },
  };
  if (base.splitMode === 'split') {
    base.segments.forEach((seg) => {
      seg.dictationDone = true;
      seg.verifyDone = true;
      seg.offScriptDone = true;
      seg.retellDone = true;
      seg.done = true;
    });
  }
  return Object.assign(base, overrides);
}

function makeCompleted(seq, overrides = {}) {
  return makePassingEpisode({
    seq,
    weekNo: seq,
    status: 'completed',
    completedAt: '2026-11-15',
    weekClosedAt: '2026-11-15',
    ...overrides,
  });
}

/* ---------- 1. 单集与训练段父子判定（evaluateSegment / evaluateEpisode） ---------- */

test('evaluateSegment requires all four mini-checks or explicit done flag', () => {
  assert.equal(evaluateSegment({ dictationDone: true, verifyDone: true, offScriptDone: true, retellDone: true }), true);
  assert.equal(evaluateSegment({ dictationDone: true, verifyDone: true, offScriptDone: false, retellDone: true }), false);
  assert.equal(evaluateSegment({ done: true }), true);
});

test('evaluateEpisode blocks split-mode episode until ALL child segments complete (拆段不各算 1 篇)', () => {
  const ep = makePassingEpisode({ splitMode: 'split', stage: 1 });
  ep.segments[1].retellDone = false;
  ep.segments[1].done = false;
  const ev = evaluateEpisode(ep);
  assert.equal(ev.ok, true);
  assert.equal(ev.passed, false);
  assert.equal(ev.canMarkComplete, false);
  assert.equal(ev.checks.segments, false);
  assert.deepEqual(ev.segmentProgress, { done: 1, total: 2 });
  assert.ok(ev.codes.includes('SEGMENTS_INCOMPLETE'));

  // 两段都完成后才通过
  ep.segments[1].retellDone = true;
  ep.segments[1].done = true;
  const ev2 = evaluateEpisode(ep);
  assert.equal(ev2.passed, true);
  assert.equal(ev2.canMarkComplete, true);
  assert.deepEqual(ev2.segmentProgress, { done: 2, total: 2 });
});

test('evaluateEpisode enforces retell duration window boundaries for short (<=240s) and full (>240s) episodes', () => {
  const fullMin = makePassingEpisode({ durationSec: 360 });
  fullMin.criteria.retelling.durationSec = 60;
  assert.equal(evaluateEpisode(fullMin).passed, true);

  fullMin.criteria.retelling.durationSec = 59;
  assert.equal(evaluateEpisode(fullMin).passed, false);
  assert.ok(evaluateEpisode(fullMin).codes.includes('RETELL_TOO_SHORT'));

  fullMin.criteria.retelling.durationSec = 120;
  assert.equal(evaluateEpisode(fullMin).passed, true);

  fullMin.criteria.retelling.durationSec = 121;
  assert.equal(evaluateEpisode(fullMin).passed, false);
  assert.ok(evaluateEpisode(fullMin).codes.includes('RETELL_TOO_LONG'));

  const shortEp = makePassingEpisode({ durationSec: 180 });
  shortEp.criteria.retelling.durationSec = 30;
  const shortEv = evaluateEpisode(shortEp);
  assert.deepEqual(shortEv.retellWindowSec, [30, 60]);
  assert.equal(shortEv.passed, true);
});

test('evaluateEpisode enforces all 4 hard criteria, low-accuracy hint, idempotency, and null safety', () => {
  const noCat = makePassingEpisode();
  noCat.criteria.verification = { done: true, blockerCategories: ['无效类'], noBlockersConfirmed: false };
  assert.equal(evaluateEpisode(noCat).passed, false);
  assert.ok(evaluateEpisode(noCat).codes.includes('VERIFICATION_NO_CATEGORY'));

  noCat.criteria.verification.noBlockersConfirmed = true;
  assert.equal(evaluateEpisode(noCat).passed, true);

  const lowAcc = makePassingEpisode({ dictationAccuracy: 0.42 });
  assert.equal(evaluateEpisode(lowAcc).lowAccuracyHint, true);

  const doneEp = makeCompleted(1);
  const doneEv = evaluateEpisode(doneEp);
  assert.equal(doneEv.passed, true);
  assert.equal(doneEv.alreadyCompleted, true);
  assert.equal(doneEv.canMarkComplete, false);

  const invalid = evaluateEpisode(null);
  assert.equal(invalid.ok, false);
  assert.equal(invalid.error, 'INVALID_EPISODE');
});

/* ---------- 2. 升降档信号引擎（computeProgressionAdvice） ---------- */

test('computeProgressionAdvice triggers Stage 1 -> Stage 2 signal after 3 consecutive non-hard completed episodes', () => {
  const eps = [makeCompleted(1), makeCompleted(2), makeCompleted(3)];
  const advice = computeProgressionAdvice(eps, [], { ...DEFAULT_ENGLISH_SETTINGS, stage: 1 });
  assert.equal(advice.ok, true);
  assert.equal(advice.decision, 'upgrade');
  assert.equal(advice.toStage, 2);
  assert.equal(advice.counters.passStreak, 3);

  // 第 3 篇标记“吃力完成”会打断升级连胜
  eps[2].effortLevel = 'hard';
  const hardAdvice = computeProgressionAdvice(eps, [], { ...DEFAULT_ENGLISH_SETTINGS, stage: 1 });
  assert.equal(hardAdvice.decision, 'hold');
  assert.equal(hardAdvice.counters.passStreak, 0);
});

test('computeProgressionAdvice blocks upgrade on 2 consecutive unclosed weeks without mutating stage', () => {
  const eps = [makeCompleted(1), makeCompleted(2), makeCompleted(3)];
  const wr = [
    { weekNo: 1, meetsCompletion: false, decision: 'keep' },
    { weekNo: 2, meetsCompletion: false, decision: 'keep' },
  ];
  const advice = computeProgressionAdvice(eps, wr, { ...DEFAULT_ENGLISH_SETTINGS, stage: 1 });
  assert.equal(advice.decision, 'hold');
  assert.equal(advice.blocksUpgrade, true);
  assert.equal(advice.toStage, 1);
  assert.ok(advice.signals.some((s) => s.code === 'NO_CLOSE_2_WEEKS'));
});

test('computeProgressionAdvice signals downgrade/split after 2 consecutive shadowing failures and low accuracy advisory', () => {
  const fail1 = makePassingEpisode({ seq: 1, status: 'archived', weekClosedAt: '2026-11-08', progressionTag: 'downgrade' });
  fail1.criteria.shadowing.offScriptInSync = false;
  const fail2 = makePassingEpisode({ seq: 2, status: 'active', weekClosedAt: '2026-11-15', progressionTag: 'downgrade', dictationAccuracy: 0.4 });
  fail2.criteria.shadowing.offScriptInSync = false;

  const s1 = computeProgressionAdvice([fail1, fail2], [], { ...DEFAULT_ENGLISH_SETTINGS, stage: 1 });
  assert.equal(s1.decision, 'downgrade');
  assert.ok(s1.signals.some((s) => s.code === 'DOWNGRADE_SPLIT_SEGMENT'));
  assert.ok(s1.signals.some((s) => s.code === 'LOW_ACCURACY_SHORTEN'));

  const s2 = computeProgressionAdvice([fail1, fail2], [], { ...DEFAULT_ENGLISH_SETTINGS, stage: 2 });
  assert.equal(s2.decision, 'downgrade');
  assert.equal(s2.toStage, 1);
  assert.ok(s2.signals.some((s) => s.code === 'DOWNGRADE_TO_STAGE1'));
});

test('computeProgressionAdvice unlocks 8-10m optional challenge only after 5 explicitly recorded easy Stage 2 episodes', () => {
  const epsNormal = [1, 2, 3, 4, 5].map((n) => makeCompleted(n, { stage: 2, effortLevel: 'normal' }));
  const normalAdv = computeProgressionAdvice(epsNormal, [], { ...DEFAULT_ENGLISH_SETTINGS, stage: 2 });
  assert.equal(normalAdv.challengeUnlocked, false);

  const epsEasy = [1, 2, 3, 4, 5].map((n) => makeCompleted(n, { stage: 2, effortLevel: 'easy' }));
  const easyAdv = computeProgressionAdvice(epsEasy, [], { ...DEFAULT_ENGLISH_SETTINGS, stage: 2 });
  assert.equal(easyAdv.challengeUnlocked, true);
  assert.ok(easyAdv.signals.some((s) => s.code === 'CHALLENGE_UNLOCKED'));
});

/* ---------- 3. 滚动复习池确定性排序（rankReviewPool） ---------- */

test('rankReviewPool strictly orders completed episodes by weak/unreviewed > blockers > staleness > seq', () => {
  const activeOnly = makePassingEpisode({ seq: 9, status: 'active' });
  const strongManyBlockers = makeCompleted(1, {
    review: { reviewCount: 2, retellScore: 5, lastReviewedAt: '2026-11-30' },
    errorCounts: { vocab: 20, liaison: 5, structure: 0, attention: 0 },
  });
  const weakNoBlockers = makeCompleted(2, {
    review: { reviewCount: 1, retellScore: 1, lastReviewedAt: '2026-11-30' },
    errorCounts: { vocab: 0, liaison: 0, structure: 0, attention: 0 },
  });
  const weakMoreBlockers = makeCompleted(3, {
    review: { reviewCount: 1, retellScore: 2, lastReviewedAt: '2026-11-30' },
    errorCounts: { vocab: 8, liaison: 2, structure: 0, attention: 0 },
  });
  const mediumOlder = makeCompleted(4, {
    review: { reviewCount: 1, retellScore: 3, lastReviewedAt: '2026-11-01' },
    errorCounts: { vocab: 2, liaison: 0, structure: 0, attention: 0 },
  });
  const mediumNewer = makeCompleted(5, {
    review: { reviewCount: 1, retellScore: 3, lastReviewedAt: '2026-11-28' },
    errorCounts: { vocab: 2, liaison: 0, structure: 0, attention: 0 },
  });

  const ranked = rankReviewPool(
    [activeOnly, strongManyBlockers, weakNoBlockers, weakMoreBlockers, mediumOlder, mediumNewer],
    '2026-12-01'
  );

  // active 不入池
  assert.equal(ranked.length, 5);
  assert.deepEqual(
    ranked.map((r) => r.episodeId),
    ['EP003', 'EP002', 'EP004', 'EP005', 'EP001']
  );
});

/* ---------- 4. 周期提醒（每 4 篇滚动、每 12 周缓冲周、独立年度分母、4 里程碑） ---------- */

test('getCycleReminders computes every-4 rolling batch, 12-week buffer week, and milestones accurately', () => {
  const settings = { ...DEFAULT_ENGLISH_SETTINGS, annualStartDate: '2026-10-28', annualEndDate: '2027-10-27' };
  const eps4 = [1, 2, 3, 4].map((n) => makeCompleted(n, { review: { reviewCount: 0, retellScore: null, lastReviewedAt: null } }));
  eps4[3].review.reviewCount = 1;

  const rem = getCycleReminders(eps4, settings, '2026-12-01');
  assert.equal(rem.ok, true);
  assert.equal(rem.week1Monday, '2026-10-26');
  assert.equal(rem.every4.due, true);
  assert.equal(rem.every4.remaining, 3);
  assert.equal(rem.milestones[0].reached, true); // M1
  assert.equal(rem.milestones[1].reached, true); // M4
  assert.equal(rem.milestones[2].reached, false); // M12

  // 全部复习完后不再提醒，等待第 8 篇
  eps4.forEach((e) => { e.review.reviewCount = 1; });
  const remCleared = getCycleReminders(eps4, settings, '2026-12-01');
  assert.equal(remCleared.every4.due, false);
  assert.equal(remCleared.every4.nextDueAtCount, 8);

  // 第 12 周（2026-10-26 + 11*7 = 2027-01-11 起为第 12 周）
  const remBuffer = getCycleReminders(eps4, settings, '2027-01-13');
  assert.equal(remBuffer.weekNo, 12);
  assert.equal(remBuffer.bufferWeek.isBufferWeek, true);

  // 非法日期保护
  const badDate = getCycleReminders([], settings, '2026-02-30');
  assert.equal(badDate.ok, false);
  assert.equal(badDate.error, 'INVALID_DATE');
});

/* ---------- 5. 今日计划融合节奏（周六 30+60、周日不新开、轻练标记、3 天中断恢复） ---------- */

test('getTodayPlan fuses Saturday 90m combo, marks 10m light / 15m quick_review separately, and triggers 3-day recovery', () => {
  const ep = makePassingEpisode();
  const satPlan = getTodayPlan({ dayOfWeek: 6, activeEpisode: ep, recentCheckins: [], requestedMode: 'normal', today: '2026-10-31' });
  assert.equal(satPlan.mode, 'saturday_combo');
  assert.equal(satPlan.totalMinutes, 90);
  assert.equal(satPlan.countsAsFull, true);

  const lightPlan = getTodayPlan({ dayOfWeek: 1, activeEpisode: ep, recentCheckins: [], requestedMode: 'light', today: '2026-11-02' });
  assert.equal(lightPlan.totalMinutes, 10);
  assert.equal(lightPlan.countsAsFull, false);
  assert.ok(lightPlan.warnings.includes('LIGHT_MODE_NO_NEW_DICTATION'));
  assert.equal(lightPlan.tasks.some((t) => t.id === 'dictation'), false);

  const quickRev = getTodayPlan({ dayOfWeek: 3, activeEpisode: ep, recentCheckins: [], requestedMode: 'quick_review', today: '2026-11-04' });
  assert.equal(quickRev.totalMinutes, 15);
  assert.equal(quickRev.countsAsFull, false);

  // 连续 3 天未打卡触发自动恢复并承接 nextStart
  const recoveryPlan = getTodayPlan({
    dayOfWeek: 4,
    activeEpisode: ep,
    recentCheckins: [{ date: '2026-11-01', actualMinutes: 30, nextStart: '从 1:20 继续听写' }],
    requestedMode: 'normal',
    today: '2026-11-04',
  });
  assert.equal(recoveryPlan.mode, 'recovery');
  assert.equal(recoveryPlan.recovery.triggered, true);
  assert.equal(recoveryPlan.carriedOver, '从 1:20 继续听写');
  assert.ok(recoveryPlan.warnings.includes('INTERRUPTION_3D'));

  // 周日不新开听写
  const unfinishedEp = makePassingEpisode();
  unfinishedEp.criteria.shadowing.offScriptInSync = false;
  const sunPlan = getTodayPlan({ dayOfWeek: 7, activeEpisode: unfinishedEp, recentCheckins: [], requestedMode: 'normal', today: '2026-11-01' });
  assert.equal(sunPlan.tasks.some((t) => t.id === 'dictation'), false);
  assert.equal(sunPlan.tasks.some((t) => t.makeup === true), true);
});

/* ---------- 6. JSON 备份校验与迁移（防损坏、防原型污染、防数据静默缩水） ---------- */

test('safeJsonParse and validateBackup reject malformed, future-version, duplicate, invalid-date, and prototype-pollution payloads', () => {
  assert.equal(safeJsonParse('{"__proto__": {"polluted": true}}').ok, false);
  assert.equal(safeJsonParse('{broken json').ok, false);

  const validState = createInitialState('2026-10-28');
  const okRes = validateBackup(validState, validState, '2026-11-28');
  assert.equal(okRes.ok, true);
  assert.equal(okRes.errors.length, 0);

  // 更高 schemaVersion 被拒绝
  const futureVer = { ...structuredClone(validState), schemaVersion: SCHEMA_VERSION + 5 };
  const futureRes = validateBackup(futureVer);
  assert.equal(futureRes.ok, false);
  assert.ok(futureRes.errors.some((e) => e.code === 'BACKUP_TOO_NEW'));

  // 重复 EP001 与非法日历日期 2026-02-30 与越界评分
  const badPayload = structuredClone(validState);
  badPayload.english.episodes.push(structuredClone(badPayload.english.episodes[0]));
  badPayload.english.episodes[0].startedAt = '2026-02-30';
  badPayload.english.episodes[0].review.retellScore = 9;
  const badRes = validateBackup(badPayload);
  assert.equal(badRes.ok, false);
  assert.ok(badRes.errors.some((e) => e.code === 'DUPLICATE_EP_ID'));
  assert.ok(badRes.errors.some((e) => e.code === 'INVALID_DATE'));
  assert.ok(badRes.errors.some((e) => e.code === 'INVALID_RETELL_SCORE'));

  // 完成篇数减少触发二次确认标记
  const richerCurrent = structuredClone(validState);
  richerCurrent.english.episodes = [makeCompleted(1), makeCompleted(2)];
  const reductionRes = validateBackup(validState, richerCurrent, '2026-11-28');
  assert.equal(reductionRes.ok, true);
  assert.equal(reductionRes.needsReductionConfirm, true);
  assert.ok(reductionRes.warnings.some((w) => w.code === 'DATA_REDUCTION'));

  // 0 -> 1 迁移不崩溃
  const legacy = { app: APP_ID, schemaVersion: 0, english: { episodes: [] } };
  const migrated = migrateState(legacy);
  assert.equal(migrated.state.schemaVersion, SCHEMA_VERSION);
  assert.equal(migrated.state.skillSystem.skills.length, 3);
});
