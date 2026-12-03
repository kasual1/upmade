import React, { type ReactNode } from "react";
import Head from "@docusaurus/Head";
import { useBlogPostStructuredData } from "@docusaurus/plugin-content-blog/client";
import { useTrailingSlashStructuredData } from "@site/src/utils/useTrailingSlashStructuredData";

/**
 * A post's BlogPosting JSON-LD (the blog plugin's BlogPostPage/StructuredData), with the trailing slash on the post
 * and blog URLs: Docusaurus 3 leaves it off (src/utils/structuredDataUrls.ts).
 */
export default function BlogPostStructuredData(): ReactNode {
  const structuredData = useTrailingSlashStructuredData(useBlogPostStructuredData());
  return (
    <Head>
      <script type="application/ld+json">{JSON.stringify(structuredData)}</script>
    </Head>
  );
}
