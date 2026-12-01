import { describe, expect, it } from 'vitest';
import { BACKUP_FORMAT, PROJECT_VERSION, describeCounts, readBackup } from '../backup';
import { createSeedProject } from '../../seed';
import { makeProject } from './fixture';

const wrap = (project: unknown) => JSON.stringify({ format: BACKUP_FORMAT, version: 1, exportedAt: 'now', project });

describe('readBackup', () => {
  it('accepts a backup from Settings → Full JSON backup, and a bare project', () => {
    const project = makeProject();
    const wrapped = readBackup(wrap(project));
    expect(wrapped.ok).toBe(true);
    if (wrapped.ok) expect(wrapped.counts.methods).toBe(project.methods.length);
    expect(readBackup(JSON.stringify(project)).ok).toBe(true);
  });

  it('agrees with the seed about the current project format', () => {
    expect(createSeedProject().version).toBe(PROJECT_VERSION);
  });

  it('names what is wrong with a file that is not a backup', () => {
    const cases: [string, RegExp][] = [
      ['not json', /not valid JSON/],
      ['[1,2]', /does not contain a Guidebook project/],
      [JSON.stringify({ format: 'something-else', project: {} }), /not a Guidebook backup/],
      [JSON.stringify({ hello: 'world' }), /no domains or methods/],
    ];
    for (const [text, message] of cases) {
      const result = readBackup(text);
      expect(result.ok, text).toBe(false);
      if (!result.ok) expect(result.error).toMatch(message);
    }
  });

  it('refuses a backup from a newer project format instead of guessing', () => {
    const result = readBackup(wrap({ ...makeProject(), version: PROJECT_VERSION + 1 }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/newer version/);
  });

  it('refuses damaged lists: a non-list, a record without an id, duplicate ids', () => {
    const project = makeProject();
    const notList = readBackup(wrap({ ...project, notes: 'oops' }));
    const noId = readBackup(wrap({ ...project, methods: [...project.methods, { title: 'no id' }] }));
    const dup = readBackup(wrap({ ...project, methods: [...project.methods, project.methods[0]] }));
    for (const [result, message] of [
      [notList, /“notes” is not a list/],
      [noId, /not a record with an id/],
      [dup, /share the id/],
    ] as const) {
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toMatch(message);
    }
  });

  it('tolerates a collection an older backup did not have yet', () => {
    const { inbox: _inbox, ...older } = makeProject();
    const result = readBackup(wrap(older));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.counts.inbox).toBe(0);
  });

  it('summarises what was imported', () => {
    expect(describeCounts({ methods: 1, documents: 3, sources: 0, notes: 2 })).toBe('1 method, 3 manuscript documents, 2 notes');
    expect(describeCounts({ methods: 0, documents: 0, sources: 0, notes: 0 })).toBe('');
  });
});
