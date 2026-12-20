# LandingPage: config-driven landing pages

A landing page is a typed, JSX-free config object (`src/content/landing/*.ts`) rendered by
`<LandingPage config={…} kit={…}/>`, where the kit holds the components the config renders (see "Kits").
The "/" page is `src/content/landing/infinite.ts`, rendered by `src/pages/index.tsx` (until the cutover, M9, it was
previewed at `/landing-next/`). The "/agentic" page is `src/content/landing/agentic.ts`, rendered by
`src/pages/agentic.tsx` (an `agentHero` section and the `framesDemo`, `skillTerminal` and `themes` media). The plan is
`landing-overhaul-plan.md` at the repo root.

## Layout

```
LandingPage.tsx       HtmlClassNameProvider + LandingPageContext + Layout + Head (meta, JSON-LD) + <main data-lp-page>;
                      checks the kit and provides it (LandingKitContext)
SectionRenderer.tsx   renders visible sections in order, each inside a SectionErrorBoundary, from the page's kit
kit.ts                LandingKit, KitFor<typeof page>, the kit check (kitNeeds, missingFromKit, unusedInKit, kitError),
                      LandingKitContext, useKitComponent
kits/                 one kit per page: infinite.ts ("/"), agentic.ts ("/agentic"); family.ts (familyDemo)
pages.ts              LANDING_PAGE_MODULES: the pages that render <LandingPage> (docusaurus.config.ts landingChunk)
configRefs.ts         agentRefs(section): the agent keys a section config uses (validate.ts and the kit check)
types.ts              the config types (LinkRef, Cta, AgentRef, the section types, LandingPageConfig)
context.tsx           LandingPageContext; useLandingPage() is null outside landing pages (theme/Footer reads it)
validate.ts           validateLandingConfig(cfg, ctx?): string[] (tests + a dev-only console warning)
links.ts              pure resolveLink(LinkRef, ctx); components use hooks/useResolveLink
seo.ts                buildFaqJsonLd, buildSoftwareAppJsonLd, jsonLdText
tokens.css            --lp-* design tokens on html.landing-page, plus resets inside [data-lp-page] (customCss)
breakpoints.ts        BP = { stack: 960, nowrap: 700, phone: 620 } (mirrors tokens.css)
agents.ts             agent key → label, reach, composite, clientOnly (M2); the demo components come from the kits
hooks/                usePreferredDocsPath, useHeroNavObserver, useTimeline, useReducedMotion, useInView,
                      useSectionSignal, useResolveLink
primitives/           AgentSlot, SectionShell, SectionIntro, Button, LinkTo, MediaFrame, ScaledStage, CornerAgent,
                      SegmentedToggle, Toolbar
sections/             Hero, AgentHero, FeatureGrid, Showcase, Faq
media/                manifest.ts (props types, listens, frame, agents), DomCanvas, CodeTyper, StarBoard, FramesDemo,
                      SkillTerminal, Themes
chrome/LandingFooter  the design footer (rendered by theme/Footer from M8)
```

Rules: one CSS module per component (`styles.module.css`), tokens only (no hex in modules or TSX; data such as
framework colours lives in content files). Everything renders on the server; browser APIs only in effects. Mono text
uses `data-font="mono"` on the element that holds the text (the global Inter rule skips only elements with the
attribute, not their children). `src/components/Agents/` is read-only for this work (plan §0, which lists the few
exceptions): agents are used by key through `primitives/AgentSlot`, which takes the demo from the page's kit.

Pure modules (`types.ts`, `links.ts`, `seo.ts`, `validate.ts`, `configRefs.ts`, `agents.ts`, `kit.ts` (React aside),
`pages.ts`, `media/manifest.ts`, `breakpoints.ts`, the content files) must not import `@docusaurus/*` or `@site/*`: the
vitest specs and `docusaurus.config.ts` import them directly. Only the kits import section, media and demo components:
anything else that did would put them on every landing page (`tests/landing-kits.spec.ts` fails on such an import).

## Kits

Each page passes its kit to `<LandingPage>`: `kits/infinite.ts` for "/", `kits/agentic.ts` for "/agentic". A kit lists
the section, media and agent components its page's config renders, and only those, because a kit's imports are what
its page loads and runs: "/" does not run the agentic hero, the themes or the painter, and "/agentic" does not run the
toolbar, the code typer or the juggler. (Each page's toggle links to the other, so Docusaurus prefetches the other
page's chunk once the page is idle, as for any visible link: it is downloaded then, not run, and the switch is
instant.) What both pages render goes into one shared chunk, `landing` (`docusaurus.config.ts` `landingChunk`;
`src/clientModules/prefetchSharedChunks.ts` prefetches it on the other pages). Import animations and props by file
(`../animations/idle`), not through a barrel (`../animations`): a barrel would take everything it re-exports into the
shared chunk (`tests/landing-kits.spec.ts` fails on it).

- A kit is `{ name, sections, media, agents } satisfies KitFor<typeof page>`: the typecheck flags an entry the config
  needs that is missing, and one no section uses. Agents are the /agent demos as they are (`Agents/demos/<key>.tsx`;
  the five family shapes are entries of one file: `familyDemo("squircle")`).
- `LandingPage` checks the kit on every render, on the server too: if a visible section needs a component the kit
  lacks, the build (and `npm start`) fails with a message that names it, where the config uses it and what to import.
  In development it also warns about entries no section uses. A hidden section's components may stay in the kit.
- A media that renders an agent of its own (not from the config) lists it in its manifest entry's `agents`
  (`skillTerminal`: the squircle in its banner), so the check asks the kit for it.
- Rendering a section, media or AgentSlot outside a landing page (in a spec) needs a kit: `withKit` from
  `tests/support/landingKit.ts`.

## Adding a landing page

1. Write its config in `src/content/landing/<page>.ts` (`as const satisfies LandingPageConfig`).
2. Write its kit in `kits/<page>.ts` (`satisfies KitFor<typeof <page>Page>`, `name: "LandingPage/kits/<page>.ts"`).
3. Render `<LandingPage config={…} kit={…} />` from `src/pages/<page>.tsx`, and add that module to
   `LANDING_PAGE_MODULES` in `pages.ts` (`tests/landing-kits.spec.ts` checks the list). Then what all landing pages
   render is in `landing`, and what only some of them share in a chunk named after those pages
   (`landing-agentic+index`), so no page loads what it does not render. `prefetchSharedChunks.ts` prefetches only
   `landing`.
4. Add it to `PAGES` in `tests/landing-kits.spec.ts`, and its checks to `_e2e/`.

## Editing a page

- **Reorder** sections: move their objects in `sections`.
- **Hide** a section: `hidden: true` (it is not rendered; its ids still count as taken).
- **Edit** copy: in `infinite.ts`, or the shared blocks `features.ts`, `faq.ts`, `frameworks.ts`. URLs and repo names
  come from `src/components/Brand/links.ts`.
- **Add a section of an existing type** (e.g. a fourth showcase):
  1. Add a config object with a unique slug `id` (element ids derive from it: `${id}-heading`, `${id}-q-${i}`, …).
  2. If it needs new media: create `media/<Name>/` (index.tsx + styles.module.css), add its props to `MediaPropsMap`
     and its entry (`listens`, `frame`, and `agents` if it renders one itself) in `media/manifest.ts`.
  3. Reference agents by `AgentKey` (`agents.ts`).
  4. Add the section type, media and agents the page's kit lacks to `kits/<page>.ts` (the build names them).
  5. Run `../../node_modules/.bin/tsc -p .` (or `npm run typecheck` once fixed) and `npm test`.

Links in a config are `LinkRef`s: `{ kind: "docs", path? }` (the visitor's preferred framework; the quick start
without a path), `{ kind: "app", path? }`, `{ kind: "route", to }` (baseUrl-aware), `{ kind: "external", href }`.

## Adding a section type

1. Add an interface to `SectionConfig` in `types.ts`.
2. Create `sections/<Name>/index.tsx` + `styles.module.css` from the primitives and tokens. Wrap it in `SectionShell`
   (`<section aria-labelledby="${id}-heading">`) with an h2 of id `${id}-heading`.
3. Add it to the kit of each page that uses it (`kits/<page>.ts`); the build fails, naming it, until you do.
4. Add validation rules to `validate.ts` (e.g. the ids it derives, in `derivedIds`) and a case to
   `tests/landing-config.spec.ts`.
5. Add a Playwright check/screenshot in `_e2e/`.

## Checks

- `tests/landing-config.spec.ts`: every page config passes `validateLandingConfig` (unique section and derived ids,
  exactly one visible hero, registered agent and media keys, docs pages that exist for react, vue and angular), and
  each rule has a failing fixture.
- `tests/landing-utils.spec.ts`: `buildFaqJsonLd`, `buildSoftwareAppJsonLd`, `resolveLink`.
- `tests/landing-agents.spec.ts`: every agent key is a real /agent demo; AgentSlot's server output.
- `tests/landing-kits.spec.ts`: each kit has exactly what its page renders, with the /agent demos as they are; each page
  renders on the server with its kit, and fails naming what a kit lacks; the kit check's messages; every media lists the
  agents it renders itself; `LANDING_PAGE_MODULES` matches `src/pages`; only the kits import section, media and demo
  components.
- `tests/landing-chunks.spec.ts` (`npm run test:chunks`, after `npm run build`): from the chunks' source maps, what
  only one page renders is in that page's chunk alone, what both render is in the `landing` chunk, and `main.js` holds
  no kit, section, media or demo.
- `_e2e/landing.e2e.ts`: "/" loads without errors, server-rendered structure, no horizontal overflow, FAQ and toolbar
  keyboard flows, navbar after the hero, media frames under a minimum font size, in the sitemap, the page toggle to
  "/agentic" and back with every agent drawn. `_e2e/home-baseline`
  screenshots "/" (update on purpose with `npm run e2e:website:update -- home-baseline`).
- `tests/landing-output.spec.ts` (`npm run test:landing`, after `npm run build`): "/" in the built HTML (one h1, every
  FAQ answer, unique ids, meta and JSON-LD, the toggle, one footer; no /landing-next/ left).

## File ownership for the parallel milestones

Each milestone works only in its own folders. The shared files (`types.ts`, the section and media registries, since
replaced by `kit.ts` and `kits/`, `media/manifest.ts`, `content/landing/infinite.ts`, `tokens.css`) were finalized in
M3; change them only when there is no other way, and say so in the milestone's report.

| Milestone | Owns |
|---|---|
| M4 | `sections/FeatureGrid/*` |
| M5 | `sections/Faq/*` |
| M6a | `media/StarBoard/*` |
| M6b | `media/DomCanvas/*` (Calculator + calculator-state with its spec, moved here from the deleted `Landing/`) |
| M6c | `media/CodeTyper/*` |
| M6 (shared; M6a/b/c coordinate) | `sections/Showcase/*` |
| M7 | `sections/Hero/*`, `primitives/Toolbar/*` |
| M8 | `chrome/LandingFooter/*`, `src/theme/Footer/*`, `footer.links` in `docusaurus.config.ts` |

Primitives other than the Toolbar (`SectionShell`, `SectionIntro`, `Button`, `LinkTo`, `MediaFrame`, `ScaledStage`,
`CornerAgent`, `SegmentedToggle`, `AgentSlot`) are shared: fix bugs there in place, but keep their props compatible.

## Agent ↔ media signal (plan §3.5, M11)

A section pairs its agent with what it shows through a section signal (`hooks/useSectionSignal`): a plain
emit/subscribe channel made once per section, with no React state, because an agent's `onEvent` runs inside its
animation frame (in `flushSync`, after the demo's own state update).

- **Showcase**: the corner agent's events go to `emit` (`MediaFrame onAgentEvent` → `CornerAgent onEvent` →
  `AgentSlot onEvent` → the demo); the media gets `subscribe` and reacts imperatively to the names it `listens` to
  (`media/manifest.ts`). Generic: any corner agent, any media. Today: the sign's `flip` → the code typer (the sign is
  the clock; the typer counts flips and keeps a fallback clock only until a visit's first flip), the glasses'
  `glassesOn`/`glassesOff` → the star board's speed, the hat swap's `putOn` → the themes (on `/agentic`).
- **Hero**: the toolCycle agent's `tool:*` events go to the Toolbar through the hero's own signal (`subscribe` on the
  Toolbar), and a click jumps the agent via `AgentSlot start` (`toolCycle.ts` `TOOL_START`), finishing an arrow toss
  at `rate` 4 first.
- Media must still work with no events at all (no corner agent, reduced motion, the agent off screen): each keeps a
  steady state or a fallback clock.
- Adding a pairing: list the agent's events in `agents.ts` `AGENT_EVENTS` (tests check them against the animation),
  the media's in its manifest `listens`, and subscribe in the media. `validate.ts` fails a showcase whose corner agent
  emits none of the events its media listens to.
