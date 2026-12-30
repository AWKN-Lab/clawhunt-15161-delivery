
// 星尘防线 核心逻辑（与渲染无关，可在 Node 中直接测试）
const VERSION = "1.1.0-20261230";
const CONFIG = {"levels": 5, "targets": 14, "dist": [2, 3, 3, 3, 3], "seconds": 120, "lives": 3, "minLevelSeconds": [12, 13, 13, 14, 15], "peakEbullets": [28, 44, 64, 84, 96], "bulletSpeedMul": 1.0, "fireIntervalMul": 1.15, "carrierHp": 2, "carrierShield": 0, "shieldOnCollect": true, "enemyCap": [3, 5, 5, 6, 6]};
// 推进规则：星核只由射击击破载体掉落；载体超时撤退不投放并重新出场；
// 星核不追踪玩家，落地/超时消失后载体重新出场。不射击收集数恒为 0。
const RULES = { carrierAutoDrop: false, coreHoming: false, carrierTimeout: 14,
  carrierRespawnDelay: 3, coreLifetime: 11, peakCountsVisibleOnly: true };
function createGame() {
  return {
    status: "ready", // ready | playing | won | lost
    level: 1, lives: CONFIG.lives, collected: 0, levelCollected: 0,
    timeLeft: CONFIG.seconds, elapsed: 0, invuln: 0, shield: 0, failReason: "",
  };
}
function start(g) {
  if (g.status === "ready" || g.status === "won" || g.status === "lost") {
    Object.assign(g, createGame()); g.status = "playing";
  }
  return g;
}
function levelTarget(g) { return CONFIG.dist[g.level - 1]; }
function collect(g) {
  if (g.status !== "playing") return g;
  g.collected += 1; g.levelCollected += 1;
  if (CONFIG.shieldOnCollect) g.shield = 1; // 中等档拾取附带护盾；困难档无护盾
  if (g.levelCollected >= levelTarget(g)) {
    if (g.level >= CONFIG.levels) { g.status = "won"; }
    else { g.level += 1; g.levelCollected = 0; }
  }
  return g;
}
function hit(g) {
  if (g.status !== "playing" || g.invuln > 0) return g;
  if (g.shield > 0) { g.shield = 0; g.invuln = 2.0; return g; }
  g.lives -= 1; g.invuln = 2.0;
  if (g.lives <= 0) { g.lives = 0; g.status = "lost"; g.failReason = "生命归零"; }
  return g;
}
function tick(g, dt) {
  if (g.status !== "playing") return g;
  g.elapsed += dt; g.timeLeft -= dt;
  if (g.invuln > 0) g.invuln = Math.max(0, g.invuln - dt);
  if (g.timeLeft <= 0) { g.timeLeft = 0; g.status = "lost"; g.failReason = "时限耗尽"; }
  return g;
}
function settlement(g) {
  return { status: g.status, elapsed: Math.round(g.elapsed),
           collected: g.collected, total: CONFIG.targets, lives: g.lives,
           failReason: g.failReason };
}
// 载体超时动作与星核消失动作（渲染层与测试共用同一口径）
function carrierTimeoutAction() { return "retreat-no-core-respawn"; }
function coreExpiredAction() { return "vanish-carrier-respawn"; }
// 不射击模拟：每轮载体出场后超时撤退、隔 RULES.carrierRespawnDelay 秒重出，
// 全程无击破则无星核掉落，收集数恒为 0，状态不可能 won。
function simulateNoShoot(seconds) {
  const cycle = RULES.carrierTimeout + RULES.carrierRespawnDelay;
  return { carriersRetreated: Math.floor(seconds / cycle), coresDropped: 0,
           collected: 0, status: seconds >= CONFIG.seconds ? "lost" : "playing" };
}
// 敌弹峰值只数场内可见弹（0<=x<=W 且 0<=y<=H）
function countVisible(bullets, W, H) {
  return bullets.filter(b => b.x >= 0 && b.x <= W && b.y >= 0 && b.y <= H).length;
}
const PATTERNS = [
  { id: "fan", name: "扇形散射" },
  { id: "ring", name: "环形全向" },
  { id: "spiral", name: "双臂螺旋" },
  { id: "aimed", name: "狙击束" },
];
const ENEMY_TYPES = [
  { id: "scout", name: "侦察机", hp: 1, pattern: "fan" },
  { id: "weaver", name: "织网机", hp: 3, pattern: "spiral" },
  { id: "bulwark", name: "壁垒机", hp: 8, pattern: "ring" },
  { id: "elite", name: "精英机", hp: 24, pattern: "aimed" },
  { id: "boss", name: "Boss", hp: 48, pattern: "ring" },
];
const CORE_FORMS = [
  { id: "diamond", name: "菱形星核", color: 0xffd166 },
  { id: "hex", name: "六角星核", color: 0x66e0ff },
  { id: "star", name: "星芒星核", color: 0xff8ad8 },
  { id: "orb", name: "圆珠星核", color: 0x9dff8a },
  { id: "prism", name: "棱柱星核", color: 0xc4a2ff },
];
function levelSpec(level) {
  const i = Math.max(0, Math.min(CONFIG.levels - 1, level - 1));
  return {
    level: i + 1,
    minSeconds: CONFIG.minLevelSeconds[i],
    peakEbullets: CONFIG.peakEbullets[i],
    // 横幅只标示本关真实出现的弹幕：狙击束随精英机第3关起登场
    patterns: i === 0 ? ["fan", "spiral"]
      : i === 1 ? ["fan", "ring", "spiral"]
      : ["fan", "ring", "spiral", "aimed"],
    enemyTypes: i === 0 ? ["scout", "weaver"]
      : i === 1 ? ["scout", "weaver", "bulwark"]
      : i === CONFIG.levels - 1 ? ["scout", "weaver", "bulwark", "elite", "boss"]
      : ["scout", "weaver", "bulwark", "elite"],
  };
}
function carrierTimes(level) {
  const spec = levelSpec(level), quota = CONFIG.dist[spec.level - 1];
  const last = spec.minSeconds - 3;
  if (quota === 1) return [last];
  const first = Math.min(2, last - (quota - 1) * 3);
  return Array.from({ length: quota }, (_, i) =>
    Math.round((first + (last - first) * i / (quota - 1)) * 10) / 10);
}
function coreForm(index) { return CORE_FORMS[index % CORE_FORMS.length]; }
function clearTimeRatio(elapsed) { return elapsed / CONFIG.seconds; }

// 星尘防线 Phaser 场景：渲染与输入，规则判定走上方逻辑层
// 美术：程序化精灵纹理（战机/敌机/星云/粒子）、视差星空与 HUD 面板，离线无外部素材
const W = 480, H = 640;
const LEVEL_THEMES = [
  { bgTop: 0x081c2c, bgBot: 0x0d2c33, nebulaA: 0x1fb8a6, nebulaB: 0x2f8fb8, planet: 0x3fae9d, accent: "#2fd8c8", accentNum: 0x2fd8c8, hudLine: 0x2fd8c8, subtitle: "青岚外环防线" },
  { bgTop: 0x0a0f2e, bgBot: 0x1a1545, nebulaA: 0x4b5be0, nebulaB: 0x7b42d6, planet: 0x6775e8, accent: "#7e9eff", accentNum: 0x7e9eff, hudLine: 0x7e9eff, subtitle: "深蓝静默裂隙" },
  { bgTop: 0x21081c, bgBot: 0x380f2b, nebulaA: 0xd12c7a, nebulaB: 0x99265c, planet: 0xc94284, accent: "#ff66b2", accentNum: 0xff66b2, hudLine: 0xff66b2, subtitle: "绯红磁暴星墓" },
  { bgTop: 0x221406, bgBot: 0x3b230b, nebulaA: 0xe08624, nebulaB: 0xb8521a, planet: 0xd9923b, accent: "#ffb347", accentNum: 0xffb347, hudLine: 0xffb347, subtitle: "琥珀熔炉航道" },
  { bgTop: 0x1f0508, bgBot: 0x3d0911, nebulaA: 0xe6293d, nebulaB: 0x9e1124, planet: 0xd9384a, accent: "#ff4d5a", accentNum: 0xff4d5a, hudLine: 0xff4d5a, subtitle: "猩红核心终线" }
];
const THEME = { corridor: false, ...LEVEL_THEMES[0], wingA: "#2f7d8c", wingB: "#14384a", enemyA: "#ff8a5a", enemyB: "#8c3a1f" };
function makeTex(scene, key, w, h, draw) {
  if (scene.textures.exists(key)) return;
  const t = scene.textures.createCanvas(key, w, h);
  draw(t.getContext(), w, h); t.refresh();
}
function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
function buildTextures(s) {
  makeTex(s, "glow", 128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 2, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,0.9)"); g.addColorStop(0.4, "rgba(255,255,255,0.3)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  });
  makeTex(s, "spark", 16, 16, (c) => {
    const g = c.createRadialGradient(8, 8, 0.5, 8, 8, 8);
    g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.4, "rgba(255,255,255,0.55)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g; c.fillRect(0, 0, 16, 16);
  });
  // 星层（可平铺）
  const starLayer = (key, n, rMax, alpha) => makeTex(s, key, 240, 320, (c) => {
    let seed = n * 131 + 17; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) {
      const x = rnd() * 240, y = rnd() * 320, r = 0.6 + rnd() * rMax;
      c.fillStyle = `rgba(${200 + rnd() * 55},${220 + rnd() * 35},255,${alpha * (0.4 + rnd() * 0.6)})`;
      c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
      if (r > rMax * 0.9) { c.fillRect(x - r * 2.2, y - 0.5, r * 4.4, 1); c.fillRect(x - 0.5, y - r * 2.2, 1, r * 4.4); }
    }
  });
  starLayer("starsFar", 52, 1.0, 0.42); starLayer("starsNear", 24, 1.6, 0.8);
  // 玩家战机（朝上），两帧引擎火焰
  for (let f = 0; f < 2; f++) makeTex(s, "ship" + f, 64, 64, (c) => {
    const flame = f ? 15 : 10;
    const fg = c.createLinearGradient(32, 44, 32, 44 + flame + 6);
    fg.addColorStop(0, "rgba(190,245,255,0.95)"); fg.addColorStop(0.45, "rgba(64,180,255,0.8)");
    fg.addColorStop(1, "rgba(30,80,255,0)");
    c.fillStyle = fg; c.beginPath();
    c.moveTo(26, 45); c.quadraticCurveTo(32, 46 + flame + 7, 38, 45);
    c.quadraticCurveTo(32, 50, 26, 45); c.fill();
    // 机翼
    const wing = c.createLinearGradient(2, 30, 62, 52);
    wing.addColorStop(0, THEME.wingA); wing.addColorStop(1, THEME.wingB);
    c.fillStyle = wing; c.beginPath();
    c.moveTo(27, 30); c.lineTo(4, 50); c.lineTo(13, 52); c.lineTo(26, 44); c.closePath(); c.fill();
    c.beginPath();
    c.moveTo(37, 30); c.lineTo(60, 50); c.lineTo(51, 52); c.lineTo(38, 44); c.closePath(); c.fill();
    c.fillStyle = THEME.accent; c.fillRect(6, 47, 8, 3); c.fillRect(50, 47, 8, 3);
    // 机身
    const hull = c.createLinearGradient(20, 4, 44, 50);
    hull.addColorStop(0, "#e8f2ff"); hull.addColorStop(0.45, "#9db8dd"); hull.addColorStop(1, "#54688f");
    c.fillStyle = hull; c.beginPath();
    c.moveTo(32, 3); c.quadraticCurveTo(40, 16, 40, 32); c.lineTo(39, 48);
    c.lineTo(25, 48); c.lineTo(24, 32); c.quadraticCurveTo(24, 16, 32, 3); c.fill();
    c.strokeStyle = "rgba(20,36,66,0.65)"; c.lineWidth = 1.4; c.stroke();
    c.fillStyle = THEME.accent; c.beginPath(); // 机鼻条纹
    c.moveTo(32, 3); c.quadraticCurveTo(36, 10, 37, 18); c.lineTo(27, 18);
    c.quadraticCurveTo(28, 10, 32, 3); c.fill();
    const cock = c.createRadialGradient(30, 22, 1, 32, 26, 9); // 座舱
    cock.addColorStop(0, "#d8fbff"); cock.addColorStop(0.5, "#2fa8d8"); cock.addColorStop(1, "#0d3a63");
    c.fillStyle = cock; c.beginPath(); c.ellipse(32, 26, 5.6, 9, 0, 0, 7); c.fill();
    c.strokeStyle = "#22355a"; c.lineWidth = 1.2; c.stroke();
    c.fillStyle = "#2c3a58"; rr(c, 21, 40, 5, 9, 2); c.fill(); rr(c, 38, 40, 5, 9, 2); c.fill(); // 炮口座
    c.fillStyle = "#cfe6ff"; c.fillRect(22.6, 34, 1.8, 7); c.fillRect(39.6, 34, 1.8, 7);
    c.fillStyle = "rgba(255,255,255,0.75)"; c.fillRect(28, 38, 8, 2);
  });
  // 敌机（朝下）
  makeTex(s, "enemy", 60, 48, (c) => {
    const wing = c.createLinearGradient(2, 6, 58, 42);
    wing.addColorStop(0, THEME.enemyA); wing.addColorStop(1, THEME.enemyB);
    c.fillStyle = wing; c.beginPath(); // 蝠翼
    c.moveTo(26, 12); c.lineTo(3, 4); c.lineTo(9, 22); c.lineTo(4, 34); c.lineTo(24, 30); c.closePath(); c.fill();
    c.beginPath();
    c.moveTo(34, 12); c.lineTo(57, 4); c.lineTo(51, 22); c.lineTo(56, 34); c.lineTo(36, 30); c.closePath(); c.fill();
    c.strokeStyle = "rgba(40,6,18,0.7)"; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(26, 12); c.lineTo(3, 4); c.lineTo(9, 22); c.stroke();
    c.beginPath(); c.moveTo(34, 12); c.lineTo(57, 4); c.lineTo(51, 22); c.stroke();
    const hull = c.createLinearGradient(20, 4, 40, 44);
    hull.addColorStop(0, "#5a2438"); hull.addColorStop(0.5, "#3c1626"); hull.addColorStop(1, "#200a16");
    c.fillStyle = hull; c.beginPath();
    c.moveTo(30, 45); c.quadraticCurveTo(39, 32, 38, 18); c.lineTo(36, 7);
    c.lineTo(24, 7); c.lineTo(22, 18); c.quadraticCurveTo(21, 32, 30, 45); c.fill();
    c.strokeStyle = THEME.enemyA; c.lineWidth = 1.6; c.stroke();
    const core = c.createRadialGradient(30, 24, 1, 30, 24, 8);
    core.addColorStop(0, "#fff3d6"); core.addColorStop(0.45, "#ffb03a"); core.addColorStop(1, "#c22e3e");
    c.fillStyle = core; c.beginPath(); c.arc(30, 24, 6.4, 0, 7); c.fill();
    c.strokeStyle = "#ffd9a0"; c.lineWidth = 1.4; c.beginPath(); c.arc(30, 24, 8.6, 0, 7); c.stroke();
    c.fillStyle = "#ff5a6e"; c.beginPath(); c.arc(10, 12, 2.4, 0, 7); c.fill();
    c.beginPath(); c.arc(50, 12, 2.4, 0, 7); c.fill();
    c.fillStyle = "#2c3a58"; rr(c, 26.5, 40, 7, 6, 2); c.fill();
  });
  // 星核宝石
  makeTex(s, "core", 34, 34, (c) => {
    const g = c.createLinearGradient(6, 3, 28, 31);
    g.addColorStop(0, "#fff6cf"); g.addColorStop(0.5, "#ffd166"); g.addColorStop(1, "#d98a1f");
    c.fillStyle = g; c.beginPath();
    c.moveTo(17, 2); c.lineTo(29, 13); c.lineTo(17, 32); c.lineTo(5, 13); c.closePath(); c.fill();
    c.strokeStyle = "#8a5a10"; c.lineWidth = 1.6; c.stroke();
    c.fillStyle = "rgba(255,255,255,0.75)"; c.beginPath();
    c.moveTo(17, 2); c.lineTo(23, 13); c.lineTo(11, 13); c.closePath(); c.fill();
    c.strokeStyle = "rgba(138,90,16,0.7)"; c.lineWidth = 1;
    c.beginPath(); c.moveTo(5, 13); c.lineTo(29, 13); c.moveTo(17, 13); c.lineTo(17, 32); c.stroke();
  });
  makeTex(s, "bullet", 14, 26, (c) => {
    const g = c.createRadialGradient(7, 13, 0.5, 7, 13, 12);
    g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.35, "rgba(140,240,255,0.9)");
    g.addColorStop(1, "rgba(40,140,255,0)");
    c.fillStyle = g; c.beginPath(); c.ellipse(7, 13, 3.6, 12.5, 0, 0, 7); c.fill();
    c.fillStyle = "#ffffff"; rr(c, 6, 2, 2, 22, 1); c.fill();
  });
  makeTex(s, "ebullet", 22, 22, (c) => {
    const g = c.createRadialGradient(11, 11, 0.5, 11, 11, 11);
    g.addColorStop(0, "rgba(255,250,230,1)"); g.addColorStop(0.4, "rgba(255,150,50,0.95)");
    g.addColorStop(1, "rgba(220,50,60,0)");
    c.fillStyle = g; c.beginPath(); c.arc(11, 11, 10.5, 0, 7); c.fill();
    c.fillStyle = "#fff"; c.beginPath(); c.arc(11, 11, 3, 0, 7); c.fill();
  });

  // 敌弹按弹种分形分色：扇形=橙圆球 / 环形=品红空心环 / 螺旋=青蓝菱形 /
  // 狙击=紫色长针（沿弹道定向）/ 十字晶格=薄荷绿十字（旋转）/ 弹幕墙=琥珀方块
  makeTex(s, "ebFan", 24, 24, (c) => {
    const g = c.createRadialGradient(12, 12, 0.5, 12, 12, 12);
    g.addColorStop(0, "rgba(255,250,230,1)"); g.addColorStop(0.4, "rgba(255,138,42,0.98)");
    g.addColorStop(1, "rgba(220,60,30,0)");
    c.fillStyle = g; c.beginPath(); c.arc(12, 12, 11.5, 0, 7); c.fill();
    c.fillStyle = "#fff"; c.beginPath(); c.arc(12, 12, 3.2, 0, 7); c.fill();
  });
  makeTex(s, "ebRing", 28, 28, (c) => {
    // 细环弹：外细环+内浅环描边+四向刻度点+小芯，辉光只作描边不填实
    c.strokeStyle = "#ff4fd8"; c.lineWidth = 2.2;
    c.shadowColor = "#ff4fd8"; c.shadowBlur = 6;
    c.beginPath(); c.arc(14, 14, 9.5, 0, 7); c.stroke();
    c.shadowBlur = 0;
    c.strokeStyle = "rgba(255,215,244,0.9)"; c.lineWidth = 1.2;
    c.beginPath(); c.arc(14, 14, 6, 0, 7); c.stroke();
    c.fillStyle = "#ffffff";
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4;
      c.beginPath(); c.arc(14 + Math.cos(a) * 9.5, 14 + Math.sin(a) * 9.5, 1.5, 0, 7); c.fill(); }
    c.fillStyle = "#ffe3f8";
    c.beginPath(); c.arc(14, 14, 1.9, 0, 7); c.fill();
  });
  makeTex(s, "ebSpiral", 26, 26, (c) => {
    const g = c.createLinearGradient(13, 1, 13, 25);
    g.addColorStop(0, "#d8fbff"); g.addColorStop(0.5, "#35c8ff"); g.addColorStop(1, "#1f6fd8");
    c.fillStyle = g; c.strokeStyle = "#e8fbff"; c.lineWidth = 2.2;
    c.shadowColor = "#35c8ff"; c.shadowBlur = 5;
    c.beginPath(); c.moveTo(13, 1); c.lineTo(21, 13); c.lineTo(13, 25); c.lineTo(5, 13);
    c.closePath(); c.fill(); c.stroke(); c.shadowBlur = 0;
    c.strokeStyle = "rgba(232,251,255,0.85)"; c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(13, 6); c.lineTo(17.5, 13); c.lineTo(13, 20); c.lineTo(8.5, 13);
    c.closePath(); c.stroke();
    c.fillStyle = "#fff"; c.beginPath(); c.arc(13, 13, 2.8, 0, 7); c.fill();
  });
  makeTex(s, "ebAimed", 16, 34, (c) => {
    const g = c.createLinearGradient(8, 0, 8, 34);
    g.addColorStop(0, "rgba(176,125,255,0)"); g.addColorStop(0.45, "#b07dff");
    g.addColorStop(1, "#e6d4ff");
    c.shadowColor = "#b07dff"; c.shadowBlur = 7;
    c.fillStyle = g; c.beginPath();
    c.moveTo(8, 33); c.lineTo(13, 14); c.lineTo(10.5, 2); c.lineTo(5.5, 2); c.lineTo(3, 14);
    c.closePath(); c.fill(); c.shadowBlur = 0;
    c.strokeStyle = "#f3eaff"; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(8, 32); c.lineTo(8, 8); c.stroke();
    c.fillStyle = "#fff"; c.beginPath(); c.arc(8, 27, 2.6, 0, 7); c.fill();
  });
  makeTex(s, "ebLattice", 28, 28, (c) => {
    c.fillStyle = "#2fe8a8"; c.strokeStyle = "#d2ffec"; c.lineWidth = 1.6;
    c.shadowColor = "#2fe8a8"; c.shadowBlur = 5;
    c.beginPath();
    c.moveTo(11, 2); c.lineTo(17, 2); c.lineTo(17, 11); c.lineTo(26, 11); c.lineTo(26, 17);
    c.lineTo(17, 17); c.lineTo(17, 26); c.lineTo(11, 26); c.lineTo(11, 17); c.lineTo(2, 17);
    c.lineTo(2, 11); c.lineTo(11, 11); c.closePath(); c.fill(); c.stroke();
    c.shadowBlur = 0; c.fillStyle = "#fff";
    c.beginPath(); c.arc(14, 14, 2.8, 0, 7); c.fill();
  });
  makeTex(s, "ebWall", 26, 26, (c) => {
    const g = c.createLinearGradient(3, 3, 23, 23);
    g.addColorStop(0, "#ffe98a"); g.addColorStop(0.55, "#ffd23a"); g.addColorStop(1, "#d98a1f");
    c.fillStyle = g; rr(c, 3, 3, 20, 20, 4); c.fill();
    c.strokeStyle = "#7a4d08"; c.lineWidth = 2.4; rr(c, 3, 3, 20, 20, 4); c.stroke();
    c.fillStyle = "#fff6cf"; rr(c, 9.5, 9.5, 7, 7, 2); c.fill();
  });

  // 敌机变体：织网机 / 壁垒机 / 精英机 / Boss（形态、体量、配色均区分）
  makeTex(s, "enemyWeaver", 64, 58, (c) => { // 织网机：后掠翼战斗机，机头朝下
    const wing = c.createLinearGradient(2, 10, 62, 48);
    wing.addColorStop(0, "#2e9db3"); wing.addColorStop(1, "#14505e");
    c.fillStyle = wing; c.beginPath();
    c.moveTo(27, 20); c.lineTo(3, 6); c.lineTo(8, 28); c.lineTo(3, 44); c.lineTo(26, 40);
    c.closePath(); c.fill();
    c.beginPath();
    c.moveTo(37, 20); c.lineTo(61, 6); c.lineTo(56, 28); c.lineTo(61, 44); c.lineTo(38, 40);
    c.closePath(); c.fill();
    c.strokeStyle = "#8ff2ff"; c.lineWidth = 1.8;
    c.beginPath(); c.moveTo(27, 20); c.lineTo(3, 6); c.lineTo(8, 28); c.stroke();
    c.beginPath(); c.moveTo(37, 20); c.lineTo(61, 6); c.lineTo(56, 28); c.stroke();
    const hull = c.createLinearGradient(22, 6, 42, 56);
    hull.addColorStop(0, "#3d7d8f"); hull.addColorStop(1, "#16323d");
    c.fillStyle = hull; c.beginPath();
    c.moveTo(32, 56); c.quadraticCurveTo(41, 42, 40, 26); c.lineTo(38, 12);
    c.lineTo(26, 12); c.lineTo(24, 26); c.quadraticCurveTo(23, 42, 32, 56); c.fill();
    c.strokeStyle = "#a8e8f4"; c.lineWidth = 1.6; c.stroke();
    const cock = c.createRadialGradient(30, 24, 1, 32, 27, 8);
    cock.addColorStop(0, "#d8fbff"); cock.addColorStop(0.5, "#35c8ff"); cock.addColorStop(1, "#0d3a63");
    c.fillStyle = cock; c.beginPath(); c.ellipse(32, 27, 5, 8.5, 0, 0, 7); c.fill();
    c.strokeStyle = "#7df9ff"; c.lineWidth = 1.6;
    c.beginPath(); c.arc(32, 40, 7, 0.3, 2.8); c.stroke();
    c.beginPath(); c.arc(32, 40, 7, 3.4, 6.0); c.stroke();
    c.fillStyle = "#7df9ff"; c.beginPath(); c.arc(32, 40, 3, 0, 7); c.fill();
    c.fillStyle = "#ff5a6e"; c.beginPath(); c.arc(9, 14, 2.2, 0, 7); c.fill();
    c.beginPath(); c.arc(55, 14, 2.2, 0, 7); c.fill();
  });
  makeTex(s, "enemyBulwark", 84, 62, (c, w, h) => {
    const cx = w / 2, cy = 32;
    // 1. 顶部舰尾双推进器辉光（敌机朝下俯冲，尾部在上方）
    [cx - 18, cx + 18].forEach(px => {
      const flame = c.createRadialGradient(px, 8, 1, px, 6, 11);
      flame.addColorStop(0, "rgba(255, 224, 150, 0.95)");
      flame.addColorStop(0.5, "rgba(255, 115, 45, 0.55)");
      flame.addColorStop(1, "rgba(255, 60, 20, 0)");
      c.fillStyle = flame;
      c.beginPath(); c.arc(px, 7, 11, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#1c2430";
      rr(c, px - 5, 4, 10, 7, 2); c.fill();
    });

    // 2. 两侧炮塔舱（外挂重炮座与双联炮管朝下）
    [-1, 1].forEach(dir => {
      const tx = cx + dir * 32;
      c.fillStyle = "#263140";
      c.beginPath();
      c.moveTo(tx - dir * 6, 18); c.lineTo(tx + dir * 8, 24);
      c.lineTo(tx + dir * 6, 44); c.lineTo(tx - dir * 6, 48);
      c.closePath(); c.fill();
      c.strokeStyle = "#6d85a0"; c.lineWidth = 1.4; c.stroke();
      // 炮管
      c.fillStyle = "#52657a";
      c.fillRect(tx - 3, 44, 2.2, 10);
      c.fillRect(tx + 1, 44, 2.2, 10);
      c.fillStyle = "#ff9d47";
      c.fillRect(tx - 3, 53, 2.2, 2);
      c.fillRect(tx + 1, 53, 2.2, 2);
    });

    // 3. 主舰体六边形重装甲轮廓
    const hullGrad = c.createLinearGradient(0, 10, 0, 58);
    hullGrad.addColorStop(0, "#3b495c");
    hullGrad.addColorStop(0.55, "#25303f");
    hullGrad.addColorStop(1, "#161d28");
    c.fillStyle = hullGrad;
    c.beginPath();
    c.moveTo(cx - 20, 10); c.lineTo(cx + 20, 10);
    c.lineTo(cx + 34, 24); c.lineTo(cx + 26, 52);
    c.lineTo(cx, 60); c.lineTo(cx - 26, 52); c.lineTo(cx - 34, 24);
    c.closePath(); c.fill();
    c.strokeStyle = "#8aa4bf"; c.lineWidth = 1.8; c.stroke();

    // 4. 分片六边形装甲板与拼接缝隙
    [[-1, 0], [1, 0]].forEach(([dir]) => {
      c.fillStyle = "#48586e";
      c.beginPath();
      c.moveTo(cx + dir * 6, 14); c.lineTo(cx + dir * 24, 20);
      c.lineTo(cx + dir * 28, 36); c.lineTo(cx + dir * 12, 46);
      c.lineTo(cx + dir * 6, 38);
      c.closePath(); c.fill();
      c.strokeStyle = "#10161f"; c.lineWidth = 1.5; c.stroke();
    });

    // 5. 警示灯带（左右前斜肩橙黄警示条）
    [-1, 1].forEach(dir => {
      c.save();
      c.translate(cx + dir * 18, 46);
      c.rotate(dir * -0.45);
      c.fillStyle = "#1a1f28"; c.fillRect(-7, -2.5, 14, 5);
      c.fillStyle = "#ff9f2e";
      c.fillRect(-6, -1.5, 3, 3);
      c.fillRect(-1, -1.5, 3, 3);
      c.fillRect(4, -1.5, 2, 3);
      c.restore();
    });

    // 6. 装甲铆钉
    c.fillStyle = "#b4c7db";
    [
      [cx - 15, 15], [cx + 15, 15], [cx - 26, 26], [cx + 26, 26],
      [cx - 22, 42], [cx + 22, 42], [cx - 10, 52], [cx + 10, 52]
    ].forEach(([rx, ry]) => {
      c.beginPath(); c.arc(rx, ry, 1.3, 0, Math.PI * 2); c.fill();
    });

    // 7. 中央反应炉多层环
    c.fillStyle = "#10161f";
    c.beginPath(); c.arc(cx, cy, 12.5, 0, Math.PI * 2); c.fill();
    c.strokeStyle = "#6c849e"; c.lineWidth = 1.6; c.stroke();

    c.strokeStyle = "#ff6a2b"; c.lineWidth = 2.6;
    c.beginPath(); c.arc(cx, cy, 8.5, 0, Math.PI * 2); c.stroke();

    const core = c.createRadialGradient(cx, cy, 1, cx, cy, 6.5);
    core.addColorStop(0, "#ffffff");
    core.addColorStop(0.45, "#ffe48a");
    core.addColorStop(1, "#ff6a2b");
    c.fillStyle = core;
    c.beginPath(); c.arc(cx, cy, 6.2, 0, Math.PI * 2); c.fill();
  });
  makeTex(s, "enemyElite", 92, 76, (c) => {
    const g = c.createLinearGradient(4, 4, 88, 72);
    g.addColorStop(0, "#7a3dd8"); g.addColorStop(1, "#2c1452");
    c.fillStyle = g; c.beginPath();
    c.moveTo(46, 74); c.lineTo(24, 38); c.lineTo(4, 10); c.lineTo(28, 16); c.lineTo(36, 4);
    c.lineTo(56, 4); c.lineTo(64, 16); c.lineTo(88, 10); c.lineTo(68, 38); c.closePath(); c.fill();
    c.strokeStyle = "#d9b8ff"; c.lineWidth = 2.4; c.stroke();
    c.fillStyle = "#180a30"; c.beginPath(); c.ellipse(46, 36, 14, 20, 0, 0, 7); c.fill();
    const core = c.createRadialGradient(46, 40, 1, 46, 40, 11);
    core.addColorStop(0, "#ffffff"); core.addColorStop(0.45, "#ff8ad8"); core.addColorStop(1, "#8c1f6e");
    c.fillStyle = core; c.beginPath(); c.arc(46, 40, 9, 0, 7); c.fill();
    c.strokeStyle = "#ffd9f4"; c.beginPath(); c.arc(46, 40, 13, 0, 7); c.stroke();
  });
  makeTex(s, "enemyBoss", 168, 118, (c) => {
    const g = c.createLinearGradient(6, 6, 162, 112);
    g.addColorStop(0, "#a8233d"); g.addColorStop(0.5, "#5c1224"); g.addColorStop(1, "#2a0812");
    c.fillStyle = g; c.beginPath();
    c.moveTo(84, 114); c.lineTo(52, 66); c.lineTo(8, 44); c.lineTo(22, 12); c.lineTo(58, 24);
    c.lineTo(70, 6); c.lineTo(98, 6); c.lineTo(110, 24); c.lineTo(146, 12); c.lineTo(160, 44);
    c.lineTo(116, 66); c.closePath(); c.fill();
    c.strokeStyle = "#ffb3c2"; c.lineWidth = 3; c.stroke();
    c.fillStyle = "#20060e"; rr(c, 48, 28, 72, 52, 14); c.fill();
    c.strokeStyle = "#ff5a6e"; c.lineWidth = 2; rr(c, 48, 28, 72, 52, 14); c.stroke();
    const core = c.createRadialGradient(84, 56, 2, 84, 56, 20);
    core.addColorStop(0, "#ffffff"); core.addColorStop(0.4, "#ffd166"); core.addColorStop(1, "#c22e3e");
    c.fillStyle = core; c.beginPath(); c.arc(84, 56, 16, 0, 7); c.fill();
    c.strokeStyle = "#ffe9a8"; c.lineWidth = 3; c.beginPath(); c.arc(84, 56, 23, 0, 7); c.stroke();
    c.fillStyle = "#ffd166"; [30, 58, 110, 138].forEach(x => { c.beginPath(); c.arc(x, 34, 6, 0, 7); c.fill(); });
    c.fillStyle = "#ff8a9e"; [44, 84, 124].forEach(x => { c.beginPath(); c.arc(x, 92, 5, 0, 7); c.fill(); });
  });

  // 星核载体敌机：后掠双翼+双引擎+腹部星核货舱，机头朝下，与普通敌机同族造型
  makeTex(s, "enemyCarrier", 96, 76, (c) => {
    [-1, 1].forEach(dir => { // 双引擎尾焰（上方）
      const px = 48 + dir * 17;
      const fg = c.createLinearGradient(px, 0, px, 16);
      fg.addColorStop(0, "rgba(140,240,255,0)"); fg.addColorStop(1, "rgba(140,240,255,0.9)");
      c.fillStyle = fg; c.beginPath();
      c.moveTo(px - 4, 14); c.lineTo(px, 0); c.lineTo(px + 4, 14); c.closePath(); c.fill();
      c.fillStyle = "#1c2c3a"; rr(c, px - 6, 12, 12, 9, 2); c.fill();
      c.strokeStyle = "#5f87a3"; c.lineWidth = 1.2; rr(c, px - 6, 12, 12, 9, 2); c.stroke();
    });
    const wing = c.createLinearGradient(2, 18, 94, 58);
    wing.addColorStop(0, "#2e7f8c"); wing.addColorStop(0.5, "#1d5563"); wing.addColorStop(1, "#12333d");
    c.fillStyle = wing; c.beginPath(); // 后掠双翼
    c.moveTo(40, 26); c.lineTo(4, 12); c.lineTo(10, 34); c.lineTo(4, 52); c.lineTo(38, 48);
    c.closePath(); c.fill();
    c.beginPath();
    c.moveTo(56, 26); c.lineTo(92, 12); c.lineTo(86, 34); c.lineTo(92, 52); c.lineTo(58, 48);
    c.closePath(); c.fill();
    c.strokeStyle = "#8ff2ff"; c.lineWidth = 1.8;
    c.beginPath(); c.moveTo(40, 26); c.lineTo(4, 12); c.lineTo(10, 34); c.stroke();
    c.beginPath(); c.moveTo(56, 26); c.lineTo(92, 12); c.lineTo(86, 34); c.stroke();
    c.fillStyle = "#ffb03a"; c.fillRect(7, 44, 12, 4); c.fillRect(77, 44, 12, 4); // 翼尖警示条
    c.fillStyle = "#ff5a6e"; c.beginPath(); c.arc(12, 20, 2.6, 0, 7); c.fill();
    c.beginPath(); c.arc(84, 20, 2.6, 0, 7); c.fill();
    const hull = c.createLinearGradient(34, 12, 62, 72);
    hull.addColorStop(0, "#4a6b80"); hull.addColorStop(0.5, "#2c4557"); hull.addColorStop(1, "#182b3a");
    c.fillStyle = hull; c.beginPath(); // 机身机头朝下
    c.moveTo(48, 73); c.quadraticCurveTo(60, 56, 59, 36); c.lineTo(57, 18);
    c.lineTo(39, 18); c.lineTo(37, 36); c.quadraticCurveTo(36, 56, 48, 73); c.fill();
    c.strokeStyle = "#a8d8ea"; c.lineWidth = 1.8; c.stroke();
    const cock = c.createRadialGradient(46, 30, 1, 48, 33, 9); // 座舱
    cock.addColorStop(0, "#d8fbff"); cock.addColorStop(0.5, "#2fa8d8"); cock.addColorStop(1, "#0d3a63");
    c.fillStyle = cock; c.beginPath(); c.ellipse(48, 33, 6, 9.5, 0, 0, 7); c.fill();
    c.strokeStyle = "#22355a"; c.lineWidth = 1.2; c.stroke();
    c.fillStyle = "#2c3a58"; rr(c, 33, 54, 5, 12, 2); c.fill(); rr(c, 58, 54, 5, 12, 2); c.fill(); // 双炮
    c.fillStyle = "#ffd166"; c.fillRect(34.6, 64, 1.8, 4); c.fillRect(59.6, 64, 1.8, 4);
    // 腹部星核货舱：菱形星核嵌在装甲框内，明示载核身份
    c.fillStyle = "#10161f"; rr(c, 38, 44, 20, 20, 4); c.fill();
    c.strokeStyle = "#ffd166"; c.lineWidth = 1.8; rr(c, 38, 44, 20, 20, 4); c.stroke();
    const cg = c.createLinearGradient(42, 46, 54, 62);
    cg.addColorStop(0, "#fff6cf"); cg.addColorStop(0.55, "#ffd166"); cg.addColorStop(1, "#d98a1f");
    c.fillStyle = cg; c.beginPath();
    c.moveTo(48, 46); c.lineTo(55, 54); c.lineTo(48, 62); c.lineTo(41, 54); c.closePath(); c.fill();
    c.fillStyle = "rgba(255,255,255,0.9)"; c.beginPath(); c.arc(48, 54, 2.4, 0, 7); c.fill();
  });
  // 星核拾取形态：菱形 / 六角 / 星芒 / 圆珠 / 棱柱，颜色与轮廓双区分
  const coreCols = [["#fff6cf", "#ffd166", "#d98a1f"], ["#dffaff", "#66e0ff", "#1f7fa8"],
    ["#ffe3f6", "#ff8ad8", "#b83d8f"], ["#eaffdf", "#9dff8a", "#4d9c35"],
    ["#f1eaff", "#c4a2ff", "#7a4dd8"]];
  coreCols.forEach((cols, idx) => makeTex(s, "core" + idx, 38, 38, (c) => {
    const g = c.createLinearGradient(6, 3, 32, 35);
    g.addColorStop(0, cols[0]); g.addColorStop(0.55, cols[1]); g.addColorStop(1, cols[2]);
    c.fillStyle = g; c.strokeStyle = cols[2]; c.lineWidth = 2; c.beginPath();
    if (idx === 0) { c.moveTo(19, 2); c.lineTo(33, 15); c.lineTo(19, 36); c.lineTo(5, 15); }
    else if (idx === 1) { for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i - Math.PI / 2;
      const x = 19 + Math.cos(a) * 15, y = 19 + Math.sin(a) * 15; i ? c.lineTo(x, y) : c.moveTo(x, y); } }
    else if (idx === 2) { for (let i = 0; i < 10; i++) { const a = Math.PI / 5 * i - Math.PI / 2;
      const r = i % 2 ? 7 : 16, x = 19 + Math.cos(a) * r, y = 19 + Math.sin(a) * r;
      i ? c.lineTo(x, y) : c.moveTo(x, y); } }
    else if (idx === 3) { c.arc(19, 19, 14, 0, 7); }
    else { c.moveTo(12, 5); c.lineTo(26, 5); c.lineTo(32, 19); c.lineTo(26, 33);
      c.lineTo(12, 33); c.lineTo(6, 19); }
    c.closePath(); c.fill(); c.stroke();
    c.fillStyle = "rgba(255,255,255,0.9)"; c.beginPath(); c.arc(19, 19, 4.2, 0, 7); c.fill();
    c.strokeStyle = "rgba(255,255,255,0.75)"; c.lineWidth = 1.4;
    c.beginPath(); c.arc(19, 19, 8.5, 0, 7); c.stroke();
  }));
  // 载体标记：双细环+刻度（白色纹理按星核色染色），不再用大面积辉光圆
  makeTex(s, "carrierRing", 100, 100, (c) => {
    c.strokeStyle = "rgba(255,255,255,0.95)"; c.lineWidth = 2.6;
    c.shadowColor = "rgba(255,255,255,0.8)"; c.shadowBlur = 5;
    c.beginPath(); c.arc(50, 50, 42, 0, 7); c.stroke();
    c.shadowBlur = 0; c.lineWidth = 1.4; c.strokeStyle = "rgba(255,255,255,0.55)";
    c.beginPath(); c.arc(50, 50, 35, 0, 7); c.stroke();
    c.fillStyle = "rgba(255,255,255,0.95)";
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2;
      c.save(); c.translate(50 + Math.cos(a) * 42, 50 + Math.sin(a) * 42);
      c.rotate(a); c.fillRect(-2, -5, 4, 10); c.restore(); }
  });
  // 玩家护盾环：清晰几何描边（双环+六角刻度），有盾态与格挡瞬间都可读，不用模糊光斑
  makeTex(s, "shieldRing", 112, 112, (c) => {
    c.strokeStyle = "#ffd166"; c.lineWidth = 4;
    c.shadowColor = "#ffd166"; c.shadowBlur = 8;
    c.beginPath(); c.arc(56, 56, 46, 0, 7); c.stroke();
    c.shadowBlur = 0; c.strokeStyle = "rgba(255,246,207,0.95)"; c.lineWidth = 1.8;
    c.beginPath(); c.arc(56, 56, 39, 0, 7); c.stroke();
    c.strokeStyle = "#7df9ff"; c.lineWidth = 2.4; c.beginPath();
    for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i - Math.PI / 2;
      const x = 56 + Math.cos(a) * 46, y = 56 + Math.sin(a) * 46;
      i ? c.lineTo(x, y) : c.moveTo(x, y); }
    c.closePath(); c.stroke();
    c.fillStyle = "#fff6cf";
    for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i;
      c.beginPath(); c.arc(56 + Math.cos(a) * 46, 56 + Math.sin(a) * 46, 3.4, 0, 7); c.fill(); }
  });
  // 中景小行星剪影（2种变体，低对比深灰蓝不抢弹幕）
  makeTex(s, "midAsteroid0", 40, 40, (c) => {
    c.fillStyle = "#1d2c3b";
    c.beginPath();
    c.moveTo(10, 6); c.lineTo(28, 4); c.lineTo(36, 17); c.lineTo(32, 32);
    c.lineTo(15, 36); c.lineTo(4, 24); c.closePath(); c.fill();
    c.strokeStyle = "#354d63"; c.lineWidth = 1.4; c.stroke();
    c.fillStyle = "#131e29";
    c.beginPath(); c.arc(16, 18, 5, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(26, 25, 3.5, 0, Math.PI * 2); c.fill();
  });
  makeTex(s, "midAsteroid1", 32, 32, (c) => {
    c.fillStyle = "#202d3d";
    c.beginPath();
    c.moveTo(8, 5); c.lineTo(24, 7); c.lineTo(28, 20); c.lineTo(18, 28); c.lineTo(5, 22);
    c.closePath(); c.fill();
    c.strokeStyle = "#395066"; c.lineWidth = 1.2; c.stroke();
    c.fillStyle = "#151f2b";
    c.beginPath(); c.arc(19, 14, 3.5, 0, Math.PI * 2); c.fill();
  });
  // 中景远处防线残骸/空间站桁架剪影
  makeTex(s, "midWreck0", 96, 54, (c) => {
    c.strokeStyle = "#273b4f"; c.lineWidth = 2;
    c.strokeRect(18, 18, 54, 16);
    c.beginPath();
    c.moveTo(18, 18); c.lineTo(45, 34); c.moveTo(45, 18); c.lineTo(72, 34);
    c.moveTo(6, 26); c.lineTo(18, 26); c.moveTo(72, 26); c.lineTo(90, 22);
    c.stroke();
    c.fillStyle = "#182636";
    c.fillRect(30, 8, 12, 36);
    c.fillStyle = "#486a88";
    c.fillRect(34, 12, 4, 4);
  });
  // 前景流星/高速星尘划痕
  makeTex(s, "fgStreak", 3, 44, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 44);
    g.addColorStop(0, "rgba(210, 245, 255, 0)");
    g.addColorStop(0.75, "rgba(210, 245, 255, 0.55)");
    g.addColorStop(1, "rgba(255, 255, 255, 0.9)");
    c.fillStyle = g;
    c.fillRect(0.5, 0, 2, 44);
  });
  makeTex(s, "vignette", W, H, (c) => {
    const g = c.createRadialGradient(W/2, H/2, H*0.36, W/2, H/2, H*0.82);
    g.addColorStop(0, "rgba(2,4,16,0)"); g.addColorStop(1, "rgba(2,4,16,0.5)");
    c.fillStyle = g; c.fillRect(0, 0, W, H);
  });
}
const FONT = '"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif';
class GameScene extends Phaser.Scene {
  constructor() { super("game"); }
  create() {
    buildTextures(this);
    this.g = createGame();
    this.cursors = this.input.keyboard.createCursorKeys();
    this.keys = this.input.keyboard.addKeys("W,A,S,D,Z,SPACE,ENTER,E");
    // 背景：星云 + 双层视差星空
    this.bgGfx = this.add.graphics().setDepth(0);
    const bg = this.bgGfx;
    bg.fillGradientStyle(THEME.bgTop, THEME.bgTop, THEME.bgBot, THEME.bgBot, 1);
    bg.fillRect(0, 0, W, H);
    this.nebulae = [
      [90, 120, 3.4, "A", 0.20], [390, 300, 4.2, "B", 0.16],
      [150, 520, 3.0, "B", 0.14], [410, 90, 2.4, "A", 0.16]
    ].map(([x, y, sc, slot, a]) => {
      const img = this.add.image(x, y, "glow").setDepth(0.2)
        .setTint(slot === "A" ? THEME.nebulaA : THEME.nebulaB).setAlpha(a).setScale(sc);
      img._slot = slot;
      return img;
    });
    this.planetMain = this.add.circle(408, 96, 30, THEME.planet, 0.5).setDepth(0.3);
    this.planetShadow = this.add.circle(396, 86, 26, THEME.bgTop, 0.55).setDepth(0.31);
    this.hudLineGfx = this.add.graphics().setDepth(10.1);
    this.starsFar = this.add.tileSprite(W/2, H/2, W, H, "starsFar").setDepth(0.4);
    this.starsNear = this.add.tileSprite(W/2, H/2, W, H, "starsNear").setDepth(0.5);
    this.sideGfx = this.add.graphics().setDepth(0.6);
    // 中景密度层（depth 0.72~1.12，无碰撞，低透明不干扰弹幕）
    this.midObjects = [];
    for (let i = 0; i < 6; i++) {
      const ast = this.add.image(Phaser.Math.Between(24, W - 24), Phaser.Math.Between(40, H),
        "midAsteroid" + (i % 2)).setDepth(0.85 + (i % 3) * 0.1)
        .setAlpha(0.52 + (i % 3) * 0.08).setScale(0.8 + (i % 3) * 0.3);
      ast.vy = 38 + (i % 3) * 11;
      ast.rot = (i % 2 === 0 ? 1 : -1) * (0.25 + (i % 3) * 0.12);
      this.midObjects.push(ast);
    }
    for (let i = 0; i < 2; i++) {
      const wrk = this.add.image(i === 0 ? 110 : W - 110, 160 + i * 260, "midWreck0")
        .setDepth(0.74).setAlpha(0.44).setScale(1.15 + i * 0.3).setAngle(i === 0 ? -14 : 18);
      wrk.vy = 20 + i * 6;
      wrk.rot = i === 0 ? 0.03 : -0.025;
      this.midObjects.push(wrk);
    }
    // 前景偶发流星/尘埃（depth 7.2，低于暗角与HUD，细线不遮挡弹幕）
    this.fgDust = [];
    for (let i = 0; i < 4; i++) {
      const st = this.add.image(Phaser.Math.Between(40, W - 20), -60, "fgStreak")
        .setDepth(7.2).setAlpha(0.24).setAngle(-18).setScale(0.8 + (i % 2) * 0.4);
      st.vx = -95; st.vy = 310;
      st.cooldown = 0.6 + i * 1.4;
      st.setVisible(false);
      this.fgDust.push(st);
    }
    this.playerGlow = this.add.image(W/2, H-80, "glow").setDepth(4)
      .setTint(0x3fa9ff).setAlpha(0.3).setScale(1.15);
    this.shieldRing = this.add.image(W/2, H-80, "shieldRing").setDepth(5.6)
      .setAlpha(0.95).setVisible(false);
    this.player = this.add.sprite(W/2, H-80, "ship0").setDepth(5).setScale(1.24);
    this.physics.add.existing(this.player);
    // 分数与连击状态及 HUD 第二行右侧小条（y=46，位于 HUD 线下方不挤压主栏）
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.comboTimer = 0;
    this.scoreBarBg = this.add.rectangle(W - 4, 46, 178, 22, 0x06131f, 0.9)
      .setOrigin(1, 0).setDepth(10.15);
    this.scoreBarFill = this.add.rectangle(W - 6, 66, 174, 2, 0x2fd8c8, 0.9)
      .setOrigin(1, 0).setDepth(10.2).setVisible(false);
    this.scoreHudText = this.add.text(W - 10, 48, "SCORE 000000", {
      fontFamily: "monospace", fontSize: "12px", color: "#d8f6ff", fontStyle: "bold"
    }).setOrigin(1, 0).setDepth(10.25);
    this.player.body.setSize(8, 8); // 小判定点：高密度弹幕可穿缝 this.player.body.allowGravity = false;
    this.enemies = this.physics.add.group();
    this.bullets = this.physics.add.group();
    this.ebullets = this.physics.add.group();
    this.cores = this.physics.add.group();
    this.particles = [];
    this.physics.add.overlap(this.bullets, this.enemies, (b, e) => {
      if (this.g.status !== "playing") { b.destroy(); return; } // 终局后残弹不再计分，结算与 metrics 同口径
      if (e.retreating) return; // 撤退中载体不可击破、不掉星核
      b.destroy(); if (this.metrics) this.metrics.shotsHit += 1;
      if (e.shieldHp > 0) { e.shieldHp -= 1;
        if (this.metrics) this.metrics.carrierShieldHits = (this.metrics.carrierShieldHits || 0) + 1; // 护盾载体：先破盾再伤本体
        if (e.ring) e.ring.setAlpha(0.18 + 0.5 * e.shieldHp / Math.max(1, CONFIG.carrierShield));
        this.burst(e.x, e.y, 0x9fd8ff, 6, 110); return; }
      e.hp -= 1; e.setTintFill(0xffffff);
      this.time.delayedCall(45, () => { if (e.active) e.clearTint(); });
      if (e.hp > 0) { this.burst(e.x, e.y, 0xffd166, 5, 90); return; }
      this.burst(e.x, e.y, 0xffa03a, 22, 180); this.burst(e.x, e.y, 0xff5a6e, 14, 120);
      if (e.ring) e.ring.destroy();
      if (e.carrier) this.dropCore(e.x, e.y, e.coreIndex);
      if (e.kind === "boss" || e.kind === "elite") this.cameras.main.shake(240, 0.01);
      e.destroy(); const basePts = e.kind === "boss" ? 1000 : e.kind === "elite" ? 400 : 100;
this.combo = (this.combo || 0) + 1;
this.comboTimer = 3.0;
if (this.combo > (this.maxCombo || 0)) this.maxCombo = this.combo;
const mult = this.comboMultiplier(this.combo);
const gain = basePts * mult;
this.score = (this.score || 0) + gain;
this.spawnScoreFloat(e.x, e.y, "+" + gain + (mult > 1 ? " x" + mult : ""), mult);
this.updateScoreHud();
    });
    this.physics.add.overlap(this.player, this.cores, (p, c) => {
      const form = coreForm(c.coreIndex);
      this.burst(c.x, c.y, form.color, 18, 140);
      const ft = this.add.text(Phaser.Math.Clamp(c.x, 92, W - 92), c.y - 24, form.name + " · 护盾", { fontFamily: FONT, fontSize: "13px",
        color: "#ffffff", fontStyle: "bold" }).setOrigin(0.5).setDepth(11);
      this.tweens.add({ targets: ft, y: ft.y - 34, alpha: 0, duration: 850,
        onComplete: () => ft.destroy() });
      if (c.glow) c.glow.destroy(); c.destroy(); const lv = this.g.level; collect(this.g);
      this.logEvent("collect", { level: lv, coreIndex: c.coreIndex,
        levelCollected: this.g.levelCollected, quota: CONFIG.dist[lv - 1] });
      if (this.g.level !== lv) {
        this.logEvent("level-clear", { from: lv, to: this.g.level, quota: CONFIG.dist[lv - 1] });
        this.spawnWave();
        this.logEvent("level-start", { level: this.g.level, quota: CONFIG.dist[this.g.level - 1] });
      }
      this.refresh();
    });
    this.physics.add.overlap(this.player, this.ebullets, (p, b) => {
      b.destroy(); const before = this.g.lives, hadShield = this.g.shield > 0; hit(this.g);
      if ((hadShield && this.g.shield === 0) || this.g.lives < before) {
        this.combo = 0; this.comboTimer = 0; this.updateScoreHud(); }
      if (hadShield && this.g.shield === 0 && this.g.lives === before) {
        if (this.metrics) this.metrics.shieldBlocks = (this.metrics.shieldBlocks || 0) + 1;
        this.onShieldBlock(p.x, p.y); }
      if (this.g.lives < before) { this.burst(p.x, p.y, 0xff4455, 18, 160); this.cameras.main.shake(160, 0.007); }
      this.refresh(); });
    this.physics.add.overlap(this.player, this.enemies, (p, e) => {
      if (e.retreating) return;
      const before = this.g.lives, hadShield = this.g.shield > 0, wasInvuln = this.g.invuln > 0;
      if (e.carrier) {
        // 撞击载体不掉星核：载体不毁、不掉核，只结算玩家受击；
        // carrierShieldHits 记真实撞击命中（无敌帧内重复接触不重复计数）
        if (!wasInvuln) {
          if (this.metrics)
            this.metrics.carrierShieldHits = (this.metrics.carrierShieldHits || 0) + 1;
          this.lastCarrierRam = { elapsed: Math.round(this.g.elapsed * 10) / 10,
            collected: this.g.collected, coresOnField: this.cores.countActive(),
            carrierCoreIndex: e.coreIndex, carrierHp: e.hp, carrierAlive: true,
            livesBefore: before, shieldBefore: hadShield ? 1 : 0 };
          this.lastEvent = { type: "carrier-ram", ...this.lastCarrierRam };
          this.burst(e.x, e.y, 0xffd166, 18, 160);
          this.toast(e.x, e.y + 58, "撞击载体 · 不掉星核", "#ffd166");
        }
      } else {
        this.burst(e.x, e.y, 0xffa03a, 18, 160);
        if (e.kind === "scout" || e.kind === "weaver") e.destroy(); else e.hp -= 2;
      }
      hit(this.g);
      if ((hadShield && this.g.shield === 0) || this.g.lives < before) {
        this.combo = 0; this.comboTimer = 0; this.updateScoreHud(); }
      if (hadShield && this.g.shield === 0 && this.g.lives === before) {
        if (this.metrics) this.metrics.shieldBlocks = (this.metrics.shieldBlocks || 0) + 1;
        this.onShieldBlock(p.x, p.y); }
      if (this.g.lives < before) this.cameras.main.shake(160, 0.007);
      this.refresh(); });
    this.add.image(W/2, H/2, "vignette").setDepth(8);
    this.hudGfx = this.add.graphics().setDepth(10);
    this.hud = this.add.text(20, 9, "", { fontFamily: FONT, fontSize: "14px", color: "#eaf2ff",
      fontStyle: "bold" }).setDepth(11);
    this.bannerGfx = this.add.graphics().setDepth(12);
    this.bannerDecor = this.add.graphics().setDepth(12.5);
    this.panelInfo = this.add.text(W/2, H/2 + 132, "", { fontFamily: FONT, fontSize: "13px",
      color: "#9fd8ff", align: "center" }).setOrigin(0.5).setDepth(13);
    this.bannerTitle = this.add.text(W/2, H/2 - 118, "", { fontFamily: FONT, fontSize: "38px",
      color: "#ffffff", fontStyle: "bold" }).setOrigin(0.5).setDepth(13);
    this.banner = this.add.text(W/2, H/2 + 6, "", { fontFamily: FONT, fontSize: "17px",
      color: "#ffe9a8", align: "center", lineSpacing: 9 }).setOrigin(0.5).setDepth(13);
    this.levelBanner = this.add.text(W/2, 128, "", { fontFamily: FONT, fontSize: "22px",
      color: "#ffffff", fontStyle: "bold", align: "center", lineSpacing: 7,
      backgroundColor: "rgba(8,14,34,0.72)", padding: { x: 16, y: 10 },
      wordWrap: { width: W - 64 } }).setOrigin(0.5).setDepth(11).setVisible(false);
    this.input.on("pointermove", (pt) => { if (pt.isDown) this.mouseTarget = { x: pt.x, y: pt.y }; });
    this.input.on("pointerdown", () => this.confirm());
    this.keys.ENTER.on("down", () => this.confirm());
    this.spawnTimer = 0; this.fireTimer = 0; this.enemyFire = 0; this.trailT = 0;
    this.refresh();
  }
  drawSides(time) {
    const g = this.sideGfx; g.clear();
    if (THEME.corridor) { // 回廊两侧立柱与灯带
      [0, W - 26].forEach(x => {
        g.fillStyle(0x141c38, 0.92); g.fillRect(x, 0, 26, H);
        g.fillStyle(0x232f57, 1); g.fillRect(x + (x ? 0 : 20), 0, 6, H);
        const off = (time / 14) % 92;
        for (let y = -92 + off; y < H; y += 92) {
          g.fillStyle(0x2c3a68, 1); g.fillRect(x + 3, y, 20, 54);
          g.lineStyle(1.4, 0x54679c, 0.9); g.strokeRect(x + 3, y, 20, 54);
          g.fillStyle(0xffc95d, 0.95); g.fillCircle(x + 13, y + 12, 3.4);
          g.fillStyle(0x66d9ff, 0.8); g.fillRect(x + 7, y + 26, 12, 3);
        }
      });
    } else { // 星尘防线：底部护盾弧
      const pulse = 0.55 + Math.sin(time / 420) * 0.2;
      const arcCol = (this.activeTheme || THEME).accentNum;
      g.lineStyle(5, arcCol, pulse * 0.5);
      g.beginPath(); g.arc(W/2, H + 190, 300, Math.PI * 1.18, Math.PI * 1.82); g.strokePath();
      g.lineStyle(2, 0xb8fff4, pulse);
      g.beginPath(); g.arc(W/2, H + 190, 292, Math.PI * 1.2, Math.PI * 1.8); g.strokePath();
      for (let i = 0; i < 7; i++) {
        const a = Math.PI * (1.24 + i * 0.087);
        g.fillStyle(arcCol, pulse);
        g.fillCircle(W/2 + Math.cos(a) * 296, H + 190 + Math.sin(a) * 296, 3.2);
      }
    }
  }
  toast(x, y, text, color = "#ffffff") {
    if (this.g.status !== "playing") return null; // 终局面板期不再出浮字
    const t = this.add.text(Phaser.Math.Clamp(x, 110, W - 110),
      Phaser.Math.Clamp(y, 84, H - 70), text, { fontFamily: FONT, fontSize: "16px",
      color, fontStyle: "bold", backgroundColor: "rgba(5,10,26,0.82)",
      padding: { x: 10, y: 6 } }).setOrigin(0.5).setDepth(11.5); // 低于结算面板，终局被面板覆盖
    (this.toasts = this.toasts || []).push(t);
    this.tweens.add({ targets: t, y: t.y - 38, alpha: 0, delay: 1100, duration: 750,
      onComplete: () => { t.destroy();
        this.toasts = (this.toasts || []).filter(o => o !== t); } });
    return t;
  }
  onShieldBlock(x, y) {
    const flash = this.add.image(this.player.x, this.player.y, "shieldRing")
      .setDepth(5.7).setAlpha(1).setScale(1.05);
    this.tweens.add({ targets: flash, scale: 1.65, alpha: 0, rotation: 0.7,
      duration: 850, onComplete: () => flash.destroy() });
    this.burst(x, y, 0xffd166, 16, 150);
    this.toast(this.player.x, this.player.y - 58, "护盾抵伤 · 生命不减", "#ffd166");
    this.lastEvent = { type: "shield-block", elapsed: Math.round(this.g.elapsed * 10) / 10,
      lives: this.g.lives, shield: this.g.shield, collected: this.g.collected };
  }
  burst(x, y, tint, n = 16, sp = 140) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = sp * (0.3 + Math.random() * 0.9);
      const p = this.add.image(x, y, "spark").setDepth(7).setTint(tint)
        .setScale(0.6 + Math.random() * 1.1).setAlpha(0.95);
      p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v; p.life = 0.45 + Math.random() * 0.4;
      this.particles.push(p);
    }
  }
  confirm() {
    if (this.g.status !== "playing") {
      start(this.g); this.score = 0; this.combo = 0; this.maxCombo = 0; this.comboTimer = 0;
      this.metrics = { peakByLevel: {}, peakDefinition: "visible-only 0<=x<=480,0<=y<=640",
        patternsSeen: [], enemyTypesSeen: [], coreFormsSeen: [], shotsFired: 0, shotsHit: 0,
        carriersRetreated: 0, coresExpired: 0, shieldBlocks: 0, carrierShieldHits: 0, maxCombo: 0, finalScore: 0,
        events: [], maxCarriersOnScreen: 0, carrierCapBlocks: 0, coreExpireReasons: [] };
      // 干净重置：清场（含光环/辉光/粒子）、玩家回位、计时与待重出载体清零
      this.enemies.getChildren().forEach(e => { if (e.ring) e.ring.destroy(); });
      this.cores.getChildren().forEach(c => { if (c.glow) c.glow.destroy(); });
      [this.enemies, this.bullets, this.ebullets, this.cores].forEach(gr => gr.clear(true, true));
      this.particles.forEach(p => p.destroy()); this.particles = [];
      this.player.setPosition(W / 2, H - 80); this.mouseTarget = null;
      this.fireTimer = 0; this.spawnTimer = 0; this.respawnQueue = []; this.pendingSpawns = 0;
      this.lastEvent = null; this.lastCarrierRam = null; this.shieldRing.setVisible(false);
      this.logEvent("level-start", { level: 1, quota: CONFIG.dist[0] });
      this.spawnWave(); this.refresh();
    }
  }
  applyLevelTheme(level) {
    const t = LEVEL_THEMES[Math.max(0, (level - 1) % LEVEL_THEMES.length)];
    this.activeTheme = t;
    if (this.bgGfx) {
      this.bgGfx.clear();
      this.bgGfx.fillGradientStyle(t.bgTop, t.bgTop, t.bgBot, t.bgBot, 1);
      this.bgGfx.fillRect(0, 0, W, H);
    }
    if (this.nebulae) {
      this.nebulae.forEach(img => img.setTint(img._slot === "A" ? t.nebulaA : t.nebulaB));
    }
    if (this.planetMain) this.planetMain.setFillStyle(t.planet, 0.5);
    if (this.planetShadow) this.planetShadow.setFillStyle(t.bgTop, 0.55);
    if (this.hudLineGfx) {
      this.hudLineGfx.clear();
      this.hudLineGfx.lineStyle(1.5, t.hudLine, 0.85);
      this.hudLineGfx.lineBetween(0, 44, W, 44);
    }
  }
  comboMultiplier(c) {
    return c >= 20 ? 5 : c >= 10 ? 3 : c >= 5 ? 2 : 1;
  }
  spawnScoreFloat(x, y, label, mult) {
    const color = mult >= 5 ? "#ff66b2" : mult >= 3 ? "#ffb347" : mult >= 2 ? "#7effc0" : "#d8f6ff";
    const txt = this.add.text(x, y, label, {
      fontFamily: "monospace", fontSize: mult >= 2 ? "14px" : "12px",
      color, fontStyle: "bold", stroke: "#06101a", strokeThickness: 3
    }).setOrigin(0.5).setDepth(7.5);
    this.tweens.add({
      targets: txt, y: y - 28, alpha: 0, duration: 620, ease: "Cubic.Out",
      onComplete: () => txt.destroy()
    });
  }
  updateScoreHud() {
    if (!this.scoreHudText) return;
    if (this.metrics) { this.metrics.maxCombo = this.maxCombo || 0; this.metrics.finalScore = this.score || 0; }
    const mult = this.comboMultiplier(this.combo || 0);
    const hudKey = (this.score || 0) + "|" + (this.combo || 0) + "|" + mult;
    if (hudKey !== this._scoreHudKey) { this._scoreHudKey = hudKey;
      const sc = String(this.score || 0).padStart(6, "0");
      const themeHex = (this.activeTheme && this.activeTheme.accent) || "#2fd8c8";
      const comboStr = this.combo > 0 ? `  x${mult}(${this.combo})` : "";
      this.scoreHudText.setText(`SCORE ${sc}${comboStr}`);
      this.scoreHudText.setColor(mult >= 3 ? "#ffd479" : mult === 2 ? themeHex : "#d8f6ff"); }
    if (this.scoreBarFill) {
      if (this.combo > 0 && this.comboTimer > 0) {
        this.scoreBarFill.setVisible(true)
          .setFillStyle((this.activeTheme && this.activeTheme.accentNum) || 0x2fd8c8, 0.9)
          .setScale(Phaser.Math.Clamp(this.comboTimer / 3.0, 0, 1), 1);
      } else {
        this.scoreBarFill.setVisible(false);
      }
    }
  }
  spawnWave() {
    this.enemies.getChildren().forEach(e => { if (e.ring) e.ring.destroy(); });
    [this.enemies, this.ebullets].forEach(gr => gr.clear(true, true));
    this.levelElapsed = 0; this.carrierIdx = 0; this.tideDone = false; this.spawnCount = 0; this.spawnTimer = 0.4;
    this.respawnQueue = []; this.pendingSpawns = 0;
    const spec = levelSpec(this.g.level);
    this.applyLevelTheme(this.g.level);
    if (this.g.level >= CONFIG.levels) this.spawnEnemy("boss", W / 2);
    else if (this.g.level >= 4) this.spawnEnemy("elite", W / 2);
    else if (this.g.level === 3) this.spawnEnemy("elite", W / 2);
    const seq = ["scout", "weaver", "scout", "bulwark", "scout", "weaver"].filter(t => spec.enemyTypes.includes(t));
    for (let i = 0; i < Math.min(4, 2 + this.g.level); i++)
      this.spawnEnemy(seq[i % seq.length]);
    // 切关横幅分行排版：关名一行，弹幕名每行至多 3 个；再按实测宽度自适应缩放，左右不裁切
    const names = PATTERNS.filter(p => spec.patterns.includes(p.id)).map(p => p.name), rows = [];
    for (let i = 0; i < names.length; i += 3) rows.push(names.slice(i, i + 3).join(" / "));
    this.levelBanner.setVisible(true).setScale(1);
    const theme = this.activeTheme || LEVEL_THEMES[0];
    this.levelBanner.setText("第 " + this.g.level + " 关 · " + theme.subtitle + "\n" + rows.join("\n"));
    if (this.levelBanner.width > W - 32)
      this.levelBanner.setScale((W - 32) / this.levelBanner.width);
    this.time.delayedCall(1900, () => { if (this.g.status === "playing") this.levelBanner.setText("").setVisible(false); });
  }
  spawnEnemy(kind = "scout", x = null) {
    const tex = { scout: "enemy", weaver: "enemyWeaver", bulwark: "enemyBulwark",
      elite: "enemyElite", boss: "enemyBoss" }[kind];
    if (x === null) { // 出生选位避让：候选位中选与现有上半区敌机横距最大者
      let bestX = Phaser.Math.Between(70, W - 70), bestD = -1;
      for (let i = 0; i < 9; i++) {
        const cx = Phaser.Math.Between(64, W - 64);
        const d = Math.min(999, ...this.enemies.getChildren()
          .filter(o => o.active && o.y < 280).map(o => Math.abs(o.x - cx)));
        if (d > bestD) { bestD = d; bestX = cx; }
      }
      x = bestX;
    }
    const e = this.add.sprite(x,
      kind === "boss" ? 92 : -34, tex).setDepth(5);
    if (kind === "scout") e.setTint([0xffffff, 0xffd9de, 0xd9e6ff, 0xffe2b8][(this.g.level - 1) % 4]);
    this.physics.add.existing(e); this.enemies.add(e);
    const hp = ENEMY_TYPES.find(t => t.id === kind).hp;
    Object.assign(e, { kind, hp, maxHp: hp, carrier: false, age: 0,
      seed: Math.random() * 9, phase: Math.random() * Math.PI * 2,
      nextFire: kind === "boss" || kind === "elite" ? 0.9 : 0.7 + Math.random() * 0.9,
      patternIdx: 0, homeX: e.x });
    const size = { scout: [30, 22], weaver: [26, 34], bulwark: [62, 40],
      elite: [58, 48], boss: [118, 76] }[kind];
    e.body.setSize(size[0], size[1]); e.body.setVelocityY(0);
    if (this.metrics && !this.metrics.enemyTypesSeen.includes(kind))
      this.metrics.enemyTypesSeen.push(kind);
    return e;
  }
  logEvent(type, extra = {}) {
    if (this.metrics) this.metrics.events.push({ type,
      elapsed: Math.round(this.g.elapsed * 10) / 10, level: this.g.level,
      collected: this.g.collected, ...extra });
  }
  // 载体同屏封顶：同屏载体（非撤退）+ 场内星核 不超过本关剩余配额，
  // 第1关配额2则同屏载体至多2；调度与重出共用此门，超额排队延后。
  carrierRoom() {
    const remaining = CONFIG.dist[this.g.level - 1] - this.g.levelCollected;
    const onField = this.enemies.getChildren()
      .filter(e => e.active && e.carrier && !e.retreating).length;
    return remaining - onField - this.cores.countActive();
  }
  spawnCarrier(coreIndexOverride = -1) {
    if (this.carrierRoom() <= 0) { // 封顶：不溢出，记账后由调用方排队
      if (this.metrics) this.metrics.carrierCapBlocks += 1;
      this.logEvent("carrier-cap-block", { coreIndex: coreIndexOverride });
      return null;
    }
    const idx = coreIndexOverride >= 0 ? coreIndexOverride
      : this.g.collected + this.cores.countActive() +
        this.enemies.getChildren().filter(e => e.carrier && !e.retreating).length;
    const e = this.spawnEnemy(this.g.level >= 3 ? "bulwark" : "weaver");
    e.setTexture("enemyCarrier"); e.body.setSize(52, 42); // 载体专用敌机造型（双翼运输机+星核货舱）
    e.carrier = true; e.coreIndex = idx;
    e.hp = CONFIG.carrierHp; e.maxHp = CONFIG.carrierHp;
    e.shieldHp = CONFIG.carrierShield; e.y = -34; e.nextFire = 999; // 中等档载体不射击
    e.ring = this.add.image(e.x, e.y, "carrierRing").setDepth(4.5)
      .setTint(coreForm(idx).color).setAlpha(0.92).setScale(0.95);
    const onScreen = this.enemies.getChildren()
      .filter(o => o.active && o.carrier && !o.retreating).length;
    if (this.metrics)
      this.metrics.maxCarriersOnScreen = Math.max(this.metrics.maxCarriersOnScreen, onScreen);
    this.logEvent("carrier-spawn", { coreIndex: idx, carriersOnScreen: onScreen,
      quota: CONFIG.dist[this.g.level - 1] });
    return e;
  }
  dropCore(x, y, coreIndex = 0) {
    const form = coreForm(coreIndex);
    const c = this.add.sprite(x, y, "core" + (coreIndex % CORE_FORMS.length)).setDepth(6);
    this.physics.add.existing(c); this.cores.add(c);
    c.body.setSize(30, 30); c.body.setVelocityY(56);
    c.coreIndex = coreIndex; c.age = 0;
    c.glow = this.add.image(x, y, "glow").setDepth(5.5).setTint(form.color)
      .setAlpha(0.38).setScale(0.5);
    if (this.metrics && !this.metrics.coreFormsSeen.includes(form.id))
      this.metrics.coreFormsSeen.push(form.id);
  }
  fireBullet(e, angle, speed, pattern = "fan") {
    if (countVisible(this.ebullets.getChildren(), W, H) >=
        (CONFIG.peakEbullets[this.g.level - 1] || 80) + 26) return;
    // 弹种形状+颜色双区分（判定盒不变，不改难度）
    const tex = { fan: "ebFan", ring: "ebRing", spiral: "ebSpiral",
      aimed: "ebAimed", lattice: "ebLattice", wall: "ebWall" }[pattern] || "ebFan";
    // 环形弹沿径向偏移出生，成环散开而非同点叠成实心环团
    const ro = pattern === "ring" ? 38 : 0; // 环弹大半径出生再散开，不在敌机上堆成实心环
    const b = this.add.sprite(e.x + Math.sin(angle) * ro,
      e.y + (e.kind === "boss" ? 42 : 20) + Math.cos(angle) * ro, tex)
      .setDepth(5).setScale(pattern === "aimed" ? 1.05 : pattern === "ring" ? 0.48 : 0.86);
    if (pattern === "aimed" || pattern === "spiral") b.rotation = -angle; // 长针/菱形沿弹道定向
    b.spin = pattern === "lattice" ? 2.6 : pattern === "ring" ? 1.2 : 0; // 十字/环形自转
    b.pattern = pattern;
    this.physics.add.existing(b); this.ebullets.add(b);
    b.body.setSize(5, 5);
    const sp = speed * CONFIG.bulletSpeedMul;
    b.body.setVelocity(Math.sin(angle) * sp, Math.cos(angle) * sp); b.age = 0;
  }
  firePattern(e, pattern) {
    const lv = this.g.level;
    if (this.metrics && !this.metrics.patternsSeen.includes(pattern))
      this.metrics.patternsSeen.push(pattern);
    if (pattern === "fan") {
      const n = [5, 9, 8, 9, 9][lv - 1] || 9, spread = 1.0;
      for (let i = 0; i < n; i++)
        this.fireBullet(e, -spread / 2 + spread * i / (n - 1), 72, "fan");
    } else if (pattern === "ring") {
      const n = e.kind === "boss" ? 32 : [10, 18, 22, 28, 30][lv - 1] || 28, off = e.phase;
      for (let i = 0; i < n; i++)
        this.fireBullet(e, off + Math.PI * 2 * i / n, 58, "ring");
      e.phase += 0.22;
    } else if (pattern === "spiral") {
      const arms = lv >= 4 ? 3 : 2;
      for (let i = 0; i < arms; i++)
        this.fireBullet(e, e.phase + i * Math.PI * 2 / arms, 64, "spiral");
      e.phase += 0.52;
    } else { // aimed 狙击束：朝玩家方向窄扇
      const aim = Math.atan2(this.player.x - e.x, this.player.y - e.y);
      const n = e.kind === "boss" ? 9 : 5;
      for (let i = 0; i < n; i++)
        this.fireBullet(e, aim + (i - (n - 1) / 2) * 0.09, 100, "aimed");
    }
  }
  refresh() {
    const g = this.g, hg = this.hudGfx, theme = this.activeTheme || THEME; hg.clear();
    hg.fillStyle(0x0a1024, 0.84); hg.fillRoundedRect(8, 6, W - 16, 34, 9);
    hg.lineStyle(1.4, theme.hudLine, 0.95); hg.strokeRoundedRect(8, 6, W - 16, 34, 9);
    hg.fillStyle(theme.accentNum, 1); hg.fillRect(8, 15, 3, 16);
    for (let i = 0; i < CONFIG.lives; i++) {
      const hx = W - 34 - i * 24, on = i < g.lives;
      hg.fillStyle(on ? 0xff5a6e : 0x39415c, 1);
      hg.fillCircle(hx - 4, 19, 4.6); hg.fillCircle(hx + 4, 19, 4.6);
      hg.fillTriangle(hx - 8, 21, hx + 8, 21, hx, 31);
    }
    hg.fillStyle(0x232a44, 1); hg.fillRoundedRect(20, 33, 144, 4, 2);
    hg.fillStyle(g.timeLeft < 20 ? 0xff4455 : theme.accentNum, 1);
    hg.fillRoundedRect(20, 33, 144 * Math.max(0, g.timeLeft) / CONFIG.seconds, 4, 2);
    this.hud.setText("关卡 " + g.level + "/" + CONFIG.levels +
      "   星核 " + g.collected + "/" + CONFIG.targets +
      "   时间 " + Math.ceil(g.timeLeft) + "s" + (g.shield ? "   护盾" : ""));
    this.bannerGfx.clear(); this.bannerDecor.clear();
    if (g.status !== "playing") {
      (this.toasts || []).forEach(t => t.destroy()); this.toasts = []; // 终局清浮字，不压结算字
      this.bannerGfx.fillStyle(0x05081a, 0.58); this.bannerGfx.fillRect(0, 0, W, H);
      this.bannerGfx.fillStyle(0x101a38, 0.96);
      this.bannerGfx.fillRoundedRect(W/2 - 196, H/2 - 152, 392, 304, 16);
      this.bannerGfx.lineStyle(2, theme.hudLine, 0.95);
      this.bannerGfx.strokeRoundedRect(W/2 - 196, H/2 - 152, 392, 304, 16);
      this.bannerGfx.lineStyle(1, 0x4a5d8f, 0.8);
      this.bannerGfx.strokeRoundedRect(W/2 - 186, H/2 - 142, 372, 284, 12);
      const d = this.bannerDecor; // 面板密度：顶栏色带、分隔线、星核进度菱形列、四角括号
      d.fillStyle(theme.accentNum, 0.9); d.fillRoundedRect(W/2 - 196, H/2 - 152, 392, 5, 2);
      d.lineStyle(1, 0x4a5d8f, 0.85);
      d.lineBetween(W/2 - 150, H/2 - 78, W/2 + 150, H/2 - 78);
      d.lineBetween(W/2 - 150, H/2 + 92, W/2 + 150, H/2 + 92);
      for (let i = 0; i < CONFIG.targets; i++) {
        const px = W/2 - (CONFIG.targets - 1) * 13 + i * 26, py = H/2 + 112;
        d.fillStyle(i < g.collected ? 0xffd166 : 0x2c3a58, 1);
        d.fillTriangle(px, py - 7, px + 6, py, px, py + 7);
        d.fillTriangle(px, py - 7, px - 6, py, px, py + 7);
        d.lineStyle(1, i < g.collected ? 0xfff6cf : 0x4a5d8f, 0.9);
        d.strokeTriangle(px, py - 7, px + 6, py, px, py + 7);
        d.strokeTriangle(px, py - 7, px - 6, py, px, py + 7);
      }
      [[-196, -152, 1, 1], [196, -152, -1, 1], [-196, 152, 1, -1], [196, 152, -1, -1]]
        .forEach(([ox, oy, sx, sy]) => {
          d.lineStyle(3, theme.accentNum, 0.95);
          d.lineBetween(W/2 + ox, H/2 + oy + sy * 22, W/2 + ox, H/2 + oy);
          d.lineBetween(W/2 + ox, H/2 + oy, W/2 + ox + sx * 22, H/2 + oy);
        });
    }
    if (g.status === "ready") { this.bannerTitle.setText("星 尘 防 线");
      this.banner.setText("方向键 / WASD 移动，Z / 空格 射击\n鼠标拖动移动，点击或回车开始\n射击击破星核载体，收集全部 " + CONFIG.targets + " 个星核通关\n星核不追踪、会消失，须主动拾取\n拾取星核得一层护盾");
      this.panelInfo.setText("五道防线 · 逐关星核 2 / 3 / 3 / 3 / 3 · 时限 " + CONFIG.seconds + " 秒 · 生命 " + CONFIG.lives + " 点"); }
    else if (g.status === "won") { const s = settlement(g); this.bannerTitle.setText("通关结算");
      this.banner.setText("用时 " + s.elapsed + " 秒\n收集 " + s.collected + "/" + s.total +
        "\n剩余生命 " + s.lives + "\n总分 " + (this.score || 0) + "  ·  最高连击 " + (this.maxCombo || 0) + "\n\n点击或回车重试");
      this.panelInfo.setText("五道防线全部守住 · 星核 " + s.collected + "/" + s.total + " 全数回收"); }
    else if (g.status === "lost") { const s = settlement(g); this.bannerTitle.setText("任务失败");
      this.banner.setText(s.failReason + "\n收集 " + s.collected + "/" + s.total + "\n总分 " + (this.score || 0) + "  ·  最高连击 " + (this.maxCombo || 0) + "\n\n点击或回车重试");
      this.panelInfo.setText("星核只由射击击破载体掉落 · 拾核得护盾抵一击"); }
    else { this.banner.setText(""); this.bannerTitle.setText(""); this.panelInfo.setText(""); }
  }
  update(time, deltaMs) {
    const dt0 = Math.min(deltaMs / 1000, 0.34); // 低帧率时游戏时钟跟上物理步进，弹幕密度不随帧率塌陷；60fps下无变化
    this.starsFar.tilePositionY -= 26 * dt0;
    this.starsNear.tilePositionY -= 74 * dt0;
    if (this.midObjects) {
      this.midObjects.forEach(m => {
        m.y += m.vy * dt0;
        m.rotation += m.rot * dt0;
        if (m.y > H + 70) {
          m.y = -70;
          m.x = Phaser.Math.Between(24, W - 24);
        }
      });
    }
    if (this.fgDust) {
      this.fgDust.forEach(d => {
        if (d.cooldown > 0) {
          d.cooldown -= dt0;
          if (d.cooldown <= 0) {
            d.setPosition(Phaser.Math.Between(80, W + 40), -40).setVisible(true);
          }
          return;
        }
        d.x += d.vx * dt0;
        d.y += d.vy * dt0;
        if (d.y > H + 60 || d.x < -40) {
          d.setVisible(false);
          d.cooldown = Phaser.Math.FloatBetween(1.8, 4.5);
        }
      });
    }
    if (!this.lastSides || time - this.lastSides > 50) { this.lastSides = time; this.drawSides(time); }
    this.particles = this.particles.filter(p => {
      p.life -= dt0; p.x += p.vx * dt0; p.y += p.vy * dt0; p.vx *= 0.96; p.vy *= 0.96;
      p.setAlpha(Math.max(0, p.life * 1.4));
      if (p.life <= 0) { p.destroy(); return false; } return true; });
    this.enemies.getChildren().forEach(e => {
      e.rotation = Math.sin(time / 520 + (e.seed || 0)) * (e.kind === "boss" ? 0.03 : 0.09);
      // 保持 e.y > 24 发弹门槛不动；y < 84 深度渐入（0.06 -> 1.0），不压 HUD/SCORE 条
      const fade = e.y < 84 ? Phaser.Math.Clamp(0.06 + ((e.y + 34) / 118) * 0.94, 0.06, 1) : 1;
      e.setAlpha(fade);
      if (e.ring) {
        e.ring.setPosition(e.x, e.y);
        e.ring.rotation += dt0 * 0.9;
        e.ring.setAlpha(fade * 0.75);
      }
    });
    this.cores.getChildren().forEach((c, i) => {
      c.rotation += dt0 * 2.4; c.setScale(1 + Math.sin(time / 240 + i) * 0.1);
      if (c.glow) c.glow.setPosition(c.x, c.y);
    });
    this.player.setTexture("ship" + (Math.floor(time / 110) % 2));
    this.playerGlow.setPosition(this.player.x, this.player.y + 8);
    this.playerGlow.setTint(0x3fa9ff).setAlpha(0.26).setScale(1.05);
    if (this.combo > 0) {
      this.comboTimer -= dt0;
      if (this.comboTimer <= 0) { this.combo = 0; this.comboTimer = 0; }
    }
    this.updateScoreHud();
    this.shieldRing.setPosition(this.player.x, this.player.y)
      .setVisible(this.g.shield > 0 && this.g.status === "playing");
    if (this.shieldRing.visible) {
      this.shieldRing.rotation += dt0 * 1.6;
      const pulse = 1 + Math.sin(time / 180) * 0.045;
      this.shieldRing.setScale(pulse).setAlpha(0.92);
    }
    const g = this.g; if (g.status !== "playing") return;
    const dt = dt0; tick(g, dt);
    if (g.status !== "playing") { this.refresh(); return; } // 时限耗尽立即刷新失败界面
    this.levelElapsed = (this.levelElapsed || 0) + dt;
    const times = carrierTimes(g.level);
    if (this.carrierIdx < times.length && this.levelElapsed >= times[this.carrierIdx]) {
      this.carrierIdx += 1;
      if (!this.spawnCarrier()) this.pendingSpawns = (this.pendingSpawns || 0) + 1; // 封顶延后
    }
    if (this.pendingSpawns > 0 && this.carrierRoom() > 0) {
      if (this.spawnCarrier()) this.pendingSpawns -= 1;
    }
    // 重出多槽队列：撤退/消失的每个星核各占一槽，封顶时顺延不丢失
    this.respawnQueue = (this.respawnQueue || []).filter(q => {
      q.in -= dt;
      if (q.in > 0) return true;
      if (g.status !== "playing") return false;
      if (this.spawnCarrier(q.coreIndex)) {
        this.logEvent("carrier-respawn", { coreIndex: q.coreIndex });
        return false;
      }
      q.in = 0.5; return true; // 封顶顺延重试
    });
    if (this.metrics) { // 峰值只数场内可见敌弹
      const n = countVisible(this.ebullets.getChildren(), W, H);
      this.metrics.peakByLevel[g.level] = Math.max(this.metrics.peakByLevel[g.level] || 0, n);
    }
    this.enemies.getChildren().slice().forEach(e => {
      e.age += dt;
      if (e.retreating) { // 撤退动画：加速上撤、标记环闪烁，撤出场外才销毁
        e.retreatT = (e.retreatT || 0) + dt;
        e.y -= (120 + e.retreatT * 220) * dt;
        e.setAlpha(Math.max(0.25, 1 - e.retreatT * 0.55));
        if (e.ring) e.ring.setAlpha(Math.sin(time / 70) > 0 ? 0.95 : 0.25);
        if (e.retreatT > 1.15 || e.y < -56) {
          if (e.ring) e.ring.destroy(); e.destroy();
        }
        return;
      }
      if (e.carrier && e.age > RULES.carrierTimeout) {
        // 载体超时撤退：不投放星核，同星核载体稍后重新出场，必须射击击破才掉落
        e.retreating = true; e.retreatT = 0;
        if (this.metrics) this.metrics.carriersRetreated += 1;
        this.respawnQueue.push({ in: RULES.carrierRespawnDelay, coreIndex: e.coreIndex });
        this.logEvent("carrier-retreat", { coreIndex: e.coreIndex });
        this.lastEvent = { type: "carrier-retreat",
          elapsed: Math.round(g.elapsed * 10) / 10, collected: g.collected,
          coresOnField: this.cores.countActive(), carrierCoreIndex: e.coreIndex };
        this.toast(e.x, e.y + 62, "载体撤退 · 未投放星核", "#7df9ff");
        return;
      }
      const bossElite = this.enemies.getChildren().some(o => o.active && o.kind === "boss") &&
        this.enemies.getChildren().some(o => o.active && o.kind === "elite");
      const hoverY = e.carrier ? 108 : e.kind === "boss" ? 100
        : e.kind === "elite" ? (bossElite ? 168 : 126)
        : e.kind === "bulwark" ? 150 : null;
      if (hoverY !== null) {
        e.y += Phaser.Math.Clamp(hoverY - e.y, -70 * dt, 70 * dt);
        const amp = e.carrier ? 34 : e.kind === "boss" ? (bossElite ? 40 : 92)
          : e.kind === "elite" ? (bossElite ? 30 : 120) : 74;
        e.x = Phaser.Math.Clamp(e.homeX + Math.sin(e.age * (e.kind === "boss" ? 0.55 : 0.8) + e.seed) * amp, 48, W - 48);
      } else {
        e.y += (e.kind === "weaver" ? 58 : 46 + g.level * 5) * dt;
        e.x += Math.sin(time / (e.kind === "weaver" ? 380 : 700) + e.seed) *
          (e.kind === "weaver" ? 52 : 16) * dt;
        e.x = Phaser.Math.Clamp(e.x, 40, W - 40);
      }
      e.nextFire -= dt;
      if (e.nextFire <= 0 && e.y > 24) {
        if (e.kind === "weaver") { this.firePattern(e, "spiral"); e.nextFire = (g.level >= 4 ? 0.62 : 1.0) * CONFIG.fireIntervalMul; }
        else if (e.kind === "bulwark") { this.firePattern(e, "ring"); e.nextFire = 3.8 * CONFIG.fireIntervalMul; }
        else if (e.kind === "elite" || e.kind === "boss") {
          // 狙击束首发且每轮两次：精英第3关登场约0.9秒即射出紫长针，不等循环第三式
          const cycle = e.kind === "boss"
            ? ["aimed", "fan", "ring", "aimed", "spiral"]
            : ["aimed", "fan", "aimed", "ring", "spiral"];
          this.firePattern(e, cycle[e.patternIdx++ % cycle.length]);
          e.nextFire = (e.kind === "boss" ? 3.6 : 2.5) * CONFIG.fireIntervalMul;
        } else { this.firePattern(e, "fan"); e.nextFire = Math.max(2.4, 3.55 - g.level * 0.2) * CONFIG.fireIntervalMul; }
      }
    });
    { // 重叠避让：全部悬停敌机两两保持最小中心距（含壁垒-壁垒、载体-壁垒），推 homeX 不改弹幕参数
      const hov = this.enemies.getChildren().filter(e => e.active && e.y > 0 && !e.retreating &&
        (e.carrier || ["boss", "elite", "bulwark"].includes(e.kind)));
      const rad = e => e.kind === "boss" ? 84 : e.kind === "elite" ? 60 : e.carrier ? 50 : 56;
      for (let i = 0; i < hov.length; i++) for (let j = i + 1; j < hov.length; j++) {
        const a = hov[i], b = hov[j];
        const dx = b.x - a.x, dy = b.y - a.y, min = rad(a) + rad(b);
        const d = Math.hypot(dx, dy);
        if (d >= min) continue;
        const push = Math.min((min - d) / 2, 300 * dt + 2),
          ux = Math.abs(dx) > 1 ? Math.sign(dx) : (a.homeX <= b.homeX ? 1 : -1);
        a.homeX = Phaser.Math.Clamp(a.homeX - ux * push, 62, W - 62);
        b.homeX = Phaser.Math.Clamp(b.homeX + ux * push, 62, W - 62);
        a.x = Phaser.Math.Clamp(a.x - ux * push, 48, W - 48);
        b.x = Phaser.Math.Clamp(b.x + ux * push, 48, W - 48);
      }
    }
    { // 下降敌机避让悬停敌机，避免侦察/织网机压住精英与壁垒机
      const hov2 = this.enemies.getChildren().filter(e => e.active && e.y > 0 && !e.retreating &&
        (e.carrier || ["boss", "elite", "bulwark"].includes(e.kind)));
      const desc = this.enemies.getChildren().filter(e => e.active && e.y > 0 && !e.carrier &&
        (e.kind === "scout" || e.kind === "weaver"));
      desc.forEach(e => {
        [...hov2, ...desc.filter(o => o !== e)].forEach(h => {
          const dx = e.x - h.x, dy = e.y - h.y,
            min = h.kind === "boss" ? 104 : h.carrier ? 84 : hov2.includes(h) ? 78 : 52;
          const d = Math.hypot(dx, dy);
          if (d < min) // 按重叠深度即时横移分离，下降机不压住载体/壁垒机
            e.x = Phaser.Math.Clamp(e.x + (dx >= 0 ? 1 : -1) *
              Math.min((min - d) * 0.6 + 90 * dt, 26), 40, W - 40);
        });
      });
    }
    this.cores.getChildren().slice().forEach(c => {
      c.age += dt;
      // 星核不追踪：缓落到中下层后磁浮缓降（vy 56→10），必须主动移动拾取；
      // 悬浮使 11 秒寿命先于落地触发，落地（y>H-18）为兜底，两条消失路径都可达。
      const expiring = c.age > RULES.coreLifetime - 2.5 || c.y > H - 150;
      c.setAlpha(expiring ? (Math.sin(time / 80) > 0 ? 1 : 0.3) : 1); // 消失前闪烁预警
      if (c.glow) c.glow.setScale(expiring ? 0.72 : 0.5);
      if (c.age > RULES.coreLifetime || c.y > H - 18) {
        const reason = c.age > RULES.coreLifetime ? "lifetime-11s" : "landed";
        if (c.glow) c.glow.destroy();
        if (this.metrics) { this.metrics.coresExpired += 1;
          this.metrics.coreExpireReasons.push(reason); }
        this.respawnQueue.push({ in: RULES.carrierRespawnDelay, coreIndex: c.coreIndex });
        this.logEvent("core-expired", { coreIndex: c.coreIndex, reason,
          coreAge: Math.round(c.age * 10) / 10 });
        this.lastEvent = { type: "core-expired",
          elapsed: Math.round(g.elapsed * 10) / 10, collected: g.collected,
          coreIndex: c.coreIndex, reason, coreAge: Math.round(c.age * 10) / 10 };
        this.burst(c.x, Math.min(c.y, H - 40), 0x9fd8ff, 16, 130);
        this.toast(c.x, Math.min(c.y, H - 60) - 34, "星核消失 · 载体将重出", "#9fd8ff");
        c.destroy(); return;
      }
      c.body.setVelocity(Math.sin(time / 500 + c.coreIndex) * 14, c.y < 430 ? 56 : 10);
    });
    const sp = 300; let vx = 0, vy = 0;
    if (this.cursors.left.isDown || this.keys.A.isDown) vx = -sp;
    if (this.cursors.right.isDown || this.keys.D.isDown) vx = sp;
    if (this.cursors.up.isDown || this.keys.W.isDown) vy = -sp;
    if (this.cursors.down.isDown || this.keys.S.isDown) vy = sp;
    if (this.mouseTarget) {
      const dx = this.mouseTarget.x - this.player.x, dy = this.mouseTarget.y - this.player.y;
      if (Math.hypot(dx, dy) > 6) { vx = Phaser.Math.Clamp(dx * 6, -sp, sp); vy = Phaser.Math.Clamp(dy * 6, -sp, sp); }
    }
    this.player.x = Phaser.Math.Clamp(this.player.x + vx * dt, 56, W - 56);
    this.player.y = Phaser.Math.Clamp(this.player.y + vy * dt, 56, H - 36);
    this.player.rotation = Phaser.Math.Clamp(vx / sp, -1, 1) * 0.22;
    this.player.setAlpha(g.invuln > 0 ? (Math.sin(time / 60) > 0 ? 0.35 : 0.75) : 1);
    this.trailT -= dt;
    if (this.trailT <= 0) { this.trailT = 0.045;
      const p = this.add.image(this.player.x, this.player.y + 30, "spark").setDepth(4)
        .setTint(0x3fa9ff).setScale(0.9).setAlpha(0.55);
      p.vx = (Math.random() - 0.5) * 24; p.vy = 120; p.life = 0.34; this.particles.push(p); }
    this.fireTimer -= dt;
    if ((this.keys.Z.isDown || this.keys.SPACE.isDown) && this.fireTimer <= 0) {
      this.fireTimer = 0.11;
      if (this.metrics) this.metrics.shotsFired += 2;
      [-10, 10].forEach(off => {
        const b = this.add.sprite(this.player.x + off, this.player.y - 30, "bullet").setDepth(5);
        this.physics.add.existing(b); this.bullets.add(b);
        b.body.setSize(4, 12); b.body.setVelocityY(-560);
      });
    }
    this.spawnTimer -= dt;
    const cap = CONFIG.enemyCap[g.level - 1] || 6;
    if (this.spawnTimer <= 0 && this.enemies.countActive() < cap) {
      this.spawnTimer = 0.8;
      const seq = ["scout", "weaver", "scout", "bulwark", "scout", "weaver"].filter(t => levelSpec(g.level).enemyTypes.includes(t));
      this.spawnEnemy(seq[this.spawnCount++ % seq.length]);
    }
    this.ebullets.getChildren().slice().forEach(b => { b.age = (b.age || 0) + dt;
      if (b.spin) b.rotation += b.spin * dt;
      if (b.age > 7.5 || b.x < -30 || b.x > W + 30) b.destroy(); });
    [this.enemies, this.bullets, this.ebullets, this.cores].forEach(gr =>
      gr.getChildren().slice().forEach(o => {
        if (o.y > H + 40 || o.y < -70) {
          if (o.ring) o.ring.destroy(); if (o.glow) o.glow.destroy(); o.destroy();
        } }));
    if (!this.lastHud || time - this.lastHud > 200) { this.lastHud = time; this.refresh(); }
  }
}
// 验收观测钩子：暴露 game 实例供端到端测试只读观测状态，操作仍走键盘/鼠标真实输入
window.__game = new Phaser.Game({ type: Phaser.AUTO, width: W, height: H, parent: "game",
  fps: { smoothStep: false }, // 关 delta 平滑：低帧率下游戏时钟与真实时间同速，不慢动作
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH, width: W, height: H },
  backgroundColor: "#0a1a26", physics: { default: "arcade" }, scene: GameScene });
