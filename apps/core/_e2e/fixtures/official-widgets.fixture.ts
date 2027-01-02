import type { Locator } from '@playwright/test';
import { test as base } from './editor.fixture';
import { WidgetsPage } from './widgets.fixture';

export const DOCUMENT = 'upmade.document';
export const SPREADSHEET = 'upmade.spreadsheet';

/** Controls the page `/e2e/official-widgets`, where the document and the spreadsheet are registered. */
export class OfficialWidgetsPage extends WidgetsPage {
  override async open(path = '/e2e/official-widgets') {
    await super.open(path);
  }

  async callWidget<R = any>(id: string, action: string, input: object = {}): Promise<R> {
    return this.page.evaluate(
      ([objectId, name, value]) => (document.querySelector('upmade-editor') as any).callWidget(objectId, name, value),
      [id, action, input] as const,
    );
  }

  async exportWidget(id: string, format: string): Promise<{ name: string; type: string; content: Buffer }> {
    const { base64, ...file } = await this.page.evaluate(
      async ([objectId, name]) => {
        const exported: File = await (document.querySelector('upmade-editor') as any).exportWidget(objectId, name);
        const url = await new Promise<string>(resolve => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.readAsDataURL(exported);
        });
        return { name: exported.name, type: exported.type, base64: url.slice(url.indexOf(',') + 1) };
      },
      [id, format] as const,
    );
    return { ...file, content: Buffer.from(base64, 'base64') };
  }

  /** The same board in another tab, with the widget running and selected. */
  async openSecondTab(id: string): Promise<OfficialWidgetsPage> {
    const other = new OfficialWidgetsPage(await this.page.context().newPage());
    await other.open();
    await other.waitForWidget(id);
    await other.selectWidget(id);
    return other;
  }

  /** A cell of a spreadsheet by its name, such as `B4`. Works for the columns A to Z. */
  cell(id: string, name: string): Locator {
    const column = name.charCodeAt(0) - 63;
    return this.frame(id).locator(`[role=row][aria-rowindex="${Number(name.slice(1)) + 1}"] [role=gridcell][aria-colindex="${column}"]`);
  }
}

export const test = base.extend<{ widgets: OfficialWidgetsPage }>({
  widgets: async ({ page }, use, testInfo) => {
    testInfo.skip(!testInfo.project.name.startsWith('core-react'), 'The widgets are the same in all frameworks.');
    const widgets = new OfficialWidgetsPage(page);
    await widgets.open();
    await use(widgets);
  },
});

export { expect } from '@playwright/test';
