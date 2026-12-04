import WebSocket from 'ws';
import type { KeyEventType, MouseButton, MouseEventType } from '../security/messageGuard';

interface PendingCommand {
  readonly resolve: (result: Record<string, unknown>) => void;
  readonly reject: (err: Error) => void;
}

export interface ScreencastFrame {
  readonly data: string;
  readonly sessionId: number;
}

export interface CdpClientEvents {
  onFrame(frame: ScreencastFrame): void;
  onNavigated(url: string, title?: string): void;
  onDisconnected(reason: string): void;
}

/**
 * Minimal, dependency-light Chrome DevTools Protocol (CDP) client over WebSocket.
 * Controls a single isolated Page target with downloads disabled by default.
 */
export class CdpClient {
  private readonly ws: WebSocket;
  private readonly pending = new Map<number, PendingCommand>();
  private nextId = 1;
  private pageSessionId: string | null = null;
  private targetId: string | null = null;
  private closed = false;

  private constructor(
    ws: WebSocket,
    private readonly events: CdpClientEvents
  ) {
    this.ws = ws;
    this.ws.on('message', (raw) => this.handleMessage(raw));
    this.ws.on('close', () => {
      if (!this.closed) {
        this.closed = true;
        this.rejectAllPending('CDP WebSocket closed');
        this.events.onDisconnected('Browser connection closed.');
      }
    });
    this.ws.on('error', (err) => {
      if (!this.closed) {
        this.closed = true;
        this.rejectAllPending(err.message);
        this.events.onDisconnected(`CDP error: ${err.message}`);
      }
    });
  }

  /**
   * Connects to the browser WebSocket endpoint and initializes an isolated page target.
   */
  static async connect(
    wsEndpoint: string,
    events: CdpClientEvents,
    options: { width: number; height: number; quality: number }
  ): Promise<CdpClient> {
    const ws = new WebSocket(wsEndpoint);
    await new Promise<void>((resolve, reject) => {
      ws.once('open', () => resolve());
      ws.once('error', (err) => reject(err));
    });

    const client = new CdpClient(ws, events);
    await client.initPageTarget(options);
    return client;
  }

  private async initPageTarget(options: {
    width: number;
    height: number;
    quality: number;
  }): Promise<void> {
    const created = await this.sendBrowser('Target.createTarget', {
      url: 'about:blank',
    });
    const targetId = created.targetId;
    if (typeof targetId !== 'string') {
      throw new Error('Failed to create CDP page target.');
    }
    this.targetId = targetId;

    const attached = await this.sendBrowser('Target.attachToTarget', {
      targetId,
      flatten: true,
    });
    const sessionId = attached.sessionId;
    if (typeof sessionId !== 'string') {
      throw new Error('Failed to attach to CDP page target.');
    }
    this.pageSessionId = sessionId;

    await this.sendPage('Page.enable', {});
    await this.sendBrowser('Browser.setDownloadBehavior', {
      behavior: 'deny',
    }).catch(() => {
      // Fallback for older Chromium builds that only support Page.setDownloadBehavior.
      return this.sendPage('Page.setDownloadBehavior', { behavior: 'deny' });
    });

    await this.resize(options.width, options.height);
    await this.sendPage('Page.startScreencast', {
      format: 'jpeg',
      quality: options.quality,
      maxWidth: options.width,
      maxHeight: options.height,
      everyNthFrame: 1,
    });
  }

  async navigate(url: string): Promise<void> {
    await this.sendPage('Page.navigate', { url });
  }

  async goBack(): Promise<void> {
    const history = await this.sendPage('Page.getNavigationHistory', {});
    const index = history.currentIndex;
    const entries = history.entries;
    if (typeof index === 'number' && Array.isArray(entries) && index > 0) {
      const target = entries[index - 1] as { id?: number } | undefined;
      if (typeof target?.id === 'number') {
        await this.sendPage('Page.navigateToHistoryEntry', { entryId: target.id });
      }
    }
  }

  async goForward(): Promise<void> {
    const history = await this.sendPage('Page.getNavigationHistory', {});
    const index = history.currentIndex;
    const entries = history.entries;
    if (
      typeof index === 'number' &&
      Array.isArray(entries) &&
      index < entries.length - 1
    ) {
      const target = entries[index + 1] as { id?: number } | undefined;
      if (typeof target?.id === 'number') {
        await this.sendPage('Page.navigateToHistoryEntry', { entryId: target.id });
      }
    }
  }

  async reload(): Promise<void> {
    await this.sendPage('Page.reload', { ignoreCache: false });
  }

  async resize(width: number, height: number): Promise<void> {
    await this.sendPage('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
  }

  async dispatchMouseEvent(params: {
    eventType: MouseEventType;
    x: number;
    y: number;
    button: MouseButton;
    clickCount: number;
    deltaX: number;
    deltaY: number;
  }): Promise<void> {
    await this.sendPage('Input.dispatchMouseEvent', {
      type: params.eventType,
      x: params.x,
      y: params.y,
      button: params.button,
      clickCount: params.clickCount,
      deltaX: params.deltaX,
      deltaY: params.deltaY,
    });
  }

  async dispatchKeyEvent(params: {
    eventType: KeyEventType;
    key: string;
    code: string;
    text: string;
    modifiers: number;
  }): Promise<void> {
    await this.sendPage('Input.dispatchKeyEvent', {
      type: params.eventType,
      key: params.key,
      code: params.code,
      text: params.text || undefined,
      modifiers: params.modifiers,
    });
  }

  async close(): Promise<void> {
    if (this.closed) {
      return;
    }
    this.closed = true;
    if (this.targetId) {
      await this.sendBrowser('Target.closeTarget', { targetId: this.targetId }).catch(
        () => undefined
      );
    }
    this.rejectAllPending('CDP client closed');
    this.ws.close();
  }

  private sendBrowser(
    method: string,
    params: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    return this.sendRaw(method, params, undefined);
  }

  private sendPage(
    method: string,
    params: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    if (!this.pageSessionId) {
      return Promise.reject(new Error('CDP page session is not attached.'));
    }
    return this.sendRaw(method, params, this.pageSessionId);
  }

  private sendRaw(
    method: string,
    params: Record<string, unknown>,
    sessionId?: string
  ): Promise<Record<string, unknown>> {
    if (this.closed || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error('CDP WebSocket is not open.'));
    }

    const id = this.nextId++;
    const payload: Record<string, unknown> = { id, method, params };
    if (sessionId) {
      payload.sessionId = sessionId;
    }

    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload), (err) => {
        if (err) {
          this.pending.delete(id);
          reject(err);
        }
      });
    });
  }

  private handleMessage(raw: WebSocket.RawData): void {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw.toString('utf8')) as Record<string, unknown>;
    } catch {
      return;
    }

    if (typeof msg.id === 'number') {
      const handler = this.pending.get(msg.id);
      if (!handler) {
        return;
      }
      this.pending.delete(msg.id);
      const errObj = msg.error as { message?: string } | undefined;
      if (errObj) {
        handler.reject(new Error(errObj.message ?? 'Unknown CDP error'));
      } else {
        handler.resolve((msg.result as Record<string, unknown>) ?? {});
      }
      return;
    }

    if (typeof msg.method === 'string') {
      this.handleEvent(msg.method, (msg.params as Record<string, unknown>) ?? {});
    }
  }

  private handleEvent(method: string, params: Record<string, unknown>): void {
    if (method === 'Page.screencastFrame') {
      const data = params.data;
      const sessionId = params.sessionId;
      if (typeof data === 'string' && typeof sessionId === 'number') {
        void this.sendPage('Page.screencastFrameAck', { sessionId }).catch(() => undefined);
        this.events.onFrame({ data, sessionId });
      }
      return;
    }

    if (method === 'Page.frameNavigated') {
      const frame = params.frame as { parentId?: string; url?: string } | undefined;
      if (frame && !frame.parentId && typeof frame.url === 'string') {
        this.events.onNavigated(frame.url);
      }
      return;
    }

    if (method === 'Page.navigatedWithinDocument') {
      if (typeof params.url === 'string') {
        this.events.onNavigated(params.url);
      }
    }
  }

  private rejectAllPending(reason: string): void {
    for (const [, handler] of this.pending) {
      handler.reject(new Error(reason));
    }
    this.pending.clear();
  }
}
