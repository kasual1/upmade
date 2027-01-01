// Every html-minifier-terser has known vulnerabilities, and no release fixes them. Docusaurus 3 and html-webpack-plugin
// (its dev server) depend on it, but do not need it here: the website build minifies its HTML with SWC, and the dev
// server only minifies with NODE_ENV=production. So npm links this folder in its place, for the whole repository. It
// returns the HTML as it is, with a warning in case a config change does start to use it.
//
// Docusaurus 4 no longer depends on it. Once `npm ls html-minifier-terser` lists it under nothing but the root project,
// delete this folder and both html-minifier-terser entries (devDependencies and overrides) in the root package.json.
let warned = false;

exports.minify = async (html) => {
  if (!warned) {
    warned = true;
    console.warn("html-minifier-terser is replaced by tools/html-minifier-stub, so this HTML is not minified.");
  }
  return html;
};
