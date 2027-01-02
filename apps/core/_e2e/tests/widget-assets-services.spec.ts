import type { Browser, Locator, Page } from '@playwright/test';
import { WidgetsPage, expect, test as base } from '../fixtures/widgets.fixture';

const PHOTO = 'acme.photo';
const SERVICE = 'remove-background';

interface PhotoData {
  name?: string;
  original?: { $asset: string };
  cutout?: { $asset: string };
}

/** Controls the page `/e2e/widget-assets`: two boards, the photo widget and a service that removes its background. */
class PhotoPage extends WidgetsPage {
  async addPhoto(): Promise<string> {
    return this.addActiveWidget(PHOTO);
  }

  /** Chooses a photo of 60 x 40 pixels in the widget: a blue square on an orange background. */
  async choosePhoto(id: string) {
    const [chooser] = await Promise.all([this.page.waitForEvent('filechooser'), this.frame(id).getByRole('button', { name: 'Add a photo' }).click()]);
    await chooser.setFiles({ name: 'mug.png', mimeType: 'image/png', buffer: await this.drawPhoto() });
    await this.expectPhoto(id);
  }

  async expectPhoto(id: string) {
    await expect.poll(() => this.sizeOf(this.frame(id).locator('.before'))).toEqual([60, 40]);
  }

  async removeBackground(id: string) {
    await this.frame(id).getByRole('button', { name: 'Remove background' }).click();
  }

  sizeOf(image: Locator): Promise<number[]> {
    return image.evaluate(({ naturalWidth, naturalHeight }: HTMLImageElement) => [naturalWidth, naturalHeight]);
  }

  /** Replaces what the app provides for the photo widget. `body` is the body of `async (input, context) => { … }`. */
  async provide(body: string | null) {
    await this.page.evaluate(([name, code]) => {
      const editor = document.querySelector('upmade-editor') as any;
      const [{ widget }] = editor.widgets;
      const AsyncFunction = (async () => undefined).constructor as FunctionConstructor;
      editor.widgets = [{ widget, services: code === null ? {} : { [name]: AsyncFunction('input', 'context', code) } }];
    }, [SERVICE, body] as const);
  }

  async openBoard(workspaceId: string) {
    await this.setProps({ activeWorkspaceId: workspaceId });
    await this.page.waitForFunction(id => (document.querySelector('upmade-engine') as any).core.store.state.activeWorkspace?.id === id, workspaceId);
    await this.page.evaluate(() => (document.querySelector('upmade-engine') as any).core.store.objects.whenFullySynced());
  }

  /** The ID of the only widget on the board. */
  async findWidget(): Promise<string> {
    const find = async () => (await this.getAllObjects<{ id: string; __class__: string }>()).filter(object => object.__class__ === 'UpmadeWidgetObject').map(object => object.id);
    await expect.poll(find).toHaveLength(1);
    return (await find())[0];
  }

  private async drawPhoto(): Promise<Buffer> {
    const url = await this.page.evaluate(() => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 60, height: 40 });
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#f2a65a';
      context.fillRect(0, 0, 60, 40);
      context.fillStyle = '#1f5f8b';
      context.fillRect(20, 10, 20, 20);
      return canvas.toDataURL('image/png');
    });
    return Buffer.from(url.split(',')[1], 'base64');
  }
}

/** The alpha of the corner and the middle of a picture. */
function readAlpha(page: Page, png: Buffer): Promise<number[]> {
  return page.evaluate(async base64 => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
    context.drawImage(image, 0, 0);
    return [context.getImageData(0, 0, 1, 1).data[3], context.getImageData(image.width / 2, image.height / 2, 1, 1).data[3]];
  }, png.toString('base64'));
}

/** Opens the page as somebody else, who has nothing stored. */
async function openElsewhere(browser: Browser, baseURL: string): Promise<PhotoPage> {
  const context = await browser.newContext({ baseURL });
  const photos = new PhotoPage(await context.newPage());
  await photos.open('/e2e/widget-assets');
  return photos;
}

const test = base.extend<{ photos: PhotoPage }>({
  photos: async ({ page }, use) => {
    const photos = new PhotoPage(page);
    await photos.open('/e2e/widget-assets');
    await use(photos);
  },
});

test.beforeEach(({}, testInfo) => {
  testInfo.skip(!testInfo.project.name.startsWith('core-react'), 'The widget runtime is the same in all frameworks.');
});

test.describe('Files of widgets', () => {
  test('a photo survives a reload, and undo and redo show it at once', async ({ photos, page }) => {
    const id = await photos.addPhoto();
    await photos.choosePhoto(id);
    expect(await photos.readData<PhotoData>(id)).toEqual({ name: 'mug', original: { $asset: expect.any(String) } });

    await page.reload();
    await photos.open('/e2e/widget-assets');
    await photos.waitForWidget(id);
    await photos.expectPhoto(id);

    await photos.selectWidget(id);
    await photos.removeBackground(id);
    await expect.poll(async () => (await photos.readData<PhotoData>(id)).cutout).toBeDefined();
    await photos.frame(id).getByRole('button', { name: 'Undo' }).click();
    await expect.poll(async () => (await photos.readData<PhotoData>(id)).cutout).toBeUndefined();
    await expect(photos.frame(id).getByRole('button', { name: 'Remove background' })).toBeVisible();
    await photos.expectPhoto(id);
  });

  test('another tab shows the photo', async ({ photos, context }) => {
    const id = await photos.addPhoto();
    const other = new PhotoPage(await context.newPage());
    await other.open('/e2e/widget-assets');
    await other.waitForWidget(id);

    await photos.page.bringToFront();
    await photos.choosePhoto(id);
    await other.expectPhoto(id);
  });

  test('an exported board contains the photo', async ({ photos, browser, baseURL }) => {
    const id = await photos.addPhoto();
    await photos.choosePhoto(id);
    await photos.removeBackground(id);
    await expect.poll(async () => (await photos.readData<PhotoData>(id)).cutout).toBeDefined();
    const json = await photos.page.evaluate(() => (document.querySelector('upmade-editor') as any).exportAsJson());

    const other = await openElsewhere(browser, baseURL!);
    await other.page.evaluate(text => (document.querySelector('upmade-editor') as any).importFromJson(text), json);
    const copy = await other.findWidget();
    await other.waitForWidget(copy);
    await other.expectPhoto(copy);
    await expect.poll(() => other.sizeOf(other.frame(copy).locator('.after'))).toEqual([60, 40]);
    await other.page.context().close();
  });

  test('a copy shows the photo on the same and on another board', async ({ photos }) => {
    const id = await photos.addPhoto();
    await photos.choosePhoto(id);
    await photos.selectWidget(id);
    await photos.page.evaluate(() => (document.querySelector('upmade-editor') as any).copy());
    const paste = () => photos.page.evaluate(() => (document.querySelector('upmade-editor') as any).paste(600, 300));

    await paste();
    const findAll = async () => (await photos.getAllObjects<{ id: string; __class__: string }>()).filter(object => object.__class__ === 'UpmadeWidgetObject');
    await expect.poll(async () => (await findAll()).length).toBe(2);
    const copy = (await findAll()).find(object => object.id !== id)!.id;
    await photos.waitForWidget(copy);
    await photos.expectPhoto(copy);

    await photos.openBoard('more-photos');
    await paste();
    const other = await photos.findWidget();
    await photos.waitForWidget(other);
    await photos.expectPhoto(other);
  });

  test('a photo that is missing is reported, and can be replaced', async ({ photos }) => {
    const id = await photos.addActiveWidget(PHOTO, { data: { original: { $asset: 'lost' } } });

    await expect(photos.frame(id).getByRole('alert')).toHaveText('The photo could not be found.');
    await expect(photos.frame(id).getByRole('button', { name: 'Replace photo' })).toBeVisible();
  });

  test('a file downloads under a safe name, for a person only', async ({ photos, page }) => {
    const id = await photos.addPhoto();
    await photos.choosePhoto(id);
    await photos.removeBackground(id);
    await expect(photos.frame(id).getByRole('button', { name: 'Compare' })).toBeVisible();
    await page.evaluate(objectId => (document.querySelector('upmade-editor') as any).updateWidget(objectId, { name: '../a: b' }), id);

    const [download] = await Promise.all([page.waitForEvent('download'), photos.frame(id).getByRole('button', { name: 'Download as PNG' }).click()]);
    expect(download.suggestedFilename()).toBe('-a- b.png');
    const chunks: Buffer[] = [];
    for await (const chunk of await download.createReadStream()) {
      chunks.push(chunk as Buffer);
    }
    expect(await readAlpha(page, Buffer.concat(chunks))).toEqual([0, 255]);

    let downloads = 0;
    page.on('download', () => downloads++);
    await photos.registerWidget({
      id: 'test.saver',
      script: `
        const blob = new Blob(['x']);
        const id = 1;
        open.set(id, message => report({ code: message.error?.data.code ?? 'saved' }));
        port.postMessage([JSON.stringify({ jsonrpc: '2.0', id, method: 'ui/download-file', params: { name: 'x.txt', blob: { $blob: 0 } } }), blob]);`,
    });
    const saver = await photos.addWidget('test.saver', { x: 600, y: 100 });
    await expect.poll(() => photos.readData(saver)).toEqual({ code: 'not-allowed' });
    expect(downloads).toBe(0);
  });
});

test.describe('Services of the app', () => {
  test('a widget gets the result of a service', async ({ photos }) => {
    const id = await photos.addPhoto();
    await photos.choosePhoto(id);
    await photos.removeBackground(id);

    await photos.frame(id).getByRole('button', { name: 'Compare' }).click();
    await expect(photos.frame(id).getByText('Before')).toBeVisible();
    await photos.frame(id).getByRole('slider', { name: 'Compare before and after' }).fill('20');
    await expect.poll(() => photos.frame(id).locator('.before').evaluate(image => getComputedStyle(image).clipPath)).toBe('inset(0px 80% 0px 0px)');
  });

  test('an action of an agent uses the service as the agent', async ({ photos, page }) => {
    const id = await photos.addPhoto();
    await photos.choosePhoto(id);
    await photos.provide('globalThis.callers = [...(globalThis.callers ?? []), context.caller]; return input;');
    await photos.removeBackground(id);
    await expect.poll(() => page.evaluate(() => (globalThis as any).callers)).toEqual(['user']);

    await page.evaluate(async objectId => {
      const { session } = (document.querySelector('upmade-engine') as any).core.store.objects.findById(objectId);
      await session.callAction('remove_background', {}, { caller: 'agent' });
      await session.callAction('remove_background', {});
    }, id);
    expect(await page.evaluate(() => (globalThis as any).callers)).toEqual(['user', 'agent', 'app']);
  });

  test('a widget shows why a service failed', async ({ photos }) => {
    const id = await photos.addPhoto();
    await photos.choosePhoto(id);

    await photos.provide('throw new Error("No credits left.");');
    await photos.removeBackground(id);
    await expect(photos.frame(id).getByRole('alert')).toHaveText('No credits left.');

    await photos.provide('return { image: "nothing" };');
    await photos.removeBackground(id);
    await expect(photos.frame(id).getByRole('alert')).toContainText('returned an invalid result');
    expect((await photos.readData<PhotoData>(id)).cutout).toBeUndefined();
  });

  test('a service stops when the person cancels and when the widget is deleted', async ({ photos, page }) => {
    const id = await photos.addPhoto();
    await photos.choosePhoto(id);
    await photos.provide('globalThis.signal = context.signal; await new Promise(() => undefined);');
    const isStopped = () => page.evaluate(() => (globalThis as any).signal?.aborted);

    await photos.removeBackground(id);
    await expect.poll(isStopped).toBe(false);
    await photos.frame(id).getByRole('button', { name: 'Cancel' }).click();
    await expect.poll(isStopped).toBe(true);
    await expect(photos.frame(id).getByRole('button', { name: 'Remove background' })).toBeVisible();
    await expect(photos.frame(id).getByRole('alert')).toBeHidden();

    await photos.removeBackground(id);
    await expect.poll(isStopped).toBe(false);
    await page.evaluate(async objectId => {
      const editor = document.querySelector('upmade-editor') as any;
      await editor.removeObject(await editor.getObjectById(objectId));
    }, id);
    await expect.poll(isStopped).toBe(true);
  });

  test('a widget works without a service, and the console says how to provide it', async ({ photos, page }) => {
    const messages: string[] = [];
    page.on('console', message => messages.push(message.text()));
    await photos.provide(null);
    const id = await photos.addPhoto();
    await photos.choosePhoto(id);

    await expect(photos.frame(id).getByRole('button', { name: 'Download as PNG' })).toBeVisible();
    await expect(photos.frame(id).getByRole('button', { name: 'Remove background' })).toBeHidden();
    const error = await page.evaluate(async objectId => {
      const { session } = (document.querySelector('upmade-engine') as any).core.store.objects.findById(objectId);
      return session.callAction('remove_background', {}).catch(({ code, message }: { code: string; message: string }) => ({ code, message }));
    }, id);
    expect(error).toEqual({ code: 'failed', message: 'This app cannot remove backgrounds.' });
    expect(messages.filter(message => message.includes(`'${SERVICE}'`) || message.includes(`"${SERVICE}"`))).toHaveLength(1);
  });
});

test('the console says how to approve a server', async ({ photos, page }) => {
  const requests: string[] = [];
  await page.context().route('https://*.acme.example/**', route => {
    requests.push(route.request().url());
    return route.fulfill({ body: 'hello', headers: { 'access-control-allow-origin': '*' } });
  });
  const messages: string[] = [];
  page.on('console', message => messages.push(message.text()));
  await page.evaluate(() => {
    const definition = {
      [Symbol.for('upmade.widget')]: true,
      apiVersion: 1,
      id: 'test.servers',
      title: 'Servers',
      description: 'Used in a test.',
      size: { width: 300, height: 200 },
      data: { version: 1, schema: { type: 'object' }, initial: {} },
      permissions: { network: ['api.acme.example', 'files.acme.example'].map(host => ({ host, reason: `Loads from ${host}.` })) },
      content: async () => ({
        script: `
          const port = globalThis[Symbol.for('upmade.widget.port')];
          const post = (method, params, id) => port.postMessage(JSON.stringify({ jsonrpc: '2.0', id, method, params }));
          const load = host => fetch('https://' + host + '/x').then(response => response.text(), () => 'blocked');
          post('ui/initialize', {}, 1);
          const report = { api: await load('api.acme.example'), files: await load('files.acme.example') };
          post('upmade/data/update', { patches: [report] }, 2);
          post('upmade/ready', {});`,
      }),
    };
    (document.querySelector('upmade-editor') as any).widgets = [{ widget: definition, network: ['api.acme.example'] }];
  });
  const id = await photos.addWidget('test.servers');

  await expect.poll(() => photos.readData(id)).toEqual({ api: 'hello', files: 'blocked' });
  expect(requests).toEqual(['https://api.acme.example/x']);
  const [message, ...others] = messages.filter(text => text.includes('without access to these servers'));
  expect(others).toEqual([]);
  expect(message).toContain("- files.acme.example: Loads from files.acme.example.\nTo allow it, register the widget as { widget, network: ['files.acme.example'] }.");
});

test('pictures of the board show a card in place of a widget', async ({ photos, page }) => {
  const requests: string[] = [];
  await page.context().route('https://icons.example.com/**', route => {
    requests.push(route.request().url());
    return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' });
  });
  // The first icon contains a reference to a server, the second one is such a reference.
  const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" fill="#00ff00"/><image href="https://icons.example.com/inner.svg" width="2" height="2"/></svg>`;
  await photos.registerWidget({ id: 'test.green', icon: `data:image/svg+xml,${encodeURIComponent(icon)}` });
  await photos.registerWidget({ id: 'test.remote', icon: 'https://icons.example.com/icon.svg' });
  const green = await photos.addWidget('test.green', { x: 100, y: 100 });
  await photos.waitForWidget(green);
  const remote = await photos.addWidget('test.remote', { x: 500, y: 100 });
  await photos.waitForWidget(remote);

  const readIcon = () =>
    page.evaluate(async () => {
      const engine = document.querySelector('upmade-engine') as any;
      const image = await createImageBitmap(await (await fetch(await engine.getScreenshot('png'))).blob());
      const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
      context.drawImage(image, 0, 0);
      const scale = image.width / engine.clientWidth;
      return Array.from(context.getImageData(250 * scale, 190 * scale, 1, 1).data);
    });
  await expect.poll(readIcon).toEqual([0, 255, 0, 255]);

  // Its code takes forever to load.
  await page.evaluate(() => {
    const editor = document.querySelector('upmade-editor') as any;
    const { widget } = editor.widgets.find((entry: any) => entry.widget?.id === 'test.green');
    editor.widgets = [...editor.widgets, { ...widget, [Symbol.for('upmade.widget')]: true, id: 'test.loading', content: () => new Promise(() => {}) }];
  });
  await photos.removeObject({ id: green });
  const loading = await photos.addWidget('test.loading', { x: 100, y: 100 });
  await expect.poll(readIcon).toEqual([0, 255, 0, 255]);
  await expect(photos.objectWrapper({ id: loading }).locator('.upmade-iframe-object')).toHaveCSS('opacity', '0');

  const svg = await page.evaluate(async () => decodeURIComponent(await (document.querySelector('upmade-editor') as any).getScreenshot('svg')));
  expect(svg).toContain('test.green');
  expect(svg).toContain('test.remote');
  expect(svg).not.toContain('<iframe');
  expect(svg).not.toContain('upmade.widget.port');
  expect(requests).toEqual([]);
  await expect(photos.objectWrapper({ id: remote }).locator('iframe')).toBeVisible();
});
