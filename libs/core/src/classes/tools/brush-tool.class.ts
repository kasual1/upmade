import { UpmadeEventHelper } from '../../helpers/event.helper';
import { UpmadePath } from '../objects/path.class';
import { UpmadeBaseTool } from './base-tool.class';
import { UpmadeCore } from '../core/core.class';
import { DEFAULT_COLOR_PALETTE, ThemeAwareColor } from '../../constants/color-palette.constants';
import { DEFAULT_STROKE_SIZES } from '../../constants/stroke-size.constants';
import { UpmadeSelectionGroup } from '../objects/selection-group.class';
import { UpmadeSelectionBox } from '../objects/selection-box.class';

/**
 * Brush tool for free-hand drawing on the canvas.
 * Creates smooth paths by tracking pointer movement and rendering stroke paths.
 * Supports mouse, touch, and pen input with configurable color, size, and opacity.
 */
export class UpmadeBrushTool extends UpmadeBaseTool {
  override toolType = 'brush' as const;

  /** The color of the brush stroke (supports theme-aware light/dark colors) */
  color: ThemeAwareColor = DEFAULT_COLOR_PALETTE[0];

  /** The width of the brush stroke in pixels */
  size: number = 6;

  /** The opacity of the brush stroke (0-1) */
  opacity: number = 1;

  /** Available color palette for the brush tool */
  palette: ThemeAwareColor[] = [...DEFAULT_COLOR_PALETTE];

  /** Available stroke size presets for the brush tool */
  sizes: number[] = [...DEFAULT_STROKE_SIZES];

  /**
   * Minimum distance in screen pixels between two consecutive stored points.
   * Pointer-move samples closer than this to the previously stored point are
   * dropped. This shrinks the path's `points` array (which is rebuilt into a
   * new path on every stored point and serialized when the stroke is
   * committed) without visible quality loss — `perfect-freehand` already
   * smooths the rendered stroke.
   */
  static readonly MIN_POINT_DISTANCE_PX = 3;

  /** Tracks the ID of the path currently being drawn */
  private _currentPathId: string | null = null;

  /** The kind of pointer drawing the current path (`'mouse'`, `'touch'` or `'pen'`): other pointers do not extend it. */
  private _strokePointerType: string | null = null;

  /** Stops watching for what interrupts a stroke (tool changes, the page going away); set while a stroke is drawn, see `startStroke()`. */
  private _stopWatchingStroke: (() => void) | null = null;

  /**
   * Returns true if (x, y) is far enough from the last stored point on
   * `currentPath` to be appended. Distance is measured in the same coordinate
   * system the points themselves are stored in (world units when
   * lockDrawingScale is true, screen units otherwise), with the threshold
   * scaled by `divider` so the filter is always ~1 screen pixel.
   *
   * Uses squared distance to avoid a per-move `Math.sqrt`.
   */
  private shouldAppendPoint(currentPath: UpmadePath, x: number, y: number, divider: number): boolean {
    const points = currentPath.points;
    if (!points || points.length === 0) {
      return true;
    }
    const last = points[points.length - 1];
    const dx = x - last[0];
    const dy = y - last[1];
    const threshold = UpmadeBrushTool.MIN_POINT_DISTANCE_PX / divider;
    return dx * dx + dy * dy >= threshold * threshold;
  }

  /**
   * Creates a new instance of UpmadeBrushTool.
   * @param core - The UpmadeCore instance that provides access to application state and functionality
   */
  constructor(core: UpmadeCore) {
    super(core);
  }

  /**
   * Handles pointer down events to start drawing a new path.
   * Creates a new UpmadePath object at the pointer position and adds it to the canvas.
   * Supports both mouse (left-click) and touch/pen input.
   * @param event - The PointerEvent containing pointer position and input type information
   */
  handlePointerDown(event: PointerEvent): void {
    if (event.cancelable) {
      event.preventDefault();
    }

    if (event.pointerType === 'mouse') {
      if (UpmadeEventHelper.isLeftClick(event)) {
        this.finishStroke();
        this._core.store.state.isDrawing = true;
        const viewportScale = this._core.store.state.scale;
        const lockScale = this._core.store.state.lockDrawingScale;
        const divider = lockScale ? viewportScale : 1;
        const x = (event.clientX - this._core.store.offsetX) / divider;
        const y = (event.clientY - this._core.store.offsetY) / divider;

        this.startStroke(x, y, divider, lockScale, viewportScale, event.pointerType);
      }
    }

    if (event.pointerType === 'touch' || event.pointerType === 'pen') {
      const activePointers = Array.from(this._core.store.state.pointers.values());

      if (activePointers.length === 1) {
        this.finishStroke();
        const viewportScale = this._core.store.state.scale;
        const lockScale = this._core.store.state.lockDrawingScale;
        const divider = lockScale ? viewportScale : 1;
        const x = Math.round((activePointers[0].clientX - this._core.store.offsetX) / divider);
        const y = Math.round((activePointers[0].clientY - this._core.store.offsetY) / divider);

        this._core.store.state.isDrawing = true;

        this.startStroke(x, y, divider, lockScale, viewportScale, event.pointerType);
      }
    }
  }

  /**
   * Handles pointer move events to extend the current path while drawing.
   * Adds new points to the current path as the pointer moves across the canvas.
   * Only processes events when actively drawing (isDrawing state is true).
   * @param event - The PointerEvent containing the current pointer position
   */
  handlePointerMove(event: PointerEvent): void {
    if (event.cancelable) {
      event.preventDefault();
    }

    // A mouse or pen that draws the stroke moves without a button pressed: its release went elsewhere (e.g. outside
    // the window, or while the canvas was disabled). Touches have no such moves.
    if (this._currentPathId && event.pointerType === this._strokePointerType && event.pointerType !== 'touch' && event.buttons === 0) {
      this.finishInterruptedStroke();
      return;
    }

    if (event.pointerType === 'mouse' && this._strokePointerType === 'mouse') {
      if (this._core.store.state.isDrawing && this._currentPathId) {
        const currentPath = this._core.store.objects.findById(this._currentPathId) as UpmadePath | undefined;

        if (currentPath) {
          const viewportScale = this._core.store.state.scale;
          const lockScale = this._core.store.state.lockDrawingScale;
          const divider = lockScale ? viewportScale : 1;
          const x = (event.clientX - this._core.store.offsetX) / divider;
          const y = (event.clientY - this._core.store.offsetY) / divider;

          if (!this.shouldAppendPoint(currentPath, x, y, divider)) {
            return;
          }

          this._core.store.objects.update(this.extendPath(currentPath, x, y, divider, lockScale, viewportScale));
        }
      }
    }

    if ((event.pointerType === 'touch' || event.pointerType === 'pen') && this._strokePointerType !== 'mouse') {
      const activePointers = Array.from(this._core.store.state.pointers.values());

      if (activePointers.length === 1) {
        if (this._currentPathId) {
          const currentPath = this._core.store.objects.findById(this._currentPathId) as UpmadePath | undefined;

          if (currentPath) {
            const viewportScale = this._core.store.state.scale;
            const lockScale = this._core.store.state.lockDrawingScale;
            const divider = lockScale ? viewportScale : 1;
            const x = Math.round((activePointers[0].clientX - this._core.store.offsetX) / divider);
            const y = Math.round((activePointers[0].clientY - this._core.store.offsetY) / divider);

            if (!this.shouldAppendPoint(currentPath, x, y, divider)) {
              return;
            }

            this._core.store.objects.update(this.extendPath(currentPath, x, y, divider, lockScale, viewportScale));
          }
        }
      }
    }
  }

  /**
   * Handles pointer up events to complete the current path.
   * Marks the path as completed, updates the store, and emits an objects change event.
   * Resets the drawing state and clears the current path reference.
   * @param event - The PointerEvent indicating the end of the drawing gesture
   */
  handlePointerUp(event: PointerEvent): void {
    if (event.cancelable) {
      event.preventDefault();
    }

    if (event.pointerType === 'mouse') {
      if (this._core.store.state.isDrawing) {
        this._core.store.state.isDrawing = false;

        this.finishStroke();
      }
    }

    if (event.pointerType === 'touch' || event.pointerType === 'pen') {
      if (this._core.store.state.isDrawing) {
        this._core.store.state.isDrawing = false;

        this.finishStroke();
      }
    }
  }

  /**
   * Finishes the stroke when another tool becomes active mid-stroke, so it is saved like on pointer up.
   */
  override onDeactivate(): void {
    super.onDeactivate();
    this.finishInterruptedStroke();
  }

  /** Finishes a stroke that is still being drawn when something else ends it than its pointer up. */
  private finishInterruptedStroke(): void {
    if (!this._currentPathId) {
      return;
    }
    this._core.store.state.isDrawing = false;
    this.finishStroke();
  }

  /**
   * Starts a stroke at (x, y). The path stays local while it is drawn (see `UpmadeObjectMap.insert` with
   * `pending`), so the moves of a stroke are neither written to Yjs nor recorded for undo one by one.
   */
  private startStroke(x: number, y: number, divider: number, lockScale: boolean, viewportScale: number, pointerType: string): void {
    const path = UpmadePath.create(this._core, {
      points: [[x, y]],
      translateX: -this._core.store.state.translateX / divider,
      translateY: -this._core.store.state.translateY / divider,
      scale: lockScale ? 1 : viewportScale,
      fill: this.color,
      strokeWidth: this.size,
      opacity: this.opacity,
    });
    path.isCompleted = false;

    this._currentPathId = path.id;
    this._strokePointerType = pointerType;
    this._core.store.objects.insert(path, { pending: true });
    this._core.store.objects?.setActiveDrawingObject(path.id);

    this.watchStroke();
  }

  /**
   * Finishes the stroke when it is interrupted without a pointer up reaching the brush, or it would stay local and
   * never be saved: not every tool switch calls onDeactivate() (e.g. select all, paste, a workspace switch), and pointer
   * up then goes to the new tool; the page can be closed or hidden, or the engine removed, mid-stroke.
   */
  private watchStroke(): void {
    this._stopWatchingStroke?.();
    const stopWatchingActiveTool = this._core.store.onStateChange('activeTool', activeTool => {
      if (activeTool !== this) {
        this.finishInterruptedStroke();
      }
    });
    const stopWatchingDestroy = this._core.store.objects.onBeforeDestroy?.(() => this.finishInterruptedStroke());
    const handlePageHide = () => this.finishInterruptedStroke();
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        this.finishInterruptedStroke();
      }
    };
    const hasWindow = typeof window !== 'undefined' && typeof window.addEventListener === 'function';
    const hasDocument = typeof document !== 'undefined' && typeof document.addEventListener === 'function';
    if (hasWindow) {
      window.addEventListener('pagehide', handlePageHide);
    }
    if (hasDocument) {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    this._stopWatchingStroke = () => {
      stopWatchingActiveTool();
      stopWatchingDestroy?.();
      if (hasWindow) {
        window.removeEventListener('pagehide', handlePageHide);
      }
      if (hasDocument) {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }

  /**
   * Builds the next state of the stroke: `currentPath` with (x, y) appended, as a new path with the same
   * identity (id, workspace, user, zIndex). Unlike `UpmadePath.create()`, it does not compute a new zIndex,
   * which scans every object of the workspace, on each move.
   */
  private extendPath(currentPath: UpmadePath, x: number, y: number, divider: number, lockScale: boolean, viewportScale: number): UpmadePath {
    const path = new UpmadePath({
      points: [...currentPath.points, [x, y]],
      translateX: -this._core.store.state.translateX / divider,
      translateY: -this._core.store.state.translateY / divider,
      scale: lockScale ? 1 : viewportScale,
      fill: this.color,
      strokeWidth: this.size,
      opacity: this.opacity,
    });
    path._core = this._core;
    path.id = currentPath.id;
    path.workspaceId = currentPath.workspaceId;
    path.userId = currentPath.userId;
    path.zIndex = currentPath.zIndex;
    // The constructor does not take the opacity from the config.
    path.opacity = this.opacity;
    path.isCompleted = false;
    return path;
  }

  /**
   * Completes the current stroke: writes the finished path to Yjs as one undo step and reports it as added.
   * A stroke that was discarded meanwhile (e.g. its finger turned out to start a pinch) is only forgotten.
   * Scans the objects for the zIndex check, which is fine once per stroke but not per move.
   */
  private finishStroke(): void {
    const pathId = this._currentPathId;
    if (!pathId) {
      return;
    }
    this._currentPathId = null;
    this._strokePointerType = null;
    this._stopWatchingStroke?.();
    this._stopWatchingStroke = null;

    const objects = this._core.store.objects;
    const currentPath = objects.findById(pathId) as UpmadePath | undefined;
    if (currentPath) {
      currentPath.isCompleted = true;
      // An object a collaborator added before this stroke reached them may have its zIndex, and clients can stack two
      // objects with the same zIndex differently: put the stroke on top then, like a new object (above strokes
      // collaborators are drawing too). An object with a higher zIndex was put above the stroke on purpose (e.g. after
      // the collaborator saw it) and stays there.
      const zIndex = currentPath.zIndex;
      const isTaken = objects.some(
        object => object.id !== pathId && object.zIndex === zIndex && !(object instanceof UpmadeSelectionGroup) && !(object instanceof UpmadeSelectionBox),
      );
      if (isTaken) {
        // The stroke itself is counted too, but its zIndex is taken, so it is not above the others.
        currentPath.zIndex = this._core.store.currentZIndex;
      }
      objects.update(currentPath);
      objects.commit(currentPath.id);
      this._core.engine.emitObjectsChange();
      this._core.engine.emitObjectsAdded([currentPath]);
    }
    objects?.setActiveDrawingObject(null);
    objects?.stopUndoCapturing();
  }
}
