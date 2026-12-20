/**
 * The landing pages' kits (src/components/LandingPage/kit.ts, kits/): each page ships the section, media and agent
 * components its config renders, and only those. These tests keep the kits in step with the configs, the media
 * manifest, the /agent demos and src/pages; tests/landing-chunks.spec.ts checks the built chunks.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";

// Docusaurus-only modules, replaced by plain stand-ins (as in landing-hero.spec.ts and landing-footer-theme.spec.ts)
vi.mock("@theme/Layout", () => ({ default: ({ children }: { children?: ReactNode }) => createElement("div", { "data-layout": "" }, children) }));
vi.mock("@docusaurus/Head", () => ({ default: () => null }));
vi.mock("@docusaurus/theme-common", () => ({ HtmlClassNameProvider: ({ children }: { children?: ReactNode }) => children }));
vi.mock("@docusaurus/useBaseUrl", () => ({ default: (p: string) => p }));
vi.mock("@docusaurus/useDocusaurusContext", () => ({ default: () => ({ siteConfig: { url: "https://example.com", baseUrl: "/" } }) }));
vi.mock("../src/components/LandingPage/primitives/LinkTo", () => ({
  default: ({ link, newTab: _newTab, children, ...rest }: { link: { kind: string }; newTab?: boolean; children?: ReactNode }) =>
    createElement("a", { href: `#${link.kind}`, ...rest }, children),
}));
vi.mock("../src/components/Brand/BrandLogo", () => ({ default: () => createElement("a", { href: "/", "aria-label": "upmade.io home" }) }));
vi.mock("../src/components/Brand/Icon", () => ({
  default: ({ children }: { children?: ReactNode }) => createElement("svg", { "aria-hidden": "true" }, children),
  ArrowIcon: () => null,
  GitHubIcon: () => null,
}));
vi.mock("../src/components/LandingPage/primitives/MenuButton", () => ({
  default: () => createElement("button", { type: "button", "aria-label": "Toggle navigation bar" }),
}));

import LandingPage from "../src/components/LandingPage/LandingPage";
import { LANDING_AGENTS, type AgentKey } from "../src/components/LandingPage/agents";
import { kitError, kitNeeds, missingFromKit, unusedInKit, type LandingKit } from "../src/components/LandingPage/kit";
import { MEDIA_MANIFEST, type MediaKey } from "../src/components/LandingPage/media/manifest";
import { LANDING_PAGE_MODULES } from "../src/components/LandingPage/pages";
import type { LandingPageConfig, SectionConfig } from "../src/components/LandingPage/types";
import { infiniteKit } from "../src/components/LandingPage/kits/infinite";
import { agenticKit } from "../src/components/LandingPage/kits/agentic";
import { infinitePage } from "../src/content/landing/infinite";
import { agenticPage } from "../src/content/landing/agentic";
import { DEMOS } from "./support/landingKit";
import { edges } from "./support/sourceGraph";

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LP = path.join(SITE, "src/components/LandingPage");
const pascal = (key: string) => key.charAt(0).toUpperCase() + key.slice(1);

/** Every file under `dir` (recursively) whose name matches `re`. */
function files(dir: string, re: RegExp): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return files(full, re);
    return re.test(name) ? [full] : [];
  });
}

const PAGES: { file: string; config: LandingPageConfig; kit: LandingKit }[] = [
  { file: "infinite.ts", config: infinitePage, kit: infiniteKit },
  { file: "agentic.ts", config: agenticPage, kit: agenticKit },
];

/** a config of these sections, for the fixtures */
const page = (...sections: SectionConfig[]): LandingPageConfig => ({ ...infinitePage, meta: { ...infinitePage.meta, title: "Fixture" }, sections });
const kit = (parts: Partial<Omit<LandingKit, "name">>): LandingKit => ({ name: "fixture kit", sections: {}, media: {}, agents: {}, ...parts });
const C = () => null;
const faq: SectionConfig = { type: "faq", id: "faq", heading: "FAQ", items: [] };
const showcase = (key: MediaKey, extra: object = {}): SectionConfig =>
  ({ type: "showcase", id: `show-${key}`, heading: "H", body: "B", media: { key }, ...extra }) as unknown as SectionConfig;

describe.each(PAGES)("the kit of $file", ({ file, config, kit: pageKit }) => {
  it("has everything the page renders", () => {
    expect(missingFromKit(config, pageKit)).toEqual([]);
  });

  it("has nothing the page does not render", () => {
    expect(unusedInKit(config, pageKit)).toEqual([]);
  });

  it("uses each agent's /agent demo, as it is", () => {
    for (const [key, component] of Object.entries(pageKit.agents)) {
      expect(DEMOS.has(key), `no /agent demo "${key}"`).toBe(true);
      expect(component, `agents.${key} is not the /agent demo "${key}"`).toBe(DEMOS.get(key));
    }
  });

  it("is named after its file", () => {
    expect(pageKit.name).toBe(`LandingPage/kits/${file}`);
    expect(existsSync(path.join(LP, "kits", file))).toBe(true);
  });

  it("renders the whole page on the server", () => {
    const html = renderToString(createElement(LandingPage, { config, kit: pageKit }));
    expect(html).toContain("data-lp-page");
    const visible = config.sections.filter((s) => !s.hidden);
    for (const s of visible) expect(html, s.id).toContain(`data-section="${s.type}"`);
  });

  it("fails the render, naming the component, when the kit lacks one", () => {
    const [key] = Object.keys(pageKit.agents);
    const { [key as AgentKey]: _dropped, ...agents } = pageKit.agents;
    expect(() => renderToString(createElement(LandingPage, { config, kit: { ...pageKit, agents } }))).toThrow(
      new RegExp(`The landing kit ${pageKit.name} lacks what the page "[^"]+" renders:\\n- agent "${key}" \\(section "`),
    );
  });
});

describe("kitNeeds, missingFromKit and unusedInKit", () => {
  it("count a showcase's media and the agents its manifest entry lists", () => {
    const needs = kitNeeds(page(showcase("skillTerminal")));
    expect(needs.map((n) => `${n.part}.${n.key}`)).toEqual(["sections.showcase", "media.skillTerminal", "agents.squircle"]);
    expect(needs.at(-1)!.where).toBe('section "show-skillTerminal" (showcase) media "skillTerminal" (media/manifest.ts agents)');
  });

  it("list each missing component once, where it is first asked for", () => {
    const config = page(showcase("skillTerminal", { cornerAgent: { key: "squircle" } }), showcase("themes"));
    expect(missingFromKit(config, kit({ sections: { showcase: C } })).map((n) => [n.part, n.key, n.where])).toEqual([
      ["agents", "squircle", 'section "show-skillTerminal" (showcase) cornerAgent'],
      ["media", "skillTerminal", 'section "show-skillTerminal" (showcase) media'],
      ["media", "themes", 'section "show-themes" (showcase) media'],
    ]);
  });

  it("let a kit leave out what only hidden sections render, and keep it if it likes", () => {
    const config = page(faq, { ...showcase("themes"), hidden: true } as SectionConfig);
    expect(missingFromKit(config, kit({ sections: { faq: C } }))).toEqual([]);
    expect(unusedInKit(config, kit({ sections: { faq: C, showcase: C }, media: { themes: C } }))).toEqual([]);
  });

  it("name a kit's entries no section uses", () => {
    expect(unusedInKit(page(faq), kit({ sections: { faq: C, hero: C }, agents: { plug: C } }))).toEqual(["sections.hero", "agents.plug"]);
  });

  it("tell what to import for each missing component", () => {
    const config = page(showcase("themes", { cornerAgent: { key: "squircle" } }));
    const error = kitError(kit({}), config, missingFromKit(config, kit({})));
    expect(error.message).toBe(
      [
        'The landing kit fixture kit lacks what the page "Fixture" renders:',
        '- section type "showcase" (section "show-themes" (showcase)): import Showcase from "../sections/Showcase" and add `showcase: Showcase` to `sections`',
        '- agent "squircle" (section "show-themes" (showcase) cornerAgent): import its /agent demo, src/components/Agents/demos/squircle.tsx (the five family shapes: familyDemo("squircle") from "./family"), and add it to `agents`',
        '- media "themes" (section "show-themes" (showcase) media): import Themes from "../media/Themes" and add `themes: Themes` to `media`',
        'Only what is in its kit ships with a page (src/components/LandingPage/README.md, "Kits").',
      ].join("\n"),
    );
  });
});

describe("the files the kits and their messages point at", () => {
  it("have a sections/<Type> folder for every section type", () => {
    const types = [...readFileSync(path.join(LP, "types.ts"), "utf8").matchAll(/\bBase<"(\w+)">/g)].map((m) => m[1]);
    expect(types).toContain("showcase");
    for (const type of types) expect(existsSync(path.join(LP, "sections", pascal(type), "index.tsx")), type).toBe(true);
  });

  it("have a media/<Key> folder for every media", () => {
    for (const key of Object.keys(MEDIA_MANIFEST)) expect(existsSync(path.join(LP, "media", pascal(key), "index.tsx")), key).toBe(true);
  });
});

describe("the media manifest's agents", () => {
  it("are landing agents", () => {
    for (const [key, entry] of Object.entries(MEDIA_MANIFEST)) {
      for (const agent of (entry as { agents?: readonly string[] }).agents ?? []) expect(Object.keys(LANDING_AGENTS), `${key}: ${agent}`).toContain(agent);
    }
  });

  it("list every agent a media renders itself (an agent key written in its code)", () => {
    const literal = /\bagent=(?:"(\w+)"|\{\s*["'](\w+)["']\s*\})|\bagent:\s*["'](\w+)["']/g;
    for (const key of Object.keys(MEDIA_MANIFEST) as MediaKey[]) {
      const listed: readonly string[] = (MEDIA_MANIFEST[key] as { agents?: readonly string[] }).agents ?? [];
      for (const file of files(path.join(LP, "media", pascal(key)), /\.tsx?$/)) {
        for (const m of readFileSync(file, "utf8").matchAll(literal)) {
          const agent = m[1] ?? m[2] ?? m[3];
          expect(listed, `${path.relative(LP, file)} renders the agent "${agent}": list it in MEDIA_MANIFEST.${key}.agents`).toContain(agent);
        }
      }
    }
  });

  it("are the only agents written in landing code: sections take theirs from the config", () => {
    const literal = /\bagent=(?:"(\w+)"|\{\s*["'](\w+)["']\s*\})/g;
    for (const file of files(LP, /\.tsx$/).filter((f) => !f.startsWith(path.join(LP, "media") + path.sep))) {
      expect([...readFileSync(file, "utf8").matchAll(literal)].map((m) => m[0]), path.relative(LP, file)).toEqual([]);
    }
  });
});

describe("what ships with a landing page", () => {
  it("LANDING_PAGE_MODULES (pages.ts) lists the pages that render <LandingPage>", () => {
    const pagesDir = path.join(SITE, "src/pages");
    const rendering = files(pagesDir, /\.[jt]sx?$/)
      .filter((f) => /<LandingPage\b/.test(readFileSync(f, "utf8")))
      .map((f) => `@site/src/pages/${path.relative(pagesDir, f).split(path.sep).join("/")}`);
    expect([...LANDING_PAGE_MODULES].sort()).toEqual(rendering.sort());
  });

  it("the landing pages import no barrel but LandingPage/index.ts (a barrel would put every module it re-exports on both pages)", () => {
    // e.g. `import { idle } from "../animations"` in a demo both pages use took every animation into the shared chunk;
    // import by file instead (`../animations/idle`)
    const isBarrel = (file: string) =>
      /\/index\.ts$/.test(file) && /^\s*export\s+(?!type\b)(?:\*|\{[^}]*\})\s*from\s/m.test(readFileSync(path.join(SITE, file), "utf8"));
    const offenders = edges(LANDING_PAGE_MODULES.map((m) => m.replace("@site/", "")))
      .filter(([, to]) => to !== "src/components/LandingPage/index.ts" && isBarrel(to))
      .map(([from, to]) => `${from} imports ${to}`);
    expect(offenders).toEqual([]);
  });

  it("only the kits import section, media and demo components (anything else would put them on every page)", () => {
    const SRC = path.join(SITE, "src");
    const imports = /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)["']([^"']+)["']/g;
    // a section's or media's folder (its index), or an /agent demo file
    const component = new RegExp(
      `^${LP.replace(/[\\/]/g, "[\\\\/]")}[\\\\/](?:sections|media)[\\\\/][A-Z]\\w*(?:[\\\\/]index)?$|` +
        `^${path.join(SRC, "components/Agents/demos").replace(/[\\/]/g, "[\\\\/]")}[\\\\/](?!types$)\\w+$`,
    );
    const offenders: string[] = [];
    for (const file of files(SRC, /\.(?:[jt]sx?)$/)) {
      if (file.startsWith(path.join(LP, "kits") + path.sep)) continue;
      for (const [, spec] of readFileSync(file, "utf8").matchAll(imports)) {
        const target = spec.startsWith("@site/") ? path.join(SITE, spec.slice(6)) : spec.startsWith(".") ? path.resolve(path.dirname(file), spec) : null;
        if (!target) continue;
        const resolved = target.replace(/\.(?:[jt]sx?)$/, "");
        // a component's own files may import each other
        if (component.test(resolved) && !path.dirname(file).startsWith(resolved.replace(/[\\/]index$/, ""))) {
          offenders.push(`${path.relative(SITE, file)} imports ${spec}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
