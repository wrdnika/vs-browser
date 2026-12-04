import { randomBytes } from 'node:crypto';
import type * as vscode from 'vscode';

/**
 * Generates a cryptographically strong base64 nonce for Webview CSP.
 */
export function generateNonce(): string {
  return randomBytes(16).toString('base64');
}

/**
 * Builds a strict Content-Security-Policy header for the Webview shell.
 */
export function buildWebviewCsp(
  webview: vscode.Webview,
  nonce: string,
  allowIframe: boolean
): string {
  const frameSrc = allowIframe
    ? 'https: http://localhost:* http://127.0.0.1:* http://[::1]:*'
    : "'none'";

  return [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    `style-src ${webview.cspSource} 'nonce-${nonce}'`,
    `img-src ${webview.cspSource} data: blob:`,
    `frame-src ${frameSrc}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
}
