import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createBrowserProfile, wipePersistentProfile } from '../src/browser/profileManager.ts';

describe('profileManager', () => {
  it('creates an incognito profile and removes it on cleanup', () => {
    const base = mkdtempSync(path.join(os.tmpdir(), 'vsb-test-'));
    try {
      const profile = createBrowserProfile('incognito', base);
      assert.equal(existsSync(profile.dirPath), true);
      profile.cleanup();
      assert.equal(existsSync(profile.dirPath), false);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  it('retains persistent profile on cleanup and deletes on wipePersistentProfile', () => {
    const base = mkdtempSync(path.join(os.tmpdir(), 'vsb-test-'));
    try {
      const profile = createBrowserProfile('persistent', base);
      assert.equal(existsSync(profile.dirPath), true);
      profile.cleanup();
      assert.equal(existsSync(profile.dirPath), true);

      wipePersistentProfile(base);
      assert.equal(existsSync(profile.dirPath), false);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });
});
