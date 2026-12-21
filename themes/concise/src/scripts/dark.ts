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
  syncThemeIcon(theme);
};

// 浅色模式显示月亮（DarkTheme），深色模式显示太阳（LightTheme）
const ICON_PATHS: Record<Theme, string> = {
  light: 'M512 154a358 358 0 0 0 245 621 32 32 0 0 1-22 56 390 390 0 0 1-266 103A392 392 0 0 1 120 542 392 392 0 0 1 382 150a32 32 0 0 1 22 56 358 358 0 0 0 108-52z',
  dark: 'M512 288a224 224 0 1 0 0 448 224 224 0 0 0 0-448zm0-128a32 32 0 0 1 32 32v64a32 32 0 1 1-64 0v-64a32 32 0 0 1 32-32zm0 768a32 32 0 0 1 32 32v64a32 32 0 1 1-64 0v-64a32 32 0 0 1 32-32zM150 358a32 32 0 0 1 45 0l45 45a32 32 0 1 1-45 45l-45-45a32 32 0 0 1 0-45zm674 308a32 32 0 0 1 45 0l45 45a32 32 0 1 1-45 45l-45-45a32 32 0 0 1 0-45zM150 666a32 32 0 0 1 0-45l45-45a32 32 0 1 1 45 45l-45 45a32 32 0 0 1-45 0zm674-308a32 32 0 0 1 0-45l45-45a32 32 0 1 1 45 45l-45 45a32 32 0 0 1-45 0z',
};

function syncThemeIcon(theme: Theme) {
  if (!modeSwitcher) return;
  const path = ICON_PATHS[theme];
  let svg = modeSwitcher.querySelector('svg');
  if (!svg) {
    svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    modeSwitcher.appendChild(svg);
  }
  svg.setAttribute('width', '20');
  svg.setAttribute('height', '20');
  svg.setAttribute('viewBox', '0 0 1024 1024');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('class', `icon icon-${theme === 'dark' ? 'LightTheme' : 'DarkTheme'}`);
  svg.innerHTML = `<path d="${path}"/>`;
  modeSwitcher.setAttribute('aria-label', theme === 'dark' ? '切换浅色模式' : '切换深色模式');
}

// 圆形扩散切换：圆心固定取右上角切换按钮的中心，新主题从该圆形裁切口内扩散展开
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const applyThemeWithRipple = (theme: Theme, origin: { x: number; y: number }) => {
  const apply = () => applyTheme(theme);

  if (prefersReducedMotion.matches || !document.documentElement.animate) {
    apply();
    return;
  }

  // 取按钮到视口四角的最远距离，保证圆形扩散后能完整覆盖整屏
  const cornerDist = [
    Math.hypot(origin.x, origin.y),
    Math.hypot(origin.x, window.innerHeight - origin.y),
    Math.hypot(window.innerWidth - origin.x, origin.y),
    Math.hypot(window.innerWidth - origin.x, window.innerHeight - origin.y),
  ];
  const radius = Math.ceil(Math.max(...cornerDist));

  const animation = root.animate(
    [
      { clipPath: `circle(0px at ${origin.x}px ${origin.y}px)` },
      { clipPath: `circle(${radius}px at ${origin.x}px ${origin.y}px)` },
    ],
    {
      duration: 600,
      easing: 'cubic-bezier(0.25, 0.1, 0.25, 1)',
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

modeSwitcher?.addEventListener('click', () => {
  const next: Theme = root.classList.contains('dark-mode') ? 'light' : 'dark';
  // 圆心固定为右上角按钮中心，不跟随鼠标落点
  const rect = modeSwitcher.getBoundingClientRect();
  const origin = {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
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
