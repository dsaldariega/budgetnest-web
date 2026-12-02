export type DriveFile = { id: string; name: string; modifiedTime?: string; version?: string; etag?: string };
const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
async function fail(response: Response) {
 const body=await response.text();
 if(response.status===401)throw new Error("Google Drive authorization expired. Reconnect Drive and try again.");
 if(response.status===403)throw new Error("Google Drive denied access or the app-data quota is unavailable.");
 if(response.status===412)throw new Error("The Drive backup changed on another device during sync. Sync again to merge the newer version.");
 throw new Error(`Google Drive request failed (${response.status}): ${body.slice(0,240)}`);
}
export async function findBudgetNestBackup(token:string):Promise<DriveFile|null>{
 const q=encodeURIComponent("name = 'budgetnest-encrypted-backup-v1.json' and trashed = false");
 const r=await fetch(`${API}/files?spaces=appDataFolder&fields=files(id,name,modifiedTime,version,etag)&pageSize=10&q=${q}`,{headers:{Authorization:`Bearer ${token}`}});
 if(!r.ok)await fail(r);const d=await r.json() as {files?:DriveFile[]};return d.files?.[0]??null;
}
export async function downloadBudgetNestBackup(token:string,id:string){
 const r=await fetch(`${API}/files/${encodeURIComponent(id)}?alt=media`,{headers:{Authorization:`Bearer ${token}`}});if(!r.ok)await fail(r);return r.json() as Promise<unknown>;
}
export async function uploadBudgetNestBackup(token:string,envelope:unknown,existing?:DriveFile|null){
 const boundary="budgetnest_"+crypto.randomUUID(),metadata=existing?{name:"budgetnest-encrypted-backup-v1.json"}:{name:"budgetnest-encrypted-backup-v1.json",parents:["appDataFolder"]};
 const body=`--${boundary}\\r\\nContent-Type: application/json; charset=UTF-8\\r\\n\\r\\n${JSON.stringify(metadata)}\\r\\n--${boundary}\\r\\nContent-Type: application/json\\r\\n\\r\\n${JSON.stringify(envelope)}\\r\\n--${boundary}--`;
 const url=existing?`${UPLOAD}/${encodeURIComponent(existing.id)}?uploadType=multipart&fields=id,name,modifiedTime,version,etag`:`${UPLOAD}?uploadType=multipart&fields=id,name,modifiedTime,version,etag`;
 const headers:Record<string,string>={Authorization:`Bearer ${token}`,"Content-Type":`multipart/related; boundary=${boundary}`};
 if(existing){
  let etag=existing.etag;
  if(!etag){const check=await fetch(`${API}/files/${encodeURIComponent(existing.id)}?fields=id,name,version,etag`,{headers:{Authorization:`Bearer ${token}`}});if(!check.ok)await fail(check);const metadata=await check.json() as DriveFile;etag=metadata.etag;}
  if(!etag)throw new Error("Google Drive did not provide a version validator; refusing to overwrite a potentially newer backup.");
  headers["If-Match"]=etag;
 }
 const r=await fetch(url,{method:existing?"PATCH":"POST",headers,body});if(!r.ok)await fail(r);return r.json() as Promise<DriveFile>;
}
