// The hardened zip reader (perception, Task 2): just enough of the format to unpack the pinned llama.cpp program,
// with the archive treated as hostile. Entries are stored (0) or deflated (8) on a single disk; zip64 and encryption
// are refused. The central directory is the authority.
//
// Everything that can be judged without inflating — counts, declared sizes, every name, every local header — is
// checked before anything is created. Then each entry is streamed to a new file ('wx'), never beyond its declared
// size, and its CRC-32 compared. Every path created is checked against the destination's realpath. The destination
// must start as an empty real folder, and on any failure what was made in it is removed.
//
// A bad archive, destination or limit throws ZIP_CORRUPT; a cancelled signal an AbortError. A failure to write (disk
// full, access denied) is thrown as itself: the archive is not at fault.
import { lstat, mkdir, open, readdir, realpath, rm, type FileHandle } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { crc32, createInflateRaw } from 'node:zlib';

export interface ZipLimits { maxFiles: number; maxBytes: number; maxEntryBytes: number }
export const ZIP_CORRUPT = 'Archive du programme illisible ou altérée : rien n’a été installé.';

const END_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const END_BYTES = 22;
const CENTRAL_BYTES = 46;
const LOCAL_BYTES = 30;
const END_SEARCH_BYTES = END_BYTES + 0xffff;               // 65 557: the end record and the longest comment
const MAX_DIRECTORY_BYTES = 16 * 2 ** 20;                  // the central directory is held in memory
const MAX_NAME_LENGTH = 400;
const MAX_SEGMENT_LENGTH = 255;                            // the NTFS limit
const READ_BYTES = 64 * 1024;
const ENCRYPTION_FLAGS = 0x0001 | 0x0040 | 0x2000;         // encrypted, strong encryption, masked headers
const UTF8_FLAG = 0x0800;
const ZIP64_16 = 0xffff;
const ZIP64_32 = 0xffffffff;
// Control characters, and what NTFS or Windows reads as something else: '\' a separator, ':' a drive or a data stream.
const FORBIDDEN = /[\x00-\x1f\x7f-\x9f<>:"|?*\\]/;
// Windows devices, whatever follows the first dot (`aux.dll`, `CON .txt`).
const DEVICE = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$)$/i;

class Corrupt extends Error {
  constructor() { super(ZIP_CORRUPT); }
}

interface Entry {
  segments: string[]; folder: boolean;
  nameBytes: Buffer; flags: number; method: number; crc: number; compressedSize: number; size: number; offset: number;
  dataStart: number;                                       // known once the local header is checked
}

async function readAt(handle: FileHandle, position: number, length: number): Promise<Buffer> {
  const buffer = Buffer.alloc(length);
  let done = 0;
  while (done < length) {
    const { bytesRead } = await handle.read(buffer, done, length - done, position + done);
    if (bytesRead === 0) throw new Corrupt();
    done += bytesRead;
  }
  return buffer;
}

/** The segments of an entry name, which must mean the same plain relative path to Windows as it says. */
function parseName(bytes: Buffer, flags: number): { segments: string[]; folder: boolean } {
  let name: string;
  if (flags & UTF8_FLAG) {
    try { name = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); } catch { throw new Corrupt(); }
  } else {
    if (!bytes.every(byte => byte >= 0x20 && byte <= 0x7e)) throw new Corrupt();
    name = bytes.toString('latin1');
  }
  if (name.length > MAX_NAME_LENGTH) throw new Corrupt();
  const folder = name.endsWith('/');
  // An empty name, a leading '/' (absolute, UNC) and '//' all leave an empty segment.
  const segments = (folder ? name.slice(0, -1) : name).split('/');
  for (const segment of segments) {
    // A final '.' or space is dropped by Windows (which also covers '.' and '..').
    if (segment === '' || segment.length > MAX_SEGMENT_LENGTH || /[. ]$/.test(segment) || FORBIDDEN.test(segment)
      || DEVICE.test(segment.split('.')[0].replace(/ +$/, ''))) throw new Corrupt();
  }
  return { segments, folder };
}

/** Refuses two entries naming one thing for Windows: equal but for case, or a file where a folder is. */
function checkClashes(entries: Entry[]): void {
  const seen = new Map<string, { spelled: string; folder: boolean; listed: boolean }>();
  for (const entry of entries) {
    for (let depth = 1; depth <= entry.segments.length; depth++) {
      const spelled = entry.segments.slice(0, depth).join('/');
      const key = spelled.toUpperCase();
      const listed = depth === entry.segments.length;
      const folder = !listed || entry.folder;
      const known = seen.get(key);
      if (!known) seen.set(key, { spelled, folder, listed });
      else if (known.spelled !== spelled || !known.folder || !folder || (listed && known.listed)) throw new Corrupt();
      else known.listed ||= listed;
    }
  }
}

/** The entries of the central directory, with counts, declared sizes and names checked. */
async function readDirectory(handle: FileHandle, limits: ZipLimits): Promise<{ entries: Entry[]; start: number }> {
  const fileSize = (await handle.stat()).size;
  if (fileSize < END_BYTES) throw new Corrupt();
  const tail = await readAt(handle, fileSize - Math.min(fileSize, END_SEARCH_BYTES), Math.min(fileSize, END_SEARCH_BYTES));
  let at = tail.length - END_BYTES;
  // The end record is the one whose comment runs exactly to the end of the file.
  while (at >= 0 && !(tail.readUInt32LE(at) === END_SIGNATURE && at + END_BYTES + tail.readUInt16LE(at + 20) === tail.length)) at--;
  if (at < 0) throw new Corrupt();
  const endStart = fileSize - tail.length + at;
  const disk = tail.readUInt16LE(at + 4);
  const directoryDisk = tail.readUInt16LE(at + 6);
  const onDisk = tail.readUInt16LE(at + 8);
  const count = tail.readUInt16LE(at + 10);
  const length = tail.readUInt32LE(at + 12);
  const start = tail.readUInt32LE(at + 16);
  if (disk !== 0 || directoryDisk !== 0 || onDisk !== count || count === ZIP64_16 || length === ZIP64_32 || start === ZIP64_32) throw new Corrupt();
  // maxFiles counts files, not folder entries (checked below); the directory size bound already caps the entry count.
  if (length > MAX_DIRECTORY_BYTES || start + length !== endStart) throw new Corrupt();
  let fileCount = 0;

  const directory = await readAt(handle, start, length);
  const entries: Entry[] = [];
  let position = 0;
  let total = 0;
  for (let i = 0; i < count; i++) {
    if (position + CENTRAL_BYTES > directory.length || directory.readUInt32LE(position) !== CENTRAL_SIGNATURE) throw new Corrupt();
    const flags = directory.readUInt16LE(position + 8);
    const method = directory.readUInt16LE(position + 10);
    const crc = directory.readUInt32LE(position + 16);
    const compressedSize = directory.readUInt32LE(position + 20);
    const size = directory.readUInt32LE(position + 24);
    const nameLength = directory.readUInt16LE(position + 28);
    const next = position + CENTRAL_BYTES + nameLength + directory.readUInt16LE(position + 30) + directory.readUInt16LE(position + 32);
    const entryDisk = directory.readUInt16LE(position + 34);
    const offset = directory.readUInt32LE(position + 42);
    if (next > directory.length) throw new Corrupt();
    if (compressedSize === ZIP64_32 || size === ZIP64_32 || offset === ZIP64_32 || entryDisk !== 0) throw new Corrupt();
    if (flags & ENCRYPTION_FLAGS || (method !== 0 && method !== 8) || (method === 0 && compressedSize !== size)) throw new Corrupt();
    total += size;
    if (size > limits.maxEntryBytes || total > limits.maxBytes) throw new Corrupt();
    const nameBytes = directory.subarray(position + CENTRAL_BYTES, position + CENTRAL_BYTES + nameLength);
    const name = parseName(nameBytes, flags);
    if (name.folder && (size !== 0 || crc !== 0)) throw new Corrupt();
    if (!name.folder && ++fileCount > limits.maxFiles) throw new Corrupt();
    entries.push({ ...name, nameBytes, flags, method, crc, compressedSize, size, offset, dataStart: 0 });
    position = next;
  }
  if (position !== directory.length) throw new Corrupt();
  checkClashes(entries);
  return { entries, start };
}

/** The local header must announce the same entry, and its data must end before the central directory. */
async function checkLocalHeader(handle: FileHandle, entry: Entry, directoryStart: number): Promise<void> {
  if (entry.offset + LOCAL_BYTES > directoryStart) throw new Corrupt();
  const header = await readAt(handle, entry.offset, LOCAL_BYTES);
  const nameLength = header.readUInt16LE(26);
  if (header.readUInt32LE(0) !== LOCAL_SIGNATURE || header.readUInt16LE(6) & ENCRYPTION_FLAGS || header.readUInt16LE(8) !== entry.method
    || header.readUInt32LE(18) === ZIP64_32 || header.readUInt32LE(22) === ZIP64_32 || nameLength !== entry.nameBytes.length) throw new Corrupt();
  entry.dataStart = entry.offset + LOCAL_BYTES + nameLength + header.readUInt16LE(28);
  if (entry.dataStart + entry.compressedSize > directoryStart) throw new Corrupt();
  if (!(await readAt(handle, entry.offset + LOCAL_BYTES, nameLength)).equals(entry.nameBytes)) throw new Corrupt();
}

/** Streams one entry's data into `target`, never writing past its declared size, then checks size and CRC-32. */
async function writeEntry(archive: FileHandle, entry: Entry, target: FileHandle, signal: AbortSignal | undefined): Promise<void> {
  async function* data(): AsyncGenerator<Buffer> {
    for (let done = 0; done < entry.compressedSize; done += READ_BYTES) {
      yield await readAt(archive, entry.dataStart + done, Math.min(READ_BYTES, entry.compressedSize - done));
    }
  }
  let written = 0;
  let crc = 0;
  async function sink(chunks: AsyncIterable<Buffer>): Promise<void> {
    for await (const chunk of chunks) {
      if (chunk.length > entry.size - written) throw new Corrupt();
      written += chunk.length;
      crc = crc32(chunk, crc);
      await target.writeFile(chunk);
    }
  }
  if (entry.method === 8) await pipeline(Readable.from(data()), createInflateRaw(), sink, { signal });
  else await pipeline(Readable.from(data()), sink, { signal });
  if (written !== entry.size || crc !== entry.crc) throw new Corrupt();
}

const samePath = (a: string, b: string) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);

/** What was just created must really be where its name says, under the destination's realpath: no link in the way. */
async function checkPlace(path: string): Promise<void> {
  if (!samePath(await realpath(path), path)) throw new Corrupt();
}

/** Extracts every entry of `zipPath` into `destination` (an existing EMPTY folder). Throws ZIP_CORRUPT, or an AbortError. */
export async function extractZip(zipPath: string, destination: string, limits: ZipLimits, signal?: AbortSignal): Promise<{ files: number; bytes: number; names: string[] }> {
  const created = new Set<string>();                       // top-level paths made here, removed on failure
  let archive: FileHandle | undefined;
  try {
    signal?.throwIfAborted();
    // NaN or a negative number would switch a comparison off.
    for (const limit of [limits.maxFiles, limits.maxBytes, limits.maxEntryBytes]) {
      if (!Number.isSafeInteger(limit) || limit < 0) throw new Corrupt();
    }
    let root: string;
    try {
      const info = await lstat(destination);
      if (!info.isDirectory() || (await readdir(destination)).length > 0) throw new Corrupt();
      root = await realpath(destination);
      archive = await open(zipPath, 'r');
    } catch {
      throw new Corrupt();
    }
    const { entries, start } = await readDirectory(archive, limits);
    for (const entry of entries) {
      signal?.throwIfAborted();
      await checkLocalHeader(archive, entry, start);
    }

    const folders = new Set<string>();
    const names: string[] = [];
    let bytes = 0;
    for (const entry of entries) {
      signal?.throwIfAborted();
      const depth = entry.segments.length - (entry.folder ? 0 : 1);
      for (let i = 1; i <= depth; i++) {
        const path = join(root, ...entry.segments.slice(0, i));
        if (folders.has(path)) continue;
        await mkdir(path);                                 // not recursive: an existing entry is not ours
        if (i === 1) created.add(path);
        folders.add(path);
        await checkPlace(path);
      }
      if (entry.folder) continue;
      const path = join(root, ...entry.segments);
      const target = await open(path, 'wx');               // never opens what exists, link or not
      try {
        if (entry.segments.length === 1) created.add(path);
        await checkPlace(path);
        await writeEntry(archive, entry, target, signal);
      } finally {
        await target.close();
      }
      names.push(entry.segments.join('/'));
      bytes += entry.size;
    }
    signal?.throwIfAborted();
    return { files: names.length, bytes, names };
  } catch (error) {
    // fs.rm never follows a link; a removal that fails must not hide why the extraction failed.
    for (const path of created) await rm(path, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
    if (signal?.aborted) throw new DOMException('Extraction de l’archive annulée.', 'AbortError');
    // A broken deflate stream, or two names the file system holds to be one (an 8.3 alias): the archive's fault.
    const code = (error as NodeJS.ErrnoException).code;
    if (typeof code === 'string' && (code.startsWith('Z_') || code === 'EEXIST')) throw new Corrupt();
    throw error;
  } finally {
    await archive?.close();
  }
}
