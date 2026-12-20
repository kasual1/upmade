/**
 * The page modules that render <LandingPage>, as Docusaurus imports them (.docusaurus/registry.js). docusaurus.config.ts
 * (landingChunk) shares code only between these pages' chunks; tests/landing-kits.spec.ts checks the list against
 * src/pages. Pure: the config and the specs import it.
 */
export const LANDING_PAGE_MODULES = ["@site/src/pages/index.tsx", "@site/src/pages/agentic.tsx"] as const;
