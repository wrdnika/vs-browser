interface VsCodeApi {
  postMessage(message: unknown): void;
}

declare function acquireVsCodeApi(): VsCodeApi;

type HostMessage =
  | {
      type: 'setMode';
      mode: 'cdp' | 'iframe';
      url: string;
      isHttps: boolean;
      isLocalhost: boolean;
    }
  | { type: 'renderFrame'; data: string }
  | { type: 'updateUrl'; url: string; isHttps: boolean; isLocalhost: boolean }
  | { type: 'showBanner'; level: 'info' | 'error'; text: string }
  | { type: 'hideBanner' };

const vscode = acquireVsCodeApi();

const btnBack = document.getElementById('btn-back') as HTMLButtonElement;
const btnForward = document.getElementById('btn-forward') as HTMLButtonElement;
const btnReload = document.getElementById('btn-reload') as HTMLButtonElement;
const btnWipe = document.getElementById('btn-wipe') as HTMLButtonElement;
const urlInput = document.getElementById('url-input') as HTMLInputElement;
const securityBadge = document.getElementById('security-badge') as HTMLSpanElement;
const engineBadge = document.getElementById('engine-badge') as HTMLSpanElement;
const viewport = document.getElementById('viewport') as HTMLElement;
const canvas = document.getElementById('cdp-canvas') as HTMLCanvasElement;
const iframe = document.getElementById('sandbox-frame') as HTMLIFrameElement;
const banner = document.getElementById('status-banner') as HTMLDivElement;

const ctx = canvas.getContext('2d');
let currentMode: 'cdp' | 'iframe' = 'cdp';
let moveThrottleTimer: number | null = null;
let resizeTimer: number | null = null;

function mapMouseButton(button: number): 'left' | 'middle' | 'right' | 'none' {
  if (button === 0) return 'left';
  if (button === 1) return 'middle';
  if (button === 2) return 'right';
  return 'none';
}

function getModifiers(e: MouseEvent | KeyboardEvent): number {
  return (
    (e.altKey ? 1 : 0) |
    (e.ctrlKey ? 2 : 0) |
    (e.metaKey ? 4 : 0) |
    (e.shiftKey ? 8 : 0)
  );
}

function getCanvasCoords(e: MouseEvent): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  return {
    x: Math.max(0, Math.round(e.clientX - rect.left)),
    y: Math.max(0, Math.round(e.clientY - rect.top)),
  };
}

function updateSecurityBadge(isHttps: boolean, isLocalhost: boolean): void {
  securityBadge.classList.remove('badge-https', 'badge-local', 'badge-http');
  if (isLocalhost) {
    securityBadge.textContent = 'LOCAL';
    securityBadge.classList.add('badge-local');
  } else if (isHttps) {
    securityBadge.textContent = 'HTTPS';
    securityBadge.classList.add('badge-https');
  } else {
    securityBadge.textContent = 'HTTP';
    securityBadge.classList.add('badge-http');
  }
}

function syncCanvasSize(): void {
  const rect = viewport.getBoundingClientRect();
  const width = Math.max(200, Math.round(rect.width));
  const height = Math.max(200, Math.round(rect.height));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    vscode.postMessage({ type: 'resize', width, height });
  }
}

btnBack.addEventListener('click', () => vscode.postMessage({ type: 'back' }));
btnForward.addEventListener('click', () => vscode.postMessage({ type: 'forward' }));
btnReload.addEventListener('click', () => {
  if (currentMode === 'iframe' && iframe.src) {
    iframe.src = iframe.src;
  } else {
    vscode.postMessage({ type: 'reload' });
  }
});
btnWipe.addEventListener('click', () => vscode.postMessage({ type: 'wipeSession' }));

urlInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    vscode.postMessage({ type: 'navigate', url: urlInput.value });
  }
});

canvas.addEventListener('mousedown', (e) => {
  if (currentMode !== 'cdp') return;
  canvas.focus();
  const { x, y } = getCanvasCoords(e);
  vscode.postMessage({
    type: 'mouseEvent',
    eventType: 'mousePressed',
    x,
    y,
    button: mapMouseButton(e.button),
    clickCount: e.detail || 1,
    deltaX: 0,
    deltaY: 0,
  });
});

canvas.addEventListener('mouseup', (e) => {
  if (currentMode !== 'cdp') return;
  const { x, y } = getCanvasCoords(e);
  vscode.postMessage({
    type: 'mouseEvent',
    eventType: 'mouseReleased',
    x,
    y,
    button: mapMouseButton(e.button),
    clickCount: e.detail || 1,
    deltaX: 0,
    deltaY: 0,
  });
});

canvas.addEventListener('mousemove', (e) => {
  if (currentMode !== 'cdp' || moveThrottleTimer !== null) return;
  moveThrottleTimer = window.setTimeout(() => {
    moveThrottleTimer = null;
  }, 32);
  const { x, y } = getCanvasCoords(e);
  vscode.postMessage({
    type: 'mouseEvent',
    eventType: 'mouseMoved',
    x,
    y,
    button: 'none',
    clickCount: 0,
    deltaX: 0,
    deltaY: 0,
  });
});

canvas.addEventListener(
  'wheel',
  (e) => {
    if (currentMode !== 'cdp') return;
    e.preventDefault();
    const { x, y } = getCanvasCoords(e);
    vscode.postMessage({
      type: 'mouseEvent',
      eventType: 'mouseWheel',
      x,
      y,
      button: 'none',
      clickCount: 0,
      deltaX: Math.round(e.deltaX),
      deltaY: Math.round(e.deltaY),
    });
  },
  { passive: false }
);

canvas.addEventListener('keydown', (e) => {
  if (currentMode !== 'cdp') return;
  e.preventDefault();
  const isPrintable = e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey;
  vscode.postMessage({
    type: 'keyEvent',
    eventType: isPrintable ? 'char' : 'keyDown',
    key: e.key,
    code: e.code,
    text: isPrintable ? e.key : '',
    modifiers: getModifiers(e),
  });
});

canvas.addEventListener('keyup', (e) => {
  if (currentMode !== 'cdp') return;
  e.preventDefault();
  vscode.postMessage({
    type: 'keyEvent',
    eventType: 'keyUp',
    key: e.key,
    code: e.code,
    text: '',
    modifiers: getModifiers(e),
  });
});

window.addEventListener('message', (event: MessageEvent<HostMessage>) => {
  const msg = event.data;
  if (!msg || typeof msg.type !== 'string') return;

  switch (msg.type) {
    case 'setMode': {
      currentMode = msg.mode;
      engineBadge.textContent = msg.mode === 'iframe' ? 'SANDBOX' : 'CDP';
      updateSecurityBadge(msg.isHttps, msg.isLocalhost);
      urlInput.value = msg.url;

      if (msg.mode === 'iframe') {
        canvas.style.display = 'none';
        iframe.style.display = 'block';
        iframe.src = msg.url;
      } else {
        iframe.style.display = 'none';
        iframe.src = 'about:blank';
        canvas.style.display = 'block';
        syncCanvasSize();
      }
      break;
    }

    case 'renderFrame': {
      if (currentMode !== 'cdp' || !ctx) break;
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      };
      img.src = `data:image/jpeg;base64,${msg.data}`;
      break;
    }

    case 'updateUrl': {
      if (document.activeElement !== urlInput) {
        urlInput.value = msg.url;
      }
      updateSecurityBadge(msg.isHttps, msg.isLocalhost);
      break;
    }

    case 'showBanner': {
      banner.className = `banner ${msg.level}`;
      banner.textContent = msg.text;
      banner.style.display = 'block';
      break;
    }

    case 'hideBanner': {
      banner.style.display = 'none';
      break;
    }
  }
});

const observer = new ResizeObserver(() => {
  if (resizeTimer !== null) {
    clearTimeout(resizeTimer);
  }
  resizeTimer = window.setTimeout(() => {
    resizeTimer = null;
    if (currentMode === 'cdp') {
      syncCanvasSize();
    }
  }, 120);
});
observer.observe(viewport);

syncCanvasSize();
vscode.postMessage({ type: 'ready' });
