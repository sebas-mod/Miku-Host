import { lstat, readFile } from "node:fs/promises";

export async function readProtectedSecret(file: string, label: string): Promise<Buffer> {
  if (!file) throw new Error(`falta el archivo de ${label}`);
  let info;
  try {
    info = await lstat(file);
  } catch {
    throw new Error(`no se pudo leer el archivo de ${label}`);
  }
  if (!info.isFile() || info.isSymbolicLink() || (info.mode & 0o077) !== 0) {
    throw new Error(`el archivo de ${label} debe ser regular y no accesible por grupo u otros`);
  }
  let data: Buffer;
  try {
    data = await readFile(file);
  } catch {
    throw new Error(`no se pudo leer el archivo de ${label}`);
  }
  if (data.length === 0) throw new Error(`el archivo de ${label} está vacío`);
  return data;
}
