# VS Browser

A lightweight, security-first embedded browser extension for **VS Code** and **Antigravity**.

VS Browser lets you open both local development servers (`localhost`) and public websites directly inside your editor without switching windows—using **zero bundled browser binaries** and **strict process/profile isolation**.

## Key Features

- **Hybrid Rendering Engine**
  - **Localhost (`iframe` Sandbox):** Near-zero overhead for `localhost` / `127.0.0.1` dev servers.
  - **Public Web (Isolated CDP):** Streams pages from your system's existing Chrome, Edge, Chromium, or Brave via Chrome DevTools Protocol (CDP), bypassing `X-Frame-Options` restrictions without insecure header-stripping proxies.
- **Security-First Design**
  - **Incognito by Default:** Uses an ephemeral temporary profile deleted automatically on close.
  - **Isolated Persistent Mode:** Optional `persistent` mode stores cookies in extension-private storage—never touching your main browser profile.
  - **Strict URL & SSRF Guard:** Blocks `file://`, `javascript:`, `data:`, `vscode:`, cloud metadata (`169.254.169.254`), and private LAN IPs by default.
  - **Strict Webview CSP:** Nonce-based scripts, validated `postMessage` IPC schemas, and silent downloads denied.
- **Cross-Platform & Lightweight:** Works on Windows, macOS, and Linux with only a single runtime dependency (`ws`).

## Commands

| Command | Description |
| --- | --- |
| `VS Browser: Open Browser` | Opens a new browser panel at `vsBrowser.homeUrl`. |
| `VS Browser: Open URL...` | Prompts for a URL and opens it in a new panel. |
| `VS Browser: Wipe Session Data` | Clears all session cookies, cache, and isolated profile data. |

## Configuration

| Setting | Default | Description |
| --- | --- | --- |
| `vsBrowser.homeUrl` | `https://duckduckgo.com` | Default URL when opening VS Browser. |
| `vsBrowser.renderMode` | `hybrid` | `hybrid` (iframe for localhost, CDP for public), `cdp`, or `iframe`. |
| `vsBrowser.sessionMode` | `incognito` | `incognito` (auto-wiped) or `persistent` (isolated storage). |
| `vsBrowser.allowPrivateNetwork` | `false` | Allow RFC1918 LAN IPs (`10.x`, `172.16.x`, `192.168.x`). |
| `vsBrowser.allowHttp` | `true` | Allow unencrypted `http://` URLs (shows warning badge). |
| `vsBrowser.executablePath` | `""` | Custom path to Chrome/Edge/Chromium binary (auto-detected if empty). |
| `vsBrowser.screencastQuality` | `75` | JPEG quality (`30`–`95`) for CDP screencast frames. |

## Development

```bash
npm install
npm run typecheck
npm test
npm run compile
```

Press `F5` in VS Code / Antigravity to launch an Extension Development Host.

## Security

See [SECURITY.md](SECURITY.md) for the threat model, isolation guarantees, and vulnerability reporting instructions.

## License

[MIT](LICENSE)
