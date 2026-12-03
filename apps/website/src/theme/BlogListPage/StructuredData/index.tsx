import React, { type ReactNode } from "react";
import Head from "@docusaurus/Head";
import { useBlogListPageStructuredData } from "@docusaurus/plugin-content-blog/client";
import type { Props } from "@theme/BlogListPage/StructuredData";
import { useTrailingSlashStructuredData } from "@site/src/utils/useTrailingSlashStructuredData";

/**
 * The blog list's Blog JSON-LD (the blog plugin's BlogListPage/StructuredData), with the trailing slash on the blog
 * and post URLs: Docusaurus 3 leaves it off (src/utils/structuredDataUrls.ts).
 */
export default function BlogListPageStructuredData(props: Props): ReactNode {
  const structuredData = useTrailingSlashStructuredData(useBlogListPageStructuredData(props));
  return (
    <Head>
      <script type="application/ld+json">{JSON.stringify(structuredData)}</script>
    </Head>
  );
}
