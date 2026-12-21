const isSprintShift = code => code === 'ShiftLeft' || code === 'ShiftRight';
const MOUSE_DRAG_THRESHOLD = 4; // CSS pixels; smaller movements are click jitter.

/**
 * Unified input for desktop (keyboard + mouse with Pointer Lock) and touch
 * (virtual joystick + look drag + action buttons).
 *
 * Gameplay reads continuous state through getMove()/consumeLook()/isSprinting()
 * and edge-triggered actions through consume(action). UI-level actions are also
 * broadcast on the EventBus as 'input:action' plus 'input:*' lifecycle events.
 */
export class InputManager {
  constructor(canvas, bus, { nativeHudTab = () => false, nativeSupplySpace = () => false, canUseSprintToggle = () => false } = {}) {
    this.canvas = canvas;
    this.bus = bus;
    this.nativeHudTab = nativeHudTab;
    this.nativeSupplySpace = nativeSupplySpace;
    this.canUseSprintToggle = canUseSprintToggle;
    this.sprintToggle = false;
    this.sprintLatched = false;
    this.sprintTap = null;
    this.pointerSinceTab = false;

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
    this.mouseGesture = null;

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
      const code = keyCode(event);
      // A Shift chord such as Shift+Tab is not a standalone sprint tap.
      if (this.sprintTap && code !== this.sprintTap && !event.repeat) this.sprintTap = null;
      if (!this.active || event.isComposing || event.ctrlKey || event.metaKey || event.altKey ||
          event.target?.closest?.('input,textarea,select,[contenteditable=true]')) return;
      if (code === 'Tab') {
        this.pointerSinceTab = false;
        if (this.touchUI && this.nativeHudTab(event.target)) return;
      }
      if (code === 'Space' && !this.pointerLocked && !this.pointerSinceTab && this.nativeSupplySpace(event.target)) {
        if (event.repeat) event.preventDefault();
        return;
      }
      if (code === 'KeyE') {
        event.preventDefault();
        const alreadyHeld = this.keys.has(code);
        this.keys.add(code); // Repeats may restore a hold after a focus reset, without re-firing one-shot actions.
        if (!alreadyHeld && !event.repeat) this.trigger('interact');
        return;
      }
      if (code === 'Space' || code === 'Tab' || code === 'Escape' || code.startsWith('Arrow')) event.preventDefault();
      if (event.repeat) return;
      if (isSprintShift(code) && this.sprintToggle && this.canUseSprintToggle() &&
          !this.keys.has('ShiftLeft') && !this.keys.has('ShiftRight')) this.sprintTap = code;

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
      if (this.sprintTap === code) {
        this.sprintTap = null;
        if (this.active && this.sprintToggle && this.canUseSprintToggle()) this.sprintLatched = !this.sprintLatched;
      }
      if (code === 'Space') this.jumpHeld = false;
    };

    this._onBlur = () => this.resetState();

    this._onMouseMove = (event) => {
      const gesture = this.mouseGesture;
      if (!this.active || this.touchUI || (!this.pointerLocked && !gesture)) return;
      let dx = this.pointerLocked ? event.movementX || 0 : event.clientX - gesture.x;
      let dy = this.pointerLocked ? event.movementY || 0 : event.clientY - gesture.y;
      if (gesture) {
        gesture.x = event.clientX;
        gesture.y = event.clientY;
        if (!gesture.dragging) {
          gesture.dx += dx;
          gesture.dy += dy;
          if (Math.hypot(gesture.dx, gesture.dy) < MOUSE_DRAG_THRESHOLD) return;
          gesture.dragging = true;
          this.mouseInteractHeld = false;
          dx = gesture.dx;
          dy = gesture.dy;
        }
      }
      this.lookDelta.x += dx;
      this.lookDelta.y += dy;
    };

    this._onMouseDown = (event) => {
      if (event.button !== 0 || this.touchUI || !this.active) return;
      event.preventDefault();
      this.mouseInteractHeld = true;
      if (this.pointerLocked) {
        this.trigger('interact');
        return;
      }
      // A stationary hold can still mine, but a one-shot action waits until release.
      this.mouseGesture = { x: event.clientX, y: event.clientY, dx: 0, dy: 0, dragging: false };
      this.bus.emit('input:canvasclick');
    };

    this._onMouseUp = (event) => {
      if (event.button !== 0) return;
      const gesture = this.mouseGesture;
      this.mouseGesture = null;
      this.mouseInteractHeld = false;
      if (gesture && !gesture.dragging && this.active && !this.touchUI && event.target === this.canvas) {
        this.trigger('interact');
      }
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
        this.mouseGesture = null;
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
      // A pointer gesture can leave a supply focused, even if the HUD replaces its button.
      this.pointerSinceTab = true;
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
    this.sprintLatched = false;
    this.sprintTap = null;
    this.keys.clear();
    this.pressed.clear();
    this.joystick.x = 0;
    this.joystick.y = 0;
    this.lookDelta.x = 0;
    this.lookDelta.y = 0;
    this.mouseGesture = null;
    this.interactHeld = false;
    this.mouseInteractHeld = false;
    this.jumpHeld = false;
    this.bus.emit('input:reset');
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

  setSprintToggle(enabled) {
    if (this.sprintToggle === enabled) return;
    this.sprintToggle = enabled;
    this.sprintLatched = false;
    this.sprintTap = null;
  }

  isSprinting() {
    return this.sprintToggle && this.canUseSprintToggle() ? this.sprintLatched
      : this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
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
    if (touchUI) {
      this.mouseGesture = null;
      this.mouseInteractHeld = false;
      this.exitPointerLock();
    }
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
