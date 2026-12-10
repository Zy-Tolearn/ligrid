---
name: ligrid
description: 用栗格 LiGrid 设计能直接 3D 打印的 Gridfinity 兼容收纳：贴片元件分格盒、翻盖、编带架、照着实物挖槽的定制盒、底板、IKEA SKÅDIS 洞洞板层板。用户想做收纳盒、发来零件照片或立创订单、提到栗格 / 栗格码 / Gridfinity 时使用。
---

# 栗格 LiGrid

栗格是参数化的 3D 打印收纳系统，和 Gridfinity 兼容。用户用中文说需求、发实物照片或立创订单，你负责给出能直接打印的模型，并且每个零件都报出「位置码 + 栗格码」，例如 `A·C1 BX-2x1x3-4x2`。

这一页只讲怎么装、怎么开始，任何能读文件、能在用户电脑上跑命令的 AI 助手都可以照着做。干活的规矩在仓库的 `CLAUDE.md`（文件名沿用 Claude Code 的约定，内容对所有 AI 助手都适用），完整规范在 `docs/SPEC.md`，装好以后先读这两份再动手。

## 1 · 装好栗格（只做一次）

需要 git 和 Node.js 20.10 以上（`node -v` 看版本，没有就请用户先装）。

当前目录里已经有 `cli/ligrid.mjs`，说明装过了，跳到第 2 步。否则：

```bash
git clone https://github.com/{{repo}}.git ligrid
cd ligrid
npm install
node cli/ligrid.mjs check examples/a1mini-smd.json
```

最后一行是 `✓ 没有问题` 就装好了。后面所有命令都在这个目录里运行。

## 2 · 打开界面

```bash
npm run dev      # 只起服务，不开浏览器；npm start 会顺手打开默认浏览器
```

把网址 `http://127.0.0.1:5178/app/` 告诉用户。界面监听 `projects/` 目录：你改完项目文件，用户屏幕上立刻刷新。服务只监听本机，全程在用户电脑上跑。

## 3 · 出模型

1. 读 `CLAUDE.md`（必读）。它规定了：怎么认照片里的物体、尺寸从哪来、选哪种模块、怎么算格数、颜色怎么配。
2. 把收纳写进 `projects/<名>.json`，一个零件一行栗格码。
3. 每次改完都检查、出预览图，并且自己打开 PNG 看一眼：

   ```bash
   node cli/ligrid.mjs check   projects/<名>.json
   node cli/ligrid.mjs preview projects/<名>.json --out out/<名>.png
   ```

4. 回复用户：每个零件的位置码 + 栗格码、关键尺寸、预览图路径。
5. 用户说「开始打印」：`node cli/ligrid.mjs project projects/<名>.json --open`，按热床分盘并在 Bambu Studio 打开，再告诉用户每盘有哪些零件、用哪几个耗材槽。

### 计数法速记

| 量 | 单位 | 说明 |
|---|---|---|
| 格 | 42 mm | 宽、深。n 格盒外形 = n × 42 − 0.5 mm |
| 层 | 7 mm | 高。内腔深 = (层 − 1) × 7 |
| 位置码 | `A·C1` | 底板编号 · 列字母 行号，列从左往右、行从前往后，取零件左前角所在格 |
| 栗格码 | `BX-2x1x3-4x2.H` | 类型 - 宽x深x高 - 分格 . 标记 |

类型：`BX` 分格盒、`LD` 盖子、`TP` 编带架、`BP` 底板、`CU` 定制盒。参数用 `node cli/ligrid.mjs schema BX` 查。

## 4 · 从官方模型开始

用户说「照官方那套做」，或者需求和某一套接近时，不用从零写：

- 清单：`{{site}}gallery/index.json`（每套的名称、打印机、零件清单）
- 项目文件：`{{site}}gallery/<slug>.json`

```bash
curl -L -o projects/a1mini-smd.json {{site}}gallery/a1mini-smd.json
```

下载到 `projects/` 就是一个栗格项目。按用户手头的元件改分格标签和盖面标题，打印机不一样就改顶层 `printer`，然后照第 3 步检查、看预览。

## 5 · 两条不能省的规矩

- **尺寸要有依据。** 照片里有参照物（硬币、银行卡、切割垫网格）就换算；没有参照物，或者尺寸影响装配，先问用户要一个卡尺读数，不要默默猜。
- **订单里的隐私不落盘。** 立创订单表头有收货人、电话、地址。只取商品明细，不要把这些写进项目文件或回复里，也不要把原始 `.xls` 拷进仓库。
