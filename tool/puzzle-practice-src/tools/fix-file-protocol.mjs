// Vite 生成的 HTML 仍带 type="module" / crossorigin，file:// 下会被 CORS 拦住。
// 产物已是 IIFE，改成经典 script 标签并去掉 crossorigin 即可双击打开。
import { readFileSync, writeFileSync } from 'node:fs';

const file = new URL('../dist/index.html', import.meta.url);
const html = readFileSync(file, 'utf8');
const fixed = html
  // module 脚本隐含 defer；改成经典脚本后必须显式加 defer，否则 DOM 还未解析完就执行。
  .replace(/<script\b[^>]*\btype="module"[^>]*>/g, tag => tag
    .replace(/\s+type="module"/, ' defer')
    .replace(/\s+crossorigin(?:="[^"]*")?/g, ''))
  .replace(/<link\b[^>]*>/g, tag => tag.replace(/\s+crossorigin(?:="[^"]*")?/g, ''));

if (fixed === html) {
  console.log('fix-file-protocol: HTML 无需改动');
} else {
  writeFileSync(file, fixed);
  console.log('fix-file-protocol: 已改为经典 script 标签（兼容 file://）');
}
