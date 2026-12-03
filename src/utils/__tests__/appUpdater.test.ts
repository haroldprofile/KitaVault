import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CHECK_THROTTLE_MS,
  LAST_CHECK_KEY,
  checkForAppUpdate,
  isNewerVersion,
} from '../appUpdater';

const memoryStorage = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (key: string) => memoryStorage.get(key) ?? null,
    setItem: (key: string, val: string) => {
      memoryStorage.set(key, String(val));
    },
    removeItem: (key: string) => {
      memoryStorage.delete(key);
    },
    clear: () => {
      memoryStorage.clear();
    },
  },
  configurable: true,
});

describe('appUpdater', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('compares semver versions accurately with and without v prefix', () => {
    expect(isNewerVersion('v1.2.0', '1.1.0')).toBe(true);
    expect(isNewerVersion('v1.1.1', '1.1.0')).toBe(true);
    expect(isNewerVersion('2.0.0', '1.9.9')).toBe(true);
    expect(isNewerVersion('v1.1.0', '1.1.0')).toBe(false);
    expect(isNewerVersion('1.0.9', '1.1.0')).toBe(false);
    expect(isNewerVersion('v1.2.0-beta.1', '1.1.0')).toBe(true);
    expect(isNewerVersion('invalid', '1.1.0')).toBe(false);
  });

  it('detects available update and picks APK download URL from release assets', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        tag_name: 'v1.2.0',
        name: 'KitaVault v1.2.0',
        body: '- Added bulk receipt export',
        html_url: 'https://github.com/haroldprofile/KitaVault/releases/tag/v1.2.0',
        published_at: '2026-12-03T12:00:00Z',
        assets: [
          {
            name: 'checksums.txt',
            browser_download_url: 'https://example.com/checksums.txt',
          },
          {
            name: 'KitaVault-v1.2.0.apk',
            browser_download_url: 'https://example.com/KitaVault-v1.2.0.apk',
          },
        ],
      }),
    });

    const result = await checkForAppUpdate({
      force: true,
      currentVersion: '1.1.0',
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    expect(result.status).toBe('update-available');
    expect(result.latestVersion).toBe('1.2.0');
    expect(result.downloadUrl).toBe('https://example.com/KitaVault-v1.2.0.apk');
    expect(result.releaseNotes).toContain('Added bulk receipt export');
  });

  it('treats 404 (no published releases yet) gracefully as up-to-date', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
    });

    const result = await checkForAppUpdate({
      force: true,
      currentVersion: '1.1.0',
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    expect(result.status).toBe('up-to-date');
    expect(result.currentVersion).toBe('1.1.0');
  });

  it('throttles non-forced checks within 6 hours and bypasses when forced', async () => {
    localStorage.setItem(
      LAST_CHECK_KEY,
      String(Date.now() - (CHECK_THROTTLE_MS - 60_000))
    );
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ tag_name: 'v1.1.0' }),
    });

    const throttled = await checkForAppUpdate({
      force: false,
      currentVersion: '1.1.0',
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(throttled.status).toBe('throttled');
    expect(mockFetch).not.toHaveBeenCalled();

    const forced = await checkForAppUpdate({
      force: true,
      currentVersion: '1.1.0',
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(forced.status).toBe('up-to-date');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('handles network failures cleanly without throwing', async () => {
    const mockFetch = vi.fn().mockRejectedValue(new Error('Network down'));

    const result = await checkForAppUpdate({
      force: true,
      currentVersion: '1.1.0',
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    expect(result.status).toBe('error');
    expect(result.errorMessage).toContain('Network down');
  });
});
