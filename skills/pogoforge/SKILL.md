---
name: pogoforge
description: >-
  Deterministic DFT probe planner & 1:1 zero-offset Pogo-Pin carrier PCB + FR4 dogbone locating
  plate (.eprj3) compiler for JLCEDA Pro / EasyEDA Pro. Use when a user wants to plan test points,
  generate a pogo-pin flashing/debugging jig (SWD/UART/USB/Power) or ICT bed-of-nails fixture from
  a .eprj3/.epcb2 board, audit fixture manufacturability, or verify carrier/guide-plate DRC offline.
---

# PogoForge 2.0 (探针工坊) Agent Skill

Use this skill to turn any JLCEDA Pro (`.eprj3` / `.epcb2`) board into a 100% deterministic, JLCPCB-orderable **2-board FR4 Pogo-Pin Test & Bring-Up Fixture** (`carrier.epcb2` + 1.6 mm FR4 `guide_plate.epcb2`) plus BOM, Python HIL test script, and zero-Chrome SVG/HTML microscope viewer.

## Workflow (Always Prefer Deterministic Tools Over Manual Coordinate Math)

1. **Plan First (`dft_plan` or `pogoforge plan`)**:
   - Default to `--profile bringup --side auto --pogo P75` for maker/embedded flashing & power self-test jigs (mines `SWD/JTAG/NRST/MD/BOOT/UART/USB/3V3/5V/GND`).
   - Use `--profile ict` for full-board production bed-of-nails coverage.
   - Inspect `plan.infeasible` certificates: populated SMD fillets (`UNSAFE_SMD_FILLET_BLOCKED`) and solder-mask tented vias (`TENTED_VIA_BLOCKED`) are blocked by default per IPC/NPI safety. Only enable `--untent-vias` or `--allow-smd-pads` after explaining the hardware tradeoff to the user.
2. **Forge 2-Board `.eprj3` (`dft_forge` or `pogoforge forge`)**:
   - Emits `<out>/<name>-fixture/` containing `pcb/carrier.epcb2` (real embedded `FOOTPRINT`+`DEVICE`+`COMPONENT` BOM/CPL records, 2L/4L DRC-verified routing) and `pcb/guide_plate.epcb2` (0-copper 1.6 mm FR4 locating plate with `+0.20 mm` CNC slip-fit & `Ø2.0 mm` dogbone corner reliefs).
   - Emits `fixture_bom.csv` (including computed M3 brass standoff lengths), `probe_map.csv`, `fixture_test.py`, `hil_manifest.json`, and `microscope.html`.
   - Leaves the DUT **read-only by default** (`POURED` SHA-256 locked).
3. **Verify Independently (`dft_verify` or `pogoforge verify`)**:
   - Confirms strict official MIT `validate-source.js` (`0` errors, `0` warnings), strict semantic/enum checks (`PAD.layerId ∈ {1,2,12}`), exact 2D geometric clearance DRC, `0.000 mm` CAD mirror residual, and DUT `POURED` immutability.

## CLI Quick Reference

After `npm ci && npm run build` (or `npm link` to expose `pogoforge` globally):

```bash
node dist/cli/index.js plan   <dut.eprj3> --profile bringup --side auto --pogo P75 --json
node dist/cli/index.js forge  <dut.eprj3> --out ./out/jig --profile bringup --side auto --pogo P75
node dist/cli/index.js verify ./out/jig --dut <dut.eprj3> --json
```

## MCP Configuration (`stdio`)

```json
{
  "mcpServers": {
    "pogoforge": {
      "command": "node",
      "args": ["/path/to/jlceda-ai-agent/dist/mcp/server.js"]
    }
  }
}
```
