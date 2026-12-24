# 夜空渲染器

`createStage()` 返回 `@yozora/contracts` 的 Stage。初始化画布后用 `await stage.loadScene('winter', false)` 载入横屏山城。用 `resize` 传入 CSS 像素与屏幕 DPR，`pointer` 接收归一化坐标。每帧提交同一演出时钟产生的 RenderFrame，`fire` 和 `meteor` 也使用该时钟的 UTC 毫秒。退出时执行 `dispose()`。

场景覆盖资源仅接受同源 /art/ 和 /uploads/。如 `await stage.loadScene('winter', false, { winter: '/uploads/missing.webp' })` 在覆盖图缺失时回退内置图。两者都不可用会拒绝 Promise 并保留之前的场景。人物与转身帧可独立失败。首次进星图时载入星图插画，缺图时绘制低成本银河延伸。

运行 `pnpm test` 验证时序、轨道、资源回退和粒子预算。运行 `node packages/renderer/preview.mjs --canvas` 单独构建该模块并用 Playwright 关闭 WebGL 检查两景横竖屏、演出关键帧与分享截帧。截图默认存放于 .local/renderer，可通过 RENDER_DIR 改写。
