import { formatAgentToolResult, UpmadeIframeObject, type UpmadeChatTool } from '@upmade/angular-editor';

/** Revenue per plan in thousand US dollars, by quarter. A real app asks its backend. */
const SALES: Record<string, Record<string, number>> = {
  '2026-Q1': { Starter: 42, Pro: 118, Team: 76, Enterprise: 154 },
  '2026-Q2': { Starter: 48, Pro: 131, Team: 89, Enterprise: 162 },
  '2026-Q3': { Starter: 51, Pro: 140, Team: 104, Enterprise: 188 },
};

/** The size of a report on the canvas. */
export const REPORT_SIZE = { width: 420, height: 280 };

/** The report's corners, rounded like the windows on our website. */
const CORNERS = '18px';

/** The color of each plan's bar. */
const COLORS: Record<string, string> = { Starter: '#6fc3ff', Pro: '#ff6ab5', Team: '#4ade80', Enterprise: '#ffd60a' };

/** A window like those on our website: an ink outline, a title bar and bold colors. */
const REPORT_CSS = `
  :root { background: transparent; }
  body { color: #0a0a0a; font: 13px/1.3 Inter, system-ui, sans-serif; }
  main { box-sizing: border-box; display: flex; flex-direction: column; height: 100%; border: 2.5px solid #0a0a0a; border-radius: ${CORNERS}; background: linear-gradient(#ffffff, #fafaf8); }
  header { display: flex; align-items: center; justify-content: space-between; padding: 10px 10px 10px 18px; border-bottom: 2.5px solid #0a0a0a; }
  h1 { margin: 0; font-size: 15px; font-weight: 700; }
  p { margin: 0; padding: 4px 12px; border-radius: 999px; background: #f4f4f5; font-weight: 650; }
  .chart { flex: 1; min-height: 0; display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; grid-template-rows: 1fr auto; padding: 14px 18px 12px; }
  .plot { display: flex; flex-direction: column; justify-content: flex-end; align-items: center; gap: 6px; border-bottom: 2.5px solid #0a0a0a; }
  .bar { box-sizing: border-box; width: 48px; border: 2.5px solid #0a0a0a; border-bottom: 0; border-radius: 10px 10px 0 0; }
  span { padding-top: 8px; text-align: center; color: #5c5c5c; font-weight: 600; }
`;

/** The report's page: one column per plan, scaled to the best one. Plain HTML and CSS, no scripts. */
function renderReport(quarter: string, sales: Record<string, number>): string {
  const values = Object.values(sales);
  const max = Math.max(...values);
  const total = values.reduce((sum, value) => sum + value, 0);
  const columns = Object.entries(sales).map(([plan, value]) => {
    // The best plan's bar takes 80% of the column, which leaves room for its label.
    const height = Math.round((value / max) * 80);
    return `<div class="plot"><b>$${value}k</b><div class="bar" style="height: ${height}%; background: ${COLORS[plan]}"></div></div><span>${plan}</span>`;
  });
  return `<main><header><h1>Revenue by plan, ${quarter}</h1><p>Total: $${total}k</p></header><div class="chart">${columns.join('')}</div></main>`;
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
      borderRadius: CORNERS,
      boxShadow: 'none',
      translateX: x,
      translateY: y,
      ...REPORT_SIZE,
    });
    // Added through the session's actor, so it undoes and stops like the changes of the canvas tools.
    return formatAgentToolResult(await actor.perform({ type: 'addObject', object: report }));
  },
};
