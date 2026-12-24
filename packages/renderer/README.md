# 夜空渲染器

`createStage()` 返回 `@yozora/contracts` 的 Stage。初始化画布后用 `await stage.loadScene('winter', false)` 载入横屏山城。用 `resize` 传入 CSS 像素与屏幕 DPR，`pointer` 接收归一化坐标。每帧提交同一演出时钟产生的 RenderFrame，`fire` 和 `meteor` 也使用该时钟的 UTC 毫秒。退出时执行 `dispose()`。

场景覆盖资源仅接受同源 /art/ 和 /uploads/。如 `await stage.loadScene('winter', false, { winter: '/uploads/missing.webp' })` 在覆盖图缺失时回退内置图。两者都不可用会拒绝 Promise 并保留之前的场景。人物与转身帧可独立失败。首次进星图时载入星图插画，缺图时绘制低成本银河延伸。

运行 `pnpm test` 验证时序、轨道、资源回退和粒子预算。运行 `node packages/renderer/preview.mjs --canvas` 单独构建该模块并用 Playwright 关闭 WebGL 检查两景横竖屏、演出关键帧与分享截帧。截图默认存放于 .local/renderer，可通过 RENDER_DIR 改写。

默认后端用原生 WebGL2 绘制实例化光点、轨迹和前景。海面倒影采样独立天空纹理，水域遮罩保护岸线、渔舟和电线杆。WebGL2 缺失时使用 Canvas2D。GPU 上下文丢失会在主画布旁临时展示 Canvas2D，恢复后按当前时钟重新上传资源。一般情况下主画布支持用 drawImage 直接导出，临时降级期间可读取相邻的 `canvas[data-renderer="canvas2d"]`。

`node packages/renderer/preview.mjs --stress` 在 Chromium 中检查 WebGL2 画面、连续切换 20 次的纹理创建与释放差值、强制丢失及恢复上下文。纹理差值仅覆盖渲染器拥有的 WebGL 纹理，不反映整个浏览器的内存占用。QUALITY 可设为 low、standard、high 或 ultra。无头浏览器帧率不作为设备实测。

`node packages/renderer/preview.mjs --extras` 增加海岸人物、雨夜、静态年份、关闭角色、心形与像素礼花截图。像素礼花仅供本机彩蛋调用，传入 `{shape:'star',color:'pixel'}` 及正常的坐标、能量和种子，即按格点爆开。

先在项目根运行 `pnpm build`，再运行 `node packages/renderer/live.mjs` 和 `node packages/renderer/live.mjs --canvas`。该脚本使用临时数据库、本机随机端口及四个独立浏览器会话，实际拖动、长按、短按并检查 WebSocket、同一时区亮点变化、静谧模式与异时区隔离。默认测试时区为上海和东京，在两地跨年演出的受保护时段应当避开发射测试。

`node packages/renderer/preview.mjs --bench` 使用 Playwright 的 chromium 通道读取实际 GL 设备名，记录 1440×810 CSS 像素下两景日常与跨年烟花的渲染器帧提交情况。各段预热约 1 秒、计时约 8 秒，数据写入截图目录的 bench.json。fps 和 frameP95Ms 来自确实提交了绘制的 requestAnimationFrame 时间戳，submitP95Ms 只计算 JS 提交耗时，不包含 GPU 完成和屏幕显示延迟。该测量不包含首页 DOM 与联网开销。

压力检查还会提供损坏的替换图，跳回 T+12 秒，逐字节比较同一运行中两次固定种子截图。比对不使用概念图。互动脚本还会实际键入 Konami 顺序，检查本机亮点区域和远端事件数，勘验像素礼花只在本地播放。
