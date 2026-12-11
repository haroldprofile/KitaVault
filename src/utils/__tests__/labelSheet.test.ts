import { inflateSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { InventoryItem } from '../../types';
import { encodeCode128B } from '../barcode';
import {
  buildLabelSheetPages,
  generateLabelSheetPdfBytes,
  PAPER_SIZES,
  STICKER_PRESETS,
} from '../labelSheet';

const mockIsNativePlatform = vi.fn(() => false);
const mockWriteFile = vi.fn(async (_opts: unknown) => ({
  uri: 'file:///cache/kitavault-stickers.pdf',
}));
const mockShare = vi.fn(async (_opts: unknown) => ({ activityType: 'test' }));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => mockIsNativePlatform(),
  },
}));

vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE' },
  Filesystem: {
    writeFile: (opts: unknown) => mockWriteFile(opts),
  },
}));

vi.mock('@capacitor/share', () => ({
  Share: {
    share: (opts: unknown) => mockShare(opts),
  },
}));

import {
  applyPrintPageSize,
  ensurePdfFilename,
  printStickerSheet,
  saveOrSharePdf,
  uint8ArrayToBase64,
} from '../nativePrint';

function makeItem(overrides: Partial<InventoryItem> = {}): InventoryItem {
  return {
    id: 1,
    name: 'Coffee Pack',
    categoryId: 1,
    sku: 'FD-COF-01',
    barcode: '480001',
    costPrice: 180,
    sellingPrice: 280,
    stock: 20,
    lowStockThreshold: 5,
    updatedAt: '2026-12-05T00:00:00.000Z',
    ...overrides,
  };
}

function decodePdfForTest(bytes: Uint8Array): {
  raw: string;
  content: string;
  pageCount: number;
  mediaBoxes: Array<{ width: number; height: number }>;
} {
  const raw = Buffer.from(bytes).toString('latin1');
  const chunks: string[] = [];
  const tryInflate = (slice: string): string | null => {
    try {
      return inflateSync(Buffer.from(slice, 'latin1')).toString('latin1');
    } catch {
      return null;
    }
  };
  const streamRe = /\bstream\r?\n([\s\S]*?)(\r?\n?)endstream/g;
  let match: RegExpExecArray | null;
  while ((match = streamRe.exec(raw)) !== null) {
    const [, body, delim] = match;
    const inflated =
      tryInflate(body) ??
      (delim.length > 0 ? tryInflate(body + delim[0]) : null) ??
      (delim.length > 1 ? tryInflate(body + delim) : null);
    chunks.push(inflated ?? body);
  }
  const pageMatches = raw.match(/\/Type\s*\/Page(?!s)\b/g) ?? [];
  const mediaBoxes: Array<{ width: number; height: number }> = [];
  const boxRe = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g;
  while ((match = boxRe.exec(raw)) !== null) {
    mediaBoxes.push({ width: Number(match[1]), height: Number(match[2]) });
  }
  return {
    raw,
    content: chunks.join('\n'),
    pageCount: pageMatches.length,
    mediaBoxes,
  };
}

afterEach(() => {
  vi.clearAllMocks();
  mockIsNativePlatform.mockReturnValue(false);
  vi.unstubAllGlobals();
});

describe('labelSheet constants & layout builder', () => {
  it('exposes exact A4 and Short/Letter paper sizes and common sticker presets', () => {
    expect(PAPER_SIZES.a4).toEqual({
      id: 'a4',
      label: expect.stringContaining('A4'),
      widthMm: 210,
      heightMm: 297,
    });
    expect(PAPER_SIZES.letter).toEqual({
      id: 'letter',
      label: expect.stringContaining('Letter'),
      widthMm: 215.9,
      heightMm: 279.4,
    });

    const dims = STICKER_PRESETS.map((p) => `${p.widthMm}x${p.heightMm}`);
    expect(dims).toEqual(
      expect.arrayContaining(['50x25', '40x25', '60x40', '70x35', '80x45'])
    );
  });

  it('computes A4 and Letter grid capacity accurately and paginates multi-product batches', () => {
    const itemA = makeItem({ id: 1, name: 'Arabica', sku: 'KV-001', barcode: '480001' });
    const itemB = makeItem({ id: 2, name: 'Robusta', sku: 'KV-002', barcode: undefined });

    const a4 = buildLabelSheetPages(
      [
        { item: itemA, quantity: 12 },
        { item: itemB, quantity: 13 },
      ],
      {
        paperSize: 'a4',
        stickerSize: { widthMm: 80, heightMm: 45 },
        marginMm: 10,
        gapMm: 4,
        showPrice: true,
      }
    );

    expect(a4.cols).toBe(2);
    expect(a4.rows).toBe(5);
    expect(a4.perPage).toBe(10);
    expect(a4.totalLabels).toBe(25);
    expect(a4.cutBorder).toBe(true);
    expect(a4.pages.map((p) => p.length)).toEqual([10, 10, 5]);
    expect(a4.pages[0][0].code).toBe('480001');
    expect(a4.pages[1][2].code).toBe('KV-002');
    expect(a4.pages[0][0].barcodeModules).toEqual(encodeCode128B('480001'));
    expect(a4.pages[1][2].barcodeModules).toEqual(encodeCode128B('KV-002'));

    const letter = buildLabelSheetPages([{ item: itemA, quantity: 27 }], {
      paperSize: 'letter',
      stickerSize: { widthMm: 50, heightMm: 28 },
      marginMm: 10,
      gapMm: 2,
      showPrice: false,
    });
    expect(letter.cols).toBe(3);
    expect(letter.rows).toBe(8);
    expect(letter.perPage).toBe(24);
    expect(letter.pages.map((p) => p.length)).toEqual([24, 3]);
  });

  it('handles showPrice on/off including zero sellingPrice, and showCutBorder flag', () => {
    const freeItem = makeItem({ sellingPrice: 0 });
    const withPrice = buildLabelSheetPages([{ item: freeItem, quantity: 1 }], {
      paperSize: 'a4',
      stickerSize: { widthMm: 50, heightMm: 25 },
      showPrice: true,
      showCutBorder: false,
    });
    expect(withPrice.cutBorder).toBe(false);
    expect(withPrice.pages[0][0].priceText).toBe('₱0.00');

    const withoutPrice = buildLabelSheetPages([{ item: freeItem, quantity: 1 }], {
      paperSize: 'a4',
      stickerSize: { widthMm: 50, heightMm: 25 },
      showPrice: false,
    });
    expect(withoutPrice.cutBorder).toBe(true);
    expect('priceText' in withoutPrice.pages[0][0]).toBe(false);
  });

  it('skips non-positive/NaN quantities, floors positive decimals, and clamps negative margin/gap', () => {
    const layout = buildLabelSheetPages(
      [
        { item: makeItem({ id: 1 }), quantity: 0 },
        { item: makeItem({ id: 2 }), quantity: -4 },
        { item: makeItem({ id: 3 }), quantity: Number.NaN },
        { item: makeItem({ id: 4, sku: 'DEC-1', barcode: undefined }), quantity: 2.9 },
      ],
      {
        paperSize: 'a4',
        stickerSize: { widthMm: 50, heightMm: 25 },
        marginMm: -5,
        gapMm: -2,
        showPrice: false,
      }
    );

    expect(layout.totalLabels).toBe(2);
    expect(layout.pages).toHaveLength(1);
    expect(layout.pages[0][0].xMm).toBe(0);
    expect(layout.pages[0][0].yMm).toBe(0);
    expect(layout.pages[0][1].xMm).toBe(50);
    expect(layout.pages[0][1].yMm).toBe(0);
  });

  it('throws clear Error on zero, negative, NaN, or oversized sticker dimensions', () => {
    const baseEntries = [{ item: makeItem(), quantity: 1 }];
    expect(() =>
      buildLabelSheetPages(baseEntries, {
        paperSize: 'a4',
        stickerSize: { widthMm: 0, heightMm: 25 },
        showPrice: false,
      })
    ).toThrow(/positive/i);

    expect(() =>
      buildLabelSheetPages(baseEntries, {
        paperSize: 'a4',
        stickerSize: { widthMm: 50, heightMm: -10 },
        showPrice: false,
      })
    ).toThrow(/positive/i);

    expect(() =>
      buildLabelSheetPages(baseEntries, {
        paperSize: 'a4',
        stickerSize: { widthMm: 220, heightMm: 310 },
        showPrice: false,
      })
    ).toThrow(/exceeds/i);
  });
});

describe('generateLabelSheetPdfBytes', () => {
  it('throws on empty layout', () => {
    const empty = buildLabelSheetPages([], {
      paperSize: 'a4',
      stickerSize: { widthMm: 50, heightMm: 25 },
      showPrice: true,
    });
    expect(() => generateLabelSheetPdfBytes(empty)).toThrow(/at least one label/i);
  });

  it('generates multi-page vector PDF with MediaBox, searchable ASCII text, price toggle, and cut border ops', () => {
    const item = makeItem({ name: 'Coffee Pack', sku: 'FD-COF-01', barcode: '480001', sellingPrice: 280 });
    const countDrawOps = (content: string) =>
      (content.match(/\b(?:re|l)\b/g) ?? []).length;

    const withPriceAndBorder = generateLabelSheetPdfBytes(
      buildLabelSheetPages([{ item, quantity: 12 }], {
        paperSize: 'letter',
        stickerSize: { widthMm: 80, heightMm: 45 },
        marginMm: 10,
        gapMm: 4,
        showPrice: true,
        showCutBorder: true,
      })
    );
    const decodedOn = decodePdfForTest(withPriceAndBorder);
    expect(decodedOn.raw.startsWith('%PDF-')).toBe(true);
    expect(decodedOn.pageCount).toBe(2);
    expect(decodedOn.mediaBoxes[0].width).toBeCloseTo(612, 0);
    expect(decodedOn.mediaBoxes[0].height).toBeCloseTo(792, 0);
    expect(decodedOn.content).toContain('Coffee Pack');
    expect(decodedOn.content).toContain('480001');
    expect(decodedOn.content).toContain('PHP 280.00');

    const noPriceNoBorder = generateLabelSheetPdfBytes(
      buildLabelSheetPages([{ item, quantity: 12 }], {
        paperSize: 'letter',
        stickerSize: { widthMm: 80, heightMm: 45 },
        marginMm: 10,
        gapMm: 4,
        showPrice: false,
        showCutBorder: false,
      })
    );
    const decodedOff = decodePdfForTest(noPriceNoBorder);
    expect(decodedOff.content).not.toContain('280.00');
    expect(decodedOff.content).toContain('Coffee Pack');
    expect(countDrawOps(decodedOn.content)).toBeGreaterThan(
      countDrawOps(decodedOff.content)
    );
  });
});

describe('nativePrint helpers', () => {
  it('normalizes PDF filenames cleanly', () => {
    expect(ensurePdfFilename('  labels  ')).toBe('labels.pdf');
    expect(ensurePdfFilename('stickers.PDF')).toBe('stickers.PDF');
    expect(ensurePdfFilename('   ')).toBe('kitavault-sticker-labels.pdf');
  });

  it('encodes large Uint8Array (>64KB) to accurate base64 without stack overflow', () => {
    const size = 70_000;
    const bytes = new Uint8Array(size);
    for (let i = 0; i < size; i += 1) {
      bytes[i] = i % 251;
    }
    const base64 = uint8ArrayToBase64(bytes);
    const roundTrip = new Uint8Array(Buffer.from(base64, 'base64'));
    expect(roundTrip).toEqual(bytes);
  });

  it('updates @page size style and routes printStickerSheet to native bridge or window.print', () => {
    const styleEl = { id: '', textContent: '' };
    const head = { appendChild: vi.fn() };
    vi.stubGlobal('document', {
      head,
      getElementById: vi.fn(() => null),
      createElement: vi.fn(() => styleEl),
    });

    const nativePrintFn = vi.fn(() => true);
    const webPrintFn = vi.fn();
    vi.stubGlobal('window', {
      KitaVaultPrint: { printCurrentPage: nativePrintFn },
      print: webPrintFn,
    });

    mockIsNativePlatform.mockReturnValue(true);
    expect(printStickerSheet('letter', 'Batch Job')).toBe('native');
    expect(styleEl.textContent).toContain('215.9mm 279.4mm');
    expect(nativePrintFn).toHaveBeenCalledWith('Batch Job');
    expect(webPrintFn).not.toHaveBeenCalled();

    mockIsNativePlatform.mockReturnValue(false);
    expect(printStickerSheet('a4')).toBe('web');
    expect(styleEl.textContent).toContain('210mm 297mm');
    expect(webPrintFn).toHaveBeenCalledTimes(1);

    applyPrintPageSize('letter');
    expect(styleEl.textContent).toContain('215.9mm 279.4mm');
  });

  it('saves PDF via Blob download on web and Filesystem.writeFile + Share.share on native', async () => {
    const pdfBytes = new Uint8Array([37, 80, 68, 70, 45]);

    const clickFn = vi.fn();
    const anchorEl = { href: '', download: '', click: clickFn };
    vi.stubGlobal('document', {
      createElement: vi.fn(() => anchorEl),
    });
    const createObjectURL = vi.fn(() => 'blob:kitavault/123');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });

    mockIsNativePlatform.mockReturnValue(false);
    await saveOrSharePdf(pdfBytes, 'my-stickers');
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(anchorEl.download).toBe('my-stickers.pdf');
    expect(clickFn).toHaveBeenCalledTimes(1);
    expect(mockWriteFile).not.toHaveBeenCalled();

    mockIsNativePlatform.mockReturnValue(true);
    await saveOrSharePdf(pdfBytes, 'android-labels');
    expect(mockWriteFile).toHaveBeenCalledWith({
      path: 'android-labels.pdf',
      data: uint8ArrayToBase64(pdfBytes),
      directory: 'CACHE',
    });
    expect(mockShare).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'android-labels.pdf',
        url: 'file:///cache/kitavault-stickers.pdf',
      })
    );
  });
});
