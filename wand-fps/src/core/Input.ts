/** Keyboard + pointer-lock mouse input with per-frame edge detection. */
export class Input {
  private readonly keys = new Set<string>();
  private readonly pressed = new Set<string>();
  mouseDX = 0;
  mouseDY = 0;
  lmb = false;
  rmb = false;
  lmbPressed = false;
  rmbPressed = false;
  wheel = 0;
  locked = false;
  onLockChange: ((locked: boolean) => void) | null = null;

  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (!e.repeat) this.pressed.add(e.code);
    this.keys.add(e.code);
    if (['Space', 'Tab', 'KeyF', 'KeyR', 'KeyQ'].includes(e.code)) e.preventDefault();
  };
  private readonly onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };
  private readonly onMouseMove = (e: MouseEvent) => {
    if (!this.locked) return;
    this.mouseDX += e.movementX;
    this.mouseDY += e.movementY;
  };
  private readonly onMouseDown = (e: MouseEvent) => {
    if (e.button === 0) {
      this.lmb = true;
      this.lmbPressed = true;
    } else if (e.button === 2) {
      this.rmb = true;
      this.rmbPressed = true;
    }
  };
  private readonly onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) this.lmb = false;
    else if (e.button === 2) this.rmb = false;
  };
  private readonly onWheel = (e: WheelEvent) => {
    this.wheel += Math.sign(e.deltaY);
  };
  private readonly onContext = (e: Event) => e.preventDefault();
  private readonly onLock = () => {
    this.locked = document.pointerLockElement === this.canvas;
    if (!this.locked) {
      this.lmb = false;
      this.rmb = false;
      this.keys.clear();
    }
    this.onLockChange?.(this.locked);
  };
  private readonly onBlur = () => {
    this.keys.clear();
    this.lmb = false;
    this.rmb = false;
  };

  constructor(private readonly canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    canvas.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    window.addEventListener('contextmenu', this.onContext);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('pointerlockchange', this.onLock);
  }

  requestLock(): void {
    try {
      const r = this.canvas.requestPointerLock() as unknown;
      if (r && typeof (r as Promise<void>).catch === 'function') (r as Promise<void>).catch(() => undefined);
    } catch {
      // headless / unsupported: play continues without mouse look
    }
  }

  exitLock(): void {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  down(code: string): boolean {
    return this.keys.has(code);
  }

  wasPressed(code: string): boolean {
    return this.pressed.has(code);
  }

  endFrame(): void {
    this.pressed.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.lmbPressed = false;
    this.rmbPressed = false;
    this.wheel = 0;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    this.canvas.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('contextmenu', this.onContext);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('pointerlockchange', this.onLock);
  }
}
