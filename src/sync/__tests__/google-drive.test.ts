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
