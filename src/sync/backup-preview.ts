import { SYNC_COLLECTIONS, validateCanonicalSnapshot, type CanonicalSnapshot, type SyncCollection } from "./contract";

export interface CanonicalBackupPreview {
  exportedAt: string;
  deviceId: string;
  totalRecords: number;
  collections: Array<{ name: SyncCollection; count: number }>;
}

/** Validate a portable snapshot and summarize its contents before a restore confirmation. */
export function createCanonicalBackupPreview(value: unknown): CanonicalBackupPreview {
  validateCanonicalSnapshot(value);
  const snapshot = value as CanonicalSnapshot;
  const collections = SYNC_COLLECTIONS
    .map(name => ({ name, count: snapshot.collections[name]?.length ?? 0 }))
    .filter(item => item.count > 0);
  return {
    exportedAt: snapshot.exportedAt,
    deviceId: snapshot.deviceId,
    totalRecords: collections.reduce((total, item) => total + item.count, 0),
    collections,
  };
}
