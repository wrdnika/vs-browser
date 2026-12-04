import * as vscode from 'vscode';
import { getSettings, type BrowserSettings } from '../config/settings';
import { validateUrl } from '../security/urlGuard';
import { parseWebviewMessage, type WebviewToHostMessage } from '../security/messageGuard';
import { launchIsolatedBrowser, type LaunchedBrowser } from '../browser/launcher';
import { CdpClient } from '../browser/cdpClient';
import { wipePersistentProfile } from '../browser/profileManager';
import { buildBrowserHtml } from './htmlBuilder';

/**
 * Controls a single VS Browser WebviewPanel, coordinating URL security checks,
 * hybrid rendering (sandboxed localhost iframe vs isolated CDP browser), and cleanup.
 */
export class BrowserPanel implements vscode.Disposable {
  private readonly panel: vscode.WebviewPanel;
  private readonly disposables: vscode.Disposable[] = [];
  private browser: LaunchedBrowser | null = null;
  private cdp: CdpClient | null = null;
  private viewportSize = { width: 1280, height: 800 };
  private pendingUrl: string;
  private disposed = false;

  constructor(
    private readonly context: vscode.ExtensionContext,
    initialUrl: string,
    private readonly onDisposeCallback: (panel: BrowserPanel) => void
  ) {
    const settings = getSettings();
    this.pendingUrl = initialUrl;

    this.panel = vscode.window.createWebviewPanel(
      'vsBrowser.panel',
      'VS Browser',
      vscode.ViewColumn.Beside,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'dist')],
      }
    );

    const scriptUri = this.panel.webview.asWebviewUri(
      vscode.Uri.joinPath(context.extensionUri, 'dist', 'webview.js')
    );

    this.panel.webview.html = buildBrowserHtml({
      webview: this.panel.webview,
      scriptUri,
      allowIframe: settings.renderMode !== 'cdp',
      sessionMode: settings.sessionMode,
    });

    this.panel.onDidDispose(() => this.dispose(), null, this.disposables);
    this.panel.webview.onDidReceiveMessage(
      (raw) => void this.handleMessage(raw),
      null,
      this.disposables
    );
  }

  async navigateTo(rawUrl: string): Promise<void> {
    if (this.disposed) {
      return;
    }

    const settings = getSettings();
    const validation = validateUrl(rawUrl, {
      allowPrivateNetwork: settings.allowPrivateNetwork,
      allowHttp: settings.allowHttp,
    });

    if (!validation.ok) {
      this.postMessage({
        type: 'showBanner',
        level: 'error',
        text: `Blocked by security policy: ${validation.reason}`,
      });
      return;
    }

    this.postMessage({ type: 'hideBanner' });
    this.pendingUrl = validation.url;

    const useIframe =
      settings.renderMode === 'iframe' ||
      (settings.renderMode === 'hybrid' && validation.isLocalhost);

    if (useIframe) {
      await this.stopCdpSession();
      this.postMessage({
        type: 'setMode',
        mode: 'iframe',
        url: validation.url,
        isHttps: validation.isHttps,
        isLocalhost: validation.isLocalhost,
      });
      this.updateTitle(validation.url);
      return;
    }

    await this.ensureCdpSession(settings);
    if (!this.cdp) {
      return;
    }

    this.postMessage({
      type: 'setMode',
      mode: 'cdp',
      url: validation.url,
      isHttps: validation.isHttps,
      isLocalhost: validation.isLocalhost,
    });
    this.updateTitle(validation.url);
    await this.cdp.navigate(validation.url);
  }

  async wipeSession(): Promise<void> {
    const settings = getSettings();
    await this.stopCdpSession();
    wipePersistentProfile(this.context.globalStorageUri.fsPath);
    this.postMessage({
      type: 'showBanner',
      level: 'info',
      text: 'Session cookies and cache wiped.',
    });
    await this.navigateTo(this.pendingUrl || settings.homeUrl);
  }

  private async ensureCdpSession(settings: BrowserSettings): Promise<void> {
    if (this.cdp) {
      return;
    }

    this.postMessage({
      type: 'showBanner',
      level: 'info',
      text: 'Starting isolated browser session...',
    });

    try {
      this.browser = await launchIsolatedBrowser({
        sessionMode: settings.sessionMode,
        persistentBaseDir: this.context.globalStorageUri.fsPath,
        executablePath: settings.executablePath,
      });

      this.cdp = await CdpClient.connect(
        this.browser.wsEndpoint,
        {
          onFrame: (frame) => {
            this.postMessage({ type: 'renderFrame', data: frame.data });
          },
          onNavigated: (navigatedUrl) => {
            void this.handleCdpNavigation(navigatedUrl);
          },
          onDisconnected: (reason) => {
            this.postMessage({ type: 'showBanner', level: 'error', text: reason });
          },
        },
        {
          width: this.viewportSize.width,
          height: this.viewportSize.height,
          quality: settings.screencastQuality,
        }
      );

      this.postMessage({ type: 'hideBanner' });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.postMessage({ type: 'showBanner', level: 'error', text: message });
      await this.stopCdpSession();
    }
  }

  private async handleCdpNavigation(navigatedUrl: string): Promise<void> {
    if (navigatedUrl === 'about:blank') {
      return;
    }
    const settings = getSettings();
    const check = validateUrl(navigatedUrl, {
      allowPrivateNetwork: settings.allowPrivateNetwork,
      allowHttp: settings.allowHttp,
    });

    if (!check.ok) {
      await this.cdp?.navigate('about:blank').catch(() => undefined);
      this.postMessage({
        type: 'showBanner',
        level: 'error',
        text: `Redirect blocked by security policy: ${check.reason}`,
      });
      return;
    }

    this.pendingUrl = check.url;
    this.postMessage({
      type: 'updateUrl',
      url: check.url,
      isHttps: check.isHttps,
      isLocalhost: check.isLocalhost,
    });
    this.updateTitle(check.url);
  }

  private async handleMessage(raw: unknown): Promise<void> {
    const msg: WebviewToHostMessage | null = parseWebviewMessage(raw);
    if (!msg) {
      return;
    }

    switch (msg.type) {
      case 'ready':
        await this.navigateTo(this.pendingUrl);
        break;
      case 'navigate':
        await this.navigateTo(msg.url);
        break;
      case 'back':
        await this.cdp?.goBack();
        break;
      case 'forward':
        await this.cdp?.goForward();
        break;
      case 'reload':
        await this.cdp?.reload();
        break;
      case 'wipeSession':
        await this.wipeSession();
        break;
      case 'mouseEvent':
        await this.cdp?.dispatchMouseEvent(msg);
        break;
      case 'keyEvent':
        await this.cdp?.dispatchKeyEvent(msg);
        break;
      case 'resize':
        this.viewportSize = { width: msg.width, height: msg.height };
        await this.cdp?.resize(msg.width, msg.height);
        break;
    }
  }

  private updateTitle(urlStr: string): void {
    try {
      const host = new URL(urlStr).host;
      this.panel.title = host ? `VS Browser: ${host}` : 'VS Browser';
    } catch {
      this.panel.title = 'VS Browser';
    }
  }

  private postMessage(message: Record<string, unknown>): void {
    if (!this.disposed) {
      void this.panel.webview.postMessage(message);
    }
  }

  private async stopCdpSession(): Promise<void> {
    const cdp = this.cdp;
    const browser = this.browser;
    this.cdp = null;
    this.browser = null;

    if (cdp) {
      await cdp.close().catch(() => undefined);
    }
    if (browser) {
      await browser.close().catch(() => undefined);
    }
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    void this.stopCdpSession();
    while (this.disposables.length > 0) {
      this.disposables.pop()?.dispose();
    }
    this.panel.dispose();
    this.onDisposeCallback(this);
  }
}
