/**
 * Keeps recorded audio on this device, in IndexedDB (shared by the offscreen
 * recorder and the side panel, which are both extension pages). Only the most
 * recent recording is kept; starting a new one deletes the old one.
 */

export type AudioTrack = 'tab' | 'mic';

interface ChunkRecord {
  recordingId: string;
  track: AudioTrack;
  seq: number;
  blob: Blob;
}

const DB_NAME = 'standup-ai-audio';
const STORE = 'chunks';

function promisify<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error('IndexedDB request failed'));
    };
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => {
      resolve();
    };
    tx.onerror = () => {
      reject(tx.error ?? new Error('IndexedDB transaction failed'));
    };
    tx.onabort = () => {
      reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    };
  });
}

export function openAudioDb(factory: IDBFactory = indexedDB): Promise<IDBDatabase> {
  const request = factory.open(DB_NAME, 1);
  request.onupgradeneeded = () => {
    const store = request.result.createObjectStore(STORE, {
      keyPath: ['recordingId', 'track', 'seq'],
    });
    store.createIndex('recordingId', 'recordingId');
  };
  return promisify(request);
}

export class AudioStore {
  constructor(private readonly db: IDBDatabase) {}

  async putChunk(recordingId: string, track: AudioTrack, seq: number, blob: Blob): Promise<void> {
    const tx = this.db.transaction(STORE, 'readwrite');
    const record: ChunkRecord = { recordingId, track, seq, blob };
    tx.objectStore(STORE).put(record);
    await done(tx);
  }

  /** The whole track as one blob, or null if nothing was recorded. */
  async getTrack(recordingId: string, track: AudioTrack): Promise<Blob | null> {
    const tx = this.db.transaction(STORE, 'readonly');
    const range = IDBKeyRange.bound([recordingId, track, 0], [recordingId, track, Infinity]);
    const records = (await promisify(tx.objectStore(STORE).getAll(range))) as ChunkRecord[];
    if (records.length === 0) return null;
    records.sort((a, b) => a.seq - b.seq);
    return new Blob(
      records.map((record) => record.blob),
      { type: records[0]?.blob.type ?? 'audio/webm' },
    );
  }

  /** Deletes every recording except `keepId` (all of them when null). */
  async deleteAllExcept(keepId: string | null): Promise<void> {
    const tx = this.db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      if ((cursor.value as ChunkRecord).recordingId !== keepId) cursor.delete();
      cursor.continue();
    };
    await done(tx);
  }
}
