import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import { addTrailingSlashToPageUrls } from "./structuredDataUrls";

/**
 * A structured-data object with the trailing slash on this site's page URLs when the site is built with
 * `trailingSlash: true` (see structuredDataUrls.ts), and as it is otherwise.
 */
export function useTrailingSlashStructuredData<T>(data: T): T {
  const { siteConfig } = useDocusaurusContext();
  return siteConfig.trailingSlash === true ? addTrailingSlashToPageUrls(data, siteConfig.url) : data;
}
