import {launch,newPage,sleep} from "./cdp.mjs";
import fs from "node:fs";
import crypto from "node:crypto";
const pid="15161", port=+(process.argv[2]||9400), seed2=process.argv[3]==="seed2";
const shotSuffix=seed2?"-seed2":"";
const base=new URL("..",import.meta.url).pathname.replace(/\/$/,"");
const {proc}=await launch(port);
const page=await newPage(port,`file://${base}/solution/index.html`);
const snap=()=>page.eval(`(()=>{const s=window.__game.scene.scenes[0];
 const arr=g=>g.getChildren().filter(o=>o.active).map(o=>[Math.round(o.x),Math.round(o.y),
   Math.round(o.body?o.body.velocity.x:0),Math.round(o.body?o.body.velocity.y:0),
   o.kind||o.pattern||"",o.hp||0,o.carrier?1:0,o.coreIndex??-1,
   Math.round((o.age||0)*10)/10,o.retreating?1:0]);
 const foes=s.enemies.getChildren().filter(o=>o.active&&o.y>0);
 let minEnemyDist=999; for(let i=0;i<foes.length;i++)for(let j=i+1;j<foes.length;j++)
   minEnemyDist=Math.min(minEnemyDist,Math.hypot(foes[i].x-foes[j].x,foes[i].y-foes[j].y));
 const ringBs=s.ebullets.getChildren().filter(b=>b.active&&b.pattern==="ring");
 const ringNearEnemyMax=foes.reduce((m,e)=>Math.max(m,
   ringBs.filter(b=>Math.hypot(b.x-e.x,b.y-e.y)<78).length),0);
 return {g:{...s.g},player:[Math.round(s.player.x),Math.round(s.player.y)],
 cores:arr(s.cores),enemies:arr(s.enemies),ebullets:arr(s.ebullets),
 visible:s.ebullets.getChildren().filter(b=>b.active&&b.x>=0&&b.x<=480&&b.y>=0&&b.y<=640).length,
 metrics:s.metrics?{peakByLevel:s.metrics.peakByLevel,patternsSeen:s.metrics.patternsSeen,enemyTypesSeen:s.metrics.enemyTypesSeen,coreFormsSeen:s.metrics.coreFormsSeen,shotsFired:s.metrics.shotsFired,shotsHit:s.metrics.shotsHit,carriersRetreated:s.metrics.carriersRetreated,coresExpired:s.metrics.coresExpired,shieldBlocks:s.metrics.shieldBlocks,carrierShieldHits:s.metrics.carrierShieldHits,maxCombo:s.metrics.maxCombo,finalScore:s.metrics.finalScore,maxCarriersOnScreen:s.metrics.maxCarriersOnScreen,carrierCapBlocks:s.metrics.carrierCapBlocks,coreExpireReasons:s.metrics.coreExpireReasons}:null,banner:s.banner.text,hud:s.hud.text,
 lastEvent:s.lastEvent||null,lastCarrierRam:s.lastCarrierRam||null,
 shieldRingVisible:!!(s.shieldRing&&s.shieldRing.visible),
 minEnemyDist:Math.round(minEnemyDist),ringNearEnemyMax,
 levelBanner:{text:s.levelBanner.text,width:Math.round(s.levelBanner.width*s.levelBanner.scaleX)}};})()`);
const log={pid,runId:crypto.randomUUID(),
 method:"真实浏览器输入（点击开始、WASD/Z探针、回车重试、空格射击、鼠标拖动移动），状态只读观测，不改游戏状态",
 hardTargets:{patternsMin:4,aimedRequired:true,level2PeakVisibleMin:40,level4PeakVisibleMin:80,clearTimeRatioMin:0.5},
 peakDefinition:"visible-only 0<=x<=480,0<=y<=640",
 levelQuotas:[2,3,3,3,3],
 peakByLevel:{},transitions:[]};
let canvasRect=await page.eval(`(()=>{const r=document.querySelector('canvas').getBoundingClientRect();
 return {left:r.left,top:r.top,width:r.width,height:r.height};})()`);
log.canvasRect=canvasRect;
log.seed=seed2?"seed2-second-run":"main";
const toPage=(gx,gy)=>[canvasRect.left+gx*canvasRect.width/480,canvasRect.top+gy*canvasRect.height/640];
let s=await snap(); log.initial=s;
await page.shot(`${base}/evidence/shot-01-open${shotSuffix}.png`);
// 输入探针：点击开始 + WASD 四向移动 + Z 射击，行为证据入日志（主轮随后接管同一局）
if(seed2){ const [cx,cy]=toPage(240,400);
  await page.mouse("mousePressed",cx,cy,1); await sleep(120);
  await page.mouse("mouseReleased",cx,cy,0); await sleep(300); }
else {
  const ip={method:"真实输入：画布点击开始，W/A/S/D 各按住约0.45秒记位移，Z 按住约0.6秒记 shotsFired 增量"};
  const [cx,cy]=toPage(240,400);
  await page.mouse("mousePressed",cx,cy,1); await sleep(120);
  await page.mouse("mouseReleased",cx,cy,0); await sleep(300);
  let q=await snap(); ip.clickStart={status:q.g.status,player:q.player};
  ip.moves={};
  for(const [name,key,code,vk] of [["W","w","KeyW",87],["A","a","KeyA",65],["S","s","KeyS",83],["D","d","KeyD",68]]){
    const before=(await snap()).player;
    await page.keyDown(key,code,vk); await sleep(450); await page.keyUp(key,code,vk);
    await sleep(80); const after=(await snap()).player;
    ip.moves[name]={before,after,dx:after[0]-before[0],dy:after[1]-before[1]};
  }
  const firedBefore=(await snap()).metrics?.shotsFired||0;
  await page.keyDown("z","KeyZ",90); await sleep(600); await page.keyUp("z","KeyZ",90);
  await sleep(80);
  ip.zShoot={shotsFiredBefore:firedBefore,shotsFiredAfter:(await snap()).metrics?.shotsFired||0};
  log.inputProbe=ip;
  console.log("INPUTPROBE",JSON.stringify(ip));
}
await page.keyDown(" ","Space",32);
await page.mouse("mousePressed",...toPage(240,560),1);
let held=null, heldY=null, lastPlayerX=240;
async function steer(tx){
  const dx=tx-lastPlayerX;
  const want=dx<-7?"ArrowLeft":dx>7?"ArrowRight":null;
  if(want!==held){
    if(held) await page.keyUp(held,held,held==="ArrowLeft"?37:39);
    if(want) await page.keyDown(want,want,want==="ArrowLeft"?37:39);
    held=want;
  }
}
async function steerY(wantY){
  if(wantY!==heldY){ if(heldY)await page.keyUp(heldY,heldY,heldY==="ArrowUp"?38:40);
    if(wantY)await page.keyDown(wantY,wantY,wantY==="ArrowUp"?38:40); heldY=wantY; }
}
let lastLevel=1,lastCollected=0,lastLives=3,shotLevel=false,shotL2=false,shotL4=false;
const gameElapsedAtMainStart=(await snap()).g.elapsed;
log.gameElapsedAtMainStart=Math.round(gameElapsedAtMainStart*10)/10;
const t0=Date.now(), limitMs=360000;
while(Date.now()-t0<limitMs){
  s=await snap();
  if(s.g.collected!==lastCollected){ log.transitions.push({type:"collect",collected:s.g.collected,level:lastLevel,quota:log.levelQuotas[lastLevel-1],gameElapsed:Math.round(s.g.elapsed)}); lastCollected=s.g.collected; }
  if(s.g.level!==lastLevel){ log.transitions.push({type:"level",from:lastLevel,to:s.g.level,collected:s.g.collected,fromQuota:log.levelQuotas[lastLevel-1],toQuota:log.levelQuotas[s.g.level-1],gameElapsed:Math.round(s.g.elapsed)});
    if(!shotLevel){await page.shot(`${base}/evidence/shot-03-level-switch${shotSuffix}.png`);shotLevel=true;log.levelBanner=s.levelBanner;} lastLevel=s.g.level; }
  if(s.g.lives!==lastLives){ log.transitions.push({type:"hit",lives:s.g.lives,gameElapsed:Math.round(s.g.elapsed)}); lastLives=s.g.lives; }
  if(!shotL2&&s.g.level===2&&s.visible>=50){
    await page.shot(`${base}/evidence/shot-02-running${shotSuffix}.png`); shotL2=true;
    log.transitions.push({type:"shot-level2-peak",visibleEbullets:s.visible}); }
  const aimedVisible=s.ebullets.filter(b=>b[4]==="aimed"&&b[0]>=0&&b[0]<=480&&b[1]>=120&&b[1]<=580).length;
  if(!shotL4&&s.g.level===4&&s.visible>=95&&aimedVisible>=3&&
     s.minEnemyDist>=44&&s.ringNearEnemyMax<=14){
    await page.shot(`${base}/evidence/shot-06-level4-peak${shotSuffix}.png`); shotL4=true;
    log.transitions.push({type:"shot-level4-peak",visibleEbullets:s.visible,aimedVisible});
    log.level4BulletPatterns=[...new Set(s.ebullets.map(b=>b[4]).filter(Boolean))];
    log.level4AimedVisible=aimedVisible;
    log.shot06Quality={minEnemyDist:s.minEnemyDist,ringNearEnemyMax:s.ringNearEnemyMax,
      visibleEbullets:s.visible,aimedVisible}; }
  if(s.g.status==="won"||s.g.status==="lost") break;
  const [px,py]=s.player; lastPlayerX=px;
  const core=s.cores[0];
  const carrier=s.enemies.find(e=>e[6]&&!e[9]);
  const foe=carrier||s.enemies.filter(e=>e[1]>40).sort((a,b)=>(a[5]-b[5])||Math.abs(a[0]-px)-Math.abs(b[0]-px))[0];
  let goal=240, goalY=545;
  if(core){goal=core[0];goalY=Math.max(400,Math.min(600,core[1]+14));}
  else if(foe) goal=foe[0];
  // 方向搜索：模拟 0.2/0.45 秒后玩家与敌弹位置，选最安全且朝目标的方向
  let tx=goal,ty=goalY,best=-1e18;
  const goalW=(core?11:carrier?9:1.3)*(s.g.invuln>0||s.g.shield?1.7:1);
  const bulletW=(core?0.28:carrier?0.38:1)*(s.g.lives<=1?1.8:1);
  for(let ai=0;ai<16;ai++) for(const spd of [0,170,300]){
    const ang=ai*Math.PI/8, vx=Math.cos(ang)*spd, vy=Math.sin(ang)*spd;
    const cx=Math.max(64,Math.min(416,px+vx*0.45));
    const cy=Math.max(400,Math.min(600,py+vy*0.45));
    let score=-Math.abs(cx-goal)*goalW-Math.abs(cy-goalY)*(core?3.2:0.45);
    for(const [bx,by,bvx,bvy] of s.ebullets){
      for(const t of [0.15,0.32,0.55]){
        const qx=Math.max(64,Math.min(416,px+vx*t)), qy=Math.max(400,Math.min(600,py+vy*t));
        const dd=Math.hypot(bx+bvx*t-qx,by+bvy*t-qy);
        if(dd<140) score-=(dd<26?12000:dd<55?3400:dd<90?900:220)*bulletW;
      }
    }
    for(const e of s.enemies){
      const dd=Math.hypot(e[0]-cx,e[1]-cy);
      if(dd<150) score-=(150-dd)*22*bulletW;
    }
    if(score>best){best=score;tx=cx;ty=cy;}
  }
  if(core&&Math.hypot(core[0]-px,core[1]-py)<200){ tx=core[0]; ty=Math.max(380,Math.min(600,core[1]+30)); }
  else if(carrier&&Math.abs(carrier[0]-px)<95){ tx=carrier[0]; ty=545; }
  if(core||carrier){ // 近弹侧闪：目标不变，临时横移躲开最危险敌弹
    let danger=null,dd0=1e9;
    for(const [bx,by,bvx,bvy] of s.ebullets){
      const dd=Math.hypot(bx+bvx*0.32-px,by+bvy*0.32-py);
      if(dd<dd0){dd0=dd;danger=[bx+bvx*0.32,by+bvy*0.32];}
    }
    if(danger&&dd0<58&&s.g.invuln<=0&&!s.g.shield)
      tx=Math.max(64,Math.min(416,px+(px<danger[0]?-84:84)));
  }
  await page.mouse("mouseMoved",...toPage(tx,ty),1);
  await sleep(8);
}
if(held) await page.keyUp(held,held,held==="ArrowLeft"?37:39);
await steerY(null);
await page.mouse("mouseReleased",...toPage(240,560),0);
await page.keyUp(" ","Space",32);
s=await snap(); s.metrics=await page.eval(`window.__game.scene.scenes[0].metrics`); log.final=s;
log.peakByLevel={...(s.metrics?.peakByLevel||{})};
log.peakSource="metrics.peakByLevel 游戏内逐帧场内可见弹计数（唯一口径，bot 不再抽样另计）"; log.realSeconds=Math.round((Date.now()-t0)/1000);
log.clearTimeRatio=s.g.elapsed/(s.g.elapsed+s.g.timeLeft);
log.realToGameRatio=+(log.realSeconds/Math.max(1,s.g.elapsed-gameElapsedAtMainStart)).toFixed(2);
log.bundleSha256=crypto.createHash("sha256")
  .update(fs.readFileSync(`${base}/solution/src/bundle.js`)).digest("hex");
log.shots={level2Peak:shotL2,level4Peak:shotL4};
if(!shotL2) await page.shot(`${base}/evidence/shot-02-running${shotSuffix}.png`);
if(!shotL4) await page.shot(`${base}/evidence/shot-06-level4-peak${shotSuffix}.png`);
await page.shot(`${base}/evidence/shot-04-${s.g.status==="won"?"victory":"end"}${shotSuffix}.png`);
console.log(JSON.stringify({status:s.g.status,collected:s.g.collected,level:s.g.level,lives:s.g.lives,
 gameElapsed:Math.round(s.g.elapsed),clearTimeRatio:+log.clearTimeRatio.toFixed(3),
 peakByLevel:log.peakByLevel,metrics:s.metrics,realSeconds:log.realSeconds,
 realToGameRatio:log.realToGameRatio,transitions:log.transitions,banner:s.banner},null,1));
if(seed2){ log.exceptions=page.exceptions;
  fs.writeFileSync(`${base}/evidence/e2e-log-seed2.json`,JSON.stringify(log,null,2));
  proc.kill();
  const f2=[];
  if(s.g.status!=="won") f2.push("seed2 not won: "+s.g.status);
  if(s.g.collected!==14) f2.push("seed2 collected "+s.g.collected);
  if((log.peakByLevel[4]||0)<80) f2.push("seed2 level4 peak "+(log.peakByLevel[4]||0)+" <80");
  if(log.realToGameRatio>1.1) f2.push("seed2 realToGameRatio "+log.realToGameRatio+" >1.1");
  if(page.exceptions.length) f2.push("seed2 exceptions "+page.exceptions[0]);
  if(f2.length){ console.error("E2E SEED2 FAIL:",f2.join("; ")); process.exit(1); }
  console.log("E2E SEED2 PASS"); process.exit(0); }
// 重试断言：通关后回车必须干净重开（收集清零、生命满、场内无残弹、无页面异常）
await page.key("Enter","Enter",13); await sleep(400);
let rs=await snap();
log.retry={status:rs.g.status,collected:rs.g.collected,level:rs.g.level,lives:rs.g.lives,
  timeLeft:Math.round(rs.g.timeLeft),shield:rs.g.shield,elapsed:Math.round(rs.g.elapsed*10)/10,
  invuln:rs.g.invuln,levelCollected:rs.g.levelCollected,
  visibleEbullets:rs.visible,enemies:rs.enemies.length,cores:rs.cores.length,
  exceptions:page.exceptions};
console.log("RETRY",JSON.stringify(log.retry));
// 失败轮：在重试的新局里主动迎弹，真实扣血至生命归零
const f0=Date.now(); let fs2=rs; held=null;
while(Date.now()-f0<150000){
  fs2=await snap(); if(fs2.g.status==="lost") break;
  const [px,py]=fs2.player; lastPlayerX=px;
  const targets=[...fs2.ebullets,...fs2.enemies].sort((a,b)=>(Math.abs(a[0]-px)+Math.abs(a[1]-py))-(Math.abs(b[0]-px)+Math.abs(b[1]-py)));
  const t=targets[0]||[240,300];
  await steer(Math.max(38,Math.min(442,t[0])));
  await steerY(t[1]<py-10?"ArrowUp":t[1]>py+10?"ArrowDown":null);
  await sleep(60);
}
if(held)await page.keyUp(held,held,held==="ArrowLeft"?37:39);
await steerY(null);
fs2=await snap(); log.failure={status:fs2.g.status,lives:fs2.g.lives,failReason:fs2.g.failReason,banner:fs2.banner,gameElapsed:Math.round(fs2.g.elapsed)};
await page.shot(`${base}/evidence/shot-05-failure.png`);
console.log("FAILURE",JSON.stringify(log.failure));
// 失败后点击重试断言（确认键鼠标路径）
{ const [cx,cy]=toPage(240,400);
  await page.mouse("mousePressed",cx,cy,1); await sleep(120);
  await page.mouse("mouseReleased",cx,cy,0); await sleep(400); }
rs=await snap();
log.retryAfterFailure={method:"mouse-click",status:rs.g.status,collected:rs.g.collected,level:rs.g.level,
  lives:rs.g.lives,timeLeft:Math.round(rs.g.timeLeft),shield:rs.g.shield,
  elapsed:Math.round(rs.g.elapsed*10)/10,invuln:rs.g.invuln,
  visibleEbullets:rs.visible,exceptions:page.exceptions};
console.log("RETRY2",JSON.stringify(log.retryAfterFailure));

// 分支探针轮：在失败后重试的新局里用真实输入依次触发载体撤退、星核消失、
// 护盾分支，最后躲弹至时限耗尽。全程不改游戏状态、不收集通关。
const probe = { method: "真实输入分支探针（鼠标拖动+空格射击），状态只读观测，不改状态、不作弊通关", phases: [] };
log.branchProbe = probe;
{
  const [ppx, ppy] = toPage(240, 560);
  await page.mouse("mousePressed", ppx, ppy, 1);
  let shooting = false;
  const setShoot = async on => { if (on !== shooting) { shooting = on;
    if (on) await page.keyDown(" ", "Space", 32); else await page.keyUp(" ", "Space", 32); } };
  const pickMove = (s2, goalX, goalY, goalW = 2, avoidCore = true) => {
    const [px, py] = s2.player; let best = [240, 560], bs = -1e18;
    const candX = []; for (let x = 64; x <= 416; x += 16) candX.push(x);
    candX.push(Math.max(64, Math.min(416, Math.round(goalX))));
    for (const cx of candX) for (const cy of [455, 510, 560, 600]) {
      let score = -Math.abs(cx - goalX) * goalW - Math.abs(cy - goalY) * 0.7
        - Math.hypot(cx - px, cy - py) * 0.12;
      const damp = (s2.g.invuln > 0 || s2.g.shield) ? 0.25 : 1;
      for (const [bx, by, bvx, bvy] of s2.ebullets) for (const t of [0.18, 0.36, 0.55, 0.8]) {
        const k = Math.min(1, t / 0.55);
        const dd = Math.hypot(bx + bvx * t - (px + (cx - px) * k), by + bvy * t - (py + (cy - py) * k));
        if (dd < 135) score -= (135 - dd) * (135 - dd) * 0.09 * damp;
      }
      for (const e of s2.enemies) { const dd = Math.hypot(e[0] - cx, e[1] - cy);
        if (dd < 120) score -= (120 - dd) * 26; }
      if (avoidCore) for (const c of s2.cores) { const dd = Math.hypot(c[0] - cx, c[1] - cy);
        if (dd < 150) score -= (150 - dd) * 30; }
      if (score > bs) { bs = score; best = [cx, cy]; }
    }
    return best;
  };

  // 方向搜索躲弹（超时轮，与主轮同口径）：模拟未来 0.8 秒选最安全且能对准目标的方向
  const pickDir = (s2, goal, shoot) => {
    const [px, py] = s2.player, goalY = 545;
    const goalW = (shoot ? 3.2 : 0.9) * (s2.g.invuln > 0 || s2.g.shield ? 1.7 : 1);
    const bulletW = (s2.g.lives <= 1 ? 3.4 : 1) * (s2.g.invuln > 0 ? 0.35 : 1);
    let best = [goal, goalY], bs = -1e18;
    for (let ai = 0; ai < 32; ai++) for (const spd of [0, 90, 180, 260, 320]) {
      const ang = ai * Math.PI / 16, vx = Math.cos(ang) * spd, vy = Math.sin(ang) * spd;
      const cx = Math.max(64, Math.min(416, px + vx * 0.45));
      const cy = Math.max(400, Math.min(600, py + vy * 0.45));
      let score = -Math.abs(cx - goal) * goalW - Math.abs(cy - goalY) * 0.45;
      for (const [bx, by, bvx, bvy] of s2.ebullets)
        for (const t of [0.1, 0.2, 0.35, 0.55, 0.8]) {
          const qx = Math.max(64, Math.min(416, px + vx * t));
          const qy = Math.max(400, Math.min(600, py + vy * t));
          const dd = Math.hypot(bx + bvx * t - qx, by + bvy * t - qy);
          if (dd < 130) score -= ((130 - dd) * (130 - dd) * 0.55 + (dd < 30 ? 9000 : 0)) * bulletW;
        }
      for (const e of s2.enemies) {
        const dd = Math.hypot(e[0] - cx, e[1] - cy);
        if (dd < 170) score -= (170 - dd) * 30 * bulletW;
        if (e[1] > 280 && Math.abs(e[0] - cx) < 76) score -= (76 - Math.abs(e[0] - cx)) * 90 * bulletW;
      }
      for (const c of s2.cores) { const dd = Math.hypot(c[0] - cx, c[1] - cy);
        if (dd < 150) score -= (150 - dd) * 36; }
      if (score > bs) { bs = score;
        best = [Math.max(64, Math.min(416, px + vx * 0.35)),
                Math.max(400, Math.min(600, py + vy * 0.35))]; }
    }
    return best;
  };
  const probeUntil = async (timeoutMs, cond, act, hook = null) => {
    const start = Date.now(); let s2 = await snap();
    while (Date.now() - start < timeoutMs) {
      s2 = await snap();
      if (hook) await hook(s2);
      if (cond(s2) || s2.g.status !== "playing") break;
      const m = act(s2);
      await setShoot(!!m.shoot);
      const [mx, my] = toPage(m.tx, m.ty);
      await page.mouse("mouseMoved", mx, my, 1);
      await sleep(30);
    }
    return s2;
  };
  const phaseRec = (name, s2, extra = {}) => probe.phases.push({ name,
    gameElapsed: Math.round(s2.g.elapsed), collected: s2.g.collected, lives: s2.g.lives,
    carriersRetreated: s2.metrics?.carriersRetreated ?? null,
    coresExpired: s2.metrics?.coresExpired ?? null,
    shieldBlocks: s2.metrics?.shieldBlocks ?? null,
    carrierShieldHits: s2.metrics?.carrierShieldHits ?? null, ...extra });
  // A 载体撤退：不射击，躲弹等载体超时撤退（不投放星核）；前后对比帧
  let retreatBefore = null;
  let ps = await probeUntil(100000, s2 => (s2.metrics?.carriersRetreated || 0) >= 1, s2 => {
    const [tx, ty] = pickDir(s2, 240, false); return { tx, ty, shoot: false }; },
  async s2 => { if (retreatBefore) return;
    const carrier = s2.enemies.find(e => e[6] && !e[9]);
    if (carrier && carrier[8] >= 11.5 && !(s2.metrics?.carriersRetreated)) {
      retreatBefore = { carrierAge: carrier[8], carrierCoreIndex: carrier[7],
        carriersRetreated: 0, coresOnField: s2.cores.length, collected: s2.g.collected,
        gameElapsed: Math.round(s2.g.elapsed) };
      await page.shot(`${base}/evidence/shot-07a-carrier-before.png`); } });
  await setShoot(false);
  await page.shot(`${base}/evidence/shot-07-carrier-retreat.png`);
  phaseRec("carrier-retreat", ps, { retreatBefore, retreatAfter: {
    carriersRetreated: ps.metrics?.carriersRetreated, coresOnField: ps.cores.length,
    collected: ps.g.collected, carrierRetreating: ps.enemies.some(e => e[9]),
    lastEvent: ps.lastEvent } });
  console.log("PROBE carrier-retreat", JSON.stringify(probe.phases.at(-1)));
  // B 星核消失：射击击破载体掉核后停火避核，等星核落地/超时消失
  let carrierShieldShot = false, expireBefore = null;
  ps = await probeUntil(130000, s2 => (s2.metrics?.coresExpired || 0) >= 1, s2 => {
    const core = s2.cores[0], carrier = s2.enemies.find(e => e[6] && !e[9]);
    if (pid === "15163" && !carrierShieldShot && (s2.metrics?.carrierShieldHits || 0) >= 1) {
      carrierShieldShot = true;
      page.shot(`${base}/evidence/shot-09-carrier-shield.png`);
    }
    if (core) { const [tx, ty] = pickDir(s2, core[0] < 240 ? 380 : 100, false);
      return { tx, ty, shoot: false }; }
    if (carrier) { const [tx, ty] = pickDir(s2, carrier[0], true);
      return { tx, ty, shoot: true }; }
    const [tx, ty] = pickDir(s2, 240, false); return { tx, ty, shoot: false };
  }, async s2 => { if (expireBefore) return;
    const core = s2.cores[0];
    if (core && core[8] >= 9.5 && !(s2.metrics?.coresExpired)) {
      expireBefore = { coresOnField: s2.cores.length, coreAge: core[8], coreY: core[1],
        coreIndex: core[7], coresExpired: 0, collected: s2.g.collected,
        gameElapsed: Math.round(s2.g.elapsed) };
      await page.shot(`${base}/evidence/shot-08a-core-before.png`); } });
  await setShoot(false);
  await page.shot(`${base}/evidence/shot-08-core-expired.png`);
  phaseRec("core-expired", ps, { expireBefore, expireAfter: {
    coresExpired: ps.metrics?.coresExpired, coresOnField: ps.cores.length,
    collected: ps.g.collected, lastEvent: ps.lastEvent } });
  console.log("PROBE core-expired", JSON.stringify(probe.phases.at(-1)));
  if (pid === "15161") {
    // C 拾取护盾：击破载体拾核得护盾（清晰描边环入镜）
    const collectShield = async () => {
      let q = await probeUntil(130000, s2 => s2.g.shield > 0, s2 => {
        const core = s2.cores[0], carrier = s2.enemies.find(e => e[6] && !e[9]);
        if (core) { if (Math.hypot(core[0]-s2.player[0], core[1]-s2.player[1]) < 130)
            return { tx: core[0], ty: Math.max(400, Math.min(600, core[1] + 20)), shoot: false };
          const [tx, ty] = pickDir(s2, core[0], false); return { tx, ty, shoot: false }; }
        if (carrier) { const [tx, ty] = pickDir(s2, carrier[0], true);
          return { tx, ty, shoot: true }; }
        const foe = s2.enemies.filter(e => !e[6] && e[1] > 40)
          .sort((a, b) => a[5] - b[5])[0];
        if (foe) { const [tx, ty] = pickDir(s2, foe[0], true);
          return { tx, ty, shoot: true }; }
        const [tx, ty] = pickDir(s2, 240, false); return { tx, ty, shoot: false };
      });
      await setShoot(false); return q;
    };
    ps = await collectShield();

    // D 带盾撞击载体不掉星核：真实输入直撞载体（不射击），撞前/撞后对账
    let hitsBeforeRam = ps.metrics?.carrierShieldHits || 0;
    let ramBefore = null, ramBeforeShot = false;
    for (let attempt = 0; attempt < 3 &&
         (ps.metrics?.carrierShieldHits || 0) <= hitsBeforeRam &&
         ps.g.status === "playing"; attempt++) {
      if (!ps.g.shield) ps = await collectShield(); // 盾丢了先补盾再撞，不拿最后一条命硬撞
      hitsBeforeRam = ps.metrics?.carrierShieldHits || 0;
      ramBeforeShot = false;
    ps = await probeUntil(90000, s2 => {
      if ((s2.metrics?.carrierShieldHits || 0) > hitsBeforeRam) return true;
      const carrier = s2.enemies.find(e => e[6] && !e[9]);
      const dist = carrier ? Math.hypot(carrier[0] - s2.player[0],
        carrier[1] - s2.player[1]) : 999;
      return s2.g.shield === 0 && s2.g.lives <= 1 && s2.g.invuln <= 0 && dist > 80;
    }, s2 => {
      const carrier = s2.enemies.find(e => e[6] && !e[9]);
      if (!carrier || carrier[1] < 82) { // 等载体悬停到位再撞，避免在 HUD 后相撞入镜不清
        const [tx, ty] = pickDir(s2, 240, false);
        return { tx, ty, shoot: false }; }
      const dist = Math.hypot(carrier[0] - s2.player[0], carrier[1] - s2.player[1]);
      if (dist < 200) // 无敌帧内接近也记撞前状态，命中计数仍只在无敌结束后的真实接触
        ramBefore = { collected: s2.g.collected, coresOnField: s2.cores.length,
          carrierCoreIndex: carrier[7], carrierHp: carrier[5], lives: s2.g.lives,
          shield: s2.g.shield, carrierShieldHits: hitsBeforeRam,
          distToCarrier: Math.round(dist), gameElapsed: Math.round(s2.g.elapsed) };
      if (s2.g.invuln > 0) { const [tx, ty] = pickDir(s2, carrier[0] < 240 ? 390 : 90, false);
        return { tx, ty, shoot: false }; }
      const core = s2.cores[0];
      if (core && Math.hypot(core[0] - s2.player[0], core[1] - s2.player[1]) < 95) {
        const [tx, ty] = pickDir(s2, carrier[0], false); return { tx, ty, shoot: false }; }
      // 接近段侧闪预判敌弹，末段直撞
      if (dist > 85) {
        let danger = null, dd0 = 1e9;
        for (const [bx, by, bvx, bvy] of s2.ebullets) {
          const dd = Math.hypot(bx + bvx * 0.35 - s2.player[0], by + bvy * 0.35 - s2.player[1]);
          if (dd < dd0) { dd0 = dd; danger = bx + bvx * 0.35; }
        }
        if (danger !== null && dd0 < 52 && !s2.g.shield)
          return { tx: Math.max(64, Math.min(416,
            s2.player[0] + (s2.player[0] < danger ? -95 : 95))),
            ty: Math.max(160, s2.player[1]), shoot: false };
      }
      return { tx: carrier[0], ty: Math.max(70, carrier[1]), shoot: false };
    }, async s2 => { if (ramBeforeShot) return;
      const carrier = s2.enemies.find(e => e[6] && !e[9]);
      if (!carrier || carrier[1] < 82) return;
      const dist = Math.hypot(carrier[0] - s2.player[0], carrier[1] - s2.player[1]);
      if (dist > 60 && dist < 340) { ramBeforeShot = true;
        await page.shot(`${base}/evidence/shot-11a-carrier-ram-before.png`); } });
    }
    if (!ramBefore && ps.lastCarrierRam) // 采样间隔内完成撞击时，用游戏内撞击时刻记录作撞前状态
      ramBefore = { collected: ps.lastCarrierRam.collected,
        coresOnField: ps.lastCarrierRam.coresOnField,
        carrierCoreIndex: ps.lastCarrierRam.carrierCoreIndex,
        carrierHp: ps.lastCarrierRam.carrierHp, lives: ps.lastCarrierRam.livesBefore,
        shield: ps.lastCarrierRam.shieldBefore, carrierShieldHits: hitsBeforeRam,
        distToCarrier: 0, gameElapsed: Math.round(ps.lastCarrierRam.elapsed),
        source: "impact-record" };
    { const [mx, my] = toPage(240, 430); // 撞后退到中场再拍，载体与提示同框可读
      await page.mouse("mouseMoved", mx, my, 1); await sleep(320); }
    await page.shot(`${base}/evidence/shot-11-carrier-ram.png`);
    phaseRec("carrier-ram", ps, { ramBefore, ramAfter: {
      collected: ps.g.collected, coresOnField: ps.cores.length,
      carrierShieldHits: ps.metrics?.carrierShieldHits, lives: ps.g.lives,
      shield: ps.g.shield,
      carrierAlive: ps.enemies.some(e => e[6] &&
        e[7] === (ramBefore?.carrierCoreIndex)),
      lastCarrierRam: ps.lastCarrierRam, lastEvent: ps.lastEvent } });
    console.log("PROBE carrier-ram", JSON.stringify(probe.phases.at(-1)));

    // E 再拾一核补盾，主动迎一发敌弹验护盾抵伤（有盾态/格挡瞬间对比帧）
    ps = await collectShield();
    const livesWithShield = ps.g.lives;
    const blocksBefore = ps.metrics?.shieldBlocks || 0;
    const shieldBefore = { shield: ps.g.shield, lives: ps.g.lives,
      collected: ps.g.collected, shieldRingVisible: ps.shieldRingVisible,
      gameElapsed: Math.round(ps.g.elapsed) };
    await page.shot(`${base}/evidence/shot-09a-shield-on.png`);
    ps = await probeUntil(45000,
      s2 => (s2.metrics?.shieldBlocks || 0) > blocksBefore, s2 => {
      const [px, py] = s2.player;
      const cand = s2.ebullets.filter(b => b[3] > 20 && b[1] < py)
        .map(b => { const t = (py - b[1]) / b[3]; return { x: b[0] + b[2] * t, t }; })
        .filter(c => c.t > 0 && c.t < 2.5 && c.x > 50 && c.x < 430)
        .sort((a, b) => a.t - b.t)[0];
      return { tx: cand ? Math.max(64, Math.min(416, cand.x)) : px, ty: 560, shoot: false };
    });
    await page.shot(`${base}/evidence/shot-09-shield-block.png`);
    phaseRec("shield-block", ps, { livesWithShield, livesAfterBlock: ps.g.lives,
      shieldBefore, shieldAfter: { shield: ps.g.shield, lives: ps.g.lives,
        shieldBlocks: ps.metrics?.shieldBlocks, lastEvent: ps.lastEvent } });
    console.log("PROBE shield-block", JSON.stringify(probe.phases.at(-1)));
  } else {
    phaseRec("carrier-shield", ps, { note: "困难档无拾取护盾，护盾分支为载体先破盾（carrierShieldHits>=3 后才掉核）" });
    console.log("PROBE carrier-shield", JSON.stringify(probe.phases.at(-1)));
  }
  // F 超时失败：射击非载体敌机减密 + 躲弹避核，坚持到时限耗尽（不收集通关）
  ps = await probeUntil(380000, s2 => s2.g.status === "lost", s2 => {
    const [px] = s2.player;
    const core = s2.cores[0], carrier = s2.enemies.find(e => e[6] && !e[9]);
    const foe = s2.enemies.filter(e => !e[6] && e[1] > 40)
      .sort((a, b) => (a[5] - b[5]) || Math.abs(a[0] - px) - Math.abs(b[0] - px))[0];
    // 无盾时主动拾核/击破载体补盾保命（收集数远低于通关线，不构成通关路径）
    if (core && !s2.g.shield)
      return { tx: core[0], ty: Math.max(400, Math.min(600, core[1] + 20)), shoot: false };
    if (carrier && !s2.g.shield && s2.g.collected < 6) {
      const [tx, ty] = pickDir(s2, carrier[0], true); return { tx, ty, shoot: true }; }
    let goalX = foe ? foe[0] : 240, shoot = !!foe;
    if (carrier && Math.abs(carrier[0] - px) < 54) { shoot = false; goalX = carrier[0] < 240 ? 370 : 110; }
    if (core) shoot = false;
    const [tx, ty] = pickDir(s2, goalX, shoot);
    return { tx, ty, shoot };
  });
  await setShoot(false); await sleep(700); ps = await snap();
  await page.shot(`${base}/evidence/shot-10-timeout-failure.png`);
  probe.timeout = { status: ps.g.status, failReason: ps.g.failReason,
    gameElapsed: Math.round(ps.g.elapsed), collected: ps.g.collected, lives: ps.g.lives,
    banner: ps.banner };
  phaseRec("timeout-failure", ps);
  console.log("PROBE timeout", JSON.stringify(probe.timeout));
  const [rpx, rpy] = toPage(240, 560);
  await page.mouse("mouseReleased", rpx, rpy, 0);
}

log.exceptions=page.exceptions;
fs.writeFileSync(`${base}/evidence/e2e-log.json`,JSON.stringify(log,null,2));
proc.kill();
// 输赢断言：任一不达标 exit 非 0
const fails=[]; const TARGETS = pid==="15161"?14:9;
if(s.g.status!=="won") fails.push("final not won: "+s.g.status);
if(s.g.collected!==TARGETS) fails.push("collected "+s.g.collected+" != "+TARGETS);
if((log.peakByLevel[2]||0)<40) fails.push("level2 visible peak "+(log.peakByLevel[2]||0)+" <40");
if((log.peakByLevel[4]||0)<80) fails.push("level4 visible peak "+(log.peakByLevel[4]||0)+" <80");
if(log.clearTimeRatio<0.5) fails.push("clearTimeRatio "+log.clearTimeRatio);
if(log.realToGameRatio>1.1) fails.push("realToGameRatio "+log.realToGameRatio+" >1.1");
if(!s.metrics||s.metrics.patternsSeen.length<4) fails.push("patterns<4");
if(!s.metrics||!s.metrics.patternsSeen.includes("aimed")) fails.push("aimed sniper never fired: "+JSON.stringify(s.metrics?.patternsSeen));
if(!(log.level4BulletPatterns||[]).includes("aimed")) fails.push("shot-06 has no aimed needle: "+JSON.stringify(log.level4BulletPatterns));
if(!s.metrics||!(s.metrics.shotsHit>0)) fails.push("no shots hit (shooting not proven)");
if(log.retry.status!=="playing"||log.retry.collected!==0||log.retry.lives!==3||log.retry.level!==1||
   log.retry.timeLeft<119||log.retry.shield!==0||log.retry.elapsed>1)
  fails.push("retry not clean "+JSON.stringify(log.retry));
if(!log.inputProbe||log.inputProbe.clickStart.status!=="playing")
  fails.push("input probe click start failed "+JSON.stringify(log.inputProbe));
else { const m=log.inputProbe.moves;
  if(!(m.W.dy<-12&&m.A.dx<-12&&m.S.dy>12&&m.D.dx>12))
    fails.push("WASD moves not proven "+JSON.stringify(m));
  if(!(log.inputProbe.zShoot.shotsFiredAfter>log.inputProbe.zShoot.shotsFiredBefore))
    fails.push("Z shoot not proven "+JSON.stringify(log.inputProbe.zShoot)); }
if(!(s.metrics?.maxCarriersOnScreen<=3))
  fails.push("carrier cap exceeded maxOnScreen="+s.metrics?.maxCarriersOnScreen);
if(!log.shot06Quality||log.shot06Quality.visibleEbullets<80)
  fails.push("shot-06 not true peak frame "+JSON.stringify(log.shot06Quality));
if(log.failure.status!=="lost"||log.failure.lives!==0) fails.push("failure round not lost/lives0");
if(log.retryAfterFailure.status!=="playing"||log.retryAfterFailure.collected!==0)
  fails.push("retry after failure not clean");
if(!log.levelBanner||log.levelBanner.width>448) fails.push("level banner overflow "+JSON.stringify(log.levelBanner));
if(!log.branchProbe) fails.push("branch probe missing");
else { const bp=log.branchProbe, ph=n=>bp.phases.find(x=>x.name===n)||{};
  if(!(ph("carrier-retreat").carriersRetreated>=1)) fails.push("probe carrier retreat not triggered");
  if(!(ph("core-expired").coresExpired>=1)) fails.push("probe core expiry not triggered");
  if(pid==="15161"&&!(ph("shield-block").shieldBlocks>=1&&ph("shield-block").livesAfterBlock===ph("shield-block").livesWithShield))
    fails.push("probe shield block not proven "+JSON.stringify(ph("shield-block")));
  if(pid==="15161"){ const ram=ph("carrier-ram");
    if(!(ram.carrierShieldHits>=1&&ram.ramBefore&&ram.ramAfter&&
        ram.ramAfter.carrierShieldHits>ram.ramBefore.carrierShieldHits))
      fails.push("probe carrier ram hits not >0 "+JSON.stringify(ram));
    else {
      if(ram.ramAfter.coresOnField>ram.ramBefore.coresOnField)
        fails.push("carrier ram dropped a core "+JSON.stringify(ram));
      if(ram.ramAfter.collected!==ram.ramBefore.collected)
        fails.push("carrier ram changed collected "+JSON.stringify(ram));
      if(!ram.ramAfter.carrierAlive)
        fails.push("carrier not alive after ram "+JSON.stringify(ram));
    }
    const rt=ph("carrier-retreat"), ex=ph("core-expired"), sh=ph("shield-block");
    if(!(rt.retreatBefore&&rt.retreatAfter?.carriersRetreated>=1&&
        rt.retreatAfter.coresOnField<=rt.retreatBefore.coresOnField))
      fails.push("retreat before/after not proven "+JSON.stringify(rt));
    if(!(ex.expireBefore?.coresOnField>=1&&ex.expireAfter?.coresExpired>=1))
      fails.push("core expiry before/after not proven "+JSON.stringify(ex));
    if(!(ex.expireAfter?.lastEvent?.reason==="lifetime-11s"&&ex.expireAfter?.lastEvent?.coreAge>=11))
      fails.push("core 11s lifetime path not proven "+JSON.stringify(ex.expireAfter));
    if(!(sh.shieldBefore?.shield>=1&&sh.shieldBefore?.shieldRingVisible&&
        sh.shieldAfter?.shield===0&&sh.shieldAfter?.lives===sh.shieldBefore?.lives))
      fails.push("shield before/after not proven "+JSON.stringify(sh));
  }
  if(!log.shot06Quality||log.shot06Quality.minEnemyDist<44||log.shot06Quality.ringNearEnemyMax>14)
    fails.push("shot-06 overlap/ring-stack quality "+JSON.stringify(log.shot06Quality));
  if(pid==="15163"&&!(ph("carrier-shield").carrierShieldHits>=3))
    fails.push("probe carrier shield not proven "+JSON.stringify(ph("carrier-shield")));
  if(!bp.timeout||bp.timeout.status!=="lost"||bp.timeout.failReason!=="时限耗尽")
    fails.push("probe timeout failure not proven "+JSON.stringify(bp.timeout));
  if(bp.timeout&&bp.timeout.collected>=TARGETS) fails.push("probe collected to win (cheat path)");
}
if(page.exceptions.length) fails.push("page exceptions: "+page.exceptions[0]);
if(fails.length){ console.error("E2E FAIL:",fails.join("; ")); process.exit(1); }
console.log("E2E PASS");
