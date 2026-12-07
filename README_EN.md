# PogoForge (探针工坊)

> **Turn any JLCEDA Pro (`.eprj3`) PCB into a JLCPCB-ready 1:1 Pogo-Pin Flashing/ICT Carrier Board, True-Polygon CNC Dogbone FR4 Locating Cradle, BOM, and Python HIL Harness in ~1 second — 100% offline, verified end-to-end inside the real official EasyEDA/JLCEDA Pro v4.1.126 headless Linux engine (`0` native DRC violations, verified 4L `.G1/.G2` & `.GKO` Gerbers).**
>
> **Track**: Tool Ecosystem Track (`工具生态赛道` — CLI · SDK · Drop-in stdio MCP · Agent Skill · CI)  
> **Contest Hashtag**: `#嘉立创EDA AI生态热身赛`  
> **Live Interactive Microscopes (Zero Install)**: [GitHub Pages Showcase](https://xinorigin.github.io/pogoforge/) · [TC1 Microscope (RA6E2 2L)](https://xinorigin.github.io/pogoforge/demo/tc1-microscope.html) · [TC2 Microscope (CyberTrack-A4 4L)](https://xinorigin.github.io/pogoforge/demo/tc2-microscope.html)

[![CI & Real-Engine lceda-pro Verify](https://github.com/XinOrigin/pogoforge/actions/workflows/ci.yml/badge.svg)](https://github.com/XinOrigin/pogoforge/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node >=20](https://img.shields.io/badge/Node.js-%3E%3D20-339933.svg)](https://nodejs.org)
[![Real-Engine Verified](https://img.shields.io/badge/EasyEDA%20Pro%20v4.1.126-0%20DRC%20%7C%204L%20Gerber%20Verified-20c997.svg)](https://github.com/XinOrigin/pogoforge/actions/runs/47797035034)

---

## Real Official EasyEDA / JLCEDA Pro v4.1.126 Headless Engine Renders (Unedited)

Every screenshot below was captured directly from the **real official `easyeda-pro-linux-x64-4.1.126`** headless binary running on GitHub Actions Ubuntu (`getCurrentRenderedAreaImage()`) after opening PogoForge's generated 2-board `.eprj3` projects, passing native `eda.pcb_Drc.checkDetailed()` (**5 mil `SAFE` rule active, `0` violations**), and exporting & verifying manufacturing Gerbers + `.xlsx` BOMs (public run: [Run #47797035034](https://github.com/XinOrigin/pogoforge/actions/runs/47797035034)):

| TC1 Carrier · `RA6E2` 2L Bring-Up Jig (`73.34×46.86 mm`, `9/9` routed, `0` native DRC) | TC1 FR4 Cradle · 0-Cu + 4× Ø2.0mm CNC Dogbones (`.GKO` `40×D01 / 2×D02`) |
| :---: | :---: |
| ![Official TC1 Carrier Render](docs/images/official-tc1-carrier.png) | ![Official TC1 Guide Plate Render](docs/images/official-tc1-guide_plate.png) |
| **TC2 Carrier · `CyberTrack-A4` 4L 108-Pin (`223/223` 4L tracks loaded + `.G1/.G2` Gerbers + `SP1–SP4` support posts, `0` native DRC)** | **TC2 FR4 Cradle · True L-Shaped Poka-Yoke + 5× Dogbones (`.GKO` `50×D01 / 2×D02`)** |
| ![Official TC2 Carrier Render](docs/images/official-tc2-carrier.png) | ![Official TC2 Guide Plate Render](docs/images/official-tc2-guide_plate.png) |

---

## Why PogoForge?

Hardware makers and NPI test engineers repeatedly hit two costly failure modes when bringing up or testing PCBAs:
1. **First-board bring-up**: Holding DuPont jumper wires onto `SWDIO`/`SWCLK`/`UART`/`3V3` pads causes slips and shorts, while hand-drawing a mirrored pogo carrier often flips bottom-side coordinates, targets slotted USB-C shield holes with negative annular rings, or places `+5V` right next to `3.3V` `SWDIO`.
2. **Production ICT bed-of-nails fixtures**: Selecting 50–150 test points must avoid tall components, enforce **IPC-9704** MLCC ceramic-capacitor strain keepouts (`>= 2.5 mm`), ban probing populated SMD fillets and solder-mask tented vias by default, balance ~8 kgf spring ejection force with interior anti-bow support posts & conflict-free M-F standoff press stackups, and mill a poka-yoke locating cradle with CNC-machinable corner reliefs.

**PogoForge** is a deterministic, zero-LLM TypeScript compiler for native JLCEDA Pro `.eprj3` / `.epcb2` / `.esch2` projects:
- **Single-Project 2-Board `.eprj3` Output** (emits full `config` `BOARD` CRDT + `META.board` linkage so JLCEDA Pro natively loads 2 boards: `CarrierPCB` & `FR4LocatingPlate`):
  1. `pcb/carrier.epcb2`: `0.000 mm` CAD registration residual carrier PCB with embedded `FOOTPRINT` + `DEVICE` + `COMPONENT` + `TOP_SILK` body outlines & Pin-1 markers + `RULE("SAFE", 5 mil)`/`RULE_TEMPLATE`/`RULE_SELECTOR`/`LAYER_PHYS`/`PREFERENCE` singletons; 4-layer inner planes use native `layerType: "SIGNAL"` (100% loaded & exported as `.G1`/`.G2` Gerbers); hardware-safe HV isolation (`highVoltageAdjacentToLogic: false`) on both `bringup` and multi-edge `ict`; deterministic 2L/4L A* escape routing (with 1-cell via clearance halo) verified by 6 exact 2D geometric DRC checks (`0` shorts).
  2. `pcb/guide_plate.epcb2`: 0-copper `1.6 mm` FR4 locating cradle cutting an inner `POLY(layerId: 11, polyType: "BOARD_OUTLINE")` cavity matching the **true DUT outline polygon** (including L-shaped poka-yoke boards like `CyberTrack-A4`) with `+0.20 mm` CNC slip fit, `Ø2.0 mm` endmill circular-arc dogbone reliefs (`min throat = 2.546 mm >= 2.2 mm`), and 4× 0-copper M3 NPTH alignment holes.
- **Complete Manufacturing & HIL Package**:
  - `fixture_bom.csv`: Distinct receptacle (`R50/R75/R100`) vs. crown (`P75-H2`/`P50-H2`) & conical (`P75-E2`/`P50-B1`) pogo pins, conflict-free **M3 M-F brass hex standoffs + underside M3×6 screws + top thumb-nut/wing-nut press-bar/press-plate**, and interior anti-bow nylon support posts (`SP1..SP4` on dense 8 kgf boards).
  - `probe_map.csv`, `hil_manifest.json`, executable Python `fixture_test.py` (`--dry-run`, `--flash-cmd`, `--probe-csv` rejecting `NaN`/`Inf`, dead `0.0V` rails & missing debug continuity, plus `--unpowered` pre-power-on gate).
  - **Zero-Chrome single-file interactive SVG/HTML 3-layer microscope (`microscope.html`)**.

---

## Architecture & Interactive Microscopes

```mermaid
flowchart LR
  A["DUT .eprj3 / .epcb2 / .esch2"] --> B["DOCHEAD CRDT Parser & Kinematics<br/>(R(+θ)·M_y Bottom Transform · Slot/Annular Guard)"]
  B --> C["Dual-Mode DFT Hardware Solver<br/>(--profile bringup | ict · --side auto)"]
  C --> D["Physical Guardrails<br/>(Ban SMD/Slot/Thin Annular · IPC-9704 MLCC · 1.5mm Grid Posts)"]
  D --> E["2L/4L Escape Router<br/>(Bringup/ICT HV Isolation + 45° Detour + 4L A* Via Halo)"]
  E --> F["2-Board .eprj3 Emitter<br/>(BOARD config · SIGNAL 4L · 5mil SAFE · POLY(11) Dogbone)"]
  F --> G["Disk Round-Trip Dual-Gate & Delta-0 Verify<br/>(MIT validate-source.js + 6-Check 2D DRC + --patch-dut Delta-0)"]
  G --> H["Deliverables: CLI · 3-Tool stdio MCP · Agent Skill · SVG Microscope · BOM/HIL"]
  G -. "Cloud Real-Engine CI" .-> I["EasyEDA / JLCEDA Pro v4.1.126 Linux Headless Engine<br/>(format validate + open/invoke Native DRC 0 + Gerber GKO/G1/G2 + PNGs)"]
```

| TC1 Interactive Microscope ([open live](https://xinorigin.github.io/pogoforge/demo/tc1-microscope.html)) | TC2 Interactive Microscope ([open live](https://xinorigin.github.io/pogoforge/demo/tc2-microscope.html)) |
| :---: | :---: |
| ![RA6E2 Bringup Microscope](docs/images/tc1-ra6e2-microscope.png) | ![CyberTrack-A4 ICT Microscope](docs/images/tc2-cybertrack-microscope.png) |

---

## 3-Minute Cold Start

Requires **Node.js >= 20** (optional Python 3 for `fixture_test.py`; zero native C++ addons, zero Chrome, zero API keys):

```bash
git clone https://github.com/XinOrigin/pogoforge.git
cd pogoforge
npm ci
npm test      # Builds TS & runs all 9 unit / E2E / Zod CLI / HIL CSV / live stdio MCP tests (~9s)
npm run demo  # Reproduces TC1-TC4 + Python HIL + microscope HTML + 2-board .eprj3 (~4s)
```

### CLI Subcommands (supports `--flag value` and `--flag=value`)

```bash
node dist/cli/index.js info   fixtures/ra6e2 [--pcb <name>] [--json]
node dist/cli/index.js plan   fixtures/ra6e2 --profile=bringup --side=auto --pogo=P75 [--json]
node dist/cli/index.js forge  fixtures/ra6e2 --out=out/ra6e2-jig --profile=bringup --pogo=P75
node dist/cli/index.js forge  fixtures/cybertrack-a4 --out=out/ct-ict --profile=ict --pogo=P50 --untent-vias --patch-dut
node dist/cli/index.js verify out/ra6e2-jig --dut fixtures/ra6e2 [--min-pitch <mm>] [--json]
python3 out/ra6e2-jig/fixture_test.py --flash-cmd
```

Exit codes: `0` pass, `2` verification/DRC/constraint failure, `3` CLI validation (`zod`) or malformed `.eprj3`/`.epcb2` input error.

---

## Reproducible Test Cases (Apache-2.0 / MIT Real Hardware Fixtures)

All bundled assets carry verbatim permissive licenses ([`fixtures/LICENSE-APACHE-2.0.txt`](fixtures/LICENSE-APACHE-2.0.txt), [`fixtures/THIRD_PARTY_LICENSES.md`](fixtures/THIRD_PARTY_LICENSES.md), [`vendor/easyeda-format-skill/LICENSE`](vendor/easyeda-format-skill/LICENSE)):

| Case | Real Fixture / Scenario | Command | Verified Result |
| :-: | :--- | :--- | :--- |
| **TC1** | `fixtures/ra6e2` (Apache-2.0, 2L, 0 NPTH) | `node dist/cli/index.js forge fixtures/ra6e2 --out out/tc1 --profile bringup --pogo P75` | Exit `0`; `73.34×46.86 mm` (<=100×100 ¥5 tier); rejects SMD `MD` & slotted `USB1.14` (`9/10` probes, **`9/9` routed**, `34/34` tracks, `4/4` vias); `HV-adjacent-to-logic: false` (`GND` guard); `2.546 mm` dogbone throat (`.GKO` `40×D01 / 2×D02`); `0.000 mm` residual; **`0` native v4.1.126 DRC violations**; HIL rejects `0V` dead rails, `NaN`, over-voltage & missing debug continuity. |
| **TC2** | `fixtures/cybertrack-a4` (Apache-2.0, 4L L-shaped, 5.5 MB, 218 comps, 11,488 tracks) | `node dist/cli/index.js forge fixtures/cybertrack-a4 --out out/tc2 --profile ict --pogo P50 --untent-vias --patch-dut` | Exit `0`; **`108/158`** probes; **`108/108` (100% routed)**; **4 interior anti-bow support posts (`SP1–SP4`)**; **`HV-adjacent-to-logic: false`**; real v4.1.126 loads **`223/223` 4L tracks (`L1:88, L2:25, L15:37, L16:73`)**, exports `.G1`/`.G2` Gerbers & L-shaped `.GKO` (`50×D01 / 2×D02`, 5 dogbones), **`0` native DRC violations**; `--patch-dut` passes **Delta-0 gate** (`deltaErrors=0, deltaWarnings=0`, `80` vias opened, DUT `POURED` SHA-256 **100% locked**). |
| **TC3** | Injected Track-Pad + Track-Via short + `PAD.layerId=15` + missing manifest | `npm test` (`tests/e2e.test.mjs`) | Caught with exact fault codes (`DRC_TRACK_PAD_CLEARANCE`, `DRC_TRACK_VIA_CLEARANCE`, `ILLEGAL_PAD_LAYER`, `MISSING_HIL_MANIFEST_FOR_POURED_PROOF`); closed-loop re-forge returns `0` faults. |
| **TC4** | Malformed `.epcb2` (`fixtures/malformed-sample.epcb2`) + bad CLI flags (`--pogo P999`, `--profile=bogus`, `--untent-vias=true`, invalid `--heights`, 0-probe board) | `node dist/cli/index.js plan fixtures/malformed-sample.epcb2 --json` | Deterministic exit `3` with structured JSON (`FATAL_INPUT_ERROR` / `CLI_VALIDATION_ERROR`, zero uncaught crashes); 0-probe board reports `0%` coverage. |
| **TC5** | Live `stdio` MCP (`StdioClientTransport` -> `dist/mcp/server.js`) | `node --test tests/mcp.test.mjs` | Annotated `dft_plan` / `dft_forge` / `dft_verify` (`readOnlyHint`), compact JSON, `bringup` + `ict`, auto-derived `minPitchMm`, and `isError: true` error handling. |

### Corpus Fuzz Testing & Cloud Official Real-Engine CI
- **Local & Remote Fuzzing**: `node scripts/fuzz-corpus.mjs` (5/5 bundled `.epcb2`) and `--fetch-remote` (19/19 real Apache-2.0/MIT `.epcb2` boards across 7 GitHub repos: `0` crashes, `0` DRC errors, `0.000 mm` residual).
- **Drop-In `.mcp.json` & Agent Skill**: Shipped at [`.mcp.json`](.mcp.json) and [`skills/pogoforge/SKILL.md`](skills/pogoforge/SKILL.md).
- **Cloud Real-Engine CI**: [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs `offline-test-and-demo` (Node 20/22) AND `cloud-lceda-pro-verify` inside the real official **`EasyEDA / JLCEDA Pro v4.1.126.e878aa07`** Linux headless engine: Phase 1 `format validate` (`0 error / 0 warning` × 4 boards) + Phase 2 live `open --headless` / `invoke` asserting `2` boards, `100%` 4L track & via load, **`0` native `5 mil SAFE` DRC violations**, verified `.G1/.G2/.GKO` Gerbers, `.xlsx` BOMs, and official PNG renders ([Run #47797035034](https://github.com/XinOrigin/pogoforge/actions/runs/47797035034)).

---

## Acceptance Rubric & Honest Limitations

See [`ACCEPTANCE.md`](ACCEPTANCE.md) for the weighted machine-verifiable G1–G5 checklist. Current limitations:
1. `.epcb2` lacks 3D component Z-height metadata; tall-part clearance uses a built-in package table + `--heights <json>` override (`assumedHeightsHash` logged).
2. Targets folder-format `.eprj3`/`.epcb2` (not legacy `.epro2` ZIPs) and 2D FR4 CNC locating frames (no 3D STEP press-plate CAD export; coherent M-F standoff & top press-bar/plate clamp hardware is specified in `fixture_bom.csv`).
3. End-to-end verified inside the real headless official Linux `EasyEDA / JLCEDA Pro v4.1.126` engine (`0` native DRC violations + verified Gerbers & PNG renders), with no physical fabricated PCB photos bundled yet.

---

**`#嘉立创EDA AI生态热身赛`** · MIT License · [中文说明 README.md](README.md) · [Live Microscopes](https://xinorigin.github.io/pogoforge/) · [Submission Checklist](docs/SUBMISSION_GUIDE.md)
