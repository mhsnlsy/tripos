// Preview branch only: serves the built site with a sample collection and photographs it at phone sizes over CDP.
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { spawn } from "node:child_process";
const [out, tag] = process.argv.slice(2);
const src = fs.readFileSync(new URL("./sample.ts", import.meta.url), "utf8").replace(/^export const onRequestGet[\s\S]*$/m, "").replace(/: (string \| null|string|number)/g, "");
const sample = new Function(src + ";return sample")();
const types = { html: "text/html", js: "text/javascript", css: "text/css", png: "image/png", svg: "image/svg+xml", woff2: "font/woff2", webmanifest: "application/json" };
http.createServer((q, r) => {
  const p = new URL(q.url, "http://x").pathname;
  if (p.startsWith("/v1/shared/")) { r.writeHead(200, { "content-type": "application/json" }); return r.end(JSON.stringify(sample)); }
  const f = [p, p + ".html", p + "/index.html"].map((x) => path.join(out, x)).find((x) => x.startsWith(out) && fs.existsSync(x) && fs.statSync(x).isFile());
  if (!f) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": types[f.split(".").pop()] ?? "application/octet-stream" }); fs.createReadStream(f).pipe(r);
}).listen(4000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
spawn("google-chrome", ["--headless=new", "--remote-debugging-port=9333", "--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--user-data-dir=/tmp/c", "about:blank"], { stdio: "ignore" });
let tab; for (let i = 0; i < 40 && !tab; i++) { await sleep(500); tab = await fetch("http://127.0.0.1:9333/json").then((r) => r.json()).then((l) => l.find((t) => t.type === "page")).catch(() => null); }
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const wait = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { wait.get(m.id)(m.result ?? m.error); wait.delete(m.id); } else if (m.method === "Runtime.exceptionThrown") console.log("EXC", m.params.exceptionDetails.exception?.description); };
const cdp = (method, params = {}) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const js = async (x) => (await cdp("Runtime.evaluate", { expression: x, returnByValue: true, awaitPromise: true })).result?.value;
await cdp("Page.enable"); await cdp("Runtime.enable");
const UA = { iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1", android: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36" };
fs.mkdirSync("shots", { recursive: true });
const snap = async (n) => { const s = await cdp("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(`shots/${tag}-${n}.png`, Buffer.from(s.data, "base64")); };
const tapAt = async (sel) => { const b = await js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`); if (!b) return console.log("missing", sel); const [x, y] = b; await cdp("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] }); await cdp("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); };
for (const [name, w, h, ua, dark] of [["iphone", 390, 760, "iphone"], ["android", 360, 700, "android"], ["dark", 390, 760, "iphone", true], ["desktop", 1280, 800, null]]) {
  await cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: ua ? 2 : 1, mobile: !!ua });
  await cdp("Emulation.setTouchEmulationEnabled", { enabled: !!ua });
  await cdp("Emulation.setUserAgentOverride", { userAgent: ua ? UA[ua] : "Mozilla/5.0 (X11; Linux x86_64) Chrome/140.0.0.0 Safari/537.36" });
  await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }] });
  await cdp("Page.navigate", { url: "http://127.0.0.1:4000/shared?t=sample-guest-map-token-0001" }); await sleep(8000);
  await snap(`${name}-1`);
  console.log(name, await js(`JSON.stringify({title:document.title,overflow:document.documentElement.scrollWidth-innerWidth,pins:document.querySelectorAll('.pin').length,links:[...document.querySelectorAll('.guide-list a')].slice(0,1).map(a=>a.href),small:[...document.querySelectorAll('.guide-list button,.guide-list a')].filter(e=>e.getBoundingClientRect().height<36).length})`));
  if (tag === "new") {
    await tapAt("#p-0 .guide-place"); await sleep(2500); await snap(`${name}-2-tapcard`);
    await js(`document.querySelectorAll('.pin')[9].click()`); await sleep(2500); await snap(`${name}-3-tappin`);
    console.log(name, "after pin", await js(`JSON.stringify({on:document.querySelector('.guide-list li.on')?.id,liTop:document.querySelector('.guide-list li.on')?.getBoundingClientRect().top,mapBottom:document.querySelector('.guide-map').getBoundingClientRect().bottom})`));
    await js(`scrollTo(0,document.body.scrollHeight)`); await sleep(600); await snap(`${name}-4-end`);
  } else { await js(`[...document.querySelectorAll('.segmented button')].find(b=>b.textContent==='Map')?.click()`); await sleep(5000); await snap(`${name}-2-map`); }
}
process.exit(0);
