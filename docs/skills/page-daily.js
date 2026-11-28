/* 模块 ②：每日训练（英语精听精说子系统） */

import {
  FOUR_STAGE_METHOD,
  DAY_RHYTHM,
  CHECKIN_MODES,
  TASK_LABELS,
} from './skills-guides.js';
import {
  getIsoDayOfWeek,
  evaluateEpisode,
  rankReviewPool,
  getCycleReminders,
  getTodayPlan,
} from './skills-rules.js';
import {
  loadState,
  getTodayYMD,
  upsertCheckin,
  deleteCheckin,
  toggleChecklistItem,
} from './skills-store.js';
import { mountSkillShell, escapeHtml, showToast } from './skills-ui.js';

let { state, error } = loadState();
let selectedDate = getTodayYMD();
let requestedMode = 'normal';
let editingDate = null;

function getActiveEpisode(eng) {
  return eng.episodes.find((e) => e.status === 'active') || eng.episodes[0] || null;
}

function getCurrentWeekFullDays(checkins, today) {
  const dow = getIsoDayOfWeek(today) || 1;
  const dt = new Date(`${today}T00:00:00Z`);
  const mondayMs = dt.getTime() - (dow - 1) * 86400000;
  const monday = new Date(mondayMs).toISOString().slice(0, 10);
  const weekItems = checkins.filter((c) => c.date >= monday && c.date <= today);
  const full = weekItems.filter((c) => CHECKIN_MODES[c.mode]?.countsAsFull !== false).length;
  const light = weekItems.length - full;
  return { total: weekItems.length, full, light };
}

function render() {
  const root = document.getElementById('daily-root');
  if (!root) return;

  const eng = state.english;
  const activeEp = getActiveEpisode(eng);
  const epEval = activeEp ? evaluateEpisode(activeEp) : null;
  const reminders = getCycleReminders(eng.episodes, eng.settings, selectedDate);
  const rankedPool = rankReviewPool(eng.episodes, selectedDate);
  const dow = getIsoDayOfWeek(selectedDate) || 1;

  const plan = getTodayPlan({
    dayOfWeek: dow,
    activeEpisode: activeEp,
    recentCheckins: eng.dailyCheckins,
    requestedMode,
    rankedPool,
    today: selectedDate,
    isBufferWeek: reminders.bufferWeek?.isBufferWeek || false,
  });

  const existingForDate = eng.dailyCheckins.find((c) => c.date === selectedDate) || null;
  const formSource = editingDate ? eng.dailyCheckins.find((c) => c.date === editingDate) : existingForDate;
  const defaultTaskIds = formSource?.tasks?.length
    ? formSource.tasks
    : plan.tasks.map((t) => t.id);

  const weekStats = getCurrentWeekFullDays(eng.dailyCheckins, selectedDate);
  const checklistDone = eng.week1Checklist.filter((x) => x.done).length;
  const selectedEpId = formSource?.episodeId || activeEp?.id || '';
  const formEpisode = eng.episodes.find((e) => e.id === selectedEpId) || activeEp;

  root.innerHTML = `
    <section class="section-block" aria-labelledby="daily-summary-heading">
      <div class="section-head">
        <div>
          <span class="section-kicker" lang="en">Daily Execution Status</span>
          <h2 id="daily-summary-heading">今日训练状态</h2>
          <p class="section-sub">频率优先于时长：星期任务仅作默认建议，未完成顺延承接，不机械跳步。</p>
        </div>
        <div class="section-actions">
          <a class="btn sm primary" href="#four-stage-guide">看四阶实操法</a>
          <a class="btn sm" href="episodes.html">编辑当前篇档案</a>
          <a class="btn sm" href="review.html">去周复盘与复习池</a>
        </div>
      </div>

      ${
        reminders.reminders.length > 0
          ? reminders.reminders
              .map(
                (rem) => `
                  <div class="callout ${rem.level === 'warn' ? 'warn' : ''}">
                    <strong>周期提醒</strong>
                    <span>${escapeHtml(rem.text)}</span>
                  </div>
                `
              )
              .join('')
          : ''
      }

      ${
        plan.recovery.triggered
          ? `
            <div class="callout warn">
              <strong>中断恢复保护已触发（连续 ${plan.recovery.daysSinceStudy} 天未打卡）</strong>
              <span>按系统原则：回来先复习当前篇（听一遍 + 跟一遍 + 复述一遍，共 30 分钟），绝不逃避性换新材料。</span>
            </div>
          `
          : ''
      }

      <div class="kpi-grid">
        <article class="kpi-card">
          <span class="kpi-label">当前主攻篇目</span>
          <strong class="kpi-value" style="font-size:1.1rem;">${activeEp ? escapeHtml(activeEp.id) : '未建篇'}</strong>
          <span class="kpi-note">${activeEp ? escapeHtml(activeEp.title) : '请先在篇目档案新建单集'}</span>
        </article>
        <article class="kpi-card">
          <span class="kpi-label">本周打卡（完整 / 轻练）</span>
          <strong class="kpi-value">${weekStats.full} 天 <small style="font-size:.82rem;font-weight:500;color:var(--skill-muted);">+ ${weekStats.light} 次轻练</small></strong>
          <span class="kpi-note">10m 轻练与 15m 复习单独标记</span>
        </article>
        <article class="kpi-card">
          <span class="kpi-label">当前篇闭环进度</span>
          <strong class="kpi-value">${
            epEval
              ? `${Object.values(epEval.checks).filter(Boolean).length} / ${Object.keys(epEval.checks).length}`
              : '0 / 4'
          }</strong>
          <span class="kpi-note">${epEval?.isSplit ? `拆段完成 ${epEval.segmentProgress.done}/${epEval.segmentProgress.total} · ` : ''}${epEval ? escapeHtml(epEval.suggestedAction) : ''}</span>
        </article>
        <article class="kpi-card">
          <span class="kpi-label">第一周启动清单</span>
          <strong class="kpi-value">${checklistDone} / ${eng.week1Checklist.length}</strong>
          <span class="kpi-note">${checklistDone === eng.week1Checklist.length ? '已完成启动建库' : '首次起步按下方 9 步推进'}</span>
        </article>
      </div>
    </section>

    <section class="section-block" aria-labelledby="daily-workspace-heading">
      <div class="two-col">
        <div class="panel">
          <div class="record-head">
            <div>
              <h3 id="daily-workspace-heading">今日建议任务（${escapeHtml(DAY_RHYTHM[dow - 1].name)} · ${escapeHtml(selectedDate)}）</h3>
              <p class="section-sub" style="margin:.2rem 0 0;">${escapeHtml(plan.headline)}</p>
            </div>
            <span class="pill ${plan.countsAsFull ? 'blue' : 'warn'}">${plan.totalMinutes} 分钟 · ${plan.countsAsFull ? '完整训练' : '轻练/单独标记'}</span>
          </div>

          <div class="segmented" role="group" aria-label="切换今日训练模式">
            <button type="button" data-mode="normal" aria-pressed="${requestedMode === 'normal'}">${dow === 6 ? '周六综合块 (90m)' : '标准训练 (30m)'}</button>
            <button type="button" data-mode="light" aria-pressed="${requestedMode === 'light'}">10 分钟轻练</button>
            <button type="button" data-mode="quick_review" aria-pressed="${requestedMode === 'quick_review'}">15 分钟复习</button>
            <button type="button" data-mode="recovery" aria-pressed="${requestedMode === 'recovery'}">中断恢复</button>
          </div>

          ${
            plan.carriedOver
              ? `
                <div class="callout success">
                  <strong>承接上次续接点</strong>
                  <span>${escapeHtml(plan.carriedOver)}</span>
                </div>
              `
              : ''
          }

          <ul class="task-list">
            ${plan.tasks
              .map(
                (t) => `
                  <li class="task-item ${t.optional ? 'is-optional' : ''}">
                    <span>
                      ${t.optional ? '<span class="pill neutral" style="margin-right:.35rem;">可选加练</span>' : ''}
                      ${t.makeup ? '<span class="pill warn" style="margin-right:.35rem;">补闭环</span>' : ''}
                      ${escapeHtml(t.label)}
                    </span>
                    <span class="task-min">${t.minutes} 分钟</span>
                  </li>
                `
              )
              .join('')}
          </ul>

          ${
            plan.notes.length > 0
              ? `<p class="section-sub" style="margin:0;">${plan.notes.map(escapeHtml).join(' ')}</p>`
              : ''
          }

          ${
            activeEp && activeEp.splitMode === 'split' && activeEp.segments?.length
              ? `
                <div style="border-top:1px solid var(--skill-border);padding-top:.85rem;display:grid;gap:.55rem;">
                  <div class="record-head">
                    <strong style="font-size:.9rem;">当前篇拆段状态（阶段一两段都完成才计 1 篇）</strong>
                    <a class="btn sm" href="episodes.html">去勾选拆段</a>
                  </div>
                  <div class="segment-grid">
                    ${activeEp.segments
                      .map(
                        (seg) => `
                          <div class="segment-box ${seg.done ? 'is-done' : ''}">
                            <div class="record-head">
                              <strong>${escapeHtml(seg.label)}</strong>
                              <span class="pill ${seg.done ? 'success' : 'neutral'}">${seg.done ? '本段已过' : '推进中'}</span>
                            </div>
                            <span style="font-size:.8rem;color:var(--skill-muted);">
                              听写:${seg.dictationDone ? '✓' : '·'} · 查证:${seg.verifyDone ? '✓' : '·'} · 脱稿:${seg.offScriptDone ? '✓' : '·'} · 复述:${seg.retellDone ? '✓' : '·'}
                            </span>
                          </div>
                        `
                      )
                      .join('')}
                  </div>
                </div>
              `
              : ''
          }
        </div>

        <form class="panel" id="checkin-form">
          <div class="record-head">
            <h3>${existingForDate ? `更新 ${escapeHtml(selectedDate)} 打卡` : '记录今日打卡'}</h3>
            ${existingForDate ? '<span class="pill success">当日已有记录</span>' : '<span class="pill neutral">待打卡</span>'}
          </div>

          <div class="form-row">
            <label class="field">
              打卡日期
              <input type="date" name="date" id="ck-date" value="${escapeHtml(selectedDate)}" required>
            </label>
            <label class="field">
              训练模式
              <select name="mode" id="ck-mode">
                ${Object.values(CHECKIN_MODES)
                  .map(
                    (m) =>
                      `<option value="${m.id}" ${(formSource?.mode || plan.mode) === m.id ? 'selected' : ''}>${escapeHtml(m.label)}</option>`
                  )
                  .join('')}
              </select>
            </label>
          </div>

          <div class="form-row">
            <label class="field">
              篇号 / 标题
              <select name="episodeId" id="ck-episode">
                ${eng.episodes
                  .map(
                    (ep) =>
                      `<option value="${escapeHtml(ep.id)}" ${selectedEpId === ep.id ? 'selected' : ''}>${escapeHtml(ep.id)} · ${escapeHtml(ep.title)}</option>`
                  )
                  .join('')}
              </select>
            </label>
            <label class="field">
              实际时长（分钟）
              <input type="number" name="actualMinutes" id="ck-minutes" min="1" max="300" value="${escapeHtml(formSource?.actualMinutes ?? plan.totalMinutes)}" required>
              <small>10m 轻练与 15m 复习会自动单独标记</small>
            </label>
          </div>

          ${
            formEpisode?.splitMode === 'split' && formEpisode.segments?.length
              ? `
                <label class="field">
                  本次训练段（阶段一拆段）
                  <select name="segmentId">
                    <option value="">整集综合 / 未指定片段</option>
                    ${formEpisode.segments
                      .map(
                        (seg) =>
                          `<option value="${escapeHtml(seg.id)}" ${formSource?.segmentId === seg.id ? 'selected' : ''}>${escapeHtml(seg.label)}</option>`
                      )
                      .join('')}
                  </select>
                </label>
              `
              : ''
          }

          <div class="field">
            <span>今日执行任务（可多选）</span>
            <div class="check-pills">
              ${Object.entries(TASK_LABELS)
                .map(
                  ([tid, label]) => `
                    <label class="check-pill">
                      <input type="checkbox" name="tasks" value="${tid}" ${defaultTaskIds.includes(tid) ? 'checked' : ''}>
                      <span>${escapeHtml(label)}</span>
                    </label>
                  `
                )
                .join('')}
            </div>
          </div>

          <label class="field">
            今天卡在哪
            <textarea name="blocker" placeholder="例如：0:45–1:15 连读听不出，生词 3 个，跟读语速偏快">${escapeHtml(formSource?.blocker || '')}</textarea>
          </label>

          <label class="field">
            明天从哪继续（下次打卡自动置顶提示）
            <input type="text" name="nextStart" placeholder="例如：明天从 1:15 继续逐句听写，最后 5 分钟重听前段" value="${escapeHtml(formSource?.nextStart || '')}">
          </label>

          <label class="field">
            录音 / 听写稿链接或本地路径
            <input type="text" name="artifactLink" placeholder="例如：English/6ME/001_Title/recordings/shadow1.mp3" value="${escapeHtml(formSource?.artifactLink || '')}">
          </label>

          <div style="display:flex;flex-wrap:wrap;gap:.55rem;">
            <button type="submit" class="btn primary">保存今日打卡</button>
            ${
              existingForDate
                ? `<button type="button" class="btn danger" id="ck-delete-btn">删除当日打卡</button>`
                : ''
            }
          </div>
        </form>
      </div>
    </section>

    <section class="section-block" id="four-stage-guide" aria-labelledby="four-stage-heading">
      <div class="section-head">
        <div>
          <span class="section-kicker" lang="en">Step-by-Step Training Method</span>
          <h2 id="four-stage-heading">怎么练：${escapeHtml(FOUR_STAGE_METHOD.title)}</h2>
          <p class="section-sub">${escapeHtml(FOUR_STAGE_METHOD.adaptationNote)}</p>
        </div>
      </div>

      <div class="callout">
        <strong>核心原则（原文）</strong>
        <span>${escapeHtml(FOUR_STAGE_METHOD.corePrinciple)}</span>
      </div>

      <div class="method-grid">
        ${FOUR_STAGE_METHOD.steps
          .map(
            (step, idx) => `
              <article class="method-card ${idx === 3 ? 'is-key' : ''}">
                <div class="record-head">
                  <span class="pill ${idx === 3 ? 'primary' : 'blue'}">${escapeHtml(step.num)}</span>
                  <span class="pill neutral">${escapeHtml(step.rhythmMap)}</span>
                </div>
                <h3>${escapeHtml(step.title)}</h3>
                ${step.body.map((line) => `<p>${escapeHtml(line)}</p>`).join('')}
                ${step.warning ? `<div class="method-warning">${escapeHtml(step.warning)}</div>` : ''}
              </article>
            `
          )
          .join('')}
      </div>

      <div class="two-col equal">
        <article class="panel muted">
          <h3>真实实操感受与坚持后的变化</h3>
          ${FOUR_STAGE_METHOD.realExperience.intro
            .map((p) => `<p style="margin:0;font-size:.9rem;color:#34383e;">${escapeHtml(p)}</p>`)
            .join('')}
          <ul style="margin:0;padding-left:1.15rem;display:grid;gap:.35rem;font-size:.88rem;color:#171a20;">
            ${FOUR_STAGE_METHOD.realExperience.gains
              .map((g) => `<li><strong>${escapeHtml(g.area)}：</strong>${escapeHtml(g.text)}</li>`)
              .join('')}
          </ul>
        </article>
        <article class="panel muted">
          <h3>避坑提醒（3 条）</h3>
          <ol style="margin:0;padding-left:1.25rem;display:grid;gap:.55rem;font-size:.9rem;color:#34383e;">
            ${FOUR_STAGE_METHOD.pitfalls.map((p) => `<li>${escapeHtml(p)}</li>`).join('')}
          </ol>
        </article>
      </div>

      <div style="display:grid;gap:.65rem;">
        <div class="record-head">
          <strong style="font-size:.95rem;">原图备忘（点击任意截图可放大查看完整原图）</strong>
          <span style="font-size:.82rem;color:var(--skill-muted);">共 4 张实操图</span>
        </div>
        <div class="method-gallery">
          ${FOUR_STAGE_METHOD.screenshots
            .map(
              (shot) => `
                <figure class="method-shot">
                  <button type="button" class="method-shot-btn" data-zoom-src="${escapeHtml(shot.src)}" data-zoom-caption="${escapeHtml(shot.caption)}" aria-label="放大查看 ${escapeHtml(shot.caption)}">
                    <img src="${escapeHtml(shot.src)}" alt="${escapeHtml(shot.caption)}" loading="lazy">
                  </button>
                  <figcaption>${escapeHtml(shot.caption)}</figcaption>
                </figure>
              `
            )
            .join('')}
        </div>
      </div>

      <dialog class="lightbox-dialog" id="method-lightbox">
        <div style="display:grid;gap:.75rem;">
          <div class="record-head">
            <strong id="lightbox-caption" style="font-size:.92rem;"></strong>
            <button type="button" class="btn sm" id="lightbox-close">关闭</button>
          </div>
          <img id="lightbox-img" src="" alt="">
        </div>
      </dialog>
    </section>

    <section class="section-block" aria-labelledby="history-heading">
      <div class="section-head">
        <div>
          <span class="section-kicker" lang="en">Check-in History</span>
          <h2 id="history-heading">最近打卡记录（${eng.dailyCheckins.length} 条）</h2>
        </div>
      </div>

      ${
        eng.dailyCheckins.length === 0
          ? `<div class="empty-state">还没有打卡记录。完成今天 30 分钟（或 10 分钟轻练）后在上方保存第一条打卡。</div>`
          : `
            <div class="record-list">
              ${eng.dailyCheckins
                .slice(0, 14)
                .map((ck) => {
                  const modeMeta = CHECKIN_MODES[ck.mode] || CHECKIN_MODES.normal;
                  const ep = eng.episodes.find((e) => e.id === ck.episodeId);
                  return `
                    <article class="record-item">
                      <div class="record-head">
                        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:.45rem;">
                          <strong>${escapeHtml(ck.date)}</strong>
                          <span class="pill ${modeMeta.countsAsFull ? 'blue' : 'warn'}">${escapeHtml(modeMeta.shortLabel)} · ${ck.actualMinutes} 分钟</span>
                          ${ep ? `<span class="pill neutral">${escapeHtml(ep.id)}</span>` : ''}
                        </div>
                        <button type="button" class="btn sm" data-edit-date="${escapeHtml(ck.date)}">载入编辑</button>
                      </div>
                      <div style="font-size:.86rem;color:#34383e;">
                        <strong>任务：</strong>${(ck.tasks || []).map((t) => escapeHtml(TASK_LABELS[t] || t)).join(' / ') || '未勾选'}
                      </div>
                      ${ck.blocker ? `<div style="font-size:.86rem;color:var(--skill-muted);"><strong>卡点：</strong>${escapeHtml(ck.blocker)}</div>` : ''}
                      ${ck.nextStart ? `<div style="font-size:.86rem;color:var(--skill-blue);"><strong>明日续接：</strong>${escapeHtml(ck.nextStart)}</div>` : ''}
                      ${ck.artifactLink ? `<div style="font-size:.82rem;color:var(--skill-muted);"><strong>证据：</strong><code>${escapeHtml(ck.artifactLink)}</code></div>` : ''}
                    </article>
                  `;
                })
                .join('')}
            </div>
          `
      }
    </section>

    <section class="section-block" aria-labelledby="week1-heading">
      <details class="disclosure" ${checklistDone < eng.week1Checklist.length ? 'open' : ''}>
        <summary id="week1-heading">
          <span>第一周启动清单（9 步跑通流程）</span>
          <span style="font-weight:500;color:var(--skill-muted);font-size:.86rem;">已完成 ${checklistDone} / ${eng.week1Checklist.length}</span>
        </summary>
        <div class="disclosure-body">
          <div class="record-list">
            ${eng.week1Checklist
              .map(
                (item) => `
                  <label class="record-item" style="cursor:pointer;display:flex;align-items:flex-start;gap:.75rem;${item.done ? 'background:#f6fbf8;border-color:#9bc8b1;' : ''}">
                    <input type="checkbox" data-checklist-id="${escapeHtml(item.id)}" ${item.done ? 'checked' : ''} style="width:18px;height:18px;margin-top:.15rem;accent-color:#171a20;">
                    <div style="display:grid;gap:.18rem;">
                      <strong style="${item.done ? 'text-decoration:line-through;color:var(--skill-muted);' : ''}">第 ${item.step} 步：${escapeHtml(item.label)}</strong>
                      <span style="font-size:.82rem;color:var(--skill-muted);">${escapeHtml(item.why)}${item.doneAt ? ` · 完成于 ${escapeHtml(item.doneAt)}` : ''}</span>
                    </div>
                  </label>
                `
              )
              .join('')}
          </div>
        </div>
      </details>

      <details class="disclosure">
        <summary>
          <span>周一至周日融合节奏参考表</span>
          <span style="font-weight:500;color:var(--skill-muted);font-size:.86rem;">今日：${escapeHtml(DAY_RHYTHM[dow - 1].name)}</span>
        </summary>
        <div class="disclosure-body">
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr><th>星期</th><th>时段</th><th>重点</th><th>产出</th><th>弹性规则</th></tr>
              </thead>
              <tbody>
                ${DAY_RHYTHM.map(
                  (r) => `
                    <tr class="${r.day === dow ? 'is-today' : ''}">
                      <td><strong>${escapeHtml(r.name)}</strong></td>
                      <td>${escapeHtml(r.slot)}</td>
                      <td>${escapeHtml(r.focus)}</td>
                      <td>${escapeHtml(r.output)}</td>
                      <td>${escapeHtml(r.flex)}</td>
                    </tr>
                  `
                ).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </details>
    </section>
  `;

  root.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      requestedMode = btn.dataset.mode;
      editingDate = null;
      render();
    });
  });

  const dateInput = root.querySelector('#ck-date');
  dateInput?.addEventListener('change', () => {
    if (dateInput.value) {
      selectedDate = dateInput.value;
      editingDate = null;
      render();
    }
  });

  const modeSelect = root.querySelector('#ck-mode');
  const minInput = root.querySelector('#ck-minutes');
  modeSelect?.addEventListener('change', () => {
    const val = modeSelect.value;
    const meta = CHECKIN_MODES[val];
    if (meta && minInput) minInput.value = meta.defaultMinutes;
    requestedMode = val === 'saturday_combo' ? 'normal' : val;
    root.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.mode === requestedMode));
    });
  });

  const form = root.querySelector('#checkin-form');
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const tasks = fd.getAll('tasks');
    const payload = {
      date: fd.get('date'),
      episodeId: fd.get('episodeId'),
      segmentId: fd.get('segmentId') || null,
      mode: fd.get('mode'),
      tasks,
      actualMinutes: Number(fd.get('actualMinutes')),
      blocker: fd.get('blocker'),
      nextStart: fd.get('nextStart'),
      artifactLink: fd.get('artifactLink'),
    };
    state = upsertCheckin(state, payload);
    selectedDate = payload.date;
    editingDate = null;
    showToast(`已保存 ${payload.date} 打卡记录`);
    render();
  });

  root.querySelector('#ck-delete-btn')?.addEventListener('click', () => {
    if (!window.confirm(`确定删除 ${selectedDate} 的打卡记录吗？`)) return;
    state = deleteCheckin(state, selectedDate);
    editingDate = null;
    showToast(`已删除 ${selectedDate} 打卡`);
    render();
  });

  root.querySelectorAll('[data-edit-date]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedDate = btn.dataset.editDate;
      editingDate = btn.dataset.editDate;
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  root.querySelectorAll('[data-checklist-id]').forEach((box) => {
    box.addEventListener('change', () => {
      state = toggleChecklistItem(state, box.dataset.checklistId);
      render();
    });
  });

  const lightbox = root.querySelector('#method-lightbox');
  const lightboxImg = root.querySelector('#lightbox-img');
  const lightboxCap = root.querySelector('#lightbox-caption');
  root.querySelectorAll('[data-zoom-src]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!lightbox || !lightboxImg || !lightboxCap) return;
      lightboxImg.src = btn.dataset.zoomSrc;
      lightboxImg.alt = btn.dataset.zoomCaption || '';
      lightboxCap.textContent = btn.dataset.zoomCaption || '';
      lightbox.showModal();
    });
  });
  root.querySelector('#lightbox-close')?.addEventListener('click', () => lightbox?.close());
  lightbox?.addEventListener('click', (e) => {
    if (e.target === lightbox) lightbox.close();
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
