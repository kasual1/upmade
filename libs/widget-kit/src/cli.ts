import { run } from './run.js';

process.exitCode = await run(process.argv.slice(2), {
  cwd: process.cwd(),
  log: message => console.log(message),
  warn: message => console.error(message),
});
