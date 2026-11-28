/* 技能系统本地存储、撤销栈、原子导入与回滚管理（使用独立 localStorage 前缀） */

import {
  APP_ID,
  SCHEMA_VERSION,
  STORAGE_KEY,
  BACKUP_KEY,
  createInitialState,
  createEpisode,
  createDefaultSegments,
} from './skills-schema.js';
import {
  evaluateEpisode,
  evaluateSegment,
  safeJsonParse,
  validateBackup,
  migrateState,
} from './skills-rules.js';

const undoStack = [];
const MAX_UNDO = 20;

export function getTodayYMD() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function loadState() {
  try {
    const rawText = localStorage.getItem(STORAGE_KEY);
    if (!rawText) {
      const fresh = createInitialState(getTodayYMD());
      localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
      return { state: fresh, error: null, initialized: true };
    }
    const parsed = safeJsonParse(rawText);
    if (!parsed.ok) {
      return { state: createInitialState(getTodayYMD()), error: `本地存储读取失败（${parsed.error}）`, initialized: false };
    }
    const { state } = migrateState(parsed.data);
    return { state, error: null, initialized: false };
  } catch (err) {
    return { state: createInitialState(getTodayYMD()), error: `存储不可用：${err.message}`, initialized: false };
  }
}

export function saveState(nextState, { recordUndo = true, previousState = null } = {}) {
  if (recordUndo && previousState) {
    undoStack.push(structuredClone(previousState));
    if (undoStack.length > MAX_UNDO) undoStack.shift();
  }
  const toSave = structuredClone(nextState);
  toSave.updatedAt = new Date().toISOString();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
  window.dispatchEvent(new CustomEvent('skills:saved', { detail: { updatedAt: toSave.updatedAt } }));
  return toSave;
}

export function canUndo() {
  return undoStack.length > 0;
}

export function undoLastChange() {
  if (undoStack.length === 0) return null;
  const prev = undoStack.pop();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(prev));
  window.dispatchEvent(new CustomEvent('skills:saved', { detail: { updatedAt: prev.updatedAt, undone: true } }));
  return prev;
}

export function exportBackupPayload(state) {
  const payload = {
    app: APP_ID,
    schemaVersion: SCHEMA_VERSION,
    skillId: state.skillId || 'english',
    exportedAt: new Date().toISOString(),
    createdAt: state.createdAt,
    updatedAt: state.updatedAt,
    skillSystem: state.skillSystem,
    english: state.english,
    meta: {
      counts: {
        episodes: state.english.episodes.length,
        completed: state.english.episodes.filter((e) => e.status === 'completed').length,
        dailyCheckins: state.english.dailyCheckins.length,
        weeklyReviews: state.english.weeklyReviews.length,
        reviewLogs: state.english.reviewLogs.length,
      },
    },
  };
  return payload;
}

export function previewImportBackup(rawText, currentState) {
  const parsed = safeJsonParse(rawText);
  if (!parsed.ok) {
    return { ok: false, errors: [{ code: parsed.code || 'PARSE_ERROR', path: '$', message: parsed.error }], warnings: [] };
  }
  return validateBackup(parsed.data, currentState, getTodayYMD());
}

export function commitImportBackup(validationResult, currentState) {
  if (!validationResult || !validationResult.ok || !validationResult.normalized) {
    return { ok: false, error: '导入前校验未通过，已取消写入' };
  }
  const prevText = localStorage.getItem(STORAGE_KEY);
  try {
    if (prevText) localStorage.setItem(BACKUP_KEY, prevText);
    const saved = saveState(validationResult.normalized, { recordUndo: true, previousState: currentState });
    // 回读核验完整性
    const verify = localStorage.getItem(STORAGE_KEY);
    if (!verify || !safeJsonParse(verify).ok) {
      throw new Error('回读校验失败');
    }
    return { ok: true, state: saved };
  } catch (err) {
    // 异常自动回滚
    if (prevText) {
      try {
        localStorage.setItem(STORAGE_KEY, prevText);
      } catch {
        // ignore secondary error
      }
    }
    return { ok: false, error: `写入失败并已回滚旧数据：${err.message}` };
  }
}

export function resetAllData(currentState) {
  const fresh = createInitialState(getTodayYMD());
  return saveState(fresh, { recordUndo: true, previousState: currentState });
}

/* ---------- 业务状态变更器（统一走不可变更新 + 持久化） ---------- */

export function setMainSkill(state, skillId) {
  const target = state.skillSystem.skills.find((s) => s.id === skillId);
  if (!target) return state;
  const next = structuredClone(state);
  next.skillSystem.activeSkillId = skillId;
  next.skillSystem.skills.forEach((s) => {
    s.primary = s.id === skillId;
  });
  return saveState(next, { previousState: state });
}

export function upsertCheckin(state, checkin) {
  const next = structuredClone(state);
  const list = next.english.dailyCheckins;
  const idx = list.findIndex((c) => c.date === checkin.date);
  const item = {
    id: `CK-${checkin.date.replace(/-/g, '')}`,
    date: checkin.date,
    episodeId: checkin.episodeId || null,
    segmentId: checkin.segmentId || null,
    mode: checkin.mode || 'normal',
    tasks: Array.isArray(checkin.tasks) ? checkin.tasks : [],
    actualMinutes: Math.max(0, Math.min(300, Number(checkin.actualMinutes) || 0)),
    blocker: String(checkin.blocker || '').trim(),
    nextStart: String(checkin.nextStart || '').trim(),
    artifactLink: String(checkin.artifactLink || '').trim(),
    createdAt: idx >= 0 ? list[idx].createdAt : new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  if (idx >= 0) list[idx] = item;
  else list.push(item);
  list.sort((a, b) => b.date.localeCompare(a.date));
  return saveState(next, { previousState: state });
}

export function deleteCheckin(state, date) {
  const next = structuredClone(state);
  next.english.dailyCheckins = next.english.dailyCheckins.filter((c) => c.date !== date);
  return saveState(next, { previousState: state });
}

export function addNewEpisode(state, opts) {
  const next = structuredClone(state);
  const maxSeq = next.english.episodes.reduce((m, e) => Math.max(m, e.seq || 0), 0);
  if (opts.makeActive !== false) {
    next.english.episodes.forEach((e) => {
      if (e.status === 'active') e.status = 'archived';
    });
  }
  const ep = createEpisode({
    seq: maxSeq + 1,
    title: opts.title,
    sourceUrl: opts.sourceUrl || '',
    upName: opts.upName || '',
    collection: opts.collection || '',
    durationSec: Number(opts.durationSec) || 360,
    stage: Number(opts.stage) || next.english.settings.stage || 1,
    splitMode: opts.splitMode,
    weekNo: Number(opts.weekNo) || 1,
    startedAt: opts.startedAt || getTodayYMD(),
    status: opts.makeActive === false ? 'archived' : 'active',
  });
  next.english.episodes.push(ep);
  return { state: saveState(next, { previousState: state }), episode: ep };
}

export function updateEpisode(state, episodeId, patchFn) {
  const next = structuredClone(state);
  const ep = next.english.episodes.find((e) => e.id === episodeId);
  if (!ep) return { ok: false, state, error: '未找到该篇目' };
  patchFn(ep, next);

  // 如果切换为 splitMode === 'split' 且无训练段，自动生成两段
  if (ep.splitMode === 'split' && (!Array.isArray(ep.segments) || ep.segments.length === 0)) {
    ep.segments = createDefaultSegments(ep.durationSec || 360);
  }
  // 同步每段 done 标志
  if (Array.isArray(ep.segments)) {
    ep.segments.forEach((seg) => {
      seg.done = evaluateSegment(seg);
    });
  }
  // 保证最多只有 1 篇 active
  if (ep.status === 'active') {
    next.english.episodes.forEach((other) => {
      if (other.id !== ep.id && other.status === 'active') other.status = 'archived';
    });
  }
  return { ok: true, state: saveState(next, { previousState: state }), episode: ep };
}

export function completeEpisode(state, episodeId, completedDate = getTodayYMD()) {
  const target = state.english.episodes.find((e) => e.id === episodeId);
  if (!target) return { ok: false, error: '未找到该篇目', state };
  const ev = evaluateEpisode(target);
  if (!ev.passed) {
    return { ok: false, error: `尚未满足全部完成条件：${ev.suggestedAction}`, evaluation: ev, state };
  }
  const next = structuredClone(state);
  const ep = next.english.episodes.find((e) => e.id === episodeId);
  ep.status = 'completed';
  ep.completedAt = completedDate;
  ep.weekClosedAt = ep.weekClosedAt || completedDate;
  ep.progressionTag = 'pass';
  return { ok: true, state: saveState(next, { previousState: state }), episode: ep };
}

export function upsertWeeklyReview(state, review) {
  const next = structuredClone(state);
  const list = next.english.weeklyReviews;
  const weekNo = Math.max(1, Number(review.weekNo) || 1);
  const idx = list.findIndex((r) => r.weekNo === weekNo);
  const item = {
    id: `WR-W${weekNo}`,
    weekNo,
    date: review.date || getTodayYMD(),
    episodeId: review.episodeId || null,
    studiedDays: Math.max(0, Math.min(7, Number(review.studiedDays) || 0)),
    meetsCompletion: Boolean(review.meetsCompletion),
    decision: review.decision || 'keep',
    answers: {
      q1: String(review.answers?.q1 || '').trim(),
      q2: String(review.answers?.q2 || '').trim(),
      q3: String(review.answers?.q3 || '').trim(),
    },
    notes: String(review.notes || '').trim(),
    updatedAt: new Date().toISOString(),
  };
  if (idx >= 0) list[idx] = item;
  else list.push(item);
  list.sort((a, b) => b.weekNo - a.weekNo);

  // 同步记录关联篇目的 weekClosedAt
  if (item.episodeId) {
    const ep = next.english.episodes.find((e) => e.id === item.episodeId);
    if (ep) {
      ep.weekClosedAt = item.date;
      if (item.decision === 'keep' && ep.status !== 'completed') ep.progressionTag = 'keep';
    }
  }
  return saveState(next, { previousState: state });
}

export function addReviewLog(state, { episodeId, date = getTodayYMD(), retellScore, note = '', durationSec = 30 }) {
  const next = structuredClone(state);
  const ep = next.english.episodes.find((e) => e.id === episodeId);
  if (!ep) return state;
  const safeScore = Math.max(1, Math.min(5, Number(retellScore) || 3));
  const log = {
    id: `RL-${date.replace(/-/g, '')}-${episodeId}-${Date.now().toString(36).slice(-4)}`,
    date,
    episodeId,
    type: 'full_cycle',
    durationSec: Math.max(10, Number(durationSec) || 30),
    retellScore: safeScore,
    note: String(note || '').trim(),
  };
  next.english.reviewLogs.unshift(log);
  ep.review = ep.review || { lastReviewedAt: null, reviewCount: 0, retellScore: null };
  ep.review.lastReviewedAt = date;
  ep.review.reviewCount = (Number(ep.review.reviewCount) || 0) + 1;
  ep.review.retellScore = safeScore;
  return saveState(next, { previousState: state });
}

export function toggleChecklistItem(state, itemId) {
  const next = structuredClone(state);
  const item = next.english.week1Checklist.find((x) => x.id === itemId);
  if (!item) return state;
  item.done = !item.done;
  item.doneAt = item.done ? getTodayYMD() : null;
  return saveState(next, { previousState: state });
}

export function updateEnglishSettings(state, patch) {
  const next = structuredClone(state);
  next.english.settings = { ...next.english.settings, ...patch };
  return saveState(next, { previousState: state });
}

export function applyProgressionConfirmation(state, { actionType, toStage, reason, signalCode }) {
  const next = structuredClone(state);
  const fromStage = next.english.settings.stage;
  const entry = {
    id: `PG-${Date.now().toString(36)}`,
    date: getTodayYMD(),
    timestamp: new Date().toISOString(),
    actionType,
    signalCode: signalCode || 'MANUAL',
    fromStage,
    toStage: toStage ?? fromStage,
    reason: String(reason || '').trim() || '用户确认执行',
  };

  if (actionType === 'upgrade' && toStage === 2) {
    next.english.settings.stage = 2;
  } else if (actionType === 'downgrade') {
    next.english.settings.stage = 1;
    next.english.settings.challengeMode = false;
  } else if (actionType === 'enable_challenge') {
    next.english.settings.challengeMode = true;
  } else if (actionType === 'disable_challenge') {
    next.english.settings.challengeMode = false;
  }

  next.english.progressionLog.unshift(entry);
  return saveState(next, { previousState: state });
}
