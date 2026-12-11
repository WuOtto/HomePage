# 增加七巧板图案

题目集中在 `src/tangram.js` 的 `bank` 数组，一行一题：
`[key, 标题, 难度, outline, placement, guides, 提示1, 提示2, 答案]`。

## 数据约定

- `outline`：轮廓顶点，边只能是水平、垂直或 45°，面积必须恰好 16（七块总面积）。常规题顶点落在整数格点；经典 45° 斜放造型（如天鹅）用 `S = Math.SQRT2 / 2`，坐标写成 `a + n*S`。
- `placement`：七块参考拼法，按 `pieceShapes` 顺序，每块 `[x, y, turn, flip]`；`turn` 以 45° 为单位，偶数对应整数格点，奇数对应 `a + n*S`。
- `guides`：显示引导线的拼片索引，低难度 7 块、中难度 1 块、高难度 0 块（单测会检查）。
- 判题只看七块是否都在轮廓内、互不重叠且铺满；但「帮我拼一块」和「看答案」依赖 `placement`，所以参考拼法必须真实可拼。轮廓与已有题重复（含旋转、镜像等价）会被单测拦下。

## 工具

`tools/tangram-patterns.mjs` —— 格点原子化 + 精确覆盖求解 + 并集轮廓提取，只处理整数格点（偶数 `turn`）图案：

```sh
node tools/tangram-patterns.mjs explore 60000 20                        # 自动搜索高凹角的复杂轮廓与合法拼法
node tools/tangram-patterns.mjs solve '<outline JSON>'                   # 为指定轮廓求七块拼法
node tools/tangram-patterns.mjs verify '<outline JSON>' '<solution JSON>' # 校验一组新数据
node tools/tangram-patterns.mjs union '<solution JSON>'                  # 由拼法反推轮廓并校验
```

像天鹅这类 45° 斜放造型不走求解器：直接把参考资料里的七块坐标等比换算到本站坐标系，再用 `validatePlacement` 逐题校验。

`tools/import-puzzles.mjs` —— 读取外部七巧板项目的 `puzzles.json`（y 向下、45° 顺时针旋转、七块总面积 8 的格式），自动完成换算、吸附精确格点、由七块并集反推轮廓、判题校验、去重，并打印可直接粘贴进 `bank` 的代码行：

```sh
node tools/import-puzzles.mjs /path/to/tangram-puzzle-main/src/data/puzzles.json ref
```

参考表坐标只保留 6 位小数，脚本会先吸附回 `a/4 + n*(S/2)` 的精确格点；否则 `validatePlacement` 的 `1e-7` 容差会把舍入误差误判为「拼片超出轮廓」。轮廓重复的关卡会在 stderr 说明并跳过。

## 入库后同步

1. `npm test` —— 校验所有参考解、轮廓唯一性、各难度数量与引导线数量。
2. 更新 `tests/tangram.test.js`（`questions.length` 与难度分布）和 `tests/bank.test.js`（`expected.tangram`）的数量断言。
3. 更新 `../index.html` 卡片文案中的题数。
4. `npm run build`，再 `cp -R dist/. ../puzzle-practice/`；若 assets 文件名变化，删掉发布目录里的旧文件。
