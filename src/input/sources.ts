import { Button, type InputFrame } from '../sim/input';

/** Anything that can be polled once per tick for a player's input. */
export type InputSource = () => InputFrame;

/** Merge several devices into one player (e.g. keyboard + gamepad + touch). */
export const combine = (...sources: InputSource[]): InputSource => () =>
  sources.reduce((bits, source) => bits | source(), 0);

// --- Keyboard ---------------------------------------------------------------

const keysDown = new Set<string>();
const downAt = new Map<string, number>();
/** Input is polled once per tick, so a very quick tap is kept down long enough to be seen. */
const MIN_HOLD_MS = 34;

window.addEventListener('keydown', (e) => {
  if (!e.repeat) downAt.set(e.code, performance.now());
  keysDown.add(e.code);
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
});
window.addEventListener('keyup', (e) => {
  const pressedAt = downAt.get(e.code) ?? 0;
  const remaining = MIN_HOLD_MS - (performance.now() - pressedAt);
  if (remaining <= 0) keysDown.delete(e.code);
  else
    setTimeout(() => {
      // Skip if the key was pressed again in the meantime.
      if (downAt.get(e.code) === pressedAt) keysDown.delete(e.code);
    }, remaining);
});
window.addEventListener('blur', () => keysDown.clear());

export const isKeyDown = (code: string): boolean => keysDown.has(code);

/** Maps KeyboardEvent.code values (layout-independent) to buttons. */
export type KeyMap = Record<string, number>;

export const P1_KEYS: KeyMap = {
  KeyA: Button.Left,
  KeyD: Button.Right,
  KeyW: Button.Up,
  KeyS: Button.Down,
  KeyN: Button.Light,
  KeyJ: Button.Medium,
  KeyI: Button.Heavy,
  KeyO: Button.Dash,
};

/** Not reachable from the menu for now (2-player is hidden); no medium or dash keys yet. */
export const P2_KEYS: KeyMap = {
  ArrowLeft: Button.Left,
  ArrowRight: Button.Right,
  ArrowUp: Button.Up,
  ArrowDown: Button.Down,
  KeyK: Button.Light,
  KeyL: Button.Heavy,
};

export const keyboard = (map: KeyMap): InputSource => () => {
  let bits = 0;
  for (const code in map) if (keysDown.has(code)) bits |= map[code];
  return bits;
};

// --- Gamepad (standard mapping) ---------------------------------------------

const DEADZONE = 0.4;

function pad(index: number): Gamepad | null {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  return pads[index] ?? null;
}

export const gamepad = (index: number): InputSource => () => {
  const p = pad(index);
  if (!p) return 0;
  const down = (i: number) => p.buttons[i]?.pressed === true;
  const x = p.axes[0] ?? 0;
  const y = p.axes[1] ?? 0;
  let bits = 0;
  if (down(14) || x < -DEADZONE) bits |= Button.Left;
  if (down(15) || x > DEADZONE) bits |= Button.Right;
  if (down(12) || y < -DEADZONE) bits |= Button.Up;
  if (down(13) || y > DEADZONE) bits |= Button.Down;
  if (down(2)) bits |= Button.Light; // X
  if (down(3)) bits |= Button.Medium; // Y
  if (down(1)) bits |= Button.Heavy; // B
  if (down(0) || down(5)) bits |= Button.Dash; // A / RB
  return bits;
};

// --- Touch (the on-screen buttons in index.html) ----------------------------

const TOUCH_BUTTONS: Record<string, number> = {
  left: Button.Left,
  right: Button.Right,
  up: Button.Up,
  down: Button.Down,
  light: Button.Light,
  medium: Button.Medium,
  heavy: Button.Heavy,
  dash: Button.Dash,
};

let touchBits = 0;
let touchPause = false;

export function initTouch(root: HTMLElement): void {
  const show = () => (root.hidden = false);
  if (window.matchMedia('(pointer: coarse)').matches) show();
  window.addEventListener('touchstart', show, { once: true, passive: true });

  root.querySelectorAll<HTMLElement>('[data-key]').forEach((el) => {
    const key = el.dataset.key!;
    const set = (on: boolean) => (e: Event) => {
      e.preventDefault();
      el.classList.toggle('active', on);
      if (key === 'pause') touchPause = on;
      else touchBits = on ? touchBits | TOUCH_BUTTONS[key] : touchBits & ~TOUCH_BUTTONS[key];
    };
    el.addEventListener('pointerdown', set(true));
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(type, set(false));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  });
}

export const touch: InputSource = () => touchBits;

// --- Pause / confirm (not part of the simulation) ---------------------------

/** True while any device is holding its pause button. */
export function pauseHeld(): boolean {
  return (
    touchPause ||
    keysDown.has('Escape') ||
    keysDown.has('KeyP') ||
    pad(0)?.buttons[9]?.pressed === true ||
    pad(1)?.buttons[9]?.pressed === true
  );
}
