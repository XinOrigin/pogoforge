// Live headless verification & manufacturing export script executed inside
// official EasyEDA / JLCEDA Pro v4.1.126 via `easyeda-pro invoke --session <id> --code-file ...`.
const toBase64 = async (blobOrStr) => {
  if (!blobOrStr) return null;
  if (typeof blobOrStr === 'string') {
    const comma = blobOrStr.indexOf(',');
    return comma >= 0 ? blobOrStr.slice(comma + 1) : blobOrStr;
  }
  if (typeof blobOrStr.arrayBuffer === 'function') {
    const bytes = new Uint8Array(await blobOrStr.arrayBuffer());
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }
  return null;
};

const withTimeout = (promise, ms, label) =>
  new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error(`${label} timed out after ${ms}ms`));
      }
    }, ms);
    Promise.resolve(promise).then(
      (val) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(val);
        }
      },
      (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        }
      },
    );
  });

const compactDfmValue = (val, depth = 0, seen = new WeakSet()) => {
  if (val === null || val === undefined) return val;
  const t = typeof val;
  if (t === 'boolean' || t === 'number') return val;
  if (t === 'string') {
    return val.length > 500 ? `${val.slice(0, 500)}...(+${val.length - 500} chars)` : val;
  }
  if (t !== 'object') return String(val);
  if (seen.has(val)) return '[Circular]';
  if (depth >= 4) {
    return Array.isArray(val) ? `[Array(${val.length})]` : '[Object]';
  }
  seen.add(val);
  try {
    if (Array.isArray(val)) {
      const items = val.slice(0, 5).map((v) => compactDfmValue(v, depth + 1, seen));
      return val.length > 5 ? { totalCount: val.length, truncated: true, items } : items;
    }
    const out = {};
    const keys = Object.keys(val);
    const limit = Math.min(keys.length, 25);
    for (let i = 0; i < limit; i++) {
      const k = keys[i];
      try {
        out[k] = compactDfmValue(val[k], depth + 1, seen);
      } catch (e) {
        out[k] = `[Unreadable: ${String(e)}]`;
      }
    }
    if (keys.length > limit) {
      out._truncatedKeys = keys.length - limit;
    }
    return out;
  } finally {
    seen.delete(val);
  }
};

const result = {
  projectInfo: null,
  boards: [],
  pcbs: [],
  inspected: [],
  errors: [],
};

// Poll up to 8 seconds for project hydration inside headless Electron
for (let attempt = 0; attempt < 16; attempt++) {
  try {
    result.projectInfo = await eda.dmt_Project?.getCurrentProjectInfo?.();
    const b = await eda.dmt_Board?.getAllBoardsInfo?.();
    const p = await eda.dmt_Pcb?.getAllPcbsInfo?.();
    result.boards = Array.isArray(b) ? b : [];
    result.pcbs = Array.isArray(p) ? p : [];
    if (result.pcbs.length > 0) break;
  } catch (e) {
    result.errors.push(`hydrate attempt ${attempt}: ${String(e)}`);
  }
  await new Promise((r) => setTimeout(r, 500));
}

for (const pcbInfo of result.pcbs) {
  const entry = {
    uuid: pcbInfo.uuid,
    name: pcbInfo.name || pcbInfo.title || pcbInfo.uuid,
    opened: false,
    counts: {},
    linesByLayer: {},
    drcDetailed: null,
    gerber: null,
    bom: null,
    renderPng: null,
    dfm: null,
    cpl: null,
    preview2dPng: null,
    preview3dPng: null,
    bonusNotes: [],
    errors: [],
  };

  try {
    const openRes = await eda.dmt_EditorControl?.openDocument?.(pcbInfo.uuid);
    entry.opened = openRes !== false;
  } catch (e) {
    entry.errors.push(`openDocument: ${String(e)}`);
  }

  try {
    if (eda.dmt_EditorControl?.waitForDocumentReady) {
      await eda.dmt_EditorControl.waitForDocumentReady(pcbInfo.uuid);
    }
  } catch (e) {
    entry.errors.push(`waitForDocumentReady: ${String(e)}`);
  }
  await new Promise((r) => setTimeout(r, 1200));

  try {
    const comps = (await eda.pcb_PrimitiveComponent?.getAll?.()) ?? [];
    const pads = (await eda.pcb_PrimitivePad?.getAll?.()) ?? [];
    const lines = (await eda.pcb_PrimitiveLine?.getAll?.()) ?? [];
    const vias = (await eda.pcb_PrimitiveVia?.getAll?.()) ?? [];
    const polys = (await eda.pcb_PrimitivePolyline?.getAll?.()) ?? [];
    const nets = (await eda.pcb_Net?.getAllNetsName?.()) ?? [];
    const byLayer = {};
    if (Array.isArray(lines)) {
      for (const ln of lines) {
        let lid = 'unknown';
        try {
          lid = String(
            ln?.getState_Layer?.() ??
              ln?.layer ??
              ln?.layerId ??
              'unknown',
          );
        } catch {
          lid = 'unknown';
        }
        byLayer[lid] = (byLayer[lid] || 0) + 1;
      }
    }
    entry.linesByLayer = byLayer;
    entry.counts = {
      components: Array.isArray(comps) ? comps.length : -1,
      pads: Array.isArray(pads) ? pads.length : -1,
      lines: Array.isArray(lines) ? lines.length : -1,
      vias: Array.isArray(vias) ? vias.length : -1,
      polylines: Array.isArray(polys) ? polys.length : -1,
      nets: Array.isArray(nets) ? nets.length : -1,
    };
  } catch (e) {
    entry.errors.push(`counts: ${String(e)}`);
  }

  try {
    if (eda.pcb_Drc?.checkDetailed) {
      const dr = await eda.pcb_Drc.checkDetailed({ strict: false });
      const viols = Array.isArray(dr?.violations)
        ? dr.violations
        : Array.isArray(dr?.errors)
          ? dr.errors
          : [];
      const totalCount = typeof dr?.totalCount === 'number' ? dr.totalCount : viols.length;
      const failedItems = typeof dr?.failedItems === 'number' ? dr.failedItems : 0;
      const state = dr && typeof dr === 'object' ? dr.state : undefined;
      const effectiveViolations = Math.max(viols.length, totalCount);
      const passed = typeof dr === 'boolean'
        ? dr
        : (typeof dr?.passed === 'boolean'
            ? dr.passed
            : (typeof dr?.ok === 'boolean'
                ? dr.ok
                : (state === 'failed' || state === 'incomplete' || state === 'notChecked' || state === 'checking'
                    ? false
                    : effectiveViolations === 0 && failedItems === 0)));
      entry.drcDetailed = dr !== undefined && dr !== null
        ? {
            passed,
            state: state ?? null,
            totalCount,
            failedItems,
            violationCount: effectiveViolations,
            sample: viols.slice(0, 10),
            ...(passed && effectiveViolations === 0 ? {} : { raw: compactDfmValue(dr) }),
          }
        : null;
    }
  } catch (e) {
    entry.errors.push(`drc: ${String(e)}`);
  }

  try {
    const gf = await eda.pcb_ManufactureData?.getGerberFile?.();
    if (gf) {
      const b64 = await toBase64(gf);
      entry.gerber = {
        name: gf.name || `${entry.name}-gerber.zip`,
        size: gf.size || (b64 ? Math.floor((b64.length * 3) / 4) : 0),
        type: gf.type || 'application/zip',
        base64: b64,
      };
    }
  } catch (e) {
    entry.errors.push(`gerber: ${String(e)}`);
  }

  try {
    const bf = await eda.pcb_ManufactureData?.getBomFile?.();
    if (bf) {
      const b64 = await toBase64(bf);
      entry.bom = {
        name: bf.name || `${entry.name}-bom.xlsx`,
        size: bf.size || (b64 ? Math.floor((b64.length * 3) / 4) : 0),
        type: bf.type || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        base64: b64,
      };
    }
  } catch (e) {
    entry.errors.push(`bom: ${String(e)}`);
  }

  // Fit viewport and capture real official EasyEDA Pro canvas screenshot (PNG)
  try {
    if (eda.dmt_EditorControl?.zoomToAllPrimitives) {
      await eda.dmt_EditorControl.zoomToAllPrimitives();
      await new Promise((r) => setTimeout(r, 800));
    }
    if (eda.dmt_EditorControl?.getCurrentRenderedAreaImage) {
      const img = await eda.dmt_EditorControl.getCurrentRenderedAreaImage();
      const b64 = await toBase64(img);
      entry.renderPng = b64
        ? {
            ok: true,
            name: (img && img.name) || `${entry.name}-render.png`,
            size: (img && img.size) || Math.floor((b64.length * 3) / 4),
            type: (img && img.type) || 'image/png',
            base64: b64,
          }
        : { ok: false, reason: 'empty_render_response', rawType: typeof img };
    }
  } catch (e) {
    entry.errors.push(`renderPng: ${String(e)}`);
  }

  // Bonus Probe A (non-destructive): Official Native JLCPCB DFM check
  let dfmAvailable = null;
  try {
    if (!eda.pcb_Dfm) {
      entry.dfm = { available: false, ok: false, summary: { reason: 'pcb_Dfm_unavailable' } };
      entry.bonusNotes.push('dfm: eda.pcb_Dfm unavailable');
    } else {
      let availabilityInfo = null;
      if (typeof eda.pcb_Dfm.getDfmAvailability === 'function') {
        try {
          const availRaw = await withTimeout(
            eda.pcb_Dfm.getDfmAvailability(),
            5000,
            'getDfmAvailability',
          );
          if (typeof availRaw === 'boolean') {
            dfmAvailable = availRaw;
          } else if (availRaw && typeof availRaw === 'object') {
            dfmAvailable = Boolean(
              availRaw.available ?? availRaw.supported ?? availRaw.ok ?? true,
            );
            availabilityInfo = compactDfmValue(availRaw);
          } else {
            dfmAvailable = Boolean(availRaw);
          }
        } catch (e) {
          entry.bonusNotes.push(`dfm.getDfmAvailability: ${String(e)}`);
        }
      }

      if (dfmAvailable === false) {
        entry.dfm = {
          available: false,
          ok: false,
          summary: availabilityInfo || { reason: 'dfm_not_available' },
        };
        entry.bonusNotes.push('dfm: getDfmAvailability returned false');
      } else if (typeof eda.pcb_Dfm.checkDfm === 'function') {
        const dfmRes = await withTimeout(eda.pcb_Dfm.checkDfm(), 15000, 'checkDfm');
        let dfmOk = false;
        if (typeof dfmRes === 'boolean') {
          dfmOk = dfmRes;
        } else if (Array.isArray(dfmRes)) {
          dfmOk = dfmRes.length === 0;
        } else if (dfmRes && typeof dfmRes === 'object') {
          if (typeof dfmRes.ok === 'boolean') dfmOk = dfmRes.ok;
          else if (typeof dfmRes.passed === 'boolean') dfmOk = dfmRes.passed;
          else if (typeof dfmRes.success === 'boolean') dfmOk = dfmRes.success;
          else if (Array.isArray(dfmRes.violations)) dfmOk = dfmRes.violations.length === 0;
          else if (Array.isArray(dfmRes.errors)) dfmOk = dfmRes.errors.length === 0;
          else dfmOk = true;
        }
        const compactRes = compactDfmValue(dfmRes);
        entry.dfm = {
          available: dfmAvailable ?? true,
          ok: dfmOk,
          summary: availabilityInfo
            ? { availability: availabilityInfo, result: compactRes }
            : compactRes,
        };
      } else {
        entry.dfm = {
          available: Boolean(dfmAvailable),
          ok: false,
          summary: availabilityInfo || { reason: 'checkDfm_unavailable' },
        };
        entry.bonusNotes.push('dfm: eda.pcb_Dfm.checkDfm unavailable');
      }
    }
  } catch (e) {
    entry.dfm = {
      available: Boolean(dfmAvailable),
      ok: false,
      summary: { error: String(e) },
    };
    entry.bonusNotes.push(`dfm: ${String(e)}`);
  }

  // Bonus Probe B (non-destructive): Official Pick-and-Place (CPL) export on carrier boards
  if (/carrier/i.test(entry.name)) {
    try {
      if (typeof eda.pcb_ManufactureData?.getPickAndPlaceFile === 'function') {
        const cplFile = await withTimeout(
          eda.pcb_ManufactureData.getPickAndPlaceFile(),
          10000,
          'getPickAndPlaceFile',
        );
        if (cplFile) {
          const cplInput =
            typeof cplFile === 'string' && !cplFile.startsWith('data:') && typeof Blob === 'function'
              ? new Blob([cplFile], { type: 'text/csv' })
              : cplFile;
          const b64 = await toBase64(cplInput);
          if (b64) {
            entry.cpl = {
              name: (typeof cplFile === 'object' && cplFile.name) || `${entry.name}-cpl.csv`,
              size: (typeof cplFile === 'object' && cplFile.size) || Math.floor((b64.length * 3) / 4),
              type: (typeof cplFile === 'object' && cplFile.type) || 'text/csv',
              base64: b64,
            };
          } else {
            entry.bonusNotes.push('cpl: empty base64 payload');
          }
        } else {
          entry.bonusNotes.push('cpl: getPickAndPlaceFile returned empty');
        }
      } else {
        entry.bonusNotes.push('cpl: getPickAndPlaceFile unavailable');
      }
    } catch (e) {
      entry.bonusNotes.push(`cpl: ${String(e)}`);
    }
  }

  // Bonus Probe C (non-destructive): Official Photorealistic 2D/3D Preview Renders
  const baseRenderB64 = entry.renderPng?.ok ? entry.renderPng.base64 : null;

  try {
    if (typeof eda.dmt_EditorControl?.openPcb2DPreview === 'function') {
      const open2dRes = await withTimeout(
        eda.dmt_EditorControl.openPcb2DPreview(),
        6000,
        'openPcb2DPreview',
      );
      if (open2dRes === false) {
        entry.bonusNotes.push('preview2dPng: openPcb2DPreview returned false');
      } else {
        await new Promise((r) => setTimeout(r, 1500));
        if (typeof eda.dmt_EditorControl?.getCurrentRenderedAreaImage === 'function') {
          const img2d = await withTimeout(
            eda.dmt_EditorControl.getCurrentRenderedAreaImage(),
            6000,
            'getCurrentRenderedAreaImage(2d)',
          );
          const b64_2d = await toBase64(img2d);
          if (b64_2d && b64_2d !== baseRenderB64) {
            entry.preview2dPng = {
              ok: true,
              name: (img2d && img2d.name) || `${entry.name}-preview2d.png`,
              size: (img2d && img2d.size) || Math.floor((b64_2d.length * 3) / 4),
              type: (img2d && img2d.type) || 'image/png',
              base64: b64_2d,
            };
          } else if (b64_2d) {
            entry.bonusNotes.push('preview2dPng: identical to renderPng (skipped)');
          } else {
            entry.bonusNotes.push('preview2dPng: empty render response');
          }
        }
      }
    } else {
      entry.bonusNotes.push('preview2dPng: openPcb2DPreview unavailable');
    }
  } catch (e) {
    entry.bonusNotes.push(`preview2dPng: ${String(e)}`);
  }

  try {
    if (typeof eda.dmt_EditorControl?.openPcb3DPreview === 'function') {
      // Re-focus the PCB document tab before opening 3D preview so 2D preview tab does not shadow it
      try {
        if (typeof eda.dmt_EditorControl?.openDocument === 'function') {
          await withTimeout(
            eda.dmt_EditorControl.openDocument(pcbInfo.uuid),
            4000,
            'reopenPcbBefore3d',
          );
          await new Promise((r) => setTimeout(r, 300));
        }
      } catch (e) {
        entry.bonusNotes.push(`preview3dPng.refocusPcb: ${String(e)}`);
      }
      const open3dRes = await withTimeout(
        eda.dmt_EditorControl.openPcb3DPreview(),
        8000,
        'openPcb3DPreview',
      );
      if (open3dRes === false) {
        entry.bonusNotes.push('preview3dPng: openPcb3DPreview returned false');
      } else {
        await new Promise((r) => setTimeout(r, 2500));
        if (typeof eda.dmt_EditorControl?.getCurrentRenderedAreaImage === 'function') {
          const img3d = await withTimeout(
            eda.dmt_EditorControl.getCurrentRenderedAreaImage(),
            6000,
            'getCurrentRenderedAreaImage(3d)',
          );
          const b64_3d = await toBase64(img3d);
          const p2dB64 = entry.preview2dPng?.ok ? entry.preview2dPng.base64 : null;
          if (b64_3d && b64_3d !== baseRenderB64 && b64_3d !== p2dB64) {
            entry.preview3dPng = {
              ok: true,
              name: (img3d && img3d.name) || `${entry.name}-preview3d.png`,
              size: (img3d && img3d.size) || Math.floor((b64_3d.length * 3) / 4),
              type: (img3d && img3d.type) || 'image/png',
              base64: b64_3d,
            };
          } else if (b64_3d) {
            entry.bonusNotes.push('preview3dPng: identical to renderPng/preview2dPng (skipped)');
          } else {
            entry.bonusNotes.push('preview3dPng: empty render response');
          }
        }
      }
    } else {
      entry.bonusNotes.push('preview3dPng: openPcb3DPreview unavailable');
    }
  } catch (e) {
    entry.bonusNotes.push(`preview3dPng: ${String(e)}`);
  }

  result.inspected.push(entry);
}

return result;
