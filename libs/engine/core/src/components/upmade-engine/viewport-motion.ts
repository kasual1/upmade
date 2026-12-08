/**
 * How long the viewport has to stay still before the motion settles and the scene leaves its own compositor layer, in
 * milliseconds. Long enough to bridge the gaps between the events of one gesture (mouse wheel notches arrive about
 * 50–100ms apart), so a gesture doesn't leave and re-enter the layer: each time costs a full redraw of the scene.
 */
export const UPMADE_VIEWPORT_MOTION_SETTLE_MS = 200;

/** The part of the viewport that moves the scene. */
export interface UpmadeViewportTransform {
  translateX: number;
  translateY: number;
  scale: number;
}

/**
 * Tells the engine when the viewport is moving, so the scene (`.origin`) can be on its own compositor layer for as
 * long as it moves (see `UpmadeSceneTransformHold`). It watches the viewport the engine renders rather than the
 * gestures, so every kind of motion counts: wheel and trackpad panning, pinch and wheel zoom, dragging with the right
 * mouse button and animated viewport changes.
 *
 * A single jump of the viewport (e.g. centering on an object) doesn't count as motion: entering and leaving the
 * layer cost a full redraw each, more than the jump itself. Motion starts with the second change within the settle
 * time, so a gesture draws the scene fully three times (its first frame, entering, leaving) rather than every frame.
 */
export class UpmadeViewportMotion {
  private _last: UpmadeViewportTransform | null = null;
  private _lastChangeAt = Number.NEGATIVE_INFINITY;
  private _isMoving = false;
  private _settleTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * @param onSettle - Called when the motion settles, to render the scene off its layer
   * @param settleMs - How long the viewport has to stay still for the motion to settle
   * @param now - The clock, in milliseconds
   */
  constructor(
    private readonly onSettle: () => void,
    private readonly settleMs: number = UPMADE_VIEWPORT_MOTION_SETTLE_MS,
    private readonly now: () => number = () => performance.now(),
  ) {}

  /** Whether the viewport is moving. */
  get isMoving(): boolean {
    return this._isMoving;
  }

  /**
   * Records the viewport of a render.
   * @param viewport - The viewport being rendered
   * @returns Whether the viewport is moving
   */
  track(viewport: UpmadeViewportTransform): boolean {
    const last = this._last;
    this._last = { translateX: viewport.translateX, translateY: viewport.translateY, scale: viewport.scale };

    if (!last || (last.translateX === viewport.translateX && last.translateY === viewport.translateY && last.scale === viewport.scale)) {
      return this._isMoving;
    }

    const now = this.now();

    if (!this._isMoving && now - this._lastChangeAt <= this.settleMs) {
      this._isMoving = true;
      this.scheduleSettle(this.settleMs);
    }

    this._lastChangeAt = now;
    return this._isMoving;
  }

  /** Stops the motion without calling `onSettle`, and forgets the last viewport. */
  dispose(): void {
    if (this._settleTimer !== null) {
      clearTimeout(this._settleTimer);
      this._settleTimer = null;
    }

    this._isMoving = false;
    this._last = null;
    this._lastChangeAt = Number.NEGATIVE_INFINITY;
  }

  /** One timer for the whole motion: when it fires early, it waits for the rest of the settle time. */
  private scheduleSettle(delay: number): void {
    this._settleTimer = setTimeout(() => {
      this._settleTimer = null;
      const stillFor = this.now() - this._lastChangeAt;

      if (stillFor < this.settleMs) {
        this.scheduleSettle(this.settleMs - stillFor);
        return;
      }

      this._isMoving = false;
      this.onSettle();
    }, delay);
  }
}

/** How long one hold lasts, in milliseconds. Longer than the settle time, so a hold runs until the next one replaces it. */
const UPMADE_SCENE_TRANSFORM_HOLD_MS = 10_000;

/** How long a hold takes to reach its transform from the one before, in milliseconds. Skipped, see `hold()`. */
const UPMADE_SCENE_TRANSFORM_JUMP_MS = 1;

/**
 * Keeps the scene (`.origin`) on its own compositor layer while the viewport moves, by holding the scene's transform
 * in a running Web Animation. Each change of the viewport replaces the animation with one that holds the new transform.
 *
 * Out of a layer of its own, the browser draws the whole scene again on every frame of a pan or zoom: it fills every
 * path again, and with a few hundred hand-drawn strokes in view that takes longer than a frame. On its own layer, the
 * browser keeps the scene's pixels and only moves or scales them. While zooming, those are the pixels of the zoom the
 * motion started at, so the scene looks soft until the motion settles, the hold is released and the scene is drawn at
 * the new zoom.
 *
 * `will-change: transform` would put the scene on a layer too, but Chrome then runs its layerization over every
 * object on every frame the inline transform changes (about 15ms on the main thread with 500 objects in view), which
 * costs more than it saves. A transform that comes from an animation reaches the layer directly. The animation goes
 * from the transform held before, as Chrome then keeps the layer's pixels while zooming rather than drawing them anew
 * at every step. It reaches the new transform after `UPMADE_SCENE_TRANSFORM_JUMP_MS` and starts there, so the scene
 * never lags behind the viewport.
 *
 * The inline transform stays the source of truth: the engine keeps rendering it, so releasing the hold changes nothing
 * on screen, and hit testing and layout always see the transform the viewport has.
 */
export class UpmadeSceneTransformHold {
  private _animation: Animation | null = null;
  private _transform: string | null = null;

  /** Whether a transform is held. */
  get isHolding(): boolean {
    return this._animation !== null;
  }

  /**
   * Holds `transform` on the scene. Does nothing while it already holds it.
   * @param element - The scene element (`.origin`)
   * @param transform - The scene's transform, as the engine renders it inline
   */
  hold(element: HTMLElement, transform: string): void {
    if (this._animation && this._transform === transform) {
      return;
    }

    if (typeof element.animate !== 'function') {
      return;
    }

    const from = this._transform ?? transform;
    const previous = this._animation;
    this._animation = element.animate(
      [
        { transform: from, offset: 0 },
        { transform, offset: UPMADE_SCENE_TRANSFORM_JUMP_MS / UPMADE_SCENE_TRANSFORM_HOLD_MS },
        { transform, offset: 1 },
      ],
      { duration: UPMADE_SCENE_TRANSFORM_HOLD_MS, fill: 'forwards' },
    );
    this._animation.currentTime = UPMADE_SCENE_TRANSFORM_JUMP_MS;
    previous?.cancel();
    this._transform = transform;
  }

  /** Stops holding: the scene leaves its layer and is drawn at the viewport's zoom. */
  release(): void {
    this._animation?.cancel();
    this._animation = null;
    this._transform = null;
  }
}
