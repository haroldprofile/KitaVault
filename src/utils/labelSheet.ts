import { jsPDF } from 'jspdf';
import type { InventoryItem } from '../types';
import { encodeCode128B } from './barcode';
import { formatPHP } from './calculations';

export type PaperSizeId = 'a4' | 'letter';

export interface PaperSizeSpec {
  id: PaperSizeId;
  label: string;
  widthMm: number;
  heightMm: number;
}

export const PAPER_SIZES: Record<PaperSizeId, PaperSizeSpec> = {
  a4: {
    id: 'a4',
    label: 'A4 (210 × 297 mm)',
    widthMm: 210,
    heightMm: 297,
  },
  letter: {
    id: 'letter',
    label: 'Short / Letter (215.9 × 279.4 mm)',
    widthMm: 215.9,
    heightMm: 279.4,
  },
};

export interface StickerSizeConfig {
  widthMm: number;
  heightMm: number;
  label?: string;
}

export const STICKER_PRESETS: StickerSizeConfig[] = [
  { widthMm: 50, heightMm: 25, label: '50 × 25 mm (Standard Retail)' },
  { widthMm: 40, heightMm: 25, label: '40 × 25 mm (Compact)' },
  { widthMm: 60, heightMm: 40, label: '60 × 40 mm (Medium)' },
  { widthMm: 70, heightMm: 35, label: '70 × 35 mm (Wide)' },
  { widthMm: 80, heightMm: 45, label: '80 × 45 mm (Large Shelf)' },
];

export interface LabelSelectionEntry {
  item: InventoryItem;
  quantity: number;
}

export interface LabelSheetOptions {
  paperSize: PaperSizeId;
  stickerSize: StickerSizeConfig;
  showPrice: boolean;
  marginMm?: number;
  gapMm?: number;
  showCutBorder?: boolean;
}

export interface LabelCell {
  item: InventoryItem;
  code: string;
  sku: string;
  name: string;
  priceText?: string;
  barcodeModules: ReturnType<typeof encodeCode128B>;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
}

export interface LabelSheetLayout {
  paperSize: PaperSizeId;
  pageWidthMm: number;
  pageHeightMm: number;
  cols: number;
  rows: number;
  perPage: number;
  totalLabels: number;
  cutBorder: boolean;
  pages: LabelCell[][];
}

function roundMm(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function buildLabelSheetPages(
  entries: LabelSelectionEntry[],
  options: LabelSheetOptions
): LabelSheetLayout {
  const paper = PAPER_SIZES[options.paperSize];
  if (!paper) {
    throw new Error(`Unsupported paper size: ${String(options.paperSize)}`);
  }

  const stickerW = options.stickerSize.widthMm;
  const stickerH = options.stickerSize.heightMm;
  if (
    !Number.isFinite(stickerW) ||
    !Number.isFinite(stickerH) ||
    stickerW <= 0 ||
    stickerH <= 0
  ) {
    throw new Error('Sticker width and height must be positive numbers.');
  }

  const rawMargin = options.marginMm ?? 10;
  const rawGap = options.gapMm ?? 2;
  if (!Number.isFinite(rawMargin) || !Number.isFinite(rawGap)) {
    throw new Error('Page margin and label gap must be finite numbers.');
  }
  const marginMm = Math.max(0, rawMargin);
  const gapMm = Math.max(0, rawGap);

  const usableW = paper.widthMm - 2 * marginMm;
  const usableH = paper.heightMm - 2 * marginMm;
  if (usableW <= 0 || usableH <= 0) {
    throw new Error('Page margins exceed printable paper dimensions.');
  }

  if (stickerW > usableW + 1e-6 || stickerH > usableH + 1e-6) {
    throw new Error('Sticker size exceeds printable page area.');
  }

  const cols = Math.max(
    1,
    Math.floor((usableW + gapMm + 1e-6) / (stickerW + gapMm))
  );
  const rows = Math.max(
    1,
    Math.floor((usableH + gapMm + 1e-6) / (stickerH + gapMm))
  );
  const perPage = cols * rows;
  const cutBorder = options.showCutBorder ?? true;

  const flatTemplates: Array<Omit<LabelCell, 'xMm' | 'yMm'>> = [];

  for (const entry of entries) {
    if (!Number.isFinite(entry.quantity) || entry.quantity <= 0) {
      continue;
    }
    const qty = Math.floor(entry.quantity);
    if (qty <= 0) {
      continue;
    }

    const code = entry.item.barcode?.trim() || entry.item.sku.trim();
    const barcodeModules = encodeCode128B(code);
    const priceText =
      options.showPrice === true ? formatPHP(entry.item.sellingPrice) : undefined;

    for (let i = 0; i < qty; i += 1) {
      flatTemplates.push({
        item: entry.item,
        code,
        sku: entry.item.sku,
        name: entry.item.name,
        ...(priceText !== undefined ? { priceText } : {}),
        barcodeModules,
        widthMm: stickerW,
        heightMm: stickerH,
      });
    }
  }

  const pages: LabelCell[][] = [];
  for (let start = 0; start < flatTemplates.length; start += perPage) {
    const slice = flatTemplates.slice(start, start + perPage);
    const pageCells = slice.map((tpl, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      return {
        ...tpl,
        xMm: roundMm(marginMm + col * (stickerW + gapMm)),
        yMm: roundMm(marginMm + row * (stickerH + gapMm)),
      };
    });
    pages.push(pageCells);
  }

  return {
    paperSize: paper.id,
    pageWidthMm: paper.widthMm,
    pageHeightMm: paper.heightMm,
    cols,
    rows,
    perPage,
    totalLabels: flatTemplates.length,
    cutBorder,
    pages,
  };
}

function toPdfAscii(text: string): string {
  return text.replace(/\u20B1/g, 'PHP ').replace(/[^\x20-\xFF]/g, '?');
}

function fitSingleLine(doc: jsPDF, text: string, maxWidthMm: number): string {
  if (doc.getTextWidth(text) <= maxWidthMm) {
    return text;
  }
  const ellipsis = '...';
  let end = text.length;
  while (end > 0) {
    const candidate = `${text.slice(0, end).trimEnd()}${ellipsis}`;
    if (doc.getTextWidth(candidate) <= maxWidthMm) {
      return candidate;
    }
    end -= 1;
  }
  return ellipsis;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function generateLabelSheetPdfBytes(layout: LabelSheetLayout): Uint8Array {
  if (layout.totalLabels <= 0 || layout.pages.length === 0) {
    throw new Error('Select at least one label to generate a PDF sheet.');
  }

  const orientation =
    layout.pageWidthMm > layout.pageHeightMm ? 'landscape' : 'portrait';
  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: [layout.pageWidthMm, layout.pageHeightMm],
    compress: true,
  });

  for (let pageIdx = 0; pageIdx < layout.pages.length; pageIdx += 1) {
    if (pageIdx > 0) {
      doc.addPage([layout.pageWidthMm, layout.pageHeightMm], orientation);
    }

    const page = layout.pages[pageIdx];
    for (const cell of page) {
      if (layout.cutBorder === true) {
        doc.setDrawColor(148, 163, 184);
        doc.setLineWidth(0.2);
        doc.setLineDashPattern([1.5, 1], 0);
        doc.rect(cell.xMm, cell.yMm, cell.widthMm, cell.heightMm, 'S');
        doc.setLineDashPattern([], 0);
      }

      const padX = Math.min(2, cell.widthMm * 0.06);
      const padY = Math.min(1.4, cell.heightMm * 0.06);
      const innerX = cell.xMm + padX;
      const innerW = Math.max(4, cell.widthMm - 2 * padX);
      const innerH = Math.max(4, cell.heightMm - 2 * padY);

      const nameFontPt = clamp(cell.heightMm * 0.22, 4.5, 8.5);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(nameFontPt);
      doc.setTextColor(11, 31, 68);
      const nameBaselineY = cell.yMm + padY + nameFontPt * 0.32;
      doc.text(
        fitSingleLine(doc, toPdfAscii(cell.name), innerW),
        innerX,
        nameBaselineY
      );

      const metaFontPt = clamp(cell.heightMm * 0.18, 4, 7.5);
      const metaBaselineY = cell.yMm + cell.heightMm - padY;

      if (cell.priceText !== undefined) {
        const pdfPrice = toPdfAscii(cell.priceText);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(metaFontPt);
        doc.setTextColor(11, 31, 68);
        doc.text(pdfPrice, cell.xMm + cell.widthMm - padX, metaBaselineY, {
          align: 'right',
        });

        const priceW = doc.getTextWidth(pdfPrice) + 1.5;
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(71, 85, 105);
        doc.text(
          fitSingleLine(doc, toPdfAscii(cell.code), Math.max(4, innerW - priceW)),
          innerX,
          metaBaselineY
        );
      } else {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(metaFontPt);
        doc.setTextColor(71, 85, 105);
        doc.text(
          fitSingleLine(doc, toPdfAscii(cell.code), innerW),
          innerX,
          metaBaselineY
        );
      }

      const barTopY = nameBaselineY + Math.max(0.8, innerH * 0.05);
      const barBottomY =
        metaBaselineY - metaFontPt * 0.35 - Math.max(0.6, innerH * 0.04);
      const barH = Math.max(2, barBottomY - barTopY);
      const moduleW = innerW / cell.barcodeModules.totalModules;

      doc.setFillColor(11, 31, 68);
      let cursorX = innerX;
      for (let m = 0; m < cell.barcodeModules.modules.length; m += 1) {
        const w = cell.barcodeModules.modules[m] * moduleW;
        if (m % 2 === 0) {
          doc.rect(cursorX, barTopY, w, barH, 'F');
        }
        cursorX += w;
      }
    }
  }

  return new Uint8Array(doc.output('arraybuffer'));
}
