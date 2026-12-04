import * as vscode from 'vscode';

export type RenderMode = 'hybrid' | 'cdp' | 'iframe';
export type SessionMode = 'incognito' | 'persistent';

export interface BrowserSettings {
  readonly homeUrl: string;
  readonly renderMode: RenderMode;
  readonly sessionMode: SessionMode;
  readonly allowPrivateNetwork: boolean;
  readonly allowHttp: boolean;
  readonly executablePath: string;
  readonly screencastQuality: number;
}

const VALID_RENDER_MODES: ReadonlySet<string> = new Set(['hybrid', 'cdp', 'iframe']);
const VALID_SESSION_MODES: ReadonlySet<string> = new Set(['incognito', 'persistent']);

/**
 * Reads and normalizes extension settings from VS Code workspace configuration.
 */
export function getSettings(): BrowserSettings {
  const cfg = vscode.workspace.getConfiguration('vsBrowser');

  const rawRenderMode = cfg.get<string>('renderMode', 'hybrid');
  const renderMode: RenderMode = VALID_RENDER_MODES.has(rawRenderMode)
    ? (rawRenderMode as RenderMode)
    : 'hybrid';

  const rawSessionMode = cfg.get<string>('sessionMode', 'incognito');
  const sessionMode: SessionMode = VALID_SESSION_MODES.has(rawSessionMode)
    ? (rawSessionMode as SessionMode)
    : 'incognito';

  const rawQuality = cfg.get<number>('screencastQuality', 75);
  const screencastQuality = Number.isFinite(rawQuality)
    ? Math.min(95, Math.max(30, Math.round(rawQuality)))
    : 75;

  return {
    homeUrl: cfg.get<string>('homeUrl', 'https://duckduckgo.com').trim(),
    renderMode,
    sessionMode,
    allowPrivateNetwork: cfg.get<boolean>('allowPrivateNetwork', false),
    allowHttp: cfg.get<boolean>('allowHttp', true),
    executablePath: cfg.get<string>('executablePath', '').trim(),
    screencastQuality,
  };
}
