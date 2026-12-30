import { spawn } from "node:child_process";
import fs from "node:fs";
export const sleep = ms => new Promise(r=>setTimeout(r,ms));
export async function launch(port=9333){
  const chrome = process.env.CHROME || "/home/hatch/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome";
  const proc = spawn(chrome, ["--headless=new","--no-sandbox","--disable-gpu","--disable-frame-rate-limit",
    "--disable-gpu-vsync","--run-all-compositor-stages-before-draw",`--remote-debugging-port=${port}`,
    `--user-data-dir=/tmp/e2e/profile-${port}`,"--disable-background-timer-throttling","--disable-backgrounding-occluded-windows","--disable-renderer-backgrounding","--window-size=560,760","about:blank"], {stdio:"ignore"});
  for(let i=0;i<50;i++){ try{ await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); break;}catch{ await sleep(200);} }
  return {proc, port};
}
export class Page {
  constructor(ws){ this.ws=ws; this.id=0; this.pending=new Map(); this.exceptions=[];
    ws.onmessage = e=>{ const m=JSON.parse(e.data);
      if(m.method==="Runtime.exceptionThrown") this.exceptions.push(JSON.stringify(m.params).slice(0,300));
      if(m.id&&this.pending.has(m.id)){const p=this.pending.get(m.id);this.pending.delete(m.id); m.error?p.rej(new Error(JSON.stringify(m.error))):p.res(m.result);} };
  }
  static async connect(url){ const ws=new WebSocket(url); await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=rej;}); return new Page(ws); }
  send(method,params={}){ const id=++this.id; this.ws.send(JSON.stringify({id,method,params}));
    return new Promise((res,rej)=>this.pending.set(id,{res,rej})); }
  async eval(expr){ const r=await this.send("Runtime.evaluate",{expression:expr,returnByValue:true,awaitPromise:true});
    if(r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0,500));
    return r.result.value; }
  async shot(path){ const r=await this.send("Page.captureScreenshot",{format:"png"});
    fs.writeFileSync(path, Buffer.from(r.data,"base64")); }
  async key(k,code,vk){ await this.keyDown(k,code,vk); await sleep(60); await this.keyUp(k,code,vk); }
  async keyDown(k,code,vk){ await this.send("Input.dispatchKeyEvent",{type:"keyDown",key:k,code,windowsVirtualKeyCode:vk}); }
  async keyUp(k,code,vk){ await this.send("Input.dispatchKeyEvent",{type:"keyUp",key:k,code,windowsVirtualKeyCode:vk}); }
  async mouse(type,x,y,buttons=0){ await this.send("Input.dispatchMouseEvent",{type,x,y,button:"left",buttons,clickCount:type==="mousePressed"?1:0}); }
}
export async function newPage(port,url){
  const t = await (await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`,{method:"PUT"})).json();
  const page = await Page.connect(t.webSocketDebuggerUrl);
  await page.send("Page.enable"); await page.send("Runtime.enable");
  await page.send("Emulation.setDeviceMetricsOverride",{width:560,height:760,deviceScaleFactor:1,mobile:false});
  for(let i=0;i<60;i++){ if(await page.eval("!!document.querySelector('canvas')||document.querySelector('[data-testid]')")) break; await sleep(500); }
  await sleep(800); return page;
}
