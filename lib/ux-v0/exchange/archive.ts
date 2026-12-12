// lib/ux-v0/exchange/archive.ts — ZIP files read and written safely (project bundles, handoff packages, folders).
//
// AN ARCHIVE IS UNTRUSTED. Before a byte is extracted every entry's path is judged: an absolute path, a drive letter,
// a ".." segment, a backslash trick, a control character or a name too long is refused, and so is a symbolic link —
// nothing is ever written outside the archive's own folder (Palette writes nothing to disk at all, but the paths are
// kept clean so a returned package can be unpacked anywhere). The number of entries, the size each says it will be,
// and the total are checked first, and the bytes actually produced are counted again while extracting, so an archive
// that lies about its sizes (a zip bomb) stops at the limit. Folders, macOS resource forks and .DS_Store are skipped.

export interface ArchiveLimits {
  entries: number;
  /** the largest any one file may be, uncompressed */
  file: number;
  /** all files together, uncompressed */
  total: number;
  /** how many times larger than its compressed size a file may be (beyond 1 MB) */
  ratio: number;
}

export const ARCHIVE_LIMITS: ArchiveLimits = { entries: 2000, file: 30_000_000, total: 250_000_000, ratio: 200 };

export interface ArchiveEntry {
  path: string;
  bytes: Uint8Array;
}

export interface ArchiveRead {
  files: ArchiveEntry[];
  /** entries left out, each with why */
  skipped: { path: string; why: string }[];
}

/** A path inside an archive, cleaned, or why it is refused. */
export function safePath(raw: string): { path: string } | { why: string } {
  if (typeof raw !== 'string' || !raw) return { why: 'an entry without a name' };
  if (raw.length > 400) return { why: 'a name longer than 400 characters' };
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(raw)) return { why: 'a name with control characters' };
  const p = raw.replace(/\\/g, '/');
  if (p.startsWith('/') || /^[a-z]:/i.test(p) || p.startsWith('//')) return { why: 'an absolute path' };
  const parts = p.split('/').filter((s) => s !== '' && s !== '.');
  if (!parts.length) return { why: 'an empty path' };
  if (parts.some((s) => s === '..')) return { why: 'a path that climbs out of the archive (..)' };
  if (parts.some((s) => s.length > 200)) return { why: 'a folder or file name longer than 200 characters' };
  return { path: parts.join('/') };
}

const ignored = (p: string) => p.startsWith('__MACOSX/') || /(^|\/)\.DS_Store$/.test(p) || /(^|\/)Thumbs\.db$/i.test(p) || /(^|\/)\._/.test(p);

/** The files of a ZIP (see the head of this file); throws, saying why, when the archive cannot be read at all. */
export async function readArchive(bytes: Uint8Array, limits: ArchiveLimits = ARCHIVE_LIMITS): Promise<ArchiveRead> {
  const { default: JSZip } = await import('jszip');
  let zip: InstanceType<typeof JSZip>;
  try {
    zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
  } catch (e) {
    throw new Error(`The archive could not be opened: ${e instanceof Error ? e.message.replace(/\.$/, '') : 'it is damaged or not a ZIP file'}.`);
  }
  const entries = Object.values(zip.files);
  if (entries.length > limits.entries) throw new Error(`The archive holds ${entries.length} entries; Palette reads up to ${limits.entries}.`);
  const skipped: ArchiveRead['skipped'] = [];
  const plan: { path: string; obj: (typeof entries)[number]; size: number }[] = [];
  let declared = 0;
  const seen = new Set<string>();
  for (const obj of entries) {
    if (obj.dir) continue;
    // (JSZip resolves "../" in names as it loads, keeping what the archive really said as unsafeOriginalName: an entry
    // built to climb out is refused for what it is, not quietly moved inside)
    const original = (obj as unknown as { unsafeOriginalName?: string }).unsafeOriginalName;
    const safe = safePath(typeof original === 'string' && original ? original : obj.name);
    if ('why' in safe) {
      skipped.push({ path: (typeof original === 'string' && original ? original : obj.name).slice(0, 200), why: safe.why });
      continue;
    }
    if (ignored(safe.path)) continue;
    // a symbolic link (Unix mode 120000) points elsewhere: never followed
    const mode = typeof obj.unixPermissions === 'number' ? obj.unixPermissions : 0;
    if ((mode & 0o170000) === 0o120000) {
      skipped.push({ path: safe.path, why: 'a symbolic link' });
      continue;
    }
    if (seen.has(safe.path.toLowerCase())) {
      skipped.push({ path: safe.path, why: 'a second entry with the same path' });
      continue;
    }
    seen.add(safe.path.toLowerCase());
    const data = (obj as unknown as { _data?: { uncompressedSize?: number; compressedSize?: number } })._data;
    const size = typeof data?.uncompressedSize === 'number' ? data.uncompressedSize : 0;
    const packed = typeof data?.compressedSize === 'number' ? data.compressedSize : 0;
    if (size > limits.file) {
      skipped.push({ path: safe.path, why: `larger than ${limits.file / 1_000_000} MB uncompressed` });
      continue;
    }
    if (size > 1_000_000 && packed > 0 && size / packed > limits.ratio) throw new Error(`“${safe.path}” would expand ${Math.round(size / packed)} times its packed size: Palette does not open archives built to expand without limit.`);
    declared += size;
    if (declared > limits.total) throw new Error(`The archive would unpack to more than ${limits.total / 1_000_000} MB; Palette reads up to that.`);
    plan.push({ path: safe.path, obj, size });
  }
  const files: ArchiveEntry[] = [];
  let produced = 0;
  for (const p of plan) {
    let out: Uint8Array;
    try {
      out = await p.obj.async('uint8array');
    } catch (e) {
      skipped.push({ path: p.path, why: `it could not be read (${e instanceof Error ? e.message : 'damaged'})` });
      continue;
    }
    // (the sizes an entry declares are checked again against what it really produced)
    if (out.length > limits.file) {
      skipped.push({ path: p.path, why: `larger than ${limits.file / 1_000_000} MB uncompressed` });
      continue;
    }
    produced += out.length;
    if (produced > limits.total) throw new Error(`The archive unpacks to more than ${limits.total / 1_000_000} MB; Palette reads up to that.`);
    files.push({ path: p.path, bytes: out });
  }
  return { files, skipped };
}

/** Files as one ZIP: a Blob in the browser, bytes elsewhere. Paths are cleaned the same way they are read. */
export async function writeArchive(files: readonly { path: string; data: string | Uint8Array }[]): Promise<Blob | Uint8Array> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  for (const f of files) {
    const safe = safePath(f.path);
    if ('why' in safe) throw new Error(`A file could not be packed: “${f.path}” is ${safe.why}.`);
    zip.file(safe.path, f.data, { binary: typeof f.data !== 'string', date: new Date(Date.UTC(2026, 0, 1)) });
  }
  const opts = { compression: 'DEFLATE' as const, compressionOptions: { level: 6 } };
  if (typeof window !== 'undefined' && typeof Blob !== 'undefined') return zip.generateAsync({ type: 'blob', mimeType: 'application/zip', ...opts });
  return zip.generateAsync({ type: 'uint8array', ...opts });
}

/** The folder every path shares, when all sit in one (a package unpacked and zipped again usually does). */
export function commonRoot(paths: readonly string[]): string {
  if (!paths.length) return '';
  const first = paths[0].split('/');
  if (first.length < 2) return '';
  const root = first[0];
  return paths.every((p) => p.startsWith(`${root}/`)) ? `${root}/` : '';
}
