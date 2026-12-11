import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { PaperSizeId } from './labelSheet';

declare global {
  interface Window {
    KitaVaultPrint?: {
      printCurrentPage?: (jobName: string) => boolean;
    };
  }
}

const PRINT_PAGE_STYLE_ID = 'kitavault-print-page-style';

export function ensurePdfFilename(filename: string): string {
  const trimmed = filename.trim();
  if (!trimmed) {
    return 'kitavault-sticker-labels.pdf';
  }
  return trimmed.toLowerCase().endsWith('.pdf') ? trimmed : `${trimmed}.pdf`;
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  const CHUNK_SIZE = 8192;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    const chunk = bytes.subarray(i, i + CHUNK_SIZE);
    parts.push(String.fromCharCode(...chunk));
  }
  const binary = parts.join('');
  if (typeof btoa === 'function') {
    return btoa(binary);
  }
  return Buffer.from(bytes).toString('base64');
}

export function applyPrintPageSize(paperSize: PaperSizeId): void {
  if (typeof document === 'undefined' || !document.head) return;

  const sizeRule =
    paperSize === 'letter' ? '215.9mm 279.4mm' : '210mm 297mm';

  let styleEl = document.getElementById(
    PRINT_PAGE_STYLE_ID
  ) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = PRINT_PAGE_STYLE_ID;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = `@page { size: ${sizeRule}; margin: 0; }`;
}

export function printStickerSheet(
  paperSize: PaperSizeId,
  jobName = 'KitaVault Sticker Sheet'
): 'native' | 'web' {
  applyPrintPageSize(paperSize);

  const safeJobName = jobName.trim() || 'KitaVault Sticker Sheet';
  if (
    Capacitor.isNativePlatform() &&
    typeof window !== 'undefined' &&
    typeof window.KitaVaultPrint?.printCurrentPage === 'function'
  ) {
    const started = window.KitaVaultPrint.printCurrentPage(safeJobName);
    if (started !== false) {
      return 'native';
    }
  }

  if (typeof window !== 'undefined' && typeof window.print === 'function') {
    window.print();
  }
  return 'web';
}

export async function saveOrSharePdf(
  pdfBytes: Uint8Array,
  filename: string
): Promise<void> {
  const safeFilename = ensurePdfFilename(filename);

  if (!Capacitor.isNativePlatform()) {
    const blob = new Blob([new Uint8Array(pdfBytes)], {
      type: 'application/pdf',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = safeFilename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }

  const base64Data = uint8ArrayToBase64(pdfBytes);
  const result = await Filesystem.writeFile({
    path: safeFilename,
    data: base64Data,
    directory: Directory.Cache,
  });

  await Share.share({
    title: safeFilename,
    text: 'KitaVault Sticker Label Sheet (PDF)',
    url: result.uri,
    dialogTitle: 'Save or Share Sticker PDF',
  });
}
