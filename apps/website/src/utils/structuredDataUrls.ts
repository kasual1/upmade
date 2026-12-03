// Docusaurus 3 builds the docs breadcrumb and blog JSON-LD from `${siteConfig.url}${permalink}` without applying
// `trailingSlash`, so with `trailingSlash: true` they name every page without its slash. Cloudflare Pages answers
// those URLs with a 308 to the slash URL, and Search Console lists them under "Page with redirect". The theme's
// StructuredData overrides (src/theme/*/StructuredData) pass their JSON-LD through these helpers, by way of the hook
// useTrailingSlashStructuredData. This file is the PURE part, free of React and Docusaurus so the unit tests can call it.

/**
 * Adds the trailing slash to a URL of a page of this site: `https://upmade.io/docs/x#a` → `https://upmade.io/docs/x/#a`.
 * Other values are returned as they are: other sites, the site's root, files (a last path segment with a dot, such as
 * an image) and URLs that already end with a slash.
 */
export function withPageTrailingSlash(value: string, siteUrl: string): string {
  const origin = siteUrl.replace(/\/+$/, "");
  if (!value.startsWith(`${origin}/`)) return value;
  const [, pathname, suffix] = value.slice(origin.length).match(/^([^?#]*)(.*)$/s)!;
  const lastSegment = pathname.slice(pathname.lastIndexOf("/") + 1);
  if (pathname.endsWith("/") || lastSegment.includes(".")) return value;
  return `${origin}${pathname}/${suffix}`;
}

/** Copies a structured-data object with {@link withPageTrailingSlash} applied to every string in it. */
export function addTrailingSlashToPageUrls<T>(data: T, siteUrl: string): T {
  const walk = (node: unknown): unknown => {
    if (typeof node === "string") return withPageTrailingSlash(node, siteUrl);
    if (Array.isArray(node)) return node.map(walk);
    if (node && typeof node === "object") {
      return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, walk(value)]));
    }
    return node;
  };
  return walk(data) as T;
}
