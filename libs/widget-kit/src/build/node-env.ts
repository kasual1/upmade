/** Runs something with this `NODE_ENV`, which decides how Vite, its plugins and libraries behave. */
export async function withNodeEnv<T>(value: 'production' | 'development', run: () => Promise<T>): Promise<T> {
  const { NODE_ENV } = process.env;
  process.env.NODE_ENV = value;
  try {
    return await run();
  } finally {
    if (NODE_ENV === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = NODE_ENV;
    }
  }
}
