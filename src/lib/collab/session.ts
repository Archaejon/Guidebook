import * as Y from 'yjs';
import { joinRoom, type Room } from 'trystero/nostr';
import { loadRoomState, saveRoomState } from '../storage';
import type { SharedWorkspace } from './invite';
import { BUILD_ID } from '../buildInfo';
import { COLLAB_PROTOCOL, cleanName, cleanWhere, compatibility, type Compatibility, type PeerHello } from './protocol';

/**
 * One open shared workspace: its Yjs document, its local copy on disk, and the
 * peer-to-peer room that keeps it in step with collaborators.
 *
 * Peers find each other through public Nostr relays (Trystero's default
 * strategy). The relays only ever see an encrypted handshake under a topic
 * derived from the room id; the project itself travels peer to peer over WebRTC
 * and never passes through them. Public STUN servers tell each browser its own
 * address, which is how two people behind home routers connect. A network that
 * blocks peer-to-peer traffic outright (some offices, some mobile carriers)
 * would need a TURN relay, which this app does not configure.
 *
 * Sync is the standard Yjs exchange. Each side sends its state vector ("what I
 * have") and answers with exactly what the other is missing, on connect and
 * then every 20 seconds as a safety net. Live edits are broadcast as they
 * happen. Applying an update twice is harmless, so lost or repeated messages
 * cannot corrupt the document.
 */
export type CollabStatus = 'connecting' | 'connected' | 'offline';

export interface CollabPeer {
  id: string;
  name: string;
  /** Their build, when they said; undefined for builds older than the check. */
  build?: string;
  /** 'incompatible' peers exchange no edits until both sides reload. */
  compatibility: Compatibility;
  /** Where they are in the app, such as a chapter title. */
  where: string;
}

export interface CollabState {
  status: CollabStatus;
  peers: CollabPeer[];
  persistFailed: boolean;
}

/** What this build sends. Incoming hellos are read as `PeerHello`: untrusted. */
type HelloMessage = { name: string; build: string; protocol: number; where: string };

const APP_ID = 'guidebook-for-the-future/collab-v1';
const RESYNC_MS = 20_000;
const PERSIST_MS = 400;

function bytes(data: unknown): Uint8Array {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  throw new Error('Unexpected sync payload');
}

export class CollabSession {
  readonly doc = new Y.Doc();
  private room: Room | null = null;
  private peers = new Map<string, CollabPeer>();
  private where = '';
  private status: CollabStatus = 'connecting';
  private listeners = new Set<(state: CollabState) => void>();
  private resyncTimer: number | null = null;
  private persistTimer: number | null = null;
  private onlineHandler = () => this.reconnect();
  private offlineHandler = () => this.setStatus('offline');

  constructor(
    readonly workspace: SharedWorkspace,
    private readonly name: () => string,
  ) {}

  /** Loads this browser's copy of the shared document, if it has one. */
  async load(): Promise<void> {
    const stored = await loadRoomState(this.workspace.room);
    if (stored) Y.applyUpdate(this.doc, stored, 'storage');
    this.doc.on('update', this.onDocUpdate);
  }

  connect(): void {
    if (this.room) return;
    window.addEventListener('online', this.onlineHandler);
    window.addEventListener('offline', this.offlineHandler);
    if (!navigator.onLine) {
      this.setStatus('offline');
      return;
    }
    const room = joinRoom({ appId: APP_ID, password: this.workspace.key }, this.workspace.room, {
      onJoinError: () => this.setStatus('offline'),
    });
    this.room = room;

    const updates = room.makeAction<Uint8Array>('update');
    const vectors = room.makeAction<Uint8Array>('vector');
    const hello = room.makeAction<HelloMessage>('hello');
    const presence = room.makeAction<{ where: string }>('presence');
    const blocked = (peerId: string) => this.peers.get(peerId)?.compatibility === 'incompatible';
    const syncTargets = () => [...this.peers.values()].filter((p) => p.compatibility !== 'incompatible').map((p) => p.id);
    const myHello = (): HelloMessage => ({ name: this.name(), build: BUILD_ID, protocol: COLLAB_PROTOCOL, where: this.where });

    updates.onMessage = (data, { peerId }) => {
      // An incompatible build's edits would write a shape this build misreads.
      if (blocked(peerId)) return;
      try {
        Y.applyUpdate(this.doc, bytes(data), 'remote');
      } catch {
        // A malformed update is dropped; the next resync repairs any gap.
      }
    };
    vectors.onMessage = (data, { peerId }) => {
      if (blocked(peerId)) return;
      try {
        const missing = Y.encodeStateAsUpdate(this.doc, bytes(data));
        void updates.send(missing, { target: peerId });
      } catch {
        // Ignore a malformed state vector.
      }
    };
    hello.onMessage = (data, { peerId }) => {
      const info: PeerHello = data && typeof data === 'object' ? (data as PeerHello) : {};
      const previous = this.peers.get(peerId);
      const peer: CollabPeer = {
        id: peerId,
        name: cleanName(info.name),
        build: typeof info.build === 'string' ? info.build.slice(0, 40) : undefined,
        compatibility: compatibility(BUILD_ID, info),
        where: cleanWhere(info.where),
      };
      this.peers.set(peerId, peer);
      // Once a peer is known to be compatible, catch up with it straight away.
      if (peer.compatibility !== 'incompatible' && previous?.compatibility !== peer.compatibility) {
        void vectors.send(Y.encodeStateVector(this.doc), { target: peerId });
      }
      this.emit();
    };
    presence.onMessage = (data, { peerId }) => {
      const peer = this.peers.get(peerId);
      if (!peer) return;
      this.peers.set(peerId, { ...peer, where: cleanWhere(data?.where) });
      this.emit();
    };

    room.onPeerJoin = (peerId) => {
      // Until their hello arrives, a new peer counts as compatible: builds from
      // before the version check never send one, and they share protocol 1.
      this.peers.set(peerId, this.peers.get(peerId) ?? { id: peerId, name: 'A collaborator', compatibility: 'different-build', where: '' });
      this.setStatus('connected');
      // Hello first: a peer reads our build before any edit of ours can reach it.
      void hello.send(myHello(), { target: peerId });
      void vectors.send(Y.encodeStateVector(this.doc), { target: peerId });
    };
    room.onPeerLeave = (peerId) => {
      this.peers.delete(peerId);
      this.setStatus(this.peers.size ? 'connected' : 'connecting');
    };

    this.sendUpdate = (update) => {
      const targets = syncTargets();
      if (targets.length) void updates.send(update, { target: targets });
    };
    this.sendHello = () => {
      if (this.peers.size) void hello.send(myHello());
    };
    this.sendPresence = () => {
      if (this.peers.size) void presence.send({ where: this.where });
    };
    this.resyncTimer = window.setInterval(() => {
      const targets = syncTargets();
      if (targets.length) void vectors.send(Y.encodeStateVector(this.doc), { target: targets });
    }, RESYNC_MS);
    this.setStatus(this.peers.size ? 'connected' : 'connecting');
  }

  /** Tells connected peers this person's (new) display name. */
  announce(): void {
    this.sendHello();
  }

  /** Tells connected peers where this person is in the app. */
  setWhere(where: string): void {
    const next = cleanWhere(where);
    if (next === this.where) return;
    this.where = next;
    this.sendPresence();
  }

  private sendUpdate: (update: Uint8Array) => void = () => {};
  private sendHello: () => void = () => {};
  private sendPresence: () => void = () => {};
  /** Set when a save to this browser's storage fails; the store shows it. */
  persistFailed = false;

  private onDocUpdate = (update: Uint8Array, origin: unknown) => {
    if (origin !== 'remote' && origin !== 'storage') this.sendUpdate(update);
    this.schedulePersist();
  };

  private schedulePersist(): void {
    if (this.persistTimer) window.clearTimeout(this.persistTimer);
    this.persistTimer = window.setTimeout(() => void this.persist(), PERSIST_MS);
  }

  /** Writes the whole document to this browser's storage. */
  async persist(): Promise<void> {
    if (this.persistTimer) window.clearTimeout(this.persistTimer);
    this.persistTimer = null;
    try {
      await saveRoomState(this.workspace.room, Y.encodeStateAsUpdate(this.doc));
      this.persistFailed = false;
    } catch {
      // The document is still in memory and with any connected peer; the
      // store's banner tells the person this browser could not keep a copy.
      this.persistFailed = true;
    }
    this.emit();
  }

  private async reconnect(): Promise<void> {
    await this.disconnect();
    this.connect();
  }

  async disconnect(): Promise<void> {
    window.removeEventListener('online', this.onlineHandler);
    window.removeEventListener('offline', this.offlineHandler);
    if (this.resyncTimer) window.clearInterval(this.resyncTimer);
    this.resyncTimer = null;
    this.sendUpdate = () => {};
    this.sendHello = () => {};
    this.sendPresence = () => {};
    const room = this.room;
    this.room = null;
    this.peers.clear();
    if (room) await room.leave();
  }

  async destroy(): Promise<void> {
    await this.disconnect();
    this.doc.off('update', this.onDocUpdate);
    if (this.persistTimer) await this.persist();
    this.listeners.clear();
  }

  state(): CollabState {
    return {
      status: this.status,
      peers: [...this.peers.values()],
      persistFailed: this.persistFailed,
    };
  }

  subscribe(listener: (state: CollabState) => void): () => void {
    this.listeners.add(listener);
    listener(this.state());
    return () => this.listeners.delete(listener);
  }

  private setStatus(status: CollabStatus): void {
    this.status = status;
    this.emit();
  }

  private emit(): void {
    const state = this.state();
    for (const listener of this.listeners) listener(state);
  }
}
