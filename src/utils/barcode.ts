import type { InventoryItem } from '../types';

// ISO/IEC 15417 Code 128 patterns (0..105 = 11 modules each, 106 = 13-module Stop)
const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

const START_CODE_B = 104;
const STOP_CODE = 106;

export function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function generateUniqueSku(
  existingCodes: Iterable<string>,
  prefix = 'KV'
): string {
  const cleaned = normalizeCode(prefix)
    .replace(/[^A-Z0-9-]/g, '')
    .replace(/^-+|-+$/g, '');
  const safePrefix = cleaned && cleaned !== 'SKU' ? cleaned : 'KV';

  const used = new Set<string>();
  for (const code of existingCodes) {
    const norm = normalizeCode(code);
    if (norm) used.add(norm);
  }

  let seq = 1;
  while (true) {
    const candidate = `${safePrefix}-${String(seq).padStart(3, '0')}`;
    if (!used.has(candidate)) return candidate;
    seq += 1;
  }
}

export function findItemByCode(
  items: InventoryItem[],
  rawCode: string
): InventoryItem | undefined {
  const target = normalizeCode(rawCode);
  if (!target) return undefined;

  const byBarcode = items.find(
    (item) =>
      item.barcode !== undefined && normalizeCode(item.barcode) === target
  );
  if (byBarcode) return byBarcode;

  return items.find((item) => normalizeCode(item.sku) === target);
}

export function encodeCode128B(value: string): {
  value: string;
  modules: number[];
  totalModules: number;
} {
  if (value.length === 0) {
    throw new Error('Barcode value must not be empty.');
  }

  const codes: number[] = [START_CODE_B];
  let checksum = START_CODE_B;

  for (let i = 0; i < value.length; i += 1) {
    const charCode = value.charCodeAt(i);
    if (charCode < 32 || charCode > 126) {
      throw new Error(
        `Unsupported Code 128B character at index ${i}: "${value[i]}"`
      );
    }
    const sym = charCode - 32;
    codes.push(sym);
    checksum += (i + 1) * sym;
  }

  codes.push(checksum % 103);
  codes.push(STOP_CODE);

  const modules: number[] = [];
  let totalModules = 0;
  for (const code of codes) {
    for (const ch of CODE128_PATTERNS[code]) {
      const width = Number(ch);
      modules.push(width);
      totalModules += width;
    }
  }

  return { value, modules, totalModules };
}
