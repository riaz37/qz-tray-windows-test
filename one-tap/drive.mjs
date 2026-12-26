// Real Chrome, started by the start file that the page itself hands out, printing to a pretend printer on Windows.
import { spawn, execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const { SITE, LOGIN, PASSWORD } = process.env;
const OUT = join(process.cwd(), "results"), DOWN = join(homedir(), "Downloads"), PAPER = "C:\\paper\\out.pdf";
const CHROME = ["C:\\Program Files", "C:\\Program Files (x86)"].map((p) => `${p}\\Google\\Chrome\\Application\\chrome.exe`).find(existsSync);
const bn = (n) => String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[d]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true }); mkdirSync(DOWN, { recursive: true });
let failed = 0;
const check = (ok, text) => { console.log(`${ok ? "PASS" : "FAIL"} ${text}`); if (!ok) failed++; };
const ps = (...args) => execFileSync("pwsh", ["-NoProfile", ...args], { encoding: "utf8" });
const shot = (name) => { try { ps("-File", "one-tap/shot.ps1", join(OUT, `${name}.png`)); } catch (e) { console.log("no screenshot", e.message.slice(0, 200)); } };
async function until(what, test, ms = 30_000, every = 100) {
  const end = Date.now() + ms;
  for (;;) {
    const got = await Promise.resolve().then(test).catch(() => null);
    if (got) return got;
    if (Date.now() > end) throw new Error(`Waited too long: ${what}`);
    await sleep(every);
  }
}

let port;
async function run(code) {
  const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const ws = new WebSocket(pages.find((p) => p.type === "page" && p.url.startsWith("http")).webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  const answer = new Promise((ok, no) => { ws.onmessage = (m) => ok(JSON.parse(m.data)); ws.onclose = () => no(new Error("closed")); });
  ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression: code, awaitPromise: true, returnByValue: true, userGesture: true } }));
  const { result } = await answer; ws.close();
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result.value;
}
const button = (text) => `[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "${text}" && !b.disabled)`;
async function send(method, params) {
  const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const ws = new WebSocket(pages.find((p) => p.type === "page" && p.url.startsWith("http")).webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  const answer = new Promise((ok) => { ws.onmessage = ok; }); ws.send(JSON.stringify({ id: 1, method, params })); await answer; ws.close();
}
/** A real mouse press, because Chrome counts those for windows and downloads. */
const press = async (text) => {
  await until(`button ${text}`, () => run(`!!${button(text)}`), 30_000, 50);
  const at = await run(`(()=>{const b=${button(text)};b.scrollIntoView({block:"nearest"});const r=b.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, ...at, button: "left", clickCount: 1 });
};
const front = () => run(`document.querySelector("[data-testid=now-token]")?.textContent ?? ""`);
async function login() {
  await until("login page", () => run(`!!document.querySelector("input[name=password]")`));
  await sleep(1500);
  await run(`document.querySelector("input[name=email]").value=${JSON.stringify(LOGIN)};document.querySelector("input[name=password]").value=${JSON.stringify(PASSWORD)};document.querySelector("form").requestSubmit()`);
  await until("shop screen", front, 45_000);
}
const closeChrome = async () => {
  try { execFileSync("taskkill", ["/IM", "chrome.exe"], { stdio: "ignore" }); } catch {}
  await sleep(3000);
  try { execFileSync("taskkill", ["/F", "/IM", "chrome.exe"], { stdio: "ignore" }); } catch {}
  await sleep(1000);
};
const jobs = (name) => { const text = ps("-File", "one-tap/jobs.ps1"); writeFileSync(join(OUT, `${name}.txt`), text); return text.trim().split(/\r?\n/).filter((l) => l.startsWith("Shop")); };
async function paperOf(name, since) {
  let size = -1;
  await until(`paper ${name}`, () => { if (!existsSync(PAPER)) return false; const s = statSync(PAPER); const same = s.mtimeMs > since && s.size > 0 && s.size === size; size = s.size; return same; }, 60_000, 2000);
  copyFileSync(PAPER, join(OUT, `paper-${name}.pdf`));
}

try {
  console.log("Chrome", ps("-Command", `(Get-Item '${CHROME}').VersionInfo.ProductVersion`).trim());
  // 1. An ordinary Chrome fetches the start file, as the owner would.
  port = 9222;
  spawn(CHROME, [`--remote-debugging-port=${port}`, `--user-data-dir=${join(process.cwd(), "p1")}`, "--no-first-run", "--no-default-browser-check", `${SITE}/shop`], { stdio: "ignore", detached: true }).unref();
  await login();
  await run(`location.href = "/shop/one-tap"`);
  await sleep(3000);
  await press("উইন্ডোজের ফাইল নামান");
  await sleep(6000);
  shot("1-download");
  const found = readdirSync(DOWN); console.log("Downloads:", found.join(", "));
  const plain = found.includes("print-shop.bat");
  console.log(plain ? "INFO Chrome saved the start file without asking" : "INFO Chrome holds the start file back until someone says keep");
  const source = plain ? "print-shop.bat" : found.find((f) => f.endsWith(".crdownload"));
  check(!!source, "the page hands out the start file");
  const bat = readFileSync(join(DOWN, source), "utf8");
  await closeChrome();

  // 2. The file exactly as it is.
  const start = join(process.cwd(), "print-shop.bat");
  writeFileSync(start, bat);
  spawn("cmd.exe", ["/c", start], { stdio: "ignore", detached: true }).unref();
  await sleep(12_000);
  const line = ps("-Command", "(Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\").CommandLine | Where-Object { $_ -notmatch '--type=' }");
  check(line.includes("--kiosk-printing") && line.includes("PrintShop"), "the unchanged start file opens Chrome with one-tap printing");
  shot("2-started");
  await closeChrome();

  // 3. The same file with one more option, so that this script can press the buttons.
  port = 9333;
  const driven = join(process.cwd(), "driven.bat");
  writeFileSync(driven, bat.replace("--kiosk-printing", `--kiosk-printing --remote-debugging-port=${port}`));
  spawn("cmd.exe", ["/c", driven], { stdio: "ignore", detached: true }).unref();
  await login();
  await sleep(2000);
  console.log("INFO page has focus:", await run("document.hasFocus()"));
  shot("3-shop");

  // 4. Three jobs in peace.
  for (const n of [1, 2, 3]) {
    await until(`job ${n} in front`, async () => (await front()) === bn(n));
    const since = Date.now();
    await press("প্রিন্ট করুন");
    try { await until(`job ${n} finished`, async () => (await front()) !== bn(n), 40_000); check(true, `job ${n}: one press, finished by itself after ${Date.now() - since} ms`); }
    catch { shot(`4-stuck-${n}`); writeFileSync(join(OUT, `stuck-${n}.txt`), await run("document.body.innerText")); check(false, `job ${n} did not finish by itself`); await press("প্রিন্ট হয়েছে"); }
    try { await paperOf(n, since); check(true, `job ${n}: paper came out`); } catch (e) { check(false, `job ${n}: ${e.message}`); }
  }
  jobs("jobs-peace").forEach((l) => console.log("  ", l));

  // 5. Three jobs as fast as the screen allows.
  const before = jobs("jobs-before").length;
  for (const n of [4, 5, 6]) {
    await until(`job ${n} in front`, async () => (await front()) === bn(n), 60_000, 30);
    await press("প্রিন্ট করুন");
  }
  await until("rush finished", async () => (await front()) === bn(7), 60_000);
  shot("5-rush");
  await sleep(25_000);
  const papers = jobs("paper-size"); check(papers.every((l) => l.includes("paper=9")), "every job is A4");
  const rush = jobs("jobs-rush"); rush.forEach((l) => console.log("  ", l));
  check(rush.length - before === 3, `rush: ${rush.length - before} of 3 jobs reached the printer`);

  // 6. Colour and Word are saved, never printed.
  await press("রঙিন ফাইল নামান"); await sleep(5000); await press("প্রিন্ট হয়েছে");
  await until("job 8 in front", async () => (await front()) === bn(8));
  await press("ওয়ার্ডে খুলুন"); await sleep(5000); shot("6-word"); await press("প্রিন্ট হয়েছে"); await sleep(3000);
  const saved = readdirSync(DOWN); console.log("Downloads:", saved.join(", "));
  for (const f of ["7-color.pdf", "8-cv.docx"]) { check(saved.includes(f), `${f} was saved`); if (saved.includes(f)) copyFileSync(join(DOWN, f), join(OUT, f)); }
  check(jobs("jobs-end").length === rush.length, "colour and Word did not go to the printer");
  shot("7-end");
} catch (error) {
  check(false, error.message);
  shot("error");
  try { writeFileSync(join(OUT, "error.txt"), await run("document.body.innerText")); } catch {}
}
await closeChrome();
console.log(failed ? `${failed} checks failed` : "All checks passed");
process.exit(failed ? 1 : 0);
