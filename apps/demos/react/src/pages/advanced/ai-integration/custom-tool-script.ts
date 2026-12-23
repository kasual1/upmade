import type { UpmadeCanvasSnapshot, UpmadeChatRequest, UpmadeScriptedAnswer } from "@upmade/react-editor";
import { REPORT_SIZE } from "./sales-report-tool";

/** The prompt the chat box starts with. */
export const SUGGESTED_PROMPT = "Add the sales report for 2026-Q3";

/** Space between a new report and the objects already in view. */
const GAP = 40;

/** The quarter a prompt names, as "2026-Q3". "Q3 2026" works too. */
function findQuarter(prompt: string): string | null {
  const yearFirst = /\b(\d{4})[-\s]?Q([1-4])\b/i.exec(prompt);
  if (yearFirst) {
    return `${yearFirst[1]}-Q${yearFirst[2]}`;
  }
  const quarterFirst = /\bQ([1-4])[-\s]?(\d{4})\b/i.exec(prompt);
  return quarterFirst ? `${quarterFirst[2]}-Q${quarterFirst[1]}` : null;
}

/** Where the report goes, from the `observe_canvas` result: centered in the view, or right of the objects in it. */
function placeReport(output: string | undefined): { x: number; y: number } {
  try {
    const { viewport, objects = [] } = JSON.parse(output ?? "") as UpmadeCanvasSnapshot;
    const y = viewport.y + (viewport.height - REPORT_SIZE.height) / 2;
    if (objects.length === 0) {
      return { x: viewport.x + (viewport.width - REPORT_SIZE.width) / 2, y };
    }
    return { x: Math.max(...objects.map(object => object.x + object.width)) + GAP, y };
  } catch {
    return { x: 0, y: 0 };
  }
}

/** A tool's result as JSON, or an empty object when it is not JSON. */
function parseOutput(output: string): { completed?: boolean; objectIds?: string[]; message?: string } {
  try {
    return JSON.parse(output) ?? {};
  } catch {
    return {};
  }
}

/**
 * The demo's script: stands in for your server and its model, so the demo works without an API key. The page passes
 * it to `createScriptedTransport()`. The app's `add_sales_report` tool comes with the request, next to the canvas
 * tools, so a real model calls it like any other. Like one, the script looks at the view, adds the report there and
 * brings it into view. When the tool fails, it reads the error and tells the user. A real app uses
 * `createHttpTransport('/api/chat')` instead.
 */
export function answerReportPrompt(request: UpmadeChatRequest): string | UpmadeScriptedAnswer {
  // The current turn: the newest user message and what followed it.
  const lastUser = request.messages.map(message => message.role).lastIndexOf("user");
  const firstPart = request.messages[lastUser]?.parts[0];
  const prompt = firstPart?.type === "text" ? firstPart.text : "";
  const results = request.messages
    .slice(lastUser + 1)
    .flatMap(message => message.parts.flatMap(part => (part.type === "tool-result" ? [part] : [])));
  const offers = (name: string) => request.tools.some(tool => tool.name === name);

  if (!offers("add_sales_report")) {
    return "I cannot add sales reports here.";
  }
  const quarter = findQuarter(prompt);
  if (!quarter) {
    return "I can only add sales reports here. Which quarter should it show, for example 2026-Q3?";
  }

  const view = results.find(result => result.name === "observe_canvas");
  if (!view && offers("observe_canvas")) {
    return { text: "Let me look at your view first.", toolCalls: [{ tool: "observe_canvas", input: { scope: "viewport" } }] };
  }

  const added = results.find(result => result.name === "add_sales_report");
  if (!added) {
    return {
      text: `Adding the report for ${quarter}.`,
      toolCalls: [{ tool: "add_sales_report", input: { quarter, ...placeReport(view?.output) } }],
    };
  }

  // When the tool throws, the result is an error with the tool's message.
  const output = parseOutput(added.output);
  if (added.isError || output.completed !== true) {
    return `I could not add the report. ${output.message ?? ""}`.trim();
  }

  if (offers("fit_viewport") && !results.some(result => result.name === "fit_viewport")) {
    return { text: "Bringing it into view.", toolCalls: [{ tool: "fit_viewport", input: { objectIds: output.objectIds } }] };
  }
  return `Here is the sales report for ${quarter}. To take it back, click an empty spot on the board and press Ctrl+Z.`;
}
