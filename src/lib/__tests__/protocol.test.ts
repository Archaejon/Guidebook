import { afterEach, describe, expect, it, vi } from 'vitest';
import { COLLAB_PROTOCOL, cleanName, cleanWhere, compatibility, peerProtocol } from '../collab/protocol';
import { parseDeployFile, shortBuild } from '../buildInfo';
import { saveProjectNow } from '../storage';
import { makeProject } from './fixture';

/**
 * The site redeploys on every push, so collaborators run different builds as a
 * matter of course. Only a change to the shared-document shape (the protocol)
 * may stop two of them syncing.
 */
describe('peer compatibility', () => {
  it('syncs freely with the same build', () => {
    expect(compatibility('abc1234', { build: 'abc1234', protocol: COLLAB_PROTOCOL })).toBe('same');
  });

  it('keeps syncing with a different build on the same protocol, flagged for a reload', () => {
    expect(compatibility('abc1234', { build: 'def5678', protocol: COLLAB_PROTOCOL })).toBe('different-build');
  });

  it('stops syncing with a different protocol', () => {
    expect(compatibility('abc1234', { build: 'def5678', protocol: COLLAB_PROTOCOL + 1 })).toBe('incompatible');
  });

  it('treats a peer from before the check (no protocol, no build) as protocol 1, not as a stranger', () => {
    expect(peerProtocol({ name: 'Sam' })).toBe(1);
    expect(compatibility('abc1234', { name: 'Sam' })).toBe(COLLAB_PROTOCOL === 1 ? 'different-build' : 'incompatible');
  });

  it('ignores a protocol that is not a whole number', () => {
    expect(peerProtocol({ protocol: '2' })).toBe(1);
    expect(peerProtocol({ protocol: 1.5 })).toBe(1);
  });

  it('cleans names and locations from untrusted peers', () => {
    expect(cleanName('  Sam \n Jones ')).toBe('Sam Jones');
    expect(cleanName(42)).toBe('A collaborator');
    expect(cleanName('x'.repeat(100))).toHaveLength(40);
    expect(cleanWhere({ evil: true })).toBe('');
    expect(cleanWhere('Chapter\t3')).toBe('Chapter 3');
  });
});

describe('build information', () => {
  it('reads the commit out of deploy.txt', () => {
    expect(parseDeployFile('source-commit=d2c6c4b786bcf10ddcdc83a78313881e3abf6f1e\n')).toBe(
      'd2c6c4b786bcf10ddcdc83a78313881e3abf6f1e',
    );
    expect(parseDeployFile('<!doctype html><title>404</title>')).toBeNull();
  });

  it('shortens commits for display and names a missing build', () => {
    expect(shortBuild('d2c6c4b786bcf10ddcdc83a78313881e3abf6f1e')).toBe('d2c6c4b');
    expect(shortBuild('dev')).toBe('dev');
    expect(shortBuild(undefined)).toBe('an older version');
  });
});

describe('saveProjectNow (the synchronous save when a page closes)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('writes a stamped copy that a later load will treat as newest', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      setItem: (k: string, v: string) => store.set(k, v),
      getItem: (k: string) => store.get(k) ?? null,
    });
    const project = makeProject();
    expect(saveProjectNow(project)).toBe(true);
    const [raw] = [...store.values()];
    const saved = JSON.parse(raw);
    expect(Date.parse(saved.meta.lastSavedAt)).toBeGreaterThan(0);
    expect(saved.methods).toHaveLength(project.methods.length);
  });

  it('reports a refused write instead of throwing (quota, private mode)', () => {
    vi.stubGlobal('localStorage', {
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    });
    expect(saveProjectNow(makeProject())).toBe(false);
  });
});
