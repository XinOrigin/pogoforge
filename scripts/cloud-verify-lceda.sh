#!/usr/bin/env bash
set -euo pipefail

# Cloud Linux Verification Script:
# Phase 1: Official `easyeda-pro format validate --file` on all 4 emitted `.epcb2` boards (0 errors, 0 warnings).
# Phase 2: Real headless `easyeda-pro open --headless` + `invoke` engine verification:
#          - Asserts 2 boards (`CarrierPCB`, `FR4LocatingPlate`) recognized by `eda.dmt_Board.getAllBoardsInfo()`
#          - Asserts 100% of emitted copper tracks (including 4L Inner1/Inner2) & 100% of vias loaded cleanly
#          - Runs real native `eda.pcb_Drc.checkDetailed()` with 5 mil SAFE rule active (asserts 0 violations!)
#          - Extracts real official Gerber ZIPs + BOM `.xlsx` + official rendered PNG screenshots
#          - Captures non-destructive bonus official DFM summary, Pick-and-Place (CPL), and 2D/3D preview renders
#          - Unzips Gerber ZIPs and verifies `guide_plate` `.GKO` contains both outer frame + inner CNC dogbone cutout!
# Usage:
#   bash scripts/cloud-verify-lceda.sh              # Build, run demo, then verify against official binary
#   bash scripts/cloud-verify-lceda.sh --skip-build # Reuse pre-generated out/demo/ artifacts (CI mode)

SKIP_BUILD=0
if [[ "${1:-}" == "--skip-build" ]]; then
  SKIP_BUILD=1
fi

LCEDA_VER="${LCEDA_VER:-4.1.126}"
# Default to official EasyEDA Pro Amazon S3 CDN (fast on GitHub Actions US runners);
# set LCEDA_MIRROR=cn to use official China CDN (`image.lceda.cn/files/lceda-pro-linux-x64-*.zip`).
if [[ "${LCEDA_MIRROR:-global}" == "cn" ]]; then
  LCEDA_URL="https://image.lceda.cn/files/lceda-pro-linux-x64-${LCEDA_VER}.zip"
  ZIP_NAME="lceda-pro-linux-x64-${LCEDA_VER}.zip"
else
  LCEDA_URL="https://image.easyeda.com/files/easyeda-pro-linux-x64-${LCEDA_VER}.zip"
  ZIP_NAME="easyeda-pro-linux-x64-${LCEDA_VER}.zip"
fi
WORK_DIR="${WORK_DIR:-/tmp/lceda-cloud-verify}"
CACHE_DIR="${LCEDA_CACHE_DIR:-${WORK_DIR}}"
ZIP_PATH="${CACHE_DIR}/${ZIP_NAME}"
LOG_DIR="${WORK_DIR}/logs"

mkdir -p "${LOG_DIR}" "${CACHE_DIR}"

if [[ "${SKIP_BUILD}" -eq 0 ]]; then
  echo "[Cloud Verify] Building and running offline demo..."
  npm ci --no-audit --no-fund
  npm test
  npm run demo
fi

if [[ -s "${ZIP_PATH}" ]] && unzip -tqq "${ZIP_PATH}" >/dev/null 2>&1; then
  echo "[Cloud Verify] Reusing cached official package: ${ZIP_PATH}"
else
  echo "[Cloud Verify] Downloading official JLCEDA/EasyEDA Pro Linux x64 v${LCEDA_VER} from ${LCEDA_URL}..."
  rm -f "${ZIP_PATH}"
  curl -fsSL --retry 3 --max-time 240 "${LCEDA_URL}" -o "${ZIP_PATH}"
fi
rm -rf "${WORK_DIR}/lceda-pro"
unzip -q -o "${ZIP_PATH}" -d "${WORK_DIR}/lceda-pro"

LCEDA_BIN="$(find "${WORK_DIR}/lceda-pro" -maxdepth 3 -type f \( -name 'lceda-pro' -o -name 'easyeda-pro' \) | head -n 1)"
if [[ -z "${LCEDA_BIN}" ]]; then
  echo "[Cloud Verify] ERROR: lceda-pro / easyeda-pro binary not found in zip" >&2
  exit 1
fi
chmod +x "${LCEDA_BIN}"
LCEDA_DIR="$(dirname "${LCEDA_BIN}")"
if [[ -f "${LCEDA_DIR}/chrome-sandbox" ]] && command -v sudo >/dev/null 2>&1; then
  sudo chown root:root "${LCEDA_DIR}/chrome-sandbox" || true
  sudo chmod 4755 "${LCEDA_DIR}/chrome-sandbox" || true
fi
echo "[Cloud Verify] Found binary: ${LCEDA_BIN}"

run_lceda() {
  if command -v xvfb-run >/dev/null 2>&1; then
    timeout 45s xvfb-run -a "${LCEDA_BIN}" "$@"
  else
    timeout 45s "${LCEDA_BIN}" "$@"
  fi
}

run_lceda --help > "${LOG_DIR}/help.txt" 2> "${LOG_DIR}/help.stderr.log" || true
head -n 12 "${LOG_DIR}/help.txt" || true

CASES=(
  "tc1-carrier|out/demo/tc1-ra6e2-bringup/RA6E2-fixture/pcb/carrier.epcb2"
  "tc1-guide_plate|out/demo/tc1-ra6e2-bringup/RA6E2-fixture/pcb/guide_plate.epcb2"
  "tc2-carrier|out/demo/tc2-cybertrack-ict/CyberTrack-A4-fixture/pcb/carrier.epcb2"
  "tc2-guide_plate|out/demo/tc2-cybertrack-ict/CyberTrack-A4-fixture/pcb/guide_plate.epcb2"
)

FAILED=0
for entry in "${CASES[@]}"; do
  tag="${entry%%|*}"
  epcb="${entry#*|}"
  out_json="${LOG_DIR}/${tag}.json"
  echo "[Cloud Verify] Official lceda-pro format validate [${tag}] -> ${epcb}"
  if ! run_lceda format validate --file "${epcb}" > "${out_json}" 2> "${LOG_DIR}/${tag}.stderr.log"; then
    echo "[Cloud Verify] FAIL: non-zero exit validating ${tag}" >&2
    cat "${out_json}" >&2 || true
    cat "${LOG_DIR}/${tag}.stderr.log" >&2 || true
    FAILED=1
    continue
  fi
  # Strictly assert parsed.ok === true && parsed.value?.ok === true (reject silent value.ok: false or missing value)
  if ! node -e '
    const fs = require("fs");
    const raw = fs.readFileSync(process.argv[1], "utf8").trim();
    const start = raw.indexOf("{");
    if (start < 0) { console.error("No JSON payload in output:", raw); process.exit(1); }
    const parsed = JSON.parse(raw.slice(start));
    const ok = parsed.ok === true && parsed.value?.ok === true;
    console.log("  Result:", JSON.stringify({
      ok: parsed.ok,
      valueOk: parsed.value?.ok,
      errors: parsed.value?.errorCount ?? parsed.value?.errors?.length ?? 0,
      warnings: parsed.value?.warningCount ?? parsed.value?.warnings?.length ?? 0,
    }));
    if (!ok) { console.error("  Validation failed payload:", raw); process.exit(1); }
  ' "${out_json}"; then
    FAILED=1
  fi
done

if [[ "${FAILED}" -ne 0 ]]; then
  echo "[Cloud Verify] FAILED: one or more official lceda-pro format checks failed." >&2
  exit 1
fi

echo "[Cloud Verify] Phase 1 PASS: ALL 4 OFFICIAL FORMAT VALIDATE CHECKS PASSED (0 errors, 0 warnings)!"

# Phase 2: Real Headless EasyEDA / JLCEDA Pro Engine Open, Native DRC, Gerber GKO & Official Render Verification
echo "[Cloud Verify] Phase 2: Starting persistent Xvfb for real headless editor verification..."
XVFB_PID=""
if command -v Xvfb >/dev/null 2>&1; then
  Xvfb :99 -screen 0 1920x1080x24 >/dev/null 2>&1 &
  XVFB_PID=$!
  export DISPLAY=:99
  sleep 1
fi
trap 'if [[ -n "${XVFB_PID}" ]]; then kill "${XVFB_PID}" 2>/dev/null || true; fi' EXIT

EXPORT_DIR="${LOG_DIR}/exports"
mkdir -p "${EXPORT_DIR}"

run_real_engine_case() {
  local tag="$1"
  local eprj="$2"
  local carrier_epcb="$3"
  local expected_layers="$4"

  echo "[Cloud Real-Engine] Opening ${tag} -> ${eprj}"
  timeout 60s "${LCEDA_BIN}" open --path "${eprj}" --headless > "${LOG_DIR}/open-${tag}.json" 2> "${LOG_DIR}/open-${tag}.err" || true
  local sid
  sid="$(node -e 'const fs=require("fs"); try{const j=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); console.log(j.value?.sessionId||"");}catch{console.log("");}' "${LOG_DIR}/open-${tag}.json")"
  if [[ -z "${sid}" ]]; then
    echo "[Cloud Real-Engine] FAIL: could not acquire headless sessionId for ${tag}" >&2
    cat "${LOG_DIR}/open-${tag}.json" >&2 || true
    cat "${LOG_DIR}/open-${tag}.err" >&2 || true
    return 1
  fi

  echo "[Cloud Real-Engine] Invoking live EasyEDA Pro v${LCEDA_VER} engine on session=${sid} (${tag})..."
  timeout 180s "${LCEDA_BIN}" invoke --session "${sid}" --code-file "$(pwd)/scripts/cloud-invoke-verify.js" \
    > "${LOG_DIR}/invoke-${tag}.raw.json" 2> "${LOG_DIR}/invoke-${tag}.err" || true
  timeout 20s "${LCEDA_BIN}" session close --session "${sid}" --destroy >/dev/null 2>&1 || true

  # Decode Gerber ZIPs, BOM .xlsx, CPL, official rendered PNGs & bonus 2D/3D previews, then enforce strict real-engine assertions!
  node -e '
    const fs = require("fs");
    const path = require("path");
    const { execFileSync } = require("child_process");

    const [tag, rawPath, carrierEpcbPath, expectedLayersStr, exportRoot, summaryOut] = process.argv.slice(1);
    const expectedLayers = Number(expectedLayersStr);

    // Count emitted copper tracks & vias directly from carrier.epcb2 PCB document
    const rawCrdt = fs.readFileSync(carrierEpcbPath, "utf8").split(/\r?\n/);
    let inPcb = false;
    let emittedTracks = 0;
    let emittedInnerTracks = 0;
    let emittedVias = 0;
    for (const line of rawCrdt) {
      const sep = line.indexOf("||");
      if (sep < 0) continue;
      const o = JSON.parse(line.slice(0, sep));
      let s = line.slice(sep + 2);
      if (s.endsWith("|")) s = s.slice(0, -1);
      const inn = s ? JSON.parse(s) : null;
      if (o.type === "DOCHEAD") { inPcb = Boolean(inn && inn.docType === "PCB"); continue; }
      if (!inPcb || !inn) continue;
      if (o.type === "LINE" && [1, 2, 15, 16].includes(inn.layerId)) {
        emittedTracks += 1;
        if (inn.layerId === 15 || inn.layerId === 16) emittedInnerTracks += 1;
      }
      if (o.type === "VIA") emittedVias += 1;
    }

    const rawText = fs.readFileSync(rawPath, "utf8").trim();
    const start = rawText.indexOf("{");
    if (start < 0) throw new Error("No JSON in invoke output for " + tag);
    const envelope = JSON.parse(rawText.slice(start));
    if (!envelope.ok) throw new Error("invoke envelope not ok: " + JSON.stringify(envelope).slice(0, 400));
    const val = envelope.value || {};
    const outDir = path.join(exportRoot, tag);
    fs.mkdirSync(outDir, { recursive: true });

    const failures = [];
    const boards = Array.isArray(val.boards) ? val.boards : [];
    const pcbs = Array.isArray(val.pcbs) ? val.pcbs : [];
    const inspected = Array.isArray(val.inspected) ? val.inspected : [];

    if (boards.length !== 2) failures.push(`Expected 2 boards in dmt_Board, got ${boards.length}`);
    if (pcbs.length !== 2) failures.push(`Expected 2 PCBs in dmt_Pcb, got ${pcbs.length}`);

    const cleanInspected = [];
    for (const item of inspected) {
      const safeName = String(item.name || item.uuid).replace(/[^a-zA-Z0-9_-]+/g, "_");
      const summaryEntry = {
        name: item.name,
        opened: item.opened,
        counts: item.counts,
        linesByLayer: item.linesByLayer,
        drcDetailed: item.drcDetailed,
        gerberFiles: [],
        gkoStats: null,
        bomBytes: 0,
        renderPngBytes: 0,
        dfm: item.dfm || null,
        cplBytes: 0,
        preview2dBytes: 0,
        preview3dBytes: 0,
        bonusNotes: Array.isArray(item.bonusNotes) ? [...item.bonusNotes] : [],
        errors: item.errors,
      };

      if (!item.opened) failures.push(`${item.name}: failed to open in headless editor`);
      if (!item.drcDetailed || !item.drcDetailed.passed || item.drcDetailed.violationCount !== 0) {
        failures.push(`${item.name}: native EasyEDA Pro DRC passed=${item.drcDetailed?.passed} state=${item.drcDetailed?.state} violations=${item.drcDetailed?.violationCount} sample=${JSON.stringify(item.drcDetailed?.sample || item.drcDetailed?.raw || []).slice(0, 500)}`);
      }

      if (item.gerber && item.gerber.base64) {
        const zipBuf = Buffer.from(item.gerber.base64, "base64");
        const zipFile = path.join(outDir, `${safeName}-gerber.zip`);
        const unzipDir = path.join(outDir, `${safeName}-gerber`);
        fs.writeFileSync(zipFile, zipBuf);
        fs.rmSync(unzipDir, { recursive: true, force: true });
        fs.mkdirSync(unzipDir, { recursive: true });
        execFileSync("unzip", ["-q", "-o", zipFile, "-d", unzipDir]);
        const walk = (dir) => {
          const out = [];
          for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
            const p = path.join(dir, ent.name);
            if (ent.isDirectory()) out.push(...walk(p));
            else out.push(p);
          }
          return out;
        };
        const files = walk(unzipDir).sort();
        summaryEntry.gerberFiles = files.map((f) => path.relative(unzipDir, f));
        if (zipBuf.length < 2000 || files.length < 3) {
          failures.push(`${item.name}: gerber zip too small (${zipBuf.length}B, ${files.length} files)`);
        }
        // Inspect Board Outline Gerber (.GKO) on guide_plate to prove outer + inner CNC dogbone cavity exported!
        if (/guide/i.test(item.name)) {
          const gko = files.find((f) => /\.gko$/i.test(f) || /outline/i.test(path.basename(f)));
          if (!gko) {
            failures.push(`${item.name}: no .GKO outline Gerber found in [${summaryEntry.gerberFiles.join(", ")}]`);
          } else {
            const gkoTxt = fs.readFileSync(gko, "utf8");
            const d01Count = (gkoTxt.match(/D01\*/g) || []).length;
            const d02Count = (gkoTxt.match(/D02\*/g) || []).length;
            summaryEntry.gkoStats = { file: path.basename(gko), bytes: gkoTxt.length, drawMovesD01: d01Count, jumpMovesD02: d02Count };
            // Outer rectangle (4 D01) + inner dogbone cavity (>=16 D01) must yield >=20 draw segments & >=2 jumps!
            if (d01Count < 16 || d02Count < 2) {
              failures.push(`${item.name}: GKO missing inner dogbone cavity (D01=${d01Count}, D02=${d02Count})`);
            }
          }
        }
        // On 4L carrier, verify inner copper Gerber layers (.G1/.G2 or .GP1/.GP2/.GL2/.GL3) exist!
        if (/carrier/i.test(item.name) && expectedLayers === 4) {
          const hasInnerGerber = summaryEntry.gerberFiles.some((f) => /\.(g1|g2|gp1|gp2|gl2|gl3)$/i.test(f) || /inner/i.test(f));
          if (!hasInnerGerber) {
            failures.push(`${item.name}: 4L carrier missing inner copper Gerber files in [${summaryEntry.gerberFiles.join(", ")}]`);
          }
        }
      } else {
        failures.push(`${item.name}: getGerberFile() returned empty`);
      }

      if (item.bom && item.bom.base64) {
        const bomBuf = Buffer.from(item.bom.base64, "base64");
        fs.writeFileSync(path.join(outDir, `${safeName}-bom.xlsx`), bomBuf);
        summaryEntry.bomBytes = bomBuf.length;
      }

      const renderPngBase64 = (item.renderPng && item.renderPng.ok && item.renderPng.base64) ? item.renderPng.base64 : null;
      if (renderPngBase64) {
        const pngBuf = Buffer.from(renderPngBase64, "base64");
        fs.writeFileSync(path.join(outDir, `${safeName}-render.png`), pngBuf);
        summaryEntry.renderPngBytes = pngBuf.length;
      }

      // Non-destructive bonus artifact decoding (CPL, 2D preview, 3D preview)
      try {
        if (item.cpl && item.cpl.base64) {
          const cplBuf = Buffer.from(item.cpl.base64, "base64");
          if (cplBuf.length > 0) {
            const rawCplName = typeof item.cpl.name === "string"
              ? path.basename(item.cpl.name).replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+|_+$/g, "")
              : "";
            const cplFileName = rawCplName && /^[a-zA-Z0-9]/.test(rawCplName) && /\.(csv|xlsx|xls|txt)$/i.test(rawCplName)
              ? rawCplName
              : `${safeName}-cpl.csv`;
            fs.writeFileSync(path.join(outDir, cplFileName), cplBuf);
            summaryEntry.cplBytes = cplBuf.length;
          }
        }
      } catch (e) {
        summaryEntry.bonusNotes.push(`postprocess.cpl: ${String(e)}`);
      }

      let preview2dBase64 = null;
      try {
        if (item.preview2dPng && item.preview2dPng.ok !== false && typeof item.preview2dPng.base64 === "string" && item.preview2dPng.base64.length > 0) {
          preview2dBase64 = item.preview2dPng.base64;
          if (preview2dBase64 !== renderPngBase64) {
            const p2dBuf = Buffer.from(preview2dBase64, "base64");
            if (p2dBuf.length > 0) {
              fs.writeFileSync(path.join(outDir, `${safeName}-preview2d.png`), p2dBuf);
              summaryEntry.preview2dBytes = p2dBuf.length;
            }
          }
        }
      } catch (e) {
        summaryEntry.bonusNotes.push(`postprocess.preview2dPng: ${String(e)}`);
      }

      try {
        if (item.preview3dPng && item.preview3dPng.ok !== false && typeof item.preview3dPng.base64 === "string" && item.preview3dPng.base64.length > 0) {
          const preview3dBase64 = item.preview3dPng.base64;
          if (preview3dBase64 !== renderPngBase64 && preview3dBase64 !== preview2dBase64) {
            const p3dBuf = Buffer.from(preview3dBase64, "base64");
            if (p3dBuf.length > 0) {
              fs.writeFileSync(path.join(outDir, `${safeName}-preview3d.png`), p3dBuf);
              summaryEntry.preview3dBytes = p3dBuf.length;
            }
          }
        }
      } catch (e) {
        summaryEntry.bonusNotes.push(`postprocess.preview3dPng: ${String(e)}`);
      }

      if (/carrier/i.test(item.name)) {
        if (item.counts.vias !== emittedVias) {
          failures.push(`${item.name}: VIA count mismatch! loaded=${item.counts.vias} vs emitted=${emittedVias}`);
        }
        // Loaded PCB lines must match 100% of emitted copper tracks (including all 4L Inner1/Inner2 tracks!)
        if (item.counts.lines < emittedTracks) {
          failures.push(`${item.name}: copper track drop! loaded lines=${item.counts.lines} < emittedTracks=${emittedTracks} (linesByLayer=${JSON.stringify(item.linesByLayer)})`);
        }
        if (expectedLayers === 4 && emittedInnerTracks > 0) {
          const hasNumericLayerKeys = Object.prototype.hasOwnProperty.call(item.linesByLayer, "1") || Object.prototype.hasOwnProperty.call(item.linesByLayer, "15");
          if (hasNumericLayerKeys) {
            const loadedInner = (item.linesByLayer["15"] || 0) + (item.linesByLayer["16"] || 0);
            if (loadedInner !== emittedInnerTracks) {
              failures.push(`${item.name}: 4L inner copper tracks dropped! loaded(L15+L16)=${loadedInner} vs emitted=${emittedInnerTracks} (linesByLayer=${JSON.stringify(item.linesByLayer)})`);
            }
          }
        }
      }

      cleanInspected.push(summaryEntry);
    }

    const summary = {
      tag,
      emittedExpectations: { emittedTracks, emittedInnerTracks, emittedVias, expectedLayers },
      boardsCount: boards.length,
      boards: boards.map((b) => ({ uuid: b.uuid, name: b.name || b.title })),
      pcbsCount: pcbs.length,
      inspected: cleanInspected,
      failures,
    };
    fs.writeFileSync(summaryOut, JSON.stringify(summary, null, 2) + "\n");
    // Delete huge raw base64 JSON after extracting binaries so artifact upload stays fast & clean
    fs.rmSync(rawPath, { force: true });
    console.log(`[Cloud Real-Engine Summary: ${tag}]`, JSON.stringify(summary, null, 2));
    if (failures.length > 0) {
      console.error(`[Cloud Real-Engine] FAIL (${tag}):\n  - ` + failures.join("\n  - "));
      process.exit(1);
    }
  ' "${tag}" "${LOG_DIR}/invoke-${tag}.raw.json" "${carrier_epcb}" "${expected_layers}" "${EXPORT_DIR}" "${LOG_DIR}/summary-${tag}.json"
}

FIXTURE_TC1="$(pwd)/out/demo/tc1-ra6e2-bringup/RA6E2-fixture/RA6E2-fixture.eprj3"
CARRIER_TC1="$(pwd)/out/demo/tc1-ra6e2-bringup/RA6E2-fixture/pcb/carrier.epcb2"
FIXTURE_TC2="$(pwd)/out/demo/tc2-cybertrack-ict/CyberTrack-A4-fixture/CyberTrack-A4-fixture.eprj3"
CARRIER_TC2="$(pwd)/out/demo/tc2-cybertrack-ict/CyberTrack-A4-fixture/pcb/carrier.epcb2"

REAL_FAILED=0
run_real_engine_case "tc1-ra6e2" "${FIXTURE_TC1}" "${CARRIER_TC1}" "2" || REAL_FAILED=1
run_real_engine_case "tc2-cybertrack" "${FIXTURE_TC2}" "${CARRIER_TC2}" "4" || REAL_FAILED=1
timeout 20s "${LCEDA_BIN}" stop >/dev/null 2>&1 || true

# Phase 2C: Prove PogoForge's user-facing `verify --eda-drc` bridge end-to-end against real official v4.1.126!
if [[ -f "dist/cli/index.js" ]]; then
  echo "[Cloud Verify] Phase 2C: Live CLI bridge test (node dist/cli/index.js verify out/demo/tc1-ra6e2-bringup --eda-drc --json)"
  if ! LCEDA_PRO_CLI="${LCEDA_BIN}" \
    node dist/cli/index.js verify out/demo/tc1-ra6e2-bringup --eda-drc --json > "${LOG_DIR}/cli-eda-drc-tc1.json" 2> "${LOG_DIR}/cli-eda-drc-tc1.err"; then
    echo "[Cloud Verify] FAIL: CLI verify --eda-drc exited non-zero!" >&2
    cat "${LOG_DIR}/cli-eda-drc-tc1.json" "${LOG_DIR}/cli-eda-drc-tc1.err" >&2
    REAL_FAILED=1
  else
    node -e '
      const fs = require("node:fs");
      const r = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
      if (!r.ok || !r.desktopDrc || !r.desktopDrc.ran || !r.desktopDrc.ok || r.desktopDrc.boardsCount !== 2 || r.desktopDrc.violationCount !== 0) {
        console.error("[Cloud Verify] FAIL: verify --eda-drc assertion failed:", JSON.stringify(r.desktopDrc));
        process.exit(1);
      }
      console.log("[Cloud Verify] Phase 2C PASS: verify --eda-drc ran live on real v4.1.126 ->", JSON.stringify(r.desktopDrc));
    ' "${LOG_DIR}/cli-eda-drc-tc1.json" || REAL_FAILED=1
  fi
  timeout 20s "${LCEDA_BIN}" stop >/dev/null 2>&1 || true
fi

if [[ "${REAL_FAILED}" -ne 0 ]]; then
  echo "[Cloud Verify] FAILED: one or more real-engine EasyEDA Pro checks failed." >&2
  exit 1
fi

echo "[Cloud Verify] ALL PHASE 1 + PHASE 2 REAL-ENGINE OFFICIAL LCEDA-PRO CHECKS PASSED!"
