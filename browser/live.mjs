// The live site, in real Chrome, with its own signing address and its own root certificate. Nothing is signed here.
import { spawn, execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
const { SITE, LOGIN, PASSWORD } = process.env;
const OUT = join(process.cwd(), "results"); mkdirSync(OUT, { recursive: true });
const CHROME = ["C:\\Program Files", "C:\\Program Files (x86)"].map((p) => `${p}\\Google\\Chrome\\Application\\chrome.exe`).find(existsSync);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (...a) => execFileSync("pwsh", ["-NoProfile", ...a], { encoding: "utf8" }).trim();
const shot = (n) => { try { ps("-File", "one-tap/shot.ps1", join(OUT, `${n}.png`)); } catch { console.log("no screenshot"); } };
let failed = 0; const check = (ok, text) => { console.log(`${ok ? "PASS" : "FAIL"} ${text}`); if (!ok) failed++; };
let port = 9222;
async function run(expression) {
  const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const ws = new WebSocket(pages.find((p) => p.type === "page" && p.url.startsWith("https")).webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  const answer = new Promise((ok) => { ws.onmessage = (m) => ok(JSON.parse(m.data)); });
  ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true, userGesture: true } }));
  const got = await answer; ws.close();
  if (got.result?.exceptionDetails) throw new Error(JSON.stringify(got.result.exceptionDetails).slice(0, 500));
  return got.result?.result?.value;
}
async function until(what, test, ms = 30_000) { const end = Date.now() + ms; for (;;) { const got = await Promise.resolve().then(test).catch(() => null); if (got) return got; if (Date.now() > end) throw new Error(`Waited too long: ${what}`); await sleep(200); } }
const open = (profile) => spawn(CHROME, [`--remote-debugging-port=${port}`, `--user-data-dir=${join(process.cwd(), profile)}`, "--no-first-run", "--no-default-browser-check", `${SITE}/login`], { stdio: "ignore", detached: true }).unref();
const state = () => run(`navigator.permissions.query({name:"loopback-network"}).then(p=>p.state)`);
const HELP = `window.sign=async(b)=>{const a=await fetch("/shop/qz",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(b)});return{redirected:a.redirected,status:a.status,body:(a.headers.get("content-type")||"").includes("json")?await a.json():null}};
window.waiting={};window.tell=(o,ms=20000)=>new Promise(r=>{const uid=Math.random().toString(36).slice(2);waiting[uid]=r;qzws.send(JSON.stringify({...o,uid,position:{x:300,y:300}}));setTimeout(()=>r({silent:true}),ms)});
window.begin=()=>{window.link="waiting";window.qzws=new WebSocket("wss://localhost:8181");qzws.onopen=()=>link="open";qzws.onerror=()=>link="refused";qzws.onmessage=m=>{const a=JSON.parse(m.data);waiting[a.uid]?.(a)}};0`;
try {
  open("profile");
  await until("login page", () => run(`!!document.querySelector("input[name=password]")`)); await sleep(1500);
  await run(HELP);
  const out = await run(`sign({call:"printers.find"})`);
  check(out.redirected && !out.body, "without a login nothing is signed");
  await run(`document.querySelector("input[name=email]").value=${JSON.stringify(LOGIN)};document.querySelector("input[name=password]").value=${JSON.stringify(PASSWORD)};document.querySelector("form").requestSubmit()`);
  await until("shop screen", () => run(`!!document.querySelector("[data-testid=now-token]")`), 45_000);
  await run(HELP);
  console.log("permission before:", await state());
  await run("begin();0"); await sleep(2500); shot("1-question");
  if ((await run("link")) === "waiting") { const said = ps("-File", "browser/allow.ps1"); check(said.includes("pressing Allow"), "Chrome asks once, and Allow is there"); }
  await until("link to QZ Tray", async () => (await run("link")) === "open", 15_000);
  const find = await run(`sign({call:"printers.find"}).then(async s=>{window.certificate=s.body.certificate;const hello=await tell({certificate});const {certificate:_,...m}=s.body;return{hello,answer:await tell(m)}})`);
  check(!find.hello.error && !find.hello.silent, "QZ Tray takes our certificate without a question");
  check(find.answer.result?.includes("Shop BW"), `printers: ${JSON.stringify(find.answer.result ?? find.answer)}`);
  const files = await run(`fetch("/shop/jobs").then(r=>r.json()).then(b=>b.waiting.flatMap(j=>j.files.map(f=>({id:f.id,color:f.color,copies:f.copies}))))`);
  for (const f of files) {
    const answer = await run(`(async()=>{const t=performance.now();const s=await sign({call:"print",printer:${JSON.stringify(f.color ? "Shop Colour" : "Shop BW")},file:${JSON.stringify(f.id)}});if(!s.body?.signature)return{error:"not signed "+s.status};const {certificate:_,...m}=s.body;const a=await tell(m,120000);return{...a,ms:Math.round(performance.now()-t)}})()`);
    check(!answer.error && !answer.silent, `print ${f.color ? "colour" : "grey"} x${f.copies}: ${answer.error ?? (answer.silent ? "no answer" : `taken in ${answer.ms} ms`)}`);
  }
  shot("2-printed"); await sleep(3000);
  const jobs = ps("-File", "one-tap/jobs.ps1"); console.log(jobs);
  check(files.length > 0 && jobs.split("\n").filter((l) => l.startsWith("Shop")).length === files.reduce((sum, f) => sum + f.copies, 0) && !/paper=(?!9 )/.test(jobs), "every copy reached Windows once (QZ Tray sends each as a job of its own), on A4");
  const changed = await run(`sign({call:"printers.find"}).then(s=>{const {certificate:_,...m}=s.body;return tell({...m,call:"printers.detail"},4000)})`);
  shot("3-changed"); check(!changed.result, "a message changed after signing is not carried out");
  for (const f of ["out", "colour"]) if (existsSync(`C:\\paper\\${f}.pdf`)) copyFileSync(`C:\\paper\\${f}.pdf`, join(OUT, `${f}.pdf`));
  // Set-up runs as administrator anyway: can it answer Chrome's question beforehand?
  ps("-Command", `$k='HKLM:\\SOFTWARE\\Policies\\Google\\Chrome\\LoopbackNetworkAllowedForUrls'; New-Item $k -Force | Out-Null; Set-ItemProperty $k -Name 1 -Value '${SITE}'`);
  port = 9333; open("profile2"); await until("second Chrome", () => run(`!!document.querySelector("input[name=password]")`));
  await run(HELP + ";begin();0"); await sleep(3000);
  console.log("INFO with the setting in Windows:", await state(), "| link:", await run("link")); shot("4-policy");
} catch (e) { check(false, e.message); shot("error"); }
console.log(failed ? `${failed} checks failed` : "All checks passed");
process.exit(failed ? 1 : 0);
