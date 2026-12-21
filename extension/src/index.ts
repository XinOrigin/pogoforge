/**
 * PogoForge (探针工坊) — Official EasyEDA / JLCEDA Pro Extension (.eext)
 *
 * Bundles the 100% pure-JS deterministic PogoForge compiler directly inside the
 * JLCEDA Pro extension sandbox (zero external backend, zero runtime LLM).
 */
import {
  buildFixtureZipBytes,
  forgeFixtureInBrowser,
  type BrowserInputSource,
} from '../../src/browser/workbench-core.js';

interface EdaGlobal {
  sys_FileManager?: {
    getDocumentSource?: () => Promise<string | undefined>;
  };
  dmt_Pcb?: {
    getCurrentPcbInfo?: () => Promise<{ name?: string; uuid?: string } | undefined>;
  };
  sys_FileSystem?: {
    openReadFileDialog?: (
      extensions?: string[],
      allowMultiple?: boolean,
    ) => Promise<File | File[] | undefined>;
    saveFile?: (fileData: Blob | Uint8Array, fileName?: string) => Promise<boolean | void>;
  };
  sys_IFrame?: {
    openIFrame?: (url: string, width?: number, height?: number, id?: string) => Promise<boolean | void>;
  };
  sys_Dialog?: {
    showInformationMessage?: (content: string, title?: string) => Promise<void> | void;
  };
  sys_Message?: {
    showToastMessage?: (
      content: string,
      type?: 'info' | 'success' | 'warn' | 'error',
      timer?: number,
    ) => void;
  };
}

declare const eda: EdaGlobal | undefined;

const WORKBENCH_URL = 'https://xinorigin.github.io/pogoforge/';

function notify(title: string, msg: string, level: 'info' | 'success' | 'warn' | 'error' = 'info'): void {
  if (typeof eda !== 'undefined') {
    if (eda.sys_Message?.showToastMessage) {
      eda.sys_Message.showToastMessage(msg, level, 5);
    }
    if (eda.sys_Dialog?.showInformationMessage) {
      void eda.sys_Dialog.showInformationMessage(msg, title);
      return;
    }
  }
  if (typeof console !== 'undefined') {
    console.log(`[PogoForge .eext] ${title}: ${msg}`);
  }
}

async function runInEditorCompile(opts: {
  profile: 'bringup' | 'ict';
  pogo: 'P50' | 'P75' | 'P100';
  untentVias: boolean;
  forceFileDialog?: boolean;
}): Promise<void> {
  try {
    if (typeof eda === 'undefined') {
      notify('PogoForge', '请在嘉立创 EDA 专业版编辑器环境内运行本插件。', 'warn');
      return;
    }

    let input: BrowserInputSource | null = null;

    if (!opts.forceFileDialog) {
      const pcbInfo = await eda.dmt_Pcb?.getCurrentPcbInfo?.();
      const docSource = await eda.sys_FileManager?.getDocumentSource?.();

      if (typeof docSource === 'string' && docSource.includes('DOCHEAD')) {
        input = {
          kind: 'epcb2',
          name: `${pcbInfo?.name || 'current-pcb'}.epcb2`,
          content: docSource,
        };
      }
    }

    if (!input && eda.sys_FileSystem?.openReadFileDialog) {
      const picked = await eda.sys_FileSystem.openReadFileDialog(['.epcb2', '.zip', '.epro2'], false);
      const file = Array.isArray(picked) ? picked[0] : picked;
      if (!file) return;
      const buf = new Uint8Array(await file.arrayBuffer());
      if (file.name.toLowerCase().endsWith('.epcb2')) {
        input = { kind: 'epcb2', name: file.name, content: new TextDecoder().decode(buf) };
      } else {
        input = { kind: 'zip', name: file.name, bytes: buf };
      }
    }

    if (!input) {
      notify(
        'PogoForge 探针工坊',
        '当前未获取到 .epcb2 源码。请先打开一块专业版 PCB，或使用“打开 3D 爆炸图工作台”直接拖入工程。',
        'warn',
      );
      return;
    }

    const res = forgeFixtureInBrowser(input, {
      profile: opts.profile,
      pogo: opts.pogo,
      side: 'auto',
      untentVias: opts.untentVias,
    });

    const zipBytes = buildFixtureZipBytes(res);
    const outName = `${res.emitted.safeName}-pogoforge-${opts.profile}-${opts.pogo}.zip`;

    if (eda.sys_FileSystem?.saveFile) {
      const blob = new Blob([zipBytes.buffer as ArrayBuffer], { type: 'application/zip' });
      await eda.sys_FileSystem.saveFile(blob, outName);
    }

    const summary = [
      `编译完成：${res.projectName} (${opts.profile} / ${opts.pogo})`,
      `载板尺寸：${res.layout.carrierWidthMm}×${res.layout.carrierHeightMm} mm (${res.layout.layerCount}L)`,
      `探针覆盖：${res.plan.probedNetsCount}/${res.plan.targetNetsCount} (${res.plan.coveragePct}%) | 布通：${res.layout.routedNets.length}/${res.plan.probes.length}`,
      `CAD 镜像残差：${res.verification.roundTripMaxResidualMm.toFixed(3)} mm | 几何 DRC 错误：${res.verification.carrierGate.summary.totalErrors}`,
      `3D 顶层压板：${res.artifacts.pressPlate.stats.thicknessMm} mm (水密流形=${res.artifacts.pressPlate.stats.watertightCheck.manifold})`,
      `已导出完整 11 文件 3 层治具压缩包：${outName}`,
    ].join('\n');

    notify('PogoForge 探针工坊 — 3 层治具编译成功', summary, 'success');
  } catch (err) {
    notify('PogoForge 编译失败', (err as Error).message, 'error');
  }
}

export async function forgeBringup(): Promise<void> {
  await runInEditorCompile({ profile: 'bringup', pogo: 'P75', untentVias: false });
}

export async function forgeIct(): Promise<void> {
  await runInEditorCompile({ profile: 'ict', pogo: 'P50', untentVias: true });
}

export async function forgeFromFileDialog(): Promise<void> {
  await runInEditorCompile({ profile: 'bringup', pogo: 'P75', untentVias: false, forceFileDialog: true });
}

export async function openWorkbench(): Promise<void> {
  if (typeof eda !== 'undefined' && eda.sys_IFrame?.openIFrame) {
    await eda.sys_IFrame.openIFrame('/iframe/workbench.html', 720, 420, 'pogoforge-workbench');
    return;
  }
  if (typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(WORKBENCH_URL, '_blank', 'noopener,noreferrer');
    return;
  }
  notify('PogoForge 3D 工作台', `请在浏览器打开：${WORKBENCH_URL}`, 'info');
}

export function activate(): void {
  // EasyEDA Pro extension lifecycle hook
}
