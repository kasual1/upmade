import type { Page } from '@playwright/test';
import { test, expect, EditorPage } from '../fixtures/editor.fixture';

type EditorElement = HTMLElement & {
  findObjects(predicate: (obj: any) => boolean): Promise<any[]>;
  getViewport(): Promise<{ translateX: number; translateY: number; scale: number; width: number; height: number }>;
};

const PROMPT = 'Please add a rectangle at the center of the viewport';

/** The rectangles on the canvas, and how far each one's center is from the viewport's center (world units). */
const rectangles = (page: Page) =>
  page.evaluate(async () => {
    const editor = document.querySelector('upmade-editor') as EditorElement;
    const viewport = await editor.getViewport();
    const center = {
      x: (viewport.width / 2 - viewport.translateX) / viewport.scale,
      y: (viewport.height / 2 - viewport.translateY) / viewport.scale,
    };
    const shapes = await editor.findObjects(obj => obj.__class__ === 'UpmadeShape' && obj.shapeType === 'rectangle');
    return shapes.map(shape => {
      const box = shape.boundingBox;
      return {
        userId: shape.userId as string | undefined,
        offset: Math.hypot(box.x + box.width / 2 - center.x, box.y + box.height / 2 - center.y),
      };
    });
  });

test.describe('AI Integration: connect an LLM', () => {
  test('starts with the suggested prompt, which adds a rectangle at the center of the viewport', async ({ page }) => {
    const editorPage = new EditorPage(page);
    await editorPage.goto('/advanced/ai-integration/chat');
    await editorPage.waitForReady();

    await expect(editorPage.chatInput).toHaveValue(PROMPT);
    // "Add agent" is off by default.
    await expect(editorPage.chatAddAgentButton).toHaveCount(0);
    await expect.poll(() => rectangles(page)).toEqual([]);

    await editorPage.chatSubmitButton.click();
    await expect(editorPage.chatInput).toHaveValue('');
    await editorPage.waitForChatIdle();

    await expect.poll(() => rectangles(page)).toEqual([{ userId: 'demo-user', offset: expect.any(Number) }]);
    const [rectangle] = await rectangles(page);
    expect(rectangle.offset).toBeLessThan(2);
  });
});
