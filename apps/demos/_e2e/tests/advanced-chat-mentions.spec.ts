import type { Page } from '@playwright/test';
import { test, expect, EditorPage } from '../fixtures/editor.fixture';

type EditorElement = HTMLElement & {
  getChatChips: () => Promise<{ id: string; objectId?: string; source?: string }[]>;
  findObjects: (predicate: (object: { id: string }) => boolean) => Promise<unknown[]>;
  selectObjects: (objects: unknown[]) => Promise<void>;
};

/** The chat sessions page: three unnamed shapes, which the "@" menu lists as "Shape". */
const openModesPage = async (page: Page) => {
  const editorPage = new EditorPage(page);
  await editorPage.goto('/advanced/chat-sessions/modes');
  await editorPage.waitForReady();
  await expect(editorPage.chatInput).toBeVisible();
  return editorPage;
};

test.describe('Chat mentions', () => {
  test('typing @ offers the objects; picking one inserts @name and adds a mention chip', async ({ page }) => {
    const editorPage = await openModesPage(page);

    await editorPage.typeInChat('Make @sha');
    await expect(editorPage.chatMentionOptions).toHaveCount(3);
    await expect(editorPage.chatMentionOptions.first()).toHaveClass(/active/);
    await expect(editorPage.chatInput).toHaveAttribute('aria-expanded', 'true');

    await editorPage.chatInput.press('ArrowDown');
    await expect(editorPage.chatMentionOptions.nth(1)).toHaveClass(/active/);
    await editorPage.chatInput.press('Enter');

    await expect(editorPage.chatInput).toHaveValue('Make @Shape ');
    await expect(editorPage.chatMentionOptions).toHaveCount(0);
    await expect(editorPage.chatChips).toHaveCount(1);
    await expect(editorPage.chatChips).toContainText('Shape');
    await expect(editorPage.chatInput).toBeFocused();
  });

  test('a query filters the menu, and a query without matches closes it', async ({ page }) => {
    const editorPage = await openModesPage(page);

    await editorPage.typeInChat('@');
    await expect(editorPage.chatMentionOptions).toHaveCount(3);
    await editorPage.chatInput.pressSequentially('xyz');
    await expect(editorPage.chatMentionOptions).toHaveCount(0);
    await editorPage.chatInput.press('Backspace');
    await editorPage.chatInput.press('Backspace');
    await editorPage.chatInput.press('Backspace');
    await expect(editorPage.chatMentionOptions).toHaveCount(3);

    // An @ inside a word, as in an e-mail address, is no mention.
    await editorPage.chatInput.fill('');
    await editorPage.typeInChat('me@sha');
    await expect(editorPage.chatMentionOptions).toHaveCount(0);
  });

  test('Escape closes only the menu; the box keeps focus and the text', async ({ page }) => {
    const editorPage = await openModesPage(page);

    await editorPage.typeInChat('@sha');
    await editorPage.chatInput.press('Escape');

    await expect(editorPage.chatMentionOptions).toHaveCount(0);
    await expect(editorPage.chatInput).toBeFocused();
    await expect(editorPage.chatInput).toHaveValue('@sha');
    await expect(editorPage.chatChips).toHaveCount(0);
  });

  test('deleting a mention removes its chip, and closing the chip removes the mention', async ({ page }) => {
    const editorPage = await openModesPage(page);

    await editorPage.typeInChat('@sha');
    await editorPage.chatInput.press('Enter');
    await expect(editorPage.chatChips).toHaveCount(1);
    // The space after it, then the whole mention at once.
    await editorPage.chatInput.press('Backspace');
    await editorPage.chatInput.press('Backspace');
    await expect(editorPage.chatInput).toHaveValue('');
    await expect(editorPage.chatChips).toHaveCount(0);

    await editorPage.typeInChat('paint @sha');
    await editorPage.chatInput.press('Enter');
    await editorPage.chatInput.pressSequentially('red');
    await expect(editorPage.chatChips).toHaveCount(1);
    await editorPage.chatChipRemoveButtons.first().click();

    await expect(editorPage.chatChips).toHaveCount(0);
    await expect(editorPage.chatInput).toHaveValue('paint red');
  });

  test('undo takes a picked mention back, with its chip', async ({ page }) => {
    const editorPage = await openModesPage(page);

    await editorPage.typeInChat('@sha');
    await editorPage.chatInput.press('Enter');
    await expect(editorPage.chatChips).toHaveCount(1);

    await editorPage.chatInput.press('ControlOrMeta+z');

    await expect(editorPage.chatInput).not.toHaveValue(/@Shape/);
    await expect(editorPage.chatChips).toHaveCount(0);
  });

  test('closing the chip of one of two mentions in a row keeps the other mention and its chip', async ({ page }) => {
    const editorPage = await openModesPage(page);

    await editorPage.typeInChat('@sha');
    await editorPage.chatInput.press('Enter');
    await editorPage.chatInput.pressSequentially('@sha');
    await editorPage.chatInput.press('ArrowDown');
    await editorPage.chatInput.press('Enter');
    await expect(editorPage.chatInput).toHaveValue('@Shape @Shape ');
    await expect(editorPage.chatChips).toHaveCount(2);

    await editorPage.chatChipRemoveButtons.first().click();

    await expect(editorPage.chatInput).toHaveValue('@Shape ');
    await expect(editorPage.chatChips).toHaveCount(1);
  });

  test('undo brings back a mention, with its chip, after Backspace or closing the chip deleted it', async ({ page }) => {
    const editorPage = await openModesPage(page);

    await editorPage.typeInChat('hi @sha');
    await editorPage.chatInput.press('Enter');
    await editorPage.chatInput.press('Backspace');
    await editorPage.chatInput.press('Backspace');
    await expect(editorPage.chatInput).toHaveValue('hi ');
    await expect(editorPage.chatChips).toHaveCount(0);

    await editorPage.chatInput.press('ControlOrMeta+z');
    await expect(editorPage.chatInput).toHaveValue('hi @Shape');
    await expect(editorPage.chatChips).toHaveCount(1);

    await editorPage.chatInput.press('End');
    await editorPage.chatInput.pressSequentially(' red');
    await editorPage.chatChipRemoveButtons.first().click();
    await expect(editorPage.chatInput).toHaveValue('hi red');
    await expect(editorPage.chatChips).toHaveCount(0);

    await editorPage.chatInput.press('ControlOrMeta+z');
    await expect(editorPage.chatInput).toHaveValue('hi @Shape red');
    await expect(editorPage.chatChips).toHaveCount(1);
  });

  test('the menu opens at its @, over the chat box', async ({ page }) => {
    const editorPage = await openModesPage(page);
    const menuBox = () => page.locator('upmade-chat-box .chat-mention-menu').boundingBox();

    await editorPage.typeInChat('@');
    await expect(editorPage.chatMentionOptions).toHaveCount(3);
    const atStart = (await menuBox())!;
    await editorPage.chatInput.fill('');
    await editorPage.typeInChat('Make the @');
    await expect(editorPage.chatMentionOptions).toHaveCount(3);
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
    await expect(editorPage.chatMentionOptions).toHaveCount(3);

    const editor = await page.locator('upmade-editor').boundingBox();
    const first = await editorPage.chatMentionOptions.first().boundingBox();
    expect(editor && first).toBeTruthy();
    expect(first!.y).toBeGreaterThanOrEqual(Math.max(0, editor!.y));
    await expect(editorPage.activeChatMentionOption).toHaveText('Shape');
  });

  test('a new @ starts on the best match of the board as it is then, e.g. an object selected meanwhile', async ({ page }) => {
    const editorPage = await openModesPage(page);
    const chips = () => page.evaluate(() => (document.querySelector('upmade-editor') as EditorElement).getChatChips());

    // Mention the object the menu lists last, to learn which one that is.
    await editorPage.typeInChat('@');
    await expect(editorPage.chatMentionOptions).toHaveCount(3);
    await editorPage.chatInput.press('ArrowUp');
    await editorPage.chatInput.press('Enter');
    const [last] = await chips();
    await editorPage.chatInput.fill('');
    await expect(editorPage.chatChips).toHaveCount(0);

    // Selected, it ranks first: the next "@" highlights it, and Enter mentions it behind its selection chip.
    await page.evaluate(async id => {
      const editor = document.querySelector('upmade-editor') as EditorElement;
      await editor.selectObjects(await editor.findObjects(object => object.id === id));
    }, last.objectId);
    await expect(editorPage.chatChips).toHaveCount(1);
    await editorPage.typeInChat('@');
    await expect(editorPage.chatMentionOptions).toHaveCount(3);
    await editorPage.chatInput.press('Enter');

    await expect(editorPage.chatInput).toHaveValue('@Shape ');
    await expect(editorPage.chatChips).toHaveCount(1);
    expect((await chips()).map(chip => [chip.objectId, chip.source])).toEqual([[last.objectId, 'selection']]);
  });

  test('"Mention object" in the "+" menu types @ and opens the menu', async ({ page }) => {
    const editorPage = await openModesPage(page);

    await editorPage.typeInChat('look at');
    await editorPage.pickChatMenuItem('Mention object');

    await expect(editorPage.chatInput).toHaveValue('look at @');
    await expect(editorPage.chatInput).toBeFocused();
    await expect(editorPage.chatMentionOptions).toHaveCount(3);
  });

  test('sending a prompt clears the mention and its chip', async ({ page }) => {
    const editorPage = await openModesPage(page);

    await editorPage.typeInChat('Make @sha');
    await editorPage.chatInput.press('Enter');
    await editorPage.chatInput.pressSequentially('yellow');
    await editorPage.chatInput.press('Enter');
    await editorPage.waitForChatIdle();

    await expect(editorPage.chatInput).toHaveValue('');
    await expect(editorPage.chatChips).toHaveCount(0);
  });
});
