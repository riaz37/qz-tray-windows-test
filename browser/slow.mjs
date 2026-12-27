// Why does QZ Tray take over 25 seconds when it fetches the file itself? The same message as the live site's, with throwaway keys.
import { createHash, sign } from "node:crypto";
import { readFileSync } from "node:fs";
process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0"; // Only this PC's own QZ Tray, by its own certificate.
const PDF = "https://raw.githubusercontent.com/mozilla/pdf.js/master/test/pdfs/tracemonkey.pdf";
const bytes = Buffer.from(await (await fetch(PDF)).arrayBuffer());
const certificate = readFileSync("site.crt", "utf8"), key = readFileSync("site.key", "utf8");
const ws = new WebSocket("ws://localhost:8182"); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
const waiting = {}; ws.onmessage = (m) => { const a = JSON.parse(m.data); waiting[a.uid]?.(a); };
const tell = (o, ms) => new Promise((r) => { const uid = Math.random().toString(36).slice(2); waiting[uid] = r; ws.send(JSON.stringify({ ...o, uid, position: { x: 1, y: 1 } })); setTimeout(() => r({ silent: true }), ms); });
console.log("hello", JSON.stringify(await tell({ certificate }, 8000)));
const print = async (name, flavor, data, extra = {}) => {
  const m = { call: "print", params: { printer: { name: "Shop BW" }, options: { colorType: "grayscale", copies: 1, jobName: name, size: { width: 210, height: 297 }, units: "mm", scaleContent: true, rasterize: false, ...extra }, data: [{ type: "pixel", format: "pdf", flavor, data }] }, timestamp: Date.now() };
  const signature = sign("sha512", Buffer.from(createHash("sha256").update(JSON.stringify(m)).digest("hex")), key).toString("base64");
  const t = Date.now(); console.log(name, JSON.stringify(await tell({ ...m, signature, signAlgorithm: "SHA512" }, 60000)), Date.now() - t, "ms");
};
await print("inside", "base64", bytes.toString("base64"));
await print("address-1", "file", PDF);
await print("address-2", "file", PDF);
await print("three-copies", "base64", bytes.toString("base64"), { copies: 3 });
process.exit(0);
