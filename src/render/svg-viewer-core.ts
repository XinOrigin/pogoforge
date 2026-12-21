import { mapDutToCarrier, milToMm, round3 } from '../format/geometry.js';
import { LAYER, type ParsedPcb, type Point2D } from '../format/types.js';
import type { EmittedFixtureCoreResult } from '../patch/emitter-core.js';
import type { CarrierLayoutPlan } from '../router/escape-router.js';
import type { DftPlanResult } from '../solver/dft-solver.js';
import type { DualGateReport } from '../validate/validator-core.js';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function layerColor(layerId: number): string {
  switch (layerId) {
    case LAYER.TOP:
      return '#ff5555';
    case LAYER.BOTTOM:
      return '#4dabf7';
    case LAYER.INNER1:
      return '#fcc419';
    case LAYER.INNER2:
      return '#51cf66';
    default:
      return '#ced4da';
  }
}

export interface ViewerRenderOptions {
  dutPcb: ParsedPcb;
  projectName: string;
  plan: DftPlanResult;
  layout: CarrierLayoutPlan;
  emitted: Pick<EmittedFixtureCoreResult, 'guidePlateStats' | 'mirrorResidualMaxMm' | 'pouredImmutabilityReceipt'>;
  carrierGate: DualGateReport;
  guideGate: DualGateReport;
}

/**
 * Pure TypeScript, zero-Node-fs interactive single-file HTML + inline SVG 3-layer microscope builder.
 * Works identically in Node.js CLI and the zero-install browser workbench!
 */
export function buildInteractiveViewerHtml(opts: ViewerRenderOptions): string {
  const { dutPcb, projectName, plan, layout, emitted, carrierGate, guideGate } = opts;
  const pad = 160;
  const W = layout.carrierWidthMil;
  const H = layout.carrierHeightMil;
  const vbX = -pad;
  const vbY = -pad;
  const vbW = W + pad * 2;
  const vbH = H + pad * 2;

  const sy = (yMil: number) => round3(H - yMil);
  const sx = (xMil: number) => round3(xMil);

  const boardSide: 'bottom' | 'top' = plan.selectedSide === 'top' ? 'top' : 'bottom';
  const dutMirroredOutline = dutPcb.outlinePoly
    .map((pt: Point2D) => {
      const m = mapDutToCarrier(
        pt,
        layout.dutBBoxMil,
        boardSide,
        layout.apronOffsetXMil,
        layout.apronOffsetYMil,
      );
      return `${sx(m.x)},${sy(m.y)}`;
    })
    .join(' ');

  const probeByRef = new Map(layout.probes.map((p) => [p.probeRef, p]));
  const headersByProbeRef = new Map<string, string[]>();
  const headersByNet = new Map<string, string[]>();
  for (const h of layout.headers) {
    for (const pin of h.pins) {
      const label = `${pin.headerRef}.${pin.pinNum}`;
      if (pin.probeRef) {
        const list = headersByProbeRef.get(pin.probeRef) ?? [];
        list.push(label);
        headersByProbeRef.set(pin.probeRef, list);
      }
      if (pin.netName) {
        const list = headersByNet.get(pin.netName) ?? [];
        list.push(label);
        headersByNet.set(pin.netName, list);
      }
    }
  }

  const tracksSvg = layout.tracks
    .map(
      (t) =>
        `<line class="trace-seg" data-net="${esc(t.netName)}" x1="${sx(t.x1)}" y1="${sy(t.y1)}" x2="${sx(t.x2)}" y2="${sy(t.y2)}" stroke="${layerColor(t.layerId)}" stroke-width="${round3(t.widthMil)}" stroke-linecap="round" opacity="0.9"><title>${esc(t.netName)} (L${t.layerId})</title></line>`,
    )
    .join('\n');

  const viasSvg = layout.vias
    .map(
      (v) =>
        `<g class="via-item" data-net="${esc(v.netName)}"><circle cx="${sx(v.x)}" cy="${sy(v.y)}" r="${round3(v.viaDiameterMil / 2)}" fill="#e9ecef" stroke="#212529" stroke-width="2"/><circle cx="${sx(v.x)}" cy="${sy(v.y)}" r="${round3(v.holeDiameterMil / 2)}" fill="#0b0f17"/></g>`,
    )
    .join('\n');

  const denseProbes = layout.probes.length > 30;
  const labelFontSize = denseProbes ? 24 : 34;
  interface LabelBox {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  }
  const boxesOverlap = (a: LabelBox, b: LabelBox): boolean =>
    a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  const overlapArea = (a: LabelBox, b: LabelBox): number => {
    const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
    const oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    return ox > 0 && oy > 0 ? ox * oy : 0;
  };
  const estimateTextBox = (
    tx: number,
    ty: number,
    anchor: 'start' | 'end' | 'middle',
    text: string,
    fontSize: number,
  ): LabelBox => {
    const w = text.length * fontSize * 0.62;
    const h = fontSize * 0.9;
    const x0 = anchor === 'start' ? tx : anchor === 'end' ? tx - w : tx - w / 2;
    return { x0: x0 - 4, y0: ty - h - 2, x1: x0 + w + 4, y1: ty + fontSize * 0.2 + 2 };
  };
  // Seed collision boxes with probe pads so labels do not sit across neighboring pads
  const placedLabelBoxes: LabelBox[] = layout.probes.map((p) => {
    const cx = sx(p.x);
    const cy = sy(p.y);
    const r = round3(p.padDiameterMil / 2) + 4;
    return { x0: cx - r, y0: cy - r, x1: cx + r, y1: cy + r };
  });
  const probesSvg = layout.probes
    .map((p, idx) => {
      const rPad = round3(p.padDiameterMil / 2);
      const rDrill = round3(p.drillMil / 2);
      const rHit = round3(Math.max(rPad + 14, 38));
      const rRing = round3(rPad + 20);
      const cx = sx(p.x);
      const cy = sy(p.y);
      const dX = rPad + 10;
      const dYTop = -rPad - 8;
      const dYBot = rPad + labelFontSize;
      const rowStep = Math.round(labelFontSize * 1.25);
      const baseCands: Array<{ ox: number; oy: number; anchor: 'start' | 'end' | 'middle' }> = [
        { ox: dX, oy: dYTop, anchor: 'start' },
        { ox: -dX, oy: dYBot, anchor: 'end' },
        { ox: -dX, oy: dYTop, anchor: 'end' },
        { ox: dX, oy: dYBot, anchor: 'start' },
        { ox: 0, oy: dYTop - 4, anchor: 'middle' },
        { ox: 0, oy: dYBot + 4, anchor: 'middle' },
        { ox: dX + 18, oy: Math.round(labelFontSize * 0.35), anchor: 'start' },
        { ox: -(dX + 18), oy: Math.round(labelFontSize * 0.35), anchor: 'end' },
        { ox: 0, oy: dYTop - rowStep, anchor: 'middle' },
        { ox: 0, oy: dYBot + rowStep, anchor: 'middle' },
        { ox: dX, oy: dYTop - rowStep, anchor: 'start' },
        { ox: -dX, oy: dYTop - rowStep, anchor: 'end' },
        { ox: dX, oy: dYBot + rowStep, anchor: 'start' },
        { ox: -dX, oy: dYBot + rowStep, anchor: 'end' },
        { ox: 0, oy: dYTop - rowStep * 2, anchor: 'middle' },
        { ox: 0, oy: dYBot + rowStep * 2, anchor: 'middle' },
        { ox: dX, oy: dYTop - rowStep * 2, anchor: 'start' },
        { ox: -dX, oy: dYTop - rowStep * 2, anchor: 'end' },
        { ox: dX, oy: dYBot + rowStep * 2, anchor: 'start' },
        { ox: -dX, oy: dYBot + rowStep * 2, anchor: 'end' },
        { ox: dX * 2 + 24, oy: dYTop, anchor: 'start' },
        { ox: -(dX * 2 + 24), oy: dYBot, anchor: 'end' },
      ];
      const rot = idx % 4;
      const ordered = [...baseCands.slice(rot, 4), ...baseCands.slice(0, rot), ...baseCands.slice(4)];
      const denseHidden = denseProbes && idx % 2 === 1;
      let chosen = ordered[0]!;
      let chosenBox = estimateTextBox(cx + chosen.ox, cy + chosen.oy, chosen.anchor, p.probeRef, labelFontSize);
      let bestScore = Infinity;
      for (const cand of ordered) {
        const tx = round3(cx + cand.ox);
        const ty = round3(cy + cand.oy);
        const box = estimateTextBox(tx, ty, cand.anchor, p.probeRef, labelFontSize);
        let penalty = 0;
        for (const obs of placedLabelBoxes) {
          if (boxesOverlap(box, obs)) penalty += overlapArea(box, obs) + 500;
        }
        if (box.x0 < vbX || box.x1 > vbX + vbW || box.y0 < vbY || box.y1 > vbY + vbH) {
          penalty += 10000;
        } else if (box.x0 < 0 || box.x1 > W || box.y0 < 0 || box.y1 > H) {
          penalty += 200;
        }
        if (penalty < bestScore) {
          bestScore = penalty;
          chosen = cand;
          chosenBox = box;
          if (penalty === 0) break;
        }
      }
      if (!denseHidden) {
        placedLabelBoxes.push(chosenBox);
      }
      const xMm = round3(milToMm(p.x)).toFixed(2);
      const yMm = round3(milToMm(p.y)).toFixed(2);
      const hdrList = headersByProbeRef.get(p.probeRef) ?? headersByNet.get(p.netName) ?? [];
      const hdrText = hdrList.length > 0 ? hdrList.join(', ') : 'N/A';
      return `<g class="probe clickable" data-ref="${esc(p.probeRef)}" data-net="${esc(p.netName)}" data-x="${xMm}" data-y="${yMm}" data-header="${esc(hdrText)}" data-side="${esc(p.probedSide)}">
        <circle class="hl-ring" cx="${cx}" cy="${cy}" r="${rRing}" fill="none" stroke="#38bdf8" stroke-width="10"/>
        <circle class="hit-area" cx="${cx}" cy="${cy}" r="${rHit}" fill="transparent"/>
        <circle cx="${cx}" cy="${cy}" r="${rPad}" fill="#ffd43b" stroke="#f08c00" stroke-width="4"/>
        <circle cx="${cx}" cy="${cy}" r="${rDrill}" fill="#0b0f17"/>
        <text class="probe-label svg-label${denseHidden ? ' dense-hidden' : ''}" x="${round3(cx + chosen.ox)}" y="${round3(cy + chosen.oy)}" text-anchor="${chosen.anchor}" font-size="${labelFontSize}" fill="#ffe066" font-family="monospace">${esc(p.probeRef)}</text>
        <title>${esc(p.probeRef)} | ${esc(p.netName)} | Carrier (${xMm}, ${yMm}) mm | Header ${esc(hdrText)} | ${esc(p.probedSide)}</title>
      </g>`;
    })
    .join('\n');

  const headersSvg = layout.headers
    .map((h) => {
      const p1 = h.pins[0];
      const hdrLabelSvg = p1
        ? `<text class="svg-label header-label" x="${round3(sx(p1.x))}" y="${round3(sy(p1.y) - 46)}" text-anchor="middle" font-size="30" font-weight="700" fill="#8ce99a" font-family="monospace">${esc(h.headerRef)}</text>`
        : '';
      const pinsSvg = h.pins
        .map((pin) => {
          const r = 32;
          const pinLabel = `${pin.headerRef}.${pin.pinNum}`;
          const matchedProbe = pin.probeRef ? probeByRef.get(pin.probeRef) : undefined;
          const xMm = round3(milToMm(matchedProbe ? matchedProbe.x : pin.x)).toFixed(2);
          const yMm = round3(milToMm(matchedProbe ? matchedProbe.y : pin.y)).toFixed(2);
          const sideLabel = matchedProbe ? matchedProbe.probedSide : boardSide;
          return `<g class="header-pin clickable" data-ref="${esc(pin.probeRef)}" data-pin="${esc(pinLabel)}" data-net="${esc(pin.netName)}" data-x="${xMm}" data-y="${yMm}" data-header="${esc(pinLabel)}" data-side="${esc(sideLabel)}">
            <circle class="hl-ring" cx="${sx(pin.x)}" cy="${sy(pin.y)}" r="${r + 18}" fill="none" stroke="#38bdf8" stroke-width="9"/>
            <circle class="hit-area" cx="${sx(pin.x)}" cy="${sy(pin.y)}" r="${r + 14}" fill="transparent"/>
            ${
              pin.pinNum === 1
                ? `<rect x="${sx(pin.x) - r}" y="${sy(pin.y) - r}" width="${r * 2}" height="${r * 2}" fill="#69db7c" stroke="#2b8a3e" stroke-width="3"/>`
                : `<circle cx="${sx(pin.x)}" cy="${sy(pin.y)}" r="${r}" fill="#69db7c" stroke="#2b8a3e" stroke-width="3"/>`
            }
            <circle cx="${sx(pin.x)}" cy="${sy(pin.y)}" r="19" fill="#0b0f17"/>
            <title>${esc(pinLabel)} -> ${esc(pin.probeRef)} (${esc(pin.netName)})</title>
          </g>`;
        })
        .join('\n');
      return `${hdrLabelSvg}\n${pinsSvg}`;
    })
    .join('\n');

  const m3Svg = layout.mountingHoles
    .map((m) => {
      const rCourtyard = round3(m.padMil / 2);
      const mx = sx(m.x);
      const my = sy(m.y);
      const labelY = m.y > H / 2 ? round3(my - rCourtyard - 18) : round3(my + rCourtyard + 42);
      return `<g><circle cx="${mx}" cy="${my}" r="${rCourtyard}" fill="none" stroke="#adb5bd" stroke-width="5" stroke-dasharray="14 8"/><circle cx="${mx}" cy="${my}" r="${round3(m.drillMil / 2)}" fill="#0b0f17" stroke="#f8f9fa" stroke-width="4"/><text class="svg-label" x="${mx}" y="${labelY}" text-anchor="middle" font-size="34" fill="#ced4da" font-family="monospace">${esc(m.id)}</text></g>`;
    })
    .join('\n');

  const cavityPtsSvg = emitted.guidePlateStats.cavityVerticesMil
    .map((pt) => `${sx(pt.x)},${sy(pt.y)}`)
    .join(' ');
  const guidePlateSvg = `
    <rect x="${sx(0)}" y="${sy(H)}" width="${round3(W)}" height="${round3(H)}" fill="rgba(46, 204, 113, 0.08)" stroke="#2ecc71" stroke-width="10" stroke-dasharray="28 14"/>
    <polygon points="${cavityPtsSvg}" fill="rgba(11, 15, 23, 0.48)" stroke="#20c997" stroke-width="8"><title>FR4 CNC Cutout (${emitted.guidePlateStats.cavityShape}, +${emitted.guidePlateStats.slipFitMm}mm slip, ${emitted.guidePlateStats.dogboneCornerCount}x Ø2.0mm dogbones, min throat ${emitted.guidePlateStats.minDogboneThroatMm}mm)</title></polygon>
  `;

  const mlccKeepoutsSvg = plan.keepoutModel.keepouts
    .filter((k) => k.reason === 'MLCC_STRAIN_IPC9704')
    .slice(0, 60)
    .map((k) => {
      const p1 = mapDutToCarrier(
        { x: k.keepoutBBoxMil.minX, y: k.keepoutBBoxMil.minY },
        layout.dutBBoxMil,
        boardSide,
        layout.apronOffsetXMil,
        layout.apronOffsetYMil,
      );
      const p2 = mapDutToCarrier(
        { x: k.keepoutBBoxMil.maxX, y: k.keepoutBBoxMil.maxY },
        layout.dutBBoxMil,
        boardSide,
        layout.apronOffsetXMil,
        layout.apronOffsetYMil,
      );
      const rx = Math.min(p1.x, p2.x);
      const ry = Math.max(p1.y, p2.y);
      const rw = Math.abs(p2.x - p1.x);
      const rh = Math.abs(p2.y - p1.y);
      return `<rect x="${sx(rx)}" y="${sy(ry)}" width="${round3(rw)}" height="${round3(rh)}" fill="rgba(255, 107, 107, 0.14)" stroke="#ff6b6b" stroke-width="4" stroke-dasharray="12 8"><title>IPC-9704 MLCC keepout: ${esc(k.designator)} (${esc(k.packageName)})</title></rect>`;
    })
    .join('\n');

  const supportSvg = plan.supportPosts
    .map((sp) => {
      const mp = mapDutToCarrier(
        { x: sp.x, y: sp.y },
        layout.dutBBoxMil,
        boardSide,
        layout.apronOffsetXMil,
        layout.apronOffsetYMil,
      );
      const r = round3(sp.diameterMm / 2 / 0.0254);
      return `<g><circle cx="${sx(mp.x)}" cy="${sy(mp.y)}" r="${r}" fill="rgba(116, 192, 252, 0.35)" stroke="#74c0fc" stroke-width="6"/><text class="svg-label" x="${sx(mp.x) + r + 10}" y="${sy(mp.y) + 12}" font-size="34" fill="#74c0fc" font-family="monospace">${esc(sp.id)}</text><title>${esc(sp.id)}: ${esc(sp.reason)}</title></g>`;
    })
    .join('\n');

  const bc = mapDutToCarrier(
    plan.mechanics.boardCenterMil,
    layout.dutBBoxMil,
    boardSide,
    layout.apronOffsetXMil,
    layout.apronOffsetYMil,
  );
  const fc = mapDutToCarrier(
    plan.mechanics.forceCentroidMil,
    layout.dutBBoxMil,
    boardSide,
    layout.apronOffsetXMil,
    layout.apronOffsetYMil,
  );
  const centroidSvg = `
    <line x1="${sx(bc.x)}" y1="${sy(bc.y)}" x2="${sx(fc.x)}" y2="${sy(fc.y)}" stroke="#ff922b" stroke-width="10" stroke-dasharray="18 10"/>
    <circle cx="${sx(bc.x)}" cy="${sy(bc.y)}" r="26" fill="none" stroke="#ffffff" stroke-width="6"><title>DUT Board Center</title></circle>
    <circle cx="${sx(fc.x)}" cy="${sy(fc.y)}" r="24" fill="#ff922b" stroke="#fff" stroke-width="5"><title>Probe Force Centroid (${plan.mechanics.totalSpringForceKgf} kgf, drift ${plan.mechanics.centroidDriftMm} mm)</title></circle>
  `;

  const probeRowsHtml = layout.probes
    .map((cp) => {
      const sp = plan.probes.find((p) => p.probeRef === cp.probeRef);
      const isUnrouted = layout.unroutedNets.some((u) => u.probeRef === cp.probeRef);
      const catShort = (sp?.category ?? 'SIG')
        .replace('SWD_JTAG', 'SWD')
        .replace('RESET_BOOT', 'RST')
        .replace('UART_DEBUG', 'UART')
        .replace('GROUND', 'GND')
        .replace('POWER', 'PWR');
      return `<tr class="probe-row" data-ref="${esc(cp.probeRef)}" data-net="${esc(cp.netName)}">
        <td><b>${esc(cp.probeRef)}</b></td>
        <td class="net-cell" title="${esc(cp.netName)}"><code>${esc(cp.netName)}</code></td>
        <td>${esc(catShort)}</td>
        <td class="coord-cell">${milToMm(cp.x).toFixed(1)}, ${milToMm(cp.y).toFixed(1)}</td>
        <td><span class="pill ${isUnrouted ? 'warn' : 'ok'}">${isUnrouted ? 'UNRT' : 'ROUTED'}</span></td>
      </tr>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8"/>
<title>PogoForge Microscope — ${esc(projectName)}</title>
<style>
  * { box-sizing: border-box; }
  :root { color-scheme: dark; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0b0f17; color: #e9ecef; display: grid; grid-template-columns: minmax(0, 1fr) 440px; height: 100vh; width: 100vw; overflow: hidden; }
  .stage { display: flex; flex-direction: column; border-right: 1px solid #212a3a; min-width: 0; min-height: 0; height: 100vh; }
  .toolbar { padding: 8px 14px; background: #111827; border-bottom: 1px solid #212a3a; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; flex-shrink: 0; }
  .toolbar h1 { font-size: 14px; margin: 0 4px 0 0; color: #f8f9fa; }
  .toolbar label { font-size: 11.5px; display: inline-flex; align-items: center; gap: 4px; cursor: pointer; background: #1e293b; padding: 4px 8px; border-radius: 6px; border: 1px solid #283548; user-select: none; }
  .toolbar label:hover { border-color: #475569; }
  .zoom-controls { display: inline-flex; align-items: center; gap: 4px; background: #0f172a; border: 1px solid #283548; border-radius: 7px; padding: 2px 4px; margin-left: auto; }
  .zbtn { appearance: none; border: 1px solid #334155; background: #1e293b; color: #f1f5f9; font-size: 12px; font-weight: 700; line-height: 1; padding: 5px 8px; border-radius: 5px; cursor: pointer; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .zbtn:hover { background: #334155; border-color: #64748b; }
  .zbtn:active { background: #0f172a; }
  .zbtn.zreset { font-family: inherit; font-weight: 600; font-size: 11.5px; padding: 5px 9px; }
  .zreadout { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px; color: #38bdf8; min-width: 44px; text-align: center; font-weight: 700; }
  .canvas-wrap { position: relative; flex: 1; min-height: 0; min-width: 0; display: flex; align-items: center; justify-content: center; padding: 12px; overflow: hidden; user-select: none; -webkit-user-select: none; }
  svg { width: 100%; height: 100%; max-width: 100%; max-height: 100%; display: block; background: #0d1320; border: 1px solid #1f2937; border-radius: 8px; cursor: grab; touch-action: none; }
  .canvas-wrap.panning svg { cursor: grabbing; }
  svg.hide-labels .svg-label, svg.hide-labels .probe-label { display: none !important; }
  .probe-label.dense-hidden { display: none; }
  .probe.selected .probe-label.dense-hidden { display: inline; }
  .clickable { cursor: pointer; }
  .hl-ring { opacity: 0; pointer-events: none; transition: opacity 0.12s ease; }
  .probe.selected .hl-ring, .header-pin.selected .hl-ring { opacity: 1; }
  .trace-seg { transition: opacity 0.12s ease; }
  svg.has-selection .trace-seg { opacity: 0.2; }
  svg.has-selection .trace-seg.selected { opacity: 1; stroke: #38bdf8; filter: drop-shadow(0 0 6px #38bdf8); }
  svg.has-selection .probe:not(.selected), svg.has-selection .header-pin:not(.selected) { opacity: 0.38; }
  .inspector-badge { position: absolute; left: 22px; bottom: 22px; z-index: 20; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; max-width: calc(100% - 44px); padding: 8px 12px; border-radius: 8px; background: rgba(15, 23, 42, 0.94); border: 1px solid #38bdf8; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.48); font-size: 12px; color: #e2e8f0; backdrop-filter: blur(4px); }
  .inspector-badge[hidden] { display: none; }
  .ins-pill { background: #0284c7; color: #f8fafc; font-weight: 700; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; padding: 2px 7px; border-radius: 5px; }
  .ins-net { color: #fde047; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-weight: 600; }
  .ins-sep { color: #475569; }
  .ins-close { appearance: none; border: none; background: transparent; color: #94a3b8; font-size: 16px; line-height: 1; padding: 0 2px 0 6px; cursor: pointer; }
  .ins-close:hover { color: #f8fafc; }
  .canvas-hint { position: absolute; right: 22px; bottom: 20px; z-index: 10; font-size: 11px; color: #64748b; background: rgba(13, 19, 32, 0.78); padding: 3px 8px; border-radius: 5px; pointer-events: none; }
  .sidebar { padding: 14px; overflow-y: auto; overflow-x: hidden; background: #0f1623; font-size: 12px; min-height: 0; height: 100vh; }
  .cards { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 12px; }
  .card { background: #172133; border: 1px solid #26344d; border-radius: 8px; padding: 8px 10px; }
  .card .k { color: #94a3b8; font-size: 11px; }
  .card .v { font-size: 15px; font-weight: 700; margin-top: 2px; color: #f8fafc; }
  .pill { display: inline-block; padding: 2px 6px; border-radius: 999px; font-size: 10px; font-weight: 700; white-space: nowrap; }
  .pill.ok { background: rgba(32, 201, 151, 0.2); color: #63e6be; border: 1px solid #20c997; }
  .pill.warn { background: rgba(255, 146, 43, 0.2); color: #ffc078; border: 1px solid #ff922b; }
  table { width: 100%; table-layout: fixed; border-collapse: collapse; margin-top: 8px; font-size: 11.5px; }
  th, td { text-align: left; padding: 5px 4px; border-bottom: 1px solid #1f2a3d; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  th { color: #94a3b8; font-weight: 600; position: sticky; top: 0; background: #0f1623; }
  tr.probe-row { cursor: pointer; }
  tr.probe-row:hover { background: rgba(56, 189, 248, 0.1); }
  tr.probe-row.selected { background: rgba(56, 189, 248, 0.22); }
  .net-cell { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .coord-cell { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; color: #cbd5e1; }
</style>
</head>
<body>
  <div class="stage">
    <div class="toolbar">
      <h1>PogoForge · ${esc(projectName)} (${esc(plan.profile.toUpperCase())} / ${esc(plan.pogoSpec.series)})</h1>
      <label><input type="checkbox" checked onchange="toggle('layer-carrier', this.checked)"/> Carrier (${layout.layerCount}L)</label>
      <label><input type="checkbox" checked onchange="toggle('layer-guide', this.checked)"/> Guide Plate</label>
      <label><input type="checkbox" checked onchange="toggle('layer-mlcc', this.checked)"/> MLCC Keepouts</label>
      <label><input type="checkbox" checked onchange="toggle('layer-supports', this.checked)"/> Support Posts</label>
      <label><input type="checkbox" checked onchange="toggle('layer-traces', this.checked)"/> Traces</label>
      <label><input type="checkbox" checked onchange="toggleLabels(this.checked)"/> Labels</label>
      <div class="zoom-controls" aria-label="Zoom Controls">
        <button type="button" class="zbtn" id="btn-zoom-out" title="Zoom Out (-)">−</button>
        <span class="zreadout" id="zoom-readout">100%</span>
        <button type="button" class="zbtn" id="btn-zoom-in" title="Zoom In (+)">+</button>
        <button type="button" class="zbtn zreset" id="btn-zoom-reset" title="Reset 1:1">Reset 1:1</button>
      </div>
    </div>
    <div class="canvas-wrap" id="canvas-wrap">
      <svg id="microscope-svg" viewBox="${vbX} ${vbY} ${vbW} ${vbH}" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">
        <g id="layer-carrier">
          <rect x="0" y="0" width="${round3(W)}" height="${round3(H)}" fill="#111b2e" stroke="#e599f7" stroke-width="10"/>
          <g id="layer-traces">
            ${tracksSvg}
            ${viasSvg}
          </g>
          <g id="layer-headers">
            ${headersSvg}
          </g>
          <g id="layer-probes">
            ${probesSvg}
          </g>
          <g id="layer-m3">
            ${m3Svg}
          </g>
        </g>
        <g id="layer-guide" pointer-events="none">
          ${guidePlateSvg}
        </g>
        <g id="layer-dut" pointer-events="none">
          <polygon points="${dutMirroredOutline}" fill="none" stroke="#38d9a9" stroke-width="8" stroke-dasharray="20 10"/>
          <g id="layer-mlcc" pointer-events="none">
            ${mlccKeepoutsSvg}
          </g>
        </g>
        <g id="layer-mech" pointer-events="none">
          <g id="layer-supports" pointer-events="none">
            ${supportSvg}
          </g>
          ${centroidSvg}
        </g>
      </svg>
      <div id="inspector-badge" class="inspector-badge" hidden role="status" aria-live="polite">
        <span class="ins-pill" id="ins-ref"></span>
        <span class="ins-sep">|</span>
        <code class="ins-net" id="ins-net"></code>
        <span class="ins-sep">|</span>
        <span>Carrier (<span id="ins-xy"></span>) mm</span>
        <span class="ins-sep">|</span>
        <span>Header <b id="ins-hdr"></b></span>
        <span class="ins-sep">|</span>
        <span>Side <b id="ins-side"></b></span>
        <button type="button" class="ins-close" id="ins-close" title="Clear selection (Esc)">×</button>
      </div>
      <div class="canvas-hint">Wheel: Zoom · Drag: Pan · Click TP/Header: Inspect</div>
    </div>
  </div>
  <div class="sidebar">
    <div class="cards">
      <div class="card"><div class="k">CAD Mirror Residual</div><div class="v">${emitted.mirrorResidualMaxMm.toFixed(3)} mm</div></div>
      <div class="card"><div class="k">Carrier Size</div><div class="v">${layout.carrierWidthMm}×${layout.carrierHeightMm} mm</div></div>
      <div class="card"><div class="k">Probes / Coverage</div><div class="v">${plan.probedNetsCount}/${plan.targetNetsCount} (${plan.coveragePct}%)</div></div>
      <div class="card"><div class="k">Spring Force / Drift</div><div class="v">${plan.mechanics.totalSpringForceKgf} kgf / ${plan.mechanics.centroidDriftPct}%</div></div>
      <div class="card"><div class="k">Routed / Unrouted</div><div class="v">${layout.routedNets.length} / ${layout.unroutedNets.length}</div></div>
      <div class="card"><div class="k">Dual-Gate Verify</div><div class="v"><span class="pill ${carrierGate.ok && guideGate.ok ? 'ok' : 'warn'}">${carrierGate.ok && guideGate.ok ? 'PASS (0 ERR)' : 'CHECK'}</span></div></div>
    </div>
    <div style="margin-bottom:10px; color:#94a3b8; line-height:1.5;">
      <b>Probed Side:</b> ${esc(plan.selectedSide)} · <b>IPC Stackup:</b> ±${plan.mechanics.ipcToleranceStackupMm} mm<br/>
      <b>DUT POURED SHA-256:</b> <code>${esc(emitted.pouredImmutabilityReceipt.dutOriginalPouredSha256.slice(0, 16))}</code> (Locked)<br/>
      <b>JLCPCB ≤100×100mm:</b> ${layout.fitsJlc100x100Cap ? 'YES (¥5 tier)' : 'NO (standard tier)'}
    </div>
    <h3 style="margin:8px 0 4px; font-size:13px;">Probe Registration Table (${layout.probes.length})</h3>
    <table>
      <colgroup><col style="width:46px"/><col style="width:142px"/><col style="width:52px"/><col style="width:98px"/><col style="width:72px"/></colgroup>
      <thead><tr><th>Ref</th><th>Net</th><th>Cat</th><th>Carrier (mm)</th><th>Route</th></tr></thead>
      <tbody>${probeRowsHtml}</tbody>
    </table>
  </div>
<script>
function toggle(id, on) {
  const el = document.getElementById(id);
  if (el) el.style.display = on ? '' : 'none';
}
function toggleLabels(on) {
  const svg = document.getElementById('microscope-svg');
  if (svg) svg.classList.toggle('hide-labels', !on);
}
(function () {
  const svg = document.getElementById('microscope-svg');
  const wrap = document.getElementById('canvas-wrap');
  const zoomReadout = document.getElementById('zoom-readout');
  const btnIn = document.getElementById('btn-zoom-in');
  const btnOut = document.getElementById('btn-zoom-out');
  const btnReset = document.getElementById('btn-zoom-reset');
  const badge = document.getElementById('inspector-badge');
  const insRef = document.getElementById('ins-ref');
  const insNet = document.getElementById('ins-net');
  const insXy = document.getElementById('ins-xy');
  const insHdr = document.getElementById('ins-hdr');
  const insSide = document.getElementById('ins-side');
  const insClose = document.getElementById('ins-close');
  if (!svg || !wrap) return;

  const BASE_VB = { x: ${vbX}, y: ${vbY}, w: ${vbW}, h: ${vbH} };
  const MIN_ZOOM = 0.5;
  const MAX_ZOOM = 8.0;
  let zoom = 1.0;
  let vb = { x: BASE_VB.x, y: BASE_VB.y, w: BASE_VB.w, h: BASE_VB.h };

  function clampZoom(z) {
    return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
  }

  function applyViewBox() {
    svg.setAttribute('viewBox', vb.x.toFixed(3) + ' ' + vb.y.toFixed(3) + ' ' + vb.w.toFixed(3) + ' ' + vb.h.toFixed(3));
    if (zoomReadout) zoomReadout.textContent = Math.round(zoom * 100) + '%';
  }

  function clientToSvg(clientX, clientY, ctmInvOverride) {
    const ctm = ctmInvOverride || (svg.getScreenCTM && svg.getScreenCTM() ? svg.getScreenCTM().inverse() : null);
    if (ctm && svg.createSVGPoint) {
      const pt = svg.createSVGPoint();
      pt.x = clientX;
      pt.y = clientY;
      const out = pt.matrixTransform(ctm);
      return { x: out.x, y: out.y };
    }
    const rect = svg.getBoundingClientRect();
    const rx = rect.width > 0 ? (clientX - rect.left) / rect.width : 0.5;
    const ry = rect.height > 0 ? (clientY - rect.top) / rect.height : 0.5;
    return { x: vb.x + rx * vb.w, y: vb.y + ry * vb.h };
  }

  function zoomAt(anchorSvgPt, factor) {
    const nextZoom = clampZoom(zoom * factor);
    if (Math.abs(nextZoom - zoom) < 1e-6) return;
    const nextW = BASE_VB.w / nextZoom;
    const nextH = BASE_VB.h / nextZoom;
    const ratioW = nextW / vb.w;
    const ratioH = nextH / vb.h;
    vb.x = anchorSvgPt.x - (anchorSvgPt.x - vb.x) * ratioW;
    vb.y = anchorSvgPt.y - (anchorSvgPt.y - vb.y) * ratioH;
    vb.w = nextW;
    vb.h = nextH;
    zoom = nextZoom;
    applyViewBox();
  }

  function zoomCenter(factor) {
    zoomAt({ x: vb.x + vb.w / 2, y: vb.y + vb.h / 2 }, factor);
  }

  function resetView() {
    zoom = 1.0;
    vb = { x: BASE_VB.x, y: BASE_VB.y, w: BASE_VB.w, h: BASE_VB.h };
    applyViewBox();
  }

  svg.addEventListener('wheel', function (e) {
    e.preventDefault();
    const clampedDelta = Math.max(-120, Math.min(120, e.deltaY));
    const factor = Math.exp(-clampedDelta * 0.0025);
    const anchor = clientToSvg(e.clientX, e.clientY);
    zoomAt(anchor, factor);
  }, { passive: false });

  if (btnIn) btnIn.addEventListener('click', function () { zoomCenter(1.25); });
  if (btnOut) btnOut.addEventListener('click', function () { zoomCenter(1 / 1.25); });
  if (btnReset) btnReset.addEventListener('click', resetView);

  let isPanning = false;
  let didDrag = false;
  let dragStartClient = { x: 0, y: 0 };
  let dragStartSvg = { x: 0, y: 0 };
  let dragStartVB = { x: 0, y: 0, w: 0, h: 0 };
  let dragInvCtm = null;

  svg.addEventListener('pointerdown', function (e) {
    if (e.button !== 0) return;
    isPanning = true;
    didDrag = false;
    dragStartClient = { x: e.clientX, y: e.clientY };
    dragStartVB = { x: vb.x, y: vb.y, w: vb.w, h: vb.h };
    dragInvCtm = svg.getScreenCTM && svg.getScreenCTM() ? svg.getScreenCTM().inverse() : null;
    dragStartSvg = clientToSvg(e.clientX, e.clientY, dragInvCtm);
  });

  window.addEventListener('pointermove', function (e) {
    if (!isPanning) return;
    const dxPx = e.clientX - dragStartClient.x;
    const dyPx = e.clientY - dragStartClient.y;
    if (!didDrag && Math.hypot(dxPx, dyPx) > 4) {
      didDrag = true;
      wrap.classList.add('panning');
    }
    if (!didDrag) return;
    const curSvg = clientToSvg(e.clientX, e.clientY, dragInvCtm);
    vb.x = dragStartVB.x - (curSvg.x - dragStartSvg.x);
    vb.y = dragStartVB.y - (curSvg.y - dragStartSvg.y);
    applyViewBox();
  });

  function stopPan() {
    if (!isPanning) return;
    isPanning = false;
    wrap.classList.remove('panning');
  }
  window.addEventListener('pointerup', stopPan);
  window.addEventListener('pointercancel', stopPan);

  const probeEls = Array.from(svg.querySelectorAll('.probe'));
  const headerEls = Array.from(svg.querySelectorAll('.header-pin'));
  const traceEls = Array.from(svg.querySelectorAll('.trace-seg'));
  const rowEls = Array.from(document.querySelectorAll('tr.probe-row'));

  function clearSelection() {
    svg.classList.remove('has-selection');
    probeEls.forEach(function (el) { el.classList.remove('selected'); });
    headerEls.forEach(function (el) { el.classList.remove('selected'); });
    traceEls.forEach(function (el) { el.classList.remove('selected'); });
    rowEls.forEach(function (el) { el.classList.remove('selected'); });
    if (badge) badge.hidden = true;
  }

  function selectFeature(ref, pinHint) {
    clearSelection();
    const matchedProbe = ref
      ? probeEls.find(function (el) { return el.dataset.ref === ref; }) || null
      : null;
    const matchedHeaders = headerEls.filter(function (el) {
      return (ref && el.dataset.ref === ref) || (pinHint && el.dataset.pin === pinHint);
    });
    const src = matchedProbe || matchedHeaders[0];
    if (!src) return;

    const netName = src.dataset.net || '';
    const refLabel = src.dataset.ref || pinHint || 'N/A';
    const xMm = src.dataset.x || '0.00';
    const yMm = src.dataset.y || '0.00';
    const hdrLabel = pinHint || (matchedHeaders.length > 0
      ? matchedHeaders.map(function (h) { return h.dataset.pin; }).join(', ')
      : (src.dataset.header || 'N/A'));
    const sideLabel = src.dataset.side || '${esc(boardSide)}';

    svg.classList.add('has-selection');
    if (matchedProbe) matchedProbe.classList.add('selected');
    matchedHeaders.forEach(function (h) { h.classList.add('selected'); });
    if (netName) {
      traceEls.forEach(function (t) {
        if (t.dataset.net === netName) t.classList.add('selected');
      });
    }
    rowEls.forEach(function (r) {
      if (r.dataset.ref === refLabel) {
        r.classList.add('selected');
        if (r.scrollIntoView) r.scrollIntoView({ block: 'nearest' });
      }
    });

    if (badge && insRef && insNet && insXy && insHdr && insSide) {
      insRef.textContent = refLabel;
      insNet.textContent = netName || '(no net)';
      insXy.textContent = xMm + ', ' + yMm;
      insHdr.textContent = hdrLabel;
      insSide.textContent = sideLabel;
      badge.hidden = false;
    }
  }

  svg.addEventListener('click', function (e) {
    if (didDrag) {
      didDrag = false;
      return;
    }
    const target = e.target && e.target.closest ? e.target.closest('.probe, .header-pin') : null;
    if (!target) {
      clearSelection();
      return;
    }
    selectFeature(target.dataset.ref || '', target.dataset.pin || '');
  });

  rowEls.forEach(function (row) {
    row.addEventListener('click', function () {
      selectFeature(row.dataset.ref || '', '');
    });
  });

  if (insClose) insClose.addEventListener('click', clearSelection);
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') clearSelection();
  });

  applyViewBox();
})();
</script>
</body>
</html>
`;
}
