export const GITHUB_REPO = 'haroldprofile/KitaVault';
export const GITHUB_RELEASES_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
export const GITHUB_RELEASES_PAGE = `https://github.com/${GITHUB_REPO}/releases`;
export const LAST_CHECK_KEY = 'kitavault_last_update_check_v1';
export const CHECK_THROTTLE_MS = 6 * 60 * 60 * 1000; // 6 hours

export const CURRENT_APP_VERSION: string =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.1.0';

export interface UpdateCheckResult {
  status: 'update-available' | 'up-to-date' | 'offline' | 'throttled' | 'error';
  currentVersion: string;
  latestVersion?: string;
  releaseName?: string;
  releaseNotes?: string;
  downloadUrl?: string;
  releaseUrl?: string;
  publishedAt?: string;
  errorMessage?: string;
}

export interface CheckUpdateOptions {
  force?: boolean;
  currentVersion?: string;
  fetchImpl?: typeof fetch;
}

interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  published_at?: string;
  assets?: GitHubReleaseAsset[];
}

function normalizeSemver(raw: string): [number, number, number] {
  const cleaned = raw.trim().replace(/^v/i, '').split('-')[0];
  const parts = cleaned.split('.').map((p) => {
    const parsed = Number.parseInt(p, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  });
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

export function isNewerVersion(
  remoteVersion: string,
  currentVersion: string
): boolean {
  const [rMaj, rMin, rPat] = normalizeSemver(remoteVersion);
  const [cMaj, cMin, cPat] = normalizeSemver(currentVersion);
  if (rMaj !== cMaj) return rMaj > cMaj;
  if (rMin !== cMin) return rMin > cMin;
  return rPat > cPat;
}

function getStorageSafe(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export async function checkForAppUpdate(
  options: CheckUpdateOptions = {}
): Promise<UpdateCheckResult> {
  const currentVersion = options.currentVersion ?? CURRENT_APP_VERSION;
  const force = Boolean(options.force);
  const fetchFn = options.fetchImpl ?? globalThis.fetch;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { status: 'offline', currentVersion };
  }

  const storage = getStorageSafe();
  if (!force && storage) {
    const rawTs = storage.getItem(LAST_CHECK_KEY);
    const lastTs = rawTs ? Number(rawTs) : 0;
    if (lastTs > 0 && Date.now() - lastTs < CHECK_THROTTLE_MS) {
      return { status: 'throttled', currentVersion };
    }
  }

  if (typeof fetchFn !== 'function') {
    return {
      status: 'error',
      currentVersion,
      errorMessage: 'Network fetch is unavailable in this environment.',
    };
  }

  const controller =
    typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeout = controller
    ? setTimeout(() => controller.abort(), 8000)
    : null;

  try {
    const res = await fetchFn(GITHUB_RELEASES_API, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller?.signal,
    });

    storage?.setItem(LAST_CHECK_KEY, String(Date.now()));

    if (res.status === 404) {
      return { status: 'up-to-date', currentVersion };
    }

    if (!res.ok) {
      return {
        status: 'error',
        currentVersion,
        errorMessage: `GitHub returned HTTP ${res.status}`,
      };
    }

    const data = (await res.json()) as GitHubReleaseResponse;
    const rawTag = String(data.tag_name || '').trim();
    if (!rawTag) {
      return { status: 'up-to-date', currentVersion };
    }

    const latestVersion = rawTag.replace(/^v/i, '');
    const releaseUrl = data.html_url || GITHUB_RELEASES_PAGE;
    const apkAsset = data.assets?.find(
      (a) =>
        typeof a.name === 'string' &&
        a.name.toLowerCase().endsWith('.apk') &&
        typeof a.browser_download_url === 'string'
    );
    const downloadUrl = apkAsset?.browser_download_url || releaseUrl;

    if (isNewerVersion(rawTag, currentVersion)) {
      return {
        status: 'update-available',
        currentVersion,
        latestVersion,
        releaseName: data.name || `KitaVault v${latestVersion}`,
        releaseNotes: data.body || '',
        downloadUrl,
        releaseUrl,
        publishedAt: data.published_at,
      };
    }

    return {
      status: 'up-to-date',
      currentVersion,
      latestVersion,
      releaseUrl,
    };
  } catch (err) {
    return {
      status: 'error',
      currentVersion,
      errorMessage:
        err instanceof Error ? err.message : 'Unable to reach GitHub Releases.',
    };
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}
