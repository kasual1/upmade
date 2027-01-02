import { parseArgs } from 'node:util';
import { startDevServer } from '../dev/server.js';
import { UpmadeWidgetBuildError } from '../errors.js';
import type { Command } from './command.js';

export const dev: Command = {
  summary: 'Shows the widgets on a board and updates them when a file changes.',
  options: {
    '--port': 'The port. 5190 when omitted, or the next one that is free.',
    '--host': 'The address to listen on. All networks without a value, only this computer when omitted.',
    '--open': 'Opens the page in the browser.',
  },
  async run(args, { cwd, log, warn }) {
    const { values } = parseArgs({
      // Vite also takes the option without a value, and says so in the terminal.
      args: args.map((arg, index) =>
        arg === '--host' && (args[index + 1] ?? '-').startsWith('-') ? '--host=0.0.0.0' : arg,
      ),
      options: { port: { type: 'string' }, host: { type: 'string' }, open: { type: 'boolean' } },
    });
    const port = values.port === undefined ? undefined : Number(values.port);
    if (port !== undefined && !(Number.isInteger(port) && port >= 0 && port <= 65535)) {
      throw new UpmadeWidgetBuildError([`"${values.port}" is not a port.`]);
    }
    await startDevServer({ root: cwd, port, host: values.host, open: values.open, log, warn });
  },
};
