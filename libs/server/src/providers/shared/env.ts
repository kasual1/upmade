/**
 * Reads an environment variable on Node, Bun and Deno (Deno 2 has `process` too; older Deno reads it through
 * `Deno.env`). Edge runtimes without `process.env` need the `apiKey` option.
 */
export function readEnv(name: string): string | undefined {
  const runtime = globalThis as {
    process?: { env?: Record<string, string | undefined> };
    Deno?: { env?: { get(name: string): string | undefined } };
  };
  const fromProcess = runtime.process?.env?.[name];
  if (fromProcess) {
    return fromProcess;
  }
  try {
    return runtime.Deno?.env?.get(name) || undefined;
  } catch {
    // Deno without --allow-env.
    return undefined;
  }
}
