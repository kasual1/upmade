import type { Command, CommandContext } from './commands/command.js';
import { build } from './commands/build.js';
import { UpmadeWidgetBuildError } from './errors.js';

const commands: Record<string, Command> = { build };

const help = `Usage: upmade-widget <command>

Commands:
${Object.entries(commands)
  .map(([name, { summary }]) => `  ${name.padEnd(8)} ${summary}`)
  .join('\n')}

Run it in the folder of your widget package.`;

/** Runs the command line and returns the exit code. */
export async function run([name, ...args]: string[], context: CommandContext): Promise<number> {
  if (name === undefined || name === 'help' || name === '--help' || name === '-h') {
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
