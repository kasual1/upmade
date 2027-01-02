import { readdirSync, readFileSync } from 'node:fs';

/** The chunks of the widgets are named after their files, and `widgets` after `components/widgets.ts`. */
function getWidgetChunks(): string[] {
  const packages = ['widget-document', 'widget-spreadsheet'];
  const files = packages.flatMap((name) =>
    (readdirSync(`node_modules/@upmade/${name}/dist`, { recursive: true }) as string[]).filter(
      (file) => file.endsWith('.js') && file !== 'index.js',
    ),
  );
  return ['widgets', ...files.map((file) => file.replace(/^.*[\\/]|\.js$/g, ''))];
}

describe('service worker', () => {
  it('downloads the code of the widgets only when it is used', () => {
    const { assetGroups } = JSON.parse(readFileSync('ngsw-config.json', 'utf8'));
    const [{ installMode, resources }] = assetGroups;

    expect(installMode).toBe('lazy');
    expect(new Set(resources.files)).toEqual(
      new Set(getWidgetChunks().map((name) => `/${name.replace(/-.*/, '')}-*.js`)),
    );
  });
});
