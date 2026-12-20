import { STAGE_HEIGHT, STAGE_WIDTH } from '../sim/config';

/** Pixels per stage unit. The sim never sees this; raise it for sharper art. */
export const SCALE = 2;
export const VIEW_WIDTH = STAGE_WIDTH * SCALE;
export const VIEW_HEIGHT = STAGE_HEIGHT * SCALE;

export const textStyle = (size: number) => ({
  fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  fontSize: `${size}px`,
  fontStyle: 'bold',
  color: '#ffffff',
});
