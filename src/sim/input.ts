/**
 * One frame of input for one player, packed into a bitmask.
 * Keyboard, gamepad, touch, AI (and later, a network peer) all produce this same number.
 */
export const Button = {
  Left: 1,
  Right: 2,
  Up: 4,
  Down: 8,
  Light: 16,
  Medium: 32,
  Heavy: 64,
  /** Forward dash (on the ground or once per jump); held with back, a short bubble shield instead. */
  Dash: 128,
} as const;

export type InputFrame = number;

export const has = (input: InputFrame, button: number): boolean => (input & button) !== 0;
