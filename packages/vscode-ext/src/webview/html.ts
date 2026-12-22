import fs from "node:fs";
import path from "node:path";

import * as vscode from "vscode";

export type WebviewShellMode = "panel" | "sidebar";

export function randomNonce(): string {
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let text = "";
  for (let i = 0; i < 32; i++) {
    text += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return text;
}

export function buildCsp(webview: vscode.Webview, nonce: string): string {
  return [
    "default-src 'none'",
    `img-src ${webview.cspSource} data:`,
    `font-src ${webview.cspSource}`,
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `script-src 'nonce-${nonce}' ${webview.cspSource}`,
  ].join("; ");
}

export function buildWebviewHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  mode: WebviewShellMode,
): string {
  const distDir = vscode.Uri.joinPath(extensionUri, "webview-ui", "dist");
  const indexPath = path.join(distDir.fsPath, "index.html");
  const nonce = randomNonce();
  const csp = buildCsp(webview, nonce);

  const modeBootstrap = `<script nonce="${nonce}">window.__SESSION_HUB_MODE__=${JSON.stringify(mode)};</script>`;

  if (!fs.existsSync(indexPath)) {
    return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" />
<meta http-equiv="Content-Security-Policy" content="${csp}">
<title>Session Hub</title></head>
<body>
  <p>Webview UI 尚未构建。请执行 <code>pnpm --filter @session-hub/webview-ui build</code>。</p>
  ${modeBootstrap}
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    vscode.postMessage({ type: 'init' });
  </script>
</body></html>`;
  }

  const html = fs.readFileSync(indexPath, "utf8");
  let withCsp = injectCsp(html, csp, webview, distDir);
  withCsp = withCsp.replace(/<head>/i, `<head>\n${modeBootstrap}\n`);
  return withCsp.replace(/<script(\s|>)/i, `<script nonce="${nonce}"$1`);
}

function injectCsp(
  html: string,
  csp: string,
  webview: vscode.Webview,
  distDir: vscode.Uri,
): string {
  const base = webview.asWebviewUri(distDir);
  let out = html;
  const cspTag = `<meta http-equiv="Content-Security-Policy" content="${csp}">`;
  if (/<meta[^>]+Content-Security-Policy/i.test(out)) {
    out = out.replace(/<meta[^>]+Content-Security-Policy[^>]*>/i, cspTag);
  } else {
    out = out.replace(/<head>/i, `<head>\n${cspTag}\n<base href="${base}/">`);
  }
  return out.replace(/(src|href)="\.?\//g, `$1="${base}/`);
}