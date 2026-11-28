/* 模块 ③：篇目档案（英语精听精说子系统：单集—训练段父子模型 + 4 条完成硬标准） */

import {
  BLOCKER_LABELS,
  EFFORT_LABELS,
  buildFolderCommands,
} from './skills-guides.js';
import { evaluateEpisode, getCycleReminders } from './skills-rules.js';
import {
  loadState,
  getTodayYMD,
  addNewEpisode,
  updateEpisode,
  completeEpisode,
} from './skills-store.js';
import { mountSkillShell, escapeHtml, showToast, copyText } from './skills-ui.js';

let { state, error } = loadState();
let statusFilter = 'all';
let expandedId = state.english.episodes.find((e) => e.status === 'active')?.id || state.english.episodes[0]?.id || null;

const STATUS_META = {
  active: { label: '进行中', cls: 'blue' },
  completed: { label: '已闭环（计 1 篇）', cls: 'success' },
  archived: { label: '已归档/暂停', cls: 'neutral' },
  dropped: { label: '已换短段/废弃', cls: 'warn' },
};

function renderEpisodeDetail(ep) {
  const ev = evaluateEpisode(ep);
  const [retellLo, retellHi] = ev.retellWindowSec;
  const blockers = ep.criteria?.verification?.blockerCategories || [];
  const totalBlockers = Object.values(ep.errorCounts || {}).reduce((s, n) => s + (Number(n) || 0), 0);

  return `
    <form class="form-grid" data-ep-form="${escapeHtml(ep.id)}" style="border-top:1px solid var(--skill-border);padding-top:1rem;">
      ${
        ev.lowAccuracyHint
          ? `
            <div class="callout warn">
              <strong>听写正确率低于 50%（正常保护提示，不算失败）</strong>
              <span>规则建议换更短片段或拆段推进，先跑顺节奏再拉长单段时长。</span>
            </div>
          `
          : ''
      }

      <div class="form-row three">
        <label class="field">
          单集标题
          <input type="text" name="title" value="${escapeHtml(ep.title)}" required>
        </label>
        <label class="field">
          所属阶段与拆段模式
          <select name="stageSplit">
            <option value="1:split" ${ep.stage === 1 && ep.splitMode === 'split' ? 'selected' : ''}>阶段一 · 拆两段（0:00–3:00 / 3:00–6:00）</option>
            <option value="1:full" ${ep.stage === 1 && ep.splitMode === 'full' ? 'selected' : ''}>阶段一 · 单段短片（3–5 分钟）</option>
            <option value="2:full" ${ep.stage === 2 && ep.splitMode === 'full' ? 'selected' : ''}>阶段二 · 完整 6 Minute English</option>
            <option value="2:split" ${ep.stage === 2 && ep.splitMode === 'split' ? 'selected' : ''}>阶段二 · 临时拆段降压</option>
          </select>
        </label>
        <label class="field">
          源素材总时长（秒）
          <input type="number" name="durationSec" min="60" max="3600" value="${escapeHtml(ep.durationSec)}">
          <small>整集复述有效窗口：${retellLo}–${retellHi} 秒</small>
        </label>
      </div>

      <div class="form-row three">
        <label class="field">
          B 站 UP 主 / 合集名
          <input type="text" name="upName" placeholder="例如：BBC精听合集主库" value="${escapeHtml(ep.upName || '')}">
        </label>
        <label class="field">
          B 站视频链接
          <input type="url" name="sourceUrl" placeholder="https://www.bilibili.com/video/..." value="${escapeHtml(ep.sourceUrl || '')}">
        </label>
        <label class="field">
          听写正确率估算（0–100%，可选）
          <input type="number" name="accuracyPct" min="0" max="100" placeholder="如 65" value="${ep.dictationAccuracy == null ? '' : Math.round(ep.dictationAccuracy * 100)}">
          <small>&lt; 50% 触发换短段保护提示</small>
        </label>
      </div>

      ${
        ep.splitMode === 'split' && Array.isArray(ep.segments) && ep.segments.length > 0
          ? `
            <div style="display:grid;gap:.6rem;">
              <div class="record-head">
                <strong>单集—训练段父子进度（${ev.segmentProgress.done} / ${ev.segmentProgress.total} 段达标）</strong>
                <span class="pill ${ev.checks.segments ? 'success' : 'warn'}">${ev.checks.segments ? '全部训练段已达标' : '两段全完成且整集 4 条硬标准通过才计 1 篇'}</span>
              </div>
              <div class="segment-grid">
                ${ep.segments
                  .map(
                    (seg, idx) => `
                      <div class="segment-box ${seg.done ? 'is-done' : ''}">
                        <div class="record-head">
                          <strong>训练段 ${idx + 1}：${escapeHtml(seg.label)}</strong>
                          <span class="pill ${seg.done ? 'success' : 'neutral'}">${seg.done ? '已过关' : '进行中'}</span>
                        </div>
                        <div class="check-pills">
                          <label class="check-pill"><input type="checkbox" name="seg_${seg.id}_dictation" ${seg.dictationDone ? 'checked' : ''}><span>听写</span></label>
                          <label class="check-pill"><input type="checkbox" name="seg_${seg.id}_verify" ${seg.verifyDone ? 'checked' : ''}><span>查证</span></label>
                          <label class="check-pill"><input type="checkbox" name="seg_${seg.id}_offscript" ${seg.offScriptDone ? 'checked' : ''}><span>脱稿跟</span></label>
                          <label class="check-pill"><input type="checkbox" name="seg_${seg.id}_retell" ${seg.retellDone ? 'checked' : ''}><span>复述</span></label>
                        </div>
                        <input type="text" name="seg_${seg.id}_note" placeholder="本段卡点或备注" value="${escapeHtml(seg.note || '')}" style="min-height:32px;padding:.3rem .55rem;border:1px solid var(--skill-border-strong);border-radius:4px;font-size:.82rem;">
                      </div>
                    `
                  )
                  .join('')}
              </div>
            </div>
          `
          : ''
      }

      <div style="display:grid;gap:.6rem;">
        <div class="record-head">
          <strong>整集 4 条完成硬标准（同时满足才算“完成”）</strong>
          <span class="pill ${ev.passed ? 'success' : 'warn'}">${ev.passed ? '4 项硬标准全部通过' : escapeHtml(ev.suggestedAction)}</span>
        </div>

        <div class="criteria-grid">
          <div class="criteria-item ${ev.checks.dictation ? 'is-pass' : ''}">
            <strong>1. 听写完成</strong>
            <label class="check-pill"><input type="checkbox" name="c_dictation_done" ${ep.criteria.dictation.done ? 'checked' : ''}><span>整篇听写完成</span></label>
            <label class="check-pill"><input type="checkbox" name="c_dictation_transcript" ${ep.criteria.dictation.hasTranscript ? 'checked' : ''}><span>有完整听写稿</span></label>
            <label class="check-pill"><input type="checkbox" name="c_dictation_blockers" ${ep.criteria.dictation.markedBlockers ? 'checked' : ''}><span>卡点已标记</span></label>
          </div>

          <div class="criteria-item ${ev.checks.verification ? 'is-pass' : ''}">
            <strong>2. 查证完成（说出主要卡点归类）</strong>
            <label class="check-pill"><input type="checkbox" name="c_verify_done" ${ep.criteria.verification.done ? 'checked' : ''}><span>已完成对原文查证</span></label>
            <div class="check-pills">
              ${Object.entries(BLOCKER_LABELS)
                .map(
                  ([key, label]) => `
                    <label class="check-pill">
                      <input type="checkbox" name="c_verify_cats" value="${key}" ${blockers.includes(key) ? 'checked' : ''}>
                      <span>${escapeHtml(label)}</span>
                    </label>
                  `
                )
                .join('')}
            </div>
            <label class="check-pill"><input type="checkbox" name="c_verify_none" ${ep.criteria.verification.noBlockersConfirmed ? 'checked' : ''}><span>确认本篇零卡点</span></label>
          </div>

          <div class="criteria-item ${ev.checks.shadowing ? 'is-pass' : ''}">
            <strong>3. 脱稿跟得上原声节奏</strong>
            <label class="check-pill"><input type="checkbox" name="c_shadow_script" ${ep.criteria.shadowing.sawScriptFirst ? 'checked' : ''}><span>已完成看稿跟读</span></label>
            <label class="check-pill"><input type="checkbox" name="c_shadow_offscript" ${ep.criteria.shadowing.offScriptInSync ? 'checked' : ''}><span>脱稿能跟上原声节奏（允许小错）</span></label>
            <input type="text" name="c_shadow_note" placeholder="跟读表现备注" value="${escapeHtml(ep.criteria.shadowing.note || '')}" style="min-height:32px;padding:.3rem .55rem;border:1px solid var(--skill-border-strong);border-radius:4px;font-size:.82rem;">
          </div>

          <div class="criteria-item ${ev.checks.retelling ? 'is-pass' : ''}">
            <strong>4. 能用自己的话复述（${retellLo}–${retellHi} 秒）</strong>
            <label class="check-pill"><input type="checkbox" name="c_retell_done" ${ep.criteria.retelling.done ? 'checked' : ''}><span>已关字幕完成复述录音</span></label>
            <label class="field" style="font-size:.8rem;">
              复述录音时长（秒）
              <input type="number" name="c_retell_sec" min="0" max="600" value="${escapeHtml(ep.criteria.retelling.durationSec || 0)}">
            </label>
          </div>
        </div>
      </div>

      <div class="form-row four">
        <label class="field">生词卡点数<input type="number" name="err_vocab" min="0" value="${ep.errorCounts.vocab || 0}"></label>
        <label class="field">连读弱读数<input type="number" name="err_liaison" min="0" value="${ep.errorCounts.liaison || 0}"></label>
        <label class="field">句子结构数<input type="number" name="err_structure" min="0" value="${ep.errorCounts.structure || 0}"></label>
        <label class="field">注意力走神数<input type="number" name="err_attention" min="0" value="${ep.errorCounts.attention || 0}"></label>
      </div>

      <div class="form-row three">
        <label class="field">
          本篇完成手感（用于升级与挑战判定）
          <select name="effortLevel">
            ${Object.entries(EFFORT_LABELS)
              .map(([k, label]) => `<option value="${k}" ${ep.effortLevel === k ? 'selected' : ''}>${escapeHtml(label)}</option>`)
              .join('')}
          </select>
          <small>阶段二连续 5 篇记录“轻松达标”才解锁 8–10 分钟挑战</small>
        </label>
        <label class="field">
          本地材料文件夹路径
          <input type="text" name="ev_folder" value="${escapeHtml(ep.evidenceLinks?.folder || '')}">
        </label>
        <label class="field">
          录音 / 听写稿归档备注（总卡点 ${totalBlockers}）
          <input type="text" name="notes" placeholder="记录录音文件名、留篇原因等" value="${escapeHtml(ep.notes || '')}">
        </label>
      </div>

      <div style="display:flex;flex-wrap:wrap;gap:.55rem;align-items:center;justify-content:space-between;padding-top:.5rem;border-top:1px solid var(--skill-border);">
        <div style="display:flex;flex-wrap:wrap;gap:.5rem;">
          <button type="submit" class="btn primary">保存档案修改</button>
          <button type="button" class="btn dark" data-complete-ep="${escapeHtml(ep.id)}" ${ev.canMarkComplete ? '' : 'disabled'}>
            ${ep.status === 'completed' ? '已完成闭环' : '标记整集完成（计 1 篇）'}
          </button>
          ${
            ep.status !== 'active' && ep.status !== 'completed'
              ? `<button type="button" class="btn sm" data-activate-ep="${escapeHtml(ep.id)}">设为当前进行中</button>`
              : ''
          }
          <button type="button" class="btn sm" data-copy-ps="${escapeHtml(ep.id)}">复制建目录 PowerShell 命令</button>
        </div>
        ${
          ep.status !== 'completed'
            ? `<button type="button" class="btn sm danger" data-mark-fail="${escapeHtml(ep.id)}">记录周六脱稿未达标（留篇）</button>`
            : `<span style="font-size:.82rem;color:var(--skill-green);">完成日期：${escapeHtml(ep.completedAt || '—')}</span>`
        }
      </div>
    </form>
  `;
}

function render() {
  const root = document.getElementById('episodes-root');
  if (!root) return;

  const eng = state.english;
  const reminders = getCycleReminders(eng.episodes, eng.settings, getTodayYMD());
  const counts = {
    all: eng.episodes.length,
    active: eng.episodes.filter((e) => e.status === 'active').length,
    completed: eng.episodes.filter((e) => e.status === 'completed').length,
    archived: eng.episodes.filter((e) => e.status === 'archived' || e.status === 'dropped').length,
  };

  const filtered = eng.episodes
    .filter((ep) => {
      if (statusFilter === 'all') return true;
      if (statusFilter === 'archived') return ep.status === 'archived' || ep.status === 'dropped';
      return ep.status === statusFilter;
    })
    .sort((a, b) => (b.seq || 0) - (a.seq || 0));

  root.innerHTML = `
    <section class="section-block" aria-labelledby="ep-list-heading">
      <div class="section-head">
        <div>
          <span class="section-kicker" lang="en">Episode &amp; Segment Ledger</span>
          <h2 id="ep-list-heading">单篇档案库（已闭环 ${counts.completed} 篇）</h2>
          <p class="section-sub">阶段一拆段（0:00–3:00 / 3:00–6:00）不各算 1 篇；两段全过且整集 4 条硬标准通过，整集才计 1 篇。</p>
        </div>
        <div class="section-actions">
          <div class="segmented" role="group" aria-label="按篇目状态筛选">
            <button type="button" data-ep-filter="all" aria-pressed="${statusFilter === 'all'}">全部 ${counts.all}</button>
            <button type="button" data-ep-filter="active" aria-pressed="${statusFilter === 'active'}">进行中 ${counts.active}</button>
            <button type="button" data-ep-filter="completed" aria-pressed="${statusFilter === 'completed'}">已闭环 ${counts.completed}</button>
            <button type="button" data-ep-filter="archived" aria-pressed="${statusFilter === 'archived'}">归档 ${counts.archived}</button>
          </div>
          <button type="button" class="btn primary" id="open-new-ep-btn">+ 新建单集</button>
        </div>
      </div>

      ${
        filtered.length === 0
          ? `<div class="empty-state">当前筛选条件下暂无篇目。点击右上角「+ 新建单集」录入新的 BBC 6 Minute English 篇目。</div>`
          : `
            <div style="display:grid;gap:1rem;">
              ${filtered
                .map((ep) => {
                  const ev = evaluateEpisode(ep);
                  const st = STATUS_META[ep.status] || STATUS_META.active;
                  const isOpen = expandedId === ep.id;
                  const totalErr = Object.values(ep.errorCounts || {}).reduce((s, n) => s + (Number(n) || 0), 0);
                  return `
                    <article class="episode-card ${ep.status === 'active' ? 'is-active' : ''} ${ep.status === 'completed' ? 'is-completed' : ''}">
                      <div class="episode-head">
                        <div style="display:grid;gap:.3rem;">
                          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:.45rem;">
                            <span class="pill ${st.cls}">${st.label}</span>
                            <span class="pill neutral">阶段${ep.stage === 1 ? '一' : '二'} · ${ep.splitMode === 'split' ? '拆段' : '整集'}</span>
                            <span class="pill neutral">${escapeHtml(ep.id)}</span>
                            ${ep.effortLevel === 'easy' ? '<span class="pill success">轻松达标</span>' : ''}
                            ${ep.effortLevel === 'hard' ? '<span class="pill warn">吃力完成</span>' : ''}
                          </div>
                          <h3 class="episode-title">${escapeHtml(ep.title)}</h3>
                          <span style="font-size:.83rem;color:var(--skill-muted);">
                            开篇 ${escapeHtml(ep.startedAt || '—')} · 卡点 ${totalErr} 处 · 4 项硬标准通过 ${[ev.checks.dictation, ev.checks.verification, ev.checks.shadowing, ev.checks.retelling].filter(Boolean).length}/4${ev.isSplit ? ` · 训练段 ${ev.segmentProgress.done}/${ev.segmentProgress.total}` : ''}
                          </span>
                        </div>
                        <button type="button" class="btn sm" data-toggle-ep="${escapeHtml(ep.id)}">${isOpen ? '收起详情' : '展开验收 / 编辑'}</button>
                      </div>
                      ${isOpen ? renderEpisodeDetail(ep) : ''}
                    </article>
                  `;
                })
                .join('')}
            </div>
          `
      }
    </section>

    <dialog class="skill-dialog" id="new-ep-dialog">
      <form class="form-grid" id="new-ep-form">
        <div class="record-head">
          <h3 style="margin:0;">新建 6 Minute English 单集</h3>
          <button type="button" class="btn sm" id="close-new-ep-btn">关闭</button>
        </div>

        <label class="field">
          单集标题（例如：BBC 6 Minute English - How to sleep better）
          <input type="text" name="title" required placeholder="输入单集标题与期数">
        </label>

        <div class="form-row">
          <label class="field">
            训练阶段
            <select name="stage">
              <option value="1" ${eng.settings.stage === 1 ? 'selected' : ''}>阶段一（3–5 分钟或拆两段）</option>
              <option value="2" ${eng.settings.stage === 2 ? 'selected' : ''}>阶段二（完整 6 分钟单集）</option>
            </select>
          </label>
          <label class="field">
            是否拆段训练
            <select name="splitMode">
              <option value="split" ${eng.settings.stage === 1 ? 'selected' : ''}>拆成两段（0:00–3:00 / 3:00–6:00，推荐阶段一）</option>
              <option value="full" ${eng.settings.stage === 2 ? 'selected' : ''}>整集推进（不拆段）</option>
            </select>
          </label>
        </div>

        <div class="form-row three">
          <label class="field">
            源素材时长（秒）
            <input type="number" name="durationSec" value="360" min="60" max="3600" required>
          </label>
          <label class="field">
            所属周次
            <input type="number" name="weekNo" value="${Math.max(1, reminders.weekNo)}" min="1" required>
          </label>
          <label class="field">
            开始日期
            <input type="date" name="startedAt" value="${escapeHtml(getTodayYMD())}" required>
          </label>
        </div>

        <div class="form-row">
          <label class="field">
            B 站 UP 主 / 合集名（可选）
            <input type="text" name="upName" placeholder="例如：稳定合集主库 1">
          </label>
          <label class="field">
            B 站链接（可选）
            <input type="url" name="sourceUrl" placeholder="https://www.bilibili.com/video/...">
          </label>
        </div>

        <div style="display:flex;gap:.55rem;justify-content:flex-end;margin-top:.4rem;">
          <button type="button" class="btn" id="cancel-new-ep-btn">取消</button>
          <button type="submit" class="btn primary">创建并设为当前进行中</button>
        </div>
      </form>
    </dialog>
  `;

  root.querySelectorAll('[data-ep-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      statusFilter = btn.dataset.epFilter;
      render();
    });
  });

  root.querySelectorAll('[data-toggle-ep]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.toggleEp;
      expandedId = expandedId === id ? null : id;
      render();
    });
  });

  const dialog = root.querySelector('#new-ep-dialog');
  root.querySelector('#open-new-ep-btn')?.addEventListener('click', () => dialog?.showModal());
  root.querySelector('#close-new-ep-btn')?.addEventListener('click', () => dialog?.close());
  root.querySelector('#cancel-new-ep-btn')?.addEventListener('click', () => dialog?.close());

  root.querySelector('#new-ep-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const created = addNewEpisode(state, {
      title: fd.get('title'),
      stage: Number(fd.get('stage')),
      splitMode: fd.get('splitMode'),
      durationSec: Number(fd.get('durationSec')),
      weekNo: Number(fd.get('weekNo')),
      startedAt: fd.get('startedAt'),
      upName: fd.get('upName'),
      sourceUrl: fd.get('sourceUrl'),
      makeActive: true,
    });
    state = created.state;
    expandedId = created.episode.id;
    dialog?.close();
    showToast(`已新建 ${created.episode.id} 并设为当前进行中`);
    render();
  });

  root.querySelectorAll('[data-ep-form]').forEach((form) => {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const epId = form.dataset.epForm;
      const fd = new FormData(form);
      const [stageStr, splitMode] = String(fd.get('stageSplit') || '1:split').split(':');
      const accRaw = String(fd.get('accuracyPct') || '').trim();
      const accuracy = accRaw === '' ? null : Math.max(0, Math.min(100, Number(accRaw))) / 100;

      const res = updateEpisode(state, epId, (ep) => {
        ep.title = String(fd.get('title') || '').trim() || ep.title;
        ep.stage = Number(stageStr) === 2 ? 2 : 1;
        ep.splitMode = splitMode === 'split' ? 'split' : 'full';
        ep.durationSec = Math.max(60, Math.min(3600, Number(fd.get('durationSec')) || 360));
        ep.upName = String(fd.get('upName') || '').trim();
        ep.sourceUrl = String(fd.get('sourceUrl') || '').trim();
        ep.dictationAccuracy = accuracy;
        ep.effortLevel = fd.get('effortLevel') || 'normal';
        ep.evidenceLinks = { ...ep.evidenceLinks, folder: String(fd.get('ev_folder') || '').trim() };
        ep.notes = String(fd.get('notes') || '').trim();

        ep.errorCounts = {
          vocab: Math.max(0, parseInt(fd.get('err_vocab'), 10) || 0),
          liaison: Math.max(0, parseInt(fd.get('err_liaison'), 10) || 0),
          structure: Math.max(0, parseInt(fd.get('err_structure'), 10) || 0),
          attention: Math.max(0, parseInt(fd.get('err_attention'), 10) || 0),
        };

        ep.criteria = {
          dictation: {
            done: fd.get('c_dictation_done') === 'on',
            hasTranscript: fd.get('c_dictation_transcript') === 'on',
            markedBlockers: fd.get('c_dictation_blockers') === 'on',
          },
          verification: {
            done: fd.get('c_verify_done') === 'on',
            blockerCategories: fd.getAll('c_verify_cats'),
            noBlockersConfirmed: fd.get('c_verify_none') === 'on',
          },
          shadowing: {
            sawScriptFirst: fd.get('c_shadow_script') === 'on',
            offScriptInSync: fd.get('c_shadow_offscript') === 'on',
            note: String(fd.get('c_shadow_note') || '').trim(),
          },
          retelling: {
            done: fd.get('c_retell_done') === 'on',
            durationSec: Math.max(0, Number(fd.get('c_retell_sec')) || 0),
            note: '',
          },
        };

        if (ep.splitMode === 'split' && Array.isArray(ep.segments)) {
          ep.segments.forEach((seg) => {
            seg.dictationDone = fd.get(`seg_${seg.id}_dictation`) === 'on';
            seg.verifyDone = fd.get(`seg_${seg.id}_verify`) === 'on';
            seg.offScriptDone = fd.get(`seg_${seg.id}_offscript`) === 'on';
            seg.retellDone = fd.get(`seg_${seg.id}_retell`) === 'on';
            seg.note = String(fd.get(`seg_${seg.id}_note`) || '').trim();
            seg.done = seg.dictationDone && seg.verifyDone && seg.offScriptDone && seg.retellDone;
          });
        }
      });

      if (res.ok) {
        state = res.state;
        showToast(`已保存 ${epId} 档案`);
        render();
      }
    });
  });

  root.querySelectorAll('[data-complete-ep]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const epId = btn.dataset.completeEp;
      const res = completeEpisode(state, epId, getTodayYMD());
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      state = res.state;
      showToast(`${epId} 已标记整集闭环（计入 1 篇）`);
      render();
    });
  });

  root.querySelectorAll('[data-activate-ep]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const epId = btn.dataset.activateEp;
      const res = updateEpisode(state, epId, (ep) => {
        ep.status = 'active';
      });
      if (res.ok) {
        state = res.state;
        showToast(`已将 ${epId} 设为当前进行中`);
        render();
      }
    });
  });

  root.querySelectorAll('[data-mark-fail]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const epId = btn.dataset.markFail;
      const res = updateEpisode(state, epId, (ep) => {
        ep.weekClosedAt = getTodayYMD();
        ep.criteria.shadowing.offScriptInSync = false;
        ep.progressionTag = 'downgrade';
      });
      if (res.ok) {
        state = res.state;
        showToast(`已记录 ${epId} 周六脱稿未达标（留篇补强；连续 2 篇将触发降档/拆段提示）`);
        render();
      }
    });
  });

  root.querySelectorAll('[data-copy-ps]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ep = state.english.episodes.find((e) => e.id === btn.dataset.copyPs);
      if (!ep) return;
      const cmds = buildFolderCommands({
        seq: ep.seq,
        title: ep.title,
        root: state.english.settings.folderRoot,
        split: ep.splitMode === 'split',
      });
      copyText(cmds.powershell);
    });
  });
}

mountSkillShell({
  getState: () => state,
  onStateReplaced: (next) => {
    state = next;
    render();
  },
});

render();
if (error) showToast(error);
