import type { Page } from '@playwright/test';
import { test, expect, EditorPage } from '../fixtures/editor.fixture';

type EditorElement = HTMLElement & {
  findObjects(predicate: (obj: any) => boolean): Promise<any[]>;
  getAgent(id: string): Promise<{ id: string; color?: string } | undefined>;
  getAgents(): Promise<object[]>;
  agents?: object[];
  chatBoxAgentId?: string;
};

const PROMPT = 'Please add a rectangle at the center of the viewport';
const DESIGNER_ID = 'upmade-chat-box-agent-designer';

/** Who created each rectangle on the canvas. */
const rectangleOwners = (page: Page) =>
  page.evaluate(async () => {
    const editor = document.querySelector('upmade-editor') as EditorElement;
    const shapes = await editor.findObjects(obj => obj.__class__ === 'UpmadeShape' && obj.shapeType === 'rectangle');
    return shapes.map(shape => shape.userId as string | undefined);
  });

/** The agent on the board with this ID, or `null`. */
const agentOnBoard = (page: Page, id: string) =>
  page.evaluate(async agentId => {
    const agent = await (document.querySelector('upmade-editor') as EditorElement).getAgent(agentId);
    return agent ? { id: agent.id, color: agent.color } : null;
  }, id);

test.describe('AI Integration: custom agents', () => {
  test('"Add agent" offers Designer and Writer, and Designer starts selected', async ({ page }) => {
    const editorPage = new EditorPage(page);
    await editorPage.goto('/advanced/ai-integration/custom-agents');
    await editorPage.waitForReady();

    await expect(editorPage.chatAgents).toHaveCount(1);
    await expect(editorPage.chatAgent).toHaveText('Designer');
    await expect(editorPage.chatInput).toHaveAttribute('placeholder', 'Message Designer...');
    await expect(editorPage.chatInput).toHaveValue(PROMPT);

    await editorPage.chatAddAgentButton.click();
    await expect(editorPage.chatAgentPicks).toHaveText(['Designer', 'Writer']);
    await expect(editorPage.chatAgentPicks.filter({ hasText: /^(Pink|Green|Yellow)$/ })).toHaveCount(0);
  });

  test('the suggested prompt adds Designer to the board, and Designer creates the rectangle', async ({ page }) => {
    const editorPage = new EditorPage(page);
    await editorPage.goto('/advanced/ai-integration/custom-agents');
    await editorPage.waitForReady();

    await expect(editorPage.chatAgent).toHaveText('Designer');
    await expect.poll(() => rectangleOwners(page)).toEqual([]);

    await editorPage.chatSubmitButton.click();
    await expect(editorPage.chatInput).toHaveValue('');
    await editorPage.waitForChatIdle();

    await expect.poll(() => agentOnBoard(page, DESIGNER_ID)).toEqual({ id: DESIGNER_ID, color: '#7C3AED' });
    await expect.poll(() => rectangleOwners(page)).toEqual([DESIGNER_ID]);
  });

  test('`agents` puts Helper on the board, `chatBoxAgentId` selects it, and a new array without it removes it', async ({ page }) => {
    const editorPage = new EditorPage(page);
    await editorPage.goto('/advanced/ai-integration/custom-agents');
    await editorPage.waitForReady();
    await expect(editorPage.chatAgent).toHaveText('Designer');
    // Designer joins the board, so the page has an agent whose constructor builds Helper.
    await editorPage.chatSubmitButton.click();
    await editorPage.waitForChatIdle();
    await expect.poll(() => agentOnBoard(page, DESIGNER_ID)).not.toBeNull();

    // Set together: "helper" is not on the board yet, so the ID waits until the property has added it.
    await page.evaluate(async () => {
      const editor = document.querySelector('upmade-editor') as EditorElement;
      // Tests can't import UpmadeAgent: build one with the constructor of the page's agent.
      const UpmadeAgent = (await editor.getAgents())[0].constructor as new (options: object) => object;
      editor.agents = [new UpmadeAgent({ id: 'helper', name: 'Helper', color: '#16A34A' })];
      editor.chatBoxAgentId = 'helper';
    });

    await expect.poll(() => agentOnBoard(page, 'helper')).toEqual({ id: 'helper', color: '#16A34A' });
    await expect(editorPage.chatInput).toHaveAttribute('placeholder', 'Message Helper...');

    await page.evaluate(() => {
      (document.querySelector('upmade-editor') as EditorElement).agents = [];
    });
    await expect.poll(() => agentOnBoard(page, 'helper')).toBeNull();
  });
});
