import { randomBytes } from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { SessionMode } from '../config/settings';

export interface BrowserProfile {
  readonly dirPath: string;
  readonly mode: SessionMode;
  cleanup(): void;
}

/**
 * Creates an isolated browser user-data-dir.
 * - `incognito`: ephemeral directory in os.tmpdir() deleted on cleanup().
 * - `persistent`: isolated directory inside extension storage, never touching the user's main browser profile.
 */
export function createBrowserProfile(
  mode: SessionMode,
  persistentBaseDir: string
): BrowserProfile {
  if (mode === 'incognito') {
    const suffix = randomBytes(12).toString('hex');
    const dirPath = path.join(os.tmpdir(), `vs-browser-incognito-${suffix}`);
    mkdirSync(dirPath, { recursive: true, mode: 0o700 });
    return {
      dirPath,
      mode,
      cleanup: () => safeRemoveDir(dirPath),
    };
  }

  const dirPath = path.join(persistentBaseDir, 'isolated-profile');
  mkdirSync(dirPath, { recursive: true, mode: 0o700 });
  return {
    dirPath,
    mode,
    cleanup: () => {
      // Persistent profiles are intentionally retained across sessions.
    },
  };
}

/**
 * Permanently deletes the isolated persistent profile directory.
 */
export function wipePersistentProfile(persistentBaseDir: string): void {
  const dirPath = path.join(persistentBaseDir, 'isolated-profile');
  safeRemoveDir(dirPath);
}

function safeRemoveDir(dirPath: string): void {
  try {
    rmSync(dirPath, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  } catch {
    // Best-effort cleanup; OS temp cleaner will reclaim locked files on Windows if needed.
  }
}
