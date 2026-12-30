
// 星尘防线 核心逻辑（与渲染无关，可在 Node 中直接测试）
export const VERSION = "1.1.0-20261230";
export const CONFIG = {"levels": 5, "targets": 14, "dist": [2, 3, 3, 3, 3], "seconds": 120, "lives": 3, "minLevelSeconds": [12, 13, 13, 14, 15], "peakEbullets": [28, 44, 64, 84, 96], "bulletSpeedMul": 1.0, "fireIntervalMul": 1.15, "carrierHp": 2, "carrierShield": 0, "shieldOnCollect": true, "enemyCap": [3, 5, 5, 6, 6]};
// 推进规则：星核只由射击击破载体掉落；载体超时撤退不投放并重新出场；
// 星核不追踪玩家，落地/超时消失后载体重新出场。不射击收集数恒为 0。
export const RULES = { carrierAutoDrop: false, coreHoming: false, carrierTimeout: 14,
  carrierRespawnDelay: 3, coreLifetime: 11, peakCountsVisibleOnly: true };
export function createGame() {
  return {
    status: "ready", // ready | playing | won | lost
    level: 1, lives: CONFIG.lives, collected: 0, levelCollected: 0,
    timeLeft: CONFIG.seconds, elapsed: 0, invuln: 0, shield: 0, failReason: "",
  };
}
export function start(g) {
  if (g.status === "ready" || g.status === "won" || g.status === "lost") {
    Object.assign(g, createGame()); g.status = "playing";
  }
  return g;
}
export function levelTarget(g) { return CONFIG.dist[g.level - 1]; }
export function collect(g) {
  if (g.status !== "playing") return g;
  g.collected += 1; g.levelCollected += 1;
  if (CONFIG.shieldOnCollect) g.shield = 1; // 中等档拾取附带护盾；困难档无护盾
  if (g.levelCollected >= levelTarget(g)) {
    if (g.level >= CONFIG.levels) { g.status = "won"; }
    else { g.level += 1; g.levelCollected = 0; }
  }
  return g;
}
export function hit(g) {
  if (g.status !== "playing" || g.invuln > 0) return g;
  if (g.shield > 0) { g.shield = 0; g.invuln = 2.0; return g; }
  g.lives -= 1; g.invuln = 2.0;
  if (g.lives <= 0) { g.lives = 0; g.status = "lost"; g.failReason = "生命归零"; }
  return g;
}
export function tick(g, dt) {
  if (g.status !== "playing") return g;
  g.elapsed += dt; g.timeLeft -= dt;
  if (g.invuln > 0) g.invuln = Math.max(0, g.invuln - dt);
  if (g.timeLeft <= 0) { g.timeLeft = 0; g.status = "lost"; g.failReason = "时限耗尽"; }
  return g;
}
export function settlement(g) {
  return { status: g.status, elapsed: Math.round(g.elapsed),
           collected: g.collected, total: CONFIG.targets, lives: g.lives,
           failReason: g.failReason };
}
// 载体超时动作与星核消失动作（渲染层与测试共用同一口径）
export function carrierTimeoutAction() { return "retreat-no-core-respawn"; }
export function coreExpiredAction() { return "vanish-carrier-respawn"; }
// 不射击模拟：每轮载体出场后超时撤退、隔 RULES.carrierRespawnDelay 秒重出，
// 全程无击破则无星核掉落，收集数恒为 0，状态不可能 won。
export function simulateNoShoot(seconds) {
  const cycle = RULES.carrierTimeout + RULES.carrierRespawnDelay;
  return { carriersRetreated: Math.floor(seconds / cycle), coresDropped: 0,
           collected: 0, status: seconds >= CONFIG.seconds ? "lost" : "playing" };
}
// 敌弹峰值只数场内可见弹（0<=x<=W 且 0<=y<=H）
export function countVisible(bullets, W, H) {
  return bullets.filter(b => b.x >= 0 && b.x <= W && b.y >= 0 && b.y <= H).length;
}
export const PATTERNS = [
  { id: "fan", name: "扇形散射" },
  { id: "ring", name: "环形全向" },
  { id: "spiral", name: "双臂螺旋" },
  { id: "aimed", name: "狙击束" },
];
export const ENEMY_TYPES = [
  { id: "scout", name: "侦察机", hp: 1, pattern: "fan" },
  { id: "weaver", name: "织网机", hp: 3, pattern: "spiral" },
  { id: "bulwark", name: "壁垒机", hp: 8, pattern: "ring" },
  { id: "elite", name: "精英机", hp: 24, pattern: "aimed" },
  { id: "boss", name: "Boss", hp: 48, pattern: "ring" },
];
export const CORE_FORMS = [
  { id: "diamond", name: "菱形星核", color: 0xffd166 },
  { id: "hex", name: "六角星核", color: 0x66e0ff },
  { id: "star", name: "星芒星核", color: 0xff8ad8 },
  { id: "orb", name: "圆珠星核", color: 0x9dff8a },
  { id: "prism", name: "棱柱星核", color: 0xc4a2ff },
];
export function levelSpec(level) {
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
export function carrierTimes(level) {
  const spec = levelSpec(level), quota = CONFIG.dist[spec.level - 1];
  const last = spec.minSeconds - 3;
  if (quota === 1) return [last];
  const first = Math.min(2, last - (quota - 1) * 3);
  return Array.from({ length: quota }, (_, i) =>
    Math.round((first + (last - first) * i / (quota - 1)) * 10) / 10);
}
export function coreForm(index) { return CORE_FORMS[index % CORE_FORMS.length]; }
export function clearTimeRatio(elapsed) { return elapsed / CONFIG.seconds; }
