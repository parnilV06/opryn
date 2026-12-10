import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';
import { SKILL_ALIASES } from '../../config/taxonomy.js';
import { MAX_USER_SKILLS } from './skills.js';

/**
 * In-memory resume parsing (docs/TRD.MD §7.3).
 *
 * A resume is downloaded into a `Buffer`, parsed from memory and never written
 * to disk or logged. This module must not import `node:fs`.
 */

export const MAX_RESUME_BYTES = 5 * 1024 * 1024;

export type ResumeKind = 'pdf' | 'docx';

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export class ResumeTooLargeError extends Error {
  constructor(maxBytes: number = MAX_RESUME_BYTES) {
    super(`Resume is larger than ${Math.round(maxBytes / (1024 * 1024))} MB`);
    this.name = 'ResumeTooLargeError';
  }
}

/** Detects PDF/DOCX from the Telegram file name or MIME type. */
export function detectResumeKind(
  fileName: string | null | undefined,
  mimeType?: string | null,
): ResumeKind | null {
  const name = (fileName ?? '').toLowerCase();
  if (name.endsWith('.pdf')) {
    return 'pdf';
  }
  if (name.endsWith('.docx')) {
    return 'docx';
  }

  const mime = (mimeType ?? '').toLowerCase();
  if (mime === 'application/pdf') {
    return 'pdf';
  }
  if (mime === DOCX_MIME) {
    return 'docx';
  }

  return null;
}

export interface ResumeValidationInput {
  fileName?: string | null;
  mimeType?: string | null;
  size?: number | null;
}

export type ResumeValidation =
  | { ok: true; kind: ResumeKind }
  | { ok: false; reason: string };

export const RESUME_TYPE_ERROR = 'Opryn accepts PDF or DOCX resumes only.';
export const RESUME_SIZE_ERROR = 'This file is larger than 5 MB. Send a smaller resume.';
export const RESUME_SIZE_UNKNOWN_ERROR =
  'Telegram did not report the file size. Try another file.';

/** Checks file type and size before any download starts. */
export function validateResumeFile(input: ResumeValidationInput): ResumeValidation {
  const kind = detectResumeKind(input.fileName, input.mimeType);
  if (kind === null) {
    return { ok: false, reason: RESUME_TYPE_ERROR };
  }

  if (input.size === null || input.size === undefined || input.size <= 0) {
    return { ok: false, reason: RESUME_SIZE_UNKNOWN_ERROR };
  }

  if (input.size > MAX_RESUME_BYTES) {
    return { ok: false, reason: RESUME_SIZE_ERROR };
  }

  return { ok: true, kind };
}

/** Extracts plain text from a PDF or DOCX buffer. */
export async function extractResumeText(buffer: Buffer, kind: ResumeKind): Promise<string> {
  if (kind === 'pdf') {
    // Copy the bytes so pdf.js can transfer its own array safely.
    const parser = new PDFParse({ data: new Uint8Array(buffer) });
    try {
      const result = await parser.getText();
      return result.text;
    } finally {
      await parser.destroy();
    }
  }

  const result = await mammoth.extractRawText({ buffer });
  return result.value;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Whole-token patterns so `c` never matches inside `react` and `go` never
 * matches inside `good`.
 */
const SKILL_PATTERNS: readonly { canonical: string; patterns: readonly RegExp[] }[] = Object.entries(
  SKILL_ALIASES,
).map(([canonical, aliases]) => {
  const names = new Set<string>([canonical, ...aliases]);
  return {
    canonical,
    patterns: [...names].map(
      (name) =>
        new RegExp(`(?<![a-z0-9+#.])${escapeRegExp(name.toLowerCase())}(?![a-z0-9+#])`, 'i'),
    ),
  };
});

/**
 * Finds canonical skills in resume text, ordered by where they first appear.
 * Duplicates are removed and the list is capped at `limit`.
 */
export function extractSkillsFromText(
  text: string,
  limit: number = MAX_USER_SKILLS,
): string[] {
  if (text.length === 0) {
    return [];
  }

  const hits: { canonical: string; index: number; length: number }[] = [];

  for (const { canonical, patterns } of SKILL_PATTERNS) {
    let first: { index: number; length: number } | null = null;
    for (const pattern of patterns) {
      const match = pattern.exec(text);
      if (match === null) {
        continue;
      }
      if (
        first === null ||
        match.index < first.index ||
        (match.index === first.index && match[0].length > first.length)
      ) {
        first = { index: match.index, length: match[0].length };
      }
    }
    if (first !== null) {
      hits.push({ canonical, index: first.index, length: first.length });
    }
  }

  // Earlier matches win; at the same spot the more specific (longer) skill wins,
  // so "React Native" reports reactnative before react.
  hits.sort(
    (a, b) =>
      a.index - b.index || b.length - a.length || a.canonical.localeCompare(b.canonical),
  );

  const result: string[] = [];
  for (const hit of hits) {
    if (!result.includes(hit.canonical)) {
      result.push(hit.canonical);
    }
    if (result.length >= limit) {
      break;
    }
  }

  return result;
}

/**
 * Downloads a Telegram file straight into memory with a hard size cap.
 * Nothing is written to disk.
 */
export async function downloadTelegramFile(
  filePath: string,
  botToken: string,
  maxBytes: number = MAX_RESUME_BYTES,
  fetchImpl: typeof fetch = fetch,
): Promise<Buffer> {
  const response = await fetchImpl(`https://api.telegram.org/file/bot${botToken}/${filePath}`);

  if (!response.ok) {
    throw new Error(`Telegram file download failed with status ${response.status}`);
  }

  const declaredLength = Number(response.headers.get('content-length') ?? '0');
  if (declaredLength > maxBytes) {
    throw new ResumeTooLargeError(maxBytes);
  }

  if (response.body === null) {
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > maxBytes) {
      throw new ResumeTooLargeError(maxBytes);
    }
    return buffer;
  }

  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new ResumeTooLargeError(maxBytes);
    }
    chunks.push(Buffer.from(value));
  }

  return Buffer.concat(chunks);
}
