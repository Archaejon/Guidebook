import type { Project } from '../types';

/**
 * Reading a JSON backup before it replaces the project.
 *
 * Import replaces everything, so a file that only looks like a backup must be
 * refused rather than half-loaded: a list holding something other than records
 * would crash a page later, and two records sharing an id would make links and
 * the trash restore the wrong one. Each failure names what is wrong, so the
 * person can tell a damaged file from the wrong file.
 */

/** The `Project.version` this build writes and understands. */
export const PROJECT_VERSION = 1;

export const BACKUP_FORMAT = 'guidebook-for-the-future/backup';

const COLLECTIONS = [
  'domains',
  'sections',
  'methods',
  'documents',
  'sources',
  'notes',
  'quotations',
  'claims',
  'experiments',
  'inbox',
  'relationships',
  'trash',
] as const;

export type BackupResult =
  | { ok: true; project: Project; counts: Record<(typeof COLLECTIONS)[number], number> }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Parses and checks a backup file's text. Never throws. */
export function readBackup(text: string): BackupResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This file is not valid JSON, so it cannot be a Guidebook backup.' };
  }
  if (!isRecord(parsed)) return { ok: false, error: 'This file does not contain a Guidebook project.' };

  if (typeof parsed.format === 'string' && parsed.format !== BACKUP_FORMAT) {
    return { ok: false, error: `This is a “${parsed.format.slice(0, 60)}” file, not a Guidebook backup.` };
  }
  const candidate = isRecord(parsed.project) ? parsed.project : parsed;
  if (!Array.isArray(candidate.domains) || !Array.isArray(candidate.methods)) {
    return { ok: false, error: 'This file does not look like a Guidebook backup: it has no domains or methods.' };
  }

  const version = candidate.version;
  if (typeof version === 'number' && version > PROJECT_VERSION) {
    return {
      ok: false,
      error: `This backup was made by a newer version of the app (project format ${version}). Reload to get the latest version, then import it again.`,
    };
  }

  const counts = {} as Record<(typeof COLLECTIONS)[number], number>;
  for (const key of COLLECTIONS) {
    const list = candidate[key];
    if (list === undefined) {
      counts[key] = 0;
      continue;
    }
    if (!Array.isArray(list)) return { ok: false, error: `The backup's “${key}” is not a list.` };
    const seen = new Set<string>();
    for (const [index, item] of list.entries()) {
      if (!isRecord(item) || typeof item.id !== 'string' || !item.id) {
        return { ok: false, error: `Item ${index + 1} in “${key}” is not a record with an id; the file may be damaged.` };
      }
      if (seen.has(item.id)) {
        return { ok: false, error: `Two items in “${key}” share the id “${item.id.slice(0, 40)}”; the file may be damaged.` };
      }
      seen.add(item.id);
    }
    counts[key] = list.length;
  }

  if (candidate.settings !== undefined && !isRecord(candidate.settings)) {
    return { ok: false, error: 'The backup’s settings are damaged.' };
  }

  return { ok: true, project: candidate as unknown as Project, counts };
}

/** A one-line summary for the confirmation message. */
export function describeCounts(counts: Record<string, number>): string {
  const parts = [
    [counts.methods, 'method'],
    [counts.documents, 'manuscript document'],
    [counts.sources, 'source'],
    [counts.notes, 'note'],
  ] as const;
  return parts
    .filter(([n]) => n > 0)
    .map(([n, word]) => `${n} ${word}${n === 1 ? '' : 's'}`)
    .join(', ');
}
