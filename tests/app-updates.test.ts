import { describe, expect, it, vi } from "vitest";
import { checkForAppUpdate, findApkUpdate, versionIsNewer } from "../lib/app-updates";

describe("app update checks", () => {
  it("compares numeric release versions and ignores equal or older versions", () => {
    expect(versionIsNewer("v1.2.0", "1.1.9")).toBe(true);
    expect(versionIsNewer("1.1.9", "1.2.0")).toBe(false);
    expect(versionIsNewer("1.2.0", "1.2.0")).toBe(false);
    expect(versionIsNewer("latest", "1.0.0")).toBe(false);
  });

  it("returns only stable newer GitHub releases with an HTTPS APK asset", () => {
    const release = {
      tag_name: "v1.1.0",
      draft: false,
      prerelease: false,
      assets: [{ name: "Miku-Host.apk", browser_download_url: "https://github.com/sebas-mod/Miku-Host/releases/download/v1.1.0/Miku-Host.apk" }],
    };
    expect(findApkUpdate(release, "1.0.0")).toEqual({
      version: "v1.1.0",
      downloadUrl: release.assets[0].browser_download_url,
    });
    expect(findApkUpdate({ ...release, prerelease: true }, "1.0.0")).toBeNull();
    expect(findApkUpdate({ ...release, assets: [] }, "1.0.0")).toBeNull();
    expect(findApkUpdate({ ...release, assets: [{ name: "Miku.apk", browser_download_url: "http://github.com/file.apk" }] }, "1.0.0")).toBeNull();
  });

  it("queries the official public release endpoint and quietly handles unavailable releases", async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: false, status: 404 });
    await expect(checkForAppUpdate("1.0.0", fetcher)).resolves.toBeNull();
    expect(fetcher).toHaveBeenCalledWith(
      "https://api.github.com/repos/sebas-mod/Miku-Host/releases/latest",
      expect.objectContaining({ headers: { Accept: "application/vnd.github+json" } }),
    );
  });
});
