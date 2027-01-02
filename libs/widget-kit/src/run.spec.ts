import { run } from './run.js';
import { createPackage, removePackages } from './test-utils/package.js';

const runIn = async (cwd: string, ...args: string[]) => {
  const logs: string[] = [];
  const warnings: string[] = [];
  const code = await run(args, { cwd, log: text => logs.push(text), warn: text => warnings.push(text) });
  return { code, log: logs.join('\n'), warning: warnings.join('\n') };
};

afterEach(removePackages);

describe('upmade-widget', () => {
  it.each([[[]], [['help']], [['--help']]])('shows the commands for %j', async args => {
    const { code, log } = await runIn('.', ...args);
    expect(code).toBe(0);
    expect(log).toContain('build    Builds the widgets of widget.config.ts into dist.');
  });

  it.each([
    [['bulid'], 'There is no command "bulid".'],
    [['toString'], 'There is no command "toString".'],
    [['build', '--fast'], "Unknown option '--fast'"],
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
});
