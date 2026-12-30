# 运行环境说明

- 交付版本：1.1.0-20261230（logic.mjs 与 bundle.js 内 VERSION 同值，run_tests consistency 行断言绑定）。

- 运行方式：浏览器直接打开 `solution/index.html`（离线可用，Phaser 库随包在 `solution/vendor/`）。
- 起始工程：浏览器打开 `starter/index.html`。
- 窗口尺寸：480 x 640。
- 测试命令：在本目录执行 `node tests/run_tests.mjs`，预期输出 PASS flow、PASS count、PASS boundary、PASS completion、PASS noshoot、PASS retry、PASS visible、PASS visual、PASS consistency、PASS medium 十行，退出码 0。端到端：`node tests/e2e_bot.mjs [端口]`（需本机 Chromium，真实键盘/鼠标输入，输赢断言不达标退出码非 0，日志与截图写入 evidence/）。
- 实测环境：本机无头 Chromium 打开参考成品截图验收，记录见 `evidence/渲染验收记录.md` 与 `evidence/干净环境启动记录.md`（`node tests/clean_boot.mjs [端口]` 全新目录解包验证）。

- 无 demo/作弊后门：成品不含自动开局参数，验收观测钩子 `window.__game` 只读状态，操作走真实输入。
