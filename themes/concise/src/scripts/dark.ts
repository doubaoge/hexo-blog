// 首帧主题由 layout 头部内联脚本设置（html.dark-mode / html.light-mode），这里只负责切换
type Theme = 'light' | 'dark';

const root = document.documentElement;
const modeSwitcher = document.querySelector<HTMLElement>('.mode-switch');
const highlightThemeLink = document.getElementById('hljs-theme');
const prefersDarkScheme = window.matchMedia('(prefers-color-scheme: dark)');

const readStoredTheme = (): Theme | null => {
  try {
    const theme = localStorage.getItem('theme');
    return theme === 'light' || theme === 'dark' ? theme : null;
  } catch {
    return null;
  }
};

const applyTheme = (theme: Theme) => {
  root.classList.remove('light-mode', 'dark-mode');
  root.classList.add(`${theme}-mode`);
  const href = highlightThemeLink?.dataset[theme];
  if (highlightThemeLink && href) highlightThemeLink.setAttribute('href', href);
  syncGiscusTheme(theme);
};

// 圆形扩散切换：以触发点为圆心，新主题从圆形裁切口内扩散展开
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const applyThemeWithRipple = (theme: Theme, origin: { x: number; y: number }) => {
  const apply = () => applyTheme(theme);

  if (prefersReducedMotion.matches || !document.documentElement.animate) {
    apply();
    return;
  }

  const diameter = Math.hypot(
    Math.max(origin.x, window.innerWidth - origin.x),
    Math.max(origin.y, window.innerHeight - origin.y),
  );
  const radius = Math.ceil(diameter);

  const animation = root.animate(
    [
      { clipPath: `circle(0px at ${origin.x}px ${origin.y}px)` },
      { clipPath: `circle(${radius}px at ${origin.x}px ${origin.y}px)` },
    ],
    {
      duration: 480,
      easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
      fill: 'forwards',
    },
  );

  apply();
  animation.onfinish = () => {
    root.style.clipPath = '';
    animation.cancel();
  };
};

// giscus 评论区在 iframe 里，需要通过 postMessage 通知它切换主题
function syncGiscusTheme (theme: Theme) {
  const container = document.getElementById('giscus-container');
  const giscusTheme = container?.dataset[theme];
  const frame = document.querySelector<HTMLIFrameElement>('iframe.giscus-frame');
  if (!giscusTheme || !frame?.contentWindow) return;
  frame.contentWindow.postMessage(
    { giscus: { setConfig: { theme: giscusTheme } } },
    'https://giscus.app',
  );
}

modeSwitcher?.addEventListener('click', (e) => {
  e.stopPropagation();
  const next: Theme = root.classList.contains('dark-mode') ? 'light' : 'dark';
  const rect = modeSwitcher.getBoundingClientRect();
  const origin = {
    x: e.clientX || rect.left + rect.width / 2,
    y: e.clientY || rect.top + rect.height / 2,
  };
  applyThemeWithRipple(next, origin);
  try {
    localStorage.setItem('theme', next);
  } catch {}
});

// darkMode 为 auto 且用户没有手动选择过时，跟随系统切换
prefersDarkScheme.addEventListener('change', (e) => {
  if (root.dataset.darkMode !== 'auto' || readStoredTheme()) return;
  applyTheme(e.matches ? 'dark' : 'light');
});
