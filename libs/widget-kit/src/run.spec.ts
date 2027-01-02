import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { run } from './run.js';
import { config, createFolder, createPackage, removePackages } from './test-utils/package.js';

const runIn = async (cwd: string, ...args: string[]) => {
  const logs: string[] = [];
  const warnings: string[] = [];
  const code = await run(args, { cwd, log: text => logs.push(text), warn: text => warnings.push(text) });
  return { code, log: logs.join('\n'), warning: warnings.join('\n') };
};

afterEach(removePackages);

describe('upmade-widget', () => {
  it.each([[[]], [['help']], [['--help']], [['build', '-h']]])('shows the commands for %j', async args => {
    const { code, log } = await runIn('.', ...args);
    expect(code).toBe(0);
    expect(log).toContain('build    Builds the widgets of widget.config.ts into dist.');
  });

  it.each([
    [['bulid'], 'There is no command "bulid".'],
    [['toString'], 'There is no command "toString".'],
    [['build', '--fast'], "Unknown option '--fast'"],
    [['init', '--id'], "Option '--id <value>' argument missing"],
    [['dev', 'now'], "Unexpected argument 'now'"],
  ])('shows them also for %j', async (args, problem) => {
    const { code, log, warning } = await runIn('.', ...args);
    expect(code).toBe(1);
    expect(log).toBe('');
    expect(warning).toContain(problem);
    expect(warning).toContain('Usage: upmade-widget <command>');
  });

  it('builds the package in the current folder', async () => {
    const { code, log, warning } = await runIn(await createPackage(), 'build');
    expect(code).toBe(0);
    expect(log).toMatch(/^Built acme\.test\.\n  dist\/index\.js +\d+\.\d kB\n/);
    expect(warning).toBe('');
  });

  it('reports problems with the exit code 1', async () => {
    const root = await createPackage({ 'widget.config.ts': 'export const a = 1; export const b = 2;' });
    const { code, warning } = await runIn(root, 'build');
    expect(code).toBe(1);
    expect(warning).toMatch(/^Error: a: This is not a widget\..*\nError: b: This is not a widget\..*$/);
  });

  it('creates a package in a folder', async () => {
    const root = await createFolder();
    const { code, log } = await runIn(root, 'init', 'acme-widget-polls', '--framework', 'vue', '--title', 'Umfrage');
    expect(code).toBe(0);
    expect(log).toBe(`Created acme-widget-polls in acme-widget-polls: "Umfrage" with the id acme.polls.
Boards store the id. If you want another one, change it in widget.config.ts before anybody uses the widget.

Next:
  cd acme-widget-polls
  npm install
  npm run dev`);
    expect(existsSync(path.join(root, 'acme-widget-polls/src/App.vue'))).toBe(true);
    expect((await runIn(root, 'init', 'acme-widget-polls')).warning).toMatch(/^Error: .* already has \.gitignore, /);
  });

  it('creates a package in the current folder', async () => {
    const root = await createFolder();
    const { code, log } = await runIn(root, 'init', '--name', '@acme/polls', '--id', 'acme.poll');
    expect(code).toBe(0);
    expect(log).toBe('Created @acme/polls: "Poll" with the id acme.poll.\n\nNext:\n  npm install\n  npm run dev');
    expect(JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')).name).toBe('@acme/polls');
  });

  it.each([
    [['a', 'b'], '"init" takes one folder, not a, b.'],
    [['a', '--framework', 'angular'], 'There is no template for "angular", only for vanilla, react, vue, svelte.'],
    [['a', '--id', 'poll'], 'id must be lowercase and have a dot, such as "acme.checklist".'],
  ])("doesn't create one for %j", async (args, problem) => {
    const root = await createFolder();
    expect(await runIn(root, 'init', ...args)).toEqual({ code: 1, log: '', warning: `Error: ${problem}` });
    expect(existsSync(path.join(root, 'a'))).toBe(false);
  });

  it.each(['x', '-1', '1.5', '70000'])("doesn't start the dev server on port %s", async port => {
    expect(await runIn('.', 'dev', `--port=${port}`)).toEqual({
      code: 1,
      log: '',
      warning: `Error: "${port}" is not a port.`,
    });
  });

  it.each([[['--host', '--port=x']], [['--port=x', '--host']], [['--host', '0.0.0.0', '--port=x']]])(
    'takes a host with and without an address for the dev server: %j',
    async args => {
      expect((await runIn('.', 'dev', ...args)).warning).toBe('Error: "x" is not a port.');
    },
  );

  it('checks the package in the current folder', async () => {
    const root = await createPackage({
      'widget.config.ts': config(
        `...({ data: { version: 2, schema: { type: 'object', own: 1 }, initial: {} } } as object)`,
      ),
      'src/main.ts': 'console.log(1);',
    });
    const warning = 'data.schema.own is not a keyword of JSON Schema 2020-12, so it has no effect.';
    const relaxed = await runIn(root, 'check');
    expect(relaxed).toMatchObject({ code: 0, warning: `Warning: ${warning}` });
    expect(relaxed.log).toMatch(
      /^Checked acme\.test: 0\.0 kB of code, \d+ characters for agents\.\nHint: samples\/v1\.json is missing\./,
    );
    const strict = await runIn(root, 'check', '--strict');
    expect(strict).toMatchObject({ code: 1, warning: `Error: ${warning}` });
    expect(strict.log).toBe(relaxed.log);
  });
});
