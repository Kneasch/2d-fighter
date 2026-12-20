// Drawing operations on a frame. Coordinates start at the top-left (0, 0); x grows right, y grows down.
// Colours are palette characters. Every op is a plain JSON object, so agents can pass a list of them.
import { EMPTY } from './sprite.mjs';

export const OPS_HELP = `
  {"op":"pixel","x":3,"y":4,"c":"r"}                        set one pixel
  {"op":"pixels","c":"r","points":[[3,4],[5,6]]}            set several pixels
  {"op":"line","x1":0,"y1":0,"x2":7,"y2":7,"c":"r"}         straight line
  {"op":"rect","x":1,"y":1,"w":6,"h":4,"c":"r","fill":true} rectangle ("fill":false = border only)
  {"op":"ellipse","cx":8,"cy":8,"rx":4,"ry":3,"c":"r","fill":true}
  {"op":"fill","x":3,"y":4,"c":"r"}                         flood fill from a point
  {"op":"rows","x":2,"y":5,"rows":["oro","r r"]}            stamp literal rows (space = leave unchanged)
  {"op":"replace","from":"r","to":"b"}                      swap one palette character for another
  {"op":"erase","x":0,"y":0,"w":4,"h":4}                    clear a rectangle
  {"op":"shift","dx":1,"dy":-2}                             move everything (pixels pushed off the canvas are lost)
  {"op":"flip","axis":"x"}                                  mirror ("x" = left/right, "y" = up/down)
  {"op":"outline","c":"o"}                                  outline the shape with a colour
  {"op":"paste","frame":"idle_0","sx":0,"sy":0,"w":8,"h":8,"x":4,"y":4}   copy a region from another frame`;

export function applyOps(sprite, rows, ops) {
  const [w, h] = sprite.size;
  let grid = rows.map((r) => [...r]);
  const color = (c, op) => {
    if (!(c in sprite.palette)) throw new Error(`op "${op}": "${c}" is not in the palette (${Object.keys(sprite.palette).join(' ')})`);
    return c;
  };
  const set = (x, y, c) => {
    x = Math.round(x); y = Math.round(y);
    if (x >= 0 && y >= 0 && x < w && y < h) grid[y][x] = c;
  };
  const need = (op, ...keys) => {
    for (const k of keys) if (op[k] === undefined) throw new Error(`op "${op.op}" needs "${k}"`);
  };

  for (const op of ops) {
    switch (op.op) {
      case 'pixel':
        need(op, 'x', 'y', 'c');
        set(op.x, op.y, color(op.c, op.op));
        break;
      case 'pixels':
        need(op, 'points', 'c');
        for (const [x, y] of op.points) set(x, y, color(op.c, op.op));
        break;
      case 'line': {
        need(op, 'x1', 'y1', 'x2', 'y2', 'c');
        const steps = Math.max(Math.abs(op.x2 - op.x1), Math.abs(op.y2 - op.y1), 1);
        for (let i = 0; i <= steps; i++) {
          set(op.x1 + ((op.x2 - op.x1) * i) / steps, op.y1 + ((op.y2 - op.y1) * i) / steps, color(op.c, op.op));
        }
        break;
      }
      case 'rect':
      case 'erase': {
        need(op, 'x', 'y', 'w', 'h');
        const c = op.op === 'erase' ? EMPTY : color(op.c, op.op);
        for (let y = op.y; y < op.y + op.h; y++) {
          for (let x = op.x; x < op.x + op.w; x++) {
            const border = x === op.x || y === op.y || x === op.x + op.w - 1 || y === op.y + op.h - 1;
            if (op.fill !== false || border) set(x, y, c);
          }
        }
        break;
      }
      case 'ellipse': {
        need(op, 'cx', 'cy', 'rx', 'ry', 'c');
        const inside = (x, y) => ((x - op.cx) / (op.rx + 0.5)) ** 2 + ((y - op.cy) / (op.ry + 0.5)) ** 2 <= 1;
        for (let y = Math.floor(op.cy - op.ry); y <= Math.ceil(op.cy + op.ry); y++) {
          for (let x = Math.floor(op.cx - op.rx); x <= Math.ceil(op.cx + op.rx); x++) {
            if (!inside(x, y)) continue;
            const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
            if (op.fill !== false || edge) set(x, y, color(op.c, op.op));
          }
        }
        break;
      }
      case 'fill': {
        need(op, 'x', 'y', 'c');
        const target = grid[op.y]?.[op.x];
        const c = color(op.c, op.op);
        if (target === undefined || target === c) break;
        const stack = [[op.x, op.y]];
        while (stack.length) {
          const [x, y] = stack.pop();
          if (grid[y]?.[x] !== target) continue;
          grid[y][x] = c;
          stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
        }
        break;
      }
      case 'rows':
        need(op, 'rows');
        op.rows.forEach((row, j) => [...row].forEach((c, i) => {
          if (c !== ' ') set((op.x ?? 0) + i, (op.y ?? 0) + j, color(c, op.op));
        }));
        break;
      case 'replace':
        need(op, 'from', 'to');
        color(op.from, op.op);
        color(op.to, op.op);
        grid = grid.map((r) => r.map((c) => (c === op.from ? op.to : c)));
        break;
      case 'shift': {
        const dx = op.dx ?? 0, dy = op.dy ?? 0;
        const next = grid.map((r) => r.map(() => EMPTY));
        grid.forEach((r, y) => r.forEach((c, x) => {
          if (c !== EMPTY && next[y + dy]?.[x + dx] !== undefined) next[y + dy][x + dx] = c;
        }));
        grid = next;
        break;
      }
      case 'flip':
        if (op.axis === 'y') grid.reverse();
        else if (op.axis === 'x' || op.axis === undefined) grid.forEach((r) => r.reverse());
        else throw new Error(`op "flip": axis must be "x" or "y"`);
        break;
      case 'outline': {
        const c = color(op.c ?? 'o', op.op);
        const src = grid.map((r) => [...r]);
        src.forEach((r, y) => r.forEach((v, x) => {
          if (v !== EMPTY) return;
          const near = [src[y][x - 1], src[y][x + 1], src[y - 1]?.[x], src[y + 1]?.[x]];
          if (near.some((n) => n !== undefined && n !== EMPTY)) grid[y][x] = c;
        }));
        break;
      }
      case 'paste': {
        need(op, 'frame');
        const from = sprite.frames[op.frame];
        if (!from) throw new Error(`op "paste": unknown frame "${op.frame}"`);
        const { sx = 0, sy = 0, w: pw = w, h: ph = h, x: dx = sx, y: dy = sy } = op;
        for (let y = 0; y < ph; y++) {
          for (let x = 0; x < pw; x++) {
            const c = from.rows[sy + y]?.[sx + x];
            if (c !== undefined && c !== EMPTY) set(dx + x, dy + y, c);
          }
        }
        break;
      }
      default:
        throw new Error(`unknown op "${op.op}". Available ops:${OPS_HELP}`);
    }
  }
  return grid.map((r) => r.join(''));
}
