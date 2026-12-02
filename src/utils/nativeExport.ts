import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

/**
 * Saves or shares a base64 PNG data URL.
 * On native Android, writes to Cache and opens the Android share sheet;
 * on web browsers, triggers a standard file download.
 */
export async function saveOrSharePng(
  filename: string,
  base64DataUrl: string
): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    const link = document.createElement('a');
    link.download = filename;
    link.href = base64DataUrl;
    link.click();
    return;
  }

  const base64Data = base64DataUrl.includes(',')
    ? base64DataUrl.split(',')[1]
    : base64DataUrl;

  const result = await Filesystem.writeFile({
    path: filename,
    data: base64Data,
    directory: Directory.Cache,
  });

  await Share.share({
    title: filename,
    text: 'Official KitaVault Loan Receipt',
    url: result.uri,
    dialogTitle: 'Save or Share Receipt',
  });
}

/**
 * Saves or shares a UTF-8 JSON backup file.
 * On native Android, writes to Cache and opens the Android share sheet;
 * on web browsers, triggers a standard file download.
 */
export async function saveOrShareJson(
  filename: string,
  jsonText: string
): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
    return;
  }

  const result = await Filesystem.writeFile({
    path: filename,
    data: jsonText,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
  });

  await Share.share({
    title: filename,
    text: 'KitaVault Offline Database Backup',
    url: result.uri,
    dialogTitle: 'Save or Share KitaVault Backup',
  });
}
