import test from "node:test";
import assert from "node:assert/strict";
import { buildMultipartBody } from "../google-drive";

test("multipart Drive payload uses real CRLF separators", () => {
 const boundary = "budgetnest_test";
 const body = buildMultipartBody(boundary, { name: "backup.json" }, { payload: "encrypted" });
 assert.match(body, new RegExp(`^--${boundary}\\r\\n`));
 assert.ok(body.includes("\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"));
 assert.ok(body.includes("\r\nContent-Type: application/json\r\n\r\n"));
 assert.ok(body.endsWith(`--${boundary}--`));
 assert.equal(body.includes("\\\\r\\\\n"), false);
});

 
test("portable Drive backup has a separate filename from encrypted Web backups", async () => {
 const { PORTABLE_BACKUP_FILENAME } = await import("../google-drive");
 assert.equal(PORTABLE_BACKUP_FILENAME,"budgetnest-portable-v1.json");
 assert.notEqual(PORTABLE_BACKUP_FILENAME,"budgetnest-encrypted-backup-v1.json");
});
test("portable Drive multipart payload preserves canonical snapshot JSON", async () => {
 const boundary="portable_test";
 const body=buildMultipartBody(boundary,{name:"budgetnest-portable-v1.json",parents:["appDataFolder"]},{format:"budgetnest.sync-snapshot",protocolVersion:1});
 assert.ok(body.startsWith("--"+boundary+"\r\n"));
 assert.ok(body.includes('"format":"budgetnest.sync-snapshot"'));
 assert.ok(body.endsWith("--"+boundary+"--"));
});
