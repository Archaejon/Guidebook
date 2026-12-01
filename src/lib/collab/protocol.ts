/**
 * Whether two browsers in one shared project may sync.
 *
 * The site redeploys on every push, so collaborators routinely run different
 * builds: someone left a tab open yesterday. Most build differences are
 * harmless (styling, a new page), but a change to how records are shaped in
 * the shared document is not. An old tab would keep writing the old shape into
 * everyone's copy.
 *
 * `COLLAB_PROTOCOL` is that shape's version. Bump it in the same commit as any
 * change to `bridge.ts`'s layout or to the record types it syncs in a way an
 * older build would misread. Peers on different protocols stop exchanging
 * edits until both reload. Peers on the same protocol but different builds keep
 * syncing and are only told to reload.
 */
export const COLLAB_PROTOCOL = 1;

export interface PeerHello {
  name?: unknown;
  build?: unknown;
  protocol?: unknown;
  where?: unknown;
}

export type Compatibility = 'same' | 'different-build' | 'incompatible';

/**
 * A peer that sends no protocol is a build from before this check existed,
 * which wrote protocol 1. It is treated as protocol 1 rather than refused, so
 * the upgrade itself does not split a project in two.
 */
export function peerProtocol(hello: PeerHello): number {
  return typeof hello.protocol === 'number' && Number.isInteger(hello.protocol) ? hello.protocol : 1;
}

export function compatibility(localBuild: string, hello: PeerHello): Compatibility {
  if (peerProtocol(hello) !== COLLAB_PROTOCOL) return 'incompatible';
  const build = typeof hello.build === 'string' ? hello.build : '';
  return build && build === localBuild ? 'same' : 'different-build';
}

/** A short, safe label for where a collaborator is in the app. */
export function cleanWhere(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, 80);
}

export function cleanName(value: unknown): string {
  const name = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 40) : '';
  return name || 'A collaborator';
}
