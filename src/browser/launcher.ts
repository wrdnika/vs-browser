import { spawn, type ChildProcess } from 'node:child_process';
import { detectBrowserExecutable } from './detector';
import { createBrowserProfile, type BrowserProfile } from './profileManager';
import type { SessionMode } from '../config/settings';

export interface LaunchedBrowser {
  readonly wsEndpoint: string;
  readonly browserName: string;
  readonly profile: BrowserProfile;
  close(): Promise<void>;
}

const STARTUP_TIMEOUT_MS = 12_000;
const DEVTOOLS_WS_REGEX = /DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[^\s]+)/;

/**
 * Launches a headless Chromium-based browser with strict process & profile isolation.
 * The CDP debugging socket is bound exclusively to 127.0.0.1 on an ephemeral port.
 */
export async function launchIsolatedBrowser(options: {
  sessionMode: SessionMode;
  persistentBaseDir: string;
  executablePath?: string;
}): Promise<LaunchedBrowser> {
  const detected = detectBrowserExecutable(options.executablePath);
  const profile = createBrowserProfile(options.sessionMode, options.persistentBaseDir);

  const args = [
    '--headless=new',
    `--user-data-dir=${profile.dirPath}`,
    '--remote-debugging-port=0',
    '--remote-debugging-address=127.0.0.1',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-sync',
    '--disable-background-networking',
    '--disable-default-apps',
    '--disable-component-update',
    '--disable-client-side-phishing-detection',
    '--password-store=basic',
    '--use-mock-keychain',
    'about:blank',
  ];

  const child = spawn(detected.executablePath, args, {
    stdio: ['ignore', 'ignore', 'pipe'],
    windowsHide: true,
    detached: false,
  });

  try {
    const wsEndpoint = await waitForDevToolsEndpoint(child, STARTUP_TIMEOUT_MS);
    return {
      wsEndpoint,
      browserName: detected.name,
      profile,
      close: async () => {
        await terminateProcess(child);
        profile.cleanup();
      },
    };
  } catch (err) {
    await terminateProcess(child);
    profile.cleanup();
    throw err;
  }
}

function waitForDevToolsEndpoint(child: ChildProcess, timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    let stderrBuffer = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      reject(new Error(`Timed out waiting for browser CDP endpoint after ${timeoutMs}ms.`));
    }, timeoutMs);

    const onData = (chunk: Buffer) => {
      stderrBuffer += chunk.toString('utf8');
      const match = DEVTOOLS_WS_REGEX.exec(stderrBuffer);
      if (match?.[1] && !settled) {
        settled = true;
        cleanup();
        resolve(match[1]);
      }
    };

    const onError = (err: Error) => {
      if (!settled) {
        settled = true;
        cleanup();
        reject(new Error(`Failed to launch browser process: ${err.message}`));
      }
    };

    const onExit = (code: number | null) => {
      if (!settled) {
        settled = true;
        cleanup();
        reject(new Error(`Browser process exited prematurely with code ${code ?? 'unknown'}.`));
      }
    };

    const cleanup = () => {
      clearTimeout(timer);
      child.stderr?.off('data', onData);
      child.off('error', onError);
      child.off('exit', onExit);
    };

    child.stderr?.on('data', onData);
    child.on('error', onError);
    child.on('exit', onExit);
  });
}

function terminateProcess(child: ChildProcess): Promise<void> {
  if (child.killed || child.exitCode !== null) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    const forceTimer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        // Ignore if already exited.
      }
      resolve();
    }, 2_000);

    child.once('exit', () => {
      clearTimeout(forceTimer);
      resolve();
    });

    try {
      child.kill('SIGTERM');
    } catch {
      clearTimeout(forceTimer);
      resolve();
    }
  });
}
