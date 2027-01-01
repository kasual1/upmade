import { useSyncExternalStore } from "react";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

const subscribe = (): (() => void) => () => {};
const getCurrentYear = (): number => new Date().getFullYear();

/**
 * The footers' copyright year: the visitor's current year, so a deployed site never goes stale. The server and
 * hydration use the build's year (customFields.copyrightYear in docusaurus.config.ts), so their markup matches.
 */
export function useCopyrightYear(): number {
  const { siteConfig } = useDocusaurusContext();
  const buildYear = siteConfig.customFields?.copyrightYear as number;
  return useSyncExternalStore(subscribe, getCurrentYear, () => buildYear);
}
