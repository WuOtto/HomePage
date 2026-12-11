import { defineConfig } from 'vite';

// base './' 让产物可放在任意子路径；IIFE 让页面用经典 script 标签，
// 这样直接双击 HTML（file:// 协议）也能运行，不会被 module 的 CORS 限制拦住。
export default defineConfig({
  base: './',
  build: { rollupOptions: { output: { format: 'iife' } } },
});
