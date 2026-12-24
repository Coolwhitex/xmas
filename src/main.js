import { XmasTree } from './ui/xmas-tree.js';

// 菜单里点了哪一项，菜单就收起来
document.addEventListener('click', (event) => {
  const item = event.target instanceof Element && event.target.closest('.menu [data-action]');
  if (item) item.closest('[popover]')?.hidePopover();
});

customElements.define('xmas-tree', XmasTree);
