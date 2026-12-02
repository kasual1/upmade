import type { Page } from '@playwright/test';
import { test, expect, EditorPage } from '../fixtures/editor.fixture';

type EditorElement = HTMLElement & { getAgent: (id: string) => Promise<unknown> };

/** The chat sessions page: three shapes and no agents. "Add agent" offers the agents Pink, Green and Yellow. */
const openModesPage = async (page: Page) => {
  const editorPage = new EditorPage(page);
  await editorPage.goto('/advanced/chat-sessions/modes');
  await editorPage.waitForReady();
  await expect(editorPage.chatInput).toBeVisible();
  return editorPage;
};

const isOnBoard = (page: Page, id: string) =>
  page.evaluate(async agentId => !!(await (document.querySelector('upmade-editor') as EditorElement).getAgent(agentId)), id);

/** The names of the agents above the chat box, in their order; only the selected one shows its name, the others are named for assistive technology. */
const agentNames = (editorPage: EditorPage) =>
  editorPage.chatAgents.locator('.agent-button').evaluateAll(buttons => buttons.map(button => button.getAttribute('aria-label')));

test.describe('Chat agents', () => {
  test('"Add agent" offers Pink, Green and Yellow; a picked agent joins the board and the prompts go to it', async ({ page }) => {
    const editorPage = await openModesPage(page);
    await expect(editorPage.chatAgents).toHaveCount(0);
    await expect(editorPage.chatAddAgentButton).toHaveText('Add agent');

    await editorPage.chatAddAgentButton.click();
    await expect(editorPage.chatAgentPicks).toHaveText(['Pink', 'Green', 'Yellow']);
    await editorPage.chatAgentPicks.nth(1).click();

    await expect(editorPage.chatAgentPicks).toHaveCount(0);
    await expect(editorPage.chatAgents).toHaveCount(1);
    await expect(editorPage.chatAgent).toHaveText('Green');
    await expect(editorPage.chatInput).toBeFocused();
    await expect(editorPage.chatInput).toHaveAttribute('placeholder', 'Message Green...');
    await expect.poll(() => isOnBoard(page, 'upmade-chat-box-agent-green')).toBe(true);
  });

  test('adds the same agent again as a new one, with a counter after its name, and keeps the agents in the order they were added', async ({ page }) => {
    const editorPage = await openModesPage(page);
    await editorPage.addChatAgent('Pink');
    await editorPage.addChatAgent('Pink');
    await editorPage.addChatAgent('Yellow');

    await expect.poll(() => agentNames(editorPage)).toEqual(['Pink', 'Pink 2', 'Yellow']);
    // The last one added is the selected one, the only one that opens up into a pill with its name.
    await expect(editorPage.chatAgent).toHaveText('Yellow');
    await expect.poll(() => isOnBoard(page, 'upmade-chat-box-agent-pink-2')).toBe(true);

    // The picker keeps offering every agent.
    await editorPage.chatAddAgentButton.click();
    await expect(editorPage.chatAgentPicks).toHaveText(['Pink', 'Green', 'Yellow']);
  });

  test('Escape and the close button close the agent picker without adding an agent', async ({ page }) => {
    const editorPage = await openModesPage(page);

    await editorPage.chatAddAgentButton.click();
    await expect(editorPage.chatAgentPicks).toHaveCount(3);
    await page.keyboard.press('Escape');
    await expect(editorPage.chatAgentPicks).toHaveCount(0);

    await editorPage.chatAddAgentButton.click();
    await expect(editorPage.chatAgentPicks).toHaveCount(3);
    await page.locator('upmade-chat-box .chat-agent-menu-close').click();
    await expect(editorPage.chatAgentPicks).toHaveCount(0);

    await expect(editorPage.chatAgents).toHaveCount(0);
  });

  test('clicking the selected agent lets go of it, and clicking it again selects it', async ({ page }) => {
    const editorPage = await openModesPage(page);
    await editorPage.addChatAgent('Pink');
    await expect(editorPage.chatAgent).toHaveText('Pink');

    await editorPage.chatAgents.first().locator('.agent-button').click();
    await expect(editorPage.chatAgent).toHaveCount(0);
    await expect(editorPage.chatInput).toHaveAttribute('placeholder', /^(?!Message)/);

    await editorPage.chatAgents.first().locator('.agent-button').click();
    await expect(editorPage.chatAgent).toHaveText('Pink');
    await expect(editorPage.chatInput).toHaveAttribute('placeholder', 'Message Pink...');
  });

  test('removing the selected agent selects the next one, or the one before it when it was the last', async ({ page }) => {
    const editorPage = await openModesPage(page);
    await editorPage.addChatAgent('Pink');
    await editorPage.addChatAgent('Green');
    await editorPage.addChatAgent('Yellow');
    await editorPage.chatAgents.nth(1).locator('.agent-button').click();
    await expect(editorPage.chatAgent).toHaveText('Green');

    await editorPage.chatAgentRemoveButton.click();
    await expect(editorPage.chatAgent).toHaveText('Yellow');
    await editorPage.chatAgentRemoveButton.click();
    await expect(editorPage.chatAgent).toHaveText('Pink');
    await editorPage.chatAgentRemoveButton.click();
    await expect(editorPage.chatAgents).toHaveCount(0);
    // Without agents, the row offers "Add agent" again.
    await expect(editorPage.chatAddAgentButton).toHaveText('Add agent');
  });

  test('the remove button of the selected agent keeps the text and removes the agent from the board', async ({ page }) => {
    const editorPage = await openModesPage(page);
    await editorPage.addChatAgent('Pink');
    await expect.poll(() => isOnBoard(page, 'upmade-chat-box-agent-pink')).toBe(true);
    await editorPage.chatInput.pressSequentially('ask to draw');

    await editorPage.chatAgentRemoveButton.click();

    await expect(editorPage.chatAgents).toHaveCount(0);
    await expect(editorPage.chatInput).toHaveValue('ask to draw');
    // Like the "X" on its cursor, the remove button removes the agent from the board.
    await expect.poll(() => isOnBoard(page, 'upmade-chat-box-agent-pink')).toBe(false);
  });

  test('sending a prompt clears the text but keeps the agent addressed', async ({ page }) => {
    const editorPage = await openModesPage(page);
    await editorPage.addChatAgent('Pink');

    await editorPage.sendChatPrompt('say hi');
    await editorPage.waitForChatIdle();

    await expect(editorPage.chatInput).toHaveValue('');
    await expect(editorPage.chatAgent).toHaveText('Pink');
    await expect(editorPage.chatInput).toHaveAttribute('placeholder', 'Message Pink...');
    expect(await isOnBoard(page, 'upmade-chat-box-agent-pink')).toBe(true);
  });

  test('Backspace in the empty input lets go of the addressed agent, which stays on the board and above the chat box', async ({ page }) => {
    const editorPage = await openModesPage(page);
    await editorPage.addChatAgent('Pink');
    await expect(editorPage.chatAgent).toHaveCount(1);

    await editorPage.chatInput.press('Backspace');

    await expect(editorPage.chatAgent).toHaveCount(0);
    await expect(editorPage.chatAgents).toHaveCount(1);
    await expect.poll(() => isOnBoard(page, 'upmade-chat-box-agent-pink')).toBe(true);
    await expect(editorPage.chatInput).toHaveAttribute('placeholder', /^(?!Message)/);
  });
});

test.describe('Chat mentions', () => {
  test('@ lists the objects on the board; picking one writes its mention and adds its chip, and Backspace takes both away', async ({ page }) => {
    const editorPage = await openModesPage(page);

    await editorPage.typeInChat('Make @');
    await expect(editorPage.chatMentionOptions).toHaveText(['Shape', 'Shape', 'Shape']);
    await expect(editorPage.activeChatMentionOption).toHaveText('Shape');
    await expect(editorPage.chatInput).toHaveAttribute('aria-expanded', 'true');

    await editorPage.chatInput.press('Enter');
    await expect(editorPage.chatInput).toHaveValue('Make @Shape ');
    await expect(editorPage.chatMentionOptions).toHaveCount(0);
    await expect(editorPage.chatChips).toHaveCount(1);
    await expect(editorPage.chatChips).toContainText('Shape');

    // The first Backspace takes the space after the mention; the next one takes the whole mention, and its chip with it.
    await editorPage.chatInput.press('Backspace');
    await expect(editorPage.chatInput).toHaveValue('Make @Shape');
    await expect(editorPage.chatChips).toHaveCount(1);
    await editorPage.chatInput.press('Backspace');
    await expect(editorPage.chatInput).toHaveValue('Make ');
    await expect(editorPage.chatChips).toHaveCount(0);
  });

  test('@ lists the agents on the board before the objects; mentioning an agent does not address it', async ({ page }) => {
    const editorPage = await openModesPage(page);
    await editorPage.addChatAgent('Pink');
    await editorPage.addChatAgent('Green');
    await expect(editorPage.chatAgent).toHaveText('Green');

    await editorPage.typeInChat('@');
    await expect(editorPage.chatMentionOptions).toHaveText(['Pink', 'Green', 'Shape', 'Shape', 'Shape']);
    await editorPage.chatInput.pressSequentially('pi');
    await expect(editorPage.chatMentionOptions).toHaveText(['Pink']);
    await editorPage.chatInput.press('Enter');

    await expect(editorPage.chatInput).toHaveValue('@Pink ');
    // The prompts keep going to the selected agent, and an agent gets no chip.
    await expect(editorPage.chatAgent).toHaveText('Green');
    await expect(editorPage.chatChips).toHaveCount(0);
  });

  test('a query filters the menu, a query without matches shows a notice, and an @ inside a word is no mention', async ({ page }) => {
    const editorPage = await openModesPage(page);

    await editorPage.typeInChat('@sh');
    await expect(editorPage.chatMentionOptions).toHaveText(['Shape', 'Shape', 'Shape']);
    await editorPage.chatInput.pressSequentially('xyz');
    await expect(editorPage.chatMentionOptions).toHaveText(['No matches']);

    // An @ inside a word, as in an e-mail address, is no mention.
    await editorPage.chatInput.fill('');
    await editorPage.typeInChat('me@sh');
    await expect(editorPage.chatMentionOptions).toHaveCount(0);
  });

  test('Escape closes only the menu; the box keeps focus and the text', async ({ page }) => {
    const editorPage = await openModesPage(page);

    await editorPage.typeInChat('@sh');
    await expect(editorPage.chatMentionOptions).toHaveCount(3);
    await editorPage.chatInput.press('Escape');

    await expect(editorPage.chatMentionOptions).toHaveCount(0);
    await expect(editorPage.chatInput).toBeFocused();
    await expect(editorPage.chatInput).toHaveValue('@sh');
    await expect(editorPage.chatChips).toHaveCount(0);
  });

  test('the menu opens above the chat box, like the "+" menu, wherever the @ is', async ({ page }) => {
    const editorPage = await openModesPage(page);

    await editorPage.typeInChat('@');
    await expect(editorPage.chatMentionOptions).toHaveCount(3);
    const atStart = (await editorPage.chatMentionMenu.boundingBox())!;
    await editorPage.chatInput.fill('');
    await editorPage.typeInChat('Make the @');
    await expect(editorPage.chatMentionOptions).toHaveCount(3);
    const afterWords = (await editorPage.chatMentionMenu.boundingBox())!;
    const card = (await page.locator('upmade-chat-box .chat-box').boundingBox())!;

    // It does not follow the "@": it opens at the left edge of the card, above it.
    expect(afterWords.x).toBeCloseTo(atStart.x, 0);
    expect(afterWords.x).toBeCloseTo(card.x, 0);
    expect(afterWords.y + afterWords.height).toBeLessThanOrEqual(card.y + 1);
  });

  test('in a short window, the menu shrinks to the room above the box so its first row shows', async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 260 });
    const editorPage = await openModesPage(page);

    await editorPage.typeInChat('@');
    await expect(editorPage.chatMentionOptions).toHaveCount(3);

    const editor = await page.locator('upmade-editor').boundingBox();
    const first = await editorPage.chatMentionOptions.first().boundingBox();
    expect(editor && first).toBeTruthy();
    expect(first!.y).toBeGreaterThanOrEqual(Math.max(0, editor!.y));
    await expect(editorPage.activeChatMentionOption).toHaveText('Shape');
  });
});
