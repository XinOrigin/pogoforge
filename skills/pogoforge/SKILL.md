---
name: pogoforge
description: >-
  Deterministic DFT probe planner & 1:1 zero-offset Pogo-Pin carrier PCB + FR4 dogbone locating
  cradle (.eprj3) compiler for JLCEDA Pro / EasyEDA Pro. Use when a user wants to plan test points,
  generate a pogo-pin flashing/debugging jig (SWD/UART/USB/Power) or ICT bed-of-nails fixture from
  a .eprj3/.epcb2 board, audit fixture manufacturability, or verify carrier/guide-plate DRC offline.
---

# PogoForge (探针工坊) Agent Skill

Turn any JLCEDA Pro (`.eprj3` / `.epcb2` / `.zip` / `.epro2` with `.epcb2`, including `LINE/ARC` Layer 11 outlines) board into a 100% deterministic, JLCPCB-orderable **3-layer electromechanical Pogo-Pin Test & Bring-Up Fixture** (`carrier.epcb2` + 0-copper **1.2 mm FR4** true-polygon dogbone `guide_plate.epcb2` leaving `0.4 mm` positive DUT clamping proudness + laser-cut/3D-printable `top_press_plate.dxf/.stl/.scad`) plus channel-split procurable BOM (standard integer M-F brass standoffs + `DIN988-M3x0.5mm-SHIM` washers, crown/conical tip split & anti-bow support posts), executable Python HIL script (`openocd -f target/...`/`pyocd`/`esptool` + `--run-flash` + `probe_ref`-keyed powered/unpowered CSV gates), zoomable zero-Chrome SVG microscope, native `.eext` JLCEDA Pro extension, and interactive 3D sandwich web workbench.

## Workflow (Always Prefer Deterministic Tools Over Manual Coordinate Math)

1. **Plan First (`dft_plan` or CLI `plan`)**:
   - Default to `--profile bringup --side auto --pogo P75` for maker/embedded flashing & power self-test jigs (mines `SWD/JTAG/NRST/MD/BOOT/UART/USB/3V3/5V/GND`).
   - Use `--profile ict` for full-board production bed-of-nails coverage.
   - Inspect `plan.infeasible` certificates: populated SMD fillets (`UNSAFE_SMD_FILLET_BLOCKED`) and solder-mask tented vias (`TENTED_VIA_BLOCKED`) are blocked by default per IPC/NPI safety. Only enable `--untent-vias` or `--allow-smd-pads` after explaining the hardware tradeoff to the user.
2. **Forge 2-Board `.eprj3` (`dft_forge` or CLI `forge`)**:
   - Emits `<out>/<name>-fixture/` containing `pcb/carrier.epcb2` (real embedded `FOOTPRINT`+`DEVICE`+`COMPONENT` with TOP_SILK outlines, Pin-1 markers, `RULE`/`LAYER_PHYS`/`PREFERENCE`, safe GND-guarded SWD/Power header pinout, and 2L/4L DRC-verified routing) and `pcb/guide_plate.epcb2` (0-copper 1.2 mm FR4 true-polygon locating cradle with inner `POLY(11, BOARD_OUTLINE)`, `+0.20 mm` slip-fit & `Ø2.0 mm` CNC circular-arc dogbones with `>= 2.5 mm` throat).
   - Emits `top_press_plate.dxf`, `top_press_plate.stl` (watertight manifold), `top_press_plate.scad`, `fixture_bom.csv`, `probe_map.csv`, `fixture_test.py`, `hil_manifest.json`, and `microscope.html` (all paths returned in `dft_forge` MCP output).
   - Leaves the DUT **read-only by default** (`POURED` SHA-256 locked).
3. **Verify Independently (`dft_verify` or CLI `verify`)**:
   - Auto-derives `minPitchMm` from `hil_manifest.json` and confirms strict official MIT `validate-source.js` (`0` errors, `0` warnings), strict semantic/enum checks (`PAD.layerId ∈ {1,2,12}`), 6-check 2D geometric clearance DRC (`Track-Track`, `Track-Pad`, `Track-Via`, `Via-Pad`, `Via-Via`, `Pad-Pad`, `Board-Edge`), `0.000 mm` CAD mirror residual, and DUT `POURED` immutability.

## Drop-In Integration (Track A Hardware Agents & MCP Hosts)

The repository root ships a ready-to-use `.mcp.json` (`node dist/mcp/server.js`) so Claude Code, Cursor, Codex, Antigravity, or Track A hardware agents (`easyboard` / `wishboard` / `boardpilot`) can hand off any generated `.eprj3` directly to `dft_plan -> dft_forge -> dft_verify` with zero external API keys. **Prerequisite** (`dist/` is gitignored): run `npm ci && npm run build` in the repository root before starting your MCP host.

## CLI Quick Reference

```bash
npm ci && npm run build
node dist/cli/index.js plan   fixtures/ra6e2 --profile bringup --side auto --pogo P75 --json
node dist/cli/index.js forge  fixtures/ra6e2 --out ./out/jig --profile bringup --side auto --pogo P75
node dist/cli/index.js verify ./out/jig --dut fixtures/ra6e2 --json
```
