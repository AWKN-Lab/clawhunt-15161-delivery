
import assert from "node:assert";
import fs from "node:fs";
import { VERSION, CONFIG, PATTERNS, ENEMY_TYPES, CORE_FORMS, levelSpec, carrierTimes, coreForm, clearTimeRatio, createGame, start, collect, hit, tick, settlement, levelTarget,
  RULES, simulateNoShoot, countVisible, carrierTimeoutAction, coreExpiredAction }
  from "../solution/src/logic.mjs";

// flow：开始、推进、失败与重试
{
  const g = createGame(); assert.equal(g.status, "ready");
  start(g); assert.equal(g.status, "playing");
  tick(g, 1); assert.ok(g.timeLeft < CONFIG.seconds);
  hit(g); assert.equal(g.lives, CONFIG.lives - 1);
  console.log("PASS flow");
}
// count：关卡与目标物计数复算
{
  assert.equal(CONFIG.dist.length, CONFIG.levels);
  assert.equal(CONFIG.dist.reduce((a, b) => a + b, 0), CONFIG.targets);
  const g = start(createGame());
  assert.equal(levelTarget(g), CONFIG.dist[0]);
  // 弹幕整改硬指标：图案/敌机/星核形态/峰值/通关比值
  assert.ok(PATTERNS.length >= 3, "弹幕图案至少3种");
  assert.ok(new Set(ENEMY_TYPES.map(e => e.id)).size >= 3, "敌机至少3种");
  assert.ok(ENEMY_TYPES.some(e => e.id === "elite") && ENEMY_TYPES.some(e => e.id === "boss"));
  assert.ok(new Set(CORE_FORMS.map(f => f.id)).size >= 3, "星核形态区分");
  assert.notEqual(coreForm(0).id, coreForm(1).id);
  assert.ok(levelSpec(2).peakEbullets >= 40, "第2关峰值>=40");
  assert.ok(levelSpec(4).peakEbullets >= 80, "第4关峰值>=80");
  const minTotal = CONFIG.minLevelSeconds.reduce((a, b) => a + b, 0);
  assert.ok(clearTimeRatio(minTotal) >= 0.5, "时限通关比值>=0.5");
  for (let lv = 1; lv <= CONFIG.levels; lv++) {
    const times = carrierTimes(lv);
    assert.equal(times.length, CONFIG.dist[lv - 1]);
    assert.ok(times[times.length - 1] >= CONFIG.minLevelSeconds[lv - 1] - 3);
  }
  console.log("PASS count");
}
// boundary：时限耗尽与生命归零边界
{
  const g = start(createGame()); tick(g, CONFIG.seconds + 1);
  assert.equal(g.status, "lost"); assert.equal(g.failReason, "时限耗尽");
  const h = start(createGame());
  for (let i = 0; i < CONFIG.lives; i++) { h.invuln = 0; hit(h); }
  assert.equal(h.status, "lost"); assert.equal(h.lives, 0);
  console.log("PASS boundary");
}
// completion：全收集通关与结算数字
{
  const g = start(createGame());
  for (let i = 0; i < CONFIG.targets; i++) collect(g);
  assert.equal(g.status, "won");
  const s = settlement(g);
  assert.equal(s.collected, CONFIG.targets); assert.equal(s.lives, CONFIG.lives);
  console.log("PASS completion");
}

// noshoot：不射击不能通关（载体超时撤退不投放、星核不追踪、撞击不掉核）
{
  assert.equal(RULES.carrierAutoDrop, false);
  assert.equal(RULES.coreHoming, false);
  assert.equal(carrierTimeoutAction(), "retreat-no-core-respawn");
  assert.equal(coreExpiredAction(), "vanish-carrier-respawn");
  const sim = simulateNoShoot(CONFIG.seconds);
  assert.equal(sim.coresDropped, 0); assert.equal(sim.collected, 0);
  assert.notEqual(sim.status, "won"); assert.ok(sim.carriersRetreated >= 3);
  const bundle = fs.readFileSync(new URL("../solution/src/bundle.js", import.meta.url), "utf8");
  assert.ok(!bundle.includes("超时自动投放"), "载体不得超时自动投放");
  assert.ok(!bundle.includes("demo"), "不得留 demo 后门");
  assert.ok(bundle.includes("respawnQueue"), "载体撤退后多槽队列重新出场");
  assert.ok(bundle.includes("carrierRoom()"), "载体同屏封顶到本关剩余配额");
  assert.ok(bundle.includes('"lifetime-11s"'), "星核11秒寿命消失路径");
  assert.ok(bundle.includes("maxCarriersOnScreen"), "载体同屏峰值记账");
  assert.ok(bundle.includes("countVisible(this.ebullets"), "峰值只数可见弹");
  console.log("PASS noshoot");
}
// retry：通关/失败后 start 干净重置
{
  const g = start(createGame());
  for (let i = 0; i < CONFIG.targets; i++) collect(g);
  assert.equal(g.status, "won");
  start(g);
  assert.equal(g.status, "playing"); assert.equal(g.collected, 0);
  assert.equal(g.level, 1); assert.equal(g.lives, CONFIG.lives);
  assert.equal(g.elapsed, 0); assert.equal(g.shield, 0);
  const h = start(createGame()); tick(h, CONFIG.seconds + 1);
  assert.equal(h.status, "lost"); start(h);
  assert.equal(h.status, "playing"); assert.equal(h.collected, 0);
  console.log("PASS retry");
}
// visible：敌弹峰值口径只算场内
{
  const bs = [{x:10,y:10},{x:480,y:640},{x:-5,y:100},{x:500,y:100},{x:100,y:-1},{x:100,y:641}];
  assert.equal(countVisible(bs, 480, 640), 2);
  console.log("PASS visible");
}


// visual：切关横幅自适应、画布贴合、弹种分形分色、Boss/精英避让、护盾计数
{
  const bundle = fs.readFileSync(new URL("../solution/src/bundle.js", import.meta.url), "utf8");
  for (const k of ["ebFan", "ebRing", "ebSpiral", "ebAimed"])
    assert.ok(bundle.includes(k), "弹种纹理 " + k);
  assert.ok(bundle.includes("levelBanner.width > W - 32"), "横幅按实测宽度自适应缩放");
  assert.ok(bundle.includes("Phaser.Scale.FIT"), "画布 FIT 贴合视口无黑边");
  assert.ok(bundle.includes("重叠避让"), "Boss/精英重叠避让");
  assert.ok(bundle.includes("shieldBlocks"), "护盾抵伤计数");
  // 狙击束必触发：精英/Boss 循环首发 aimed 且每轮两次；横幅只标本关弹幕
  assert.ok(bundle.includes('["aimed", "fan", "aimed", "ring", "spiral"]'), "精英狙击首发");
  assert.ok(bundle.includes('["aimed", "fan", "ring", "aimed", "spiral"]'), "Boss狙击首发");
  assert.ok(!levelSpec(2).patterns.includes("aimed"), "第2关横幅不标狙击束");
  assert.ok(levelSpec(3).patterns.includes("aimed"), "第3关起狙击束登场");
  // 环弹细环描边、载体标记环替代大辉光圆、避让覆盖壁垒机对
  assert.ok(bundle.includes("c.lineWidth = 2.2"), "环弹细环");
  assert.ok(bundle.includes("carrierRing"), "载体标记环");
  assert.ok(!bundle.includes('setTint(coreForm(idx).color).setAlpha(0.55)'), "载体无大辉光圆");
  assert.ok(bundle.includes("含壁垒-壁垒、载体-壁垒"), "避让覆盖全部悬停敌机");
  assert.ok(bundle.includes("出生选位避让"), "出生选位避让");
  // 探针证据 P0：撞击载体计数、事件瞬间反馈、护盾清晰描边、环弹散开
  assert.ok(bundle.includes("撞击载体 · 不掉星核"), "撞击载体反馈文案");
  assert.ok(bundle.includes("metrics.carrierShieldHits = (this.metrics.carrierShieldHits || 0) + 1"),
    "撞击载体真实计数 carrierShieldHits");
  assert.ok(bundle.includes("载体撤退 · 未投放星核"), "撤退瞬间反馈");
  assert.ok(bundle.includes("星核消失 · 载体将重出"), "星核消失瞬间反馈");
  assert.ok(bundle.includes("护盾抵伤 · 生命不减"), "护盾抵伤瞬间反馈");
  assert.ok(bundle.includes('"shieldRing"'), "护盾几何描边环");
  assert.ok(bundle.includes("e.retreating = true"), "载体撤退动画状态");
  assert.ok(bundle.includes('pattern === "ring" ? 38'), "环弹大半径出生散开");
  const html = fs.readFileSync(new URL("../solution/index.html", import.meta.url), "utf8");
  assert.ok(html.includes("height:100%"), "页面背景填满视口");
  console.log("PASS visual");
}

// consistency：logic.mjs 与 bundle.js 逻辑段逐字一致（去 export 后全等）+ 版本绑定
{
  const bundle = fs.readFileSync(new URL("../solution/src/bundle.js", import.meta.url), "utf8");
  const logic = fs.readFileSync(new URL("../solution/src/logic.mjs", import.meta.url), "utf8");
  const head = bundle.split("// 星尘防线 Phaser 场景")[0].trim();
  const stripped = logic.replace(/^export /gm, "").trim();
  assert.equal(head, stripped, "logic/bundle 逻辑段漂移：改逻辑须两处同步");
  assert.ok(bundle.includes('const VERSION = "' + VERSION + '"'), "bundle 版本与 logic 一致");
  const env = fs.readFileSync(new URL("../ENV.md", import.meta.url), "utf8");
  assert.ok(env.includes(VERSION), "ENV.md 记录交付版本 " + VERSION);
  assert.ok(bundle.includes("enemyCarrier"), "载体专用敌机造型");
  assert.ok(bundle.includes("smoothStep: false"), "关 delta 平滑，低帧率时钟同速");
  assert.ok(bundle.includes("setDepth(11.5)"), "浮字低于结算面板不压字");
  console.log("PASS consistency");
}
// medium：中等档参数（拾取护盾、载体无盾）
{
  assert.equal(CONFIG.shieldOnCollect, true);
  assert.equal(CONFIG.carrierShield, 0);
  console.log("PASS medium");
}
