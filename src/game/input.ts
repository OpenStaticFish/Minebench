import type { MoveInput } from './player';

export interface InputCallbacks {
  onKeyPress: (code: string, event: KeyboardEvent) => void;
  onMouseButton: (button: number, event: MouseEvent) => void;
  onMouseLook: (dx: number, dy: number) => void;
  onWheel: (deltaY: number) => void;
  onPointerLockChange: (locked: boolean) => void;
  onPointerLockError: () => void;
}

const MOVE_CODES = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
]);

/**
 * Centralises keyboard, mouse-button, wheel and pointer-lock listeners so game
 * state changes can cleanly enable/disable them without leaking handlers.
 */
export class InputController {
  private readonly canvas: HTMLCanvasElement;
  private readonly callbacks: InputCallbacks;
  private readonly keys = new Set<string>();
  private readonly mouseButtons = new Set<number>();
  private enabled = false;
  private pointerLocked = false;
  private attached = false;
  private lastSpaceDownAt = -Infinity;

  constructor(canvas: HTMLCanvasElement, callbacks: InputCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;
  }

  attach(): void {
    if (this.attached) return;
    this.attached = true;
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('blur', this.handleBlur);
    this.canvas.addEventListener('mousedown', this.handleMouseDown);
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    document.addEventListener('pointerlockerror', this.handlePointerLockError);
  }

  detach(): void {
    if (!this.attached) return;
    this.attached = false;
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('blur', this.handleBlur);
    this.canvas.removeEventListener('mousedown', this.handleMouseDown);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
    this.canvas.removeEventListener('wheel', this.handleWheel);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    document.removeEventListener('pointerlockerror', this.handlePointerLockError);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.clearState();
  }

  clearState(): void {
    this.keys.clear();
    this.mouseButtons.clear();
  }

  isKeyDown(code: string): boolean {
    return this.keys.has(code);
  }

  isMouseDown(button: number): boolean {
    return this.mouseButtons.has(button);
  }

  isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  getMoveInput(): MoveInput {
    const forward =
      (this.isKeyDown('KeyW') || this.isKeyDown('ArrowUp') ? 1 : 0) -
      (this.isKeyDown('KeyS') || this.isKeyDown('ArrowDown') ? 1 : 0);
    const strafe =
      (this.isKeyDown('KeyD') || this.isKeyDown('ArrowRight') ? 1 : 0) -
      (this.isKeyDown('KeyA') || this.isKeyDown('ArrowLeft') ? 1 : 0);
    return {
      forward,
      strafe,
      jump: this.isKeyDown('Space'),
      down:
        this.isKeyDown('ShiftLeft') ||
        this.isKeyDown('ShiftRight') ||
        this.isKeyDown('ControlLeft') ||
        this.isKeyDown('ControlRight'),
    };
  }

  requestPointerLock(): void {
    if (document.pointerLockElement === this.canvas) return;
    try {
      const result = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (result && typeof result.catch === 'function') {
        result.catch(() => {
          this.callbacks.onPointerLockError();
        });
      }
    } catch {
      this.callbacks.onPointerLockError();
    }
  }

  exitPointerLock(): void {
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock();
    }
  }

  /** True when two Space presses occurred within the double-tap window. */
  private handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.enabled) return;
    if (isTypingTarget(event.target)) return;
    const code = event.code;

    if (MOVE_CODES.has(code)) event.preventDefault();
    if (event.repeat) return;

    this.keys.add(code);

    if (code === 'Space') {
      const now = performance.now();
      const isDoubleTap = now - this.lastSpaceDownAt < 290;
      this.lastSpaceDownAt = isDoubleTap ? -Infinity : now;
      if (isDoubleTap) {
        this.callbacks.onKeyPress('DoubleTapSpace', event);
        return;
      }
    }
    this.callbacks.onKeyPress(code, event);
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private handleMouseDown = (event: MouseEvent): void => {
    if (!this.enabled) return;
    if (event.target === this.canvas) event.preventDefault();
    this.mouseButtons.add(event.button);
    this.callbacks.onMouseButton(event.button, event);
  };

  private handleMouseUp = (event: MouseEvent): void => {
    this.mouseButtons.delete(event.button);
  };

  private handleMouseMove = (event: MouseEvent): void => {
    if (!this.enabled || !this.pointerLocked) return;
    this.callbacks.onMouseLook(event.movementX ?? 0, event.movementY ?? 0);
  };

  private handleWheel = (event: WheelEvent): void => {
    if (!this.enabled) return;
    event.preventDefault();
    this.callbacks.onWheel(event.deltaY);
  };

  private handleContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
  };

  private handleBlur = (): void => {
    this.clearState();
  };

  private handlePointerLockChange = (): void => {
    const locked = document.pointerLockElement === this.canvas;
    if (locked === this.pointerLocked) return;
    this.pointerLocked = locked;
    if (!locked) this.mouseButtons.clear();
    this.callbacks.onPointerLockChange(locked);
  };

  private handlePointerLockError = (): void => {
    this.callbacks.onPointerLockError();
  };
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}
