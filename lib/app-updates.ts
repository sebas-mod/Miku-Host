export type AppUpdate = { version: string; downloadUrl: string };

type Release = {
  tag_name?: unknown;
  draft?: unknown;
  prerelease?: unknown;
  assets?: Array<{ name?: unknown; browser_download_url?: unknown }>;
};

export function versionIsNewer(candidate: string, current: string): boolean {
  const parse = (value: string) => {
    const match = value.trim().replace(/^v/i, "").match(/^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/);
    return match ? match.slice(1, 4).map(Number) : null;
  };
  const next = parse(candidate);
  const installed = parse(current);
  if (!next || !installed) return false;
  for (let index = 0; index < 3; index += 1) {
    if (next[index] !== installed[index]) return next[index] > installed[index];
  }
  return false;
}

export function findApkUpdate(release: Release, currentVersion: string): AppUpdate | null {
  if (release.draft === true || release.prerelease === true || typeof release.tag_name !== "string") return null;
  if (!versionIsNewer(release.tag_name, currentVersion)) return null;
  const apk = release.assets?.find((asset) => typeof asset.name === "string" && asset.name.toLowerCase().endsWith(".apk") && typeof asset.browser_download_url === "string");
  if (!apk || typeof apk.browser_download_url !== "string") return null;
  try {
    const url = new URL(apk.browser_download_url);
    if (url.protocol !== "https:" || url.hostname !== "github.com") return null;
    return { version: release.tag_name, downloadUrl: url.toString() };
  } catch {
    return null;
  }
}

export async function checkForAppUpdate(currentVersion: string, fetcher: typeof fetch = fetch): Promise<AppUpdate | null> {
  const response = await fetcher("https://api.github.com/repos/sebas-mod/Miku-Host/releases/latest", {
    headers: { Accept: "application/vnd.github+json" },
  });
  if (!response.ok) return null;
  return findApkUpdate(await response.json() as Release, currentVersion);
}
