// Every domutils before 4.1.0 has known vulnerabilities, but domutils 4 no longer re-exports these domhandler helpers.
// cheerio-select 2 and css-select 4 to 6 still call them as `DomUtils.isTag` and so on. Docusaurus (blog feeds),
// cheerio (website tests) and html-webpack-plugin (error pages) depend on those, and no release of them works with
// domutils 4. npm links this workspace as `domutils` for the whole repository.
//
// Once `npm ls css-select cheerio-select` lists no cheerio-select 2 and no css-select below 7, delete this folder, its
// entries in the root package.json's workspaces and in scripts/clean.js, and replace the scoped domutils overrides.
export * from "domutils-upstream";
export { hasChildren, isCDATA, isComment, isDocument, isTag, isText } from "domhandler";
