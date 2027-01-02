import { expect, test as base, type FrameLocator, type Locator, type Page } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { startDevServer } from '../dist/dev/server.js';
import { config, createChecklist, createPackage, removePackages, writeFiles } from '../src/test-utils/package.js';

interface Dev {
  root: string;
  url: string;
  /** What the terminal shows. */
  output: string[];
  /** Changes a file like an editor does. */
  edit(file: string, from: string, to: string): Promise<void>;
  /** Opens the page and waits until the widget can be used. */
  open(): Promise<FrameLocator>;
}

const test = base.extend<{ start: (root: string) => Promise<Dev> }>({
  start: async ({ page }, use, { parallelIndex }) => {
    const servers: { close(): Promise<void> }[] = [];
    await use(async root => {
      const output: string[] = [];
      const print = (message: string) => void output.push(message);
      const server = await startDevServer({ root, port: 5400 + parallelIndex * 10, log: print, warn: print });
      servers.push(server);
      return {
        root,
        url: server.url,
        output,
        async edit(file, from, to) {
          const content = await readFile(path.join(root, file), 'utf8');
          expect(content).toContain(from);
          await writeFile(path.join(root, file), content.replace(from, to));
        },
        async open() {
          await page.goto(server.url);
          await expect(getStatus(page)).toHaveText('Ready');
          return getWidget(page);
        },
      };
    });
    await page.close();
    await Promise.all(servers.map(server => server.close()));
    await removePackages();
  },
});

const getStatus = (page: Page): Locator => page.locator('header .status');
const getWidget = (page: Page, board = 'You'): FrameLocator => page.getByRole('region', { name: board }).frameLocator('iframe');
const openTab = (page: Page, name: string) => page.getByRole('tab', { name }).click();
const addTask = async (widget: FrameLocator, text: string) => {
  await widget.getByLabel('New task').fill(text);
  await widget.getByRole('button', { name: 'Add' }).click();
};
/** A widget can only be used after it has been selected on the board. */
const select = async (page: Page) => {
  const box = (await page.getByRole('region', { name: 'You' }).locator('iframe').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height - 10);
};

/** A widget with a button for every line of code. Their errors should name the lines in `src/main.ts`. */
const createButtons = (buttons: Record<string, string>) => `import { connect } from '@upmade/widget/client';
const widget = await connect<any>();
function add(label: string, run: () => unknown) {
  const button = document.createElement('button');
  button.textContent = label;
  button.onclick = () => void run();
  document.body.append(button);
}
${Object.entries(buttons)
  .map(([label, code]) => `add('${label}', async () => { ${code} });`)
  .join('\n')}
widget.ready();
`;

test('shows the widget and follows its files while the data stays', async ({ page, start }) => {
  const { edit, open, output, url } = await start(await createChecklist());
  const widget = await open();
  expect(output[0]).toMatch(/^Bundled acme\.checklist in \d+ ms\.$/);
  await select(page);
  await addTask(widget, 'Buy milk');
  await expect(page.getByRole('textbox', { name: 'Data' })).toHaveValue(/"text": "Buy milk"/);

  await edit('src/main.ts', '>Add</button>', '>Append</button>');
  await expect(widget.getByRole('button', { name: 'Append' })).toBeVisible();
  await expect(widget.getByLabel('Task', { exact: true })).toHaveValue('Buy milk');

  await edit('widget.config.ts', "en: 'Checklist'", "en: 'Shopping'");
  await expect(page.getByText('Shopping')).toBeVisible();

  await edit('src/main.ts', 'function addNewTask() {', 'function addNewTask( {');
  await expect(page.getByRole('alert')).toContainText(/src\/main\.ts:\d+:\d+: /);
  await expect(page.getByRole('alert')).toContainText('The board shows the last code that worked.');
  await expect(widget.getByLabel('Task', { exact: true })).toHaveValue('Buy milk');
  await edit('src/main.ts', 'function addNewTask( {', 'function addNewTask() {');
  await expect(page.getByRole('alert')).toBeHidden();

  await page.goto(url);
  await expect(getWidget(page).getByLabel('Task', { exact: true })).toHaveValue('Buy milk');
});

test('changes the data as JSON and undoes it', async ({ page, start }) => {
  const { open } = await start(await createChecklist());
  const widget = await open();
  const data = page.getByRole('textbox', { name: 'Data' });
  const title = widget.getByLabel('Title');
  await expect(page.getByText('Version 1, 28 of 8,000,000 characters')).toBeVisible();

  await data.fill('{ "title": "Shopping", "items": {} }');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(title).toHaveValue('Shopping');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(title).toHaveValue('To do');
  await expect(data).toHaveValue(/"title": "To do"/);
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(title).toHaveValue('Shopping');

  const panel = page.getByRole('tabpanel', { name: 'Data' });
  await data.fill('{\n  "title": "Shopping",\n}');
  await data.press('Control+Enter');
  await expect(panel).toContainText(/This is not valid JSON\. .*line 3/);
  await data.fill('{ "title": 1, "items": {} }');
  await data.press('Control+Enter');
  await expect(panel).toContainText('"title" must be');
  await expect(title).toHaveValue('Shopping');
  await page.getByRole('button', { name: 'Discard' }).click();
  await expect(data).toHaveValue(/"title": "Shopping"/);

  await page.getByLabel('Load other data').selectOption('Initial data');
  await expect(title).toHaveValue('To do');
});

test('runs actions and exports', async ({ page, start }) => {
  const { open } = await start(await createChecklist());
  const widget = await open();
  await openTab(page, 'Actions');
  const input = page.getByLabel('Input');
  await expect(input).toHaveValue(/Buy milk/);
  await page.getByRole('button', { name: 'Run as agent' }).click();
  await expect(page.getByLabel('Result')).toHaveText('{ "added": 2 }', { useInnerText: false });
  await expect(page.getByText(/^Done in \d+ ms with 11 characters\.$/)).toBeVisible();
  await expect(widget.getByLabel('Task', { exact: true })).toHaveCount(2);

  await input.fill('{ "texts": [] }');
  await page.getByRole('button', { name: 'Run as app' }).click();
  await expect(page.getByRole('tabpanel', { name: 'Actions' })).toContainText('"input.texts" must have at least 1 item.');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'txt' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('Checklist.txt');
  expect(await readFile(await file.path(), 'utf8')).toBe('To do\n[ ] Buy milk\n[ ] Call Anna');
});

test('shows a second person on the same board', async ({ page, start }) => {
  const { open } = await start(await createChecklist());
  const widget = await open();
  await page.getByLabel('Second board').check();
  const other = getWidget(page, 'Somebody else');
  await expect(other.getByLabel('Title')).toHaveValue('To do');
  await select(page);
  await addTask(widget, 'Buy milk');
  await expect(other.getByLabel('Task', { exact: true })).toHaveValue('Buy milk');

  const delay = page.getByLabel('Delay between the boards');
  await delay.selectOption('Offline');
  await addTask(widget, 'Call Anna');
  await expect(widget.getByLabel('Task', { exact: true })).toHaveCount(2);
  await page.waitForTimeout(300);
  await expect(other.getByLabel('Task', { exact: true })).toHaveCount(1);
  await delay.selectOption('No delay');
  await expect(other.getByLabel('Task', { exact: true })).toHaveCount(2);

  await page.getByLabel('Second board').uncheck();
  await expect(page.getByRole('region', { name: 'Somebody else' })).toBeHidden();
});

test('changes the theme, the language, the size, the name and whether the data can change', async ({ page, start }) => {
  const { open } = await start(
    await createPackage({
      'src/main.ts': `import { connect } from '@upmade/widget/client';
const widget = await connect();
const render = () => {
  const { locale, readOnly, theme } = widget.context;
  document.body.textContent = [locale, theme.name, readOnly ? 'read-only' : 'writable', innerWidth].join(' ');
};
widget.onContextChange(render);
addEventListener('resize', render);
render();
widget.ready();
`,
    }),
  );
  const body = (await open()).locator('body');
  await expect(body).toHaveText('en light writable 100');
  await page.getByLabel('Dark').check();
  await expect(body).toHaveText('en dark writable 100');
  await page.getByLabel('Language').selectOption('Deutsch');
  await expect(body).toHaveText('de dark writable 100');

  await openTab(page, 'Setup');
  await page.getByLabel('Read-only').check();
  await expect(body).toHaveText('de dark read-only 100');
  await page.getByRole('button', { name: 'Reload the widget' }).click();
  await expect(body).toHaveText('de dark read-only 100');
  await page.getByLabel('width').fill('150');
  await page.getByLabel('width').press('Enter');
  await expect(body).toHaveText('de dark read-only 150');
  await page.getByLabel('Name').fill('My board');
  await page.getByLabel('Name').press('Enter');
  await expect(page.getByRole('region', { name: 'You' })).toContainText('My board');
});

test('says what a widget does that no board allows, and where errors come from', async ({ page, start }) => {
  const { open, output } = await start(
    await createPackage({
      'src/main.ts': createButtons({
        throw: "throw new Error('Boom');",
        alert: "alert('Hi');",
        fetch: "await fetch('https://acme.test/data').catch(() => 0);",
        update: 'widget.data.update(1);',
        many: 'for (let i = 0; i < 9; i++) { widget.data.update({ i }); await new Promise(r => setTimeout(r, 55)); }',
        resource: "await widget.resources.import('tool').then((tool: any) => tool.fail());",
        link: "document.body.insertAdjacentHTML('beforeend', '<a href=\"https://acme.test/\">Website</a>');",
      }),
      'src/tool.ts': "export function fail() {\n  throw new Error('Broken tool');\n}\n",
      'widget.config.ts': config(
        "resources: { tool: './src/tool.ts' }, size: { width: 400, height: 100 },",
      ).replace('size: { width: 100, height: 100 },', ''),
    }),
  );
  const widget = await open();
  const click = (name: string) => widget.getByRole('button', { name }).click();
  await select(page);
  await click('throw');
  await expect(page.getByRole('tab', { name: 'Log' })).toContainText('1');
  await openTab(page, 'Log');
  const log = page.getByRole('log');
  await expect(log).toContainText('Boom');
  await expect(log).toContainText('src/main.ts:9:');
  expect(output.join('\n')).toMatch(/acme\.test: Boom\n.*src\/main\.ts:9:/);

  await click('alert');
  await expect(log).toContainText('alert() does nothing in a widget.');
  await click('fetch');
  await expect(log).toContainText("The widget can't reach acme.test.");
  await click('many');
  await expect(log).toContainText('The widget sent 9 updates within a second');
  await click('resource');
  await expect(log).toContainText('src/tool.ts:2:');
  await click('link');
  await widget.getByRole('link').click();
  await expect(log.getByText('https://acme.test/', { exact: false })).toHaveText(/^The link to https:\/\/acme\.test\/ doesn't work/);

  await page.getByLabel('Show').selectOption('Messages');
  await expect(log).toContainText(/Widget → board: upmade\/data\/update \(\d+ ms\)/);
  await expect(log).not.toContainText('Boom');
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(log).not.toContainText('upmade/data/update');
});

test('runs workers and stores files without complaints', async ({ page, start }) => {
  const { open } = await start(
    await createPackage({
      'src/main.ts': `import { connect } from '@upmade/widget/client';
const widget = await connect();
const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
worker.onmessage = async ({ data }) => {
  const file = await widget.assets.get(await widget.assets.put(new Blob([data])));
  document.body.textContent = await file.text();
};
worker.postMessage(20);
widget.ready();
`,
      'src/worker.ts': "onmessage = ({ data }) => postMessage(data * 2 + ' from the worker');",
    }),
  );
  await expect((await open()).locator('body')).toHaveText('40 from the worker');
  await expect(page.getByRole('tab', { name: /^Log/ })).toHaveText('Log');
});

test('provides the services and servers of widget.dev.ts', async ({ page, start }) => {
  const { edit, open } = await start(
    await createPackage({
      'src/main.ts': createButtons({
        ask: "document.title = String((await widget.services.call('rates', { base: 'EUR' })).usd); console.log(document.title);",
      }),
      'widget.config.ts': config(`permissions: {
        network: [{ host: 'api.acme.test', reason: 'Loads rates.' }],
        services: { rates: { reason: 'Gets rates.' } },
      }`),
      'widget.dev.ts': `import { defineDev } from '@upmade/widget-kit/dev';
import { widget } from './widget.config';
export default defineDev({ widget, services: { rates: async () => ({ usd: 1.08 }) } });
`,
    }),
  );
  const widget = await open();
  const ask = async () => {
    await select(page);
    await widget.getByRole('button', { name: 'ask' }).click();
  };
  await ask();
  await openTab(page, 'Log');
  const log = page.getByRole('log');
  await expect(log).toContainText('1.08');
  await expect(log).toContainText(/runs without access to these servers:\s+- api\.acme\.test: Loads rates\.\s+widget\.dev\.ts/);

  await edit('widget.dev.ts', '1.08', '2.5');
  await expect(async () => {
    await ask();
    await expect(log).toContainText('2.5', { timeout: 500 });
  }).toPass();

  await openTab(page, 'Setup');
  await expect(page.getByText("widget.dev.ts doesn't provide it.")).toHaveCount(1);
  await page.getByLabel('rates', { exact: false }).first().uncheck();
  await ask();
  await openTab(page, 'Log');
  await expect(log).toContainText(`The app doesn't provide the service "rates".`);
});

test('converts data of an older version and shows several widgets', async ({ page, start }) => {
  const root = await createPackage({
    'widget.config.ts': `import { defineWidget } from '@upmade/widget';
const shared = { description: 'A test.', size: { width: 200, height: 100 } };
export const first = defineWidget({
  ...shared, id: 'acme.first', title: 'First', entry: './src/main.ts',
  data: { version: 2, schema: { type: 'object', required: ['title'], properties: { title: { type: 'string' } } }, initial: { title: 'New' } },
});
export const second = defineWidget({
  ...shared, id: 'acme.second', title: 'Second', entry: './src/second.ts',
  data: { version: 1, schema: { type: 'object' }, initial: {} },
});
`,
    'src/main.ts': `import { connect } from '@upmade/widget/client';
const widget = await connect<any>({ migrations: { 2: ({ name }: any) => ({ title: name }) } });
const render = () => (document.body.textContent = widget.data.get().title);
widget.data.subscribe(render);
render();
widget.ready();
`,
    'src/second.ts': `import { connect } from '@upmade/widget/client';
const widget = await connect();
document.body.textContent = 'The second';
widget.ready();
`,
  });
  await writeFiles(root, { 'samples/acme.first/v1.json': '{ "name": "Old" }' });
  const { open } = await start(root);
  const body = (await open()).locator('body');
  await expect(body).toHaveText('New');
  await page.getByLabel('Load other data').selectOption('Sample of version 1');
  await expect(body).toHaveText('Old');
  await expect(page.getByRole('textbox', { name: 'Data' })).toHaveValue(/"title": "Old"/);
  await expect(page.getByText(/^Version 2,/)).toBeVisible();

  await page.getByLabel('Widget', { exact: true }).selectOption('acme.second');
  await expect(body).toHaveText('The second');
  await page.getByLabel('Widget', { exact: true }).selectOption('acme.first');
  await expect(body).toHaveText('Old');
});
