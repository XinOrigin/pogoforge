# Third-Party Licenses & Fixture Provenance

All bundled fixtures and vendored validators in this repository are strictly permissive open-source assets (`MIT` / `Apache-2.0`). Zero unlicensed or proprietary `.eprj3` designs are redistributed.

1. **`vendor/easyeda-format-skill/validate-source.js`**
   - Source: `https://github.com/easyeda/easyeda-format-skill` (`main`)
   - License: **MIT** (see `vendor/easyeda-format-skill/LICENSE`)
2. **`fixtures/ra6e2/`** (2-Layer Multi-PCB MCU board: `RA6E2-eprj3`, 35 components, 485 lines, 113 vias, 11 pours)
   - Source: `https://github.com/easyeda/easyeda-viewer` (`main`, `samples/RA6E2-eprj3`)
   - License: **Apache-2.0**
3. **`fixtures/cybertrack-a4/`** (4-Layer ESP32-S3 + 12V/5V Buck + Motor board: `CyberTrack-A4`, 218 components, 11,488 lines, 920 vias, 11 schematic sheets)
   - Source: `https://github.com/miclle/cybertrack` (`v2`, `hardware/pcb/CyberTrack-A4`)
   - License: **Apache-2.0**
4. **Transform Reference (`src/format/geometry.ts`)**
   - Bottom-layer footprint coordinate transform (`R(+theta) * M_y` and layer remapping `1/3/5/7/9 <-> 2/4/6/8/10`) cross-verified against `easyeda/easyeda-viewer` (`Apache-2.0`, `src/core/render/pcb.ts` & `src/core/render/geom.ts`).
