import { STAGE_HEIGHT, STAGE_WIDTH } from '../sim/config';

/**
 * Pixels per stage unit. The sim never sees this; raise it for sharper art and text.
 * The canvas is this many times the stage size and is then scaled to fit the screen,
 * so it should be large enough that the browser mostly scales it down, not up.
 */
export const SCALE = 4;
export const VIEW_WIDTH = STAGE_WIDTH * SCALE;
export const VIEW_HEIGHT = STAGE_HEIGHT * SCALE;

/** Text style; `size` is in stage units so text keeps its proportions whatever SCALE is. */
export const textStyle = (size: number) => ({
  fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  fontSize: `${Math.round(size * SCALE)}px`,
  fontStyle: 'bold',
  color: '#ffffff',
});
