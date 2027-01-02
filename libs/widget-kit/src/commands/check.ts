import { parseArgs } from 'node:util';
import { checkWidget } from '../check/check-widget.js';
import { UpmadeWidgetBuildError } from '../errors.js';
import type { Command } from './command.js';

const toKilobytes = (size = 0) => `${(size / 1000).toFixed(1)} kB`;

export const check: Command = {
  summary: 'Checks the definitions, their schemas and the sizes. Writes nothing.',
  options: { '--strict': 'Warnings are errors.' },
  async run(args, { cwd, log, warn }) {
    const { strict } = parseArgs({ args, options: { strict: { type: 'boolean' } } }).values;
    const { widgets, problems, warnings, hints } = await checkWidget(cwd);
    for (const { id, code, resources, guide } of widgets) {
      const sizes = [
        ...(code === undefined ? [] : [`${toKilobytes(code)} of code`]),
        ...(resources ? [`${toKilobytes(resources)} of resources`] : []),
        `${guide.toLocaleString('en')} characters for agents`,
      ];
      log(`Checked ${id}: ${sizes.join(', ')}.`);
    }
    hints.forEach(hint => log(`Hint: ${hint}`));
    if (strict) {
      problems.push(...warnings);
    } else {
      warnings.forEach(warning => warn(`Warning: ${warning}`));
    }
    if (problems.length) {
      throw new UpmadeWidgetBuildError(problems);
    }
  },
};
