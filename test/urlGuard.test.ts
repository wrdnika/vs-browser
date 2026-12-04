import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateUrl, isLocalhostHostname } from '../src/security/urlGuard.ts';

const DEFAULT_POLICY = { allowPrivateNetwork: false, allowHttp: true };

describe('urlGuard', () => {
  it('allows valid HTTPS URLs and normalizes bare domains', () => {
    const res1 = validateUrl('https://github.com/wrdnika/vs-browser', DEFAULT_POLICY);
    assert.equal(res1.ok, true);
    if (res1.ok) {
      assert.equal(res1.isHttps, true);
      assert.equal(res1.isLocalhost, false);
    }

    const res2 = validateUrl('duckduckgo.com', DEFAULT_POLICY);
    assert.equal(res2.ok, true);
    if (res2.ok) {
      assert.equal(res2.url, 'https://duckduckgo.com/');
    }
  });

  it('allows localhost and normalizes bare localhost to http', () => {
    const res = validateUrl('localhost:3000/app', DEFAULT_POLICY);
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.url, 'http://localhost:3000/app');
      assert.equal(res.isLocalhost, true);
    }
    assert.equal(isLocalhostHostname('127.0.0.1'), true);
    assert.equal(isLocalhostHostname('[::1]'), true);
  });

  it('blocks dangerous schemes', () => {
    for (const bad of [
      'javascript:alert(1)',
      'file:///etc/passwd',
      'data:text/html,<script>alert(1)</script>',
      'vscode://settings',
      'chrome://settings',
    ]) {
      const res = validateUrl(bad, DEFAULT_POLICY);
      assert.equal(res.ok, false, `Expected ${bad} to be blocked`);
    }
  });

  it('blocks embedded credentials in URLs', () => {
    const res = validateUrl('https://user:pass@example.com', DEFAULT_POLICY);
    assert.equal(res.ok, false);
  });

  it('always blocks cloud metadata and link-local IPs even if allowPrivateNetwork is true', () => {
    const permissive = { allowPrivateNetwork: true, allowHttp: true };
    assert.equal(validateUrl('http://169.254.169.254/latest/meta-data/', permissive).ok, false);
    assert.equal(validateUrl('http://[::ffff:169.254.169.254]/', permissive).ok, false);
    assert.equal(validateUrl('http://[fe80::1]/', permissive).ok, false);
    assert.equal(validateUrl('http://0.0.0.0:8080/', permissive).ok, false);
  });

  it('blocks RFC1918 private IPs by default and allows them when configured', () => {
    assert.equal(validateUrl('http://192.168.1.1/', DEFAULT_POLICY).ok, false);
    assert.equal(validateUrl('http://10.0.0.5/', DEFAULT_POLICY).ok, false);
    assert.equal(validateUrl('http://172.16.0.1/', DEFAULT_POLICY).ok, false);

    const allowLan = { allowPrivateNetwork: true, allowHttp: true };
    assert.equal(validateUrl('http://192.168.1.1/', allowLan).ok, true);
  });

  it('enforces HTTPS when allowHttp is false except for localhost', () => {
    const strictHttps = { allowPrivateNetwork: false, allowHttp: false };
    assert.equal(validateUrl('http://example.com', strictHttps).ok, false);
    assert.equal(validateUrl('http://localhost:5173', strictHttps).ok, true);
  });
});
