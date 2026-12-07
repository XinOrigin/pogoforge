#!/usr/bin/env bash
set -euo pipefail

# Cloud Linux Verification Script:
# Runs PogoForge demo and validates generated 2-board .eprj3 outputs directly against the
# official JLCEDA Pro Linux x64 CLI (`lceda-pro format validate --file`).
# Designed for Ubuntu x64 GitHub Actions / Linux cloud sandboxes without polluting local macOS SSD.

LCEDA_VER="${LCEDA_VER:-4.1.126}"
LCEDA_URL="https://image.lceda.cn/files/lceda-pro-linux-x64-${LCEDA_VER}.zip"
WORK_DIR="${WORK_DIR:-/tmp/lceda-cloud-verify}"

echo "[Cloud Verify] Building and running offline demo..."
npm ci --no-audit --no-fund
npm test
npm run demo

echo "[Cloud Verify] Downloading official JLCEDA Pro Linux x64 v${LCEDA_VER}..."
mkdir -p "${WORK_DIR}"
curl -fsSL --retry 3 "${LCEDA_URL}" -o "${WORK_DIR}/lceda-pro.zip"
unzip -q -o "${WORK_DIR}/lceda-pro.zip" -d "${WORK_DIR}/lceda-pro"

LCEDA_BIN="$(find "${WORK_DIR}/lceda-pro" -maxdepth 3 -type f -name 'lceda-pro' | head -n 1)"
if [[ -z "${LCEDA_BIN}" ]]; then
  echo "[Cloud Verify] ERROR: lceda-pro binary not found in zip" >&2
  exit 1
fi
chmod +x "${LCEDA_BIN}"
echo "[Cloud Verify] Found binary: ${LCEDA_BIN}"
"${LCEDA_BIN}" --help | head -n 3

for epcb in \
  "out/demo/tc1-ra6e2-bringup/RA6E2-fixture/pcb/carrier.epcb2" \
  "out/demo/tc1-ra6e2-bringup/RA6E2-fixture/pcb/guide_plate.epcb2" \
  "out/demo/tc2-cybertrack-ict/CyberTrack-A4-fixture/pcb/carrier.epcb2" \
  "out/demo/tc2-cybertrack-ict/CyberTrack-A4-fixture/pcb/guide_plate.epcb2"; do
  echo "[Cloud Verify] Official lceda-pro format validate -> ${epcb}"
  "${LCEDA_BIN}" format validate --file "${epcb}" | tee "${WORK_DIR}/$(basename "${epcb}").json"
done

echo "[Cloud Verify] ALL OFFICIAL LCEDA-PRO CLOUD FORMAT CHECKS PASSED!"
