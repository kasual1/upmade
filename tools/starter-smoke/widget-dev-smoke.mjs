import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { chromium, expect } from '@playwright/test';

const PORT = 5490;
const START_TIMEOUT = 60_000;
const INTERFACES = { vanilla: 'src/main.ts', react: 'src/App.tsx', vue: 'src/App.vue', svelte: 'src/App.svelte' };
/** What the interfaces of all templates contain. */
const DELETE = '{ items: { [id]: null } }';
const PLACEHOLDER = 'Add a task';

/** Starts `upmade-widget dev` in a package and resolves with its address. */
async function startServer(directory) {
  const command = path.join(directory, 'node_modules/@upmade/widget-kit/bin/upmade-widget.mjs');
  const server = spawn(process.execPath, [command, 'dev', '--port', String(PORT)], { cwd: directory });
  let output = '';
  const url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`The dev server did not start: ${output}`)), START_TIMEOUT);
    const read = chunk => {
      output += stripVTControlCharacters(String(chunk));
      const address = /Local: +(http\S+)/.exec(output)?.[1];
      if (address) {
        clearTimeout(timer);
        resolve(address);
      }
    };
    server.stdout.on('data', read);
    server.stderr.on('data', read);
    server.on('exit', () => reject(new Error(`The dev server stopped: ${output}`)));
  }).catch(error => {
    server.kill();
    throw error;
  });
  return { url, getOutput: () => output, stop: () => server.kill() };
}

/** Uses a widget that `upmade-widget init` created in `upmade-widget dev`, and changes its source files meanwhile. */
export async function smokeWidgetDevServer(directory, framework) {
  const interfaceFile = INTERFACES[framework];
  const source = await readFile(path.join(directory, interfaceFile), 'utf8');
  assert(source.includes(DELETE), `${interfaceFile} has no "${DELETE}"`);
  const line = source.slice(0, source.indexOf(DELETE)).split('\n').length;
  const write = content => writeFile(path.join(directory, interfaceFile), content);

  const server = await startServer(directory);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    await page.goto(server.url);
    await expect(page.locator('.status')).toHaveText('Ready', { timeout: 15_000 });
    const box = await page.locator('iframe').boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    const widget = page.frameLocator('iframe');
    await widget.getByLabel('New task').fill('Buy milk');
    await widget.getByLabel('New task').press('Enter');
    await expect(widget.getByText('Buy milk')).toBeVisible();

    await write(source.replace(DELETE, 'missing').replace(PLACEHOLDER, 'Something new'));
    await expect(widget.getByPlaceholder('Something new')).toBeVisible();
    await widget.getByRole('button', { name: 'Delete' }).click();
    await expect.poll(server.getOutput).toContain(`${interfaceFile}:${line}:`);
    await expect(widget.getByText('Buy milk')).toBeVisible();

    await write(source.replace(DELETE, '{ items: }'));
    await expect(page.getByRole('alert')).toContainText(`${interfaceFile}:`);
    await expect(page.getByRole('alert')).toContainText('The board shows the last code that worked.');

    await write(source);
    await expect(page.getByRole('alert')).toBeHidden();
    await expect(widget.getByPlaceholder(PLACEHOLDER)).toBeVisible();
    await widget.getByRole('button', { name: 'Delete' }).click();
    await expect(widget.getByText('Buy milk')).toBeHidden();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(widget.getByText('Buy milk')).toBeVisible();
  } catch (error) {
    throw new Error(`upmade-widget dev failed for ${framework}: ${error.message}\nIts output:\n${server.getOutput()}`);
  } finally {
    await browser.close();
    server.stop();
    await write(source);
  }
}
