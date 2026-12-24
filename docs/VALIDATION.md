# Yozora 本地验收记录

2026 年 12 月 25 日的 React 19 全站重构见[本轮实现与验收](REACT.md)。下方记录与截图保留为重构前的对照。

2026 年 12 月 24 日，工程构建 `49892b8`，离线包版本 `65620aa60ab8`。主集成负责浏览器、静态发行与容器验收，service 负责服务和负载，visual 负责渲染器，timeline 负责时间、音频和后台。分项基准的运行版本及条件另记在各模块中。主机为 Apple M1 MacBook Air、macOS arm64。浏览器使用 Playwright Chromium 161 和 WebKit 27.2，服务为本机 Go 进程或 Docker Desktop，网络为回环或浏览器强制离线。未接入生产域名、外部授时设备或远端 CI。

[山城桌面](validation/01-winter.png) · [海边小镇](validation/02-coast.png) · [山城竖屏](validation/03-phone.png) · [零点后十秒](validation/04-midnight.png) · [许愿星图](validation/05-wishes.png) · [导演台](validation/06-director.png)

以上是实际程序运行时的截图。01–03 使用上海固定时刻，04 由同源预演界面跳转，05 的心愿由测试会话实际发送和点赞，06 的预览不计入大厅人数。原图仅在 [reference](reference/) 对照。验收检查数字占比、地平线、边缘留白、按钮位置、粒子年份、星图选中态和导演时间轴，未将参考图当作像素基线。后续自动视觉回归仍需项目所有者批准首版基线。

| 用例 | 本机结果与证据 | 未覆盖的场景 |
| --- | --- | --- |
| A01 | 2026-12-24 20:41:28 Asia/Shanghai 显示 07:03:18:32。检查 1440×810、1920×1080、390×844、320×568 和 844×390 布局。四语切换、人物、减少动态、横竖切换均可用。[移动端资源记录](validation/mobile.txt) | 390×844、DPR 2 使用 WebKit 与 Chromium 触控模拟，未连接安卓真机或投影。 |
| A02 | 单测覆盖精确边界、逐秒换组、零点、满 24 小时、固定目标与 2028。Web Audio 观察到一次钟声，静音及迟到跳过旧提示。 | 仅做解码与触发记录，未做主观听感、物理音响延时测量。 |
| A03 | 上海和东京的会话共享心愿，跨目标烟花被隔离。闰年、夏令时跳空与重叠、固定活动偏移均有用例。[跨会话验证](validation/interaction.txt) | 未用跨国真实网络测量。 |
| A04 | 保存冬夜离线包后断网刷新，禁用 WebGL 后从 T−12 秒经倒数、钟点到祝词并删除包。另测断线草稿保留、用户显式重发、模拟休眠迟到跳过提示。 | 未在移动系统真正冻结进程后恢复。 |
| A05 | 30 次同机校时，绝对误差 p50/p95 为 0.35/0.65 ms，零点场景提交为 11/16 ms。[测法与结果](../packages/clock/README.md)。回程额外 130 ms 的仿真 p95 为 72 ms，均提示不确定。 | 尚未对独立 UTC 源验证 50 ms 指标，场景提交时间不等于屏幕发光时间。 |
| A06 | [两次 180 秒整段彩排](validation/rehearsals.jsonl)分别为山城离线、海岸在线。两轮均观察到 12 个有序阶段，未发生页面错误或写请求。GL 和 Canvas2D 的同构建 T+12 重定位截图分别可重复。 | 首轮海岸零点观察到 91 ms 的阶段更新延迟。预热调整后重复测量见下文，不能外推到满负载实地演出。 |
| A07 | 两个浏览器端发送心愿、点赞、举报、撤回、列表和焦点恢复通过。Go 测试覆盖关键词、全人工、私密待审、审核、禁言、幂等与冲突。 | 外部审核、挑战验证和自定义留存策略未实现。 |
| A08 | 首次 Owner 初始化、清除 fragment、拖动到 120000 ms 对应零点、退出预演，无线上指令。独立后台联调验证取消发送 0 条，确认发送 1 条。服务端覆盖角色越权和目标分流。 | 未在多地、多个导演同时操作时长测。 |
| A09 | 本机唯一标记写入、重新加载、清除、再次加载均通过。HTTP 请求与 WS 上行未发现标记，导出的 1080 像素宽海报无该原文。场景导出只取独立画布，备份使用服务端允许的表。 | PNG 字节搜索不等于 OCR。未进行设备端日志取证或第三方分享接收验证。 |
| A10 | 两轮 100、500、1000 个本机 WebSocket 连接，每档分别 25 秒和 30 秒，均无掉线。1000 档 p95 为 351.34 和 67.52 ms。[吞吐量、限流和队列数据](../server/README.md) | 未完成每档 10 分钟、真实 TLS 代理与 VPS 容量验收。 |
| A11 | 后台实传两个资源并整组发布、回滚。服务端覆盖坏摘要、坏文件、依赖缺失、锁定、事务中途失败。20 次切换后自有纹理数稳定，上下文丢失及恢复、损坏覆盖图回退通过。 | 未证明浏览器总内存长期稳定。跨域资源拒绝接入，独立 CDN 未实现。 |
| A12 | [容器演练](validation/compose.txt)通过空卷、初始化、重启、整组资源发布、回滚、ZIP 预检与真实恢复、旧会话失效和重新登录。ARM64 容器全流程，AMD64 容器验证启动、healthcheck 与 readyz。 | AMD64 在 Apple Silicon 上模拟运行。首次版本只有 schema 1，尚无上一已发行版本用于跨版本迁移和整镜像回退演练。 |

首页预载图像与渲染器已共用同一份解码资源。移动视口的资源请求体积从约 1.11 MB 降至 WebKit 785,509 字节和 Chromium 785,139 字节。数据来自 Resource Timing 的 encodedBodySize 合计，不含文档导航、响应头、按需音频和主动安装的离线包。M1 使用 Chromium Metal 的独立渲染测试在标准档、2160×1215 画布上，对两景日常与烟花各取约 8 秒，均为每秒 60 次提交，帧间隔 p95 为 16.7–16.8 ms，[原始记录](validation/renderer-m1.json)仅涵盖渲染器。

预热优化将字形点集及年份辉光的准备工作提前到最后十秒前。此后用 1280×720 的整页嵌入预览在每景重复跨零 30 次，从同源预演指令计算目标时刻，以 MutationObserver 观察页面切入爆发阶段，山城 p50/p95 为 10.2/18.4 ms，海岸为 10.8/17.7 ms。[原始样本](validation/phase-bench.jsonl)与校时样本分开记录。

## 复核方式

根目录按 [README](../README.md) 依次运行锁定依赖安装、契约重生成和差异检查、素材校验、ESLint、类型检查、Vitest、Vite 与 Go 构建、Playwright。前端 71 项单测，浏览器 11 个用例。Go 另执行 `go test ./...`、`go vet ./...` 和 `go test -race ./...`。执行 `pnpm build:static && node tests/static.mjs` 验证静态模式无 API 请求。GitHub Actions 文件通过本地 actionlint 检查，未运行远端工作流。

首轮浏览器测试发现回忆初读存在竞态，现已在读取完成前锁定输入。一次并发构建期间 A01 的固定系统时钟与仍在运行的单调时钟相差一秒，已在该用例同时固定两者，再连续验证两次。真实时间和离线测试保持正常计时。运行 `pnpm test:e2e` 后可在 test-results/screens 取图，设置 YOZORA_SHOTS 可以另指定保存目录。

```sh
pnpm exec playwright install chromium webkit
node tests/handset.mjs
node tests/rehearsal.mjs
node tests/phase-bench.mjs
node packages/clock/bench.mjs --scene
node packages/renderer/preview.mjs --bench
node packages/renderer/preview.mjs --stress --extras
node packages/renderer/preview.mjs --canvas --extras
node packages/renderer/live.mjs
node packages/renderer/live.mjs --canvas
docker compose config -q
pnpm test:compose
```

ARM64 本地镜像 ID 为 `sha256:7d673aff6abcde486982b3bdee927e82ce99954619ec6de86052a67cce47bb17`。AMD64 为 `sha256:01186cafee5f42e9a5f99b3797bf20912dc1af9e9f31223ca0db5954bcf8cd2e`。两者均以 10001:10001 运行。未发布到 GHCR。镜像 ID 仅标识本次本机构建，重建时依赖基础镜像信息和构建证明可能导致变化。
