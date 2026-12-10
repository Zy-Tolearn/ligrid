<p align="center">
  <img src="docs/images/logo.svg" width="96" alt="栗格 LiGrid">
</p>

<h1 align="center">栗格 LiGrid</h1>

<p align="center"><i>一格一物，栗栗在目</i></p>

<p align="center">
  <b>对 AI 说一句话，打印一整套收纳。</b><br>
  参数化 Gridfinity 收纳：翻盖元件盒、物料记录、拓竹一键分盘、IKEA 洞洞板<br>
  <sub>栗子工作室 Lzi 出品 · <a href="https://space.bilibili.com/3747575941302789">B 站</a></sub>
</p>

<p align="center">
  <a href="https://github.com/Zy-Tolearn/ligrid/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Zy-Tolearn/ligrid/ci.yml?branch=main&label=%E8%87%AA%E6%A3%80" alt="自检"></a>
  <a href="https://zy-tolearn.github.io/ligrid/"><img src="https://img.shields.io/badge/%E6%A8%A1%E5%9E%8B%E7%AB%99-zy--tolearn.github.io%2Fligrid-F2884A" alt="模型站"></a>
  <img src="https://img.shields.io/badge/license-MIT-0D99FF" alt="MIT">
  <img src="https://img.shields.io/badge/node-%E2%89%A520.10-3C873A" alt="Node ≥ 20.10">
  <img src="https://img.shields.io/badge/Gridfinity-compatible-F2884A" alt="Gridfinity compatible">
  <img src="https://img.shields.io/badge/Bambu%20Lab-10%20printers-1E1F22" alt="Bambu Lab">
  <img src="https://img.shields.io/badge/IKEA-SK%C3%85DIS-0058A3" alt="IKEA SKÅDIS">
</p>

<p align="center">
  <a href="https://zy-tolearn.github.io/ligrid/"><b>模型站</b></a> ·
  <a href="#一句话开始">一句话开始</a> ·
  <a href="#快速开始">下载安装</a> ·
  <a href="docs/SPEC.md">完整规范</a> ·
  <a href="CHANGELOG.md">更新日志</a> ·
  <a href="README.en.md">English</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-dark.png">
    <img src="docs/images/hero.png" alt="栗格界面：A1 mini 贴片元件盒，选中 A·C2 电容盒并掀开翻盖">
  </picture>
</p>

> **状态**：v0.4 · 全部几何通过流形检查和装配干涉检查（`npm test`）。翻盖合页和 SKÅDIS 挂架正在做实物打印验证，欢迎在 Issues 里贴你的打印照片和卡尺读数。

## 一句话开始

把下面这句话发给能在你电脑上跑命令的 AI 助手（Claude Code、Codex、Cursor 都行），需求换成你自己的：

```text
读一下 https://zy-tolearn.github.io/ligrid/skill.md，然后帮我做一套 0402 阻容的收纳盒：10 种阻值、10 种容值，配翻盖。我的打印机是 A1 mini。
```

它会先读 [`skill.md`](https://zy-tolearn.github.io/ligrid/skill.md) 把栗格装好，再写项目文件、跑自检、出预览图，最后回你每个零件的 `位置码 + 栗格码`：

```
A·A1   BX-2x1x2-5x2.H   电阻 0402
A·C1   BX-2x1x2-5x2.H   电容 0402
A      BP-4x4           底板 · A1 mini 一盘打完
```

别的说法也行：

- 「给照片里这把镊子做个定制盒，旁边那枚 1 元硬币是参照。」（把照片一起发过去）
- 「把我的贴片元件盒整套挂到 IKEA SKÅDIS 洞洞板上，然后开始打印。」
- 「按这张立创订单做收纳，每一格标上物料。」（把订单 .xls 一起发过去，收货信息不会写进项目）

## 官方模型

<table>
  <tr>
    <td width="33%" align="center"><a href="https://zy-tolearn.github.io/ligrid/#kit=a1mini-smd"><img src="https://zy-tolearn.github.io/ligrid/gallery/a1mini-smd.png" alt="A1 mini 元件盒"></a></td>
    <td width="33%" align="center"><a href="https://zy-tolearn.github.io/ligrid/#kit=skadis-wall"><img src="https://zy-tolearn.github.io/ligrid/gallery/skadis-wall.png" alt="洞洞板工作台"></a></td>
    <td width="33%" align="center"><a href="https://zy-tolearn.github.io/ligrid/#kit=smd-drawer-a"><img src="https://zy-tolearn.github.io/ligrid/gallery/smd-drawer-a.png" alt="贴片抽屉 A"></a></td>
  </tr>
  <tr>
    <td><b>A1 mini 元件盒</b><br><sub>4×4 一盘打完 · 10 个翻盖盒 · 70 格<br><code>BP-4x4</code> · A1 mini</sub></td>
    <td><b>洞洞板工作台</b><br><sub>挂在 IKEA SKÅDIS 上的 4×2 层板<br><code>BP-4x2.K</code> · A1</sub></td>
    <td><b>贴片抽屉 A</b><br><sub>电阻、电容、LED、编带、镊子<br><code>BP-5x6</code> · A1</sub></td>
  </tr>
</table>

在[模型站](https://zy-tolearn.github.io/ligrid/#models)点开能看立体和顶视、零件清单，下载项目文件，或者复制一句话让 AI 照着做。项目文件也在 [`examples/`](examples/) 里。

## 为什么是「栗格」

「栗」是栗子工作室，「格」是 Gridfinity 的格子（42 mm 一格）。图标是一颗用格子拼成的栗子：每块砖是一个收纳格，左上角抽走的那块就是「一格一物」——从盒里取出一件。

Gridfinity 解决了东西**放在哪**，没解决东西**叫什么**。栗格在它上面加了一套计数法，让每个零件、每个格子都有一个能念出来、能抄下来、能还原的名字：

```
A·C2   BX-2x1x2-5x2.H
│ │    │  │ │ │ │   └ 标记：H 翻盖合页
│ │    │  │ │ │ └──── 分格：5 列 × 2 行
│ │    │  │ │ └────── 高：2 层（1 层 = 7 mm）
│ │    │  └─┴──────── 宽 × 深：2 × 1 格（1 格 = 42 mm）
│ │    └───────────── 类型：BX 分格盒
│ └────────────────── 位置：C 列第 2 行（列从左往右，行从前往后，像棋盘）
└──────────────────── 底板 A
```

栗格码就是模型本身：贴进界面、敲进命令行、或者念给 AI 助手听，出来的都是同一个零件。`A·C2-7` 再往下精确到第 7 个小格（小键盘顺序）。

## 特性

- 🎛 **Figma 式界面**：图层、组件库、属性面板；拖拽按格吸附，撤销重做；浅色 / 深色主题。
- 🧩 **五种模块**：分格盒 `BX`、盖子 `LD`（塞盖 / 叠放盖 / 翻盖）、编带架 `TP`、底板 `BP`、照着物体挖槽的定制盒 `CU`。
- 🪝 **翻盖合页**：1.75 mm 耗材当销子，掀到约 103° 自己立住；盖底压住隔板，0402 散料不串格。
- 🖨 **Bambu Lab 一键打印**：10 款拓竹机型；按热床自动分盘（每盘 ≤ 4 色，对齐 AMS）；按 AMS 里装的耗材颜色配槽位；点一下在 Bambu Studio 打开。
- 🧱 **IKEA SKÅDIS 洞洞板**：底板一键变层板，挂架平躺打印；自检会验证挂架能插进去、挂好不碰板、不抬起拔不出来。
- 🏷 **标签刻字**：阻值、容值直接刻在盒面或盖面（`4k7`、`100n`、`SOT-23`…）。
- 🎨 **拓竹官方 PLA 配色**：55 种哑光 / 基础色，色值和 AMS 一致；五套配色主题，一键按盒里装的东西给盖子配色（电阻柠檬黄、电容冰蓝…）。
- 📂 **点盒子就开盖**：盖子掀开，每一格浮出装的什么、有多少；抽屉里叠着的盒子，点下面那个，上面的整摞抬起来。`T` 把叠着的摊开，`⇧T` 把所有收纳摆在一起看。
- 📋 **收纳和物料一起管**：左侧列出你所有的收纳；分格标签就是物料，每个盒子展开就能看到各格放了什么。点一条物料，3D 里掀开盒盖、点亮那一格，右边填数量、型号、用在哪个项目；按项目、种类筛选，也能跨全部收纳找东西。把立创订单发给 AI 助手，它会把收纳和物料一起生成（收货信息不会存进项目）。
- 💬 **对 AI 助手说话就出模型**：拍张照片、说一句需求，助手改 `projects/*.json`，界面实时刷新。
- 📦 **单文件 exe**：双击就用，不用装 Node，全程离线。
- ✅ **每次改动都自检**：流形检查 + 盒⇄底板、盒⇄盒、盒⇄盖、合页全程、挂架插拔的干涉检查。

<table>
  <tr>
    <td width="50%"><img src="docs/images/feat-mats.jpg" alt="点开电容盒，每格浮出容值和数量"><br><sub><b>点盒子就开盖</b> · 每格浮出装的什么、还剩多少</sub></td>
    <td width="50%"><img src="docs/images/dark-print.png" alt="深色主题 · 打印页"><br><sub><b>打印页</b> · 预检、分盘缩略图、每盘耗材槽、在 Bambu 打开</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/skadis.png" alt="IKEA SKÅDIS 层板"><br><sub><b>洞洞板层板</b> · 半透明的是 SKÅDIS 示意，挂架另出打印件</sub></td>
    <td width="50%"><img src="docs/images/wizard.png" alt="底板向导"><br><sub><b>底板向导</b> · 选放在哪、用哪台打印机，生成一次打得完的底板</sub></td>
  </tr>
</table>

## 快速开始

### 下载 exe（Windows）

到 [Releases](../../releases) 下载 `ligrid.exe`，放进任意文件夹双击。栗格在自己的窗口里打开（Windows 自带的 WebView2，界面的顶栏就是标题栏，记住窗口大小），不弹终端，关掉窗口就退出。你的项目保存在 exe 旁边的 `projects/` 文件夹里。

> exe 没有代码签名，第一次运行 Windows 可能提示「未知发布者」：点「更多信息 → 仍要运行」。

### Linux 安装包（rpm / deb，x86_64）

到 [Releases](../../releases) 下载 `ligrid-*.x86_64.rpm` 或 `ligrid_*_amd64.deb`：

```bash
sudo dnf install ./ligrid-*.x86_64.rpm     # Fedora / RHEL / openEuler
sudo apt install ./ligrid_*_amd64.deb      # Ubuntu / Debian
sudo alien -i -k ligrid-*.x86_64.rpm       # Ubuntu 上装 rpm（先 sudo apt install alien）
```

装好后在应用菜单里打开「栗格 LiGrid」，或者在终端运行 `ligrid`。装了 Chrome / Chromium / Edge 就开独立窗口，没有就用默认浏览器，关掉窗口栗格就退出。在 WSL 里会用 Windows 的 Edge 开窗口。项目保存在 `~/.local/share/ligrid/projects/`。没有桌面（服务器、SSH）时只起服务，浏览器访问 `http://127.0.0.1:5178/app/`；`ligrid --no-open` 也一样。

### 从源码运行

需要 [Node.js](https://nodejs.org/) 20.10 以上。

```bash
git clone https://github.com/Zy-Tolearn/ligrid.git && cd ligrid
npm install
npm start          # 打开 http://127.0.0.1:5178/app/
```

Windows 也可以直接双击 `启动.bat`。第一次启动会放一个示例项目（A1 mini 贴片元件盒）和一段新手教程。

## 计数法

| 量 | 单位 | 说明 |
|---|---|---|
| 格 | 42 mm | 宽、深。n 格盒外形 = n × 42 − 0.5 mm |
| 层 | 7 mm | 高。口沿高 = 层 × 7，另加 4 mm 堆叠唇；内腔深 = (层 − 1) × 7 |
| 分 | 列 × 行 | 盒内分格，左右为列、前后为行 |
| 位置码 | `A·C1` | 底板·列字母行号，取零件左前角所在格 |
| 分格序 | `A·C1-6` | 小键盘顺序：前排左起为 1，向右递增，再往后一排 |

| 类型 | 栗格码 | 例子 |
|---|---|---|
| `BX` 分格盒 | `BX-宽x深x高-列x行` | `BX-2x1x3-4x2`、`BX-2x1x2-5x2.H` |
| `LD` 盖子 | `LD-宽x深` | `LD-2x1`、`LD-2x1.S`、`LD-2x1.H` |
| `TP` 编带架 | `TP-宽x深x高-编带宽` | `TP-2x2x2-8` |
| `BP` 底板 | `BP-宽x深` / `BP-F毫米x毫米` | `BP-5x4`、`BP-F230x180`、`BP-4x3.K` |
| `CU` 定制盒 | `CU-宽x深x高` | `CU-3x1x3` |

标记：`H` 翻盖 · `M` 磁铁 · `N` 无堆叠唇 · `P` 无标签台 · `S` 叠放盖 · `L` 编带架加唇 · `K` 挂 SKÅDIS。完整规则见 [docs/SPEC.md](docs/SPEC.md)。

## 和 AI 助手一起用

两种用法，效果一样：

- **不用先装**：把[一句话开始](#一句话开始)那句发给助手，它读 `skill.md`，自己 clone、安装、跑自检。
- **已经有这个目录**：在目录里打开助手直接说需求。Claude Code 读 [`CLAUDE.md`](CLAUDE.md)，Codex 这类读 [`AGENTS.md`](AGENTS.md)，两份指向同一套工作说明。

> 帮我做一个放 0603 电容的盒子，10 种容值，放在 A 板第二排最右边，配蓝色翻盖。

> （发一张镊子放在切割垫上的照片）给镊子做个定制盒。

> 我打印机是 A1 mini，整套挂到洞洞板上，然后开始打印。

助手按同一套规矩干活：认物体 → 有参照物就换算尺寸、没有就先问卡尺读数 → 选模块、算格数 → 写进 `projects/*.json` → 自检、看预览图 → 回复 `位置码 + 栗格码`。界面开着的话，改动立刻出现在屏幕上。

## 打印

界面右侧「打印」页，或者命令行 `ligrid project`：

1. **预检**：零件重叠、超出底板、超出热床、Bambu 里选的打印机和项目不一致……都会列出来，点一下跳到对应零件；打印机不一致可以一键改。
2. **分盘**：按项目打印机的热床装箱，同色零件尽量同盘，每盘不超过 4 种颜色。
3. **耗材槽**：本机装了 Bambu Studio 的话，栗格会读它当前的耗材颜色，给每盘的颜色配最接近的 AMS 槽。
4. **在 Bambu 打开**：每盘一个 Bambu 3MF。不带打印配置，打开后沿用你在 Bambu 里选好的打印机、工艺和耗材。

> 为什么一盘一个文件？Bambu Studio 只有在 3MF 里带打印配置时才读取分盘信息，而带上它就会覆盖你自己的配置。栗格选择不碰你的配置。详见 [SPEC 5.1](docs/SPEC.md#51-送进-bambu-studio)。

推荐参数：层高 0.2、3 圈墙、15% 填充、不用支撑，PLA / PETG。

## 命令行

```bash
node cli/ligrid.mjs build BX-2x1x3-4x2 --labels "10k,4k7,100n,1u" --preview   # 单件 STL / 3MF + 预览图
node cli/ligrid.mjs project examples/a1mini-smd.json --open                    # 整个项目，用 Bambu 打开第 1 盘
node cli/ligrid.mjs check   examples/skadis-wall.json                          # 栗格码、重叠、热床尺寸
node cli/ligrid.mjs schema  BX                                                 # 查参数
node cli/ligrid.mjs import  订单.xls projects/徽章.json --project "LED 徽章"     # 导入立创订单，按标签放进分格
node cli/ligrid.mjs bom     projects/徽章.json --cat R,C --csv bom.csv           # 物料表：按种类 / 项目筛选，带位置码
node cli/ligrid.mjs where   10k                                                # 10k 电阻放在哪个盒子哪一格
node cli/ligrid.mjs theme   projects/徽章.json morandi                           # 换配色主题（拓竹官方 PLA 色）
```

全局安装后可以直接用 `ligrid`（`npm link`）。输出在 `out/`，STL / 3MF 已经是打印姿态。

## 分享你的收纳

一套收纳就是一个几 KB 的项目文件。打开[分享表单](../../issues/new?template=share.yml)，写上名称、说明和打印机，把 `projects/<名字>.json` 的内容贴进去。维护者跑一遍和你本机相同的检查、出预览图，没问题就放进模型站的社区模型。

物料的数量、型号、价格不想公开的，删掉再贴，分格标签留着就够了。应用里的一键分享正在做。

## 项目结构

```
app/          网页界面，没有构建步骤（原生 ES modules + three.js）
src/core/     几何内核：计数法、模块、排版、3MF 导出（浏览器和 Node 共用）
src/node/     Node 专用：无头渲染、Bambu Studio 探测、开窗口
src/host/     Windows 窗口外壳（WebView2，C#，打包时用系统自带的 csc 编译）
cli/          ligrid 命令行
test/         自检：流形 + 装配干涉 + 分盘导出
scripts/      截图、组件缩略图、模型站、exe 和 Linux 安装包打包
examples/     示例项目（也是模型站的官方模型）
site/         模型站（GitHub Pages）：首页引导、skill.md、官方模型画廊
docs/         规范与截图
CLAUDE.md     AI 助手的工作说明（Claude Code 读它；AGENTS.md 把别的助手也指到这里）
```

## 开发

```bash
npm run dev          # 不自动开浏览器
npm test             # 自检，PR 必须全部通过
npm run thumbs       # 重新生成组件库缩略图
npm run site         # 生成模型站的画廊和 skill.md，服务开着时在 /site/ 预览
npm run build:exe    # 打包 dist/ligrid.exe（Node SEA，当前平台；Linux 上是 dist/ligrid）
npm run build:pkg    # Linux 上：再打成 rpm + deb（需要 nfpm）
```

贡献方式见 [CONTRIBUTING.md](CONTRIBUTING.md)。新模块、新机型、实物打印反馈都欢迎。

## 致谢

- [Gridfinity](https://gridfinity.xyz/)：Zack Freedman 设计的开放收纳标准（MIT）。栗格的盒脚、底板、堆叠唇和它完全兼容。
- [manifold-3d](https://github.com/elalish/manifold)（Apache-2.0）负责全部几何运算，输出保证是流形。
- [three.js](https://threejs.org/)（MIT）负责 3D 视图。
- [Geist](https://vercel.com/font) 字体（SIL OFL 1.1），已随仓库放在 `app/fonts/`。
- [Microsoft Edge WebView2 SDK](https://www.nuget.org/packages/Microsoft.Web.WebView2)（BSD 许可）：Windows 窗口外壳，打包时下载，许可文件随 exe 一起解出（`WebView2-LICENSE.txt`）。
- SKÅDIS 孔位与挂钩尺寸参考了 SKAPA / skadisgen 等社区项目的实测数据。

IKEA 和 SKÅDIS 是 Inter IKEA Systems B.V. 的商标；Bambu Lab、Bambu Studio、AMS 是拓竹科技的商标。栗格是独立的开源项目，与它们没有关联。

## 许可

[MIT](LICENSE)
