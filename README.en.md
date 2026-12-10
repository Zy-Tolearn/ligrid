<p align="center">
  <img src="docs/images/logo.svg" width="96" alt="LiGrid">
</p>

<h1 align="center">LiGrid 栗格</h1>

<p align="center">
  <b>Tell your AI assistant what you need. Print the whole storage set.</b><br>
  Parametric Gridfinity storage: hinged SMD bins, a parts inventory, one-click Bambu Lab plates, IKEA SKÅDIS shelves<br>
  <sub>Made by 栗子工作室 Lzi · <a href="https://space.bilibili.com/3747575941302789">bilibili</a></sub>
</p>

<p align="center">
  <a href="https://github.com/Zy-Tolearn/ligrid/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Zy-Tolearn/ligrid/ci.yml?branch=main&label=self-test" alt="self-test"></a>
  <a href="https://zy-tolearn.github.io/ligrid/"><img src="https://img.shields.io/badge/model%20site-zy--tolearn.github.io%2Fligrid-F2884A" alt="Model site"></a>
  <img src="https://img.shields.io/badge/license-MIT-0D99FF" alt="MIT">
  <img src="https://img.shields.io/badge/node-%E2%89%A520.10-3C873A" alt="Node ≥ 20.10">
  <img src="https://img.shields.io/badge/Gridfinity-compatible-F2884A" alt="Gridfinity compatible">
  <img src="https://img.shields.io/badge/Bambu%20Lab-10%20printers-1E1F22" alt="Bambu Lab">
  <img src="https://img.shields.io/badge/IKEA-SK%C3%85DIS-0058A3" alt="IKEA SKÅDIS">
</p>

<p align="center">
  <a href="https://zy-tolearn.github.io/ligrid/"><b>Model site</b></a> ·
  <a href="#start-with-one-sentence">Start with one sentence</a> ·
  <a href="#quick-start">Install</a> ·
  <a href="docs/SPEC.md">Spec (Chinese)</a> ·
  <a href="README.md">中文</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-dark.png">
    <img src="docs/images/hero.png" alt="LiGrid editor: an A1 mini SMD set with the A·C2 capacitor bin selected and its hinged lid open">
  </picture>
</p>

> **Status**: v0.4. All geometry passes the manifold and assembly-interference checks (`npm test`). The hinged lids and SKÅDIS brackets are still being validated with real prints. Photos and caliper readings in Issues are welcome.
>
> The UI and the spec are in Chinese; the codes, the CLI and the file format are language-neutral.

## Start with one sentence

Send this to an AI assistant that can run commands on your computer (Claude Code, Codex, Cursor and similar), with your own request in place of the example:

```text
Read https://zy-tolearn.github.io/ligrid/skill.md, then make me a set of hinged bins for 0402 resistors and capacitors: 10 values each. My printer is an A1 mini.
```

The assistant reads [`skill.md`](https://zy-tolearn.github.io/ligrid/skill.md), installs LiGrid, writes the project file, runs the self-test, renders a preview, and replies with a position code and a LiGrid code for every part:

```
A·A1   BX-2x1x2-5x2.H   resistors 0402
A·C1   BX-2x1x2-5x2.H   capacitors 0402
A      BP-4x4           baseplate · one A1 mini plate
```

Other things to try: a photo of your tweezers next to a coin ("make a custom bin for these"), "hang the whole set on my IKEA SKÅDIS pegboard and start printing", or an LCSC order export ("one compartment per part"; shipping details are never written to the project).

## Official models

<table>
  <tr>
    <td width="33%" align="center"><a href="https://zy-tolearn.github.io/ligrid/#kit=a1mini-smd"><img src="https://zy-tolearn.github.io/ligrid/gallery/a1mini-smd.png" alt="A1 mini SMD set"></a></td>
    <td width="33%" align="center"><a href="https://zy-tolearn.github.io/ligrid/#kit=skadis-wall"><img src="https://zy-tolearn.github.io/ligrid/gallery/skadis-wall.png" alt="SKÅDIS workbench"></a></td>
    <td width="33%" align="center"><a href="https://zy-tolearn.github.io/ligrid/#kit=smd-drawer-a"><img src="https://zy-tolearn.github.io/ligrid/gallery/smd-drawer-a.png" alt="SMD drawer A"></a></td>
  </tr>
  <tr>
    <td><b>A1 mini SMD set</b><br><sub>4×4, one plate · 10 hinged bins · 70 compartments<br><code>BP-4x4</code> · A1 mini</sub></td>
    <td><b>SKÅDIS workbench</b><br><sub>a 4×2 shelf on an IKEA SKÅDIS pegboard<br><code>BP-4x2.K</code> · A1</sub></td>
    <td><b>SMD drawer A</b><br><sub>resistors, capacitors, LEDs, tape, tweezers<br><code>BP-5x6</code> · A1</sub></td>
  </tr>
</table>

On the [model site](https://zy-tolearn.github.io/ligrid/#models) you can turn each set around, see the top view and the part list, download the project file, or copy a one-line prompt for your assistant. The project files are also in [`examples/`](examples/).

## The idea

Gridfinity tells you *where* things go. LiGrid (栗格: 栗 *lì* is the chestnut of 栗子工作室 Lzi, 格 *gé* is a grid cell; the logo is a chestnut built from grid bricks, with one brick lifted out: one cell, one thing) adds a counting system so every part and every compartment has a name you can read aloud, write down, and rebuild from:

```
A·C2   BX-2x1x2-5x2.H
│ │    │  │ │ │ │   └ flag: H = hinged lid
│ │    │  │ │ │ └──── compartments: 5 columns × 2 rows
│ │    │  │ │ └────── height: 2 layers (1 layer = 7 mm)
│ │    │  └─┴──────── width × depth: 2 × 1 grid units (1 unit = 42 mm)
│ │    └───────────── type: BX = divided bin
│ └────────────────── position: column C, row 2 (chess-style, from the front-left)
└──────────────────── baseplate A
```

The code *is* the model: paste it into the app, type it in the CLI or say it to your AI assistant, and you get the same part. `A·C2-7` addresses compartment 7 (numpad order).

## Features

- 🎛 **Figma-style editor**: layers, component library, property panel, grid-snapped dragging, undo/redo, light & dark themes.
- 🧩 **Five modules**: divided bin `BX`, lid `LD` (plug / stackable / hinged), SMD tape holder `TP`, baseplate `BP`, custom pocket bin `CU`.
- 🪝 **Hinged lids**: a 1.75 mm filament pin is the hinge. The lid stays open at about 103° and seals the dividers, so 0402 parts don't wander between compartments.
- 🖨 **Bambu Lab, one click**: beds for 10 Bambu printers. Auto plate splitting (≤ 4 colours per plate, one AMS), AMS slots matched to the filament colours you have loaded, and an "Open in Bambu Studio" button.
- 🧱 **IKEA SKÅDIS**: turn any baseplate into a pegboard shelf with flat-printed brackets. The self-test checks that the brackets slide in, hang clear of the board, and can't be pulled straight out.
- 🏷 **Engraved labels**: `4k7`, `100n`, `SOT-23` on bin fronts and lid tops.
- 🎨 **Official Bambu Lab PLA colours**: 55 Matte and Basic colours with the same values the AMS reports. Five colour themes colour each lid by what is inside the bin (resistors lemon yellow, capacitors ice blue, and so on).
- 📂 **Click a bin to open it**: the lid flips open and each compartment shows what it holds and how many. In a drawer stack, click a lower bin and the bins above lift out of the way. `T` spreads out stacked bins, `⇧T` lays out every storage set side by side.
- 📋 **Storage and parts in one place**: the left sidebar lists all your storage sets. Compartment labels are the parts list, so you can expand any bin to see what each compartment holds. Click a part to open its lid and light up its compartment, then record quantity, part number and project on the right. Filter by project or category, or search across every set. Give your AI assistant an LCSC order and it generates the bins and the parts list together (shipping details are never stored).
- 💬 **Works with AI assistants**: send a photo, describe what you need. The assistant edits `projects/*.json` and the editor updates live. Claude Code reads [`CLAUDE.md`](CLAUDE.md); Codex and others read [`AGENTS.md`](AGENTS.md), which points to the same instructions.
- 📦 **Single-file exe**: double-click, no Node required, fully offline.
- ✅ **Self-tested geometry**: manifold checks plus interference checks for bin⇄plate, bin⇄bin, bin⇄lid, the full hinge swing and bracket insertion.

<table>
  <tr>
    <td width="50%"><img src="docs/images/feat-mats.jpg" alt="An open capacitor bin with each compartment's value and quantity floating above it"><br><sub><b>Click a bin to open it</b> · every compartment shows what it holds and how many</sub></td>
    <td width="50%"><img src="docs/images/dark-print.png" alt="Print tab, dark theme"><br><sub><b>Print tab</b> · preflight, plate thumbnails, AMS slots per plate, open in Bambu Studio</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/skadis.png" alt="IKEA SKÅDIS shelf"><br><sub><b>SKÅDIS shelf</b> · the translucent board is a ghost; brackets export as separate print parts</sub></td>
    <td width="50%"><img src="docs/images/wizard.png" alt="Baseplate wizard"><br><sub><b>Baseplate wizard</b> · pick where it goes and which printer, get a plate that prints in one go</sub></td>
  </tr>
</table>

## Quick start

**Windows exe**: download `ligrid.exe` from [Releases](../../releases) and double-click it. LiGrid opens in its own window (the built-in WebView2; the app's top bar is the title bar, and the size is remembered) with no terminal; closing the window quits it. Projects are saved in `projects/` next to the exe. (The exe is unsigned, so on first run choose *More info → Run anyway*.)

**Linux packages** (x86_64): download the `.rpm` or `.deb` from Releases and install it with `sudo dnf install ./ligrid-*.rpm` or `sudo apt install ./ligrid_*.deb`. On Ubuntu, `sudo alien -i -k ligrid-*.rpm` installs the rpm. Start *LiGrid* from the app menu or run `ligrid`. It opens a Chrome / Chromium / Edge app window when one is installed (Windows Edge under WSL), otherwise the default browser. Projects live in `~/.local/share/ligrid/projects/`.

**From source** (Node.js ≥ 20.10):

```bash
git clone https://github.com/Zy-Tolearn/ligrid.git && cd ligrid
npm install
npm start          # http://127.0.0.1:5178/app/
```

The first launch adds a sample project and opens an interactive tour.

## Printing

The **Print** tab (or `ligrid project`) does four things:

1. Runs a preflight check.
2. Packs the parts onto your printer's bed.
3. Assigns AMS slots by colour.
4. Writes one Bambu 3MF per plate.

These files carry no printer, process or filament settings, so Bambu Studio keeps your own. Bambu only reads plate layout from 3MFs that include a project config, and including one would override your settings. Hence one file per plate.

Recommended: 0.2 mm layers, 3 walls, 15 % infill, no supports, PLA or PETG.

## CLI

```bash
node cli/ligrid.mjs build BX-2x1x3-4x2 --labels "10k,4k7,100n,1u" --preview
node cli/ligrid.mjs project examples/a1mini-smd.json --open
node cli/ligrid.mjs check   examples/skadis-wall.json
node cli/ligrid.mjs schema  BX
node cli/ligrid.mjs import  order.xls projects/badge.json --project "LED badge"
node cli/ligrid.mjs bom     projects/badge.json --cat R,C --csv bom.csv
node cli/ligrid.mjs theme   projects/badge.json morandi         # colour theme (official Bambu PLA colours)
node cli/ligrid.mjs where   10k
```

## Share your storage set

A storage set is a project file of a few KB. Open the [share form](../../issues/new?template=share.yml), add a name, a note and your printer, and paste the contents of `projects/<name>.json`. A maintainer runs the same check you run locally and renders a preview; if all is well, the set goes up on the model site. Remove quantities, part numbers or prices you'd rather keep private; the compartment labels are enough.

## Development

```bash
npm run dev          # server without opening a browser
npm test             # manifold + interference + plate export checks
npm run thumbs       # regenerate component thumbnails
npm run site         # build the model site gallery and skill.md; preview at /site/ while the server runs
npm run build:exe    # dist/ligrid.exe via Node SEA (dist/ligrid on Linux)
npm run build:pkg    # on Linux: also .rpm + .deb (needs nfpm)
```

See [CONTRIBUTING.md](CONTRIBUTING.md) (Chinese) for the layout and how to add a module.

## Credits

[Gridfinity](https://gridfinity.xyz/) by Zack Freedman (MIT), [manifold-3d](https://github.com/elalish/manifold) (Apache-2.0), [three.js](https://threejs.org/) (MIT), [Geist](https://vercel.com/font) (SIL OFL 1.1). The SKÅDIS hole and hook dimensions are based on community measurements from SKAPA, skadisgen and similar projects.

IKEA and SKÅDIS are trademarks of Inter IKEA Systems B.V. Bambu Lab, Bambu Studio and AMS are trademarks of Bambu Lab. LiGrid is an independent open-source project and is not affiliated with either company.

## License

[MIT](LICENSE)
