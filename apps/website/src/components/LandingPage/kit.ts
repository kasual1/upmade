/**
 * A landing page's kit: the section, media and agent components its config renders, and only those. Each page passes
 * its own kit (kits/<page>.ts) to <LandingPage kit>; SectionRenderer, Showcase and AgentSlot take their components from
 * it (LandingKitContext). Only kits import section, media and demo components, so what is not in a page's kit is not in
 * the JavaScript the page runs: "/" no longer runs /agentic's sections, media and agents, nor the other way round. (The
 * page toggle links to the other page, so Docusaurus prefetches that page's chunk once the page is idle; it is not run.)
 *
 * LandingPage checks on every render, on the server too, that the kit has what the page's visible sections need
 * (missingFromKit): a missing entry fails the build and `npm start` with a message naming it, where the config uses it
 * and what to import. tests/landing-kits.spec.ts also fails on entries the config does not use (unusedInKit).
 *
 * Pure apart from React: no @docusaurus or @site imports, so the unit tests use it as it is.
 */
import { createContext, useContext, type ComponentType } from "react";
import type { DemoProps } from "../Agents/demos/types";
import type { AgentKey } from "./agents";
import { agentRefs } from "./configRefs";
import { MEDIA_MANIFEST, type MediaComponentProps, type MediaKey, type MediaManifestEntry } from "./media/manifest";
import type { LandingPageConfig, SectionConfig, SectionType } from "./types";

export type SectionComponent<T extends SectionType> = ComponentType<{ config: Extract<SectionConfig, { type: T }> }>;
export type MediaComponent<K extends MediaKey> = ComponentType<MediaComponentProps<K>>;
/** an /agent demo (src/components/Agents/demos), used as it is */
export type AgentComponent = ComponentType<DemoProps>;
export type KitPart = "sections" | "media" | "agents";

export interface LandingKit {
  /** the kit's file, for messages: "LandingPage/kits/infinite.ts" */
  name: string;
  sections: { [T in SectionType]?: SectionComponent<T> };
  media: { [K in MediaKey]?: MediaComponent<K> };
  agents: { [K in AgentKey]?: AgentComponent };
}

// KitFor<C>: the kit a config needs, for `satisfies KitFor<typeof page>` in the kits. The configs are `as const`, so
// their keys are literal types: a missing entry is a type error, and so is one no section uses (excess property).
// Entries for hidden sections may stay (optional). Advisory: tsc is not enforced, the runtime check and the spec are.
type Sections<C extends LandingPageConfig> = C["sections"][number];
type Visible<S> = S extends { hidden: true } ? never : S;
type KeyOf<R> = R extends { key: infer K extends AgentKey } ? K : never;
type MediaOf<S> = S extends { type: "showcase"; media: { key: infer K extends MediaKey } } ? K : never;
type MediaAgents<K> = K extends MediaKey
  ? (typeof MEDIA_MANIFEST)[K] extends { agents: readonly (infer A)[] }
    ? A
    : never
  : never;
type AgentsOf<S> = S extends { type: "hero"; agent: infer R }
  ? KeyOf<R>
  : S extends { type: "agentHero"; crew: { center: infer A; friends: readonly (infer F)[]; back: readonly (infer B)[] } }
    ? KeyOf<A> | KeyOf<F> | KeyOf<B>
    : S extends { type: "featureGrid"; items: readonly (infer I)[] }
      ? I extends { agent: infer R }
        ? KeyOf<R>
        : never
      : S extends { type: "showcase" }
        ? (S extends { cornerAgent: infer R } ? KeyOf<R> : never) | MediaAgents<MediaOf<S>>
        : never;
type Needs<S> = { sections: S extends { type: infer T extends SectionType } ? T : never; media: MediaOf<S>; agents: AgentsOf<S> };
type PartComponent<P extends KitPart, K> = P extends "sections"
  ? SectionComponent<K & SectionType>
  : P extends "media"
    ? MediaComponent<K & MediaKey>
    : AgentComponent;
export type KitFor<C extends LandingPageConfig> = { name: string } & {
  [P in KitPart]: { [K in Needs<Visible<Sections<C>>>[P]]: PartComponent<P, K> } & {
    [K in Needs<Sections<C>>[P]]?: PartComponent<P, K>;
  };
};

/** One component a config renders: which part of the kit, its key, where the config asks for it, and whether only a
 *  hidden section does (then the kit may have it, but need not). */
export interface KitNeed {
  part: KitPart;
  key: string;
  where: string;
  hidden: boolean;
}

/** Everything a config renders: each section's type, its agents, and a showcase's media with the agents it renders. */
export function kitNeeds(config: LandingPageConfig): KitNeed[] {
  const needs: KitNeed[] = [];
  for (const section of config.sections) {
    const owner = `section "${section.id}" (${section.type})`;
    const hidden = section.hidden === true;
    needs.push({ part: "sections", key: section.type, where: owner, hidden });
    for (const { key, where } of agentRefs(section)) needs.push({ part: "agents", key, where: `${owner} ${where}`, hidden });
    if (section.type === "showcase") {
      const { key } = section.media;
      needs.push({ part: "media", key, where: `${owner} media`, hidden });
      const entry: MediaManifestEntry | undefined = MEDIA_MANIFEST[key];
      for (const agent of entry?.agents ?? []) {
        needs.push({ part: "agents", key: agent, where: `${owner} media "${key}" (media/manifest.ts agents)`, hidden });
      }
    }
  }
  return needs;
}

const entryOf = (kit: LandingKit, part: KitPart, key: string): unknown => (kit[part] as Record<string, unknown>)[key];

/** What the visible sections render that the kit lacks (each component once, where it is first asked for). */
export function missingFromKit(config: LandingPageConfig, kit: LandingKit): KitNeed[] {
  const seen = new Set<string>();
  return kitNeeds(config).filter((need) => {
    const id = `${need.part}.${need.key}`;
    if (need.hidden || entryOf(kit, need.part, need.key) || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

/** The kit's entries no section of the config uses, hidden ones included ("agents.plug"): they ship for nothing. */
export function unusedInKit(config: LandingPageConfig, kit: LandingKit): string[] {
  const used = new Set(kitNeeds(config).map((need) => `${need.part}.${need.key}`));
  const parts: readonly KitPart[] = ["sections", "media", "agents"];
  return parts.flatMap((part) => Object.keys(kit[part]).map((key) => `${part}.${key}`)).filter((id) => !used.has(id));
}

const pascal = (key: string) => key.charAt(0).toUpperCase() + key.slice(1);

/** What to add to the kit for a need. */
function hint(need: KitNeed): string {
  const { part, key } = need;
  if (part === "sections") return `import ${pascal(key)} from "../sections/${pascal(key)}" and add \`${key}: ${pascal(key)}\` to \`sections\``;
  if (part === "media") return `import ${pascal(key)} from "../media/${pascal(key)}" and add \`${key}: ${pascal(key)}\` to \`media\``;
  return `import its /agent demo, src/components/Agents/demos/${key}.tsx (the five family shapes: familyDemo("${key}") from "./family"), and add it to \`agents\``;
}

const NOUN: Record<KitPart, string> = { sections: "section type", media: "media", agents: "agent" };

/** The error LandingPage throws when its kit lacks something: every missing component, where and what to import. */
export function kitError(kit: LandingKit, config: LandingPageConfig, missing: readonly KitNeed[]): Error {
  const lines = missing.map((need) => `- ${NOUN[need.part]} "${need.key}" (${need.where}): ${hint(need)}`);
  return new Error(
    `The landing kit ${kit.name} lacks what the page "${config.meta.title}" renders:\n${lines.join("\n")}\n` +
      `Only what is in its kit ships with a page (src/components/LandingPage/README.md, "Kits").`,
  );
}

/** The kit of the landing page being rendered (LandingPage provides it). */
export const LandingKitContext = createContext<LandingKit | null>(null);

type KitComponent<P extends KitPart> = P extends "sections"
  ? SectionComponent<SectionType>
  : P extends "media"
    ? MediaComponent<MediaKey>
    : AgentComponent;

/** The kit's component for a key; throws, naming it, when there is no kit or it lacks the key. */
export function kitComponent<P extends KitPart>(kit: LandingKit | null, part: P, key: string): KitComponent<P> {
  if (!kit) {
    throw new Error(
      `landing ${NOUN[part]} "${key}" was rendered outside a landing page: it takes its component from the page's kit ` +
        `(<LandingPage kit>; in a spec, withKit from tests/support/landingKit.ts)`,
    );
  }
  const component = entryOf(kit, part, key);
  if (!component) {
    const agentHint =
      part === "agents"
        ? `; if a media renders this agent itself, list it in that media's \`agents\` (media/manifest.ts) so the kit check asks for it`
        : "";
    throw new Error(`the landing kit ${kit.name} has no ${NOUN[part]} "${key}": add it to the kit${agentHint}`);
  }
  return component as KitComponent<P>;
}

/** kitComponent with the kit of the landing page being rendered. */
export function useKitComponent<P extends KitPart>(part: P, key: string): KitComponent<P> {
  return kitComponent(useContext(LandingKitContext), part, key);
}
