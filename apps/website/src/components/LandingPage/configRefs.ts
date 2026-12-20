/**
 * What a section config refers to, for the checks that read configs: validate.ts and the kit check (kit.ts). Pure, and
 * apart from validate.ts so the kit check, which ships with the pages, does not bring the validator into the bundle.
 */
import type { SectionConfig } from "./types";

/** The agent keys a section uses, with where (for messages). */
export function agentRefs(section: SectionConfig): Array<{ key: string; where: string }> {
  switch (section.type) {
    case "hero":
      return [{ key: section.agent.key, where: "agent" }];
    case "agentHero":
      return [
        { key: section.crew.center.key, where: "crew.center" },
        ...section.crew.friends.map((a, i) => ({ key: a.key, where: `crew.friends[${i}]` })),
        ...section.crew.back.map((a, i) => ({ key: a.key, where: `crew.back[${i}]` })),
      ];
    case "featureGrid":
      return section.items.map((item, i) => ({ key: item.agent.key, where: `items[${i}].agent` }));
    case "showcase":
      return section.cornerAgent ? [{ key: section.cornerAgent.key, where: "cornerAgent" }] : [];
    case "faq":
      return [];
  }
}
