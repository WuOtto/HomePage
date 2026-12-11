// 把「七巧板」参考项目的 puzzles.json 换算成本站 bank 行。
// 用法：node tools/import-puzzles.mjs <puzzles.json 路径> [前缀]
// 只输出可直接粘贴进 src/tangram.js 的行；重复轮廓会说明理由并跳过。
// 参考项目：y 向下、旋转顺时针、七块总面积 8。
// 本站：y 向上、旋转逆时针、七块总面积 16，所以等比 √2 并翻转 y。
import { readFileSync } from 'node:fs';
import { piecePolygon, questions, validatePlacement } from '../src/tangram.js';

const file = process.argv[2];
if (!file) {
  console.error('用法: node tools/import-puzzles.mjs <puzzles.json 路径> [前缀]');
  process.exit(1);
}
const prefix = process.argv[3] ?? 'ref';
const R2 = Math.SQRT2, H = R2 / 2, S = H, Q4 = S / 2;
const COS = [1, H, 0, -H, -1, -H, 0, H];
const SIN = [0, H, 1, H, 0, -H, -1, -H];
const SHAPES = {
  big: [[0, 0], [2, 0], [0, 2]], medium: [[0, 0], [R2, 0], [0, R2]],
  small: [[0, 0], [1, 0], [0, 1]], square: [[0, 0], [1, 0], [1, 1], [0, 1]],
  para: [[0, 0], [1, 0], [2, 1], [1, 1]],
};
const KIND = { big1: 'big', big2: 'big', medium: 'medium', small1: 'small', small2: 'small', square: 'square', para: 'para' };
const IDX = { big1: 0, big2: 1, medium: 2, small1: 3, small2: 4, square: 5, para: 6 };
const DIFF = { 1: 'low', 2: 'medium', 3: 'high' };
const GUIDES = { low: 'fullGuides', medium: '[0]', high: '[]' };

// 参考表只保留 6 位小数，先吸附回精确格点 a/4 + n*(S/2)，否则本站
// validatePlacement 的 1e-7 容差会因舍入误差误判「拼片超出轮廓」。
let maxSnapError = 0;
function snap(v) {
  let best = null;
  for (let a = -80; a <= 80; a++) for (let n = -80; n <= 80; n++) {
    const e = a / 4 + n * Q4, err = Math.abs(e - v);
    if (!best || err < best.err) best = { e, err };
  }
  maxSnapError = Math.max(maxSnapError, best.err);
  return best.e;
}
const toWorld = p => [snap(p[0]) * R2, -snap(p[1]) * R2];
function place(kind, x, y, r, flip) {
  const k = ((Math.round(r) % 8) + 8) % 8, c = COS[k], s = SIN[k];
  return SHAPES[kind].map(([px, py]) => {
    const lx = flip ? -px : px;
    return [x + lx * c - py * s, y + lx * s + py * c];
  });
}
const key = p => `${Math.round(p[0] * 1e5)},${Math.round(p[1] * 1e5)}`;
function sameSet(a, b) {
  if (a.length !== b.length) return false;
  const used = new Set();
  for (const p of a) {
    let ok = false;
    for (let j = 0; j < b.length; j++) {
      if (used.has(j)) continue;
      if (Math.hypot(p[0] - b[j][0], p[1] - b[j][1]) < 1e-5) { used.add(j); ok = true; break; }
    }
    if (!ok) return false;
  }
  return true;
}
function fit(index, poly) {
  for (let turn = 0; turn < 8; turn++) for (const flipped of [false, true]) {
    const local = piecePolygon(index, { x: 0, y: 0, turn, flipped });
    for (let j = 0; j < local.length; j++) {
      const x = poly[0][0] - local[j][0], y = poly[0][1] - local[j][1];
      const cand = piecePolygon(index, { x, y, turn, flipped });
      if (sameSet(poly, cand)) return { x, y, turn, flipped };
    }
  }
  return null;
}
// 由七块并集反推轮廓：先消去成对边，再在 T 型接缝处切分长边并串成闭环。
function outlineOf(polys) {
  const all = polys.flat();
  const raw = new Map();
  for (const poly of polys) for (let j = 0; j < poly.length; j++) {
    const a = poly[j], b = poly[(j + 1) % poly.length];
    const ek = [key(a), key(b)].sort().join('|');
    if (raw.has(ek)) raw.delete(ek); else raw.set(ek, [a, b]);
  }
  const split = [];
  for (const [a, b] of raw.values()) {
    const inside = all.filter(r => {
      const cr = (b[0] - a[0]) * (r[1] - a[1]) - (b[1] - a[1]) * (r[0] - a[0]);
      if (Math.abs(cr) > 1e-5) return false;
      const dot = (r[0] - a[0]) * (b[0] - a[0]) + (r[1] - a[1]) * (b[1] - a[1]);
      const len2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
      return dot > 1e-5 && dot < len2 - 1e-5;
    });
    const seen = new Set([key(a), key(b)]);
    const distinct = inside.filter(r => {
      const k = key(r);
      if (seen.has(k)) return false;
      seen.add(k); return true;
    });
    const pts = [a, ...distinct.sort((p, q) =>
      ((p[0] - a[0]) ** 2 + (p[1] - a[1]) ** 2) - ((q[0] - a[0]) ** 2 + (q[1] - a[1]) ** 2)), b];
    for (let j = 0; j < pts.length - 1; j++) split.push([pts[j], pts[j + 1]]);
  }
  const edges = new Map();
  for (const [a, b] of split) {
    const ek = [key(a), key(b)].sort().join('|');
    if (edges.has(ek)) edges.delete(ek); else edges.set(ek, [a, b]);
  }
  const list = [...edges.values()];
  if (!list.length) return null;
  let chain = [list[0][0], list[0][1]], remain = list.slice(1);
  while (remain.length) {
    const tip = chain.at(-1);
    const idx = remain.findIndex(([a, b]) =>
      Math.hypot(a[0] - tip[0], a[1] - tip[1]) < 1e-5 || Math.hypot(b[0] - tip[0], b[1] - tip[1]) < 1e-5);
    if (idx < 0) return null;
    const [a, b] = remain.splice(idx, 1)[0];
    chain.push(Math.hypot(a[0] - tip[0], a[1] - tip[1]) < 1e-5 ? b : a);
  }
  if (Math.hypot(chain[0][0] - chain.at(-1)[0], chain[0][1] - chain.at(-1)[1]) > 1e-5) return null;
  chain.pop();
  const out = [], n = chain.length;
  for (let j = 0; j < n; j++) {
    const a = chain[(j - 1 + n) % n], b = chain[j], c = chain[(j + 1) % n];
    const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cr) > 1e-5) out.push(b);
  }
  return out;
}
// 与本站单测相同的轮廓等价判定（平移 / 旋转 / 镜像 / 起点无关）。
function outlineKey(o) {
  const alt = [];
  for (const dir of [-1, 1]) for (let turn = 0; turn < 8; turn++) {
    const a = turn * Math.PI / 4, c = Math.cos(a), s = Math.sin(a);
    const t = o.map(([x, y]) => [x * dir * c - y * s, x * dir * s + y * c]);
    const mx = Math.min(...t.map(p => p[0])), my = Math.min(...t.map(p => p[1]));
    const v = t.map(([x, y]) => [Math.round((x - mx) * 1e6), Math.round((y - my) * 1e6)].join(','));
    for (const ord of [v, v.slice().reverse()])
      for (let i = 0; i < ord.length; i++) alt.push([...ord.slice(i), ...ord.slice(0, i)].join(';'));
  }
  return alt.sort()[0];
}
function positionOf(poly, bounds) {
  const c = poly.reduce(([a, b], [u, v]) => [a + u / poly.length, b + v / poly.length], [0, 0]);
  const cx = (bounds.left + bounds.right) / 2, cy = (bounds.bottom + bounds.top) / 2;
  const w = bounds.right - bounds.left, h = bounds.top - bounds.bottom;
  const hor = c[0] < cx - w / 8 ? '左' : c[0] > cx + w / 8 ? '右' : '中';
  const ver = c[1] > cy + h / 8 ? '上' : c[1] < cy - h / 8 ? '下' : '中';
  return hor === '中' && ver === '中' ? '正中' : (hor === '中' ? ver : ver === '中' ? hor : hor + ver);
}
const n = v => +v.toFixed(9);
const seen = new Map(questions.map(q => [outlineKey(q.outline), q.title]));
const puzzles = JSON.parse(readFileSync(file, 'utf8'));
const rows = [], notes = [];
for (const p of puzzles) {
  const sol = new Array(7);
  let error = null;
  for (const pc of p.pieces) {
    const poly = place(KIND[pc.slot], pc.x, pc.y, pc.r, pc.f === 1).map(toWorld);
    const found = fit(IDX[pc.slot], poly);
    if (!found) { error = `块 ${pc.slot} 无法匹配本站拼片`; break; }
    sol[IDX[pc.slot]] = found;
  }
  if (!error) {
    const polys = sol.map((s, i) => piecePolygon(i, s));
    const outline = outlineOf(polys);
    if (!outline) error = '轮廓提取失败';
    else if (!validatePlacement({ outline }, sol).correct) error = '判题引擎校验失败';
    else {
      const ok = outlineKey(outline);
      if (seen.has(ok)) { error = `轮廓与「${seen.get(ok)}」重复`; }
      else {
        seen.set(ok, p.name);
        const xs = outline.map(q => q[0]), ys = outline.map(q => q[1]);
        const bounds = { left: Math.min(...xs), right: Math.max(...xs), bottom: Math.min(...ys), top: Math.max(...ys) };
        const pos = sol.map((s, i) => positionOf(polys[i], bounds));
        const first = `${p.blurb}轮廓有 ${outline.length} 个转角，先找能整块放下大三角形的空地。`;
        const second = `红色大三角形在${pos[0]}，蓝色大三角形在${pos[1]}，绿色中三角形在${pos[2]}；先把这三块大的放稳。`;
        const flipNote = sol[6].flipped ? '（需要翻面）' : '（不用翻面）';
        const answer = `红大三角在${pos[0]}，蓝大三角在${pos[1]}，绿中三角在${pos[2]}；黄小三角在${pos[3]}，` +
          `紫小三角在${pos[4]}，粉正方形在${pos[5]}，青平行四边形在${pos[6]}${flipNote}。`;
        const o = outline.map(q => `[${n(q[0])},${n(q[1])}]`).join(',');
        const a = sol.map(s => {
          const v = [n(s.x), n(s.y), s.turn];
          if (s.flipped) v.push(1);
          return `[${v.join(',')}]`;
        }).join(',');
        const difficulty = DIFF[p.difficulty] ?? 'medium';
        rows.push(`  ['${prefix}-${p.id}', '${p.name}', '${difficulty}', [${o}],\n    [${a}], ${GUIDES[difficulty]},\n` +
          `    '${first}', '${second}',\n    '${answer}'],`);
      }
    }
  }
  if (error) notes.push(`跳过 ${p.id}（${p.name}）：${error}`);
}
console.error(notes.join('\n') || '全部关卡均可导入');
console.error(`导入 ${rows.length} / ${puzzles.length} 关，坐标吸附最大误差 ${maxSnapError}`);
console.log(rows.join('\n'));
