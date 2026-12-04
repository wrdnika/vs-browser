import * as vscode from 'vscode';
import { getSettings } from './config/settings';
import { wipePersistentProfile } from './browser/profileManager';
import { BrowserPanel } from './webview/browserPanel';

const activePanels = new Set<BrowserPanel>();

function openPanel(context: vscode.ExtensionContext, targetUrl: string): void {
  const panel = new BrowserPanel(context, targetUrl, (closed) => {
    activePanels.delete(closed);
  });
  activePanels.add(panel);
}

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('vsBrowser.open', () => {
      const settings = getSettings();
      openPanel(context, settings.homeUrl);
    }),

    vscode.commands.registerCommand('vsBrowser.openUrl', async () => {
      const settings = getSettings();
      const input = await vscode.window.showInputBox({
        prompt: 'Enter URL to open in VS Browser',
        placeHolder: 'https://example.com or localhost:3000',
        value: settings.homeUrl,
      });
      if (input !== undefined) {
        openPanel(context, input);
      }
    }),

    vscode.commands.registerCommand('vsBrowser.wipeSession', async () => {
      for (const panel of activePanels) {
        await panel.wipeSession();
      }
      wipePersistentProfile(context.globalStorageUri.fsPath);
      void vscode.window.showInformationMessage('VS Browser: All session data wiped.');
    })
  );
}

export function deactivate(): void {
  for (const panel of activePanels) {
    panel.dispose();
  }
  activePanels.clear();
}
