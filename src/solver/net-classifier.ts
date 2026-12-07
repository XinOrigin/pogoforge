import type { NetMetadata, ParsedPcb, SchematicNetHint } from '../format/types.js';

export type BringupCategory =
  | 'SWD_JTAG'
  | 'RESET_BOOT'
  | 'UART_DEBUG'
  | 'USB'
  | 'I2C_SPI'
  | 'POWER'
  | 'GROUND';

export interface ClassifiedNet {
  netName: string;
  isBringup: boolean;
  bringupCategory: BringupCategory | null;
  priority: number; // higher = probed first
  isHighSpeed: boolean;
  highSpeedReason: string | null;
  maxStubMm: number;
  isPowerOrGnd: boolean;
}

export interface HighSpeedOverrideMap {
  [netPattern: string]: {
    maxStubMm: number;
    reason?: string;
  };
}

const GROUND_PATTERNS = [
  /^GND$/i,
  /^[ADPQ]?GND($|[_-])/i,
  /(_|^)GND(_|$)/i,
  /^VSS($|[_-])/i,
  /^PGND/i,
  /^AGND/i,
];

const POWER_PATTERNS = [
  /^\+?3V3($|[_-])/i,
  /^\+?3\.3V($|[_-])/i,
  /^\+?5V($|[_-])/i,
  /^\+?12V($|[_-])/i,
  /^\+?24V($|[_-])/i,
  /^\+?1V8($|[_-])/i,
  /^VCC($|[_-])/i,
  /^VDD($|[_-])/i,
  /^VBAT($|[_-])/i,
  /^VBUS($|[_-])/i,
  /^USB_VBUS$/i,
  /^VIN($|[_-])/i,
  /(_|^)(3V3|5V|12V|VCC|VDD|VBAT|VBUS)($|_)/i,
];

const SWD_JTAG_PATTERNS = [
  /SWD(IO|CLK)/i,
  /^SWO$/i,
  /(_|^)(JTAG|JTMS|JTCK|JTDI|JTDO|NJTRST|SWDIO|SWCLK)($|_)/i,
  /(_|^)(TCK|TMS|TDI|TDO|TRST)($|_)/i,
];

const RESET_BOOT_PATTERNS = [
  /(_|^)(NRST|NRESET|RST|RESET|RST_N|RESET_N|CHIP_EN|MCU_EN|BOOT|BOOT0|BOOT1|IO0|GPIO0|MD)($|_)/i,
  /^EN$/i,
  /BOOT_STOP/i,
];

const UART_PATTERNS = [
  /(_|^)(UART\d*_?(TX|RX)|TXD\d*|RXD\d*|DBG_TX|DBG_RX|DEBUG_TX|DEBUG_RX|CONSOLE_TX|CONSOLE_RX)($|_)/i,
  /^(TX|RX)$/i,
];

const USB_PATTERNS = [
  /USB.*(DP|DM|D\+|D-|P|N|VBUS)/i,
  /(_|^)(D\+|D-|USB_P|USB_N|DP|DM)($|_)/i,
];

const I2C_SPI_PATTERNS = [
  /(_|^)(SDA|SCL|I2C\d*_(SDA|SCL)|SPI\d*_(SCK|CLK|MOSI|MISO|CS))($|_)/i,
];

const HIGHSPEED_PATTERNS: Array<{ re: RegExp; maxStubMm: number; reason: string }> = [
  { re: /DDR|DQ\d+|DQS|DM\d+/i, maxStubMm: 1.0, reason: 'DDR memory bus pattern' },
  { re: /PCIE|HDMI|MIPI|DSI|CSI|LVDS|ETH|RMII|RGMII|SGMII/i, maxStubMm: 1.2, reason: 'High-speed differential/clock bus' },
  { re: /USB.*(DP|DM|D\+|D-)|^(USB_P|USB_N)$/i, maxStubMm: 2.0, reason: 'USB differential data pair' },
  { re: /(_|^)(XTAL|OSC|HSE|LSE|XIN|XOUT|CLK_IN|MCLK)($|_)/i, maxStubMm: 1.5, reason: 'Crystal / oscillator clock net' },
  { re: /(_|^)(RF|ANT|RF_OUT|RF_IN)($|_)/i, maxStubMm: 0.8, reason: 'RF transmission path' },
  { re: /(_|^)(QSPI|SDIO|SDMMC)($|_)/i, maxStubMm: 2.5, reason: 'High-speed QSPI/SDIO interface' },
];

function matchesAny(name: string, patterns: RegExp[]): boolean {
  return patterns.some((re) => re.test(name));
}

/**
 * Deterministically classify every net in a PCB using `.epcb2` `NET` metadata,
 * `.esch2` net hints, naming conventions, and optional user `highspeed.yaml` overrides.
 */
export function classifyNets(
  pcb: ParsedPcb,
  schematicHints?: Map<string, SchematicNetHint>,
  highSpeedOverrides: HighSpeedOverrideMap = {},
): Map<string, ClassifiedNet> {
  const out = new Map<string, ClassifiedNet>();
  const allNetNames = new Set<string>();
  for (const name of pcb.nets.keys()) if (name) allNetNames.add(name);
  for (const p of pcb.pads) if (p.netName) allNetNames.add(p.netName);
  for (const v of pcb.vias) if (v.netName) allNetNames.add(v.netName);

  for (const netName of allNetNames) {
    const meta: NetMetadata | undefined = pcb.nets.get(netName);
    const hasSchHint = schematicHints ? schematicHints.has(netName) : false;

    let bringupCategory: BringupCategory | null = null;
    let priority = 20;
    let isPowerOrGnd = false;

    if (matchesAny(netName, GROUND_PATTERNS)) {
      bringupCategory = 'GROUND';
      priority = 100;
      isPowerOrGnd = true;
    } else if (matchesAny(netName, POWER_PATTERNS) || meta?.netType === '电源') {
      bringupCategory = 'POWER';
      priority = 95;
      isPowerOrGnd = true;
    } else if (matchesAny(netName, SWD_JTAG_PATTERNS)) {
      bringupCategory = 'SWD_JTAG';
      priority = 92;
    } else if (matchesAny(netName, RESET_BOOT_PATTERNS)) {
      bringupCategory = 'RESET_BOOT';
      priority = 88;
    } else if (matchesAny(netName, UART_PATTERNS)) {
      bringupCategory = 'UART_DEBUG';
      priority = 82;
    } else if (matchesAny(netName, USB_PATTERNS)) {
      bringupCategory = 'USB';
      priority = 78;
    } else if (matchesAny(netName, I2C_SPI_PATTERNS)) {
      bringupCategory = 'I2C_SPI';
      priority = 68;
    } else if (hasSchHint) {
      priority = 30;
    }

    let isHighSpeed = false;
    let highSpeedReason: string | null = null;
    let maxStubMm = 8.0;

    // 1. Explicit .epcb2 NET metadata (e.g. RA6E2 differentialName="USB_DP")
    if (meta?.differentialName) {
      isHighSpeed = true;
      highSpeedReason = `NET.differentialName=${meta.differentialName}`;
      maxStubMm = 2.0;
    } else if (meta?.equalLengthGroupName) {
      isHighSpeed = true;
      highSpeedReason = `NET.equalLengthGroupName=${meta.equalLengthGroupName}`;
      maxStubMm = 1.5;
    }

    // 2. Deterministic topology/name rules (fires even when .epcb2 NET diff fields are null)
    if (!isHighSpeed) {
      for (const rule of HIGHSPEED_PATTERNS) {
        if (rule.re.test(netName)) {
          isHighSpeed = true;
          highSpeedReason = rule.reason;
          maxStubMm = rule.maxStubMm;
          break;
        }
      }
    }

    // 3. Explicit user override wins
    for (const [pat, cfg] of Object.entries(highSpeedOverrides)) {
      const re = new RegExp(pat, 'i');
      if (re.test(netName)) {
        isHighSpeed = true;
        highSpeedReason = cfg.reason ?? `User override (${pat})`;
        maxStubMm = cfg.maxStubMm;
        break;
      }
    }

    out.set(netName, {
      netName,
      isBringup: bringupCategory !== null,
      bringupCategory,
      priority,
      isHighSpeed,
      highSpeedReason,
      maxStubMm,
      isPowerOrGnd,
    });
  }

  return out;
}
