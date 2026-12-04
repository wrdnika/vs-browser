import type * as vscode from 'vscode';
import { buildWebviewCsp, generateNonce } from '../security/csp';
import type { SessionMode } from '../config/settings';

export interface HtmlBuildOptions {
  readonly webview: vscode.Webview;
  readonly scriptUri: vscode.Uri;
  readonly allowIframe: boolean;
  readonly sessionMode: SessionMode;
}

/**
 * Generates the strict-CSP HTML shell for the VS Browser Webview panel.
 */
export function buildBrowserHtml(options: HtmlBuildOptions): string {
  const nonce = generateNonce();
  const csp = buildWebviewCsp(options.webview, nonce, options.allowIframe);
  const sessionLabel = options.sessionMode === 'incognito' ? 'INCOGNITO' : 'ISOLATED';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>VS Browser</title>
  <style nonce="${nonce}">
    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: var(--vscode-editor-background);
      color: var(--vscode-foreground);
      font-family: var(--vscode-font-family);
      font-size: 13px;
      display: flex;
      flex-direction: column;
    }
    .toolbar {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 6px 8px;
      background: var(--vscode-titleBar-activeBackground, var(--vscode-editorWidget-background));
      border-bottom: 1px solid var(--vscode-panel-border, #333);
      flex-shrink: 0;
    }
    .nav-btn, .action-btn {
      background: var(--vscode-button-secondaryBackground, transparent);
      color: var(--vscode-button-secondaryForeground, var(--vscode-foreground));
      border: 1px solid var(--vscode-widget-border, transparent);
      border-radius: 4px;
      padding: 4px 8px;
      cursor: pointer;
      font-size: 12px;
      line-height: 1.2;
    }
    .nav-btn:hover, .action-btn:hover {
      background: var(--vscode-toolbar-hoverBackground, rgba(128,128,128,0.2));
    }
    .badge {
      font-size: 10px;
      font-weight: 600;
      padding: 2px 6px;
      border-radius: 3px;
      letter-spacing: 0.4px;
      user-select: none;
      flex-shrink: 0;
    }
    .badge-https { background: #1e4620; color: #7ee787; }
    .badge-local { background: #133b5c; color: #79c0ff; }
    .badge-http  { background: #5a3a00; color: #f2cc60; }
    .badge-mode  { background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); }
    .url-input {
      flex: 1;
      min-width: 120px;
      background: var(--vscode-input-background);
      color: var(--vscode-input-foreground);
      border: 1px solid var(--vscode-input-border, transparent);
      border-radius: 4px;
      padding: 4px 8px;
      font-size: 12px;
      outline: none;
    }
    .url-input:focus {
      border-color: var(--vscode-focusBorder);
    }
    .viewport {
      position: relative;
      flex: 1;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #111;
    }
    #cdp-canvas {
      display: block;
      width: 100%;
      height: 100%;
      outline: none;
      cursor: default;
    }
    #sandbox-frame {
      display: none;
      width: 100%;
      height: 100%;
      border: none;
      background: #fff;
    }
    .banner {
      position: absolute;
      top: 12px;
      left: 50%;
      transform: translateX(-50%);
      max-width: 85%;
      padding: 8px 14px;
      border-radius: 6px;
      font-size: 12px;
      display: none;
      z-index: 10;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.35);
    }
    .banner.info {
      background: var(--vscode-editorWidget-background);
      border: 1px solid var(--vscode-focusBorder);
      color: var(--vscode-foreground);
    }
    .banner.error {
      background: var(--vscode-inputValidation-errorBackground, #5a1d1d);
      border: 1px solid var(--vscode-inputValidation-errorBorder, #be1100);
      color: #fff;
    }
  </style>
</head>
<body>
  <header class="toolbar">
    <button id="btn-back" class="nav-btn" title="Back" aria-label="Back">&#9664;</button>
    <button id="btn-forward" class="nav-btn" title="Forward" aria-label="Forward">&#9654;</button>
    <button id="btn-reload" class="nav-btn" title="Reload" aria-label="Reload">&#8635;</button>
    <span id="security-badge" class="badge badge-https">HTTPS</span>
    <input id="url-input" class="url-input" type="text" spellcheck="false" autocomplete="off" placeholder="Enter URL (https://... or localhost:3000)" />
    <span id="engine-badge" class="badge badge-mode">CDP</span>
    <span id="session-badge" class="badge badge-mode">${sessionLabel}</span>
    <button id="btn-wipe" class="action-btn" title="Wipe session cookies &amp; cache">Wipe</button>
  </header>
  <main id="viewport" class="viewport">
    <canvas id="cdp-canvas" tabindex="0"></canvas>
    <iframe
      id="sandbox-frame"
      sandbox="allow-scripts allow-forms allow-same-origin"
      referrerpolicy="no-referrer"
    ></iframe>
    <div id="status-banner" class="banner info" role="status"></div>
  </main>
  <script nonce="${nonce}" src="${options.scriptUri.toString()}"></script>
</body>
</html>`;
}
