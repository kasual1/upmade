import React, { type ReactNode } from "react";
import Head from "@docusaurus/Head";
import { useBreadcrumbsStructuredData } from "@docusaurus/plugin-content-docs/client";
import type { Props } from "@theme/DocBreadcrumbs/StructuredData";
import { useTrailingSlashStructuredData } from "@site/src/utils/useTrailingSlashStructuredData";

/**
 * The docs' BreadcrumbList JSON-LD (theme-classic's DocBreadcrumbs/StructuredData), with the trailing slash on each
 * page URL: Docusaurus 3 leaves it off (src/utils/structuredDataUrls.ts). A component rather than a post-build fix,
 * because the script is a Head tag that the client renders again after hydration.
 */
export default function DocBreadcrumbsStructuredData({ breadcrumbs }: Props): ReactNode {
  const structuredData = useTrailingSlashStructuredData(useBreadcrumbsStructuredData({ breadcrumbs }));
  return (
    <Head>
      <script type="application/ld+json">{JSON.stringify(structuredData)}</script>
    </Head>
  );
}
