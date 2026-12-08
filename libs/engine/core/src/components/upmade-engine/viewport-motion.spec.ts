import { UpmadeSceneTransformHold, UpmadeViewportMotion, UPMADE_VIEWPORT_MOTION_SETTLE_MS } from './viewport-motion';

describe('UpmadeViewportMotion', () => {
  let clock: number;
  let onSettle: jest.Mock;
  let motion: UpmadeViewportMotion;

  const at = (translateX: number, translateY = 0, scale = 1) => ({ translateX, translateY, scale });

  /** Moves the fake clock and the fake timers forward together. */
  const advance = (ms: number) => {
    clock += ms;
    jest.advanceTimersByTime(ms);
  };

  beforeEach(() => {
    jest.useFakeTimers();
    clock = 0;
    onSettle = jest.fn();
    motion = new UpmadeViewportMotion(onSettle, UPMADE_VIEWPORT_MOTION_SETTLE_MS, () => clock);
  });

  afterEach(() => {
    motion.dispose();
    jest.useRealTimers();
  });

  it('is still on the first render', () => {
    expect(motion.track(at(0))).toBe(false);
  });

  it('is still while the viewport does not change', () => {
    motion.track(at(0));
    advance(16);
    expect(motion.track(at(0))).toBe(false);
    advance(16);
    expect(motion.track(at(0))).toBe(false);
  });

  it('does not count a single jump as motion', () => {
    motion.track(at(0));
    advance(16);
    expect(motion.track(at(500, 300, 2))).toBe(false);
    advance(1000);
    expect(onSettle).not.toHaveBeenCalled();
  });

  it('does not count two jumps further apart than the settle time as motion', () => {
    motion.track(at(0));
    motion.track(at(100));
    advance(UPMADE_VIEWPORT_MOTION_SETTLE_MS + 1);
    expect(motion.track(at(200))).toBe(false);
  });

  it('moves from the second change within the settle time', () => {
    motion.track(at(0));
    advance(16);
    expect(motion.track(at(10))).toBe(false);
    advance(16);
    expect(motion.track(at(20))).toBe(true);
    expect(motion.isMoving).toBe(true);
  });

  it('counts changes of the translation on either axis and of the scale', () => {
    motion.track(at(0, 0, 1));
    motion.track(at(0, 10, 1));
    expect(motion.track(at(0, 10, 1.1))).toBe(true);
  });

  it('keeps moving while renders keep the viewport where it is', () => {
    motion.track(at(0));
    motion.track(at(10));
    motion.track(at(20));
    advance(50);
    expect(motion.track(at(20))).toBe(true);
  });

  it('settles once the viewport was still for the settle time, and renders once', () => {
    motion.track(at(0));
    motion.track(at(10));
    motion.track(at(20));

    advance(UPMADE_VIEWPORT_MOTION_SETTLE_MS - 1);
    expect(onSettle).not.toHaveBeenCalled();
    expect(motion.isMoving).toBe(true);

    advance(1);
    expect(onSettle).toHaveBeenCalledTimes(1);
    expect(motion.isMoving).toBe(false);
    expect(motion.track(at(20))).toBe(false);
  });

  it('waits for the settle time after the last change of a long motion', () => {
    motion.track(at(0));
    let x = 0;
    for (let frame = 0; frame < 60; frame++) {
      advance(16);
      motion.track(at((x += 10)));
    }
    expect(onSettle).not.toHaveBeenCalled();

    advance(UPMADE_VIEWPORT_MOTION_SETTLE_MS - 1);
    expect(onSettle).not.toHaveBeenCalled();
    advance(1);
    expect(onSettle).toHaveBeenCalledTimes(1);
  });

  it('bridges gaps shorter than the settle time, such as between wheel notches', () => {
    motion.track(at(0));
    motion.track(at(100));
    motion.track(at(200));
    for (let notch = 3; notch < 10; notch++) {
      advance(UPMADE_VIEWPORT_MOTION_SETTLE_MS - 20);
      expect(motion.track(at(notch * 100))).toBe(true);
    }
    expect(onSettle).not.toHaveBeenCalled();
  });

  it('moves again after it settled', () => {
    motion.track(at(0));
    motion.track(at(10));
    motion.track(at(20));
    advance(UPMADE_VIEWPORT_MOTION_SETTLE_MS);
    expect(motion.isMoving).toBe(false);

    advance(1000);
    expect(motion.track(at(30))).toBe(false);
    advance(16);
    expect(motion.track(at(40))).toBe(true);
    advance(UPMADE_VIEWPORT_MOTION_SETTLE_MS);
    expect(onSettle).toHaveBeenCalledTimes(2);
  });

  it('stops without settling when disposed, and starts over', () => {
    motion.track(at(0));
    motion.track(at(10));
    motion.track(at(20));

    motion.dispose();
    expect(motion.isMoving).toBe(false);
    advance(1000);
    expect(onSettle).not.toHaveBeenCalled();

    expect(motion.track(at(500))).toBe(false);
    expect(motion.track(at(510))).toBe(false);
    expect(motion.track(at(520))).toBe(true);
  });
});

describe('UpmadeSceneTransformHold', () => {
  const createElement = () => {
    const animations: any[] = [];
    const element: any = {
      animate: jest.fn((keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
        const animation = { keyframes, options, currentTime: 0 as number | null, cancel: jest.fn() };
        animations.push(animation);
        return animation;
      }),
    };
    return { element, animations };
  };

  const transforms = (animation: any) => animation.keyframes.map((keyframe: Keyframe) => keyframe.transform);

  it('holds the first transform without a step', () => {
    const { element, animations } = createElement();
    const hold = new UpmadeSceneTransformHold();

    hold.hold(element, 'matrix(1, 0, 0, 1, 0, 0)');

    expect(hold.isHolding).toBe(true);
    expect(transforms(animations[0])).toEqual(['matrix(1, 0, 0, 1, 0, 0)', 'matrix(1, 0, 0, 1, 0, 0)', 'matrix(1, 0, 0, 1, 0, 0)']);
    expect(animations[0].options.fill).toBe('forwards');
  });

  it('steps from the transform held before, and starts at the new one', () => {
    const { element, animations } = createElement();
    const hold = new UpmadeSceneTransformHold();

    hold.hold(element, 'matrix(1, 0, 0, 1, 0, 0)');
    hold.hold(element, 'matrix(2, 0, 0, 2, -50, -50)');

    const [from, jump, end] = animations[1].keyframes;
    expect(transforms(animations[1])).toEqual(['matrix(1, 0, 0, 1, 0, 0)', 'matrix(2, 0, 0, 2, -50, -50)', 'matrix(2, 0, 0, 2, -50, -50)']);
    expect(from.offset).toBe(0);
    expect(end.offset).toBe(1);
    // The animation starts where the jump to the new transform ends, so the scene never shows the old one.
    expect(animations[1].currentTime).toBe(jump.offset * animations[1].options.duration);
  });

  it('replaces the animation of the transform before', () => {
    const { element, animations } = createElement();
    const hold = new UpmadeSceneTransformHold();

    hold.hold(element, 'a');
    hold.hold(element, 'b');

    expect(animations[0].cancel).toHaveBeenCalledTimes(1);
    expect(animations[1].cancel).not.toHaveBeenCalled();
  });

  it('keeps the animation while the transform stays the same', () => {
    const { element, animations } = createElement();
    const hold = new UpmadeSceneTransformHold();

    hold.hold(element, 'a');
    hold.hold(element, 'a');

    expect(animations).toHaveLength(1);
    expect(animations[0].cancel).not.toHaveBeenCalled();
  });

  it('cancels the animation when released, and starts over', () => {
    const { element, animations } = createElement();
    const hold = new UpmadeSceneTransformHold();

    hold.hold(element, 'a');
    hold.release();
    expect(animations[0].cancel).toHaveBeenCalledTimes(1);
    expect(hold.isHolding).toBe(false);

    hold.hold(element, 'b');
    expect(transforms(animations[1])).toEqual(['b', 'b', 'b']);
  });

  it('does nothing where elements cannot animate', () => {
    const hold = new UpmadeSceneTransformHold();

    hold.hold({} as HTMLElement, 'a');

    expect(hold.isHolding).toBe(false);
    expect(() => hold.release()).not.toThrow();
  });
});
