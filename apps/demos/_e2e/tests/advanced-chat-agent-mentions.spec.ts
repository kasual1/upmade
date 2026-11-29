import type { Page } from '@playwright/test';
import { test, expect, EditorPage } from '../fixtures/editor.fixture';

type EditorElement = HTMLElement & { getAgent: (id: string) => Promise<unknown> };

/** The chat sessions page, which starts without agents. The "@" menu lists the agents Pink, Green and Yellow. */
const openModesPage = async (page: Page) => {
  const editorPage = new EditorPage(page);
  await editorPage.goto('/advanced/chat-sessions/modes');
  await editorPage.waitForReady();
  await expect(editorPage.chatInput).toBeVisible();
  return editorPage;
};

const isOnBoard = (page: Page, id: string) =>
  page.evaluate(async agentId => !!(await (document.querySelector('upmade-editor') as EditorElement).getAgent(agentId)), id);

/** Picks the agent the "@" menu offers first for a query; it joins the board once a prompt is sent to it. */
const mentionNewAgent = async (editorPage: EditorPage, query: string) => {
  await editorPage.typeInChat(`@${query}`);
  await expect(editorPage.chatAgentMentionOptions.first()).toBeVisible();
  await editorPage.chatInput.press('Enter');
};

/** Sends a prompt to a new agent picked through "@", which adds it to the board. */
const sendToNewAgent = async (editorPage: EditorPage, query: string) => {
  await mentionNewAgent(editorPage, query);
  await editorPage.chatInput.pressSequentially('say hi');
  await editorPage.chatInput.press('Enter');
  await editorPage.waitForChatIdle();
};

test.describe('Chat agent mentions', () => {
  test('@ lists Pink, Green and Yellow right away; picking one addresses it, and sending adds it to the board', async ({ page }) => {
    const editorPage = await openModesPage(page);

    await editorPage.typeInChat('Ask @');
    await expect(editorPage.chatAgentMentionOptions).toHaveText(['Pink', 'Green', 'Yellow']);
    await expect(editorPage.activeChatAgentMentionOption).toHaveText('Pink');
    await expect(editorPage.chatInput).toHaveAttribute('aria-expanded', 'true');

    await editorPage.chatInput.press('ArrowDown');
    await editorPage.chatInput.press('Enter');

    // The agent is addressed, not written into the text.
    await expect(editorPage.chatInput).toHaveValue('Ask');
    await expect(editorPage.chatAgentMentionOptions).toHaveCount(0);
    await expect(editorPage.chatAgent).toHaveText('Green');
    await expect(editorPage.chatAgents).toHaveCount(1);
    await expect(editorPage.chatInput).toBeFocused();
    // Above the chat box right away, but not on the board until a prompt is sent to it.
    expect(await isOnBoard(page, 'upmade-chat-box-agent-green')).toBe(false);

    await editorPage.chatInput.pressSequentially(' to say hi');
    await editorPage.chatInput.press('Enter');
    await expect.poll(() => isOnBoard(page, 'upmade-chat-box-agent-green')).toBe(true);
  });

  test('adds the same agent again as a new one, with a counter after its name', async ({ page }) => {
    const editorPage = await openModesPage(page);
    await sendToNewAgent(editorPage, 'gr');
    await mentionNewAgent(editorPage, 'gr');

    await expect(editorPage.chatInput).toHaveValue('');
    await expect(editorPage.chatAgent).toHaveText('Green 2');
    expect(await isOnBoard(page, 'upmade-chat-box-agent-green-2')).toBe(false);
    await editorPage.chatInput.pressSequentially('say hi');
    await editorPage.chatInput.press('Enter');
    await expect.poll(() => isOnBoard(page, 'upmade-chat-box-agent-green-2')).toBe(true);
    await editorPage.waitForChatIdle();

    // The menu still offers the agents; both Greens are above the chat box.
    await editorPage.typeInChat('@');
    await expect(editorPage.chatAgentMentionOptions).toHaveText(['Pink', 'Green', 'Yellow']);
    await expect(editorPage.chatAgents).toHaveCount(2);
  });

  test('picks several agents without sending; each waits above the chat box until a prompt is sent to it', async ({ page }) => {
    const editorPage = await openModesPage(page);
    await mentionNewAgent(editorPage, 'pi');
    await mentionNewAgent(editorPage, 'pi');
    await mentionNewAgent(editorPage, 'ye');

    // Only the selected one opens up into a pill; the others are circles named for assistive technology.
    await expect(editorPage.chatAgents).toHaveCount(3);
    await expect(editorPage.chatAgents.nth(0).locator('.agent-button')).toHaveAttribute('aria-label', 'Pink');
    await expect(editorPage.chatAgents.nth(1).locator('.agent-button')).toHaveAttribute('aria-label', 'Pink 2');
    await expect(editorPage.chatAgent).toHaveText('Yellow');
    expect(await isOnBoard(page, 'upmade-chat-box-agent-pink')).toBe(false);

    await editorPage.chatInput.pressSequentially('say hi');
    await editorPage.chatInput.press('Enter');
    await expect.poll(() => isOnBoard(page, 'upmade-chat-box-agent-yellow')).toBe(true);
    expect(await isOnBoard(page, 'upmade-chat-box-agent-pink')).toBe(false);
    // Yellow joined the board, and every agent keeps the place it was added in.
    await expect(editorPage.chatAgents).toHaveCount(3);
    await expect(editorPage.chatAgents.nth(0).locator('.agent-button')).toHaveAttribute('aria-label', 'Pink');
    await expect(editorPage.chatAgents.nth(1).locator('.agent-button')).toHaveAttribute('aria-label', 'Pink 2');
    await expect(editorPage.chatAgents.nth(2).locator('.agent-button')).toHaveAttribute('aria-label', 'Yellow');
  });

  test('removing the selected agent selects the next one, or the one before it when it was the last', async ({ page }) => {
    const editorPage = await openModesPage(page);
    await mentionNewAgent(editorPage, 'pi');
    await mentionNewAgent(editorPage, 'gr');
    await mentionNewAgent(editorPage, 'ye');
    await editorPage.chatAgents.nth(1).locator('.agent-button').click();
    await expect(editorPage.chatAgent).toHaveText('Green');

    await editorPage.chatAgentRemoveButton.click();
    await expect(editorPage.chatAgent).toHaveText('Yellow');
    await editorPage.chatAgentRemoveButton.click();
    await expect(editorPage.chatAgent).toHaveText('Pink');
    await editorPage.chatAgentRemoveButton.click();
    await expect(editorPage.chatAgents).toHaveCount(0);
  });

  test('a query filters the menu, and a query without matches closes it', async ({ page }) => {
    const editorPage = await openModesPage(page);

    await editorPage.typeInChat('@gr');
    await expect(editorPage.chatAgentMentionOptions).toHaveText(['Green']);
    await editorPage.chatInput.pressSequentially('xyz');
    await expect(editorPage.chatAgentMentionOptions).toHaveCount(0);

    // An @ inside a word, as in an e-mail address, is no mention.
    await editorPage.chatInput.fill('');
    await editorPage.typeInChat('me@gr');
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

  test('the remove button of the selected agent keeps the text and removes the agent from the board', async ({ page }) => {
    const editorPage = await openModesPage(page);
    await sendToNewAgent(editorPage, 'pi');
    await editorPage.chatInput.pressSequentially('ask to draw');

    await editorPage.chatAgentRemoveButton.click();

    await expect(editorPage.chatAgent).toHaveCount(0);
    await expect(editorPage.chatInput).toHaveValue('ask to draw');
    // Like the "X" on its cursor, the remove button removes the agent from the board.
    await expect.poll(() => isOnBoard(page, 'upmade-chat-box-agent-pink')).toBe(false);
  });

  test('the menu opens at its @, over the chat box', async ({ page }) => {
    const editorPage = await openModesPage(page);
    const menuBox = () => page.locator('upmade-chat-box .chat-agent-mention-menu').boundingBox();

    await editorPage.typeInChat('@');
    await expect(editorPage.chatAgentMentionOptions).toHaveCount(3);
    const atStart = (await menuBox())!;
    await editorPage.chatInput.fill('');
    await editorPage.typeInChat('Make the @');
    await expect(editorPage.chatAgentMentionOptions).toHaveCount(3);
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
    await expect(editorPage.chatAgentMentionOptions).toHaveCount(3);

    const editor = await page.locator('upmade-editor').boundingBox();
    const first = await editorPage.chatAgentMentionOptions.first().boundingBox();
    expect(editor && first).toBeTruthy();
    expect(first!.y).toBeGreaterThanOrEqual(Math.max(0, editor!.y));
    await expect(editorPage.activeChatAgentMentionOption).toHaveText('Pink');
  });

  test('clicking an agent above the chat box selects it, and clicking it again lets go of it', async ({ page }) => {
    const editorPage = await openModesPage(page);
    await sendToNewAgent(editorPage, 'pi');
    await editorPage.chatInput.press('Backspace');
    await expect(editorPage.chatAgent).toHaveCount(0);

    await editorPage.chatAgents.first().locator('.agent-button').click();
    await expect(editorPage.chatAgent).toHaveText('Pink');
    await expect(editorPage.chatInput).toHaveAttribute('placeholder', 'Message Pink...');

    await editorPage.chatAgents.first().locator('.agent-button').click();
    await expect(editorPage.chatAgent).toHaveCount(0);
  });

  test('sending a prompt clears the text but keeps the agent addressed, and adds the new agent to the board', async ({ page }) => {
    const editorPage = await openModesPage(page);
    await sendToNewAgent(editorPage, 'pi');

    await expect(editorPage.chatInput).toHaveValue('');
    await expect(editorPage.chatAgent).toHaveText('Pink');
    await expect(editorPage.chatInput).toHaveAttribute('placeholder', 'Message Pink...');
    expect(await isOnBoard(page, 'upmade-chat-box-agent-pink')).toBe(true);
  });

  test('Backspace in the empty input lets go of the addressed agent, which stays on the board and above the chat box', async ({ page }) => {
    const editorPage = await openModesPage(page);
    await sendToNewAgent(editorPage, 'pi');
    await expect(editorPage.chatAgent).toHaveCount(1);

    await editorPage.chatInput.press('Backspace');

    await expect(editorPage.chatAgent).toHaveCount(0);
    await expect(editorPage.chatAgents).toHaveCount(1);
    expect(await isOnBoard(page, 'upmade-chat-box-agent-pink')).toBe(true);
    await expect(editorPage.chatInput).toHaveAttribute('placeholder', /^(?!Message)/);
  });
});
