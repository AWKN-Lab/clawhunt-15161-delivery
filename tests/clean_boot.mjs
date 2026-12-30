// 干净环境启动验证：把交付包复制到全新临时目录（模拟解包），
// 按 ENV.md 命令跑逻辑测试，并用无头 Chromium 打开 starter 与 solution，
// 记录状态与截图到 evidence/干净环境启动记录.md。退出码非 0 表示未通过。
import { launch, newPage, sleep } from "./cdp.mjs";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

const base = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cleanboot-15161-"));
const dest = path.join(tmp, "15161");
fs.cpSync(base, dest, { recursive: true,
  filter: src => !src.includes("_archive") && !src.includes("/evidence/shot-") });
const lines = [];
const say = s => { lines.push(s); console.log(s); };
say("# 干净环境启动记录 #15161《星尘防线》");
say("");
say(`- 解包目录：全新临时目录 ${dest}（复制交付包，排除旧批归档与截图）`);
const bundleSha = crypto.createHash("sha256")
  .update(fs.readFileSync(path.join(dest, "solution/src/bundle.js"))).digest("hex");
say(`- bundleSha256：${bundleSha}`);
let ok = true;
try {
  const out = execFileSync("node", ["tests/run_tests.mjs"], { cwd: dest, encoding: "utf8" });
  say(`- 逻辑测试（node tests/run_tests.mjs）：退出码 0，输出 ${out.trim().split("\n").join(" / ")}`);
} catch (e) {
  ok = false;
  say(`- 逻辑测试失败：退出码 ${e.status}，输出 ${String(e.stdout || e.message).slice(0, 400)}`);
}
const port = +(process.argv[2] || 9411);
const { proc } = await launch(port);
try {
  const starter = await newPage(port, `file://${dest}/starter/index.html`);
  await sleep(600);
  const starterState = await starter.eval(
    "(()=>({canvas:!!document.querySelector('canvas'),title:document.title}))()");
  say(`- starter/index.html：canvas=${starterState.canvas}，页面异常 ${starter.exceptions.length} 条`);
  if (!starterState.canvas || starter.exceptions.length) ok = false;
  const sol = await newPage(port, `file://${dest}/solution/index.html`);
  await sleep(600);
  const solState = await sol.eval(`(()=>{const s=window.__game.scene.scenes[0];
    return {status:s.g.status,level:s.g.level,lives:s.g.lives,timeLeft:s.g.timeLeft,hud:s.hud.text};})()`);
  say(`- solution/index.html：status=${solState.status} level=${solState.level} lives=${solState.lives} timeLeft=${solState.timeLeft}，HUD「${solState.hud}」，页面异常 ${sol.exceptions.length} 条`);
  if (solState.status !== "ready" || solState.lives !== 3 || solState.timeLeft !== 120
      || sol.exceptions.length) ok = false;
  await sol.shot(`${base}/evidence/shot-clean-boot.png`);
  say("- 干净环境 solution 首屏截图：evidence/shot-clean-boot.png");
} finally { proc.kill(); }
say(`- 结论：${ok ? "干净环境按 ENV 命令可启动、逻辑测试全过、无页面异常" : "未通过，见上"}`);
fs.writeFileSync(`${base}/evidence/干净环境启动记录.md`, lines.join("\n") + "\n");
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(ok ? 0 : 1);
