import path from 'node:path';
import { parseArgs } from 'node:util';
import { UpmadeWidgetBuildError } from '../errors.js';
import { createWidgetPackage, FRAMEWORKS, type Framework } from '../init/create-package.js';
import { createNames } from '../init/names.js';
import type { Command } from './command.js';

const isFramework = (value: string): value is Framework => (FRAMEWORKS as readonly string[]).includes(value);

export const init: Command = {
  summary: 'Creates a widget package. Never overwrites files.',
  options: {
    '[folder]': 'Where to create it. The current folder when omitted.',
    '--name': "The npm package. The folder's name when omitted.",
    '--id': 'What boards store, such as acme.checklist. Made from the name when omitted.',
    '--title': 'What people see. Made from the id when omitted.',
    '--framework': `${FRAMEWORKS.join(', ')}. The first one when omitted.`,
  },
  async run(args, { cwd, log }) {
    const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: {
        name: { type: 'string' },
        id: { type: 'string' },
        title: { type: 'string' },
        framework: { type: 'string', default: FRAMEWORKS[0] },
      },
    });
    const { framework, ...given } = values;
    if (positionals.length > 1) {
      throw new UpmadeWidgetBuildError([`"init" takes one folder, not ${positionals.join(', ')}.`]);
    }
    if (!isFramework(framework)) {
      throw new UpmadeWidgetBuildError([`There is no template for "${framework}", only for ${FRAMEWORKS.join(', ')}.`]);
    }

    const root = path.resolve(cwd, positionals[0] ?? '.');
    const names = createNames(given, path.basename(root));
    await createWidgetPackage(root, names, framework);

    const folder = path.relative(cwd, root);
    log(`Created ${names.name}${folder && ` in ${folder}`}: "${names.title}" with the id ${names.id}.`);
    if (given.id === undefined) {
      log(
        'Boards store the id. If you want another one, change it in widget.config.ts before anybody uses the widget.',
      );
    }
    log(`\nNext:${folder && `\n  cd ${folder}`}\n  npm install\n  npm test\n  npm run build`);
  },
};
