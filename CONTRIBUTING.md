# 参与栗格

谢谢你愿意帮忙。栗格没有构建步骤：浏览器直接跑 `app/` 里的 ES modules，几何内核 `src/core/` 浏览器和 Node 共用。

## 跑起来

```bash
npm install
npm run dev        # http://127.0.0.1:5178/app/
npm test           # 流形 + 装配干涉 + 分盘导出，必须全部通过
```

## 目录

| 目录 | 内容 |
|---|---|
| `app/` | 网页界面：`main.js` 状态与面板，`viewer.js` three.js 视图，`print.js` 打印页，`wizard.js` 底板向导，`tour.js` 新手教程 |
| `src/core/` | 几何内核：计数法常量、各模块、排版、3MF / STL 导出（不依赖 DOM 和 Node） |
| `src/core/modules/` | 每个模块一个文件；`_bin.js` 盒体、`_hinge.js` 合页、`_skadis.js` 洞洞板挂架 |
| `src/node/` | 只在 Node 用：无头渲染 `render.js`、Bambu Studio 探测 `bambu.js`、开窗口 `window.js` |
| `src/host/` | Windows 窗口外壳 `LiGridHost.cs`（WebView2，没有系统标题栏）。`build-exe.mjs` 用 Windows 自带的 .NET Framework csc 编译，只支持 C# 5。自检：`dist/host/ligrid-host.exe --check`；`--capture out.png --url …` 在屏幕外截整个窗口 |
| `cli/` | `ligrid` 命令行 |
| `test/` | 自检 |
| `scripts/` | 截图 `shot.mjs`、组件缩略图 `thumbs.mjs`、打包 `build-exe.mjs`（exe / Linux 单文件）、`build-pkg.mjs`（rpm / deb）、图标 `logo.mjs`、WebView2 SDK 下载 `webview2.mjs` |
| `examples/` | 示例项目（也是模型站的官方模型） |
| `site/` | 模型站（GitHub Pages）：`index.html` 页面，`skill.src.md` 给 AI 助手的说明；`npm run site` 生成画廊和素材，服务开着时在 `/site/` 预览 |
| `docs/` | 规范 `SPEC.md` 与 README 截图 |

## 新增一个模块

1. 在 `src/core/modules/` 复制最接近的模块（散件盒参考 `bx.js`，实心挖槽参考 `cu.js`）。盒体一律用 `_bin.js` 的 `binShell()`，保证脚、唇、磁铁和 Gridfinity 兼容。
2. 导出对象需要：`type`（两个大写字母）、`name`、`params`（界面按它自动生成控件）、`flags`、`build(M, p, ctx)`、`info(p)`。
3. 在 `src/core/index.js` 注册：`MODULES`、`formatCode`、`parseCode` 各加一个分支；在 `src/core/scene.js` 的 `rimOf / topOf` 里补上高度。
4. `src/core/presets.js` 加预设，`npm run thumbs` 生成缩略图。
5. `test/selftest.mjs` 加构建用例和干涉检查，`npm test` 必须全部通过。
6. 在 `docs/SPEC.md` 的模块目录里补一节，`CHANGELOG.md` 记一笔。

## 改界面

- 颜色只用 `app/style.css` 顶部的 token（`--panel`、`--text-2` …），深色主题在 `:root[data-theme="dark"]` 里覆盖。
- 服务开着时截图检查（浅色、深色各一张）：
  ```bash
  node scripts/shot.mjs "http://127.0.0.1:5178/app/?p=<项目>&sel=<id>" out/ui.png
  node scripts/shot.mjs "http://127.0.0.1:5178/app/?p=<项目>&theme=dark" out/ui-dark.png
  ```
  截图默认关掉新手教程，加 `&tour=1` 截教程。PR 里附截图。

## 几何改动

- 打印件必须是流形（`npm test` 会查）。
- 涉及配合（盒⇄底板、盖⇄盒、合页、挂架）的改动，在自检里加干涉检查，并尽量附一张实物打印照片。
- 尺寸以 mm 为单位，常量放 `src/core/constants.js` 的 `SYS`。

## 提交

- 一个 PR 做一件事；说明「为什么」比「做了什么」重要。
- 代码注释中英文都可以，面向用户的文字用中文。
- 不要提交 `projects/`、`out/`、`dist/`。
