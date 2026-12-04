import { accessSync, constants, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

export interface DetectedBrowser {
  readonly executablePath: string;
  readonly name: string;
}

const WINDOWS_CANDIDATES: ReadonlyArray<{ name: string; paths: string[] }> = [
  {
    name: 'Microsoft Edge',
    paths: [
      path.join(process.env['PROGRAMFILES(X86)'] ?? 'C:\\Program Files (x86)', 'Microsoft\\Edge\\Application\\msedge.exe'),
      path.join(process.env.PROGRAMFILES ?? 'C:\\Program Files', 'Microsoft\\Edge\\Application\\msedge.exe'),
      path.join(process.env.LOCALAPPDATA ?? '', 'Microsoft\\Edge\\Application\\msedge.exe'),
    ],
  },
  {
    name: 'Google Chrome',
    paths: [
      path.join(process.env.PROGRAMFILES ?? 'C:\\Program Files', 'Google\\Chrome\\Application\\chrome.exe'),
      path.join(process.env['PROGRAMFILES(X86)'] ?? 'C:\\Program Files (x86)', 'Google\\Chrome\\Application\\chrome.exe'),
      path.join(process.env.LOCALAPPDATA ?? '', 'Google\\Chrome\\Application\\chrome.exe'),
    ],
  },
  {
    name: 'Brave',
    paths: [
      path.join(process.env.PROGRAMFILES ?? 'C:\\Program Files', 'BraveSoftware\\Brave-Browser\\Application\\brave.exe'),
      path.join(process.env.LOCALAPPDATA ?? '', 'BraveSoftware\\Brave-Browser\\Application\\brave.exe'),
    ],
  },
];

const MACOS_CANDIDATES: ReadonlyArray<{ name: string; paths: string[] }> = [
  {
    name: 'Google Chrome',
    paths: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
  },
  {
    name: 'Microsoft Edge',
    paths: ['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'],
  },
  {
    name: 'Brave',
    paths: ['/Applications/Brave Browser.app/Contents/MacOS/Brave Browser'],
  },
  {
    name: 'Chromium',
    paths: ['/Applications/Chromium.app/Contents/MacOS/Chromium'],
  },
];

const LINUX_COMMANDS: ReadonlyArray<{ name: string; bin: string }> = [
  { name: 'Google Chrome', bin: 'google-chrome' },
  { name: 'Google Chrome Stable', bin: 'google-chrome-stable' },
  { name: 'Chromium', bin: 'chromium' },
  { name: 'Chromium Browser', bin: 'chromium-browser' },
  { name: 'Microsoft Edge', bin: 'microsoft-edge' },
  { name: 'Brave', bin: 'brave-browser' },
];

function isExecutableFile(filePath: string): boolean {
  if (!filePath) {
    return false;
  }
  try {
    const stat = statSync(filePath);
    if (!stat.isFile()) {
      return false;
    }
    if (process.platform !== 'win32') {
      accessSync(filePath, constants.X_OK);
    }
    return true;
  } catch {
    return false;
  }
}

function resolveOnPath(binaryName: string): string | null {
  try {
    const resolved = execFileSync('which', [binaryName], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 2000,
    }).trim();
    return isExecutableFile(resolved) ? resolved : null;
  } catch {
    return null;
  }
}

/**
 * Finds a compatible Chromium-based browser binary on Windows, macOS, or Linux.
 * If customPath is provided, validates and uses it exclusively.
 */
export function detectBrowserExecutable(customPath?: string): DetectedBrowser {
  const trimmed = customPath?.trim() ?? '';
  if (trimmed) {
    if (!isExecutableFile(trimmed)) {
      throw new Error(`Configured vsBrowser.executablePath does not exist or is not executable: ${trimmed}`);
    }
    return { executablePath: trimmed, name: path.basename(trimmed) };
  }

  if (process.platform === 'win32') {
    for (const candidate of WINDOWS_CANDIDATES) {
      for (const candidatePath of candidate.paths) {
        if (isExecutableFile(candidatePath)) {
          return { executablePath: candidatePath, name: candidate.name };
        }
      }
    }
  } else if (process.platform === 'darwin') {
    for (const candidate of MACOS_CANDIDATES) {
      for (const candidatePath of candidate.paths) {
        if (isExecutableFile(candidatePath)) {
          return { executablePath: candidatePath, name: candidate.name };
        }
      }
    }
  } else {
    for (const candidate of LINUX_COMMANDS) {
      const resolved = resolveOnPath(candidate.bin);
      if (resolved) {
        return { executablePath: resolved, name: candidate.name };
      }
    }
  }

  throw new Error(
    'No supported Chromium-based browser (Chrome, Edge, Chromium, or Brave) was found. ' +
      'Please install one or set "vsBrowser.executablePath" in settings.'
  );
}
