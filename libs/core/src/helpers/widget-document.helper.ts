import { UPMADE_WIDGET_DRAG_ATTRIBUTE, createWidgetBootstrapScript } from '../classes/objects/widget-bootstrap.script';
import type { UpmadeWidgetContent } from '../interfaces/widget.interface';

const BASE_STYLE = [
  'html{overscroll-behavior:none;touch-action:pan-x pan-y}',
  'html,body{margin:0;height:100%}',
  'body{background:var(--upmade-color-background);color:var(--upmade-color-text);font-family:var(--upmade-font-family)}',
  `[${UPMADE_WIDGET_DRAG_ATTRIBUTE}]{touch-action:none;-webkit-user-select:none;user-select:none}`,
].join('');

export interface UpmadeWidgetDocumentOptions {
  /** The servers the widget may reach, as host names with an optional port. */
  approvedHosts: readonly string[];
  /** See `createWidgetBootstrapScript`. Letters and digits. */
  token: string;
}

/** Builds the page that runs a widget. It never contains data of the board: the widget gets that over its port. */
export class UpmadeWidgetDocumentHelper {
  static build({ html = '', css = '', script }: UpmadeWidgetContent, { approvedHosts, token }: UpmadeWidgetDocumentOptions): string {
    // As JSON without any "<", the code can't end the script it is in, whatever it contains.
    const code = JSON.stringify(script).replace(/</g, '\\u003c');
    return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${UpmadeWidgetDocumentHelper.getContentSecurityPolicy(approvedHosts)}">
<style>${BASE_STYLE}</style>
<style>${css.replace(/<\/style/gi, '<\\/style')}</style>
<script>${createWidgetBootstrapScript(token)}</script>
</head>
<body>
${html}
<script>{
const script = document.createElement('script');
script.type = 'module';
script.textContent = ${code};
document.currentScript.replaceWith(script);
}</script>
</body>
</html>`;
  }

  /** Nothing may be loaded but what the page already contains, and the approved servers. */
  static getContentSecurityPolicy(approvedHosts: readonly string[]): string {
    return [
      "default-src 'none'",
      "script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:",
      "style-src 'unsafe-inline'",
      'img-src data: blob:',
      'font-src data:',
      'media-src data: blob:',
      'worker-src blob:',
      ['connect-src data: blob:', ...approvedHosts.flatMap(host => [`https://${host}`, `wss://${host}`])].join(' '),
      "frame-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
    ].join('; ');
  }
}
