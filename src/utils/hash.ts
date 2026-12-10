import { createHash } from 'node:crypto';
import { normalizeCity } from '../config/taxonomy.js';

/**
 * Deterministic cross-source fingerprint helpers (docs/SPECS.MD §4.A).
 *
 * dedupeHash = SHA-256(`${normCompany}|${normTitle}|${locationBucket}`)
 */

/** Company suffixes that carry no identity, stripped from the end of a name. */
const COMPANY_SUFFIXES = new Set([
  'inc',
  'incorporated',
  'ltd',
  'limited',
  'pvt',
  'private',
  'technologies',
  'technology',
  'labs',
]);

/** Title tokens that carry no identity, removed before hashing. */
const TITLE_NOISE_TOKENS = new Set([
  'urgent',
  'urgently',
  'hiring',
  'hiring!',
  'immediate',
  'immediately',
  'joiner',
  'required',
  'wanted',
  'opening',
  'openings',
  'vacancy',
  'apply',
  'now',
]);

function stripPunctuation(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\u2018\u2019\u201c\u201d]/g, "'")
    .replace(/[^\p{L}\p{N}+#]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Lowercases a company name and strips legal/structural suffixes. */
export function normalizeCompanyName(companyName: string): string {
  const tokens = stripPunctuation(companyName).split(' ').filter((token) => token.length > 0);
  const kept = [...tokens];

  // Strip repeatedly so "Acme Technologies Pvt Ltd" reaches "acme".
  let stripped = true;
  while (stripped && kept.length > 1) {
    stripped = false;
    const last = kept[kept.length - 1];
    if (last !== undefined && COMPANY_SUFFIXES.has(last)) {
      kept.pop();
      stripped = true;
    }
  }

  return kept.join(' ');
}

/** Lowercases a title and removes noise tokens, parenthetical markers and punctuation. */
export function normalizeTitle(title: string): string {
  const withoutMarkers = title
    // "(f/m/d)", "(m/w/d)", "(f/m/x)" etc. carry no meaning for matching.
    .replace(/\(\s*[fmdwx/,\s-]+\s*\)/gi, ' ')
    .replace(/\[\s*[fmdwx/,\s-]+\s*\]/gi, ' ');

  const tokens = stripPunctuation(withoutMarkers)
    .split(' ')
    .filter((token) => token.length > 0 && !TITLE_NOISE_TOKENS.has(token));

  return tokens.join(' ');
}

/**
 * Location bucket for the hash: `"remote"` for remote roles, else the primary
 * city in lowercase, or `"unknown"` when no location is given.
 */
export function normalizeLocationBucket(
  primaryLocation: string | null | undefined,
  workMode?: string | null,
): string {
  if (workMode !== null && workMode !== undefined && workMode.toUpperCase() === 'REMOTE') {
    return 'remote';
  }

  const city = normalizeCity(primaryLocation ?? null);
  if (city === null) {
    return 'unknown';
  }

  return city.toLowerCase();
}

export interface DedupeHashInput {
  companyName: string;
  title: string;
  /** Primary normalized city (first entry of `locations`). */
  primaryLocation?: string | null;
  workMode?: string | null;
}

/** Builds the deterministic SHA-256 dedupe fingerprint (64 hex chars). */
export function buildDedupeHash(input: DedupeHashInput): string {
  const company = normalizeCompanyName(input.companyName);
  const title = normalizeTitle(input.title);
  const bucket = normalizeLocationBucket(input.primaryLocation ?? null, input.workMode ?? null);

  return sha256(`${company}|${title}|${bucket}`);
}

/** Returns the lowercase hex SHA-256 digest of a string. */
export function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}
