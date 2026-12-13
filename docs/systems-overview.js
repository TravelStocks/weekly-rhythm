const filters = document.querySelector('.filters');
const rows = Array.from(document.querySelectorAll('.directory-row'));
const status = document.querySelector('#filter-status');

filters.hidden = false;
filters.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-filter]');
  if (!button) return;
  const platform = button.dataset.filter;
  for (const option of filters.querySelectorAll('button')) {
    option.setAttribute('aria-pressed', String(option === button));
  }
  for (const row of rows) {
    row.hidden = platform !== 'all' && !row.dataset.platform.split(' ').includes(platform);
  }
  status.textContent = '当前显示 ' + rows.filter(row => !row.hidden).length + ' 个在用系统';
});

function revealLinkedSection() {
  const section = document.getElementById(location.hash.slice(1));
  if (section instanceof HTMLDetailsElement) section.open = true;
  if (section?.matches('.directory-row[hidden]')) {
    filters.querySelector('[data-filter="all"]').click();
    section.scrollIntoView();
  }
}
window.addEventListener('hashchange', revealLinkedSection);
document.querySelector('.secondary-action').addEventListener('click', () => {
  document.querySelector('#planned').open = true;
});
revealLinkedSection();
