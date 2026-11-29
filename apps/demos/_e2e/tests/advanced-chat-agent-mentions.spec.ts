import type { Page } from '@playwright/test';
import { test, expect, EditorPage } from '../fixtures/editor.fixture';

type EditorElement = HTMLElement & { getAgent: (id: string) => Promise<unknown> };

/** The chat sessions page, which starts without agents: the "@" menu shows just "New Agent". */
const openModesPage = async (page: Page) => {
  const editorPage = new EditorPage(page);
  await editorPage.goto('/advanced/chat-sessions/modes');
  await editorPage.waitForReady();
  await expect(editorPage.chatInput).toBeVisible();
  return editorPage;
};

const isOnBoard = (page: Page, id: string) =>
  page.evaluate(async agentId => !!(await (document.querySelector('upmade-editor') as EditorElement).getAgent(agentId)), id);

/** Mentions a new agent through "@" → "New Agent"; it joins the board once a prompt is sent to it. */
const mentionNewAgent = async (editorPage: EditorPage, query: string) => {
  await editorPage.typeInChat(`@${query}`);
  await expect(editorPage.chatAgentMentionOptions.last()).toHaveText('New Agent');
  await editorPage.chatInput.press('ArrowUp');
  await editorPage.chatInput.press('Enter');
  await editorPage.chatInput.press('Enter');
};

/** Sends a prompt to a new agent mentioned through "@" → "New Agent", which adds it to the board. */
const sendToNewAgent = async (editorPage: EditorPage, query: string) => {
  await mentionNewAgent(editorPage, query);
  await editorPage.chatInput.pressSequentially('say hi');
  await editorPage.chatInput.press('Enter');
  await editorPage.waitForChatIdle();
};

test.describe('Chat agent mentions', () => {
  test('on an empty board, @ offers just "New Agent", which opens the agents; picking one shows its chip, and sending adds it', async ({ page }) => {
    const editorPage = await openModesPage(page);

    await editorPage.typeInChat('Ask @');
    await expect(editorPage.chatAgentMentionOptions).toHaveText(['New Agent']);
    await expect(editorPage.activeChatAgentMentionOption).toHaveText('New Agent');
    await expect(editorPage.chatInput).toHaveAttribute('aria-expanded', 'true');

    await editorPage.chatInput.press('Enter');
    await expect(editorPage.chatAgentMentionOptions).toHaveText(['Pink', 'Green', 'Yellow']);
    await expect(editorPage.chatAgentMentionBackButton).toBeVisible();
    await editorPage.chatInput.press('ArrowDown');
    await editorPage.chatInput.press('Enter');

    // The agent is addressed, not written into the text.
    await expect(editorPage.chatInput).toHaveValue('Ask');
    await expect(editorPage.chatAgentMentionOptions).toHaveCount(0);
    await expect(editorPage.chatAgent).toHaveText(['Green']);
    await expect(editorPage.chatInput).toBeFocused();
    // Not on the board until a prompt is sent to it.
    expect(await isOnBoard(page, 'upmade-chat-box-agent-green')).toBe(false);

    await editorPage.chatInput.pressSequentially('to say hi');
    await editorPage.chatInput.press('Enter');
    await expect.poll(() => isOnBoard(page, 'upmade-chat-box-agent-green')).toBe(true);
  });

  test('lists the agents on the board first, and under "New Agent" always every agent', async ({ page }) => {
    const editorPage = await openModesPage(page);
    await sendToNewAgent(editorPage, 'gr');

    await editorPage.typeInChat('@');
    await expect(editorPage.chatAgentMentionOptions).toHaveText(['Green', 'New Agent']);
    await editorPage.chatInput.press('ArrowDown');
    await editorPage.chatInput.press('ArrowRight');
    await expect(editorPage.chatAgentMentionOptions).toHaveText(['Pink', 'Green', 'Yellow']);

    // ← goes back to the first level, with "New Agent" highlighted.
    await editorPage.chatInput.press('ArrowLeft');
    await expect(editorPage.chatAgentMentionOptions).toHaveText(['Green', 'New Agent']);
    await expect(editorPage.activeChatAgentMentionOption).toHaveText('New Agent');

    // ↑ from the first agent reaches the back row, and Enter on it goes back too.
    await editorPage.chatInput.press('ArrowRight');
    await editorPage.chatInput.press('ArrowUp');
    await expect(editorPage.chatAgentMentionBackButton).toHaveClass(/active/);
    await editorPage.chatInput.press('Enter');
    await expect(editorPage.chatAgentMentionOptions).toHaveText(['Green', 'New Agent']);
    await expect(editorPage.chatInput).toHaveValue('@');
  });

  test('adds the same agent again as a new one, with a counter after its name', async ({ page }) => {
    const editorPage = await openModesPage(page);
    await sendToNewAgent(editorPage, 'gr');
    await mentionNewAgent(editorPage, 'gr');

    await expect(editorPage.chatInput).toHaveValue('');
    await expect(editorPage.chatAgent).toHaveText(['Green 2']);
    expect(await isOnBoard(page, 'upmade-chat-box-agent-green-2')).toBe(false);
    await editorPage.chatInput.pressSequentially('say hi');
    await editorPage.chatInput.press('Enter');
    await expect.poll(() => isOnBoard(page, 'upmade-chat-box-agent-green-2')).toBe(true);
    await editorPage.waitForChatIdle();

    await editorPage.typeInChat('@');
    await expect(editorPage.chatAgentMentionOptions).toHaveText(['Green', 'Green 2', 'New Agent']);
  });

  test('a query filters level by level, and a query without matches closes the menu', async ({ page }) => {
    const editorPage = await openModesPage(page);

    await editorPage.typeInChat('@ye');
    await expect(editorPage.chatAgentMentionOptions).toHaveText(['New Agent']);
    await editorPage.chatInput.press('Enter');
    await expect(editorPage.chatAgentMentionOptions).toHaveText(['Yellow']);

    await editorPage.chatInput.pressSequentially('xyz');
    await expect(editorPage.chatAgentMentionOptions).toHaveCount(0);

    // An @ inside a word, as in an e-mail address, is no mention.
    await editorPage.chatInput.fill('');
    await editorPage.typeInChat('me@ye');
    await expect(editorPage.chatAgentMentionOptions).toHaveCount(0);
  });

  test('Escape closes only the menu; the box keeps focus and the text', async ({ page }) => {
    const editorPage = await openModesPage(page);

    await editorPage.typeInChat('@pi');
    await editorPage.chatInput.press('Escape');

    await expect(editorPage.chatAgentMentionOptions).toHaveCount(0);
    await expect(editorPage.chatInput).toBeFocused();
    await expect(editorPage.chatInput).toHaveValue('@pi');
    await expect(editorPage.chatAgent).toHaveCount(0);
  });

  test('picking an agent on the board addresses it without writing its name; closing its chip keeps the text and removes the agent', async ({ page }) => {
    const editorPage = await openModesPage(page);
    await sendToNewAgent(editorPage, 'pi');

    // Pink is on the board now: the first level lists it, before "New Agent", which can add another Pink.
    await editorPage.typeInChat('ask @pi');
    await expect(editorPage.chatAgentMentionOptions).toHaveText(['Pink', 'New Agent']);
    await editorPage.chatInput.press('Enter');
    await expect(editorPage.chatInput).toHaveValue('ask');
    await expect(editorPage.chatAgent).toHaveText('Pink');

    await editorPage.chatInput.pressSequentially(' to draw');
    await editorPage.chatAgentRemoveButton.click();
    await expect(editorPage.chatAgent).toHaveCount(0);
    await expect(editorPage.chatInput).toHaveValue('ask to draw');
    // Like the "X" on its cursor, closing its chip removes the agent from the board.
    await expect.poll(() => isOnBoard(page, 'upmade-chat-box-agent-pink')).toBe(false);
  });

  test('the menu opens at its @, over the chat box', async ({ page }) => {
    const editorPage = await openModesPage(page);
    const menuBox = () => page.locator('upmade-chat-box .chat-agent-mention-menu').boundingBox();

    await editorPage.typeInChat('@');
    await expect(editorPage.chatAgentMentionOptions).toHaveCount(1);
    const atStart = (await menuBox())!;
    await editorPage.chatInput.fill('');
    await editorPage.typeInChat('Make the @');
    await expect(editorPage.chatAgentMentionOptions).toHaveCount(1);
    const afterWords = (await menuBox())!;
    const card = (await page.locator('upmade-chat-box .chat-box').boundingBox())!;

    // It moves with the "@", and overlaps the card rather than floating above it.
    expect(afterWords.x - atStart.x).toBeGreaterThan(40);
    expect(afterWords.y + afterWords.height).toBeGreaterThan(card.y);
    expect(afterWords.y + afterWords.height).toBeLessThan(card.y + card.height);
  });

  test('in a short window, the menu shrinks to the room above the box so its first row shows', async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 260 });
    const editorPage = await openModesPage(page);

    await editorPage.typeInChat('@');
    await editorPage.chatInput.press('Enter');
    await expect(editorPage.chatAgentMentionOptions).toHaveCount(3);

    const editor = await page.locator('upmade-editor').boundingBox();
    const back = await editorPage.chatAgentMentionBackButton.boundingBox();
    expect(editor && back).toBeTruthy();
    expect(back!.y).toBeGreaterThanOrEqual(Math.max(0, editor!.y));
    await expect(editorPage.activeChatAgentMentionOption).toHaveText('Pink');
  });

  test('sending a prompt clears the text but keeps the agent addressed, and adds the new agent to the board', async ({ page }) => {
    const editorPage = await openModesPage(page);
    await sendToNewAgent(editorPage, 'pi');

    await expect(editorPage.chatInput).toHaveValue('');
    await expect(editorPage.chatAgent).toHaveText('Pink');
    await expect(editorPage.chatInput).toHaveAttribute('placeholder', 'Message Pink...');
    expect(await isOnBoard(page, 'upmade-chat-box-agent-pink')).toBe(true);
  });

  test('Backspace in the empty input lets go of the addressed agent', async ({ page }) => {
    const editorPage = await openModesPage(page);
    await sendToNewAgent(editorPage, 'pi');
    await expect(editorPage.chatAgent).toHaveCount(1);

    await editorPage.chatInput.press('Backspace');

    await expect(editorPage.chatAgent).toHaveCount(0);
    await expect.poll(() => isOnBoard(page, 'upmade-chat-box-agent-pink')).toBe(false);
    await expect(editorPage.chatInput).toHaveAttribute('placeholder', /^(?!Message)/);
  });
});
