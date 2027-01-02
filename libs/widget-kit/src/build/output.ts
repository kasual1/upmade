import { mkdir, open, readdir, rm, rmdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** Starts every file the kit writes, so that the next build recognises them. */
const MARKER = 'Built by upmade-widget.';

async function isOwnFile(file: string): Promise<boolean> {
  const handle = await open(file);
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(100), 0, 100, 0);
    return buffer.toString('utf8', 0, bytesRead).split('\n')[0]!.includes(MARKER);
  } finally {
    await handle.close();
  }
}

/** Removes what an earlier build wrote and the folders this leaves empty. Everything else in `folder` stays. */
async function removeOwnFiles(folder: string): Promise<void> {
  const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const entryPath = path.join(folder, entry.name);
    if (entry.isDirectory()) {
      await removeOwnFiles(entryPath);
    } else if (entry.isFile() && (await isOwnFile(entryPath))) {
      await rm(entryPath);
    }
  }
  if (entries.length) {
    await rmdir(folder).catch(() => undefined);
  }
}

export interface OutputFile {
  /** Relative to `outDir`, with slashes. */
  path: string;
  /** In bytes. */
  size: number;
}

/** Replaces the output of an earlier build in `outDir` with `files`, by path relative to `outDir`. */
export async function writeOutput(outDir: string, files: Map<string, string>): Promise<OutputFile[]> {
  await removeOwnFiles(outDir);
  const written: OutputFile[] = [];
  for (const [name, content] of files) {
    const file = path.join(outDir, name);
    const text = name.endsWith('.txt') ? `${MARKER}\n\n${content}\n` : `// ${MARKER}\n${content}`;
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, text);
    written.push({ path: name, size: Buffer.byteLength(text) });
  }
  return written;
}
