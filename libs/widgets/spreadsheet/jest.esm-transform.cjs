const { transformSync } = require('esbuild');

/** The formula engine ships ES modules only, which Jest can't load. */
module.exports = {
  process: (source, filename) => {
    const { code, map } = transformSync(source, { format: 'cjs', target: 'es2022', sourcefile: filename, sourcemap: 'external', logLevel: 'error' });
    return { code, map };
  },
};
