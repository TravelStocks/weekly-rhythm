/* 技能系统共享导航壳层（复用 weekly-rhythm 五胶囊样式 + 固定总/子系统从属上下文栏） */

import {
  canUndo,
  undoLastChange,
  exportBackupPayload,
  previewImportBackup,
  commitImportBackup,
} from './skills-store.js';

export const SKILL_NAV_LINKS = [
  { id: 'overview', url: 'index.html', label: '技能总览', scope: '总系统' },
  { id: 'daily', url: 'daily.html', label: '每日训练', scope: '英语子系统' },
  { id: 'episodes', url: 'episodes.html', label: '篇目档案', scope: '英语子系统' },
  { id: 'review', url: 'review.html', label: '复习复盘', scope: '英语子系统' },
  { id: 'progress', url: 'progress.html', label: '进度与规范', scope: '总/子联动' },
];

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

let toastTimer = null;
export function showToast(message) {
  let el = document.getElementById('skills-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'skills-toast';
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 3200);
}

export function downloadJson(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    showToast('已复制到剪贴板');
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast('已复制到剪贴板');
      return true;
    } catch {
      showToast('复制失败，请手动选中复制');
      return false;
    } finally {
      ta.remove();
    }
  }
}

export function mountSkillShell({ getState, onStateReplaced }) {
  const pageId = document.body.dataset.skillPage || 'overview';
  const currentMeta = SKILL_NAV_LINKS.find((item) => item.id === pageId) || SKILL_NAV_LINKS[0];
  const isParentOnly = pageId === 'overview';

  const navHtml = SKILL_NAV_LINKS.map(
    (item) =>
      `<a href="${item.url}" ${item.id === pageId ? 'aria-current="page"' : ''}>${item.label}</a>`
  ).join('');

  const headerHtml = `
    <a class="skip-link" href="#page-content">跳到主要内容</a>
    <header class="site-header">
      <a class="site-brand" href="../systems.html" aria-label="Raymond 系统总览">RAYMOND</a>
      <nav class="site-nav" aria-label="技能系统导航">${navHtml}</nav>
      <a class="module-original" href="../index.html">返回周历</a>
    </header>
    <div class="context-bar" aria-label="系统从属层级与快捷操作">
      <div class="context-bar-inner">
        <div class="context-crumb">
          <a href="../systems.html">Raymond 工作台</a>
          <span class="context-sep" aria-hidden="true">›</span>
          <a href="index.html">技能系统（总系统）</a>
          ${
            isParentOnly
              ? `<span class="context-badge is-parent">总系统治理层</span>`
              : `<span class="context-sep" aria-hidden="true">›</span>
                 <a href="daily.html">英语精听精说（子系统）</a>
                 <span class="context-badge">${escapeHtml(currentMeta.scope)}</span>`
          }
        </div>
        <div class="context-tools">
          <span class="context-status" id="skills-save-status" role="status">自动保存在当前浏览器</span>
          <button type="button" id="skills-undo-btn" disabled>撤销</button>
          <details class="utility-menu" id="skills-utility-menu">
            <summary>更多操作</summary>
            <div class="utility-content">
              <button type="button" id="skills-export-btn">导出 JSON 备份</button>
              <button type="button" id="skills-import-btn">导入 JSON 备份</button>
              <button type="button" id="skills-print-btn">打印 / 存为 PDF</button>
              <a href="../systems.html">前往系统总览</a>
              <a href="../index.html">前往每周日历</a>
            </div>
          </details>
          <input type="file" id="skills-import-file" accept="application/json,.json" hidden>
        </div>
      </div>
    </div>
  `;

  document.body.insertAdjacentHTML('afterbegin', headerHtml);

  const mainEl = document.querySelector('main');
  if (mainEl && !mainEl.id) mainEl.id = 'page-content';

  const undoBtn = document.getElementById('skills-undo-btn');
  const saveStatus = document.getElementById('skills-save-status');
  const exportBtn = document.getElementById('skills-export-btn');
  const importBtn = document.getElementById('skills-import-btn');
  const importFile = document.getElementById('skills-import-file');
  const printBtn = document.getElementById('skills-print-btn');

  const syncUndoButton = () => {
    if (undoBtn) undoBtn.disabled = !canUndo();
  };

  window.addEventListener('skills:saved', (e) => {
    syncUndoButton();
    if (saveStatus) {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      saveStatus.textContent = e.detail?.undone ? `已撤销（${hh}:${mm}）` : `已保存（${hh}:${mm}）`;
    }
  });

  undoBtn?.addEventListener('click', () => {
    const prev = undoLastChange();
    if (prev && onStateReplaced) {
      onStateReplaced(prev);
      showToast('已撤销上一步操作');
    }
    syncUndoButton();
  });

  exportBtn?.addEventListener('click', () => {
    const state = getState();
    const payload = exportBackupPayload(state);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadJson(payload, `raymond-skill-system-backup-${stamp}.json`);
    showToast('已导出技能系统 JSON 备份');
  });

  importBtn?.addEventListener('click', () => {
    importFile?.click();
  });

  importFile?.addEventListener('change', async () => {
    const file = importFile.files?.[0];
    importFile.value = '';
    if (!file) return;
    const text = await file.text();
    const current = getState();
    const preview = previewImportBackup(text, current);
    if (!preview.ok) {
      const firstErr = preview.errors?.[0]?.message || '文件格式无效';
      showToast(`导入拒绝：${firstErr}`);
      return;
    }
    const summary = `校验通过：将载入 ${preview.stats.episodes} 篇档案（已完成 ${preview.stats.completed} 篇）、${preview.stats.checkins} 条打卡、${preview.stats.weeklyReviews} 条周复盘。系统会先自动备份当前本地数据，确认导入吗？`;
    if (!window.confirm(summary)) return;
    if (preview.needsReductionConfirm) {
      const warnMsg = preview.warnings.find((w) => w.code === 'DATA_REDUCTION')?.message || '导入后已完成篇数将减少，请再次确认。';
      if (!window.confirm(`二次确认：${warnMsg}`)) return;
    }
    const result = commitImportBackup(preview, current);
    if (!result.ok) {
      showToast(result.error);
      return;
    }
    if (onStateReplaced) onStateReplaced(result.state);
    showToast('备份导入成功（旧数据已自动快照保护）');
  });

  printBtn?.addEventListener('click', () => window.print());

  document.addEventListener('click', (e) => {
    document.querySelectorAll('.utility-menu[open]').forEach((menu) => {
      if (!menu.contains(e.target)) menu.open = false;
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.utility-menu[open]').forEach((menu) => {
        menu.open = false;
      });
    }
  });

  syncUndoButton();
}
