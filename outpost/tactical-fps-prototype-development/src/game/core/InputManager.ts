import { DEFAULT_BINDINGS, normalizeBinding, sanitizeBindings, type GameAction, type Keybindings } from './Keybindings';

export class InputManager {
  private keys = new Set<string>();
  private justPressed = new Set<string>();
  private mouseButtons = new Set<number>();
  private mouseJustPressed = new Set<number>();
  private touchSources = new Map<string, string>();
  private axes = new Map<string, { x: number; y: number }>();
  private bindings: Keybindings = { ...DEFAULT_BINDINGS };
  private lookDeltaX = 0;
  private lookDeltaY = 0;
  private wheelDelta = 0;
  public pointerLocked = false;
  private isDraggingFallback = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private lastTouch = -1000;
  private active = false;
  private canvas: HTMLCanvasElement;
  private onPointerLockChangeCb?: (locked: boolean) => void;

  constructor(canvas: HTMLCanvasElement, onPointerLockChange?: (locked: boolean) => void) {
    this.canvas = canvas;
    this.onPointerLockChangeCb = onPointerLockChange;
    this.bind();
  }
  public setBindings(bindings: Keybindings) {
    this.bindings = sanitizeBindings(bindings);
    this.clearInputs();
  }
  public setActive(active: boolean) {
    this.active = active;
    this.clearInputs();
  }
  private clearInputs() {
    this.keys.clear();
    this.mouseButtons.clear();
    this.justPressed.clear();
    this.mouseJustPressed.clear();
    this.touchSources.clear();
    this.axes.clear();
    this.lookDeltaX = this.lookDeltaY = this.wheelDelta = 0;
    this.isDraggingFallback = false;
  }
  public clearTouch() {
    this.touchSources.clear();
    this.axes.clear();
    this.justPressed.clear();
    this.mouseJustPressed.clear();
    this.lookDeltaX = this.lookDeltaY = 0;
  }
  public requestPointerLock() {
    if (window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 && performance.now() - this.lastTouch < 1000) return;
    try {
      const result = this.canvas.requestPointerLock?.();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch { /* Drag-to-look remains available in restricted embeds. */ }
  }
  public exitPointerLock() {
    try { if (document.pointerLockElement) document.exitPointerLock?.(); } catch { /* No lock to release. */ }
  }
  private pressed(code: string): boolean {
    if (code.startsWith('Mouse')) {
      const button = Number(code.slice(5));
      if (this.mouseButtons.has(button)) return true;
    } else if (this.keys.has(code)) return true;
    for (const held of this.touchSources.values()) if (held === code) return true;
    return false;
  }
  public isActionDown(action: GameAction) { return this.pressed(this.bindings[action]); }
  public consumeAction(action: GameAction) {
    const code = this.bindings[action];
    if (code.startsWith('Mouse')) {
      const button = Number(code.slice(5));
      if (this.mouseJustPressed.has(button)) { this.mouseJustPressed.delete(button); return true; }
    }
    if (this.justPressed.has(code)) { this.justPressed.delete(code); return true; }
    return false;
  }
  public movement() {
    let x = Number(this.isActionDown('right')) - Number(this.isActionDown('left'));
    let y = Number(this.isActionDown('forward')) - Number(this.isActionDown('back'));
    for (const axis of this.axes.values()) { x += axis.x; y += axis.y; }
    const length = Math.hypot(x, y);
    if (length > 1) { x /= length; y /= length; }
    return { forward: y, right: x };
  }
  public setTouchAxis(x: number, y: number, pointerId: number) {
    if (!this.active) return;
    this.axes.set(`stick:${pointerId}`, { x, y });
  }
  public releaseTouchAxis(pointerId: number) { this.axes.delete(`stick:${pointerId}`); }
  public touchAction(action: GameAction, down: boolean, pointerId: number) {
    if (!this.active) return;
    const source = `touch:${pointerId}:${action}`;
    const code = this.bindings[action];
    if (down) {
      if (!this.pressed(code)) {
        if (code.startsWith('Mouse')) this.mouseJustPressed.add(Number(code.slice(5)));
        else this.justPressed.add(code);
      }
      this.touchSources.set(source, code);
    } else this.touchSources.delete(source);
  }
  public requestPause() { if (this.active) this.justPressed.add('Escape'); }
  public touchLook(dx: number, dy: number) {
    if (!this.active) return;
    this.lastTouch = performance.now();
    this.lookDeltaX += Math.max(-180, Math.min(180, dx)) * 1.63;
    this.lookDeltaY += Math.max(-180, Math.min(180, dy)) * 1.63;
  }
  public isDown(code: string) { return this.keys.has(code); }
  public consumePress(code: string) {
    const found = this.justPressed.has(code);
    this.justPressed.delete(code);
    return found;
  }
  public consumeLookDelta() {
    const dx = this.lookDeltaX, dy = this.lookDeltaY;
    this.lookDeltaX = this.lookDeltaY = 0;
    return { dx, dy };
  }
  public consumeWheel() { const value = this.wheelDelta; this.wheelDelta = 0; return value; }
  public endFrame() { this.justPressed.clear(); this.mouseJustPressed.clear(); }

  private handleKeyDown = (event: KeyboardEvent) => {
    if (!this.active || event.repeat || event.metaKey || event.altKey && !Object.values(this.bindings).includes('AltLeft')) return;
    const code = normalizeBinding(event.code);
    if (Object.values(this.bindings).includes(code) || code.startsWith('Arrow') || code === 'Escape') event.preventDefault();
    if (!this.keys.has(code)) this.justPressed.add(code);
    this.keys.add(code);
  };
  private handleKeyUp = (event: KeyboardEvent) => { this.keys.delete(normalizeBinding(event.code)); };
  private handleMouseMove = (event: MouseEvent) => {
    if (!this.active || performance.now() - this.lastTouch < 650 && !this.pointerLocked) return;
    if (this.pointerLocked) {
      this.lookDeltaX += Math.max(-250, Math.min(250, event.movementX || 0));
      this.lookDeltaY += Math.max(-250, Math.min(250, event.movementY || 0));
    } else if (this.isDraggingFallback) {
      this.lookDeltaX += (event.clientX - this.lastMouseX) * 1.6;
      this.lookDeltaY += (event.clientY - this.lastMouseY) * 1.6;
      this.lastMouseX = event.clientX;
      this.lastMouseY = event.clientY;
    }
  };
  private handleMouseDown = (event: MouseEvent) => {
    if (!this.active || performance.now() - this.lastTouch < 700 || (event as MouseEvent & { sourceCapabilities?: { firesTouchEvents?: boolean } }).sourceCapabilities?.firesTouchEvents) return;
    if (event.target !== this.canvas && !this.pointerLocked) return;
    if (!this.pointerLocked) {
      this.requestPointerLock();
      this.isDraggingFallback = true;
      this.lastMouseX = event.clientX;
      this.lastMouseY = event.clientY;
    }
    if (!this.mouseButtons.has(event.button)) this.mouseJustPressed.add(event.button);
    this.mouseButtons.add(event.button);
  };
  private handleMouseUp = (event: MouseEvent) => {
    this.mouseButtons.delete(event.button);
    if (!this.mouseButtons.size) this.isDraggingFallback = false;
  };
  private handleWheel = (event: WheelEvent) => {
    if (!this.active) return;
    event.preventDefault();
    this.wheelDelta += Math.sign(event.deltaY);
  };
  private handleContextMenu = (event: MouseEvent) => { if (this.active) event.preventDefault(); };
  private handlePointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.canvas;
    if (this.pointerLocked) this.isDraggingFallback = false;
    this.onPointerLockChangeCb?.(this.pointerLocked);
  };
  private handlePointerDown = (event: PointerEvent) => {
    if (event.pointerType === 'touch') this.lastTouch = performance.now();
  };
  private handleBlur = () => { this.clearInputs(); };
  private bind() {
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('pointerdown', this.handlePointerDown, { capture: true, passive: true });
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    window.addEventListener('blur', this.handleBlur);
  }
  public dispose() {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('pointerdown', this.handlePointerDown, true);
    this.canvas.removeEventListener('wheel', this.handleWheel);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    window.removeEventListener('blur', this.handleBlur);
    this.clearInputs();
  }
}
