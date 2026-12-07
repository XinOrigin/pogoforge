# PogoForge 2.0 — Deterministic DFT & 1:1 Pogo-Pin Fixture Compiler for JLCEDA Pro

> **Track:** Tool Ecosystem (`工具生态赛道`) · **Tag:** `#嘉立创EDA AI生态热身赛`  
> **Runtime:** 100% Offline Deterministic Node.js ≥ 20 (Zero runtime LLMs, zero Chrome, zero native add-ons)

PogoForge 2.0 compiles real JLCEDA Pro / EasyEDA Pro (`.eprj3` / `.epcb2`) PCBs into a **JLCPCB-orderable 2-board FR4 sandwich test & flashing fixture** in `<1.5s`:
1. **`pcb/carrier.epcb2`** — 1:1 zero-offset (`0.000 mm` CAD residual) mirrored carrier PCB with real embedded `FOOTPRINT` + `DEVICE` + `COMPONENT` + `PAD_NET` (LCSC part numbers included for non-empty BOM/CPL), 2L/4L DRC-verified escape routing, and silkscreen labels.
2. **`pcb/guide_plate.epcb2`** — 0-copper 1.6 mm FR4 locating plate using official `FILL(layerId: 12, fillStyle: "SOLID")` milled DUT cradle with `+0.20 mm` CNC slip-fit clearance, `Ø2.0 mm` endmill dogbone corner reliefs, and matched 4× M3 mounting holes.
3. **Production & HIL Artifacts** — `fixture_bom.csv` (auto-calculated M3 brass standoff length), `probe_map.csv`, executable Python `fixture_test.py` + `hil_manifest.json`, and zero-Chrome interactive `microscope.html`.

## Quick Start (<3 Minutes on a Clean Machine)

```bash
npm ci
npm test      # 9 unit, E2E (4 scenarios), and live stdio MCP tests (~5.5s)
npm run demo  # End-to-end demo across RA6E2 (2L), CyberTrack-A4 (4L), fault injection, and malformed input
```

## Verified Benchmarks

- **Real Hardware Fuzz Suite (`scripts/fuzz-corpus.mjs --fetch-remote`):** **19 / 19** real Apache-2.0/MIT `.epcb2` boards passed (`0` crashes, `0.000 mm` mirror residual, `0` official schema errors/warnings, `0` geometric DRC shorts).
- **Cloud Official JLCEDA Pro CLI Check:** See `.github/workflows/ci.yml` and `scripts/cloud-verify-lceda.sh` for automated Linux `lceda-pro format validate` verification.

See the full Chinese documentation in [`README.md`](README.md) and machine-verifiable [`ACCEPTANCE.md`](ACCEPTANCE.md).
