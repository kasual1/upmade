/**
 * The landing pages' view of the agents: every agent a section can show, by key, with what the landing pages need to
 * know about it (an accessible label, how far the drawing reaches past its box, whether it stacks several <Agent>s).
 * Each key's component is the EXISTING demo of the /agent page (src/components/Agents/demos/*), which each page's
 * kit (LandingPage/kits) imports for the agents it shows; this module holds no components, so the pages share it
 * without shipping each other's agents. Sections refer to agents only by these keys and render them through
 * <AgentSlot> (primitives/AgentSlot).
 *
 * The agents are placeholders here (plan §0): they are iterated on in their own stream of work and are read-only
 * for the landing page. This adapter never changes them.
 *
 * Keys are the /agent demo keys, computed as src/pages/agent.tsx does: the file name for a file with a default
 * export, or the entry's `key` for a file with a `demos` list (family.tsx gives squircle, circle, triangle, bullet,
 * pill). tests/landing-agents.spec.ts checks every key still matches a demo, so a rename on the agents side fails
 * fast.
 */
/**
 * How far the drawing reaches past the agent's box on each side, as a fraction of the box's size (0.5 on `top` is
 * half the box's height above it). 0 means the drawing stays inside the box on that side.
 */
export interface AgentReach {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface LandingAgentEntry {
  /** what the agent shows, for screen readers, when a section gives the agent meaning (most are decorative) */
  label: string;
  reach: AgentReach;
  /**
   * the demo stacks several <Agent>s (or, for devices, positions its agent absolutely inside a wrapper): the slot
   * hides it until mounted, so the server-rendered layers never show misaligned or all at once
   */
  composite?: boolean;
  /**
   * render the demo only after mounting (an empty box on the server). Set on handoff and shapeShift: composite agents,
   * hidden until mounted anyway, whose server HTML would add about 25 KB of markup to "/" (about 1.7 KB gzipped,
   * within the page) that shows only after hydration (shapeShift's own gate keeps it hidden even without scripts).
   * Their demos no longer inject a <style> tag (it broke hydration once the HTML minifier rewrote it), so the flag can
   * go if server-rendering them is ever wanted
   */
  clientOnly?: boolean;
  /**
   * where the agent's body (its outline) is drawn inside its box at rest, as fractions of the box (top, right,
   * bottom, left insets): needed for a corner agent, which is placed by its body, not its box (see CornerAgent)
   */
  body?: AgentReach;
  /**
   * where the drawing's left edge is at rest (outline strokes and hands included), as a fraction of the box from its
   * left side (negative: past it): the feature grid lines this edge up with the feature's title. For agents that
   * change shape, the edge of the widest shape, so none pokes past the title
   */
  bodyLeft?: number;
  /**
   * the overflow a media frame keeps room for when this is its corner agent, if less than `reach`: `reach` minus
   * decoration that may be cut off at the viewport's edge (the lovestruck agent's rising hearts spread far to each
   * side; reserving room for them would make the frame much narrower on phones)
   */
  frameReach?: AgentReach;
}

/** a reach, side by side as in CSS (top, right, bottom, left) */
const r = (top: number, right: number, bottom: number, left: number): AgentReach => ({ top, right, bottom, left });

/**
 * The reach numbers were measured on the real /agent demos (2026-11-24, at the agents' state of commit a5193a44):
 * a production build of /agent opened in Chromium with motion on, a 1400x1600 viewport so every demo plays at once
 * (110x110 px boxes), sampled about every 60 ms for 60 s (two loops of the longest, toolCycle's 26.3 s). Each sample
 * took the union of the screen rects of every drawn element in the demo's figure (path, circle, rect... that is
 * displayed and not at opacity 0, plus half its stroke, clipped to its <svg> where that clips, and any <canvas>),
 * compared it with the demo's box (the figure's first element), and kept the maximum per side. The values here are
 * those maxima rounded up to 0.01 and floored at 0. They do not include the hover hop (a few % more upwards).
 * Re-measure with scripts/measure-agent-reach.mjs when the agents change.
 */
/**
 * The corner agents' `body` insets were measured on the new landing page (then previewed at /landing-next/; production build of a34bf8cf, reduced motion so
 * each shows its rest pose): the bounding rect of the agent's [data-part="outline"] against its box, at 1440 and
 * 390 px wide (the same fractions at both sizes). Re-measure when the agents stream changes these demos.
 */
export const LANDING_AGENTS = {
  // the five shapes idling (family.tsx); the squircle is the pink logo agent's look
  squircle: { label: "The pink square Upmade agent", reach: r(0, 0, 0, 0) },
  circle: { label: "The blue round Upmade agent", reach: r(0, 0, 0, 0) },
  triangle: { label: "The green triangular Upmade agent", reach: r(0, 0, 0, 0) },
  bullet: { label: "The yellow bullet-shaped Upmade agent", reach: r(0, 0, 0, 0) },
  pill: { label: "The violet pill-shaped Upmade agent", reach: r(0, 0, 0, 0) },

  // hero
  toolCycle: {
    label: "The pink Upmade agent drawing, erasing, juggling shapes, typing and taking a photo in turn",
    reach: r(0.64, 0.36, 0.11, 0.18),
  },

  // feature grid
  key: {
    label: "An agent revealing a golden key from behind its back",
    reach: r(0, 0, 0, 0.08),
    bodyLeft: -0.038,
  },
  handoff: {
    label: "Two agents passing a document to each other",
    reach: r(0, 0.18, 0, 0.21),
    // the triangle's outline
    bodyLeft: -0.205,
    composite: true,
    clientOnly: true,
  },
  shapeShift: {
    label: "An agent changing shape from a circle to a triangle to a square",
    reach: r(0, 0, 0, 0),
    // the square's and the triangle's edge (the circle is a little narrower)
    bodyLeft: 0.15,
    composite: true,
    clientOnly: true,
  },
  controlPanel: {
    label: "An agent at a control panel, pressing a button that reshapes and repaints it",
    reach: r(0.04, 0.5, 0, 0.65),
    bodyLeft: 0.143,
  },
  devices: {
    label: "An agent holding up a phone, then a tablet, then a laptop",
    reach: r(0, 0, 0, 0),
    bodyLeft: 0.013,
    composite: true,
  },
  // its left hand
  book: { label: "An agent speed-reading a book", reach: r(0, 0, 0, 0), bodyLeft: 0.085 },

  // showcase corners
  juggler: {
    label: "An agent juggling a vase, an apple and a calculator",
    reach: r(0.71, 0.1, 0, 0.1),
    body: r(0.181, 0.203, 0.225, 0.203),
  },
  frameworkSign: {
    label: "An agent holding up a sign that switches between React, Vue and Angular",
    reach: r(0.58, 0.12, 0, 0.02),
    body: r(0.211, 0.326, 0.227, 0.03),
  },
  cyclingGlasses: {
    label: "An agent putting on cycling glasses and crouching for speed",
    reach: r(0, 0.14, 0, 0),
    body: r(0.26, 0.209, 0.224, 0.204),
  },

  // the /agentic page's feature agents (cursor, plug, wizard, painter; key and book are above) and corner agents
  // (lovestruck, hatSwap, bouquetReveal; body insets measured on /agent?only=<key> the same way, 2026-11-25)
  cursor: {
    label: "An agent turning into a cursor arrow and clicking",
    reach: r(0, 0, 0, 0),
    bodyLeft: 0.175,
  },
  plug: {
    label: "An agent plugging a plug into a socket",
    reach: r(0, 0.03, 0, 0.03),
    // its body: the left hand swings out to about 0 and back while it handles the plug, so its rest spot would leave
    // the body standing well inside the title's edge most of the time
    bodyLeft: 0.148,
  },
  wizard: {
    label: "An agent conjuring a vase, an apple and a rabbit from a hat",
    reach: r(0.28, 0.13, 0, 0.23),
    bodyLeft: -0.215,
  },
  painter: {
    label: "An agent in a beret painting at an easel",
    reach: r(0.23, 0.01, 0, 0.31),
    // its hand
    bodyLeft: -0.217,
    composite: true,
  },
  lovestruck: {
    label: "A lovestruck agent with hearts bubbling up behind it",
    reach: r(1.7, 0.57, 0.04, 0.57),
    // the agent itself stays in its box; only the hearts' canvas reaches out
    frameReach: r(0, 0, 0.04, 0),
    body: r(0.159, 0.191, 0.222, 0.185),
  },
  hatSwap: { label: "An agent swapping hats", reach: r(0.51, 0, 0, 0), body: r(0.211, 0.178, 0.227, 0.178) },
  bouquetReveal: {
    label: "An agent pulling a bouquet out from behind its back",
    reach: r(0, 0.2, 0, 0),
    body: r(0.177, 0.203, 0.225, 0.203),
  },
} satisfies Record<string, LandingAgentEntry>;

export type AgentKey = keyof typeof LANDING_AGENTS;

/**
 * The events each pairing agent's demo forwards to `onEvent` (plan §3.5, wired in M11): the sign → the code typer,
 * the glasses → the star board, the tool cycle ↔ the toolbar, the hat swap → the themes. validate.ts checks each
 * corner agent emits an event its media `listens` to, and that the hero's tools are toolCycle `tool:*` events. The
 * names come from the animations' `events` data (animations/frameworkSign.ts, cyclingGlasses.ts, toolCycle.ts,
 * hatSwap.ts, bouquetReveal.ts, lovestruck.ts); tests/landing-agents.spec.ts and tests/landing-m11.spec.ts check
 * they are exactly those.
 */
export const AGENT_EVENTS = {
  frameworkSign: ["flip"],
  cyclingGlasses: ["glassesOn", "glassesOff"],
  toolCycle: [
    "tool:cursor",
    "tool:pen",
    "tool:eraser",
    "tool:arrow",
    "tool:shapeRectangle",
    "tool:type",
    "tool:image",
  ],
  hatSwap: ["swap", "putOn"],
  bouquetReveal: ["present"],
  lovestruck: ["smile"],
} as const satisfies Partial<Record<AgentKey, readonly string[]>>;

/** The event names an agent is expected to emit (`never` for one without events). */
export type AgentEventName<K extends AgentKey> = K extends keyof typeof AGENT_EVENTS
  ? (typeof AGENT_EVENTS)[K][number]
  : never;

/** The reach of an agent drawn `sizePx` wide and high, in px per side. */
export function reachInsets(key: AgentKey, sizePx: number): AgentReach {
  const { top, right, bottom, left } = LANDING_AGENTS[key].reach;
  const px = (f: number) => Math.ceil(f * sizePx);
  return { top: px(top), right: px(right), bottom: px(bottom), left: px(left) };
}

/**
 * Padding that makes room for an agent's reach around a box of `sizePx`, for a container that must not clip it or
 * let it run into its neighbours (e.g. `style={reachPadding("juggler", 96)}`). Pass `"margin"` for the same space
 * as margin.
 */
export function reachPadding(key: AgentKey, sizePx: number, as: "padding" | "margin" = "padding") {
  const { top, right, bottom, left } = reachInsets(key, sizePx);
  return { [as]: `${top}px ${right}px ${bottom}px ${left}px` } as { padding?: string; margin?: string };
}
