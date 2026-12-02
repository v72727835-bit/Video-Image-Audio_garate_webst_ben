import fs from "fs";
import path from "path";

// Generated media lives on disk, outside the git tree (the folder is ignored
// by git, so deploys never touch it). Override with STORAGE_DIR on the server.
export const STORAGE_ROOT = process.env.STORAGE_DIR || path.join(process.cwd(), "storage");

export function projectDir(projectId: string) {
  if (!/^[a-f0-9]{24}$/i.test(projectId)) throw new Error("Invalid project id");
  const dir = path.join(STORAGE_ROOT, "projects", projectId);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Resolve a file inside a project folder; rejects anything that escapes it. */
export function projectFile(projectId: string, name: string) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(name)) throw new Error("Invalid file name");
  const dir = projectDir(projectId);
  const full = path.join(dir, name);
  if (!full.startsWith(dir + path.sep)) throw new Error("Invalid file path");
  return full;
}

/** Standalone audio (Voice & Music page) — kept per user, outside any project. */
export function audioFile(userId: string, name: string) {
  if (!/^[a-f0-9]{24}$/i.test(userId)) throw new Error("Invalid user id");
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(name)) throw new Error("Invalid file name");
  const dir = path.join(STORAGE_ROOT, "audio", userId);
  fs.mkdirSync(dir, { recursive: true });
  const full = path.join(dir, name);
  if (!full.startsWith(dir + path.sep)) throw new Error("Invalid file path");
  return full;
}

/** Uploaded assets (product photos, logos, backgrounds) — kept per user. */
export function assetFile(userId: string, name: string) {
  if (!/^[a-f0-9]{24}$/i.test(userId)) throw new Error("Invalid user id");
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(name)) throw new Error("Invalid file name");
  const dir = path.join(STORAGE_ROOT, "assets", userId);
  fs.mkdirSync(dir, { recursive: true });
  const full = path.join(dir, name);
  if (!full.startsWith(dir + path.sep)) throw new Error("Invalid file path");
  return full;
}

export function generationMediaFile(userId: string, name: string) {
  if (!/^[a-f0-9]{24}$/i.test(userId)) throw new Error("Invalid user id");
  if (!/^[a-f0-9-]{36}\.mp4$/i.test(name)) throw new Error("Invalid file name");
  const dir = path.join(STORAGE_ROOT, "audio", userId);
  fs.mkdirSync(dir, { recursive: true });
  const full = path.join(dir, name);
  if (!full.startsWith(dir + path.sep)) throw new Error("Invalid file path");
  return full;
}

export function fileSize(p: string) {
  try {
    return fs.statSync(p).size;
  } catch {
    return 0;
  }
}

/** Remove all on-disk media for a user (account deletion / retention). */
export function purgeUserStorage(userId: string) {
  if (!/^[a-f0-9]{24}$/i.test(userId)) return;
  for (const sub of ["assets", "audio"]) {
    fs.rmSync(path.join(STORAGE_ROOT, sub, userId), { recursive: true, force: true });
  }
}

/** Remove one project's media folder. */
export function purgeProjectStorage(projectId: string) {
  if (!/^[a-f0-9]{24}$/i.test(projectId)) return;
  fs.rmSync(path.join(STORAGE_ROOT, "projects", projectId), { recursive: true, force: true });
}

export function diskUsage(): { bytes: number; files: number } {
  let bytes = 0;
  let files = 0;
  const walk = (d: string) => {
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else {
        files++;
        bytes += fileSize(p);
      }
    }
  };
  walk(STORAGE_ROOT);
  return { bytes, files };
}
