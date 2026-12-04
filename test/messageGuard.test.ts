import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseWebviewMessage } from '../src/security/messageGuard.ts';

describe('messageGuard', () => {
  it('accepts valid navigation and control messages', () => {
    assert.deepEqual(parseWebviewMessage({ type: 'ready' }), { type: 'ready' });
    assert.deepEqual(parseWebviewMessage({ type: 'navigate', url: 'https://example.com' }), {
      type: 'navigate',
      url: 'https://example.com',
    });
    assert.deepEqual(parseWebviewMessage({ type: 'wipeSession' }), { type: 'wipeSession' });
  });

  it('rejects unknown or malformed payloads', () => {
    assert.equal(parseWebviewMessage(null), null);
    assert.equal(parseWebviewMessage('navigate'), null);
    assert.equal(parseWebviewMessage({ type: 'execShell', cmd: 'rm -rf /' }), null);
    assert.equal(parseWebviewMessage({ type: 'navigate', url: 'x'.repeat(3000) }), null);
  });

  it('validates mouseEvent and resize bounds', () => {
    const validMouse = parseWebviewMessage({
      type: 'mouseEvent',
      eventType: 'mousePressed',
      x: 120.4,
      y: 240.8,
      button: 'left',
      clickCount: 1,
      deltaX: 0,
      deltaY: 0,
    });
    assert.equal(validMouse?.type, 'mouseEvent');
    assert.equal(parseWebviewMessage({ type: 'mouseEvent', eventType: 'mousePressed', x: -5, y: 10 }), null);
    assert.equal(parseWebviewMessage({ type: 'resize', width: 50, height: 50 }), null);
    assert.deepEqual(parseWebviewMessage({ type: 'resize', width: 1280, height: 720 }), {
      type: 'resize',
      width: 1280,
      height: 720,
    });
  });
});
