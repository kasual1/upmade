import type { UpmadeCanvasSnapshot, UpmadeChatRequest, UpmadeChatToolResultPart, UpmadeScriptedAnswer } from "@upmade/react-editor";
import { createCalculator, type DesignSystem } from "./calculator";

/** The prompt the chat box starts with. */
export const SUGGESTED_PROMPT = "Add a calculator";

const SIZE = { width: 220, height: 300 };
const GAP = 20;
/** How far a calculator is shifted from the one below it, when there is no room next to it. */
const SHIFT = 16;

/** The design system in `instructions`, e.g. "background #ffd5ea, corners 24px". What they don't name is plain gray. */
function readDesignSystem(instructions = ""): DesignSystem {
  const read = (name: string, fallback: string) => new RegExp(`\\b${name} ([#\\w-]+)`, "i").exec(instructions)?.[1] ?? fallback;
  return {
    background: read("background", "#eeeeee"),
    text: read("text color", "#333333"),
    accent: read("accent color", "#cccccc"),
    textOnAccent: read("text on accent", "#333333"),
    corners: read("corners", "8px"),
    font: read("font", "sans-serif"),
  };
}

/**
 * Where the calculator goes, from the `observe_canvas` result: at the center of the view, so the view needs no
 * `fit_viewport` afterwards. When something is there already, it goes next to it, or shifted on top of it when there is
 * no room. After three shifted ones, it starts over at the center.
 */
function placeCalculator(snapshot: string | undefined): { x: number; y: number } {
  try {
    const { viewport, objects } = JSON.parse(snapshot ?? "") as UpmadeCanvasSnapshot;
    const center = {
      x: Math.round(viewport.x + (viewport.width - SIZE.width) / 2),
      y: Math.round(viewport.y + (viewport.height - SIZE.height) / 2),
    };
    const isFree = (x: number) =>
      objects.every(
        object =>
          object.x >= x + SIZE.width ||
          object.x + object.width <= x ||
          object.y >= center.y + SIZE.height ||
          object.y + object.height <= center.y,
      );
    // The center first, then further and further to its right and left, as long as it is in view.
    for (let offset = 0; offset <= (viewport.width - SIZE.width) / 2; offset += SIZE.width + GAP) {
      const x = [center.x + offset, center.x - offset].find(isFree);
      if (x !== undefined) {
        return { x, y: center.y };
      }
    }
    const isTaken = (shift: number) =>
      objects.some(object => Math.abs(object.x - center.x - shift) < 1 && Math.abs(object.y - center.y - shift) < 1);
    const shift = [1, 2, 3].map(count => count * SHIFT).find(value => !isTaken(value)) ?? 0;
    return { x: center.x + shift, y: center.y + shift };
  } catch {
    return { x: 0, y: 0 };
  }
}

/** Whether a tool did what it was asked. */
function succeeded(result: UpmadeChatToolResultPart): boolean {
  try {
    return JSON.parse(result.output).completed === true;
  } catch {
    return false;
  }
}

/**
 * The demo's script: stands in for your server and its model, so the demo works without an API key. The page passes
 * it to `createScriptedTransport()`. A real model reads all of the `instructions` and writes the calculator's code
 * itself; this script only picks the design system out of them and puts it into code that is already written. Like a
 * model, it looks at the canvas, adds the calculator at the center of the view and says it is done. A real app uses
 * `createHttpTransport('/api/chat')` instead.
 */
export function answerInstructionsPrompt(request: UpmadeChatRequest): string | UpmadeScriptedAnswer {
  // The current turn: what followed the newest user message.
  const lastUser = request.messages.map(message => message.role).lastIndexOf("user");
  const results = request.messages
    .slice(lastUser + 1)
    .flatMap(message => message.parts)
    .filter((part): part is UpmadeChatToolResultPart => part.type === "tool-result");
  const offers = (name: string) => request.tools.some(tool => tool.name === name);

  // The calculator is placed: say how it went. A widget takes clicks once it is selected.
  const created = results.find(result => result.name === "create_iframe");
  if (created) {
    return succeeded(created)
      ? "Here is your calculator, built with your design system. Select it to use it."
      : "I could not add the calculator.";
  }
  if (!offers("create_iframe")) {
    return "I cannot build widgets here.";
  }
  // First look at the canvas, to find the center of the view.
  const observed = results.find(result => result.name === "observe_canvas");
  if (!observed && offers("observe_canvas")) {
    return { text: "Let me find a free spot.", toolCalls: [{ tool: "observe_canvas", input: {} }] };
  }
  const { name, html, css, script } = createCalculator(readDesignSystem(request.instructions));
  return {
    text: "Building a calculator with your design system.",
    toolCalls: [{ tool: "create_iframe", input: { name, ...placeCalculator(observed?.output), ...SIZE, html, css, script } }],
  };
}
