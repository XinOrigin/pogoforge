# PogoForge (探针工坊)

> **Turn any JLCEDA Pro (`.eprj3` / `.epcb2` / `.zip`) PCB into a complete 3-layer electromechanical test fixture — 1:1 Pogo-Pin Carrier Board + True-Polygon CNC Dogbone FR4 Locating Cradle + Watertight 3D Press-Plate (`.dxf`/`.stl`/`.scad`) + BOM & Python HIL Harness — in ~1 second, 100% offline in your browser or CLI, verified inside the real official EasyEDA/JLCEDA Pro v4.1.126 headless Linux engine (`0` native DRC violations, verified 4L `.G1/.G2` & `.GKO` Gerbers).**
>
> **Track**: Tool Ecosystem Track (`工具生态赛道` — Zero-Install Browser Workbench · CLI · SDK · Drop-in stdio MCP · Agent Skill · CI)  
> **Contest Hashtag**: `#嘉立创EDA AI生态热身赛`  
> **⚡ Zero-Install Live Browser Workbench**: [Launch Workbench](https://xinorigin.github.io/pogoforge/) · [1-Click Demo: RA6E2 2L](https://xinorigin.github.io/pogoforge/?demo=ra6e2) · [1-Click Demo: CyberTrack-A4 4L](https://xinorigin.github.io/pogoforge/?demo=cybertrack)  
> **🎬 Demo Video (Bilibili 1080p · `02:18`)**: [Watch Full Demo (BV1iiUfzYE3z)](https://www.bilibili.com/video/BV1iiUfzYE3z/) (local render: `docs/demo/pogoforge-demo-1080p.mp4`)

[![CI & Real-Engine lceda-pro Verify](https://github.com/XinOrigin/pogoforge/actions/workflows/ci.yml/badge.svg)](https://github.com/XinOrigin/pogoforge/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node >=20](https://img.shields.io/badge/Node.js-%3E%3D20-339933.svg)](https://nodejs.org)
[![Tests: 23/23 PASS](https://img.shields.io/badge/Tests-23%2F23%20PASS%20(TC1--TC9)-20c997.svg)](ACCEPTANCE.md)
[![Real-Engine Verified](https://img.shields.io/badge/EasyEDA%20Pro%20v4.1.126-0%20DRC%20%7C%204L%20Gerber%20Verified-20c997.svg)](https://github.com/XinOrigin/pogoforge/actions/workflows/ci.yml)
[![JLCEDA Pro .eext](https://img.shields.io/badge/JLCEDA%20Pro%20Extension-.eext%20Included-74c0fc.svg)](extension/README.md)

---

## 🧊 Zero-Click Live 3D 5-Layer Sandwich Browser Workbench (100% Client-Side Offline)

Open **[`https://xinorigin.github.io/pogoforge/`](https://xinorigin.github.io/pogoforge/)** — **0 clicks, <0.5s instant 3D exploded electromechanical sandwich simulation** (zero Node.js, zero Three.js/CDN, zero server upload):
- **Interactive 3D clamping kinematics (`docs/app/viewer-3d.js`)**: scrub `0% Clamped ↔ 100% Exploded` to inspect the 2L/4L Carrier PCB, gold spring pogo-pin compression travel & force readout, translucent `1.2 mm` FR4 dogbone cradle (`0.4 mm` DUT proudness), true-polygon DUT with 3D components, and live watertight `top_press_plate.stl` (`464` triangles).
- **Drag-and-drop folders/archives + crash-proofing**: supports `.epcb2`, recursive `.eprj3` folders, `.zip`/`.epro2`, Layer 11 `LINE/ARC` outline stitching, multi-PCB selection, bilingual legacy `.epro` guidance, and 1-click recovery buttons for tented/SMD-only boards.
- **Zoomable 2D microscope + 1-click 11-file ZIP export** (also ships as a `71.3 KB` native JLCEDA Pro `.eext` extension!).
- **One-click live deep links**:
  - 👉 **[`https://xinorigin.github.io/pogoforge/?demo=ra6e2`](https://xinorigin.github.io/pogoforge/?demo=ra6e2)** (`RA6E2` 2L Bring-Up Jig, `P75`, `9/9` routed)
  - 👉 **[`https://xinorigin.github.io/pogoforge/?demo=cybertrack`](https://xinorigin.github.io/pogoforge/?demo=cybertrack)** (`CyberTrack-A4` 4L L-shaped 108-pin ICT Fixture, `P50`, `108/108` routed)

| TC1 · `RA6E2` 2L · Live Pure-Browser 3D 5-Layer Exploded View | TC2 · `CyberTrack-A4` 4L L-Shape · Live 3D 108-Pin + 4 Posts |
| :---: | :---: |
| ![TC1 3D Exploded Sandwich](docs/images/3d-sandwich-tc1-ra6e2.png) | ![TC2 3D Exploded Sandwich](docs/images/3d-sandwich-tc2-cybertrack.png) |

---

## Real Official EasyEDA / JLCEDA Pro v4.1.126 Headless Engine Renders (Unedited)

Every screenshot below was captured directly from the **real official `easyeda-pro-linux-x64-4.1.126`** headless binary running on GitHub Actions Ubuntu (`getCurrentRenderedAreaImage()`) after opening PogoForge's generated 2-board `.eprj3` projects, passing native `eda.pcb_Drc.checkDetailed()` (**5 mil `SAFE` rule active, `0` violations**), and exporting & verifying manufacturing Gerbers + `.xlsx` BOMs + SMT CPLs (public CI runs: [GitHub Actions](https://github.com/XinOrigin/pogoforge/actions/workflows/ci.yml)):

| TC1 Carrier · `RA6E2` 2L Bring-Up Jig (`73.34×46.86 mm`, `9/9` routed, `0` native DRC) | TC1 FR4 Cradle · 0-Cu + 4× Ø2.0mm CNC Dogbones (`.GKO` `40×D01 / 2×D02`) |
| :---: | :---: |
| ![Official TC1 Carrier Render](docs/images/official-tc1-carrier.png) | ![Official TC1 Guide Plate Render](docs/images/official-tc1-guide_plate.png) |
| **TC2 Carrier · `CyberTrack-A4` 4L 108-Pin (`215/215` 4L tracks loaded + `.G1/.G2` Gerbers + `SP1–SP4` support posts, `0` native DRC)** | **TC2 FR4 Cradle · True L-Shaped Poka-Yoke + 5× Dogbones (`.GKO` `50×D01 / 2×D02`)** |
| ![Official TC2 Carrier Render](docs/images/official-tc2-carrier.png) | ![Official TC2 Guide Plate Render](docs/images/official-tc2-guide_plate.png) |

---

## Why PogoForge? Complete 3-Layer Electromechanical Sandwich

Hardware makers and NPI test engineers repeatedly hit two costly failure modes when bringing up or testing PCBAs:
1. **First-board bring-up**: Holding DuPont jumper wires onto `SWDIO`/`SWCLK`/`UART`/`3V3` pads causes slips and shorts, while hand-drawing a mirrored pogo carrier often flips bottom-side coordinates, targets slotted USB-C shield holes with negative annular rings, or places `+5V` right next to `3.3V` `SWDIO`.
2. **Production ICT bed-of-nails fixtures**: Selecting 50–150 test points must avoid tall components, enforce **IPC-9704** MLCC ceramic-capacitor strain keepouts (`>= 2.5 mm`), ban probing populated SMD fillets and solder-mask tented vias by default, balance ~8 kgf spring ejection force with interior anti-bow support posts & conflict-free M-F standoff press stackups, and fabricate a poka-yoke locating cradle plus matching top press-plate.

**PogoForge** is a deterministic, zero-LLM TypeScript compiler for native JLCEDA Pro **`.eprj3` folders / `.epcb2` (+ companion `.esch2` hints) / `.zip` (and `.epcb2`-bearing `.epro2`)** archives, emitting **ALL 3 physical layers** + manufacturing & HIL files (**11 files total**):
- **3-Layer Electromechanical Sandwich**:
  1. **Bottom — `pcb/carrier.epcb2`** (packaged with the cradle in a single 2-board `.eprj3` with full `config` `BOARD` CRDT + `META.board` linkage so JLCEDA Pro natively loads `CarrierPCB` & `FR4LocatingPlate`): 2L/4L 1:1 carrier PCB (`0.000 mm` CAD registration residual) with embedded `FOOTPRINT` + `DEVICE` + `COMPONENT` + `TOP_SILK` outlines & Pin-1 markers + `RULE("SAFE", 5 mil)`/`RULE_TEMPLATE`/`RULE_SELECTOR`/`LAYER_PHYS`/`PREFERENCE` singletons; 4-layer inner planes use native `layerType: "SIGNAL"` (100% loaded & exported as `.G1`/`.G2` Gerbers); hardware-safe HV isolation (`highVoltageAdjacentToLogic: false`) on both `bringup` and multi-edge `ict`; deterministic 2L/4L A* escape routing (with 1-cell via clearance halo) verified by 6 exact 2D geometric DRC checks (`0` shorts, `0` native DRC violations).
  2. **Middle — `pcb/guide_plate.epcb2`**: 0-copper **`1.2 mm` FR4** locating cradle (intentionally `0.4 mm` thinner than a standard `1.6 mm` DUT so PCB thickness tolerance never lets the top press-plate bottom out on the cradle instead of clamping the DUT) cutting an inner `POLY(layerId: 11, polyType: "BOARD_OUTLINE")` cavity matching the **true DUT outline polygon** (including L-shaped poka-yoke boards like `CyberTrack-A4` and Layer 11 `LINE/ARC` stitched outlines) with `+0.20 mm` CNC slip fit, `Ø2.0 mm` endmill circular-arc dogbone reliefs (`min throat = 2.546 mm >= 2.2 mm`), and 4× 0-copper M3 NPTH alignment holes.
  3. **Top — `top_press_plate.dxf` + `top_press_plate.stl` + `top_press_plate.scad`**: 1:1 aligned to the 4× Ø3.4 mm `MH1..MH4` M3 stud slip holes with an interior component-relief window (`RELIEF_WINDOW`), automatically sized to `3.0 mm` (cast acrylic/FR4 for `<= 3.0 kgf`) or `4.0 mm` (FR4/aluminum for `> 3.0 kgf`):
     - `top_press_plate.dxf`: universal R12 (`AC1009`) laser-cut / CNC DXF;
     - `top_press_plate.stl`: **watertight manifold** 3D-printable mesh verified for **`0` open edges**, exact **`V-E+F = 2-2g`** Euler topology, zero `NaN`/`Infinity`, and positive volume;
     - `top_press_plate.scad`: parametric OpenSCAD source for custom press-plunger tweaks.
- **Complete Manufacturing & HIL Deliverables (11-file package)**:
  - `fixture_bom.csv`: Channel-split (`JLCPCB_PCB_FAB` / `THT_HAND_SOLDER` / `MECH_CNC_3D_PRINT` / `MECH_FASTENER`), distinct receptacle (`R50/R75/R100`) vs. crown (`P75-H2`/`P50-H2`) & conical (`P75-E2`/`P50-B1`) pogo pins, procurable **standard integer M3 M-F brass hex standoffs + `DIN988-M3x0.5mm-SHIM` washers + underside M3×6 screws + top thumb-nut/wing-nut clamp onto the top press-plate**, LCSC pin-header family hints, and interior anti-bow nylon support posts (`SP1..SP4` on dense 8 kgf boards).
  - `probe_map.csv`, `hil_manifest.json`, executable Python `fixture_test.py` (`--dry-run`, `--flash-cmd`, `--probe-csv` rejecting `NaN`/`Inf`, dead `0.0V` rails & missing debug continuity, plus `--unpowered` pre-power-on gate).
  - **Zero-Chrome single-file interactive SVG/HTML 3-layer microscope (`microscope.html`)**.

---

## Architecture & Interactive Microscopes

```mermaid
flowchart LR
  A["DUT .eprj3 / .epcb2 (+ .esch2 hints) / .zip"] --> B["DOCHEAD CRDT Parser & Kinematics<br/>(R(+θ)·M_y Bottom Transform · Slot/Annular Guard · .zip/.epro2)"]
  B --> C["Dual-Mode DFT Hardware Solver<br/>(--profile bringup | ict · --side auto)"]
  C --> D["Physical Guardrails<br/>(Ban SMD/Slot/Thin Annular · IPC-9704 MLCC · 1.5mm Grid Posts)"]
  D --> E["2L/4L Escape Router<br/>(Bringup/ICT HV Isolation + 45° Detour + 4L A* Via Halo)"]
  E --> F["3-Layer Electromechanical Emitter<br/>(2-Board .eprj3 Carrier+Dogbone + Press-Plate .dxf/.stl/.scad)"]
  F --> G["Round-Trip Dual-Gate & Topology Verify<br/>(MIT validate-source.js + 6-Check 2D DRC + V-E+F=2-2g Watertight STL)"]
  G --> H["Deliverables: 180KB Offline Browser Workbench · 11-File ZIP · CLI · MCP · Skill"]
  G -. "Cloud Real-Engine CI" .-> I["EasyEDA / JLCEDA Pro v4.1.126 Linux Headless Engine<br/>(format validate + open/invoke Native DRC 0 + Gerber GKO/G1/G2 + PNGs)"]
```

| TC1 Interactive Microscope ([live workbench](https://xinorigin.github.io/pogoforge/?demo=ra6e2) · [static](https://xinorigin.github.io/pogoforge/demo/tc1-microscope.html)) | TC2 Interactive Microscope ([live workbench](https://xinorigin.github.io/pogoforge/?demo=cybertrack) · [static](https://xinorigin.github.io/pogoforge/demo/tc2-microscope.html)) |
| :---: | :---: |
| ![RA6E2 Bringup Microscope](docs/images/tc1-ra6e2-microscope.png) | ![CyberTrack-A4 ICT Microscope](docs/images/tc2-cybertrack-microscope.png) |

---

## 3-Minute Cold Start

Requires **Node.js >= 20** (optional Python 3 for `fixture_test.py`; zero native C++ addons, zero Chrome, zero API keys):

```bash
git clone https://github.com/XinOrigin/pogoforge.git
cd pogoforge
npm ci
npm run build:web  # Builds the pure-browser offline core docs/app/pogoforge-web.js
npm run build:eext # Packages the native JLCEDA Pro extension dist/pogoforge-lceda-extension.eext (71.3 KB)
npm test           # Builds TS & runs all 23 unit / parser LINE-ARC / E2E / 3D CAD / .eext / live MCP tests (TC1–TC9)
npm run demo      # Reproduces TC1–TC4 + 3-layer CAD (.eprj3 + .dxf/.stl/.scad) + Python HIL + microscope (~4s)
```

### CLI Subcommands (accepts `.eprj3` folder, `.epcb2`, or `.zip`/`.epro2`; supports `--flag value` and `--flag=value`)

```bash
node dist/cli/index.js info   fixtures/ra6e2 [--pcb <name>] [--json]
node dist/cli/index.js plan   fixtures/ra6e2 --profile=bringup --side=auto --pogo=P75 [--json]
node dist/cli/index.js forge  fixtures/ra6e2 --out=out/ra6e2-jig --profile=bringup --pogo=P75
node dist/cli/index.js forge  docs/samples/ra6e2.zip --out=out/ra6e2-zip --profile=bringup --pogo=P75
node dist/cli/index.js forge  fixtures/cybertrack-a4 --out=out/ct-ict --profile=ict --pogo=P50 --untent-vias --patch-dut
node dist/cli/index.js verify out/ra6e2-jig --dut fixtures/ra6e2 [--min-pitch <mm>] [--json]
python3 out/ra6e2-jig/fixture_test.py --flash-cmd
```

Exit codes: `0` pass, `2` verification/DRC/constraint failure, `3` CLI validation (`zod`) or malformed `.eprj3`/`.epcb2`/`.zip` input error.

---

## Reproducible Test Cases (TC1–TC9, 23/23 Tests PASS)

All bundled real hardware fixtures carry verbatim permissive licenses ([`fixtures/LICENSE-APACHE-2.0.txt`](fixtures/LICENSE-APACHE-2.0.txt), [`fixtures/THIRD_PARTY_LICENSES.md`](fixtures/THIRD_PARTY_LICENSES.md), [`vendor/easyeda-format-skill/LICENSE`](vendor/easyeda-format-skill/LICENSE)); locally verified **23/23 tests PASS**:

| Case | Real Fixture / Scenario | Command | Verified Result |
| :-: | :--- | :--- | :--- |
| **TC1** | `fixtures/ra6e2` (Apache-2.0, 2L, 0 NPTH) | `node dist/cli/index.js forge fixtures/ra6e2 --out out/tc1 --profile bringup --pogo P75` | Exit `0`; `73.34×46.86 mm` (<=100×100 ¥5 tier); rejects SMD `MD` & slotted `USB1.14` (`9/10` probes, **`9/9` routed**, `34/34` tracks, `4/4` vias); `HV-adjacent-to-logic: false` (`GND` guard); `2.546 mm` dogbone throat (`.GKO` `40×D01 / 2×D02`); `0.000 mm` residual; **`0` native v4.1.126 DRC violations**; HIL rejects `0V` dead rails, `NaN`, over-voltage & missing debug continuity. |
| **TC2** | `fixtures/cybertrack-a4` (Apache-2.0, 4L L-shaped, 5.5 MB, 218 comps, 11,488 tracks) | `node dist/cli/index.js forge fixtures/cybertrack-a4 --out out/tc2 --profile ict --pogo P50 --untent-vias --patch-dut` | Exit `0`; `124.00×107.36 mm` (4L), **`108/158`** probes; **`108/108` (100% routed)**; **4 interior anti-bow support posts (`SP1–SP4`, min `4.80 mm >= 3.71 mm` screw courtyard)**; **`HV-adjacent-to-logic: false`**; real v4.1.126 loads **`215/215` 4L tracks (`L1:88, L2:24, L15:37, L16:66`)**, exports `.G1`/`.G2` Gerbers, SMT CPL & L-shaped `.GKO` (`50×D01 / 2×D02`, 5 dogbones), **`0` native DRC violations**; `--patch-dut` passes **Delta-0 gate** (`deltaErrors=0, deltaWarnings=0`, `80` vias opened, DUT `POURED` SHA-256 **100% locked**). |
| **TC3** | Injected Track-Pad + Track-Via short + `PAD.layerId=15` + missing manifest | `npm test` (`tests/e2e.test.mjs`) | Caught with exact fault codes (`DRC_TRACK_PAD_CLEARANCE`, `DRC_TRACK_VIA_CLEARANCE`, `ILLEGAL_PAD_LAYER`, `MISSING_HIL_MANIFEST_FOR_POURED_PROOF`); closed-loop re-forge returns `0` faults. |
| **TC4** | Malformed `.epcb2` (`fixtures/malformed-sample.epcb2`) + bad CLI flags (`--pogo P999`, `--profile=bogus`, `--untent-vias=true`, invalid `--heights`, 0-probe board) | `node dist/cli/index.js plan fixtures/malformed-sample.epcb2 --json` | Deterministic exit `3` with structured JSON (`FATAL_INPUT_ERROR` / `CLI_VALIDATION_ERROR`, zero uncaught crashes); 0-probe board reports `0%` coverage. |
| **TC5** | Live `stdio` MCP (`StdioClientTransport` -> `dist/mcp/server.js`) | `node --test tests/mcp.test.mjs` | Annotated `dft_plan` / `dft_forge` / `dft_verify` (`readOnlyHint`), compact JSON, `bringup` + `ict`, auto-derived `minPitchMm`, and `isError: true` error handling. |
| **TC6** | Watertight manifold 3D top press-plate CAD (`.dxf` / `.stl` / `.scad`) on TC1 (`3.0 mm`) & TC2 (`4.0 mm`) | `node --test tests/press-plate-web.test.mjs` | Verifies R12 `AC1009` DXF (4× Ø3.4 mm `MH1..MH4` `CIRCLE` entities + `RELIEF_WINDOW` layer), **watertight manifold STL** (`openEdges === 0`, `manifold: true`, exact `V-E+F = 2-2g` topology, zero `NaN`/`Infinity`, positive volume, exact facet count), and parametric OpenSCAD (`linear_extrude` + `MH1..MH4`) at `3.0 mm` (TC1) & `4.0 mm` (TC2). |
| **TC7** | Direct `.zip` input (`docs/samples/ra6e2.zip`, `cybertrack-a4.zip`) + minified `180 KB` browser bundle (`docs/app/pogoforge-web.js`) parity & 11-file ZIP export | `node --test tests/press-plate-web.test.mjs` | CLI & SDK load `.zip` directly (`9/9` routed); minified browser bundle compiles `RA6E2` (`9/9`) & `CyberTrack-A4` (`4L`, `108/108`, `SP1–SP4`, `HV-Logic: false`, `0.000 mm` residual, `0` errors, watertight STL) in-memory; `buildFixtureZipBytes()` packs and verifies all **11 deliverables**. |
| **TC8** | Hardware stackup, skewed multi-edge sizing (`allowSmdPads=true`), dual-side projection collision guard & underside M3 screw-head courtyard | `node --test tests/press-plate-web.test.mjs` | Pre-buckets skewed 110-pin edges before carrier sizing (`0` `MH1..MH4` collisions); dual-side mode guards carrier-XY overlap; enforces `>= 3.71 mm` P50 screw courtyard on `SP1–SP4`, `1.2 mm` FR4 cradle (`0.4 mm` DUT clamping proudness), and procurable integer M-F standoffs + `DIN988-M3x0.5mm-SHIM`. |
| **TC9** | 3D 5-layer scene payload, native JLCEDA Pro `.eext` extension, Layer 11 `LINE/ARC` outline stitching & `verify --eda-drc` fallback | `node --test tests/press-plate-web.test.mjs tests/format.test.mjs` | Verifies `scene3d` L-shaped outline + dogbone cavity + raw STL mesh, builds & validates `71.3 KB` native `.eext` extension (`extension.json` + pure-JS bundle), stitches `LINE/ARC` outlines accurately, shows bilingual legacy `.epro` guidance, and runs `verify --eda-drc` with graceful offline degradation. |

### Corpus Fuzz Testing, Native `.eext` Extension & Cloud Official Real-Engine CI
- **Local & Remote Fuzzing**: `node scripts/fuzz-corpus.mjs` (5/5 bundled `.epcb2`) and `--fetch-remote` (clones **5 external MIT repos** + **2 bundled Apache-2.0 repos** = **7 repos / 19 real `.epcb2` boards**: `0` crashes, `0` DRC errors, `0.000 mm` residual).
- **Native JLCEDA Pro Extension (`.eext`), Drop-In `.mcp.json` & Agent Skill**: Shipped at [`extension/`](extension/README.md) (`npm run build:eext` → `dist/pogoforge-lceda-extension.eext`, or download from [GitHub Releases](https://github.com/XinOrigin/pogoforge/releases); `v1.0.1` assets pending publish), [`.mcp.json`](.mcp.json) (**prerequisite**: run `npm ci && npm run build` first since `dist/` is gitignored; `dft_forge` returns full 3-layer press-plate paths & manifold stats), and [`skills/pogoforge/SKILL.md`](skills/pogoforge/SKILL.md).
- **Cloud Real-Engine CI**: [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs `offline-test-and-demo` (Node 20/22, `build:web`, `build:eext`, **23/23 tests**) AND `cloud-lceda-pro-verify` inside the real official **`EasyEDA / JLCEDA Pro v4.1.126.e878aa07`** Linux headless engine: Phase 1 `format validate` (`0 error / 0 warning` × 4 boards) + Phase 2 live `open --headless` / `invoke` asserting `2` boards, `100%` 4L track (`215/215`) & via load, **`0` native `5 mil SAFE` DRC violations**, verified `.G1/.G2/.GKO` Gerbers, `.xlsx` BOMs, SMT CPLs, and official PNG renders ([CI Workflows](https://github.com/XinOrigin/pogoforge/actions/workflows/ci.yml)).

---

## Acceptance Rubric & Honest Limitations

See [`ACCEPTANCE.md`](ACCEPTANCE.md) for the weighted machine-verifiable G1–G5 checklist. Current limitations:
1. **3D press-plate CAD (`.dxf`/`.stl`/`.scad`) is now included, with no physical soldered jig photos yet**: all 3 physical layers are generated and end-to-end verified inside the real headless official Linux `EasyEDA / JLCEDA Pro v4.1.126` engine (`0` native DRC violations + verified Gerbers & PNG renders), though no physical fabricated/soldered fixture photos are bundled yet.
2. **Component Z-height metadata**: `.epcb2` carries no 3D component Z-height metadata; tall-part clearance uses the built-in package table + `--heights <json>` override (`assumedHeightsHash` logged).
3. **Format & ultra-dense limits**: targets JLCEDA Pro `.eprj3` folders, standalone `.epcb2` files, and `.zip`/`.epro2` archives containing `.epcb2`/`.eprj3` (not legacy Standard Edition formats); if an extreme 150+ pin board saturates 4-layer channels, unrouted nets are honestly flagged `UNROUTED` rather than forcing shorts.

---

**`#嘉立创EDA AI生态热身赛`** · MIT License · [中文说明 README.md](README.md) · [Live Browser Workbench](https://xinorigin.github.io/pogoforge/) · [Submission Checklist](docs/SUBMISSION_GUIDE.md)
