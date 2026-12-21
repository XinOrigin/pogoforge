# Third-Party Licenses & Fixture Provenance

All bundled fixtures and vendored validators in this repository are strictly permissive open-source assets (`MIT` / `Apache-2.0`). Zero unlicensed or proprietary `.eprj3` designs are redistributed. Verbatim license texts are included in `vendor/easyeda-format-skill/LICENSE` (MIT) and `fixtures/LICENSE-APACHE-2.0.txt` (Apache License 2.0, fulfilling Apache-2.0 Section 4).

1. **`vendor/easyeda-format-skill/validate-source.js`**
   - Source: `https://github.com/easyeda/easyeda-format-skill` (`main`)
   - Copyright: EasyEDA / JLCEDA Contributors
   - License: **MIT** (full text: `vendor/easyeda-format-skill/LICENSE`)
   - Modifications: Unmodified upstream script (`package.json` added with `{"type":"commonjs"}` for Node ESM interop).

2. **`fixtures/ra6e2/`** (2-Layer Multi-PCB MCU board: `RA6E2-eprj3`, 35 components, 485 tracks, 113 vias, 11 pours)
   - Source: `https://github.com/easyeda/easyeda-viewer` (`main`, `samples/RA6E2-eprj3`)
   - Copyright: EasyEDA / easyeda-viewer Contributors
   - License: **Apache-2.0** (full text: `fixtures/LICENSE-APACHE-2.0.txt`)
   - Modifications: Unmodified test fixture files redistributed for deterministic offline regression testing.

3. **`fixtures/cybertrack-a4/`** (4-Layer ESP32-S3 + 12V/5V Buck + Motor board: `CyberTrack-A4`, 218 components, 11,488 tracks, 920 vias, 12 schematic sheets)
   - Source: `https://github.com/miclle/cybertrack` (`v2`, `hardware/pcb/CyberTrack-A4`)
   - Copyright: miclle / CyberTrack Contributors
   - License: **Apache-2.0** (full text: `fixtures/LICENSE-APACHE-2.0.txt`)
   - Modifications: Unmodified test fixture files redistributed for deterministic offline regression testing.

4. **`docs/samples/*.zip`** (Browser Workbench & `.zip` CLI/SDK Subset Archives)
   - `docs/samples/ra6e2.zip`: Contains unmodified subset `RA6E2/RA6E2.eprj3` + `RA6E2/pcb/PCB1.epcb2` from `easyeda/easyeda-viewer` (`main`, `samples/RA6E2-eprj3`). License: **Apache-2.0** (`fixtures/LICENSE-APACHE-2.0.txt`).
   - `docs/samples/cybertrack-a4.zip`: Contains unmodified subset `CyberTrack-A4/CyberTrack-A4.eprj3` + `CyberTrack-A4/pcb/PCB1.epcb2` from `miclle/cybertrack` (`v2`, `hardware/pcb/CyberTrack-A4`). License: **Apache-2.0** (`fixtures/LICENSE-APACHE-2.0.txt`).

5. **Transform Reference (`src/format/geometry.ts`)**
   - Bottom-layer footprint coordinate transform (`R(+theta) * M_y` and layer remapping `1/3/5/7/9 <-> 2/4/6/8/10`) cross-verified against `easyeda/easyeda-viewer` (`Apache-2.0`, `src/core/render/pcb.ts` & `src/core/render/geom.ts`).

> **License File Verification Note**: `fixtures/LICENSE-APACHE-2.0.txt` is the verbatim official Apache License 2.0 text from `https://www.apache.org/licenses/LICENSE-2.0.txt` (11,358 bytes, including Section 8 `Limitation of Liability` and the full `APPENDIX`). Upstream `easyeda/easyeda-viewer` (`main/LICENSE`) and `miclle/cybertrack` (`v2/LICENSE`) are both 11,357 bytes and match byte-for-byte except omitting the single leading blank line.
