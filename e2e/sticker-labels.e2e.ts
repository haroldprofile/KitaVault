import { describe, expect, it } from 'vitest';
import type { InventoryItem } from '../src/types';
import { encodeCode128B } from '../src/utils/barcode';
import {
  buildLabelSheetPages,
  generateLabelSheetPdfBytes,
  PAPER_SIZES,
  type LabelCell,
  type LabelSelectionEntry,
  type LabelSheetLayout,
} from '../src/utils/labelSheet';
import { decodePdf, readWorkspaceFile } from './setup';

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

function assertPageGeometryValid(layout: LabelSheetLayout) {
  for (const page of layout.pages) {
    for (let i = 0; i < page.length; i++) {
      const a = page[i];
      expect(a.xMm).toBeGreaterThanOrEqual(0);
      expect(a.yMm).toBeGreaterThanOrEqual(0);
      expect(a.xMm + a.widthMm).toBeLessThanOrEqual(layout.pageWidthMm + 0.01);
      expect(a.yMm + a.heightMm).toBeLessThanOrEqual(
        layout.pageHeightMm + 0.01
      );
      for (let j = i + 1; j < page.length; j++) {
        const b = page[j];
        const overlapsX =
          a.xMm < b.xMm + b.widthMm - 0.01 && a.xMm + a.widthMm > b.xMm + 0.01;
        const overlapsY =
          a.yMm < b.yMm + b.heightMm - 0.01 &&
          a.yMm + a.heightMm > b.yMm + 0.01;
        expect(overlapsX && overlapsY).toBe(false);
      }
    }
  }
}


describe('F10: Cut-bordered sticker labels', () => {
  it('[T1-F10-01] renders Code-128B barcodeModules, code, sku, and name on each LabelCell', () => {
    const item = makeItem();
    const layout = buildLabelSheetPages([{ item, quantity: 1 }], {
      paperSize: 'a4',
      stickerSize: { widthMm: 50, heightMm: 25 },
      showPrice: true,
    });

    const cell: LabelCell = layout.pages[0][0];
    expect(cell.code).toBe('480001');
    expect(cell.sku).toBe('FD-COF-01');
    expect(cell.name).toBe('Coffee Pack');
    expect(cell.barcodeModules).toEqual(encodeCode128B('480001'));
  });

  it('[T1-F10-02] showPrice: true populates formatted PHP priceText on every cell', () => {
    const layout = buildLabelSheetPages([{ item: makeItem(), quantity: 1 }], {
      paperSize: 'a4',
      stickerSize: { widthMm: 50, heightMm: 25 },
      showPrice: true,
    });
    expect(layout.pages[0][0].priceText).toMatch(/280\.00/);
  });

  it('[T1-F10-03] showPrice: false omits priceText from cells', () => {
    const layout = buildLabelSheetPages([{ item: makeItem(), quantity: 1 }], {
      paperSize: 'a4',
      stickerSize: { widthMm: 50, heightMm: 25 },
      showPrice: false,
    });
    expect(layout.pages[0][0].priceText || '').toBe('');
  });

  it('[T1-F10-04] cutBorder defaults to true and StickerPrintModal avoids oklch inline styles', () => {
    const layout = buildLabelSheetPages([{ item: makeItem(), quantity: 1 }], {
      paperSize: 'a4',
      stickerSize: { widthMm: 50, heightMm: 25 },
      showPrice: false,
    });
    expect(layout.cutBorder).toBe(true);

    const modalSrc = readWorkspaceFile(
      'src/components/store/StickerPrintModal.tsx'
    );
    expect(modalSrc).not.toContain('oklch(');
    expect(modalSrc).toMatch(/#[0-9A-Fa-f]{3,8}/);
  });

  it('[T1-F10-05] falls back to sku when item.barcode is undefined or blank', () => {
    const item = makeItem({ sku: 'CL-TEE-01', barcode: undefined });
    const layout = buildLabelSheetPages([{ item, quantity: 1 }], {
      paperSize: 'a4',
      stickerSize: { widthMm: 50, heightMm: 25 },
      showPrice: false,
    });
    const cell = layout.pages[0][0];
    expect(cell.code).toBe('CL-TEE-01');
    expect(cell.barcodeModules).toEqual(encodeCode128B('CL-TEE-01'));
  });

  it('[T2-F10-01] long 80-character product name retains fixed cell dimensions without overlap', () => {
    const item = makeItem({
      name: 'Super Ultra Long Product Name That Exceeds Normal Sticker Width Limit 12345678',
    });
    const layout = buildLabelSheetPages([{ item, quantity: 6 }], {
      paperSize: 'a4',
      stickerSize: { widthMm: 50, heightMm: 25 },
      showPrice: true,
    });
    assertPageGeometryValid(layout);
    expect(layout.pages[0][0].widthMm).toBe(50);
    expect(layout.pages[0][0].heightMm).toBe(25);
  });

  it('[T2-F10-02] showCutBorder: false sets layout.cutBorder to false', () => {
    const layout = buildLabelSheetPages([{ item: makeItem(), quantity: 1 }], {
      paperSize: 'a4',
      stickerSize: { widthMm: 50, heightMm: 25 },
      showPrice: false,
      showCutBorder: false,
    });
    expect(layout.cutBorder).toBe(false);
  });

  it('[T2-F10-03] zero sellingPrice (0) renders 0.00 priceText when showPrice is true', () => {
    const layout = buildLabelSheetPages(
      [{ item: makeItem({ sellingPrice: 0 }), quantity: 1 }],
      {
        paperSize: 'a4',
        stickerSize: { widthMm: 50, heightMm: 25 },
        showPrice: true,
      }
    );
    expect(layout.pages[0][0].priceText).toMatch(/0\.00/);
  });

  it('[T2-F10-04] StickerPrintModal printable sticker sheet uses cut-border controls and HEX borders without oklch', () => {
    const modalSrc = readWorkspaceFile(
      'src/components/store/StickerPrintModal.tsx'
    );
    expect(modalSrc).toMatch(/cutBorder|showCutBorder/);
    expect(modalSrc).toMatch(/border/i);
    expect(modalSrc).toMatch(/#[0-9A-Fa-f]{3,8}/);
    expect(modalSrc).not.toContain('oklch');
  });

  it('[T2-F10-05] special ASCII characters in name and SKU build layout and PDF cleanly', () => {
    const item = makeItem({
      name: 'Coffee & Cream (3-in-1)',
      sku: 'CF&3-1',
      barcode: undefined,
    });
    const layout = buildLabelSheetPages([{ item, quantity: 1 }], {
      paperSize: 'a4',
      stickerSize: { widthMm: 50, heightMm: 25 },
      showPrice: true,
    });
    const pdf = generateLabelSheetPdfBytes(layout);
    const { raw, content } = decodePdf(pdf);
    expect(raw.startsWith('%PDF-')).toBe(true);
    expect(content).toContain('CF&3-1');
  });
});

describe('F11: Sheet presets & batch quantities', () => {
  it('[T1-F11-01] A4 preset uses exact 210 x 297 mm dimensions', () => {
    expect(PAPER_SIZES.a4.widthMm).toBe(210);
    expect(PAPER_SIZES.a4.heightMm).toBe(297);
    const layout = buildLabelSheetPages([{ item: makeItem(), quantity: 1 }], {
      paperSize: 'a4',
      stickerSize: { widthMm: 50, heightMm: 25 },
      showPrice: false,
    });
    expect(layout.pageWidthMm).toBe(210);
    expect(layout.pageHeightMm).toBe(297);
  });

  it('[T1-F11-02] Short / Letter preset uses exact 215.9 x 279.4 mm dimensions', () => {
    expect(PAPER_SIZES.letter.widthMm).toBe(215.9);
    expect(PAPER_SIZES.letter.heightMm).toBe(279.4);
    const layout = buildLabelSheetPages([{ item: makeItem(), quantity: 1 }], {
      paperSize: 'letter',
      stickerSize: { widthMm: 50, heightMm: 25 },
      showPrice: false,
    });
    expect(layout.pageWidthMm).toBe(215.9);
    expect(layout.pageHeightMm).toBe(279.4);
  });

  it('[T1-F11-03] custom sticker size 50x25mm on A4 (margin 10, gap 2) computes 3x10 = 30 perPage', () => {
    const layout = buildLabelSheetPages([{ item: makeItem(), quantity: 1 }], {
      paperSize: 'a4',
      stickerSize: { widthMm: 50, heightMm: 25 },
      marginMm: 10,
      gapMm: 2,
      showPrice: false,
    });
    expect(layout.cols).toBe(3);
    expect(layout.rows).toBe(10);
    expect(layout.perPage).toBe(30);
  });

  it('[T1-F11-04] batch multi-product selection expands quantities in order with non-overlapping cells', () => {
    const itemA = makeItem({ id: 1, name: 'Item A', sku: 'A-1' });
    const itemB = makeItem({ id: 2, name: 'Item B', sku: 'B-1', barcode: '480002' });
    const layout = buildLabelSheetPages(
      [
        { item: itemA, quantity: 3 },
        { item: itemB, quantity: 2 },
      ],
      {
        paperSize: 'a4',
        stickerSize: { widthMm: 50, heightMm: 25 },
        showPrice: true,
      }
    );

    expect(layout.totalLabels).toBe(5);
    expect(layout.pages).toHaveLength(1);
    expect(layout.pages[0].map((c: LabelCell) => c.sku)).toEqual([
      'A-1',
      'A-1',
      'A-1',
      'B-1',
      'B-1',
    ]);
    assertPageGeometryValid(layout);
  });

  it('[T1-F11-05] multi-page pagination splits overflow labels accurately across pages', () => {
    // 80x45mm on A4 with margin 10, gap 4 -> cols=2, rows=5, perPage=10
    const itemA = makeItem({ id: 1, sku: 'A-1' });
    const itemB = makeItem({ id: 2, sku: 'B-1' });
    const layout = buildLabelSheetPages(
      [
        { item: itemA, quantity: 12 },
        { item: itemB, quantity: 13 },
      ],
      {
        paperSize: 'a4',
        stickerSize: { widthMm: 80, heightMm: 45 },
        marginMm: 10,
        gapMm: 4,
        showPrice: false,
      }
    );

    expect(layout.perPage).toBe(10);
    expect(layout.totalLabels).toBe(25);
    expect(layout.pages.map((p: LabelCell[]) => p.length)).toEqual([10, 10, 5]);
    assertPageGeometryValid(layout);
  });

  it('[T1-F11-06] StickerPrintModal supports batch item quantities, paper presets (a4/letter), and custom sizes', () => {
    const modalSrc = readWorkspaceFile(
      'src/components/store/StickerPrintModal.tsx'
    );
    expect(modalSrc).toContain('PAPER_SIZES');
    expect(modalSrc).toContain('buildLabelSheetPages');
    expect(modalSrc).toMatch(/letter|Short/i);
    expect(modalSrc).toMatch(/a4/i);
  });

  it('[T2-F11-01] skips 0 and negative quantities cleanly returning 0 labels and [] pages', () => {
    const entries: LabelSelectionEntry[] = [
      { item: makeItem({ id: 1 }), quantity: 0 },
      { item: makeItem({ id: 2 }), quantity: -3 },
    ];
    const layout = buildLabelSheetPages(entries, {
      paperSize: 'a4',
      stickerSize: { widthMm: 50, heightMm: 25 },
      showPrice: false,
    });
    expect(layout.totalLabels).toBe(0);
    expect(layout.pages).toEqual([]);
  });

  it('[T2-F11-02] handles huge batch of 250 labels across 5 products with valid multi-page bounds', () => {
    const entries: LabelSelectionEntry[] = Array.from({ length: 5 }, (_, idx) => ({
      item: makeItem({
        id: idx + 1,
        name: `Product ${idx + 1}`,
        sku: `KV-00${idx + 1}`,
        barcode: `48000000000${idx + 1}`,
      }),
      quantity: 50,
    }));

    const layout = buildLabelSheetPages(entries, {
      paperSize: 'a4',
      stickerSize: { widthMm: 50, heightMm: 25 },
      marginMm: 10,
      gapMm: 2,
      showPrice: true,
    });

    expect(layout.perPage).toBe(30);
    expect(layout.totalLabels).toBe(250);
    expect(layout.pages).toHaveLength(9);
    expect(layout.pages[8]).toHaveLength(10);
    assertPageGeometryValid(layout);
  });

  it('[T2-F11-03] narrow custom sticker size (20x12mm) produces dense non-overlapping grid', () => {
    const layout = buildLabelSheetPages([{ item: makeItem(), quantity: 20 }], {
      paperSize: 'a4',
      stickerSize: { widthMm: 20, heightMm: 12 },
      marginMm: 8,
      gapMm: 2,
      showPrice: false,
    });
    expect(layout.cols).toBeGreaterThanOrEqual(8);
    expect(layout.pages).toHaveLength(1);
    assertPageGeometryValid(layout);
  });

  it('[T2-F11-04] oversized sticker larger than page clamps cleanly or throws explicit error without Infinity/NaN', () => {
    let layout: LabelSheetLayout | null = null;
    let caught: unknown = null;
    try {
      layout = buildLabelSheetPages([{ item: makeItem(), quantity: 2 }], {
        paperSize: 'a4',
        stickerSize: { widthMm: 220, heightMm: 310 },
        showPrice: false,
      });
    } catch (err) {
      caught = err;
    }
    if (caught !== null) {
      expect(caught).toBeInstanceOf(Error);
      expect(caught).not.toBeInstanceOf(TypeError);
      expect(caught).not.toBeInstanceOf(RangeError);
    } else {
      expect(layout).not.toBeNull();
      expect(Number.isFinite(layout!.cols)).toBe(true);
      expect(Number.isFinite(layout!.rows)).toBe(true);
      expect(layout!.cols).toBeGreaterThanOrEqual(1);
      expect(layout!.rows).toBeGreaterThanOrEqual(1);
      expect(layout!.pages).toHaveLength(2);
    }
  });

  it('[T2-F11-05] zero or negative margin/gap inputs keep all cell coordinates non-negative and inside page', () => {
    const zeroLayout = buildLabelSheetPages([{ item: makeItem(), quantity: 4 }], {
      paperSize: 'a4',
      stickerSize: { widthMm: 50, heightMm: 25 },
      marginMm: 0,
      gapMm: 0,
      showPrice: false,
    });
    assertPageGeometryValid(zeroLayout);

    let negLayout: LabelSheetLayout | null = null;
    let caught: unknown = null;
    try {
      negLayout = buildLabelSheetPages([{ item: makeItem(), quantity: 4 }], {
        paperSize: 'a4',
        stickerSize: { widthMm: 50, heightMm: 25 },
        marginMm: -5,
        gapMm: -2,
        showPrice: false,
      });
    } catch (err) {
      caught = err;
    }
    if (caught !== null) {
      expect(caught).toBeInstanceOf(Error);
      expect(caught).not.toBeInstanceOf(TypeError);
      expect(caught).not.toBeInstanceOf(RangeError);
    } else {
      expect(negLayout).not.toBeNull();
      assertPageGeometryValid(negLayout!);
    }
  });

  it('[T2-F11-06] switching A4 to Short (Letter) recalculates row capacity for 50x28mm stickers', () => {
    const opts = {
      stickerSize: { widthMm: 50, heightMm: 28 },
      marginMm: 10,
      gapMm: 2,
      showPrice: false,
    };
    const a4 = buildLabelSheetPages([{ item: makeItem(), quantity: 27 }], {
      ...opts,
      paperSize: 'a4',
    });
    const letter = buildLabelSheetPages([{ item: makeItem(), quantity: 27 }], {
      ...opts,
      paperSize: 'letter',
    });

    expect(a4.rows).toBe(9);
    expect(letter.rows).toBe(8);
    expect(a4.pages).toHaveLength(1);
    expect(letter.pages).toHaveLength(2);
  });
});

describe('F12: Cross-platform Print & PDF', () => {
  it('[T1-F12-01] generateLabelSheetPdfBytes produces valid %PDF- bytes for 1-page A4 sheet', () => {
    const layout = buildLabelSheetPages([{ item: makeItem(), quantity: 6 }], {
      paperSize: 'a4',
      stickerSize: { widthMm: 50, heightMm: 25 },
      showPrice: true,
    });
    const bytes = generateLabelSheetPdfBytes(layout);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.byteLength).toBeGreaterThan(500);

    const { raw, content, pageCount, mediaBoxes } = decodePdf(bytes);
    expect(raw.startsWith('%PDF-')).toBe(true);
    expect(pageCount).toBe(1);
    expect(mediaBoxes[0]?.width).toBeCloseTo(595.28, 0);
    expect(mediaBoxes[0]?.height).toBeCloseTo(841.89, 0);
    expect(content).toContain('Coffee Pack');
    expect(content).toMatch(/480001|FD-COF-01/);
    expect(content).toContain('280.00');
    expect((content.match(/\bre\b/g) ?? []).length).toBeGreaterThanOrEqual(10);
  });

  it('[T1-F12-02] generateLabelSheetPdfBytes matches multi-page Short/Letter count and dimensions', () => {
    const layout = buildLabelSheetPages([{ item: makeItem(), quantity: 25 }], {
      paperSize: 'letter',
      stickerSize: { widthMm: 80, heightMm: 45 },
      marginMm: 10,
      gapMm: 4,
      showPrice: true,
    });
    expect(layout.pages).toHaveLength(3);

    const bytes = generateLabelSheetPdfBytes(layout);
    const { raw, content, pageCount, mediaBoxes } = decodePdf(bytes);
    expect(raw.startsWith('%PDF-')).toBe(true);
    expect(pageCount).toBe(3);
    expect(mediaBoxes[0]?.width).toBeCloseTo(612, 0);
    expect(mediaBoxes[0]?.height).toBeCloseTo(792, 0);
    expect(content).toContain('Coffee Pack');
    expect(content).toMatch(/480001|FD-COF-01/);
    expect(content).toContain('280.00');
    expect((content.match(/\bre\b/g) ?? []).length).toBeGreaterThanOrEqual(10);
  });

  it('[T1-F12-03] index.css defines @media print and @page rules for sticker sheets', () => {
    const css = readWorkspaceFile('src/index.css');
    expect(css).toContain('@media print');
    expect(css).toContain('@page');
  });

  it('[T1-F12-04] nativePrint.ts and StickerPrintModal support browser print/download and native Capacitor share', () => {
    const nativePrintSrc = readWorkspaceFile('src/utils/nativePrint.ts');
    expect(nativePrintSrc).toContain('isNativePlatform');
    expect(nativePrintSrc).toContain('window.print');
    expect(nativePrintSrc).toContain('Filesystem');
    expect(nativePrintSrc).toContain('Share');

    const modalSrc = readWorkspaceFile(
      'src/components/store/StickerPrintModal.tsx'
    );
    expect(modalSrc).toContain('generateLabelSheetPdfBytes');
  });

  it('[T1-F12-05] MainActivity.java exposes @JavascriptInterface PrintManager print bridge', () => {
    const javaSrc = readWorkspaceFile(
      'android/app/src/main/java/com/kitavault/app/MainActivity.java'
    );
    expect(javaSrc).toContain('@JavascriptInterface');
    expect(javaSrc).toContain('PrintManager');
    expect(javaSrc).toContain('createPrintDocumentAdapter');
  });

  it('[T2-F12-01] empty batch (totalLabels === 0) is guarded by generateLabelSheetPdfBytes and disabled in UI', () => {
    const emptyLayout = buildLabelSheetPages([], {
      paperSize: 'a4',
      stickerSize: { widthMm: 50, heightMm: 25 },
      showPrice: false,
    });
    expect(emptyLayout.pages).toEqual([]);

    let bytes: Uint8Array | null = null;
    let caught: unknown = null;
    try {
      bytes = generateLabelSheetPdfBytes(emptyLayout);
    } catch (err) {
      caught = err;
    }

    if (caught !== null) {
      expect(caught).toBeInstanceOf(Error);
      expect(caught).not.toBeInstanceOf(TypeError);
      expect(caught).not.toBeInstanceOf(RangeError);
    } else {
      expect(bytes).toBeInstanceOf(Uint8Array);
      expect(decodePdf(bytes!).raw.startsWith('%PDF-')).toBe(true);
    }

    const modalSrc = readWorkspaceFile(
      'src/components/store/StickerPrintModal.tsx'
    );
    expect(modalSrc).toMatch(/disabled\s*=\s*\{/);
    expect(modalSrc).toMatch(
      /totalLabels|pages\.length|entries\.length|\.length\s*===\s*0/
    );
  });

  it('[T2-F12-02] generates large 9-page (250-label) PDF cleanly within budget', () => {
    const entries: LabelSelectionEntry[] = Array.from({ length: 5 }, (_, i) => ({
      item: makeItem({ id: i + 1, sku: `KV-B${i + 1}`, barcode: `480099${i}` }),
      quantity: 50,
    }));
    const layout = buildLabelSheetPages(entries, {
      paperSize: 'a4',
      stickerSize: { widthMm: 50, heightMm: 25 },
      marginMm: 10,
      gapMm: 2,
      showPrice: true,
    });

    const start = Date.now();
    const bytes = generateLabelSheetPdfBytes(layout);
    const elapsedMs = Date.now() - start;

    const { raw, content, pageCount } = decodePdf(bytes);
    expect(raw.startsWith('%PDF-')).toBe(true);
    expect(pageCount).toBe(9);
    expect(content).toMatch(/KV-B1|4800990/);
    expect((content.match(/\bre\b/g) ?? []).length).toBeGreaterThanOrEqual(50);
    expect(elapsedMs).toBeLessThan(3000);
  });

  it('[T2-F12-03] PDF output differs independently when toggling showPrice and showCutBorder', () => {
    const baseOpts = {
      paperSize: 'a4' as const,
      stickerSize: { widthMm: 50, heightMm: 25 },
    };
    const countDrawOps = (pdfContent: string) =>
      (pdfContent.match(/\b(?:re|l)\b/g) ?? []).length;

    const priceOnBorderOn = decodePdf(
      generateLabelSheetPdfBytes(
        buildLabelSheetPages([{ item: makeItem(), quantity: 1 }], {
          ...baseOpts,
          showPrice: true,
          showCutBorder: true,
        })
      )
    ).content;
    const priceOffBorderOn = decodePdf(
      generateLabelSheetPdfBytes(
        buildLabelSheetPages([{ item: makeItem(), quantity: 1 }], {
          ...baseOpts,
          showPrice: false,
          showCutBorder: true,
        })
      )
    ).content;
    const priceOffBorderOff = decodePdf(
      generateLabelSheetPdfBytes(
        buildLabelSheetPages([{ item: makeItem(), quantity: 1 }], {
          ...baseOpts,
          showPrice: false,
          showCutBorder: false,
        })
      )
    ).content;

    expect(priceOnBorderOn).toContain('280.00');
    expect(priceOffBorderOn).not.toContain('280.00');
    expect(priceOffBorderOn).toContain('Coffee Pack');
    expect(priceOffBorderOn).not.toBe(priceOffBorderOff);
    expect(countDrawOps(priceOffBorderOn)).toBeGreaterThan(
      countDrawOps(priceOffBorderOff)
    );
  });

  it('[T2-F12-04] nativePrint.ts gracefully falls back to window.print and matches MainActivity JS bridge', () => {
    const nativePrintSrc = readWorkspaceFile('src/utils/nativePrint.ts');
    const javaSrc = readWorkspaceFile(
      'android/app/src/main/java/com/kitavault/app/MainActivity.java'
    );
    expect(nativePrintSrc).toMatch(/window\.print/);
    const bridgeMatch = javaSrc.match(
      /addJavascriptInterface\s*\([\s\S]*?,\s*["']([^"']+)["']\s*\)/
    );
    expect(bridgeMatch).not.toBeNull();
    expect(nativePrintSrc).toContain(bridgeMatch![1]);
  });

  it('[T2-F12-05] @media print in index.css hides app header/nav chrome while configuring print layout', () => {
    const css = readWorkspaceFile('src/index.css');
    const printIdx = css.indexOf('@media print');
    expect(printIdx).toBeGreaterThan(-1);
    const printBlock = css.slice(printIdx);
    expect(printBlock).toMatch(/display:\s*none/);
    expect(css).toMatch(
      /visibility:\s*visible|display:\s*(?:block|grid|flex)|position:\s*(?:static|absolute)|@page/
    );
  });
});
