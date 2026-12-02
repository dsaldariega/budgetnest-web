export type DriveFile = {
  id: string;
  name: string;
  modifiedTime?: string;
  version?: string;
};

const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";

async function fail(response: Response) {
  const body = await response.text();
  if (response.status === 401) throw new Error("Google Drive authorization expired. Reconnect Drive and try again.");
  if (response.status === 403) throw new Error("Google Drive denied access or the app-data quota is unavailable.");
  if (response.status === 412) throw new Error("The Drive backup changed on another device during sync. Sync again to merge the newer version.");
  throw new Error(`Google Drive request failed (${response.status}): ${body.slice(0, 240)}`);
}

export function buildMultipartBody(
  boundary: string,
  metadata: Record<string, unknown>,
  envelope: unknown,
) {
  return `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(envelope)}\r\n--${boundary}--`;
}

export async function findBudgetNestBackup(token: string): Promise<DriveFile | null> {
  const q = encodeURIComponent("name = 'budgetnest-encrypted-backup-v1.json' and trashed = false");
  const r = await fetch(
    `${API}/files?spaces=appDataFolder&fields=files(id,name,modifiedTime,version)&pageSize=10&q=${q}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!r.ok) await fail(r);
  const d = await r.json() as { files?: DriveFile[] };
  return d.files?.[0] ?? null;
}

export async function downloadBudgetNestBackup(token: string, id: string) {
  const r = await fetch(
    `${API}/files/${encodeURIComponent(id)}?alt=media`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!r.ok) await fail(r);
  return r.json() as Promise<unknown>;
}

export async function uploadBudgetNestBackup(
  token: string,
  envelope: unknown,
  existing?: DriveFile | null,
) {
  const boundary = "budgetnest_" + crypto.randomUUID();
  const metadata = existing
    ? { name: "budgetnest-encrypted-backup-v1.json" }
    : { name: "budgetnest-encrypted-backup-v1.json", parents: ["appDataFolder"] };

  const body = buildMultipartBody(boundary, metadata, envelope);
  const url = existing
    ? `${UPLOAD}/${encodeURIComponent(existing.id)}?uploadType=multipart&fields=id,name,modifiedTime,version`
    : `${UPLOAD}?uploadType=multipart&fields=id,name,modifiedTime,version`;

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    "Content-Type": `multipart/related; boundary=${boundary}`,
  };

  if (existing) {
    const check = await fetch(
      `${API}/files/${encodeURIComponent(existing.id)}?fields=id,name,version`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!check.ok) await fail(check);

    const etag = check.headers.get("etag");
    if (!etag) {
      throw new Error("Google Drive did not provide a version validator; refusing to overwrite a potentially newer backup.");
    }
    headers["If-Match"] = etag;
  }

  const r = await fetch(url, { method: existing ? "PATCH" : "POST", headers, body });
  if (!r.ok) await fail(r);
  return r.json() as Promise<DriveFile>;
}

 
/** Shared, unencrypted cross-platform backup stored separately from the legacy encrypted Web backup. */
export const PORTABLE_BACKUP_FILENAME = "budgetnest-portable-v1.json";

export async function findPortableBudgetNestBackup(token: string): Promise<DriveFile | null> {
 const q=encodeURIComponent(`name = '${PORTABLE_BACKUP_FILENAME}' and 'appDataFolder' in parents and trashed = false`);
 const r=await fetch(`${API}/files?spaces=appDataFolder&fields=files(id,name,modifiedTime,version)&pageSize=10&q=${q}`,{headers:{Authorization:`Bearer ${token}`}});
 if(!r.ok)await fail(r);const d=await r.json() as {files?:DriveFile[]};return d.files?.[0]??null;
}
export async function downloadPortableBudgetNestBackup(token:string,id:string):Promise<unknown>{
 const r=await fetch(`${API}/files/${encodeURIComponent(id)}?alt=media`,{headers:{Authorization:`Bearer ${token}`}});
 if(!r.ok)await fail(r);return r.json() as Promise<unknown>;
}
export async function uploadPortableBudgetNestBackup(token:string,snapshot:unknown){
 const existing=await findPortableBudgetNestBackup(token),boundary="budgetnest_portable_"+crypto.randomUUID();
 const metadata=existing?{name:PORTABLE_BACKUP_FILENAME}:{name:PORTABLE_BACKUP_FILENAME,parents:["appDataFolder"]};
 const body=buildMultipartBody(boundary,metadata,snapshot);
 const url=existing?`${UPLOAD}/${encodeURIComponent(existing.id)}?uploadType=multipart&fields=id,name,modifiedTime,version`:`${UPLOAD}?uploadType=multipart&fields=id,name,modifiedTime,version`;
 const headers:Record<string,string>={Authorization:`Bearer ${token}`,"Content-Type":`multipart/related; boundary=${boundary}`};
 if(existing){const check=await fetch(`${API}/files/${encodeURIComponent(existing.id)}?fields=id,name,version`,{headers:{Authorization:`Bearer ${token}`}});if(!check.ok)await fail(check);const etag=check.headers.get("etag");if(!etag)throw new Error("Google Drive did not provide a version validator; refusing to overwrite a potentially newer portable backup.");headers["If-Match"]=etag;}
 const r=await fetch(url,{method:existing?"PATCH":"POST",headers,body});if(!r.ok)await fail(r);return r.json() as Promise<DriveFile>;
}
