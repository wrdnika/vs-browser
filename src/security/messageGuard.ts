export type MouseEventType = 'mousePressed' | 'mouseReleased' | 'mouseMoved' | 'mouseWheel';
export type MouseButton = 'left' | 'middle' | 'right' | 'none';
export type KeyEventType = 'keyDown' | 'keyUp' | 'char';

export type WebviewToHostMessage =
  | { readonly type: 'ready' }
  | { readonly type: 'navigate'; readonly url: string }
  | { readonly type: 'back' }
  | { readonly type: 'forward' }
  | { readonly type: 'reload' }
  | { readonly type: 'wipeSession' }
  | {
      readonly type: 'mouseEvent';
      readonly eventType: MouseEventType;
      readonly x: number;
      readonly y: number;
      readonly button: MouseButton;
      readonly clickCount: number;
      readonly deltaX: number;
      readonly deltaY: number;
    }
  | {
      readonly type: 'keyEvent';
      readonly eventType: KeyEventType;
      readonly key: string;
      readonly code: string;
      readonly text: string;
      readonly modifiers: number;
    }
  | {
      readonly type: 'resize';
      readonly width: number;
      readonly height: number;
    };

const MOUSE_EVENT_TYPES = new Set<string>([
  'mousePressed',
  'mouseReleased',
  'mouseMoved',
  'mouseWheel',
]);
const MOUSE_BUTTONS = new Set<string>(['left', 'middle', 'right', 'none']);
const KEY_EVENT_TYPES = new Set<string>(['keyDown', 'keyUp', 'char']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function isBoundedString(value: unknown, maxLen: number): value is string {
  return typeof value === 'string' && value.length <= maxLen;
}

/**
 * Runtime validator for messages received from the Webview UI.
 * Returns null if the payload fails schema or bounds checks.
 */
export function parseWebviewMessage(raw: unknown): WebviewToHostMessage | null {
  if (!isRecord(raw) || typeof raw.type !== 'string') {
    return null;
  }

  switch (raw.type) {
    case 'ready':
    case 'back':
    case 'forward':
    case 'reload':
    case 'wipeSession':
      return { type: raw.type };

    case 'navigate':
      if (!isBoundedString(raw.url, 2048)) {
        return null;
      }
      return { type: 'navigate', url: raw.url };

    case 'mouseEvent': {
      if (
        typeof raw.eventType !== 'string' ||
        !MOUSE_EVENT_TYPES.has(raw.eventType) ||
        !isFiniteInRange(raw.x, 0, 16384) ||
        !isFiniteInRange(raw.y, 0, 16384)
      ) {
        return null;
      }
      const button =
        typeof raw.button === 'string' && MOUSE_BUTTONS.has(raw.button)
          ? (raw.button as MouseButton)
          : 'none';
      const clickCount = isFiniteInRange(raw.clickCount, 0, 10)
        ? Math.trunc(raw.clickCount)
        : 1;
      const deltaX = isFiniteInRange(raw.deltaX, -10000, 10000) ? raw.deltaX : 0;
      const deltaY = isFiniteInRange(raw.deltaY, -10000, 10000) ? raw.deltaY : 0;

      return {
        type: 'mouseEvent',
        eventType: raw.eventType as MouseEventType,
        x: Math.round(raw.x),
        y: Math.round(raw.y),
        button,
        clickCount,
        deltaX,
        deltaY,
      };
    }

    case 'keyEvent': {
      if (
        typeof raw.eventType !== 'string' ||
        !KEY_EVENT_TYPES.has(raw.eventType) ||
        !isBoundedString(raw.key, 64) ||
        !isBoundedString(raw.code, 64)
      ) {
        return null;
      }
      const text = isBoundedString(raw.text, 64) ? raw.text : '';
      const modifiers = isFiniteInRange(raw.modifiers, 0, 15)
        ? Math.trunc(raw.modifiers)
        : 0;

      return {
        type: 'keyEvent',
        eventType: raw.eventType as KeyEventType,
        key: raw.key,
        code: raw.code,
        text,
        modifiers,
      };
    }

    case 'resize': {
      if (
        !isFiniteInRange(raw.width, 100, 7680) ||
        !isFiniteInRange(raw.height, 100, 4320)
      ) {
        return null;
      }
      return {
        type: 'resize',
        width: Math.round(raw.width),
        height: Math.round(raw.height),
      };
    }

    default:
      return null;
  }
}
