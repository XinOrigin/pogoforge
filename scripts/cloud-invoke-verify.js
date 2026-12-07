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
      entry.drcDetailed = dr
        ? {
            passed: dr.passed ?? dr.ok ?? viols.length === 0,
            violationCount: viols.length,
            sample: viols.slice(0, 10),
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

  result.inspected.push(entry);
}

return result;
