/* 模块 ①：技能总览（总系统层） */

import { SKILL_FIELD_META } from './skills-schema.js';
import { DAY_RHYTHM } from './skills-guides.js';
import { getCycleReminders, computeProgressionAdvice } from './skills-rules.js';
import { loadState, getTodayYMD, setMainSkill } from './skills-store.js';
import { mountSkillShell, escapeHtml, showToast } from './skills-ui.js';

let { state, error } = loadState();
let selectedGovernanceFilter = 'all';
let expandedBlueprintId = null;

function formatFieldValue(val) {
  if (Array.isArray(val)) {
    return `<ul style="margin:0;padding-left:1.1rem;display:grid;gap:.25rem;">${val
      .map((item) => `<li>${escapeHtml(item)}</li>`)
      .join('')}</ul>`;
  }
  return escapeHtml(val || '—');
}

function render() {
  const root = document.getElementById('overview-root');
  if (!root) return;

  const today = getTodayYMD();
  const { quarterCycle, skills, activeSkillId } = state.skillSystem;
  const eng = state.english;
  const reminders = getCycleReminders(eng.episodes, eng.settings, today);
  const advice = computeProgressionAdvice(eng.episodes, eng.weeklyReviews, eng.settings);
  const activeSkill = skills.find((s) => s.id === activeSkillId) || skills[0];
  const runningCount = skills.filter((s) => s.status === 'running').length;
  const fullCheckins = eng.dailyCheckins.filter((c) => c.mode !== 'light' && c.mode !== 'quick_review').length;

  const visibleSkills =
    selectedGovernanceFilter === 'all'
      ? skills
      : skills.filter((s) => s.id === selectedGovernanceFilter);

  root.innerHTML = `
    <section class="section-block" aria-labelledby="kpi-heading">
      <div class="section-head">
        <div>
          <span class="section-kicker" lang="en">Parent System Snapshot</span>
          <h2 id="kpi-heading">本轮技能总盘点</h2>
          <p class="section-sub">季度周期由总系统管理（${escapeHtml(quarterCycle.label)}）；英语年度目标单独计量，不混用分母。</p>
        </div>
        <div class="section-actions">
          <a class="btn primary" href="daily.html">进入英语精听精说（每日训练）</a>
          <a class="btn" href="../index.html#skills-heading">回到每周日历排期</a>
        </div>
      </div>

      <div class="kpi-grid">
        <article class="kpi-card">
          <span class="kpi-label">总系统季度周期</span>
          <strong class="kpi-value" style="font-size:1.15rem;">${escapeHtml(quarterCycle.label)}</strong>
          <span class="kpi-note">每季锁定 1 个主攻技能</span>
        </article>
        <article class="kpi-card">
          <span class="kpi-label">当前主攻子系统</span>
          <strong class="kpi-value" style="font-size:1.25rem;">${escapeHtml(activeSkill.name)}</strong>
          <span class="kpi-note">已落地子系统 ${runningCount} / ${skills.length}</span>
        </article>
        <article class="kpi-card">
          <span class="kpi-label">英语年度进度（独立分母）</span>
          <strong class="kpi-value">${reminders.completedCount} / ${eng.settings.annualTargetMin}–${eng.settings.annualTargetMax} 篇</strong>
          <span class="kpi-note">${escapeHtml(eng.settings.annualStartDate)} 起 · 第 ${Math.max(1, reminders.weekNo)} 周</span>
        </article>
        <article class="kpi-card">
          <span class="kpi-label">英语当前阶段与打卡</span>
          <strong class="kpi-value">阶段${eng.settings.stage === 1 ? '一' : '二'}${eng.settings.challengeMode ? ' · 挑战' : ''}</strong>
          <span class="kpi-note">完整训练 ${fullCheckins} 天 · 总打卡 ${eng.dailyCheckins.length} 次</span>
        </article>
      </div>
    </section>

    <section class="section-block" aria-labelledby="subsystems-heading">
      <div class="section-head">
        <div>
          <span class="section-kicker" lang="en">Parent → Child Subsystems</span>
          <h2 id="subsystems-heading">技能子系统目录</h2>
          <p class="section-sub">技能系统是总系统，每个具体技能作为独立子系统挂载在下方；规划中技能仅保留蓝图，不混入每日训练。</p>
        </div>
      </div>

      <div class="skill-grid">
        ${skills
          .map((skill) => {
            const isRunning = skill.status === 'running';
            const isPrimary = skill.id === activeSkillId;
            return `
              <article class="skill-card ${isRunning ? 'is-running' : ''}">
                <div class="skill-card-top">
                  <div>
                    <h3>${escapeHtml(skill.name)}</h3>
                    <p class="skill-card-sub">${escapeHtml(skill.subtitle)}</p>
                  </div>
                  <div style="display:flex;flex-wrap:wrap;gap:.35rem;justify-content:flex-end;">
                    <span class="pill ${isRunning ? 'running' : 'planning'}">${isRunning ? '运行中' : '规划中'}</span>
                    ${isPrimary ? '<span class="pill primary">本季主攻</span>' : ''}
                  </div>
                </div>

                <div class="skill-card-meta">
                  <div><strong>每日节奏：</strong>${escapeHtml(skill.dailyTask)}</div>
                  <div><strong>周目标：</strong>${escapeHtml(skill.weeklyTask)}</div>
                  ${
                    skill.id === 'english'
                      ? `<div><strong>当前信号：</strong>${escapeHtml(advice.summary)}</div>`
                      : `<div><strong>启用前提：</strong>本周英语闭环且应做复习完成后，或于后续季度正式立项。</div>`
                  }
                </div>

                <div class="skill-card-actions">
                  ${
                    skill.hasSubsystem
                      ? `
                        <a class="btn primary sm" href="daily.html">每日训练</a>
                        <a class="btn sm" href="episodes.html">篇目档案</a>
                        <a class="btn sm" href="review.html">复习复盘</a>
                        <a class="btn sm" href="progress.html">进度规范</a>
                      `
                      : `
                        <button type="button" class="btn sm" data-toggle-blueprint="${escapeHtml(skill.id)}">
                          ${expandedBlueprintId === skill.id ? '收起规划蓝图' : '查看 11 项规划蓝图'}
                        </button>
                      `
                  }
                  ${
                    !isPrimary && isRunning
                      ? `<button type="button" class="btn sm" data-set-primary="${escapeHtml(skill.id)}">设为主攻</button>`
                      : ''
                  }
                </div>
              </article>
            `;
          })
          .join('')}
      </div>

      ${
        expandedBlueprintId
          ? (() => {
              const bp = skills.find((s) => s.id === expandedBlueprintId);
              if (!bp) return '';
              return `
                <div class="panel muted" aria-live="polite">
                  <div class="record-head">
                    <h3>规划中子系统蓝图：${escapeHtml(bp.name)}</h3>
                    <button type="button" class="btn sm" data-toggle-blueprint="${escapeHtml(bp.id)}">关闭</button>
                  </div>
                  <p class="section-sub" style="margin:0;">该技能尚未立项为运行中子系统。未来启动时，只需把下面 11 个通用治理字段具体化，即可直接接入本套五模块模板。</p>
                  <div class="table-wrap">
                    <table class="data-table">
                      <tbody>
                        ${SKILL_FIELD_META.map(
                          (f) => `<tr><th style="width:9rem;">${escapeHtml(f.label)}</th><td>${formatFieldValue(bp[f.key])}</td></tr>`
                        ).join('')}
                      </tbody>
                    </table>
                  </div>
                </div>
              `;
            })()
          : ''
      }
    </section>

    <section class="section-block" aria-labelledby="rhythm-bridge-heading">
      <div class="section-head">
        <div>
          <span class="section-kicker" lang="en">Integrated Weekly Rhythm</span>
          <h2 id="rhythm-bridge-heading">整体节奏梳理（日历 × 英语精听精说）</h2>
          <p class="section-sub">融合每天 30 分钟精听精说基线与每周日历周六 08:00–09:30（90 分钟）技能块，不重复加量。</p>
        </div>
        <div class="section-actions">
          <a class="btn sm" href="daily.html">去今日打卡</a>
        </div>
      </div>

      <div class="callout">
        <strong>节奏融合规则</strong>
        <span>周一至周五各 30 分钟嵌入周中弹性块推进（未完成顺延承接，不机械跳步）；周六上午 08:00–09:30 的 90 分钟<strong>已包含</strong>当日 30 分钟背诵复述验收 + 60 分钟可选加练（录音回听、补缺、旧篇滚动复习）；周日 30 分钟缓冲并照做周复盘三问。10 分钟轻练与 15 分钟复习单独标记，不混算为完整训练。</span>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>星期</th>
              <th>与周历衔接时段</th>
              <th>核心任务（默认建议）</th>
              <th>预期产出</th>
              <th>弹性保护</th>
            </tr>
          </thead>
          <tbody>
            ${DAY_RHYTHM.map(
              (row) => `
                <tr>
                  <td><strong>${escapeHtml(row.name)}</strong></td>
                  <td>${escapeHtml(row.slot)}</td>
                  <td>${escapeHtml(row.focus)}</td>
                  <td>${escapeHtml(row.output)}</td>
                  <td>${escapeHtml(row.flex)}</td>
                </tr>
              `
            ).join('')}
          </tbody>
        </table>
      </div>
    </section>

    <section class="section-block" aria-labelledby="governance-heading">
      <div class="section-head">
        <div>
          <span class="section-kicker" lang="en">11 Universal Governance Fields</span>
          <h2 id="governance-heading">总系统 11 项通用治理字段</h2>
          <p class="section-sub">所有接入技能总系统的子系统均遵循同一套 11 项落地字段，保证后续扩展销售与 AI 子系统时结构一致。</p>
        </div>
        <div class="segmented" role="group" aria-label="按技能筛选治理字段">
          <button type="button" data-gov-filter="all" aria-pressed="${selectedGovernanceFilter === 'all'}">对比全部 3 项</button>
          ${skills
            .map(
              (s) =>
                `<button type="button" data-gov-filter="${escapeHtml(s.id)}" aria-pressed="${selectedGovernanceFilter === s.id}">${escapeHtml(s.name)}</button>`
            )
            .join('')}
        </div>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th style="width:8.5rem;">治理字段</th>
              ${visibleSkills
                .map(
                  (s) =>
                    `<th>${escapeHtml(s.name)} <span class="pill ${s.status === 'running' ? 'running' : 'planning'}" style="margin-left:.35rem;">${s.status === 'running' ? '运行中' : '规划中'}</span></th>`
                )
                .join('')}
            </tr>
          </thead>
          <tbody>
            ${SKILL_FIELD_META.map(
              (f) => `
                <tr>
                  <th>${escapeHtml(f.label)}</th>
                  ${visibleSkills.map((s) => `<td>${formatFieldValue(s[f.key])}</td>`).join('')}
                </tr>
              `
            ).join('')}
          </tbody>
        </table>
      </div>
    </section>

    <section class="section-block" aria-labelledby="boundary-heading">
      <div class="section-head">
        <div>
          <span class="section-kicker" lang="en">Workspace Ownership</span>
          <h2 id="boundary-heading">与周历主站、Notion 的分工边界</h2>
        </div>
      </div>
      <div class="two-col equal">
        <article class="panel muted">
          <h3>本技能系统（GitHub Pages）负责</h3>
          <p style="margin:0;color:var(--skill-muted);font-size:.9rem;">
            承载技能总系统治理、英语精听精说每日打卡、单集与拆段 4 条硬标准验收、每周复盘三问、每 4 篇滚动复习池排序、独立年度进度与升降档确认审计；全部数据保存在当前浏览器独立前缀 <code>raymond.skills.v1</code>，支持校验 JSON 备份导出与导入。
          </p>
        </article>
        <article class="panel muted">
          <h3>本地文件夹 / 每周日历 / Notion 负责</h3>
          <p style="margin:0;color:var(--skill-muted);font-size:.9rem;">
            B 站下载的音频、字幕文本与录音文件保存在本地 <code>English/6ME/NNN_Title/</code> 防失效；每周固定时段安排在<a href="../index.html">每周日历</a>调整；月度与季度跨主线总结继续在<a href="../monthly.html">月度复盘</a>与<a href="../quarterly.html">季度复盘</a>完成。
          </p>
        </article>
      </div>
    </section>
  `;

  root.querySelectorAll('[data-gov-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedGovernanceFilter = btn.dataset.govFilter;
      render();
    });
  });

  root.querySelectorAll('[data-toggle-blueprint]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.toggleBlueprint;
      expandedBlueprintId = expandedBlueprintId === id ? null : id;
      render();
    });
  });

  root.querySelectorAll('[data-set-primary]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state = setMainSkill(state, btn.dataset.setPrimary);
      showToast('已切换本季主攻技能');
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
