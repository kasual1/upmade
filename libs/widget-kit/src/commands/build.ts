import path from 'node:path';
import { parseArgs } from 'node:util';
import { buildWidget } from '../build/build-widget.js';
import type { Command } from './command.js';

export const build: Command = {
  summary: 'Builds the widgets of widget.config.ts into dist.',
  async run(args, { cwd, log, warn }) {
    parseArgs({ args });
    const { widgets, outDir, files, warnings } = await buildWidget({ root: cwd });
    const folder = path.relative(cwd, outDir);
    const width = Math.max(...files.map(file => file.path.length));
    log(`Built ${widgets.join(', ')}.`);
    for (const { path: file, size } of files) {
      log(`  ${folder}/${file.padEnd(width)}  ${(size / 1000).toFixed(1).padStart(8)} kB`);
    }
    warnings.forEach(warning => warn(`Warning: ${warning}`));
  },
};
