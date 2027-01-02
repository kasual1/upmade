import type { Command, CommandContext } from './commands/command.js';
import { build } from './commands/build.js';
import { check } from './commands/check.js';
import { dev } from './commands/dev.js';
import { init } from './commands/init.js';
import { UpmadeWidgetBuildError } from './errors.js';

const commands: Record<string, Command> = { init, dev, check, build };

const describe = (name: string, { summary, options = {} }: Command) =>
  [
    `  ${name.padEnd(8)} ${summary}`,
    ...Object.entries(options).map(([option, text]) => `           ${option.padEnd(11)}  ${text}`),
  ].join('\n');

const help = `Usage: upmade-widget <command> [options]

Commands:
${Object.entries(commands)
  .map(([name, command]) => describe(name, command))
  .join('\n')}

Run "dev", "check" and "build" in the folder of your widget package.`;

/** Runs the command line and returns the exit code. */
export async function run([name, ...args]: string[], context: CommandContext): Promise<number> {
  const isHelp = (argument: string) => argument === '--help' || argument === '-h';
  if (name === undefined || name === 'help' || isHelp(name) || args.some(isHelp)) {
    context.log(help);
    return 0;
  }
  if (!Object.hasOwn(commands, name)) {
    context.warn(`There is no command "${name}".\n\n${help}`);
    return 1;
  }
  try {
    await commands[name]!.run(args, context);
    return 0;
  } catch (error) {
    if (error instanceof UpmadeWidgetBuildError) {
      context.warn(error.problems.map(problem => `Error: ${problem}`).join('\n'));
    } else if (String((error as NodeJS.ErrnoException).code).startsWith('ERR_PARSE_ARGS')) {
      context.warn(`Error: ${(error as Error).message}\n\n${help}`);
    } else {
      context.warn((error as Error).stack ?? String(error));
    }
    return 1;
  }
}
