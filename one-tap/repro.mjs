// Why are prints lost when asked for quickly, and why Letter? The same way of printing as the shop page, on a bare page.
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { join } from "node:path";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (...a) => execFileSync("pwsh", ["-NoProfile", ...a], { encoding: "utf8" }).trim();
function pdf(pages) { // A4, one line of text on each page.
  const objs = ["<</Type/Catalog/Pages 2 0 R>>", `<</Type/Pages/Count ${pages}/Kids[${Array.from({ length: pages }, (_, i) => `${4 + i * 2} 0 R`).join(" ")}]>>`, "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"];
  for (let i = 0; i < pages; i++) { const s = `BT /F1 40 Tf 60 700 Td (page ${i + 1}) Tj ET`; objs.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 3 0 R>>>>/Contents ${5 + i * 2} 0 R>>`, `<</Length ${s.length}>>stream\n${s}\nendstream`); }
  let out = "%PDF-1.4\n"; const at = objs.map((o, i) => { const p = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; });
  const x = out.length; return out + `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("")}trailer<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`;
}
const page = `<!doctype html><title>x</title><h1>test</h1><script>
const log=[]; let t0=0; for(const e of ["blur","focus"]) addEventListener(e,()=>log.push(e+"@"+Math.round(performance.now()-t0)));
let frame; const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
async function one(name,pages,{keep,wait}){
  const blob=new Blob([await (await fetch("/pdf?"+pages)).arrayBuffer()],{type:"application/pdf"});
  if(frame&&!keep){URL.revokeObjectURL(frame.src);frame.remove();}
  document.title=name; const f=document.createElement("iframe"); frame=f;
  f.style.cssText="position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0"; f.src=URL.createObjectURL(blob);
  await new Promise(r=>{f.onload=r;document.body.append(f)});
  t0=performance.now(); log.push(name);
  const taken=new Promise(done=>{const timer=setTimeout(()=>done(false),15000);addEventListener("blur",()=>{clearTimeout(timer);addEventListener("focus",()=>done(true),{once:true})},{once:true})});
  f.contentWindow.print(); log.push("returned@"+Math.round(performance.now()-t0)); const ok=await taken; if(!ok)log.push("NOT SEEN"); await sleep(wait);
}
async function go(tag,sizes,o){log.length=0;for(const [i,n] of sizes.entries())await one(tag+"-"+(i+1),n,o);return log.join(" ")}
</script>`;
createServer((q, r) => { if (q.url.startsWith("/pdf")) { r.setHeader("content-type", "application/pdf"); r.end(pdf(Number(q.url.split("?")[1])), "latin1"); } else { r.setHeader("content-type", "text/html"); r.end(page); } }).listen(8123);
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
let n = 0, port;
async function open() {
  port = 9400 + n; const c = spawn(CHROME, ["--kiosk-printing", `--remote-debugging-port=${port}`, `--user-data-dir=${join(process.cwd(), `r${n++}`)}`, "--no-first-run", "--no-default-browser-check", "http://localhost:8123/"], { stdio: "ignore" });
  for (let i = 0; i < 100; i++) { try { if (await run("typeof go === 'function' && document.hasFocus()")) break; } catch {} await sleep(200); }
  await sleep(1000); return async () => { c.kill(); await sleep(1500); };
}
async function run(code) {
  const p = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === "page" && x.url.startsWith("http"));
  const ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  const a = new Promise((ok) => { ws.onmessage = (m) => ok(JSON.parse(m.data)); });
  ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression: code, awaitPromise: true, returnByValue: true, userGesture: true } }));
  const { result } = await a; ws.close(); return result.result.value;
}
const list = () => ps("-File", "one-tap/jobs.ps1").split(/\r?\n/).filter((l) => l.startsWith("Shop"));
const setups = [
  ["now-small", [2, 2, 2], { keep: false, wait: 0 }], ["now-big", [60, 2, 1], { keep: false, wait: 0 }],
  ["keep-small", [2, 2, 2], { keep: true, wait: 0 }], ["keep-big", [60, 2, 1], { keep: true, wait: 0 }],
  ["wait2-big", [60, 2, 1], { keep: false, wait: 2000 }], ["wait5-big", [60, 2, 1], { keep: false, wait: 5000 }],
];
for (const [tag, sizes, o] of setups) {
  const close = await open();
  console.log("==", tag, sizes.join("+"), "|", await run(`go("${tag}",${JSON.stringify(sizes)},${JSON.stringify(o)})`));
  await sleep(6000);
  const got = list().filter((l) => l.includes(`| ${tag}-`)); console.log(`   reached the printer: ${got.length} of ${sizes.length}`); got.forEach((l) => console.log("     ", l.slice(0, 150)));
  await close();
}
// Paper: what each printer says its default is, and what Chrome's job carries.
for (const p of ["Shop BW", "Shop PCL"]) {
  console.log("== paper", p, "| Windows setting:", ps("-Command", `(Get-PrintConfiguration '${p}').PaperSize; Add-Type -AssemblyName System.Drawing; $s=New-Object System.Drawing.Printing.PrinterSettings; $s.PrinterName='${p}'; $s.DefaultPageSettings.PaperSize.ToString()`).replace(/\r?\n/g, " / "));
  ps("-Command", `(New-Object -ComObject WScript.Network).SetDefaultPrinter('${p}')`);
  const close = await open(); const tag = `paper-${p.slice(5)}`;
  await run(`go("${tag}",[1],{keep:false,wait:3000})`); await sleep(4000);
  list().filter((l) => l.includes(tag)).forEach((l) => console.log("     ", l)); await close();
}
process.exit(0);
