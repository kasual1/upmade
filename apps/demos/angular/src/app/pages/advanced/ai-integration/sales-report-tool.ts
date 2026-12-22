import { formatAgentToolResult, UpmadeIframeObject, type UpmadeChatTool } from '@upmade/angular-editor';

/** Revenue per plan in thousand US dollars, by quarter. A real app asks its backend. */
const SALES: Record<string, Record<string, number>> = {
  '2026-Q1': { Starter: 42, Pro: 118, Team: 76, Enterprise: 154 },
  '2026-Q2': { Starter: 48, Pro: 131, Team: 89, Enterprise: 162 },
  '2026-Q3': { Starter: 51, Pro: 140, Team: 104, Enterprise: 188 },
};

/** The size of a report on the canvas. */
export const REPORT_SIZE = { width: 420, height: 280 };

const REPORT_CSS = `
  body { box-sizing: border-box; display: flex; flex-direction: column; padding: 16px 20px 12px; background: #fff; color: #191919; font: 12px/1.4 Roboto, system-ui, sans-serif; }
  h1 { margin: 0; font-size: 15px; }
  p { margin: 0 0 8px; color: #666; }
  .chart { flex: 1; min-height: 0; display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; grid-template-rows: 1fr auto; }
  .plot { display: flex; flex-direction: column; justify-content: flex-end; align-items: center; gap: 4px; border-bottom: 1px solid #d9d9d9; }
  .bar { width: 24px; background: #257de0; border-radius: 4px 4px 0 0; }
  span { padding-top: 6px; text-align: center; color: #666; }
`;

/** The report's page: one column per plan, scaled to the best one. Plain HTML and CSS, no scripts. */
function renderReport(quarter: string, sales: Record<string, number>): string {
  const values = Object.values(sales);
  const max = Math.max(...values);
  const total = values.reduce((sum, value) => sum + value, 0);
  const columns = Object.entries(sales).map(([plan, value]) => {
    // The best plan's bar takes 80% of the column, which leaves room for its label.
    const height = Math.round((value / max) * 80);
    return `<div class="plot"><b>$${value}k</b><div class="bar" style="height: ${height}%"></div></div><span>${plan}</span>`;
  });
  return `<h1>Revenue by plan, ${quarter}</h1><p>Total: $${total}k</p><div class="chart">${columns.join('')}</div>`;
}

/** The tool's input, checked. Throws for input the model got wrong. */
function readInput(input: unknown): { quarter: string; x: number; y: number } {
  const { quarter, x, y } = (input ?? {}) as Record<string, unknown>;
  if (typeof quarter !== 'string' || !/^\d{4}-Q[1-4]$/.test(quarter)) {
    throw new Error('"quarter" must look like "2026-Q3".');
  }
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) {
    throw new Error('"x" and "y" must be numbers.');
  }
  return { quarter, x, y };
}

/**
 * A tool of the app: adds the sales report of a quarter to the canvas, as a chart in an iframe. The session offers
 * it to the model next to the canvas tools. When it throws, the prompt goes on: the model gets the error as the
 * tool's result and can tell the user.
 */
export const addSalesReportTool: UpmadeChatTool = {
  name: 'add_sales_report',
  description: `Adds the sales report of a quarter, for example "2026-Q3", as a ${REPORT_SIZE.width} × ${REPORT_SIZE.height} chart with its top-left corner at (x, y).`,
  inputSchema: {
    type: 'object',
    properties: {
      quarter: { type: 'string', description: 'The quarter, for example "2026-Q3".' },
      x: { type: 'number', description: 'World x of the top-left corner.' },
      y: { type: 'number', description: 'World y of the top-left corner.' },
    },
    required: ['quarter', 'x', 'y'],
  },
  run: async (input, { actor }) => {
    const { quarter, x, y } = readInput(input);
    const sales = SALES[quarter];
    if (!sales) {
      throw new Error(`There is no sales report for ${quarter}. Reports exist for ${Object.keys(SALES).join(', ')}.`);
    }
    const report = new UpmadeIframeObject({
      name: `Sales report ${quarter}`,
      title: `Sales report ${quarter}`,
      html: renderReport(quarter, sales),
      css: REPORT_CSS,
      translateX: x,
      translateY: y,
      ...REPORT_SIZE,
    });
    // Added through the session's actor, so it undoes and stops like the changes of the canvas tools.
    return formatAgentToolResult(await actor.perform({ type: 'addObject', object: report }));
  },
};
