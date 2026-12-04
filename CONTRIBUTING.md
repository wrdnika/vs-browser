# Contributing to VS Browser

Thank you for your interest in contributing to VS Browser!

## Getting Started

1. Fork the repository and clone it locally:
   ```bash
   git clone https://github.com/wrdnika/vs-browser.git
   cd vs-browser
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run checks before making changes:
   ```bash
   npm run typecheck
   npm test
   npm run compile
   ```

## Coding & Security Standards

- **Strict TypeScript:** All code must pass `tsc --noEmit` with `strict: true` and no `any` escapes.
- **Minimal Dependencies:** Avoid adding runtime npm packages unless strictly necessary.
- **Security First:** Any changes to URL handling, Webview HTML/CSP, IPC messages, or browser process spawning must include unit tests and preserve all isolation guarantees.
- **Clean Architecture:** Keep modules small, single-purpose, and free of duplicated logic.

## Submitting Pull Requests

1. Create a descriptive feature or fix branch (`feat/...`, `fix/...`, `security/...`).
2. Add or update unit tests in `test/` for your changes.
3. Ensure `npm run typecheck`, `npm test`, and `npm run package` all pass.
4. Open a Pull Request explaining the change and its security/performance impact.
