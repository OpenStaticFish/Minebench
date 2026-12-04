/**
 * Keyboard, mouse and pointer-lock state.
 *
 * Input only records what happened and forwards events; the game decides what
 * they mean. Every listener is registered with one AbortController so
 * `dispose()` removes all of them at once.
 */
export class Input {
  /** Physical keys currently held, by `KeyboardEvent.code`. */
  readonly keys = new Set<string>();
  /** Mouse buttons currently held: 0 left, 1 middle, 2 right. */
  readonly buttons: boolean[] = [false, false, false];
  /** Presses since the last `consumeClick`, so a click shorter than a frame is not lost. */
  private readonly clicks: boolean[] = [false, false, false];

  onKeyDown: (event: KeyboardEvent) => void = () => {};
  onMouseDown: (button: number) => void = () => {};
  onMouseUp: (button: number) => void = () => {};
  /** direction is +1 (scroll down / next slot) or -1. */
  onWheel: (direction: number) => void = () => {};
  onLockChange: (locked: boolean) => void = () => {};
  onLockError: () => void = () => {};
  /** A click on the canvas while the pointer is not locked. */
  onCanvasClick: () => void = () => {};

  private lookX = 0;
  private lookY = 0;
  private lockedAt = 0;
  private usesPromise = false;
  private readonly abort = new AbortController();

  constructor(private readonly canvas: HTMLCanvasElement) {
    const options = { signal: this.abort.signal };

    window.addEventListener(
      'keydown',
      (event) => {
        this.keys.add(event.code);
        this.onKeyDown(event);
      },
      options,
    );
    window.addEventListener(
      'keyup',
      (event) => {
        this.keys.delete(event.code);
      },
      options,
    );
    // Keys released while the window is unfocused never send keyup.
    window.addEventListener('blur', () => this.reset(), options);

    document.addEventListener(
      'mousemove',
      (event) => {
        if (!this.locked) return;
        // When the lock engages, browsers recentre the cursor and can report
        // that jump as movement. Ignore the first moments and any single huge
        // delta instead of spinning the camera.
        if (performance.now() - this.lockedAt < 100) return;
        if (Math.abs(event.movementX) > 400 || Math.abs(event.movementY) > 400) return;
        this.lookX += event.movementX;
        this.lookY += event.movementY;
      },
      options,
    );
    document.addEventListener(
      'mousedown',
      (event) => {
        if (this.locked) {
          if (event.button < 3) {
            this.buttons[event.button] = true;
            this.clicks[event.button] = true;
          }
          this.onMouseDown(event.button);
        } else if (event.target === this.canvas) {
          this.onCanvasClick();
        }
      },
      options,
    );
    document.addEventListener(
      'mouseup',
      (event) => {
        if (event.button < 3) this.buttons[event.button] = false;
        this.onMouseUp(event.button);
      },
      options,
    );
    document.addEventListener(
      'wheel',
      (event) => {
        if (!this.locked) return;
        event.preventDefault();
        if (event.deltaY !== 0) this.onWheel(event.deltaY > 0 ? 1 : -1);
      },
      { ...options, passive: false },
    );
    document.addEventListener(
      'contextmenu',
      (event) => {
        if (this.locked) event.preventDefault();
      },
      options,
    );

    document.addEventListener(
      'pointerlockchange',
      () => {
        const locked = this.locked;
        if (locked) this.lockedAt = performance.now();
        else this.reset();
        this.onLockChange(locked);
      },
      options,
    );
    document.addEventListener(
      'pointerlockerror',
      () => {
        // Promise-based browsers report failures through the promise instead.
        if (!this.usesPromise) this.onLockError();
      },
      options,
    );
  }

  get locked(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  /** Ask the browser to capture the mouse. Must be called from a user gesture. */
  requestLock(): void {
    const canvas = this.canvas;
    let pending: Promise<void> | undefined;
    try {
      // Raw (unaccelerated) mouse input where the platform supports it.
      pending = canvas.requestPointerLock({ unadjustedMovement: true });
    } catch {
      pending = undefined;
    }
    if (!pending || typeof pending.then !== 'function') return;
    this.usesPromise = true;
    pending.catch((error: unknown) => {
      const name = error instanceof DOMException ? error.name : '';
      if (name === 'NotSupportedError') {
        // The platform cannot disable acceleration; retry with defaults.
        canvas.requestPointerLock().catch(() => this.onLockError());
      } else {
        this.onLockError();
      }
    });
  }

  exitLock(): void {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  /**
   * True once per press of a mouse button. Holding the button shows up in
   * `buttons`; this latch covers clicks that start and end between two frames.
   */
  consumeClick(button: number): boolean {
    const clicked = this.clicks[button] ?? false;
    this.clicks[button] = false;
    return clicked;
  }

  /** Mouse movement accumulated since the last call, in pixels. */
  consumeLook(): { dx: number; dy: number } {
    const look = { dx: this.lookX, dy: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return look;
  }

  /** Forget all held keys and buttons (focus loss, pause, lock loss). */
  reset(): void {
    this.keys.clear();
    this.buttons.fill(false);
    this.clicks.fill(false);
    this.lookX = 0;
    this.lookY = 0;
  }

  dispose(): void {
    this.abort.abort();
  }
}
