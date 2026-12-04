# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-04

### Added
- Initial release of VS Browser for VS Code and Antigravity.
- Hybrid rendering engine: sandboxed `iframe` for `localhost` and isolated CDP screencast for public sites.
- Cross-platform browser auto-detection for Windows, macOS, and Linux (Chrome, Edge, Chromium, Brave).
- Strict URL/SSRF guard, nonce-based Webview CSP, and bounded IPC message validation.
- Incognito (default) and isolated persistent session modes with one-click session wipe.
