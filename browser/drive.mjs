// Real Chrome on Windows, an https page, and QZ Tray on the same PC. Does Chrome ask, refuse, or let it through? Then: does a signed job print?
import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, copyFileSync } from "node:fs";
import { join } from "node:path";
const SITE = process.env.SITE || "https://example.com/";
const OUT = join(process.cwd(), "results"); mkdirSync(OUT, { recursive: true });
const CHROME = ["C:\\Program Files", "C:\\Program Files (x86)"].map((p) => `${p}\\Google\\Chrome\\Application\\chrome.exe`).find(existsSync);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (...a) => execFileSync("pwsh", ["-NoProfile", ...a], { encoding: "utf8" }).trim();
const shot = (n) => { try { ps("-File", "one-tap/shot.ps1", join(OUT, `${n}.png`)); } catch (e) { console.log("no screenshot", e.message.slice(0, 200)); } };
const port = 9222;
async function run(expression) {
  const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const ws = new WebSocket(pages.find((p) => p.type === "page" && p.url.startsWith("https")).webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  const answer = new Promise((ok) => { ws.onmessage = (m) => ok(JSON.parse(m.data)); });
  ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true, userGesture: true } }));
  const got = await answer; ws.close();
  if (got.result?.exceptionDetails) throw new Error(JSON.stringify(got.result.exceptionDetails).slice(0, 600));
  return got.result?.result?.value;
}
const states = () => run(`Promise.all(["local-network-access","local-network","loopback-network"].map(async n=>{try{return n+"="+(await navigator.permissions.query({name:n})).state}catch(e){return n+": "+e.name}})).then(a=>a.join(", "))`);
const lib = readFileSync("node_modules/qz-tray/qz-tray.js", "utf8");
const site = readFileSync("site.crt", "utf8"), key = readFileSync("site.key", "utf8").replace(/-----[^-]+-----|\s/g, "");
const objs = ["<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>", "<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R>>", ...["1 0 0 rg 100 100 300 300 re f"].map((s) => `<</Length ${s.length}>>\nstream\n${s}\nendstream`)];
let pdf = "%PDF-1.4\n"; const at = objs.map((x, i) => { const p = pdf.length; pdf += `${i + 1} 0 obj\n${x}\nendobj\n`; return p; }); const x = pdf.length;
pdf += `xref\n0 5\n0000000000 65535 f \n${at.map((p) => String(p).padStart(10, "0") + " 00000 n \n").join("")}trailer<</Size 5/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`;
const b64 = Buffer.from(pdf).toString("base64");

console.log("Chrome", ps("-Command", `(Get-Item '${CHROME}').VersionInfo.ProductVersion`));
spawn(CHROME, [`--remote-debugging-port=${port}`, `--user-data-dir=${join(process.cwd(), "profile")}`, "--no-first-run", "--no-default-browser-check", SITE], { stdio: "ignore", detached: true }).unref();
await sleep(10_000);
console.log("page", await run("location.href + ' secure=' + isSecureContext"));
console.log("permissions before:", await states());
await run(lib + `;window.qz=window.qz||qz;0`);
await run(`(()=>{ const pem=${JSON.stringify(site)}, k=Uint8Array.from(atob(${JSON.stringify(key)}),c=>c.charCodeAt(0));
  qz.security.setCertificatePromise(ok=>ok(pem)); qz.security.setSignatureAlgorithm("SHA512");
  const imported=crypto.subtle.importKey("pkcs8",k,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-512"},false,["sign"]);
  qz.security.setSignaturePromise(t=>(ok,no)=>imported.then(i=>crypto.subtle.sign("RSASSA-PKCS1-v1_5",i,new TextEncoder().encode(t))).then(s=>ok(btoa(String.fromCharCode(...new Uint8Array(s))))).catch(no));
  window.said="waiting"; const t=performance.now(); qz.websocket.connect({retries:0}).then(()=>said="connected after "+Math.round(performance.now()-t)+"ms",e=>said="refused after "+Math.round(performance.now()-t)+"ms: "+e.message); return 0 })()`);
await sleep(6000);
console.log("without touching anything:", await run("said"), "|", await states());
shot("1-after-connect");
if ((await run("said")) === "waiting" && !process.env.POLICY) {
  // The keyboard reaches the question the way a person would: Alt+Shift+A goes to Chrome's own bubbles, else click where Allow is.
  console.log("WINDOWS", ps("-File", "browser/allow.ps1"));
  await sleep(4000); shot("2-after-allow");
  console.log("after Allow:", await run("said"), "|", await states());
}
if ((await run("said")).startsWith("connected")) {
  console.log("printers:", JSON.stringify(await run(`qz.printers.find()`)));
  for (const [printer, colorType] of [["Shop BW", "grayscale"], ["Shop Colour", "color"]])
    console.log("print", printer, await run(`(()=>{const t=performance.now();return Promise.race([qz.print(qz.configs.create(${JSON.stringify(printer)},{colorType:"${colorType}",copies:1,size:{width:210,height:297},units:"mm",jobName:"browser-${colorType}"}),[{type:"pixel",format:"pdf",flavor:"base64",data:"${b64}"}]).then(()=>"sent in "+Math.round(performance.now()-t)+"ms"),new Promise(r=>setTimeout(()=>r("NO ANSWER in 25s"),25000))]).catch(e=>"FAIL "+e.message)})()`));
  await sleep(4000); shot("3-printed");
  console.log(ps("-File", "one-tap/jobs.ps1"));
  // The next day: does Chrome ask again?
  await run("location.reload()"); await sleep(4000); console.log("after a reload:", await states());
  for (const f of ["out", "colour"]) if (existsSync(`C:\\paper\\${f}.pdf`)) copyFileSync(`C:\\paper\\${f}.pdf`, join(OUT, `${f}.pdf`));
}
console.log("memory", ps("-Command", "Get-Process qz-tray*,java* -ErrorAction SilentlyContinue | ForEach-Object { \"$($_.Name) $([int]($_.WorkingSet64/1MB)) MB\" }"));
process.exit(0);
