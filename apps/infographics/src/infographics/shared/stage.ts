import type { HTMLUpmadeEditorElement } from '@upmade/react-editor';

/** A box in world units. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The world point at the center of the view, and its zoom. */
export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

/** Screen pixels kept free at the bottom of the view for the chat box, so the camera never frames work behind it. */
const CHAT_BOX_SPACE = 150;

/** Length of one animated `setViewport` call, see `frame`. */
const VIEWPORT_STEP = 150;

export function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export function union(boxes: Box[]): Box {
  const left = Math.min(...boxes.map(box => box.x));
  const top = Math.min(...boxes.map(box => box.y));
  const right = Math.max(...boxes.map(box => box.x + box.width));
  const bottom = Math.max(...boxes.map(box => box.y + box.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** A box of this size, centered on the origin. */
export function centeredBox(width: number, height: number): Box {
  return { x: -width / 2, y: -height / 2, width, height };
}

/**
 * The camera that fits the box above the chat box, with some room around it, never zooming in past 100%. The box is in
 * the middle of the whole view. `screen` is the size of the view in screen pixels.
 */
export function cameraFor(box: Box, screen: { width: number; height: number }): Camera {
  const zoom = Math.min(screen.width / (box.width * 1.2), (screen.height - CHAT_BOX_SPACE) / (box.height * 1.2), 1);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, zoom };
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Moves the camera smoothly to the box (see `cameraFor`): at once with a `duration` of 0. */
export async function frame(editor: HTMLUpmadeEditorElement, box: Box, duration: number, signal: AbortSignal): Promise<void> {
  const view = await editor.getViewport();
  const target = cameraFor(box, view);
  const from = { x: (view.width / 2 - view.translateX) / view.scale, y: (view.height / 2 - view.translateY) / view.scale, zoom: view.scale };

  // setViewport animates for 150 ms and cancels the previous animation, so the path is walked in steps of that length.
  const steps = Math.max(1, Math.round(duration / VIEWPORT_STEP));
  for (let step = 1; step <= steps; step++) {
    const k = easeInOut(step / steps);
    await editor.setViewport(from.x + (target.x - from.x) * k, from.y + (target.y - from.y) * k, from.zoom + (target.zoom - from.zoom) * k);
    await wait(VIEWPORT_STEP, signal);
  }
}
