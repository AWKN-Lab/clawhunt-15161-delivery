// 《星尘防线》起始工程：可运行场景与物理占位齐全，核心规则留有明确缺口。
// TODO-1 实现 5 关推进与每关目标物分布 [2, 3, 3, 3, 3]（共 14 个）。
// TODO-2 实现单局时限 120 秒、生命 3 点与失败判定。
// TODO-3 实现目标物全收集后的结算（用时、收集数、剩余生命）与重试入口。
class StarterScene extends Phaser.Scene {
  create() {
    this.player = this.add.rectangle(240, 560, 26, 26, 0x66ccff);
    this.physics.add.existing(this.player);
    this.player.body.setCollideWorldBounds(true);
    this.player.body.allowGravity = false;
    this.add.text(240, 320, "星尘防线 起始工程\n方向键移动验证场景\n按 demand.md 补齐 TODO-1 至 TODO-3",
      { fontSize: "20px", color: "#ffffff", align: "center" }).setOrigin(0.5);
    // 物理占位：敌机/星核占位体 + 玩家碰撞组，玩家可方向键移动、空格占位射击
    const foe = this.add.rectangle(240, 150, 44, 32, 0xff8a5a);
    this.physics.add.existing(foe); foe.body.allowGravity = false;
    const core = this.add.circle(150, 240, 12, 0xffe27a);
    this.physics.add.existing(core); core.body.allowGravity = false;
    this.physics.add.overlap(this.player, core, () => core.destroy());
    this.cursors = this.input.keyboard.createCursorKeys();
    this.keys = this.input.keyboard.addKeys("SPACE,ENTER");
    this.hud = this.add.text(14, 10, "关卡 1  星核 0  时间 --  生命 3（占位 HUD）",
      { fontSize: "14px", color: "#eaf2ff" });
  }
  update() {
    const sp = 260; let vx = 0, vy = 0;
    if (this.cursors.left.isDown) vx = -sp;
    if (this.cursors.right.isDown) vx = sp;
    if (this.cursors.up.isDown) vy = -sp;
    if (this.cursors.down.isDown) vy = sp;
    this.player.body.setVelocity(vx, vy);
  }
}
new Phaser.Game({ type: Phaser.AUTO, width: 480, height: 640, parent: "game",
  backgroundColor: "#10142b", physics: { default: "arcade" }, scene: StarterScene });
