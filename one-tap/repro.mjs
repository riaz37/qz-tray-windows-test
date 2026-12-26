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
const clock=()=>new Date().toISOString().slice(17,23);
async function one(name,pages,{again,wait,popup}){
  const blob=new Blob([await (await fetch("/pdf?"+pages)).arrayBuffer()],{type:"application/pdf"}); const url=URL.createObjectURL(blob);
  document.title=name; const began=performance.now(); let seen=false,back,tries=0; const taken=new Promise(r=>back=r);
  if(popup){ // Every print in a window of its own, which then goes behind this one.
    window.name="shop"; const w=open("","_blank","popup,width=420,height=160,left=600,top=560"); if(!w){log.push(name+" NO WINDOW");return}
    w.document.title=name; const f=w.document.createElement("iframe"); f.src=url; await new Promise(r=>{f.onload=r;w.document.body.append(f)});
    w.addEventListener("blur",()=>{seen=true;w.addEventListener("focus",back,{once:true})},{once:true}); f.contentWindow.print();
    const end=performance.now()+15000; while(!seen&&performance.now()<end)await sleep(20);
    if(seen)await Promise.race([taken.then(()=>log.push("back")),sleep(15000)]); w.open("","shop"); await sleep(300);
    w.setTimeout("close()",120000+pages*3000); log.push(name+(seen?" ok ":" NOT SEEN ")+clock()+" shop in front: "+document.hasFocus()); await sleep(wait); return }
  addEventListener("blur",()=>{seen=true;addEventListener("focus",back,{once:true})},{once:true});
  while(!seen&&performance.now()-began<30000){ tries++; const f=document.createElement("iframe"); f.style.cssText="position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0"; f.src=url;
    await new Promise(r=>{f.onload=r;document.body.append(f)}); f.contentWindow.print(); const end=performance.now()+again; while(!seen&&performance.now()<end)await sleep(20); if(!seen)f.remove() }
  if(!seen){log.push(name+" NOT SEEN "+clock());return} await taken; log.push(name+" ok "+tries+"x "+Math.round(performance.now()-began)+"ms "+clock()); await sleep(wait);
}
async function go(tag,sizes,o){log.length=0;for(const [i,n] of sizes.entries())await one(tag+"-"+(i+1),n,o);return log.join(" ")}
</script>`;
createServer((q, r) => { if (q.url.startsWith("/empty")) { r.setHeader("content-type", "text/html"); r.end("<!doctype html><body>"); } else if (q.url.startsWith("/pdf")) { r.setHeader("content-type", "application/pdf"); r.end(pdf(Number(q.url.split("?")[1])), "latin1"); } else { r.setHeader("content-type", "text/html"); r.end(page); } }).listen(8123);
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
let n = 0, port;
async function open() {
  port = 9400 + n; const c = spawn(CHROME, [...(process.env.HOW.startsWith("dialog") ? [] : ["--kiosk-printing"]), `--remote-debugging-port=${port}`, `--user-data-dir=${join(process.cwd(), `r${n++}`)}`, "--no-first-run", "--no-default-browser-check", "http://localhost:8123/"], { stdio: "ignore" });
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
const HOW = process.env.HOW, dialog = HOW.startsWith("dialog");
const how = { again: 20000, wait: 0, popup: HOW.endsWith("popup") };
const setups = dialog ? [["big", [60, 2, 1], how]] : [["small", [2, 1, 3, 4, 5], how], ["big", [60, 2, 1, 3, 4], how], ["huge", [200, 1, 2], how]];
if (dialog) spawn("pwsh", ["-NoProfile", "-Command", "Add-Type -AssemblyName System.Windows.Forms; Start-Sleep 3; while($true){ Start-Sleep 3; [System.Windows.Forms.SendKeys]::SendWait('{ENTER}') }"], { stdio: "ignore" });
for (const [tag, sizes, o] of setups) {
  const close = await open();
  console.log("==", tag, sizes.join("+"), "|", await run(`go("${tag}",${JSON.stringify(sizes)},${JSON.stringify(o)})`));
  await sleep(sizes[0] === 200 ? 45000 : 14000);
  const got = list().filter((l) => l.includes(`| ${tag}-`)); const seen = got.map((l) => Number(l.match(/pages (\d+)/)[1])).sort((a, b) => a - b).join(), want = [...sizes].sort((a, b) => a - b).join(); console.log("   ", seen === want ? "PASS" : `FAIL wanted ${want}, got ${seen}`,`   reached the printer: ${got.length} of ${sizes.length}`); got.forEach((l) => console.log("     ", l.slice(0, 150)));
  await close();
}
console.log("== Windows' own list of finished prints");
console.log(ps("-Command", "Get-WinEvent -LogName Microsoft-Windows-PrintService/Operational -Oldest | Where-Object Id -eq 307 | ForEach-Object { 'Shop ' + $_.TimeCreated.ToUniversalTime().ToString('ss.fff') + ' ' + $_.Properties[1].Value + ' pages ' + $_.Properties[7].Value }"));
process.exit(0);
