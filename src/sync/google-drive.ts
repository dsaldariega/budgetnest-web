export type DriveFile = {
  id: string;
  name: string;
  modifiedTime?: string;
  version?: string;
  webViewLink?: string;
};

export type DriveFolder = { id: string; name: string; webViewLink?: string };

const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
export const PORTABLE_BACKUP_FOLDER = "BudgetNest";
export const PORTABLE_BACKUP_PREFIX = "budgetnest-backup-";
const FOLDER_MIME = "application/vnd.google-apps.folder";

async function fail(response: Response): Promise<never> {
  const body = await response.text();
  if (response.status === 401) throw new Error("Google Drive authorization expired. Reconnect Drive and try again.");
  if (response.status === 403) throw new Error("Google Drive denied access. Check that the Drive API is enabled and the app has file access.");
  if (response.status === 412) throw new Error("The Drive backup changed on another device. Refresh the backup list and try again.");
  throw new Error(`Google Drive request failed (${response.status}): ${body.slice(0, 240)}`);
}

export function buildMultipartBody(boundary: string, metadata: Record<string, unknown>, envelope: unknown) {
  return `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(envelope)}\r\n--${boundary}--`;
}

async function driveJson<T>(response: Response): Promise<T> {
  if (!response.ok) await fail(response);
  return response.json() as Promise<T>;
}

/** Finds or creates a normal, user-visible My Drive folder owned by the signed-in user. */
export async function getOrCreatePortableBackupFolder(token: string): Promise<DriveFolder> {
  const query = encodeURIComponent(`name = '${PORTABLE_BACKUP_FOLDER}' and mimeType = '${FOLDER_MIME}' and trashed = false`);
  const listed = await driveJson<{ files?: DriveFolder[] }>(await fetch(
    `${API}/files?q=${query}&pageSize=20&orderBy=createdTime&fields=files(id,name,webViewLink)`,
    { headers: { Authorization: `Bearer ${token}` } },
  ));
  if (listed.files?.[0]) return listed.files[0];

  return driveJson<DriveFolder>(await fetch(`${API}/files?fields=id,name,webViewLink`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ name: PORTABLE_BACKUP_FOLDER, mimeType: FOLDER_MIME }),
  }));
}

/** Lists the app-created portable JSON files in the visible BudgetNest Drive folder. */
export async function listPortableBudgetNestBackups(token: string): Promise<{ folder: DriveFolder; files: DriveFile[] }> {
  const folder = await getOrCreatePortableBackupFolder(token);
  const query = encodeURIComponent(`'${folder.id}' in parents and trashed = false`);
  const result = await driveJson<{ files?: DriveFile[] }>(await fetch(
    `${API}/files?q=${query}&pageSize=100&orderBy=modifiedTime desc&fields=files(id,name,modifiedTime,version,webViewLink)`,
    { headers: { Authorization: `Bearer ${token}` } },
  ));
  return { folder, files: (result.files ?? []).filter(file => file.name.startsWith(PORTABLE_BACKUP_PREFIX) && file.name.endsWith(".json")) };
}

export async function downloadPortableBudgetNestBackup(token: string, id: string): Promise<unknown> {
  const response = await fetch(`${API}/files/${encodeURIComponent(id)}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) await fail(response);
  return response.json() as Promise<unknown>;
}

/** Creates a dated backup file; earlier backups are intentionally retained for recovery. */
export async function uploadPortableBudgetNestBackup(token: string, snapshot: unknown, folderId: string): Promise<DriveFile> {
  const boundary = "budgetnest_portable_" + crypto.randomUUID();
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const metadata = {
    name: `${PORTABLE_BACKUP_PREFIX}${timestamp}.json`,
    mimeType: "application/json",
    parents: [folderId],
  };
  const body = buildMultipartBody(boundary, metadata, snapshot);
  return driveJson<DriveFile>(await fetch(`${UPLOAD}?uploadType=multipart&fields=id,name,modifiedTime,version,webViewLink`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": `multipart/related; boundary=${boundary}`,
    },
    body,
  }));
}

/* Legacy encrypted appDataFolder helpers remain for backwards compatibility with existing files.
   The current Settings interface no longer calls these functions. */
export type LegacyDriveFile = { id: string; name: string; modifiedTime?: string; version?: string };
export async function findBudgetNestBackup(token: string): Promise<LegacyDriveFile | null> {
  const q = encodeURIComponent("name = 'budgetnest-encrypted-backup-v1.json' and trashed = false");
  const r = await fetch(`${API}/files?spaces=appDataFolder&fields=files(id,name,modifiedTime,version)&pageSize=10&q=${q}`, { headers: { Authorization: `Bearer ${token}` } });
  const d = await driveJson<{ files?: LegacyDriveFile[] }>(r);
  return d.files?.[0] ?? null;
}
export async function downloadBudgetNestBackup(token: string, id: string): Promise<unknown> {
  const r = await fetch(`${API}/files/${encodeURIComponent(id)}?alt=media`, { headers: { Authorization: `Bearer ${token}` } });
  return driveJson<unknown>(r);
}
export async function uploadBudgetNestBackup(token: string, envelope: unknown, existing?: LegacyDriveFile | null): Promise<LegacyDriveFile> {
  const boundary = "budgetnest_" + crypto.randomUUID();
  const metadata = existing ? { name: "budgetnest-encrypted-backup-v1.json" } : { name: "budgetnest-encrypted-backup-v1.json", parents: ["appDataFolder"] };
  const body = buildMultipartBody(boundary, metadata, envelope);
  const url = existing ? `${UPLOAD}/${encodeURIComponent(existing.id)}?uploadType=multipart&fields=id,name,modifiedTime,version` : `${UPLOAD}?uploadType=multipart&fields=id,name,modifiedTime,version`;
  const headers: Record<string, string> = { Authorization: `Bearer ${token}`, "Content-Type": `multipart/related; boundary=${boundary}` };
  if (existing) {
    const check = await fetch(`${API}/files/${encodeURIComponent(existing.id)}?fields=id,name,version`, { headers: { Authorization: `Bearer ${token}` } });
    if (!check.ok) await fail(check);
    const etag = check.headers.get("etag");
    if (!etag) throw new Error("Google Drive did not provide a version validator; refusing to overwrite a potentially newer backup.");
    headers["If-Match"] = etag;
  }
  const r = await fetch(url, { method: existing ? "PATCH" : "POST", headers, body });
  return driveJson<LegacyDriveFile>(r);
}
