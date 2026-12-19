/**
 * Unified input for desktop (keyboard + mouse with Pointer Lock) and touch
 * (virtual joystick + look drag + action buttons).
 *
 * Gameplay reads continuous state through getMove()/consumeLook()/isSprinting()
 * and edge-triggered actions through consume(action). UI-level actions are also
 * broadcast on the EventBus as 'input:action' plus 'input:*' lifecycle events.
 */
export class InputManager {
  constructor(canvas, bus) {
    this.canvas = canvas;
    this.bus = bus;

    this.active = false;
    this.keys = new Set();
    this.pressed = new Set();
    this.joystick = { x: 0, y: 0 };
    this.lookDelta = { x: 0, y: 0 };
    this.interactHeld = false;
    this.mouseInteractHeld = false;
    this.jumpHeld = false;

    this.pointerLocked = false;
    this.lockFailed = false;
    this.dragLook = false;

    this.hasTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.matchMedia('(any-pointer: coarse)').matches;
    this.primaryMouse = window.matchMedia('(pointer: fine) and (hover: hover)');
    this.primaryMouse.addEventListener?.('change', () => {
      if (this.touchMode === 'auto') this._applyTouchMode(false);
    });
    this.touchMode = 'auto';
    this.touchUI = false;

    this._bindEvents();

    // Apply auto-detection immediately (no event on first pass).
    this._applyTouchMode(true);
  }

  _bindEvents() {
    const keyCode = event => {
      if (event.code === 'KeyE' || event.key?.toLowerCase() === 'e' || event.keyCode === 69) return 'KeyE';
      return event.code || '';
    };
    this._onKeyDown = (event) => {
      if (!this.active || event.isComposing || event.ctrlKey || event.metaKey || event.altKey ||
          event.target?.closest?.('input,textarea,select,[contenteditable=true]')) return;
      const code = keyCode(event);
      if (code === 'KeyE') {
        event.preventDefault();
        const alreadyHeld = this.keys.has(code);
        this.keys.add(code); // Repeats may restore a hold after a focus reset, without re-firing one-shot actions.
        if (!alreadyHeld && !event.repeat) this.trigger('interact');
        return;
      }
      if (code === 'Space' || code === 'Tab' || code === 'Escape' || code.startsWith('Arrow')) event.preventDefault();
      if (event.repeat) return;

      this.keys.add(code);

      switch (code) {
        case 'Space':
          this.jumpHeld = true;
          this.trigger('jump');
          break;
        case 'KeyF':
          this.trigger('deconstruct');
          break;
        case 'KeyR':
          this.trigger('rotate');
          break;
        case 'KeyB':
          this.trigger('build');
          break;
        case 'Tab':
        case 'KeyI':
          this.trigger('inventory');
          break;
        case 'Escape':
          this.trigger('escape');
          break;
        default:
          if (/^Digit[1-5]$/.test(code)) this.trigger(`slot${code.slice(5)}`);
      }
    };

    this._onKeyUp = (event) => {
      const code = keyCode(event);
      this.keys.delete(code);
      if (code === 'Space') this.jumpHeld = false;
    };

    this._onBlur = () => this.resetState();

    this._onMouseMove = (event) => {
      if (!this.active) return;
      if (this.pointerLocked || this.dragLook) {
        this.lookDelta.x += event.movementX || 0;
        this.lookDelta.y += event.movementY || 0;
      }
    };

    this._onMouseDown = (event) => {
      if (event.button !== 0 || this.touchUI || !this.active) return;
      event.preventDefault();
      this.mouseInteractHeld = true;
      if (!this.pointerLocked) {
        this.dragLook = true;
        this.bus.emit('input:canvasclick');
      }
      this.trigger('interact');
    };

    this._onMouseUp = (event) => {
      if (event.button !== 0) return;
      this.dragLook = false;
      this.mouseInteractHeld = false;
    };

    this._onLockChange = () => {
      const locked = document.pointerLockElement === this.canvas;
      const wasLocked = this.pointerLocked;

      if (locked) {
        this.pointerLocked = true;
        this.lockFailed = false;
        this.bus.emit('input:lockchange', true);
      } else {
        this.pointerLocked = false;
        this.dragLook = false;
        this.mouseInteractHeld = false;
        if (wasLocked) {
          this.bus.emit('input:lockchange', false);
          this.bus.emit('input:pointerlocklost');
        }
      }
    };

    this._onLockError = () => {
      if (this.lockFailed) return;
      this.lockFailed = true;
      this.bus.emit('input:pointerlockerror');
    };

    window.addEventListener('keydown', this._onKeyDown, true);
    window.addEventListener('keyup', this._onKeyUp, true);
    window.addEventListener('blur', this._onBlur);
    window.addEventListener('mouseup', this._onMouseUp, true);
    window.addEventListener('pointerdown', event => {
      if (event.pointerType !== 'touch' || this.hasTouch) return;
      this.hasTouch = true;
      if (this.touchMode === 'auto') this._applyTouchMode(false);
    }, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this._onBlur(); });
    document.addEventListener('mousemove', this._onMouseMove);
    document.addEventListener('pointerlockchange', this._onLockChange);
    document.addEventListener('pointerlockerror', this._onLockError);
    this.canvas.addEventListener('mousedown', this._onMouseDown);
    this.canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  // ---------------------------------------------------------------- state ---

  /** Enable or disable gameplay input. Disabling clears held keys and queued actions. */
  setActive(active) {
    this.active = active;
    this.resetState();
  }

  /** Clear transient input so nothing \"sticks\" across pause/resume. */
  resetState() {
    this.keys.clear();
    this.pressed.clear();
    this.joystick.x = 0;
    this.joystick.y = 0;
    this.lookDelta.x = 0;
    this.lookDelta.y = 0;
    this.dragLook = false;
    this.interactHeld = false;
    this.mouseInteractHeld = false;
    this.jumpHeld = false;
  }

  setInteractHeld(held) {
    this.interactHeld = Boolean(held);
  }

  isInteractHeld() {
    return this.active && (this.keys.has('KeyE') || this.interactHeld || this.mouseInteractHeld);
  }

  setJumpHeld(held) {
    this.jumpHeld = Boolean(held);
  }

  isJumpHeld() {
    return this.active && this.jumpHeld;
  }

  /** Queue an action from a key or button. */
  trigger(action) {
    this.pressed.add(action);
    this.bus.emit('input:action', action);
  }

  /** Returns true once per queued action. */
  consume(action) {
    if (!this.pressed.has(action)) return false;
    this.pressed.delete(action);
    return true;
  }

  /**
   * Combined keyboard + joystick movement. x = right, y = forward, length <= 1.
   * @param {{x:number, y:number}} out
   */
  getMove(out) {
    const keys = this.keys;
    let x =
      (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) -
      (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) +
      this.joystick.x;
    let y =
      (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) -
      (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) +
      this.joystick.y;

    const length = Math.hypot(x, y);
    if (length > 1) {
      x /= length;
      y /= length;
    }
    out.x = x;
    out.y = y;
    return out;
  }

  isSprinting() {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }

  isKeyDown(code) {
    return this.keys.has(code);
  }

  /** Read and clear accumulated look movement in pixels. */
  consumeLook(out) {
    out.x = this.lookDelta.x;
    out.y = this.lookDelta.y;
    this.lookDelta.x = 0;
    this.lookDelta.y = 0;
    return out;
  }

  // ---------------------------------------------------------------- touch ---

  setJoystick(x, y) {
    this.joystick.x = x;
    this.joystick.y = y;
  }

  addLookDelta(dx, dy) {
    if (!this.active) return;
    this.lookDelta.x += dx;
    this.lookDelta.y += dy;
  }

  /** 'auto' follows device touch support; 'on'/'off' force the touch layout. */
  setTouchMode(mode) {
    if (mode !== 'auto' && mode !== 'on' && mode !== 'off') return;
    this.touchMode = mode;
    this._applyTouchMode(false);
  }

  _applyTouchMode(silent) {
    const touchUI = this.touchMode === 'on' || (this.touchMode === 'auto' && this.hasTouch && !this.primaryMouse.matches);
    this.touchUI = touchUI;
    document.body.classList.toggle('show-touch', touchUI);
    if (touchUI) this.exitPointerLock();
    if (!silent) this.bus.emit('input:touchmode', { mode: this.touchMode, touchUI });
  }

  // --------------------------------------------------------- pointer lock ---

  requestPointerLock() {
    if (this.touchUI) return false;
    if (typeof this.canvas.requestPointerLock !== 'function') {
      this._onLockError();
      return false;
    }
    try {
      const result = this.canvas.requestPointerLock();
      if (result && typeof result.catch === 'function') {
        result.catch(this._onLockError);
      }
      return true;
    } catch {
      this._onLockError();
      return false;
    }
  }

  exitPointerLock() {
    if (document.pointerLockElement === this.canvas && typeof document.exitPointerLock === 'function') {
      document.exitPointerLock();
    }
  }
}
