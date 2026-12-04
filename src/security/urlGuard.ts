import { isIP } from 'node:net';

export interface UrlPolicyOptions {
  readonly allowPrivateNetwork: boolean;
  readonly allowHttp: boolean;
}

export type UrlValidationResult =
  | {
      readonly ok: true;
      readonly url: string;
      readonly isLocalhost: boolean;
      readonly isHttps: boolean;
    }
  | {
      readonly ok: false;
      readonly reason: string;
    };

const BLOCKED_SCHEMES = [
  'javascript:',
  'data:',
  'vbscript:',
  'file:',
  'vscode:',
  'vscode-resource:',
  'vscode-webview-resource:',
  'chrome:',
  'chrome-extension:',
  'edge:',
  'about:',
  'blob:',
  'filesystem:',
] as const;

const MAX_URL_LENGTH = 2048;

/**
 * Checks whether a hostname refers to the local loopback interface.
 */
export function isLocalhostHostname(hostname: string): boolean {
  const normalized = stripIpv6Brackets(hostname).toLowerCase();
  return (
    normalized === 'localhost' ||
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    normalized.endsWith('.localhost')
  );
}

/**
 * Validates and normalizes user-provided URLs against strict security policies:
 * - Blocks dangerous schemes (file://, javascript:, data:, vscode:, etc.)
 * - Always blocks link-local / cloud metadata IPs (169.254.0.0/16, fe80::/10)
 * - Blocks RFC1918 private LAN IPs unless explicitly allowed
 * - Enforces HTTPS when allowHttp is false (except localhost)
 */
export function validateUrl(
  rawInput: string,
  options: UrlPolicyOptions
): UrlValidationResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, reason: 'URL cannot be empty.' };
  }
  if (trimmed.length > MAX_URL_LENGTH) {
    return { ok: false, reason: 'URL exceeds maximum allowed length.' };
  }

  const lower = trimmed.toLowerCase();
  for (const scheme of BLOCKED_SCHEMES) {
    if (lower.startsWith(scheme)) {
      return { ok: false, reason: `Blocked unsafe URL scheme: ${scheme}` };
    }
  }

  const candidate = normalizeScheme(trimmed);
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, reason: 'Invalid URL format.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      ok: false,
      reason: `Unsupported protocol "${parsed.protocol}". Only http: and https: are allowed.`,
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      reason: 'Embedded credentials in URLs are blocked for security.',
    };
  }

  const hostname = parsed.hostname;
  if (!hostname) {
    return { ok: false, reason: 'URL must include a valid hostname.' };
  }

  const isLocalhost = isLocalhostHostname(hostname);
  const isHttps = parsed.protocol === 'https:';

  if (!isHttps && !options.allowHttp && !isLocalhost) {
    return {
      ok: false,
      reason: 'Unencrypted HTTP is blocked by policy (HTTPS required).',
    };
  }

  const ipCheck = checkIpRestrictions(hostname, options.allowPrivateNetwork);
  if (!ipCheck.allowed) {
    return { ok: false, reason: ipCheck.reason };
  }

  return {
    ok: true,
    url: parsed.toString(),
    isLocalhost,
    isHttps,
  };
}

function normalizeScheme(input: string): string {
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(input)) {
    return input;
  }
  // Default to http:// for local loopback hosts, https:// for everything else.
  if (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(input)) {
    return `http://${input}`;
  }
  return `https://${input}`;
}

function stripIpv6Brackets(host: string): string {
  if (host.startsWith('[') && host.endsWith(']')) {
    return host.slice(1, -1);
  }
  return host;
}

function checkIpRestrictions(
  hostname: string,
  allowPrivateNetwork: boolean
): { allowed: true } | { allowed: false; reason: string } {
  const bareHost = stripIpv6Brackets(hostname).toLowerCase();
  const ipVersion = isIP(bareHost);

  if (ipVersion === 4) {
    return checkIpv4(bareHost, allowPrivateNetwork);
  }
  if (ipVersion === 6) {
    return checkIpv6(bareHost, allowPrivateNetwork);
  }
  return { allowed: true };
}

function checkIpv4(
  ip: string,
  allowPrivateNetwork: boolean
): { allowed: true } | { allowed: false; reason: string } {
  const octets = ip.split('.').map(Number);
  if (octets.length !== 4 || octets.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return { allowed: false, reason: 'Malformed IPv4 address.' };
  }

  const [a, b] = octets;

  // Always block link-local / cloud metadata (169.254.0.0/16) and 0.0.0.0/8.
  if (a === 169 && b === 254) {
    return { allowed: false, reason: 'Access to link-local / cloud metadata IP is blocked.' };
  }
  if (a === 0) {
    return { allowed: false, reason: 'Access to unspecified network 0.0.0.0/8 is blocked.' };
  }

  // Allow 127.0.0.1 for local development; block other 127.x unless private network allowed.
  if (a === 127) {
    return ip === '127.0.0.1' || allowPrivateNetwork
      ? { allowed: true }
      : { allowed: false, reason: 'Non-standard loopback IP is blocked.' };
  }

  const isPrivate =
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127);

  if (isPrivate && !allowPrivateNetwork) {
    return {
      allowed: false,
      reason: 'Private network IP is blocked by policy (enable vsBrowser.allowPrivateNetwork to allow).',
    };
  }

  // Block multicast and reserved ranges (224.0.0.0 - 255.255.255.255).
  if (a >= 224) {
    return { allowed: false, reason: 'Multicast or reserved IP address is blocked.' };
  }

  return { allowed: true };
}

function checkIpv6(
  ip: string,
  allowPrivateNetwork: boolean
): { allowed: true } | { allowed: false; reason: string } {
  if (ip === '::1') {
    return { allowed: true };
  }
  if (ip === '::') {
    return { allowed: false, reason: 'Unspecified IPv6 address (::) is blocked.' };
  }

  // Handle IPv4-mapped IPv6 addresses (dotted "::ffff:169.254.169.254" or WHATWG hex "::ffff:a9fe:a9fe").
  const v4MappedPrefix = '::ffff:';
  if (ip.startsWith(v4MappedPrefix)) {
    const tail = ip.slice(v4MappedPrefix.length);
    if (isIP(tail) === 4) {
      return checkIpv4(tail, allowPrivateNetwork);
    }
    const hexMatch = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(tail);
    if (hexMatch) {
      const hi = parseInt(hexMatch[1], 16);
      const lo = parseInt(hexMatch[2], 16);
      const dotted = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return checkIpv4(dotted, allowPrivateNetwork);
    }
  }

  // Always block link-local fe80::/10.
  if (/^fe[89ab][0-9a-f]:/i.test(ip) || /^fe[89ab][0-9a-f]$/i.test(ip)) {
    return { allowed: false, reason: 'Link-local IPv6 address is blocked.' };
  }

  // Unique local addresses fc00::/7 (fc.. or fd..).
  if (/^f[cd][0-9a-f]{2}:/i.test(ip) && !allowPrivateNetwork) {
    return {
      allowed: false,
      reason: 'Private IPv6 ULA is blocked by policy.',
    };
  }

  return { allowed: true };
}
