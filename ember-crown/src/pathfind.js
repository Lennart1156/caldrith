// Grid A* pathfinding with reusable buffers. cost[i] === 0 means impassable.
// gates[i] is 0 for normal tiles or ownerId+1 for gate tiles (only that owner may pass).
import { Heap } from './util.js';

const DIRS = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, 1.41421356], [1, -1, 1.41421356], [-1, 1, 1.41421356], [-1, -1, 1.41421356],
];

export class Pathfinder {
  constructor(w, h) {
    this.w = w; this.h = h;
    const n = w * h;
    this.g = new Float32Array(n);
    this.f = new Float32Array(n);
    this.came = new Int32Array(n);
    this.state = new Uint32Array(n);   // generation when a node was discovered (open)
    this.closed = new Uint32Array(n);  // generation when a node was expanded (closed)
    this.stamp = 0;
    this.heap = new Heap();
  }

  passable(cost, gates, pid, i) {
    if (cost[i] <= 0) return false;
    const gt = gates[i];
    return !(gt && gt !== pid + 1);
  }

  nearestPassable(cost, gates, pid, tx, ty, maxR = 8) {
    const w = this.w, h = this.h;
    if (tx < 0 || ty < 0 || tx >= w || ty >= h) return null;
    if (this.passable(cost, gates, pid, ty * w + tx)) return { x: tx, y: ty };
    let best = null, bestD = 1e9;
    for (let r = 1; r <= maxR; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = tx + dx, y = ty + dy;
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        if (!this.passable(cost, gates, pid, y * w + x)) continue;
        const d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = { x, y }; }
      }
      if (best) return best;
    }
    return null;
  }

  // Returns an array of tile indices from start to goal, or null.
  // hScale is the smallest edge cost in the grid (cost per tile), used to keep the heuristic admissible.
  find(cost, gates, pid, sx, sy, gx, gy, maxNodes = 9000, hScale = 1) {
    const w = this.w, h = this.h;
    if (sx < 0 || sy < 0 || sx >= w || sy >= h || gx < 0 || gy < 0 || gx >= w || gy >= h) return null;
    const start = sy * w + sx, goal = gy * w + gx;
    if (!this.passable(cost, gates, pid, goal)) return null;
    if (start === goal) return [goal];
    if (!this.passable(cost, gates, pid, start)) {
      // Caller should normally fix this; bail out safely.
      return null;
    }
    const st = ++this.stamp;
    if (st > 1000000000) { this.state.fill(0); this.closed.fill(0); this.stamp = 1; }
    const state = this.state, closed = this.closed, g = this.g, f = this.f, came = this.came, heap = this.heap;
    heap.clear();
    g[start] = 0;
    const hs = hScale > 0 ? hScale : 1;
    const hx = (x, y) => {
      const dx = Math.abs(x - gx), dy = Math.abs(y - gy);
      return ((dx + dy) + (1.41421356 - 2) * Math.min(dx, dy)) * hs;
    };
    f[start] = hx(sx, sy);
    state[start] = st;
    came[start] = -1;
    heap.push(f[start], start);
    let expanded = 0, found = false;
    while (heap.size > 0) {
      const top = heap.pop();
      const cur = top.v;
      if (closed[cur] === st) continue;
      closed[cur] = st;
      if (cur === goal) { found = true; break; }
      if (++expanded > maxNodes) break;
      const x = cur % w, y = (cur / w) | 0;
      for (let d = 0; d < 8; d++) {
        const dir = DIRS[d];
        const nx = x + dir[0], ny = y + dir[1];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const ni = ny * w + nx;
        if (cost[ni] <= 0) continue;
        const gt = gates[ni];
        if (gt && gt !== pid + 1) continue;
        if (d >= 4) {
          // no corner cutting
          const o1 = y * w + nx, o2 = ny * w + x;
          if (cost[o1] <= 0 || cost[o2] <= 0) continue;
          const g1 = gates[o1], g2 = gates[o2];
          if ((g1 && g1 !== pid + 1) || (g2 && g2 !== pid + 1)) continue;
        }
        if (closed[ni] === st) continue;
        const ng = g[cur] + cost[ni] * dir[2];
        if (state[ni] === st && ng >= g[ni]) continue;
        state[ni] = st;
        g[ni] = ng;
        f[ni] = ng + hx(nx, ny) * 1.001;
        came[ni] = cur;
        heap.push(f[ni], ni);
      }
    }
    if (!found) return null;
    const path = [];
    let c = goal, guard = 0;
    while (c !== -1 && guard++ < 40000) {
      path.push(c);
      if (c === start) break;
      c = came[c];
    }
    path.reverse();
    return path[0] === start ? path : null;
  }

  // Nearest passable tile to (tx,ty) that is actually reachable from (sx,sy) for pid.
  // Used as a fallback when the geometric nearest tile sits in an isolated pocket.
  reachableGoal(cost, gates, pid, sx, sy, tx, ty) {
    const w = this.w, h = this.h;
    if (sx < 0 || sy < 0 || sx >= w || sy >= h) return null;
    const start = sy * w + sx;
    if (!this.passable(cost, gates, pid, start)) return null;
    const seen = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let qh = 0, qt = 0;
    queue[qt++] = start; seen[start] = 1;
    let best = null, bestD = 1e18;
    while (qh < qt) {
      const cur = queue[qh++];
      const x = cur % w, y = (cur / w) | 0;
      const d = (x - tx) * (x - tx) + (y - ty) * (y - ty);
      if (d < bestD) { bestD = d; best = { x, y }; }
      for (let k = 0; k < 8; k++) {
        const dir = DIRS[k];
        const nx = x + dir[0], ny = y + dir[1];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const ni = ny * w + nx;
        if (seen[ni] || !this.passable(cost, gates, pid, ni)) continue;
        if (k >= 4) {
          const o1 = y * w + nx, o2 = ny * w + x;
          if (!this.passable(cost, gates, pid, o1) || !this.passable(cost, gates, pid, o2)) continue;
        }
        seen[ni] = 1; queue[qt++] = ni;
      }
    }
    return best;
  }

  lineClear(cost, gates, pid, x0, y0, x1, y1) {
    const w = this.w, h = this.h;
    let dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx - dy, x = x0, y = y0, guard = 0;
    while (guard++ < 4000) {
      if (x < 0 || y < 0 || x >= w || y >= h) return false;
      const i = y * w + x;
      if (cost[i] <= 0) return false;
      const gt = gates[i];
      if (gt && gt !== pid + 1) return false;
      if (x === x1 && y === y1) return true;
      const e2 = 2 * err;
      let nx = x, ny = y;
      if (e2 > -dy) { err -= dy; nx += sx; }
      if (e2 < dx) { err += dx; ny += sy; }
      if (nx !== x && ny !== y) {
        // diagonal step: both orthogonal neighbours must be passable too (no corner cutting)
        const c1 = y * w + nx, c2 = ny * w + x;
        if (cost[c1] <= 0 || cost[c2] <= 0) return false;
        const g1 = gates[c1], g2 = gates[c2];
        if ((g1 && g1 !== pid + 1) || (g2 && g2 !== pid + 1)) return false;
      }
      x = nx; y = ny;
    }
    return false;
  }
}
