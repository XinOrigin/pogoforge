# PogoForge (探针工坊)

> **Turn any JLCEDA Pro (`.eprj3`) PCB into a JLCPCB-ready 1:1 Pogo-Pin Flashing/ICT Carrier Board, True-Polygon CNC Dogbone FR4 Locating Cradle, BOM, and Python HIL Harness in ~1 second — 100% offline with zero runtime LLM dependency.**
>
> **Track**: Tool Ecosystem Track (`工具生态赛道` — CLI · SDK · Drop-in stdio MCP · Agent Skill · CI)  
> **Contest Hashtag**: `#嘉立创EDA AI生态热身赛`

[![CI & Cloud lceda-pro Verify](https://github.com/XinOrigin/pogoforge/actions/workflows/ci.yml/badge.svg)](https://github.com/XinOrigin/pogoforge/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node >=20](https://img.shields.io/badge/Node.js-%3E%3D20-339933.svg)](https://nodejs.org)
[![Offline Deterministic](https://img.shields.io/badge/Runtime-100%25%20Offline%20Deterministic-20c997.svg)](#)

---

## Why PogoForge?

Hardware makers and NPI test engineers repeatedly hit two costly failure modes when bringing up or testing PCBAs:
1. **First-board bring-up**: Holding DuPont jumper wires onto `SWDIO`/`SWCLK`/`UART`/`3V3` pads causes slips and shorts, while hand-drawing a mirrored pogo carrier often flips bottom-side coordinates or places `+5V` right next to `3.3V` `SWDIO`.
2. **Production ICT bed-of-nails fixtures**: Selecting 50–150 test points must avoid tall components, enforce **IPC-9704** MLCC ceramic-capacitor strain keepouts (`>= 2.5 mm`), ban probing populated SMD fillets and solder-mask tented vias by default, balance spring ejection force with anti-bow support posts, and mill a poka-yoke locating cradle with CNC-machinable corner reliefs.

**PogoForge** is a deterministic, zero-LLM TypeScript compiler for native JLCEDA Pro `.eprj3` / `.epcb2` / `.esch2` projects:
- **Single-Project 2-Board `.eprj3` Output** (open `<out>/<name>-fixture/<name>-fixture.eprj3` directly in JLCEDA Pro):
  1. `pcb/carrier.epcb2`: `0.000 mm` CAD registration residual carrier PCB with embedded `FOOTPRINT` + `DEVICE` + `COMPONENT` + `TOP_SILK` body outlines & Pin-1 markers + `RULE`/`LAYER_PHYS`/`PREFERENCE` singletons; hardware-safe GND-guarded SWD/Power `bringup` pinouts (zero `+5V` adjacent to `SWDIO`); deterministic 2L/4L A* escape routing verified by 6 exact 2D geometric DRC checks (`0` shorts).
  2. `pcb/guide_plate.epcb2`: 0-copper `1.6 mm` FR4 locating cradle cutting an inner `POLY(layerId: 11, polyType: "BOARD_OUTLINE")` cavity matching the **true DUT outline polygon** (including L-shaped poka-yoke boards like `CyberTrack-A4`) with `+0.20 mm` CNC slip fit, `Ø2.0 mm` endmill circular-arc dogbone reliefs (`min throat = 2.546 mm >= 2.2 mm`), and 4× 0-copper M3 NPTH alignment holes.
- **Complete Manufacturing & HIL Package**:
  - `fixture_bom.csv`: Distinct receptacle (`R50/R75/R100`) vs. crown (`P75-H2`/`P50-H2` for THT barrels) & conical (`P75-E2`/`P50-B1`) pogo pins, computed M3 corner standoffs (`workingHeight - 1.6 mm`), DUT-underside-matched anti-bow support posts (`workingHeight`), and anti-ejection top hold-down clamp kit (`>= 2×` spring force).
  - `probe_map.csv`, `hil_manifest.json`, executable Python `fixture_test.py` (`--dry-run`, `--flash-cmd` generating `pyocd`/`openocd`/`esptool` commands, and `--probe-csv` validating power shorts, voltage windows, GND contact, and debug continuity).
  - **Zero-Chrome single-file interactive SVG/HTML 3-layer microscope (`microscope.html`)**.

---

## Architecture

```mermaid
flowchart LR
  A["DUT .eprj3 / .epcb2 / .esch2"] --> B["DOCHEAD CRDT Parser & Kinematics<br/>(R(+θ)·M_y Bottom Transform · RULE/LAYER_PHYS)"]
  B --> C["Dual-Mode DFT Hardware Solver<br/>(--profile bringup | ict · --side auto)"]
  C --> D["Physical Guardrails<br/>(Ban SMD/Tented Via · IPC-9704 MLCC · BBox Posts · Tip Split)"]
  D --> E["2L/4L Escape Router<br/>(GND-Guarded SWD Pinout + 45° Detour + 4L A* Via-Safe)"]
  E --> F["2-Board .eprj3 Emitter<br/>(carrier.epcb2 + True-Polygon POLY(11) Dogbone guide_plate.epcb2)"]
  F --> G["Disk Round-Trip Dual-Gate Verify<br/>(MIT validate-source.js + Strict Semantics + 6-Check 2D DRC)"]
  G --> H["Deliverables: CLI · 3-Tool stdio MCP · Agent Skill · SVG Microscope · BOM/HIL"]
  G -. "Optional Desktop / Cloud CI" .-> I["lceda-pro CLI<br/>(Ubuntu xvfb format validate / automatic offline fallback)"]
```

| TC1: `RA6E2` 2L Bring-Up Jig (`73.34×46.86 mm`, JLCPCB ¥5 tier, `9/9` routed, GND-guarded SWD) | TC2: `CyberTrack-A4` 4L 107-Pin ICT (`107/107` 100% routed + true L-shaped poka-yoke cavity) |
| :---: | :---: |
| ![RA6E2 Bringup Microscope](docs/images/tc1-ra6e2-microscope.png) | ![CyberTrack-A4 ICT Microscope](docs/images/tc2-cybertrack-microscope.png) |

---

## 3-Minute Cold Start

Requires **Node.js >= 20** (optional Python 3 for `fixture_test.py`; zero native C++ addons, zero Chrome, zero API keys):

```bash
git clone https://github.com/XinOrigin/pogoforge.git
cd pogoforge
npm ci
npm test      # Builds TS & runs all 9 unit / E2E / Zod CLI / HIL CSV / live stdio MCP tests (~6s)
npm run demo  # Reproduces TC1-TC4 + Python HIL + microscope HTML + 2-board .eprj3 (~4s)
```

Open generated projects directly in **JLCEDA Pro** (`File -> Open Project`):
- `out/demo/tc1-ra6e2-bringup/RA6E2-fixture/RA6E2-fixture.eprj3`
- `out/demo/tc2-cybertrack-ict/CyberTrack-A4-fixture/CyberTrack-A4-fixture.eprj3`

### CLI Subcommands & Options

```bash
node dist/cli/index.js info   fixtures/ra6e2 [--pcb <name>] [--json]
node dist/cli/index.js plan   fixtures/ra6e2 --profile bringup --side auto --pogo P75 [--json]
node dist/cli/index.js forge  fixtures/ra6e2 --out out/ra6e2-jig --profile bringup --pogo P75
node dist/cli/index.js forge  fixtures/cybertrack-a4 --out out/ct-ict --profile ict --pogo P50 --untent-vias --patch-dut
node dist/cli/index.js verify out/ra6e2-jig --dut fixtures/ra6e2 [--min-pitch <mm>] [--json]
python3 out/ra6e2-jig/fixture_test.py --flash-cmd
```

Exit codes: `0` pass, `2` verification/DRC/constraint failure, `3` CLI validation (`zod`) or malformed `.eprj3`/`.epcb2` input error.

---

## Reproducible Test Cases (Apache-2.0 / MIT Real Hardware Fixtures)

All bundled assets carry verbatim permissive licenses ([`fixtures/LICENSE-APACHE-2.0.txt`](fixtures/LICENSE-APACHE-2.0.txt), [`fixtures/THIRD_PARTY_LICENSES.md`](fixtures/THIRD_PARTY_LICENSES.md), [`vendor/easyeda-format-skill/LICENSE`](vendor/easyeda-format-skill/LICENSE)):

| Case | Real Fixture / Scenario | Command | Verified Result |
| :-: | :--- | :--- | :--- |
| **TC1** | `fixtures/ra6e2` (Apache-2.0, 2L, 0 NPTH) | `node dist/cli/index.js forge fixtures/ra6e2 --out out/tc1 --profile bringup --pogo P75` | Exit `0`; `73.34×46.86 mm` (<=100×100 ¥5 tier); `9/10` probes (`MD` SMD blocked); **`9/9` routed**, `HV-adjacent-to-logic: false` (`GND` guard between power & SWD); `2.546 mm` dogbone throat; `0.000 mm` residual; `0 err / 0 warn`; HIL `--probe-csv` passes valid & rejects empty/over-voltage CSVs. |
| **TC2** | `fixtures/cybertrack-a4` (Apache-2.0, 4L L-shaped, 5.5 MB, 218 comps, 11,488 tracks) | `node dist/cli/index.js forge fixtures/cybertrack-a4 --out out/tc2 --profile ict --pogo P50 --untent-vias --patch-dut` | Exit `0`; **`107/158`** probes; **`107/107` (100% routed, 0 unrouted, 0 DRC errors)**; **`TRUE_POLYGON` L-shaped poka-yoke cavity** (5 convex CNC dogbones, `2.546 mm` throat); `0.000 mm` residual; DUT `POURED` SHA-256 **100% locked**. |
| **TC3** | Injected Track-Pad + Track-Via short + `PAD.layerId=15` + missing manifest | `npm test` (`tests/e2e.test.mjs`) | Caught with exact fault codes (`DRC_TRACK_PAD_CLEARANCE`, `DRC_TRACK_VIA_CLEARANCE`, `ILLEGAL_PAD_LAYER`, `MISSING_HIL_MANIFEST_FOR_POURED_PROOF`); closed-loop re-forge returns `0` faults. |
| **TC4** | Malformed `.epcb2` (`fixtures/malformed-sample.epcb2`) + bad CLI flags (`--pogo P999`, `--profile bogus`, 0-probe board) | `node dist/cli/index.js plan fixtures/malformed-sample.epcb2 --json` | Deterministic exit `3` with structured JSON (`FATAL_INPUT_ERROR` / `CLI_VALIDATION_ERROR`, zero uncaught crashes); 0-probe board reports `0%` coverage. |
| **TC5** | Live `stdio` MCP (`StdioClientTransport` -> `dist/mcp/server.js`) | `node --test tests/mcp.test.mjs` | Annotated `dft_plan` / `dft_forge` / `dft_verify` (`readOnlyHint`), compact JSON, `bringup` + `ict`, auto-derived `minPitchMm`, and `isError: true` error handling. |

### Corpus Fuzz Testing
- Offline bundled corpus: `node scripts/fuzz-corpus.mjs` (5/5 local `.epcb2` boards, `< 2s`).
- Extended remote corpus: `node scripts/fuzz-corpus.mjs --fetch-remote` (19/19 real Apache-2.0/MIT `.epcb2` boards across 7 GitHub hardware repos, `0` crashes, `0` DRC errors, `0.000 mm` residual).

---

## Drop-In MCP Server, Agent Skill & Cloud Official CLI CI

- **Drop-In `.mcp.json`**: Shipped at repo root ([`.mcp.json`](.mcp.json)) for Cursor, Claude Code, Codex, Antigravity, and Track A hardware agents.
- **Agent Skill**: Copy [`skills/pogoforge/SKILL.md`](skills/pogoforge/SKILL.md) into your agent's skills folder.
- **Cloud Official `lceda-pro` / `easyeda-pro` CI (Verified Green)**: [`.github/workflows/ci.yml`](.github/workflows/ci.yml) passes Node 20/22 offline checks AND official Ubuntu headless (`xvfb-run`) **`EasyEDA / JLCEDA Pro v4.1.126.e878aa07` `format validate`** across all 4 generated `.epcb2` boards with **`error: 0, warning: 0, info: 0, problems: []`** ([Run #47785932703](https://github.com/XinOrigin/pogoforge/actions/runs/47785932703)).

---

## Acceptance Rubric & Honest Limitations

See [`ACCEPTANCE.md`](ACCEPTANCE.md) for the weighted machine-verifiable G1–G5 checklist. Current limitations:
1. `.epcb2` lacks 3D component Z-height metadata; tall-part clearance uses a built-in package table + `--heights <json>` override (`assumedHeightsHash` logged).
2. Targets folder-format `.eprj3`/`.epcb2` (not legacy `.epro2` ZIPs) and 2D FR4 CNC locating frames (no 3D STEP clamp CAD export; mechanical hold-down clamp hardware is specified in `fixture_bom.csv`).
3. Official cloud `v4.1.126` `format validate` passes 4/4 generated `.epcb2` boards in GitHub Actions (`0 error / 0 warning`); no physical fabricated jig photos are bundled yet.

---

**`#嘉立创EDA AI生态热身赛`** · MIT License · [中文说明 README.md](README.md) · [Submission Checklist](docs/SUBMISSION_GUIDE.md)
