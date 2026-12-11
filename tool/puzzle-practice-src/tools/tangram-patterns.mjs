// 七巧板复杂图案实验台：格点原子化 + 精确覆盖求解 + 并集轮廓提取
import { piecePolygon, pieceShapes, validatePlacement } from '../src/tangram.js';

const signedArea = p => p.reduce((s, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return s + x * v - y * u; }, 0) / 2;
const area = p => Math.abs(signedArea(p));

function inside(poly, [x, y]) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

// 每个整数方格切成 4 个以中心为顶点的小三角形，重心作为原子代表点
function atomsFor(outline) {
  const xs = outline.map(p => p[0]), ys = outline.map(p => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const all = [], target = [];
  let mask = 0n;
  for (let i = x0 - 1; i <= x1; i++) {
    for (let j = y0 - 1; j <= y1; j++) {
      const centers = [[i + .5, j + 1 / 6], [i + 5 / 6, j + .5], [i + .5, j + 5 / 6], [i + 1 / 6, j + .5]];
      for (const c of centers) {
        const id = all.length;
        all.push(c);
        if (inside(outline, c)) { target.push(id); mask |= 1n << BigInt(id); }
      }
    }
  }
  return { all, target, mask };
}
const popcount = m => { let n = 0; while (m) { m &= m - 1n; n++; } return n; };

function poseMask(poly, atoms) {
  let mask = 0n;
  atoms.all.forEach((c, id) => { if (inside(poly, c)) mask |= 1n << BigInt(id); });
  return mask;
}

function candidates(outline, { allowOddTurn = false } = {}) {
  const atoms = atomsFor(outline);
  const xs = outline.map(p => p[0]), ys = outline.map(p => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const turns = allowOddTurn ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 2, 4, 6];
  const byPiece = pieceShapes.map(() => new Map());
  for (let index = 0; index < 7; index++) {
    for (let x = x0 - 4; x <= x1 + 4; x++) {
      for (let y = y0 - 4; y <= y1 + 4; y++) {
        for (const turn of turns) {
          for (const flipped of [false, true]) {
            const pose = { x, y, turn, flipped };
            const poly = piecePolygon(index, pose);
            const b = poly.reduce((o, [u, v]) => ({ left: Math.min(o.left, u), right: Math.max(o.right, u), bottom: Math.min(o.bottom, v), top: Math.max(o.top, v) }), { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity });
            if (b.left < x0 - .01 || b.right > x1 + .01 || b.bottom < y0 - .01 || b.top > y1 + .01) continue;
            const mask = poseMask(poly, atoms);
            if (mask & ~atoms.mask) continue;
            if (Math.abs(popcount(mask) * .25 - area(poly)) > 1e-9) continue;
            if (!byPiece[index].has(mask)) byPiece[index].set(mask, pose);
          }
        }
      }
    }
  }
  return { atoms, byPiece };
}

function solve(outline, opts = {}) {
  const { atoms, byPiece } = candidates(outline, opts);
  const poses = byPiece.flatMap((map, index) => [...map.values()].map(pose => ({ index, pose, mask: poseMask(piecePolygon(index, pose), atoms) })));
  const byAtom = new Map(atoms.target.map(id => [id, []]));
  for (const p of poses) for (const id of atoms.target) if (p.mask & (1n << BigInt(id))) byAtom.get(id).push(p);
  let nodes = 0;
  const chosen = new Array(7);
  function dfs(mask, used) {
    if (++nodes > 400000) return null;
    if (used === 0b1111111) return mask === atoms.mask ? chosen.map(p => ({ ...p })) : null;
    let best = null;
    for (const id of atoms.target) {
      if (mask & (1n << BigInt(id))) continue;
      const list = byAtom.get(id).filter(p => !(used & (1 << p.index)) && !(p.mask & mask));
      if (!best || list.length < best.list.length) { best = { id, list }; if (!list.length) return null; }
    }
    if (!best) return null;
    for (const p of best.list) {
      chosen[p.index] = p.pose;
      const result = dfs(mask | p.mask, used | (1 << p.index));
      if (result) return result;
      chosen[p.index] = undefined;
    }
    return null;
  }
  const result = dfs(0n, 0);
  return { result, nodes, poseCount: poses.length, atomCount: atoms.target.length };
}

// 从七块并集提取外轮廓（单位段奇偶法）
function unionOutline(solution) {
  const counts = new Map();
  const key = (a, b) => {
    const ka = a.join(','), kb = b.join(',');
    return ka < kb ? ka + '|' + kb : kb + '|' + ka;
  };
  const tidy = v => Math.round(v * 1e6) / 1e6;
  solution.forEach((pose, index) => {
    const poly = piecePolygon(index, pose).map(([u, v]) => [tidy(u), tidy(v)]);
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const step = Math.round(Math.max(Math.abs(dx), Math.abs(dy)));
      if (step === 0 || Math.abs(Math.max(Math.abs(dx), Math.abs(dy)) - step) > 1e-6) throw new Error('非整数单位段');
      for (let t = 0; t < step; t++) {
        const p = [a[0] + dx * t / step, a[1] + dy * t / step];
        const q = [a[0] + dx * (t + 1) / step, a[1] + dy * (t + 1) / step];
        const k = key(p, q);
        counts.set(k, (counts.get(k) ?? 0) + 1);
      }
    }
  });
  const edges = [];
  for (const [k, n] of counts) if (n % 2 === 1) {
    const [a, b] = k.split('|').map(s => s.split(',').map(Number));
    edges.push([a, b]);
  }
  const adj = new Map();
  const edgeKey = (a, b) => a.join(',') + '>' + b.join(',');
  for (const [a, b] of edges) {
    for (const [p, q] of [[a, b], [b, a]]) {
      if (!adj.has(p.join(','))) adj.set(p.join(','), []);
      adj.get(p.join(',')).push({ to: q, key: edgeKey(p, q) });
    }
  }
  for (const list of adj.values()) if (list.length !== 2) throw new Error('轮廓不是单环，度数=' + list.length);
  const used = new Set();
  const start = edges[0][0].join(',');
  const ring = [];
  let cur = start;
  for (;;) {
    const next = adj.get(cur).find(e => !used.has(e.key));
    if (!next) break;
    used.add(next.key);
    used.add(edgeKey(next.to, next.to === undefined ? [] : cur.split(',').map(Number)));
    // 记录无向键
    const ka = cur, kb = next.to.join(',');
    used.add(ka < kb ? ka + '|' + kb : kb + '|' + ka);
    ring.push(cur.split(',').map(Number));
    cur = next.to.join(',');
    if (cur === start) break;
  }
  if (used.size !== edges.length + ring.length) { /* 集合混合 undirected keys，仅用于计数提示 */ }
  // 合并共线点
  const simplified = [];
  for (let i = 0; i < ring.length; i++) {
    const prev = ring[(i - 1 + ring.length) % ring.length], p = ring[i], next = ring[(i + 1) % ring.length];
    const d1 = [p[0] - prev[0], p[1] - prev[1]], d2 = [next[0] - p[0], next[1] - p[1]];
    if (d1[0] * d2[1] - d1[1] * d2[0] !== 0 || d1[0] * d2[0] + d1[1] * d2[1] < 0) simplified.push(p);
  }
  return simplified;
}

// 从合法铺砌出发做块级随机行走，生成新的复杂轮廓
function explore(seedCount = 2000) {
  let seed = 20261211;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const pick = arr => arr[Math.floor(rnd() * arr.length)];
  const base = [
    [2, 2, 4], [2, 2, 2], [4, 4, 2, 1], [1, 3, 0], [2, 2, 6], [1, 3, 0], [4, 0, 2],
  ].map(([x, y, turn, flip]) => ({ x, y, turn, flipped: !!flip }));
  const seen = new Set(), out = [];
  const polyArea = (a, b) => { // 凸多边形相交面积（裁剪法）
    const cross = ([ax, ay], [bx, by], [x, y]) => (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    const ccw = p => signedArea(p) < 0 ? p.slice().reverse() : p;
    let poly = a;
    for (let i = 0; i < b.length && poly.length; i++) {
      const e = ccw(b), p0 = e[i], p1 = e[(i + 1) % e.length], prev = poly;
      poly = [];
      let p = prev.at(-1), dp = cross(p0, p1, p);
      for (const q of prev) {
        const dq = cross(p0, p1, q);
        if ((dp >= 0) !== (dq >= 0)) { const t = dp / (dp - dq); poly.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]); }
        if (dq >= 0) poly.push(q);
        p = q; dp = dq;
      }
    }
    return area(poly);
  };
  const ok = poses => {
    const polys = poses.map((p, i) => piecePolygon(i, p));
    for (let i = 0; i < 7; i++) for (let j = 0; j < i; j++) if (polyArea(polys[i], polys[j]) > 1e-7) return false;
    return true;
  };
  for (let iter = 0; iter < seedCount; iter++) {
    let poses = base.map(p => ({ ...p }));
    const steps = 2 + Math.floor(rnd() * 5);
    for (let s = 0; s < steps; s++) {
      const index = Math.floor(rnd() * 7);
      const old = poses[index];
      const trial = { ...old, x: old.x + pick([-2, -1, 0, 1, 2]), y: old.y + pick([-2, -1, 0, 1, 2]), turn: (old.turn + pick([0, 2, 4, 6])) % 8, flipped: rnd() < .2 ? !old.flipped : old.flipped };
      const copy = poses.map(p => ({ ...p })); copy[index] = trial;
      if (ok(copy)) poses = copy;
    }
    let outline;
    try { outline = unionOutline(poses); } catch { continue; }
    if (outline.length < 6 || outline.length > 16) continue;
    if (Math.abs(area(outline) - 16) > 1e-6) continue;
    const xs = outline.map(p => p[0]), ys = outline.map(p => p[1]);
    const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
    if (w > 9 || h > 9 || w < 3 || h < 3) continue;
    const key = JSON.stringify(outline);
    if (seen.has(key)) continue;
    seen.add(key);
    // 凹角数量
    let concave = 0;
    for (let i = 0; i < outline.length; i++) {
      const [a, b, c] = [outline[(i - 1 + outline.length) % outline.length], outline[i], outline[(i + 1) % outline.length]];
      const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      if ((signedArea(outline) > 0 ? cr : -cr) < 0) concave++;
    }
    if (concave < 2) continue;
    let valid = false;
    try { valid = validatePlacement({ outline }, poses).correct; } catch { continue; }
    if (!valid) continue;
    out.push({ outline, poses, concave, w, h });
  }
  return out;
}

function ascii(outline, solution) {
  const xs = outline.map(p => p[0]), ys = outline.map(p => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const lines = [];
  for (let y = y1; y >= y0; y--) {
    let line = '';
    for (let x = x0; x <= x1; x++) {
      const c = [x + .5, y + .5];
      if (!inside(outline, c)) { line += '  '; continue; }
      const idx = solution ? solution.findIndex((p, i) => inside(piecePolygon(i, p), c)) : -1;
      line += idx >= 0 ? String(idx) + ' ' : '· ';
    }
    lines.push(line);
  }
  return lines.join('\n');
}

const cmd = process.argv[2];
if (cmd === 'solve') {
  const outline = JSON.parse(process.argv[3]);
  console.log('面积', area(outline), '顶点', outline.length);
  const r = solve(outline);
  console.log('候选姿态', r.poseCount, '原子', r.atomCount, '搜索节点', r.nodes);
  console.log('解', r.result ? JSON.stringify(r.result.map(p => [p.x, p.y, p.turn, +p.flipped])) : '无解');
  if (r.result) {
    console.log('引擎校验', validatePlacement({ outline }, r.result));
    console.log(ascii(outline, r.result));
  }
} else if (cmd === 'explore') {
  const out = explore(Number(process.argv[3] ?? 2000));
  out.sort((a, b) => (b.concave * 10 + b.outline.length) - (a.concave * 10 + a.outline.length));
  console.log('候选数', out.length);
  for (const [n, item] of out.slice(0, Number(process.argv[4] ?? 12)).entries()) {
    console.log('\n===== #' + n + ' 凹角' + item.concave + ' 顶点' + item.outline.length + ' 尺寸' + item.w + 'x' + item.h + ' =====');
    console.log('outline=' + JSON.stringify(item.outline));
    console.log('solution=' + JSON.stringify(item.poses.map(p => [p.x, p.y, p.turn, +p.flipped])));
    console.log(ascii(item.outline, item.poses));
  }
} else if (cmd === 'verify') {
  const outline = JSON.parse(process.argv[3]);
  const solution = JSON.parse(process.argv[4]).map(([x, y, turn, f]) => ({ x, y, turn, flipped: !!f }));
  console.log('面积', area(outline), '引擎校验', validatePlacement({ outline }, solution));
  console.log(ascii(outline, solution));
} else if (cmd === 'union') {
  const solution = JSON.parse(process.argv[3]).map(([x, y, turn, f]) => ({ x, y, turn, flipped: !!f }));
  const outline = unionOutline(solution);
  console.log('outline=' + JSON.stringify(outline), '面积', area(outline));
  console.log('引擎校验', validatePlacement({ outline }, solution));
  console.log(ascii(outline, solution));
}

