import { chmod, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readProtectedSecret } from "../backend/agent/credentials";

const directories: string[] = [];

async function temporaryDirectory() {
  const directory = await mkdtemp(path.join(os.tmpdir(), "miku-agent-credentials-"));
  directories.push(directory);
  return directory;
}

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("protected agent credential files", () => {
  it("reads a regular secret file with owner-only permissions", async () => {
    const directory = await temporaryDirectory();
    const file = path.join(directory, "credential");
    await writeFile(file, "secret-material", { mode: 0o600 });
    await chmod(file, 0o600);
    await expect(readProtectedSecret(file, "clave")).resolves.toEqual(Buffer.from("secret-material"));
  });

  it("rejects files accessible by group or others", async () => {
    const directory = await temporaryDirectory();
    const file = path.join(directory, "credential");
    await writeFile(file, "secret-material", { mode: 0o640 });
    await chmod(file, 0o640);
    await expect(readProtectedSecret(file, "clave")).rejects.toThrow("no accesible por grupo u otros");
  });

  it("rejects symbolic links and empty credential files", async () => {
    const directory = await temporaryDirectory();
    const file = path.join(directory, "credential");
    const link = path.join(directory, "credential-link");
    await writeFile(file, "", { mode: 0o600 });
    await chmod(file, 0o600);
    await symlink(file, link);
    await expect(readProtectedSecret(link, "clave")).rejects.toThrow("debe ser regular");
    await expect(readProtectedSecret(file, "clave")).rejects.toThrow("está vacío");
  });
});
