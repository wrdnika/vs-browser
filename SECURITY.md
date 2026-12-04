# Security Policy

VS Browser is designed with a security-first architecture to prevent untrusted web content from compromising the VS Code / Antigravity Extension Host or the user's primary browser profile.

## Security Controls

1. **Process & Profile Isolation**
   - CDP browser sessions run in a separate OS process with `--user-data-dir` pointed exclusively to an ephemeral temporary directory (`incognito`) or extension-private storage (`persistent`).
   - Your main Chrome/Edge/Brave profile, passwords, and extensions are never accessed.
   - Browser extensions, sync, background networking, and component updates are disabled in the isolated instance.

2. **Loopback-Only CDP Binding**
   - The DevTools debugging port binds strictly to `127.0.0.1` on an ephemeral OS-assigned port (`--remote-debugging-port=0`).

3. **URL & SSRF Protection (`src/security/urlGuard.ts`)**
   - Only `http:` and `https:` schemes are permitted.
   - Dangerous schemes (`file:`, `javascript:`, `data:`, `vbscript:`, `vscode:`, `chrome:`, etc.) and embedded URL credentials (`user:pass@host`) are blocked.
   - Link-local / cloud metadata addresses (`169.254.0.0/16`, `fe80::/10`, `::ffff:169.254.169.254`) and unspecified addresses (`0.0.0.0/8`, `::`) are always blocked.
   - Private RFC1918 / ULA ranges are blocked unless `vsBrowser.allowPrivateNetwork` is explicitly enabled.
   - Redirects inside CDP are re-validated against the same URL policy.

4. **Webview Sandboxing & IPC Validation**
   - The Webview uses a strict `Content-Security-Policy` with cryptographic nonces (`src/security/csp.ts`).
   - Every message from the Webview to the Extension Host is validated for schema and numeric/string bounds (`src/security/messageGuard.ts`).
   - Silent file downloads are denied via CDP (`Browser.setDownloadBehavior` / `Page.setDownloadBehavior`).

## Reporting a Vulnerability

If you discover a security vulnerability, please **do not** open a public issue with exploit details. Instead, report it privately via GitHub Security Advisories on the repository:

https://github.com/wrdnika/vs-browser/security/advisories
