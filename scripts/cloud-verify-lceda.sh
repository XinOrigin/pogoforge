#!/usr/bin/env bash
set -euo pipefail

# Cloud Linux Verification Script:
# Validates generated 2-board .eprj3 outputs directly against the official JLCEDA Pro Linux x64 CLI
# (`lceda-pro format validate --file`), running safely under `xvfb-run` + `--no-sandbox` on headless Ubuntu.
# Usage:
#   bash scripts/cloud-verify-lceda.sh              # Build, run demo, then verify against lceda-pro
#   bash scripts/cloud-verify-lceda.sh --skip-build # Reuse pre-generated out/demo/ artifacts (CI mode)

SKIP_BUILD=0
if [[ "${1:-}" == "--skip-build" ]]; then
  SKIP_BUILD=1
fi

LCEDA_VER="${LCEDA_VER:-4.1.126}"
LCEDA_URL="https://image.lceda.cn/files/lceda-pro-linux-x64-${LCEDA_VER}.zip"
WORK_DIR="${WORK_DIR:-/tmp/lceda-cloud-verify}"
CACHE_DIR="${LCEDA_CACHE_DIR:-${WORK_DIR}}"
ZIP_PATH="${CACHE_DIR}/lceda-pro-linux-x64-${LCEDA_VER}.zip"
LOG_DIR="${WORK_DIR}/logs"

mkdir -p "${LOG_DIR}" "${CACHE_DIR}"

if [[ "${SKIP_BUILD}" -eq 0 ]]; then
  echo "[Cloud Verify] Building and running offline demo..."
  npm ci --no-audit --no-fund
  npm test
  npm run demo
fi

if [[ -s "${ZIP_PATH}" ]] && unzip -tqq "${ZIP_PATH}" >/dev/null 2>&1; then
  echo "[Cloud Verify] Reusing cached official JLCEDA Pro Linux x64 v${LCEDA_VER} zip: ${ZIP_PATH}"
else
  echo "[Cloud Verify] Downloading official JLCEDA Pro Linux x64 v${LCEDA_VER}..."
  rm -f "${ZIP_PATH}" "${ZIP_PATH}.aria2"
  if command -v aria2c >/dev/null 2>&1; then
    aria2c --allow-overwrite=true --continue=true --max-connection-per-server=16 --split=16 --min-split-size=4M \
      --max-tries=5 --retry-wait=3 --summary-interval=0 --console-log-level=warn \
      -d "${CACHE_DIR}" -o "$(basename "${ZIP_PATH}")" "${LCEDA_URL}"
  else
    curl -fsSL -C - --retry 3 --max-time 600 "${LCEDA_URL}" -o "${ZIP_PATH}"
  fi
fi
unzip -q -o "${ZIP_PATH}" -d "${WORK_DIR}/lceda-pro"

LCEDA_BIN="$(find "${WORK_DIR}/lceda-pro" -maxdepth 3 -type f -name 'lceda-pro' | head -n 1)"
if [[ -z "${LCEDA_BIN}" ]]; then
  echo "[Cloud Verify] ERROR: lceda-pro binary not found in zip" >&2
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
    xvfb-run -a "${LCEDA_BIN}" "$@"
  else
    "${LCEDA_BIN}" "$@"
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

echo "[Cloud Verify] ALL 4 OFFICIAL LCEDA-PRO CLOUD FORMAT CHECKS PASSED!"
