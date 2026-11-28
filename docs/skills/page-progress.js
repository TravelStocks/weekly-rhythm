/* 模块 ⑤：进度与规范（上半区：英语子系统独立年度进度与升降档确认；下半区：总系统/英语规范、本地脚本、排障与备份） */

import {
  STAGE_ROADMAP,
  BILIBILI_GUIDE,
  FAQ_ITEMS,
  buildFolderCommands,
} from './skills-guides.js';
import {
  getCycleReminders,
  computeProgressionAdvice,
} from './skills-rules.js';
import {
  loadState,
  getTodayYMD,
  updateEnglishSettings,
  applyProgressionConfirmation,
  exportBackupPayload,
  resetAllData,
} from './skills-store.js';
import {
  mountSkillShell,
  escapeHtml,
  showToast,
  copyText,
  downloadJson,
} from './skills-ui.js';

let { state, error } = loadState();
let folderSeq = Math.max(1, state.english.episodes.length);
let folderTitle = state.english.episodes[state.english.episodes.length - 1]?.title || 'How_to_sleep_better';
let folderSplit = state.english.settings.stage === 1;

function render() {
  const root = document.getElementById('progress-root');
  if (!root) return;

  const today = getTodayYMD();
  const eng = state.english;
  const reminders = getCycleReminders(eng.episodes, eng.settings, today);
  const advice = computeProgressionAdvice(eng.episodes, eng.weeklyReviews, eng.settings);
  const cmds = buildFolderCommands({
    seq: folderSeq,
    title: folderTitle,
    root: eng.settings.folderRoot,
    split: folderSplit,
  });

  const stage1Done = eng.episodes.filter((e) => e.status === 'completed' && e.stage === 1).length;
  const stage2Done = eng.episodes.filter((e) => e.status === 'completed' && e.stage === 2).length;

  root.innerHTML = `
    <section class="section-block" aria-labelledby="eng-progress-heading">
      <div class="section-head">
        <div>
          <span class="section-kicker" lang="en">English Subsystem · Annual Progress</span>
          <h2 id="eng-progress-heading">英语年度目标与阶段路线</h2>
          <p class="section-sub">英语年度周期（${escapeHtml(eng.settings.annualStartDate)} 至 ${escapeHtml(eng.settings.annualEndDate)}）独立于总系统季度周期，统一按完整闭环单集计数。</p>
        </div>
      </div>

      <div class="kpi-grid">
        <article class="kpi-card">
          <span class="kpi-label">年度已完成（目标 ${eng.settings.annualTargetMin}–${eng.settings.annualTargetMax} 篇）</span>
          <strong class="kpi-value">${reminders.completedCount} 篇</strong>
          <div class="progress-track"><div class="progress-fill green" style="width:${reminders.annual.episodeProgressPct}%;"></div></div>
          <span class="kpi-note">达成下限 ${reminders.annual.episodeProgressPct}% · 时间进度 ${reminders.annual.timeProgressPct}%</span>
        </article>
        <article class="kpi-card">
          <span class="kpi-label">当前阶段与连胜</span>
          <strong class="kpi-value">阶段${eng.settings.stage === 1 ? '一' : '二'}${eng.settings.challengeMode ? ' + 挑战' : ''}</strong>
          <span class="kpi-note">连续达标 ${advice.counters.passStreak} 篇 · 阶段二轻松 ${advice.counters.easyStreak} 篇</span>
        </article>
        <article class="kpi-card">
          <span class="kpi-label">阶段分布（完整单集）</span>
          <strong class="kpi-value">${stage1Done} / ${stage2Done}</strong>
          <span class="kpi-note">阶段一 ${stage1Done} 篇（建议 8–12）· 阶段二 ${stage2Done} 篇（建议 20–30）</span>
        </article>
        <article class="kpi-card">
          <span class="kpi-label">缓冲周与风险监控</span>
          <strong class="kpi-value">第 ${Math.max(1, reminders.weekNo)} 周</strong>
          <span class="kpi-note">连续脱稿失败 ${advice.counters.shadowFailStreak} 篇 · 连续未闭环 ${advice.counters.noCloseWeeks} 周</span>
        </article>
      </div>

      <div class="skill-grid">
        ${STAGE_ROADMAP.map((item) => {
          const active =
            (item.stage === 1 && eng.settings.stage === 1) ||
            (item.stage === 2 && eng.settings.stage === 2 && !eng.settings.challengeMode) ||
            (item.stage === 'challenge' && eng.settings.challengeMode);
          return `
            <article class="skill-card ${active ? 'is-running' : ''}">
              <div class="skill-card-top">
                <h3>${escapeHtml(item.name)}</h3>
                <span class="pill ${active ? 'primary' : 'neutral'}">${active ? '当前所处' : '路线档位'}</span>
              </div>
              <div class="skill-card-meta">
                <div><strong>材料时长：</strong>${escapeHtml(item.duration)}</div>
                <div><strong>建议篇数：</strong>${escapeHtml(item.targetEpisodes)}</div>
                <div><strong>升级条件：</strong>${escapeHtml(item.upgradeRule)}</div>
              </div>
            </article>
          `;
        }).join('')}
      </div>

      <div>
        <h3 style="margin:0 0 .7rem;font-size:1.02rem;">4 大核心里程碑</h3>
        <div class="milestone-grid">
          ${reminders.milestones
            .map(
              (m) => `
                <article class="milestone-card ${m.reached ? 'is-reached' : ''}">
                  <div class="record-head">
                    <strong>${escapeHtml(m.title)}</strong>
                    <span class="pill ${m.reached ? 'success' : 'neutral'}">${m.reached ? '已达成' : `还差 ${m.remaining} 篇`}</span>
                  </div>
                  <span style="font-size:.82rem;color:var(--skill-muted);">${escapeHtml(m.desc)}</span>
                </article>
              `
            )
            .join('')}
        </div>
      </div>
    </section>

    <section class="section-block" aria-labelledby="progression-heading">
      <div class="section-head">
        <div>
          <span class="section-kicker" lang="en">Progression Signal &amp; User Confirmation</span>
          <h2 id="progression-heading">升降档规则信号与确认审计</h2>
          <p class="section-sub">系统只自动计算信号并强提示，绝不擅自修改阶段或历史成绩；每次切换需你确认并记录原因。</p>
        </div>
      </div>

      <div class="two-col">
        <div class="panel">
          <h3>实时规则信号</h3>
          ${
            advice.signals.length === 0
              ? `<div class="callout success"><strong>状态平稳</strong><span>${escapeHtml(advice.summary)}</span></div>`
              : advice.signals
                  .map(
                    (sig) => `
                      <div class="callout ${sig.severity === 'alert' ? 'alert' : sig.severity === 'warn' ? 'warn' : 'success'}">
                        <strong>${escapeHtml(sig.title)}</strong>
                        <span>${escapeHtml(sig.detail)}</span>
                      </div>
                    `
                  )
                  .join('')
          }

          <form class="form-grid" id="progression-confirm-form" style="border-top:1px solid var(--skill-border);padding-top:.85rem;">
            <strong style="font-size:.9rem;">手动确认阶段变更（写入审计日志）</strong>
            <div class="form-row">
              <label class="field">
                确认动作
                <select name="actionType">
                  <option value="upgrade" ${advice.decision === 'upgrade' ? 'selected' : ''}>确认升级至阶段二（完整 6 分钟单集）</option>
                  <option value="downgrade" ${advice.decision === 'downgrade' ? 'selected' : ''}>确认回退至阶段一 / 拆段稳固</option>
                  <option value="enable_challenge" ${advice.challengeUnlocked ? 'selected' : ''}>开启 8–10 分钟可选挑战</option>
                  <option value="disable_challenge">关闭可选挑战，回到 6 分钟单集</option>
                </select>
              </label>
              <label class="field">
                确认原因（必填，留痕备查）
                <input type="text" name="reason" required placeholder="例如：连续 3 篇达标且不吃力，正式升入阶段二">
              </label>
            </div>
            <div>
              <button type="submit" class="btn primary sm">确认执行并记录日志</button>
            </div>
          </form>
        </div>

        <div class="panel">
          <h3>独立年度周期配置与变更日志</h3>
          <form class="form-grid" id="annual-settings-form">
            <div class="form-row">
              <label class="field">
                英语年度开始日
                <input type="date" name="annualStartDate" value="${escapeHtml(eng.settings.annualStartDate)}" required>
              </label>
              <label class="field">
                英语年度截止日
                <input type="date" name="annualEndDate" value="${escapeHtml(eng.settings.annualEndDate)}" required>
              </label>
            </div>
            <div class="form-row">
              <label class="field">
                年度目标下限（篇）
                <input type="number" name="annualTargetMin" min="10" max="100" value="${eng.settings.annualTargetMin}" required>
              </label>
              <label class="field">
                本地材料根目录
                <input type="text" name="folderRoot" value="${escapeHtml(eng.settings.folderRoot)}" required>
              </label>
            </div>
            <div>
              <button type="submit" class="btn sm">保存年度配置</button>
            </div>
          </form>

          <div style="border-top:1px solid var(--skill-border);padding-top:.85rem;display:grid;gap:.5rem;">
            <strong style="font-size:.9rem;">阶段变更审计日志（${eng.progressionLog.length} 条）</strong>
            ${
              eng.progressionLog.length === 0
                ? `<span style="font-size:.84rem;color:var(--skill-muted);">暂无阶段切换记录。</span>`
                : eng.progressionLog
                    .slice(0, 6)
                    .map(
                      (log) => `
                        <div class="record-item" style="padding:.65rem .8rem;">
                          <div class="record-head">
                            <strong>${escapeHtml(log.date)} · ${escapeHtml(log.actionType)}</strong>
                            <span class="pill neutral">阶段 ${log.fromStage} → ${log.toStage}</span>
                          </div>
                          <span style="font-size:.82rem;color:var(--skill-muted);">${escapeHtml(log.reason)}</span>
                        </div>
                      `
                    )
                    .join('')
            }
          </div>
        </div>
      </div>
    </section>

    <section class="section-block" aria-labelledby="playbook-heading">
      <div class="section-head">
        <div>
          <span class="section-kicker" lang="en">Bilibili Sourcing &amp; Local Archive Playbook</span>
          <h2 id="playbook-heading">B 站选材守则与本地材料库生成器</h2>
          <p class="section-sub">先收藏 2–3 个稳定合集为主库，每篇音频、字幕与录音落到本地，避免原视频下架打断节奏。</p>
        </div>
      </div>

      <div class="two-col equal">
        <div class="panel">
          <h3>B 站搜索关键词与选材标准</h3>
          <div style="display:flex;flex-wrap:wrap;gap:.45rem;">
            ${BILIBILI_GUIDE.keywords
              .map(
                (kw) =>
                  `<button type="button" class="btn sm" data-copy-kw="${escapeHtml(kw)}">复制：${escapeHtml(kw)}</button>`
              )
              .join('')}
          </div>
          <ul style="margin:0;padding-left:1.15rem;display:grid;gap:.35rem;font-size:.88rem;color:#34383e;">
            ${BILIBILI_GUIDE.selection.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}
          </ul>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>环节</th><th>B 站使用守则</th></tr></thead>
              <tbody>
                ${BILIBILI_GUIDE.usage
                  .map((u) => `<tr><th>${escapeHtml(u.step)}</th><td>${escapeHtml(u.rule)}</td></tr>`)
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="panel">
          <h3>一键生成本地目录命令（${escapeHtml(cmds.folder)}/）</h3>
          <div class="form-row three">
            <label class="field">
              篇号
              <input type="number" id="gen-seq" min="1" value="${folderSeq}">
            </label>
            <label class="field">
              单集短标题
              <input type="text" id="gen-title" value="${escapeHtml(folderTitle)}">
            </label>
            <label class="field">
              阶段拆段
              <select id="gen-split">
                <option value="true" ${folderSplit ? 'selected' : ''}>拆 0:00-3:00 / 3:00-6:00</option>
                <option value="false" ${!folderSplit ? 'selected' : ''}>整集 0:00-6:00</option>
              </select>
            </label>
          </div>

          <div style="display:grid;gap:.45rem;">
            <div class="record-head">
              <strong style="font-size:.85rem;">Windows PowerShell 命令</strong>
              <button type="button" class="btn sm" id="copy-ps-btn">复制 PowerShell</button>
            </div>
            <pre class="code-block">${escapeHtml(cmds.powershell)}</pre>
          </div>

          <div style="display:grid;gap:.45rem;">
            <div class="record-head">
              <strong style="font-size:.85rem;">macOS / Linux Bash 命令</strong>
              <button type="button" class="btn sm" id="copy-bash-btn">复制 Bash</button>
            </div>
            <pre class="code-block">${escapeHtml(cmds.bash)}</pre>
          </div>

          <ul style="margin:0;padding-left:1.15rem;display:grid;gap:.25rem;font-size:.83rem;color:var(--skill-muted);">
            ${BILIBILI_GUIDE.folderFiles
              .map((f) => `<li><code>${escapeHtml(f.name)}</code> — ${escapeHtml(f.role)}</li>`)
              .join('')}
          </ul>
        </div>
      </div>
    </section>

    <section class="section-block" aria-labelledby="faq-heading">
      <div class="section-head">
        <div>
          <span class="section-kicker" lang="en">Troubleshooting &amp; Backup</span>
          <h2 id="faq-heading">常见问题处理与数据安全</h2>
        </div>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th style="width:12rem;">遇到的问题</th><th>标准处理方式</th></tr></thead>
          <tbody>
            ${FAQ_ITEMS.map((item) => `<tr><th>${escapeHtml(item.problem)}</th><td>${escapeHtml(item.action)}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>

      <div class="panel muted">
        <div class="record-head">
          <div>
            <h3>本地数据备份与安全重置</h3>
            <p class="section-sub" style="margin:.2rem 0 0;">数据独立保存在 <code>raymond.skills.v1.state</code>，导出 JSON 带 <code>schemaVersion</code> 与 <code>skillId</code>，导入前自动校验 14 条规则并先快照旧数据。</p>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:.5rem;">
            <button type="button" class="btn primary sm" id="page-export-btn">导出 JSON 备份</button>
            <button type="button" class="btn sm" id="page-import-btn">校验并导入备份</button>
            <button type="button" class="btn sm danger" id="page-reset-btn">恢复初始空白模板</button>
          </div>
        </div>
      </div>
    </section>
  `;

  root.querySelector('#progression-confirm-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const actionType = fd.get('actionType');
    const toStage = actionType === 'upgrade' ? 2 : actionType === 'downgrade' ? 1 : state.english.settings.stage;
    state = applyProgressionConfirmation(state, {
      actionType,
      toStage,
      reason: fd.get('reason'),
      signalCode: advice.signals[0]?.code || 'MANUAL',
    });
    showToast('已确认阶段变更并写入审计日志');
    render();
  });

  root.querySelector('#annual-settings-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    state = updateEnglishSettings(state, {
      annualStartDate: fd.get('annualStartDate'),
      annualEndDate: fd.get('annualEndDate'),
      annualTargetMin: Math.max(10, Number(fd.get('annualTargetMin')) || 30),
      folderRoot: String(fd.get('folderRoot') || 'English/6ME').trim(),
    });
    showToast('已保存英语年度周期配置');
    render();
  });

  root.querySelectorAll('[data-copy-kw]').forEach((btn) => {
    btn.addEventListener('click', () => copyText(btn.dataset.copyKw));
  });

  const syncGen = () => {
    folderSeq = Math.max(1, Number(root.querySelector('#gen-seq')?.value) || 1);
    folderTitle = root.querySelector('#gen-title')?.value || 'Title';
    folderSplit = root.querySelector('#gen-split')?.value === 'true';
    render();
  };
  root.querySelector('#gen-seq')?.addEventListener('change', syncGen);
  root.querySelector('#gen-title')?.addEventListener('change', syncGen);
  root.querySelector('#gen-split')?.addEventListener('change', syncGen);

  root.querySelector('#copy-ps-btn')?.addEventListener('click', () => copyText(cmds.powershell));
  root.querySelector('#copy-bash-btn')?.addEventListener('click', () => copyText(cmds.bash));

  root.querySelector('#page-export-btn')?.addEventListener('click', () => {
    const payload = exportBackupPayload(state);
    downloadJson(payload, `raymond-skill-system-backup-${getTodayYMD()}.json`);
    showToast('已导出技能系统 JSON 备份');
  });

  root.querySelector('#page-import-btn')?.addEventListener('click', () => {
    document.getElementById('skills-import-file')?.click();
  });

  root.querySelector('#page-reset-btn')?.addEventListener('click', () => {
    if (!window.confirm('确定恢复到初始空白模板吗？恢复后可通过顶栏「撤销」找回。')) return;
    state = resetAllData(state);
    showToast('已恢复初始模板（可点撤销找回）');
    render();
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
