import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { exportDatabaseJson, importDatabaseJson } from '../db/database';
import { toLocalIsoDate } from './calculations';

export const BACKUP_DIR = 'KitaVault/Backups';
export const LATEST_FILENAME = 'KitaVault-AutoBackup-latest.json';
export const META_STORAGE_KEY = 'kitavault_autobackup_meta_v1';
export const WEB_SNAPSHOT_KEY = 'kitavault_autobackup_latest_v1';
export const MAX_DAILY_BACKUPS = 7;
export const AUTOBACKUP_EVENT = 'kitavault:autobackup-status';

export interface AutoBackupMeta {
  lastBackupAt: string;
  location: string;
  sizeBytes: number;
  dailyFile?: string;
}

export interface AutoBackupEventDetail {
  phase: 'saving' | 'saved' | 'error';
  meta?: AutoBackupMeta;
}

function emitAutoBackupEvent(detail: AutoBackupEventDetail): void {
  try {
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent(AUTOBACKUP_EVENT, { detail }));
    }
  } catch {
    // Ignore custom event dispatch issues in non-DOM test environments
  }
}

function getByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return text.length;
}

export function getAutoBackupMeta(): AutoBackupMeta | null {
  try {
    const raw = localStorage.getItem(META_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AutoBackupMeta;
  } catch {
    return null;
  }
}

function saveAutoBackupMeta(meta: AutoBackupMeta): void {
  try {
    localStorage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

async function pruneOldDailyBackups(): Promise<void> {
  try {
    const res = await Filesystem.readdir({
      path: BACKUP_DIR,
      directory: Directory.Documents,
    });
    const dailyFiles = res.files
      .map((f) => f.name)
      .filter((name) => /^KitaVault-AutoBackup-\d{4}-\d{2}-\d{2}\.json$/.test(name))
      .sort()
      .reverse();

    const toDelete = dailyFiles.slice(MAX_DAILY_BACKUPS);
    for (const filename of toDelete) {
      await Filesystem.deleteFile({
        path: `${BACKUP_DIR}/${filename}`,
        directory: Directory.Documents,
      }).catch(() => {});
    }
  } catch {
    // Best-effort pruning; ignore readdir/delete issues
  }
}

export async function runAutoBackup(): Promise<AutoBackupMeta | null> {
  emitAutoBackupEvent({ phase: 'saving' });
  try {
    const json = await exportDatabaseJson();
    const sizeBytes = getByteLength(json);
    const today = toLocalIsoDate();
    const dailyFile = `KitaVault-AutoBackup-${today}.json`;
    let location = 'Browser Local Storage';

    if (Capacitor.isNativePlatform()) {
      try {
        await Filesystem.writeFile({
          path: `${BACKUP_DIR}/${LATEST_FILENAME}`,
          data: json,
          directory: Directory.Documents,
          encoding: Encoding.UTF8,
          recursive: true,
        });
        await Filesystem.writeFile({
          path: `${BACKUP_DIR}/${dailyFile}`,
          data: json,
          directory: Directory.Documents,
          encoding: Encoding.UTF8,
          recursive: true,
        });
        await pruneOldDailyBackups();
        location = 'Documents/KitaVault/Backups';
      } catch {
        // Fallback to localStorage snapshot if Documents storage permission is unavailable
        try {
          localStorage.setItem(WEB_SNAPSHOT_KEY, json);
        } catch {
          emitAutoBackupEvent({ phase: 'error' });
          return null;
        }
      }
    } else {
      try {
        localStorage.setItem(WEB_SNAPSHOT_KEY, json);
      } catch {
        emitAutoBackupEvent({ phase: 'error' });
        return null;
      }
    }

    const meta: AutoBackupMeta = {
      lastBackupAt: new Date().toISOString(),
      location,
      sizeBytes,
      dailyFile: Capacitor.isNativePlatform() ? dailyFile : undefined,
    };
    saveAutoBackupMeta(meta);
    emitAutoBackupEvent({ phase: 'saved', meta });
    return meta;
  } catch {
    emitAutoBackupEvent({ phase: 'error' });
    return null;
  }
}

export async function restoreLastAutoBackup(): Promise<{
  ok: boolean;
  settings?: import('../types').AppSettings;
  error?: string;
}> {
  let rawJson: string | null = null;

  if (Capacitor.isNativePlatform()) {
    try {
      const file = await Filesystem.readFile({
        path: `${BACKUP_DIR}/${LATEST_FILENAME}`,
        directory: Directory.Documents,
        encoding: Encoding.UTF8,
      });
      if (typeof file.data === 'string' && file.data.trim()) {
        rawJson = file.data;
      }
    } catch {
      // Fallback to localStorage snapshot below
    }
  }

  if (!rawJson) {
    try {
      rawJson = localStorage.getItem(WEB_SNAPSHOT_KEY);
    } catch {
      rawJson = null;
    }
  }

  if (!rawJson) {
    return {
      ok: false,
      error: 'No offline auto-backup snapshot found yet.',
    };
  }

  try {
    const restoredSettings = await importDatabaseJson(rawJson);
    return { ok: true, settings: restoredSettings };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : 'Failed to restore auto-backup.',
    };
  }
}
