import test from "node:test";
import assert from "node:assert/strict";
import { buildMultipartBody, getOrCreatePortableBackupFolder, listPortableBudgetNestBackups, PORTABLE_BACKUP_FOLDER, PORTABLE_BACKUP_PREFIX, uploadPortableBudgetNestBackup } from "../google-drive";

test("multipart Drive payload uses real CRLF separators", () => {
  const boundary = "budgetnest_test";
  const body = buildMultipartBody(boundary, { name: "backup.json" }, { payload: "portable" });
  assert.ok(body.startsWith(`--${boundary}\r\n`));
  assert.ok(body.includes("\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"));
  assert.ok(body.includes("\r\nContent-Type: application/json\r\n\r\n"));
  assert.ok(body.endsWith(`--${boundary}--`));
  assert.equal(body.includes("\\\\r\\\\n"), false);
});

test("portable backups use a normal, user-visible Drive folder and dated JSON filenames", () => {
  assert.equal(PORTABLE_BACKUP_FOLDER, "BudgetNest");
  assert.equal(PORTABLE_BACKUP_PREFIX, "budgetnest-backup-");
});

test("portable multipart payload preserves canonical snapshot JSON and folder metadata", () => {
  const boundary = "portable_test";
  const snapshot = { format: "budgetnest.sync-snapshot", protocolVersion: 1, schemaVersion: 1 };
  const body = buildMultipartBody(boundary, {
    name: "budgetnest-backup-2026-12-03.json",
    mimeType: "application/json",
    parents: ["folder-id"],
  }, snapshot);
  assert.ok(body.startsWith(`--${boundary}\r\n`));
  assert.ok(body.includes('"format":"budgetnest.sync-snapshot"'));
  assert.ok(body.includes('"parents":["folder-id"]'));
  assert.ok(body.endsWith(`--${boundary}--`));
});

test("Drive backup folder is created as a visible My Drive folder", async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.includes("/files?") && init?.method !== "POST") {
      return new Response(JSON.stringify({ files: [] }), { status: 200 });
    }
    return new Response(JSON.stringify({ id: "folder-1", name: "BudgetNest" }), { status: 200 });
  }) as typeof fetch;
  try {
    const folder = await getOrCreatePortableBackupFolder("token");
    assert.deepEqual(folder, { id: "folder-1", name: "BudgetNest" });
    assert.equal(calls.length, 2);
    assert.equal(calls[1].init?.method, "POST");
    assert.match(String(calls[1].init?.body), /application\/vnd\.google-apps\.folder/);
    assert.ok(!calls[0].url.includes("appDataFolder"));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("backup listing is scoped to the app-created BudgetNest folder", async () => {
  const originalFetch = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (url.includes("/files?") && url.includes("mimeType")) {
      return new Response(JSON.stringify({ files: [{ id: "folder-2", name: "BudgetNest" }] }), { status: 200 });
    }
    return new Response(JSON.stringify({ files: [
      { id: "backup-1", name: "budgetnest-backup-2026-12-03.json" },
      { id: "other", name: "notes.txt" },
    ] }), { status: 200 });
  }) as typeof fetch;
  try {
    const result = await listPortableBudgetNestBackups("token");
    assert.equal(result.folder.id, "folder-2");
    assert.deepEqual(result.files.map(file => file.id), ["backup-1"]);
    assert.ok(new URL(calls[1]).searchParams.get("q")?.includes("'folder-2' in parents"));
    assert.ok(!calls.some(url => url.includes("appDataFolder")));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("upload creates a dated JSON backup in the user's visible folder", async () => {
  const originalFetch = globalThis.fetch;
  let request: { url: string; init?: RequestInit } | undefined;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    request = { url: String(input), init };
    return new Response(JSON.stringify({ id: "backup-2", name: "budgetnest-backup-test.json" }), { status: 200 });
  }) as typeof fetch;
  try {
    const uploaded = await uploadPortableBudgetNestBackup("token", { format: "budgetnest.sync-snapshot" }, "folder-3");
    assert.equal(uploaded.id, "backup-2");
    assert.ok(request?.url.includes("uploadType=multipart"));
    assert.match(String(request?.init?.body), /"parents":\["folder-3"\]/);
    assert.match(String(request?.init?.body), /budgetnest-backup-.*\.json/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
