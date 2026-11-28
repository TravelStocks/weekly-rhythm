import './site-ui.js?v=20261028-platform1';

const pages = {
  weekly: 'index-original.html',
  monthly: 'monthly-original.html',
  quarterly: 'quarterly-original.html',
  shopping: 'shopping-original.html'
};
const page = document.body.dataset.page || document.body.dataset.kind;
const header = document.querySelector('.site-header');
const brand = header.querySelector('.site-brand');
brand.textContent = 'RAYMOND';
brand.setAttribute('aria-label', 'Raymond 每周日历');
for (const number of header.querySelectorAll('.site-nav small')) number.remove();

const original = document.createElement('a');
original.className = 'module-original';
original.href = pages[page] + location.search + location.hash;
original.addEventListener('click', () => {
  original.href = pages[page] + location.search + location.hash;
});
original.textContent = '查看原版';
header.querySelector('.site-caption').replaceWith(original);
