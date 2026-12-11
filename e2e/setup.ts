import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { inflateSync } from 'node:zlib';
import { db } from '../src/db/database';

const memoryStorage = new Map<string, string>();

Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (key: string): string | null => memoryStorage.get(key) ?? null,
    setItem: (key: string, value: string): void => {
      memoryStorage.set(key, String(value));
    },
    removeItem: (key: string): void => {
      memoryStorage.delete(key);
    },
    clear: (): void => {
      memoryStorage.clear();
    },
    key: (index: number): string | null =>
      Array.from(memoryStorage.keys())[index] ?? null,
    get length(): number {
      return memoryStorage.size;
    },
  },
  configurable: true,
});

export async function resetDatabase(): Promise<void> {
  localStorage.clear();
  await Promise.all([
    db.loans.clear(),
    db.categories.clear(),
    db.inventory.clear(),
    db.sales.clear(),
    db.expenses.clear(),
    db.stockLogs.clear(),
    db.externalLoans.clear(),
    db.personalNotes.clear(),
  ]);
}

export function readWorkspaceFile(relPath: string): string {
  return readFileSync(resolve(process.cwd(), relPath), 'utf8');
}

export function decodePdf(bytes: Uint8Array): {
  raw: string;
  content: string;
  pageCount: number;
  mediaBoxes: Array<{ width: number; height: number }>;
} {
  const raw = Buffer.from(bytes).toString('latin1');
  const chunks: string[] = [];
  const tryInflate = (rawSlice: string): string | null => {
    try {
      return inflateSync(Buffer.from(rawSlice, 'latin1')).toString('latin1');
    } catch {
      return null;
    }
  };
  const streamRe = /\bstream\r?\n([\s\S]*?)(\r?\n?)endstream/g;
  let m: RegExpExecArray | null;
  while ((m = streamRe.exec(raw)) !== null) {
    const [, body, delim] = m;
    const inflated =
      tryInflate(body) ??
      (delim.length > 0 ? tryInflate(body + delim[0]) : null) ??
      (delim.length > 1 ? tryInflate(body + delim) : null);
    chunks.push(inflated ?? body);
  }
  const content = chunks.join('\n');
  const pageMatches = raw.match(/\/Type\s*\/Page(?!s)\b/g) ?? [];
  const mediaBoxes: Array<{ width: number; height: number }> = [];
  const boxRe = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g;
  while ((m = boxRe.exec(raw)) !== null) {
    mediaBoxes.push({ width: Number(m[1]), height: Number(m[2]) });
  }
  return { raw, content, pageCount: pageMatches.length, mediaBoxes };
}
