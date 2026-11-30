import type { EditorDocument } from "@nemotron/core";

export interface Version {
  id: string;
  label: string;
  createdAt: number;
  author?: string;
  document: EditorDocument;
}

/**
 * Version storage is pluggable: memory, IndexedDB, your REST API, git...
 * Versions are portable EditorDocument snapshots, readable without Yjs.
 */
export interface VersionStore {
  list(docId: string): Promise<Array<Omit<Version, "document">>>;
  get(docId: string, versionId: string): Promise<Version | null>;
  save(docId: string, version: Version): Promise<void>;
  remove?(docId: string, versionId: string): Promise<void>;
}

export function memoryVersionStore(): VersionStore {
  const data = new Map<string, Version[]>();
  return {
    async list(docId) {
      return (data.get(docId) ?? []).map(({ document: _d, ...meta }) => meta).sort((a, b) => b.createdAt - a.createdAt);
    },
    async get(docId, id) {
      return (data.get(docId) ?? []).find((v) => v.id === id) ?? null;
    },
    async save(docId, version) {
      const list = data.get(docId) ?? [];
      list.push(structuredClone(version));
      data.set(docId, list);
    },
    async remove(docId, id) {
      data.set(
        docId,
        (data.get(docId) ?? []).filter((v) => v.id !== id),
      );
    },
  };
}

/** IndexedDB-backed store: survives reloads, works offline. */
export function indexedDBVersionStore(dbName = "editor-versions"): VersionStore {
  const open = () =>
    new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = () => {
        const store = req.result.createObjectStore("versions", { keyPath: ["docId", "id"] });
        store.createIndex("byDoc", "docId");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  const tx = async <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const db = await open();
    return new Promise<T>((resolve, reject) => {
      const req = fn(db.transaction("versions", mode).objectStore("versions"));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }).finally(() => db.close());
  };
  return {
    async list(docId) {
      const all = await tx<Array<Version & { docId: string }>>("readonly", (s) => s.index("byDoc").getAll(docId));
      return all.map(({ document: _d, docId: _x, ...meta }) => meta).sort((a, b) => b.createdAt - a.createdAt);
    },
    async get(docId, id) {
      const v = await tx<(Version & { docId: string }) | undefined>("readonly", (s) => s.get([docId, id]));
      if (!v) return null;
      const { docId: _x, ...version } = v;
      return version;
    },
    async save(docId, version) {
      await tx("readwrite", (s) => s.put({ ...version, docId }));
    },
    async remove(docId, id) {
      await tx("readwrite", (s) => s.delete([docId, id]));
    },
  };
}
