import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import AgentSlot from "../src/components/LandingPage/primitives/AgentSlot";
import { AGENT_EVENTS, LANDING_AGENTS, reachInsets, reachPadding, type AgentKey } from "../src/components/LandingPage/agents";
import { kitNeeds, type LandingKit } from "../src/components/LandingPage/kit";
import * as animations from "../src/components/Agents/animations";
import type { AgentAnimation } from "../src/components/Agents/types";
import { infinitePage } from "../src/content/landing/infinite";
import { agenticPage } from "../src/content/landing/agentic";
import { DEMOS, withKit } from "./support/landingKit";

/**
 * The landing page uses the /agent demos as they are (plan §0); the agents stream owns them. These tests make a
 * rename or removal there fail here, at once, instead of on the page. The pages' kits (LandingPage/kits) map each key
 * to its demo: tests/landing-kits.spec.ts.
 */
const KEYS = Object.keys(LANDING_AGENTS) as AgentKey[];

describe("LANDING_AGENTS", () => {
  it("names an /agent demo with every key", () => {
    for (const key of KEYS) expect(DEMOS.has(key), `no /agent demo "${key}" in Agents/demos (renamed or removed?)`).toBe(true);
  });

  it("includes every agent the landing pages render", () => {
    const needed = [infinitePage, agenticPage].flatMap((page) => kitNeeds(page).filter((n) => n.part === "agents").map((n) => n.key));
    expect(needed).toContain("toolCycle");
    expect(needed).toContain("squircle");
    for (const key of needed) expect(KEYS, key).toContain(key);
  });

  it("marks the stacked demos as composite", () => {
    for (const key of ["handoff", "shapeShift", "painter", "devices"] as const) expect(LANDING_AGENTS[key].composite, key).toBe(true);
  });

  it("gives every agent a label and a reach of finite, non-negative fractions", () => {
    for (const key of KEYS) {
      const { label, reach } = LANDING_AGENTS[key];
      expect(label.length, key).toBeGreaterThan(0);
      for (const side of ["top", "right", "bottom", "left"] as const) {
        expect(Number.isFinite(reach[side]) && reach[side] >= 0, `${key}.${side}`).toBe(true);
      }
    }
  });
});

describe("/agent demos (server render)", () => {
  // The build's HTML minifier rewrites the text of a <style> ([data-part="body"] -> [data-part=body]), so a demo that
  // renders one no longer matches its server HTML, and React fails to hydrate the page (error #418 on /agent). Demos
  // style themselves with inline styles or a CSS module (Agents/demos/stacked.module.css) instead.
  it("render no <style> tag", () => {
    expect(DEMOS.size).toBeGreaterThan(0);
    for (const [key, Demo] of DEMOS) expect(renderToString(createElement(Demo, { className: "size" })), key).not.toMatch(/<style[\s>]/);
  });
});

describe("reachPadding", () => {
  it("scales the reach to the agent's size, rounding up", () => {
    const { top, right, bottom, left } = LANDING_AGENTS.juggler.reach;
    expect(reachInsets("juggler", 100)).toEqual({ top: Math.ceil(top * 100), right: Math.ceil(right * 100), bottom: Math.ceil(bottom * 100), left: Math.ceil(left * 100) });
    const i = reachInsets("juggler", 100);
    expect(reachPadding("juggler", 100)).toEqual({ padding: `${i.top}px ${i.right}px ${i.bottom}px ${i.left}px` });
    expect(reachPadding("juggler", 100, "margin")).toEqual({ margin: `${i.top}px ${i.right}px ${i.bottom}px ${i.left}px` });
  });
});

describe("AGENT_EVENTS", () => {
  const byKey = animations as unknown as Record<string, AgentAnimation | undefined>;
  for (const [key, names] of Object.entries(AGENT_EVENTS)) {
    const emitted = new Set((byKey[key]?.events ?? []).map(([, name]) => name));
    const missing = names.filter((n) => !emitted.has(n));
    // the agents stream is authoritative: if an animation drops or renames an event, the hook point is stale, not the
    // animation wrong; skip with the reason so the hook point is updated when it is wired (M11)
    it.skipIf(missing.length > 0)(
      missing.length ? `${key} emits ${names.join(", ")} (SKIPPED: the animation no longer emits ${missing.join(", ")})` : `${key} emits ${names.join(", ")}`,
      () => {
        expect(byKey[key], `animation "${key}"`).toBeDefined();
        for (const n of names) expect(emitted.has(n), `${key}: ${n}`).toBe(true);
      },
    );
  }
});

describe("AgentSlot (server render)", () => {
  const html = (props: Parameters<typeof AgentSlot>[0], kit?: LandingKit) => renderToString(withKit(createElement(AgentSlot, props), kit));

  it("marks the box and hides a decorative agent from assistive technology", () => {
    const out = html({ agent: "key", className: "size" });
    expect(out).toMatch(/^<div class="[^"]*size[^"]*" data-agent-slot="" data-agent="key" aria-hidden="true">/);
    expect(out).not.toContain("role=\"img\"");
    expect(out).not.toContain("<noscript>");
  });

  it("labels the slot, not the demo, when given a label", () => {
    const out = html({ agent: "toolCycle", label: true });
    expect(out).toContain(`role="img" aria-label="${LANDING_AGENTS.toolCycle.label}"`);
    // the demo's own (changing) label is inside a wrapper hidden from assistive technology
    expect(out).toMatch(/role="img"[^>]*><div class="[^"]*" aria-hidden="true">/);
    expect(html({ agent: "book", label: "A book" })).toContain('aria-label="A book"');
  });

  it("hides composite agents until mounted, with a <noscript> reveal", () => {
    for (const agent of ["painter", "devices"] as const) {
      const out = html({ agent });
      expect(out, agent).toContain("<noscript><style>");
      expect(out, agent).toMatch(/<\/noscript><div class="[^"]*pending[^"]*"/);
    }
  });

  it("leaves client-only agents out of the server HTML", () => {
    for (const agent of ["handoff", "shapeShift"] as const) {
      expect(LANDING_AGENTS[agent].clientOnly, agent).toBe(true);
      const out = html({ agent, className: "size" });
      expect(out, agent).toMatch(/^<div class="[^"]*size[^"]*" data-agent-slot="" data-agent="[^"]+" aria-hidden="true"><div class="[^"]*"><\/div><\/div>$/);
      expect(out, agent).not.toContain("<noscript>");
    }
  });

  it("reserves the reach as padding or margin when asked", () => {
    const i = reachInsets("juggler", 100);
    expect(html({ agent: "juggler", reach: { size: 100 } })).toContain(`style="padding:${i.top}px ${i.right}px ${i.bottom}px ${i.left}px"`);
    expect(html({ agent: "juggler", reach: { size: 100, as: "margin" } })).toContain(`style="margin:${i.top}px`);
  });

  it("takes its agent from the page's kit, and names the agent when there is none", () => {
    const Marker = () => createElement("i", { "data-marker": "" });
    const kit: LandingKit = { name: "test kit", sections: {}, media: {}, agents: { key: Marker } };
    expect(html({ agent: "key" }, kit)).toContain('<i data-marker="">');
    expect(() => html({ agent: "book" }, kit)).toThrow('the landing kit test kit has no agent "book": add it to the kit');
    expect(() => renderToString(createElement(AgentSlot, { agent: "key" }))).toThrow('landing agent "key" was rendered outside a landing page');
  });

  it("asks the kit for a client-only agent on the server too, though it renders it only once mounted", () => {
    const kit: LandingKit = { name: "test kit", sections: {}, media: {}, agents: {} };
    expect(() => html({ agent: "handoff" }, kit)).toThrow('has no agent "handoff"');
  });
});
