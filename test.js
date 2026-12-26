const fs = require("fs"), crypto = require("crypto"), { execFileSync } = require("child_process");
const qz = require("qz-tray");
qz.api.setWebSocketType(require("ws"));
const signed = process.argv[2] === "signed";
qz.security.setCertificatePromise((ok) => (signed ? ok(fs.readFileSync("site.crt", "utf8")) : ok()));
qz.security.setSignatureAlgorithm("SHA512");
qz.security.setSignaturePromise((text) => (ok) => (signed ? ok(crypto.sign("sha512", Buffer.from(text), fs.readFileSync("site.key")).toString("base64")) : ok()));
const limit = (p, s) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(`no answer in ${s}s (warning window?)`)), s * 1000))]);
const pdf = () => { const o = ["<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R 4 0 R]/Count 2>>", ...[5, 6].map((c) => `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents ${c} 0 R>>`), ...["1 0 0 rg 100 100 300 300 re f", "0 0 1 rg 100 400 300 300 re f"].map((s) => `<</Length ${s.length}>>\nstream\n${s}\nendstream`)];
  let b = "%PDF-1.4\n"; const at = o.map((x, i) => { const p = b.length; b += `${i + 1} 0 obj\n${x}\nendobj\n`; return p; }); const x = b.length;
  return Buffer.from(b + `xref\n0 7\n0000000000 65535 f \n${at.map((p) => String(p).padStart(10, "0") + " 00000 n \n").join("")}trailer<</Size 7/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`).toString("base64"); };
(async () => {
  await limit(qz.websocket.connect({ host: "localhost", usingSecure: false, retries: 5, delay: 1 }), signed ? 25 : 8);
  console.log("connected", await limit(qz.api.getVersion(), 5));
  try { console.log("printers", JSON.stringify(await limit(qz.printers.find(), 10))); } catch (e) { console.log(signed ? "FAIL" : "EXPECTED", "printers:", e.message); }
  if (signed) for (const [printer, name, o] of [
    ["Shop BW", "bw-3copies-1side", { copies: 3, colorType: "grayscale", duplex: false }],
    ["Shop BW", "bw-2sides", { copies: 1, colorType: "grayscale", duplex: "duplex" }],
    ["Shop Colour", "colour-2copies", { copies: 2, colorType: "color", duplex: false }]]) {
    const t = Date.now();
    try { await limit(qz.print(qz.configs.create(printer, { ...o, size: { width: 210, height: 297 }, units: "mm", jobName: name }), [{ type: "pixel", format: "pdf", flavor: "base64", data: pdf() }]), 25); console.log("sent", name, Date.now() - t, "ms"); } catch (e) { console.log("FAIL", name, e.message); }
  }
  process.exit(0);
})().catch((e) => { console.log("FAIL", e.message); process.exit(1); });
