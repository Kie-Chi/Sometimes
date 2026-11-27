import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";

/** Object store for published artifacts. Keys are POSIX-style relative paths. */
export interface Storage {
  put(key: string, body: Uint8Array | string): Promise<void>;
  get(key: string): Promise<Uint8Array | null>;
  remove(key: string): Promise<void>;
  /** Public URL of a key. */
  url(key: string): string;
}

/** Local-directory store served by the api under CDN_BASE (stand-in for S3-compatible storage). */
export class LocalStorage implements Storage {
  constructor(
    readonly root: string,
    readonly base = "/cdn",
  ) {}

  path(key: string) {
    const p = resolve(this.root, key);
    if (!p.startsWith(resolve(this.root) + sep)) throw new Error(`invalid storage key: ${key}`);
    return p;
  }

  async put(key: string, body: Uint8Array | string) {
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, body);
  }

  async get(key: string) {
    try {
      return new Uint8Array(await readFile(this.path(key)));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw e;
    }
  }

  async remove(key: string) {
    await rm(this.path(key), { force: true });
  }

  url(key: string) {
    return `${this.base}/${key}`;
  }
}
