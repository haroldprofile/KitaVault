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
    text: 'Official KitaVault Receipt',
    url: result.uri,
    dialogTitle: 'Save or Share Receipt',
  });
}

export interface EmailReceiptOptions {
  toEmail?: string;
  adminEmail?: string;
  subject: string;
  body: string;
}

/**
 * Sends a receipt PNG via the user's Android Email/Share intent (attaching the PNG)
 * or falls back on web to downloading the PNG and opening a pre-filled mailto link.
 */
export async function emailReceiptPng(
  filename: string,
  base64DataUrl: string,
  options: EmailReceiptOptions
): Promise<void> {
  const to = (options.toEmail || '').trim();
  const admin = (options.adminEmail || '').trim();

  if (Capacitor.isNativePlatform()) {
    const base64Data = base64DataUrl.includes(',')
      ? base64DataUrl.split(',')[1]
      : base64DataUrl;

    const result = await Filesystem.writeFile({
      path: filename,
      data: base64Data,
      directory: Directory.Cache,
    });

    const headerLines = [
      to ? `To: ${to}` : null,
      admin ? `From / Admin Copy: ${admin}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    await Share.share({
      title: options.subject,
      text: `${headerLines ? `${headerLines}\n\n` : ''}${options.body}`,
      url: result.uri,
      dialogTitle: 'Send Receipt via Email',
    });
    return;
  }

  // Web fallback: download PNG receipt and launch default email client
  const link = document.createElement('a');
  link.download = filename;
  link.href = base64DataUrl;
  link.click();

  const recipient = to || admin;
  const params = new URLSearchParams();
  if (admin && to && admin.toLowerCase() !== to.toLowerCase()) {
    params.set('cc', admin);
  }
  params.set('subject', options.subject);
  params.set(
    'body',
    `${options.body}\n\n(Note: Attach the downloaded receipt image ${filename} if your mail app does not attach it automatically.)`
  );
  window.location.href = `mailto:${encodeURIComponent(recipient)}?${params.toString()}`;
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
