import type { UpmadeChatMessage, UpmadeChatRequest, UpmadeChatToolResultPart, UpmadeScriptedAnswer } from "@upmade/react-editor";

/** The prompt the chat box starts with. */
export const SUGGESTED_PROMPT = "Make the selected object yellow";

/**
 * The fill and outline for each color word the script knows, in the style of the seed shapes: a pastel fill and a
 * bright outline of the same hue. Pink, blue and green are the seed shapes' own colors.
 */
const COLORS: Record<string, { fillColor: string; strokeColor: string }> = {
  yellow: { fillColor: "#fff1c2", strokeColor: "#ffc83d" },
  pink: { fillColor: "#ffd5ea", strokeColor: "#ff6ab5" },
  blue: { fillColor: "#d7eeff", strokeColor: "#6fc3ff" },
  green: { fillColor: "#ccf6db", strokeColor: "#4ade80" },
  purple: { fillColor: "#e6dcff", strokeColor: "#a78bfa" },
  orange: { fillColor: "#ffe2c6", strokeColor: "#ff9f43" },
  red: { fillColor: "#ffd6d6", strokeColor: "#ff6b6b" },
};

const COLOR_WORD = new RegExp(`\\b(${Object.keys(COLORS).join("|")})\\b`);

/** How the text part the session adds for the chips starts. One line per chip follows. */
const CHIPS_HEADER = "The prompt refers to:";

function texts(message: UpmadeChatMessage | undefined): string[] {
  return message?.parts.flatMap(part => (part.type === "text" ? [part.text] : [])) ?? [];
}

/** The object IDs in the chip lines, e.g. "- Shape (objectId: abc)". An object can have more than one chip. */
function chipObjectIds(chipText: string): string[] {
  return [...new Set(Array.from(chipText.matchAll(/objectId: ([^,)\s]+)/g), match => match[1]))];
}

/** Why the tool did not make the change, or `null` when it did. */
function refusal(result: UpmadeChatToolResultPart): string | null {
  try {
    const output = JSON.parse(result.output);
    return output.completed === true ? null : String(output.reason ?? "unknown reason");
  } catch {
    return "the tool failed";
  }
}

/**
 * The demo's script: stands in for your server and its model, so the demo works without an API key. The page passes
 * it to `createScriptedTransport()`. The session sends the chips as a text part after the prompt, with the names and
 * IDs of the objects, so a real model knows what "this" means. Like one, the script restyles those objects with
 * `set_style` and says it is done. Without chips, it asks the user to select the objects first. A real app uses
 * `createHttpTransport('/api/chat')` instead.
 */
export function answerChipsPrompt(request: UpmadeChatRequest): string | UpmadeScriptedAnswer {
  // The current turn: the newest user message and what followed it.
  const lastUser = request.messages.map(message => message.role).lastIndexOf("user");
  const [prompt = "", ...extra] = texts(request.messages[lastUser]);
  const ids = chipObjectIds(extra.find(text => text.startsWith(CHIPS_HEADER)) ?? "");
  const color = prompt.toLowerCase().match(COLOR_WORD)?.[1] ?? "yellow";
  const them = ids.length === 1 ? "it" : "them";

  // The tool ran: say how it went.
  const result = request.messages
    .slice(lastUser + 1)
    .flatMap(message => message.parts)
    .find(part => part.type === "tool-result");
  if (result) {
    const reason = refusal(result);
    return reason ? `I could not restyle ${them} (${reason}).` : `Done: ${them === "it" ? "it is" : "they are"} ${color} now.`;
  }

  if (ids.length === 0) {
    return 'Which objects do you mean? Select them first, so they show up as chips above the chat box. If no chips show up, turn on "Objects" in the "+" menu.';
  }
  if (!request.tools.some(tool => tool.name === "set_style")) {
    return "I cannot restyle objects here.";
  }
  return {
    text: `Making ${them} ${color}.`,
    toolCalls: [{ tool: "set_style", input: { objectIds: ids, style: COLORS[color] } }],
  };
}
