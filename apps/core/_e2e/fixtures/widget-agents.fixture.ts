import { test as base } from '@playwright/test';
import { WidgetsPage } from './widgets.fixture';

/** One answer of the model. */
export interface ModelAnswer {
  text?: string;
  toolCalls?: { tool: string; input?: Record<string, unknown> }[];
}

/** What came of a prompt: how it ended, what the tools answered in order, and how often the model was asked. */
export interface PromptResult {
  status: string;
  outputs: any[];
  requests: number;
}

/** Controls the page `/e2e/widget-agents`: a chat with a scripted model, the checklist, the document and the spreadsheet. */
export class WidgetAgentsPage extends WidgetsPage {
  override async open() {
    await this.goto('/e2e/widget-agents');
    await this.waitForReady();
    await this.setViewportRaw(0, 0, 1);
  }

  async addAgent(name: string) {
    await this.page.evaluate(async id => {
      const agent = new (window as any).UpmadeAgent({ id, name: id });
      await (document.querySelector('upmade-editor') as any).addAgent(agent);
    }, name);
  }

  /** Lets the model answer a prompt, as the user or as an agent, and waits for the end. "{created}" is the object it created. */
  async prompt(answers: ModelAnswer[], agentId?: string): Promise<PromptResult> {
    return this.page.evaluate(
      async ([text, id]) => {
        const editor = document.querySelector('upmade-editor') as any;
        const session = id ? editor.chatSession.forAgent((await editor.getAgents()).find((agent: any) => agent.id === id)) : editor.chatSession;
        const before = session.messages.length;
        const { status } = await session.send(text);
        const messages = session.messages.slice(before);
        const outputs = messages.flatMap(({ parts }: any) => parts.filter((part: any) => part.type === 'tool-result').map((part: any) => JSON.parse(part.output)));
        return { status, outputs, requests: messages.filter(({ role }: any) => role === 'assistant').length };
      },
      [JSON.stringify(answers), agentId] as const,
    );
  }

  /** Changes a widget as the person who uses the board. */
  async callWidget<T>(id: string, action: string, input: unknown): Promise<T> {
    return this.page.evaluate(([objectId, name, value]) => (document.querySelector('upmade-editor') as any).callWidget(objectId, name, value), [id, action, input] as const);
  }
}

/** An answer that calls tools. */
export const call = (tool: string, input: Record<string, unknown> = {}): ModelAnswer => ({ toolCalls: [{ tool, input }] });

export const test = base.extend<{ board: WidgetAgentsPage }>({
  board: async ({ page }, use, testInfo) => {
    testInfo.skip(!testInfo.project.name.startsWith('core-react'), 'Agents use widgets in the same way in all frameworks.');
    const board = new WidgetAgentsPage(page);
    await board.open();
    await use(board);
  },
});

export { expect } from '@playwright/test';
