import type {
  UpmadeAgentToolResult,
  UpmadeCanvasSnapshot,
  UpmadeChatRequest,
  UpmadeScriptedAnswer,
} from '@upmade/angular-editor';

/*
 * The demo's script stands in for your server and its model, so the demo works without an API key. The page passes it
 * to `createScriptedTransport()`. A real model gets the same request and chooses its tool calls itself; here only that
 * choice is scripted, the tools and the widgets run for real. A real app uses `createHttpTransport('/api/chat')`.
 */

/** The prompts that the buttons above the board put into the chat box. */
export const LABELS_PROMPT = 'Make address labels for our customers';
export const TOTAL_PROMPT = 'Add a total row to the budget';

/** Fits into the view, above the chat box. */
const DOCUMENT_SIZE = { width: 440, height: 360 };

/** Space between the document and the objects on the board. */
const GAP = 40;

/** What the tools answered in the current turn. */
interface Turn {
  board?: UpmadeCanvasSnapshot;
  customers?: { name: string; street: string; city: string }[];
  created?: UpmadeAgentToolResult;
  read?: UpmadeAgentToolResult;
  /** The results of the widget's actions, in order. */
  actions: unknown[];
}

/** One model step. Each step reads what the tools have answered so far and decides what comes next. */
export function answerWidgetsPrompt(request: UpmadeChatRequest): string | UpmadeScriptedAnswer {
  const lastUser = request.messages.map(message => message.role).lastIndexOf('user');
  const firstPart = request.messages[lastUser]?.parts[0];
  const prompt = firstPart?.type === 'text' ? firstPart.text : '';

  const turn: Turn = { actions: [] };
  for (const part of request.messages.slice(lastUser + 1).flatMap(message => message.parts)) {
    if (part.type !== 'tool-result') continue;
    const output = JSON.parse(part.output);
    // A real model would read why a tool failed and maybe try again. This one stops.
    if (part.isError || output.completed === false) {
      return `I had to stop: ${part.name} failed (${output.message ?? output.reason}).`;
    }
    if (part.name === 'observe_canvas') turn.board = output;
    if (part.name === 'list_customers') turn.customers = output.customers;
    if (part.name === 'create_widget') turn.created = output;
    if (part.name === 'read_widget') turn.read = output;
    if (part.name === 'call_widget') turn.actions.push(output.result);
  }

  if (/label/i.test(prompt)) return makeLabels(turn);
  if (/total/i.test(prompt)) return addTotalRow(turn);
  return 'This demo makes address labels and adds a total row. Pick one of the two prompts above the board.';
}

function makeLabels({ board, customers, created, actions }: Turn): string | UpmadeScriptedAnswer {
  // 1. Look for free space on the board, and ask the app for the addresses.
  if (!board || !customers) {
    return {
      text: 'Let me look at the board and get the addresses.',
      toolCalls: [{ tool: 'observe_canvas' }, { tool: 'list_customers' }],
    };
  }

  // 2. Place a document, right of everything else. The answer contains the widget's guide.
  if (!created) {
    const x = Math.max(...board.objects.map(object => object.x + object.width + GAP), 0);
    const y = Math.min(...board.objects.map(object => object.y), 0);
    const input = { widget: 'upmade.document', name: 'Address labels', x, y, ...DOCUMENT_SIZE };
    return { text: 'Placing a document for them.', toolCalls: [{ tool: 'create_widget', input }] };
  }

  const objectId = created.objectIds![0];
  const [filled, checked] = actions as [{ labels: number }?, { problems: unknown[] }?];

  // 3. The guide lists the document's actions with their input. One of them fills label sheets.
  if (!filled) {
    if (!created.guide?.actions?.['fill_labels']) {
      return "This document can't fill label sheets.";
    }
    const texts = customers.map(({ name, street, city }) => `${name}\n${street}\n${city}`);
    return {
      text: 'Its guide says how to fill a label sheet. Avery L7160 has 21 labels, enough for everyone.',
      toolCalls: [
        { tool: 'fit_viewport', input: { objectIds: [objectId] } },
        callWidget(objectId, 'fill_labels', { preset: 'avery-l7160', texts }),
      ],
    };
  }

  // 4. A model can't see the sheet, so it asks the widget to measure the texts.
  if (!checked) {
    return { text: 'Checking that every address fits.', toolCalls: [callWidget(objectId, 'check_layout', {})] };
  }

  const check = checked.problems.length === 0 ? 'every address fits' : `${checked.problems.length} addresses don't fit`;
  return [
    `Your ${filled.labels} labels are ready, and ${check}. Use Export in the titlebar to print them.`,
    'Undo takes all of it back in one step.',
  ].join(' ');
}

function addTotalRow({ board, read, actions }: Turn): string | UpmadeScriptedAnswer {
  // 1. Find the spreadsheet.
  if (!board) {
    return { text: 'Let me find the budget.', toolCalls: [{ tool: 'observe_canvas' }] };
  }
  const objectId = board.objects.find(object => object.widget?.id === 'upmade.spreadsheet')?.id;
  if (!objectId) {
    return 'There is no spreadsheet on the board.';
  }

  // 2. Read its guide, then its cells.
  if (!read) {
    return {
      text: 'Reading how it works.',
      toolCalls: [
        { tool: 'fit_viewport', input: { objectIds: [objectId] } },
        { tool: 'read_widget', input: { objectId } },
      ],
    };
  }
  const [range, written] = actions as [{ values: unknown[][]; layout: string }?, { results: Record<string, number> }?];
  if (!range) {
    return { text: 'Reading the cells.', toolCalls: [callWidget(objectId, 'get_range', {})] };
  }

  // 3. Add up every column with numbers, in the row below the last one.
  const { values, layout } = range;
  const row = values.length + 1;
  const columns = [...'ABCDEFGH']
    .map((letter, index) => ({ letter, title: values[0]?.[index], cell: `${letter}${row}` }))
    .filter((_, index) => values.some(cells => typeof cells[index] === 'number'));
  if (!written) {
    if (values.at(-1)?.[0] === 'Total') {
      return 'The budget already has a total row.';
    }
    if (columns.length === 0) {
      return 'There are no numbers to add up.';
    }
    const sums = columns.map(({ letter, cell }) => [cell, `=SUM(${letter}2:${letter}${row - 1})`]);
    const cells = { [`A${row}`]: 'Total', ...Object.fromEntries(sums) };
    const format = { bold: true, border: 'top' };
    return {
      text: 'Adding the row, with formulas that follow later changes.',
      toolCalls: [
        callWidget(objectId, 'set_cells', { cells, layout }),
        callWidget(objectId, 'format_cells', { range: `A${row}:${columns.at(-1)!.cell}`, format, layout }),
      ],
    };
  }

  const totals = columns.map(({ title, cell }) => `${title} €${written.results[cell]}`);
  return `Done. The totals are: ${totals.join(', ')}.`;
}

/** Runs an action of a widget. Models write its input as a JSON string. */
function callWidget(objectId: string, action: string, input: object) {
  return { tool: 'call_widget', input: { objectId, action, input: JSON.stringify(input) } };
}
