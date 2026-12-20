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
  Heavy: 32,
} as const;

export type InputFrame = number;

export const has = (input: InputFrame, button: number): boolean => (input & button) !== 0;
