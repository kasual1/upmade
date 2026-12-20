// Both landing pages import this barrel, so it must never re-export a kit or a section, media or demo component: that
// would put every page's components back into every page's JavaScript (kit.ts).
export { default } from "./LandingPage";
export { default as LandingPage } from "./LandingPage";
export { useLandingPage, LandingPageContext, LandingPageProvider } from "./context";
export type * from "./types";
