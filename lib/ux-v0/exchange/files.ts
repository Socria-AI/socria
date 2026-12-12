// lib/ux-v0/exchange/files.ts — what a file brought into Palette is, read from its bytes, and whether it may come in.
//
// NOTHING IS TRUSTED BY NAME. A file is identified by its bytes: pictures and fonts by their signatures (dsi/assets.ts
// sniff), a PDF by %PDF-, a ZIP by its local-header signature, programs by theirs (MZ, ELF, Mach-O, a #! line). Text
// formats (HTML, CSS, JSON, Markdown) must decode as UTF-8 without NUL bytes and must look like what they say; a name
// that disagrees with the bytes is said, and the bytes win. A program, a script or an installer is refused whatever it
// is called, and so is anything Palette has no use for: the reason is always said in words.
//
// LIMITS are per kind (a font is small, a PDF may be large) and are checked before anything is parsed.

import { ASSET_LIMITS, sniff } from '../dsi/assets';
import { MAX_JSON, jsonErrorAt } from '../dsi/import-json';
import { MAX_PDF } from '../dsi/import-pdf';

export type FileKind = 'image' | 'svg' | 'pdf' | 'font' | 'html' | 'css' | 'json' | 'markdown' | 'archive';

export interface IncomingFile {
  name: string;
  bytes: Uint8Array;
  /** the type the browser claims (checked, never trusted) */
  mime?: string;
  /** where it sat inside an archive, if it came from one */
  path?: string;
}

export interface Classified {
  name: string;
  kind: FileKind | null;
  /** the precise format: png, jpeg, webp, gif, svg, pdf, ttf, otf, woff, woff2, html, css, json, md, zip */
  format: string;
  mime: string;
  bytes: number;
  /** why it cannot come in, in words (absent when it can) */
  refused?: string;
  /** what was noticed on the way in (a name that disagreed with the bytes, a parse position) */
  notes: string[];
  /** the decoded text, for text formats */
  text?: string;
  /** a JSON file, parsed */
  json?: unknown;
}

export const LIMITS = {
  image: 15_000_000,
  svg: ASSET_LIMITS.svg,
  pdf: MAX_PDF,
  font: ASSET_LIMITS.font,
  html: 2_000_000,
  css: 1_000_000,
  json: MAX_JSON,
  markdown: 200_000,
  archive: 80_000_000,
} as const satisfies Record<FileKind, number>;

/** Files one import may take at once. */
export const MAX_FILES = 40;

const MIME: Record<string, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
  ttf: 'font/ttf',
  otf: 'font/otf',
  woff: 'font/woff',
  woff2: 'font/woff2',
  html: 'text/html',
  css: 'text/css',
  json: 'application/json',
  md: 'text/markdown',
  zip: 'application/zip',
};

/** Extensions refused whatever their bytes say: programs, scripts, installers, shortcuts and macro documents. */
const DANGEROUS = new Set(
  'exe dll com scr msi msp bat cmd ps1 psm1 vbs vbe js mjs cjs jse ts tsx jsx wsf wsh hta cpl jar class apk app dmg pkg deb rpm sh bash zsh csh fish command run bin elf so dylib py pyc pl rb php phar lnk url scf inf reg iso img vhd vhdx docm xlsm pptm dotm xla xlam swf'.split(' '),
);

const ext = (name: string) => (/\.([a-z0-9]{1,8})$/i.exec(name)?.[1] ?? '').toLowerCase();
const ascii = (b: Uint8Array, i: number, n: number) => String.fromCharCode(...b.subarray(i, Math.min(b.length, i + n)));

/** What program-like content a file holds, from its first bytes (null when none). */
export function executableBytes(b: Uint8Array): string | null {
  if (b.length >= 2 && b[0] === 0x4d && b[1] === 0x5a) return 'a Windows program';
  if (b.length >= 4 && b[0] === 0x7f && ascii(b, 1, 3) === 'ELF') return 'a Linux program';
  if (b.length >= 4) {
    const m = ((b[0] << 24) >>> 0) + ((b[1] << 16) | (b[2] << 8) | b[3]);
    if ([0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe, 0xcafebabe].includes(m)) return 'a macOS program';
  }
  if (b.length >= 2 && b[0] === 0x23 && b[1] === 0x21) return 'a script';
  return null;
}

const decodeText = (b: Uint8Array): string | null => {
  if (b.includes(0)) return null;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(b).replace(/^﻿/, '');
  } catch {
    return null;
  }
};

const KIND_OF: Record<string, FileKind> = { png: 'image', jpeg: 'image', webp: 'image', gif: 'image', svg: 'svg', pdf: 'pdf', ttf: 'font', otf: 'font', woff: 'font', woff2: 'font', html: 'html', css: 'css', json: 'json', md: 'markdown', zip: 'archive' };
const SAID: Record<string, string> = { png: 'PNG', jpeg: 'JPEG', webp: 'WebP', gif: 'GIF', svg: 'SVG', pdf: 'PDF', ttf: 'TrueType font', otf: 'OpenType font', woff: 'WOFF font', woff2: 'WOFF2 font', html: 'HTML', css: 'CSS', json: 'JSON', md: 'Markdown', zip: 'ZIP archive' };
export const formatSaid = (format: string) => SAID[format] ?? format.toUpperCase();
/** What an extension says a file is (for telling the person when the bytes disagree). */
const claimed: Record<string, string> = { png: 'png', jpg: 'jpeg', jpeg: 'jpeg', webp: 'webp', gif: 'gif', svg: 'svg', pdf: 'pdf', ttf: 'ttf', otf: 'otf', woff: 'woff', woff2: 'woff2', html: 'html', htm: 'html', css: 'css', json: 'json', md: 'md', markdown: 'md', txt: 'md', zip: 'zip', palette: 'zip' };

/** A file read and judged (see the head of this file). */
export function classifyFile(f: IncomingFile): Classified {
  const b = f.bytes;
  const e = ext(f.name);
  const base = { name: f.name, bytes: b.length, notes: [] as string[] };
  const refuse = (why: string, format = e || 'unknown'): Classified => ({ ...base, kind: null, format, mime: MIME[format] ?? 'application/octet-stream', refused: why });
  if (!b.length) return refuse(`“${f.name}” is empty.`);
  if (DANGEROUS.has(e)) return refuse(`“${f.name}” is a program or a script (.${e}). Palette never takes those in: it brings in pictures, PDFs, fonts, web files, design tokens and project bundles.`);
  const exe = executableBytes(b);
  if (exe) return refuse(`“${f.name}” is ${exe}, whatever its name says. Palette never takes those in.`);
  // binary formats, by signature
  let format: string | null = sniff(b);
  if (!format) {
    if (b.length >= 6 && ascii(b, 0, 6) === 'GIF87a') format = 'gif';
    else if (b.length >= 6 && ascii(b, 0, 6) === 'GIF89a') format = 'gif';
    else if (b.length >= 5 && ascii(b, 0, 5) === '%PDF-') format = 'pdf';
    else if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && (b[2] === 0x03 || b[2] === 0x05) && (b[3] === 0x04 || b[3] === 0x06)) format = 'zip';
  }
  let text: string | undefined;
  if (!format || format === 'svg') {
    const t = decodeText(b);
    if (t === null) return format === 'svg' ? refuse(`“${f.name}” looks like SVG but is not readable text.`, 'svg') : refuse(`“${f.name}” is not a file Palette can read (${e ? `.${e}` : 'no extension'}): it brings in PNG, JPEG, WebP, GIF, SVG, PDF, TTF, OTF, WOFF, WOFF2, HTML, CSS, JSON, Markdown and ZIP or .palette bundles.`);
    text = t;
    if (!format) {
      const head = t.slice(0, 4000).trimStart();
      if (e === 'json' || /^[[{]/.test(head)) format = 'json';
      else if (e === 'css') format = 'css';
      else if (e === 'md' || e === 'markdown' || e === 'txt') format = 'md';
      else if (/^(<!doctype html|<html[\s>]|<head[\s>]|<body[\s>])/i.test(head) || (e === 'html' || e === 'htm' ? /<[a-z][\s\S]*>/i.test(head) : false)) format = 'html';
      else if (/^(@charset|@import|@font-face|@media|:root|[.#*a-z][^{]{0,200}\{)/i.test(head) && /\{[^}]*:[^}]*\}/.test(t)) format = 'css';
      else return refuse(`“${f.name}” is text, but not a kind Palette reads (HTML, CSS, JSON or Markdown).`, e || 'text');
    }
  }
  const kind = KIND_OF[format]!;
  const limit = LIMITS[kind];
  if (b.length > limit) return refuse(`“${f.name}” is ${(b.length / 1_000_000).toFixed(1)} MB; Palette takes ${kindSaid(kind)} up to ${limit / 1_000_000} MB.`, format);
  const out: Classified = { ...base, kind, format, mime: MIME[format] ?? 'application/octet-stream', ...(text !== undefined ? { text } : {}) };
  // the name disagreeing with the bytes: said, the bytes win
  const said = claimed[e];
  if (e && said && said !== format && !(said === 'md' && format === 'md')) out.notes.push(`“${f.name}” is named .${e} but is ${formatSaid(format)}; it is read as ${formatSaid(format)}.`);
  if (format === 'json') {
    try {
      out.json = JSON.parse(text!);
    } catch (err) {
      const at = jsonErrorAt(text!, err);
      return { ...out, refused: `“${f.name}” is not valid JSON${at.line ? ` (line ${at.line}${at.column ? `, column ${at.column}` : ''})` : ''}: ${at.message}` };
    }
  }
  return out;
}

export function kindSaid(k: FileKind): string {
  return { image: 'pictures', svg: 'SVG drawings', pdf: 'PDFs', font: 'font files', html: 'HTML files', css: 'CSS files', json: 'JSON files', markdown: 'text and Markdown files', archive: 'ZIP archives' }[k];
}

/** A file's name without folders or extension, safe to show and to name things with. */
export const stemOf = (name: string) =>
  (name.split(/[\\/]/).pop() ?? name)
    .replace(/\.[a-z0-9]{1,8}$/i, '')
    .replace(/[\u0000-\u001f]/g, '')
    .slice(0, 120) || 'file';
