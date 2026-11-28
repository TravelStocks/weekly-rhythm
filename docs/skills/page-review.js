/* 模块 ④：复习复盘（英语精听精说子系统：周复盘三问 + 每 4 篇滚动复习池） */

import {
  WEEKLY_REVIEW_QUESTIONS,
  WEEKLY_DECISION_LABELS,
} from './skills-guides.js';
import {
  rankReviewPool,
  getCycleReminders,
  evaluateEpisode,
} from './skills-rules.js';
import {
  loadState,
  getTodayYMD,
  upsertWeeklyReview,
  addReviewLog,
} from './skills-store.js';
import { mountSkillShell, escapeHtml, showToast } from './skills-ui.js';

let { state, error } = loadState();
let editingWeekNo = null;
let reviewingEpisodeId = null;

function render() {
  const root = document.getElementById('review-root');
  if (!root) return;

  const today = getTodayYMD();
  const eng = state.english;
  const reminders = getCycleReminders(eng.episodes, eng.settings, today);
  const rankedPool = rankReviewPool(eng.episodes, today);
  const activeEp = eng.episodes.find((e) => e.status === 'active') || eng.episodes[0] || null;

  const defaultWeekNo = editingWeekNo ?? Math.max(1, reminders.weekNo);
  const existingReview = eng.weeklyReviews.find((r) => r.weekNo === defaultWeekNo) || null;
  const epPassedDefault = activeEp ? evaluateEpisode(activeEp).passed : false;

  root.innerHTML = `
    <section class="section-block" aria-labelledby="cycle-banner-heading">
      <div class="section-head">
        <div>
          <span class="section-kicker" lang="en">Weekly Review &amp; Rolling Pool</span>
          <h2 id="cycle-banner-heading">复盘与滚动复习节奏</h2>
          <p class="section-sub">周日不学新材料：未闭环先补缺，已闭环清复习池；无论是否闭环都照做周复盘三问。</p>
        </div>
      </div>

      ${
        reminders.every4.due
          ? `
            <div class="callout warn">
              <strong>每 4 篇滚动复习已触发（第 ${reminders.every4.batchEnd} 篇批次）</strong>
              <span>当前批次还有 ${reminders.every4.remaining} 篇尚未复习。请把右侧复习池前 4 篇各听一遍、跟一遍、复述 30 秒。</span>
            </div>
          `
          : `
            <div class="callout">
              <strong>滚动复习节奏</strong>
              <span>已完成 ${reminders.completedCount} 篇，下一轮每 4 篇滚动复习触发点：第 ${reminders.every4.nextDueAtCount} 篇；下一次每 12 周缓冲复习周：第 ${reminders.bufferWeek.nextBufferWeekNo} 周。</span>
            </div>
          `
      }

      ${
        reminders.bufferWeek.isBufferWeek
          ? `
            <div class="callout alert">
              <strong>当前正处于第 ${reminders.bufferWeek.currentWeekNo} 周缓冲复习周</strong>
              <span>本周不学新篇，全部 30 分钟训练时间集中清空右侧复习池。</span>
            </div>
          `
          : ''
      }

      <div class="two-col">
        <form class="panel" id="weekly-review-form">
          <div class="record-head">
            <h3>${existingReview ? `编辑第 ${defaultWeekNo} 周复盘` : `填写第 ${defaultWeekNo} 周复盘三问`}</h3>
            <span class="pill blue">周日必做 · 未闭环也照做</span>
          </div>

          <div class="form-row three">
            <label class="field">
              周次（第几周）
              <input type="number" name="weekNo" min="1" max="104" value="${defaultWeekNo}" required>
            </label>
            <label class="field">
              本周实际学了几天
              <input type="number" name="studiedDays" min="0" max="7" value="${existingReview?.studiedDays ?? Math.min(7, eng.dailyCheckins.length)}" required>
            </label>
            <label class="field">
              复盘日期
              <input type="date" name="date" value="${escapeHtml(existingReview?.date || today)}" required>
            </label>
          </div>

          <div class="form-row">
            <label class="field">
              本周主攻篇目
              <select name="episodeId">
                ${eng.episodes
                  .map(
                    (ep) =>
                      `<option value="${escapeHtml(ep.id)}" ${(existingReview?.episodeId || activeEp?.id) === ep.id ? 'selected' : ''}>${escapeHtml(ep.id)} · ${escapeHtml(ep.title)}</option>`
                  )
                  .join('')}
              </select>
            </label>
            <label class="field">
              这篇达到 4 条完成标准了吗？
              <select name="meetsCompletion">
                <option value="true" ${(existingReview ? existingReview.meetsCompletion : epPassedDefault) ? 'selected' : ''}>已达标（完成整集闭环）</option>
                <option value="false" ${!(existingReview ? existingReview.meetsCompletion : epPassedDefault) ? 'selected' : ''}>未达标（留篇或待补跟读/复述）</option>
              </select>
            </label>
          </div>

          <label class="field">
            下周执行决策（对应周复盘第 3 问）
            <select name="decision">
              ${Object.entries(WEEKLY_DECISION_LABELS)
                .map(
                  ([key, label]) =>
                    `<option value="${key}" ${(existingReview?.decision || (epPassedDefault ? 'new_same_stage' : 'keep')) === key ? 'selected' : ''}>${escapeHtml(label)}</option>`
                )
                .join('')}
            </select>
          </label>

          ${WEEKLY_REVIEW_QUESTIONS.map(
            (q) => `
              <label class="field">
                ${escapeHtml(q.title)}
                <textarea name="${q.id}" placeholder="${escapeHtml(q.placeholder)}">${escapeHtml(existingReview?.answers?.[q.id] || '')}</textarea>
              </label>
            `
          ).join('')}

          <div style="display:flex;gap:.55rem;">
            <button type="submit" class="btn primary">保存本周复盘</button>
            ${editingWeekNo ? '<button type="button" class="btn" id="cancel-edit-wr">返回当前周</button>' : ''}
          </div>
        </form>

        <div class="panel">
          <div class="record-head">
            <div>
              <h3>滚动复习池（共 ${rankedPool.length} 篇已闭环）</h3>
              <p class="section-sub" style="margin:.18rem 0 0;">优先级：未复习 / 复述弱 › 卡点多 › 距上次久（每次聚焦前 4 篇，每篇复述 30 秒）</p>
            </div>
          </div>

          ${
            rankedPool.length === 0
              ? `<div class="empty-state">尚未有已闭环篇目进入复习池。在「篇目档案」完成整集 4 条硬标准并标记闭环后，篇目会自动进入此处并按优先级排序。</div>`
              : `
                <div class="record-list">
                  ${rankedPool
                    .map(
                      (item, idx) => `
                        <article class="record-item" style="${idx < 4 ? 'border-color:var(--skill-blue);' : ''}">
                          <div class="record-head">
                            <div style="display:flex;flex-wrap:wrap;align-items:center;gap:.4rem;">
                              <span class="pill ${idx < 4 ? 'primary' : 'neutral'}">#${idx + 1}</span>
                              <strong>${escapeHtml(item.episodeId)}</strong>
                              <span class="pill ${item.tier === 3 ? 'alert' : item.tier === 2 ? 'warn' : 'success'}">${escapeHtml(item.reasonLabel)}</span>
                            </div>
                            <button type="button" class="btn sm" data-open-review="${escapeHtml(item.episodeId)}">
                              ${reviewingEpisodeId === item.episodeId ? '收起' : '登记复习'}
                            </button>
                          </div>
                          <div style="font-size:.9rem;font-weight:600;">${escapeHtml(item.title)}</div>
                          <div style="font-size:.82rem;color:var(--skill-muted);">
                            卡点 ${item.blockers} 处 · 已复习 ${item.reviewCount} 次 · 距上次 ${item.daysSince} 天${item.retellScore ? ` · 复述 ${item.retellScore}/5` : ''}
                          </div>
                          ${
                            reviewingEpisodeId === item.episodeId
                              ? `
                                <form class="form-grid" data-review-log-form="${escapeHtml(item.episodeId)}" style="border-top:1px solid var(--skill-border);padding-top:.75rem;margin-top:.35rem;">
                                  <div class="form-row">
                                    <label class="field">
                                      复述自评（1=很弱 5=流利）
                                      <select name="retellScore">
                                        <option value="1">1 分 · 卡壳严重（保持高优先）</option>
                                        <option value="2">2 分 · 复述偏弱（保持高优先）</option>
                                        <option value="3" selected>3 分 · 基本达意</option>
                                        <option value="4">4 分 · 较流利</option>
                                        <option value="5">5 分 · 脱口而出</option>
                                      </select>
                                    </label>
                                    <label class="field">
                                      复述时长（秒，建议 ≥30 秒）
                                      <input type="number" name="durationSec" value="30" min="10" max="300">
                                    </label>
                                  </div>
                                  <label class="field">
                                    本次复习备注（听一遍 + 跟一遍 + 复述 30 秒）
                                    <input type="text" name="note" placeholder="记录仍容易忘的表达或连读">
                                  </label>
                                  <button type="submit" class="btn primary sm">确认完成本篇滚动复习</button>
                                </form>
                              `
                              : ''
                          }
                        </article>
                      `
                    )
                    .join('')}
                </div>
              `
          }
        </div>
      </div>
    </section>

    <section class="section-block" aria-labelledby="wr-history-heading">
      <div class="two-col equal">
        <div class="panel">
          <h3 id="wr-history-heading">历史周复盘（${eng.weeklyReviews.length} 周）</h3>
          ${
            eng.weeklyReviews.length === 0
              ? `<div class="empty-state">暂无历史周复盘。本周日提交你的第一次复盘三问。</div>`
              : `
                <div class="record-list">
                  ${eng.weeklyReviews
                    .map(
                      (wr) => `
                        <article class="record-item">
                          <div class="record-head">
                            <div style="display:flex;flex-wrap:wrap;gap:.4rem;align-items:center;">
                              <strong>第 ${wr.weekNo} 周</strong>
                              <span class="pill ${wr.meetsCompletion ? 'success' : 'warn'}">${wr.meetsCompletion ? '已闭环' : '未闭环'}</span>
                              <span class="pill neutral">实学 ${wr.studiedDays} 天</span>
                            </div>
                            <button type="button" class="btn sm" data-edit-wr="${wr.weekNo}">编辑</button>
                          </div>
                          <div style="font-size:.84rem;color:var(--skill-blue);"><strong>下周决策：</strong>${escapeHtml(WEEKLY_DECISION_LABELS[wr.decision] || wr.decision)}</div>
                          ${wr.answers?.q2 ? `<div style="font-size:.84rem;color:var(--skill-muted);"><strong>标准复盘：</strong>${escapeHtml(wr.answers.q2)}</div>` : ''}
                          ${wr.answers?.q3 ? `<div style="font-size:.84rem;color:var(--skill-muted);"><strong>下周安排：</strong>${escapeHtml(wr.answers.q3)}</div>` : ''}
                        </article>
                      `
                    )
                    .join('')}
                </div>
              `
          }
        </div>

        <div class="panel">
          <h3>最近滚动复习日志（${eng.reviewLogs.length} 条）</h3>
          ${
            eng.reviewLogs.length === 0
              ? `<div class="empty-state">暂无滚动复习日志。在上方复习池点击「登记复习」留痕。</div>`
              : `
                <div class="record-list">
                  ${eng.reviewLogs
                    .slice(0, 12)
                    .map(
                      (log) => `
                        <article class="record-item">
                          <div class="record-head">
                            <strong>${escapeHtml(log.date)} · ${escapeHtml(log.episodeId)}</strong>
                            <span class="pill ${log.retellScore <= 2 ? 'warn' : 'success'}">复述 ${log.retellScore}/5 · ${log.durationSec}s</span>
                          </div>
                          ${log.note ? `<div style="font-size:.84rem;color:var(--skill-muted);">${escapeHtml(log.note)}</div>` : ''}
                        </article>
                      `
                    )
                    .join('')}
                </div>
              `
          }
        </div>
      </div>
    </section>
  `;

  root.querySelector('#weekly-review-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    state = upsertWeeklyReview(state, {
      weekNo: Number(fd.get('weekNo')),
      date: fd.get('date'),
      episodeId: fd.get('episodeId'),
      studiedDays: Number(fd.get('studiedDays')),
      meetsCompletion: fd.get('meetsCompletion') === 'true',
      decision: fd.get('decision'),
      answers: {
        q1: fd.get('q1'),
        q2: fd.get('q2'),
        q3: fd.get('q3'),
      },
    });
    editingWeekNo = null;
    showToast(`已保存第 ${fd.get('weekNo')} 周复盘`);
    render();
  });

  root.querySelector('#cancel-edit-wr')?.addEventListener('click', () => {
    editingWeekNo = null;
    render();
  });

  root.querySelectorAll('[data-edit-wr]').forEach((btn) => {
    btn.addEventListener('click', () => {
      editingWeekNo = Number(btn.dataset.editWr);
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  root.querySelectorAll('[data-open-review]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.openReview;
      reviewingEpisodeId = reviewingEpisodeId === id ? null : id;
      render();
    });
  });

  root.querySelectorAll('[data-review-log-form]').forEach((form) => {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const epId = form.dataset.reviewLogForm;
      const fd = new FormData(form);
      state = addReviewLog(state, {
        episodeId: epId,
        date: getTodayYMD(),
        retellScore: Number(fd.get('retellScore')),
        durationSec: Number(fd.get('durationSec')),
        note: fd.get('note'),
      });
      reviewingEpisodeId = null;
      showToast(`已登记 ${epId} 滚动复习并重新计算复习池优先级`);
      render();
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
