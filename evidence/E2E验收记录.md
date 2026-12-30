# E2E 验收记录 #15161 《星尘防线》（2026-12-30 冲88整改现行版）

- 版本 1.1.0-20261230；run ID：f225a328-c180-4cb6-ac48-09049120c7e0；bundleSha256 5f0fc09281a395c377e3be002231b7fea0b9d9bc8fd1f88b8cfca344398d90ad，与 solution/src/bundle.js 实算一致，主批截图同批晚于 bundle。第二种子 run ID：a860a1d9-d13c-48c5-9f0a-f8d42799117d，同一 bundle 哈希，日志 evidence/e2e-log-seed2.json，截图带 -seed2 后缀。
- 方法：真实浏览器（无头 Chromium）输入：点击开始、WASD/Z 输入探针、空格射击、鼠标拖动移动通关；状态只读观测，不改游戏状态。bot 为状态观测型真实输入，人手难度未独立实测。
- 输入探针（inputProbe）：点击开始 status=playing；W dy=-176、A dx=-181、S dy=+153、D dx=+144；Z 射击 shotsFired 0→8。失败后点击重试（retryAfterFailure method=mouse-click）干净重开。
- 结果：通关用时 94 秒 / 时限 120 秒，收集 14/14，剩余生命 3，总分 15100，最高连击 19。真实/游戏比 1.00（主轮真实 89 秒，主轮游戏时长为通关时刻减探针结束时刻 5.5 秒；关 Phaser delta 平滑后低帧率时钟与真实同速，断言比值 ≤1.1）。
- 第二种子：通关用时 109 秒，收集 14/14，剩余生命 3，总分 27100，最高连击 42；真实 109 秒、真实/游戏比 1.01；第4关峰值 110（metrics 逐帧计数，seed2 峰值帧截图未触发阈值，峰值以日志 peakByLevel 为准）。
- 峰值（metrics.peakByLevel，场内可见弹）：第1关 23、第2关 69、第3关 84、第4关 109、第5关 115。shot-06 当帧可见弹 95 发、狙击针 4 发、敌机最小中心距 159px、任一敌机 78px 内环弹最多 11 发。
- 载体封顶：同屏载体+场内星核不超过本关剩余配额（第1关配额 2），metrics.maxCarriersOnScreen=2；metrics.events 37 条，collect 事件 level 记切关前关卡，每关配额 [2,3,3,3,3] 在日志 levelQuotas 与 transitions 逐条标注。
- 重试全字段：通关后回车重试 status=playing、收集 0、生命 3、第1关、timeLeft 119、shield 0、elapsed 0.5、残弹 0；失败轮生命归零 6 秒；失败后点击重试同口径干净。页面异常 []。
- 分支探针轮：载体撤退 16 秒（不投放）；星核消失 30 秒，消失原因 lifetime-11s；撞击载体 43 秒不掉核、载体存活；护盾抵伤 64 秒生命不减；超时失败 120 秒收集 5/14。
- 一致性：logic.mjs 与 bundle.js 逻辑段去 export 后逐字全等，run_tests consistency 行断言绑定，VERSION 1.1.0-20261230 三处同值（logic、bundle、ENV）。
- 干净环境：evidence/干净环境启动记录.md，全新目录解包、逻辑测试十行 PASS、starter 与 solution 均可启动无异常，首屏 shot-clean-boot.png。
- 复现：node tests/run_tests.mjs；node tests/e2e_bot.mjs [端口]；第二种子 node tests/e2e_bot.mjs [端口] seed2；node tests/clean_boot.mjs [端口]。断言不达标退出码非 0。
