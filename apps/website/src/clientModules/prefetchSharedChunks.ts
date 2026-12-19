import ExecutionEnvironment from '@docusaurus/ExecutionEnvironment';

/**
 * Docusaurus client module: once the page has loaded and the browser is idle, prefetches the shared chunks that the
 * page didn't load.
 *
 * Docusaurus prefetches the chunk of each route a page links to, but not the chunks that chunk shares with other
 * routes. Three of those are big: `common` (what the docs and blog pages share, Prism among it), and `landing` and
 * `agents` (the landing pages' kit and agents, see landingChunk in docusaurus.config.ts). Every page links to pages of
 * the other kind (the navbar's logo goes to /, its menu to the docs and the blog), so the first click there would wait
 * for them. Skipped on slow or data-saving connections, as Docusaurus' own prefetching is.
 */
const SHARED_CHUNKS = ['common', 'landing', 'agents'];

// Docusaurus' runtime function from a chunk's name to its URL (ChunkAssetPlugin in @docusaurus/core).
declare const __webpack_require__: { gca?: (chunkName: string) => string };

type NetworkInformation = { effectiveType?: string; saveData?: boolean };

function prefetchSharedChunks(): void {
  const { connection } = navigator as Navigator & { connection?: NetworkInformation };
  if (connection?.saveData || connection?.effectiveType?.includes('2g')) {
    return;
  }
  for (const name of SHARED_CHUNKS) {
    const asset = __webpack_require__.gca?.(name);
    // A name the build has no chunk for comes back as "<name>.undefined.js".
    if (!asset || asset.includes('undefined')) {
      continue;
    }
    const url = new URL(asset, document.baseURI).href;
    if (performance.getEntriesByName(url).length > 0) {
      continue; // the page loaded it
    }
    const link = document.createElement('link');
    link.rel = 'prefetch';
    link.href = url;
    document.head.appendChild(link);
  }
}

if (ExecutionEnvironment.canUseDOM) {
  const whenIdle = () => {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(prefetchSharedChunks);
    } else {
      setTimeout(prefetchSharedChunks, 1000); // Safari
    }
  };
  if (document.readyState === 'complete') {
    whenIdle();
  } else {
    window.addEventListener('load', whenIdle, { once: true });
  }
}
