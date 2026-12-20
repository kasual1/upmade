/**
 * For specs that render landing sections, media or AgentSlot outside <LandingPage>, which gives them the page's kit
 * (src/components/LandingPage/kit.ts): every /agent demo by key, a kit with all of them, and withKit to render under a
 * kit. Not a spec itself (vitest only collects *.spec.ts).
 */
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createElement, type ReactElement } from "react";
import { LandingKitContext, type AgentComponent, type LandingKit } from "../../src/components/LandingPage/kit";
import type { DemoEntry } from "../../src/components/Agents/demos/types";

const DEMOS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../src/components/Agents/demos");

type DemoModule = { default?: DemoEntry["Demo"]; demos?: DemoEntry[] };

/** Every /agent demo by key, found as src/pages/agent.tsx finds them: each .tsx file in demos/ but types. */
export async function loadDemos(): Promise<Map<string, AgentComponent>> {
  const files = readdirSync(DEMOS_DIR).filter((f) => /^(?!types)[\w-]+\.tsx$/.test(f));
  const found = new Map<string, AgentComponent>();
  for (const file of files) {
    const mod = (await import(path.join(DEMOS_DIR, file))) as DemoModule;
    if (mod.demos) mod.demos.forEach((d) => found.set(d.key, d.Demo));
    else if (mod.default) found.set(file.replace(/\.tsx$/, ""), mod.default);
  }
  return found;
}

/** The /agent demos, loaded once for every spec that imports this module. */
export const DEMOS = await loadDemos();

/** A kit with every /agent demo as its agent, and no sections or media (add those a spec renders). */
export const ALL_AGENTS_KIT: LandingKit = {
  name: "tests/support/landingKit.ts ALL_AGENTS_KIT",
  sections: {},
  media: {},
  agents: Object.fromEntries(DEMOS),
};

/** `element`, rendered under `kit` (by default every /agent demo), as LandingPage renders its sections. */
export function withKit(element: ReactElement, kit: LandingKit = ALL_AGENTS_KIT): ReactElement {
  return createElement(LandingKitContext.Provider, { value: kit }, element);
}
