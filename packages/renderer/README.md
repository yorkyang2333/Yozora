# 昼夜场景渲染器

`createStage()` 返回 `@yozora/contracts` 的 Stage。初始化画布后用 `await stage.loadScene('winter', false)` 载入横屏山城。用 `resize` 传入 CSS 像素与屏幕 DPR，`pointer` 接收归一化坐标。每帧提交同一演出时钟产生的 RenderFrame，`fire` 和 `meteor` 也使用该时钟的 UTC 毫秒。退出时执行 `dispose()`。

首帧与离屏导出可用 `await stage.loadScene('coast', true, assets, existingImage, { hour: 17.75, staticPortrait: true })` 等待海岸竖屏的日景解码。在每帧也传入 `hour` 和 `staticPortrait`。前者是访客所选时区内的小时数，例如 17.75 表示当地 17 时 45 分。省略时沿用原夜景。后者让页面单独合成静态立绘，渲染器跳过旧人物及其发饰、接雪和转身帧。保留旧人物时，自定义上传的人物也不会被内置动作替换。

界面可调用同一纯函数 `lighting(hour, t)` 获得日光强度 `day`、朝霞或晚霞强度 `dusk`、清晨标记 `morning`、灯光 `lamps`、星光 `stars` 和太阳坐标 `sunX`、`sunY`。自然日出从当地 5 时持续到 7 时 30 分，日落从 16 时 30 分持续到 19 时。演出相对时间 `t` 以毫秒计，白天活动从开场前 120 秒到前 60 秒渐入星夜，结束后从第 30 秒到第 60 秒恢复当时的日光。深夜不额外变亮。快进、暂停和跳转都按同一演出时间取样。

场景覆盖资源仅接受同源 /art/ 和 /uploads/。如 `await stage.loadScene('winter', false, { winter: '/uploads/missing.webp' })` 在覆盖图缺失时回退内置图。两者都不可用会拒绝 Promise 并保留之前的场景。人物与转身帧可独立失败。首次进星图时载入星图插画，缺图时绘制低成本银河延伸。

日景文件名为 `winter-day.webp`、`winter-day-mobile.webp`、`coast-day.webp`、`coast-day-mobile.webp`。缺少日景时沿用已加载的夜景。只有提供了配套日景的自定义背景才叠加昼夜变化。连续切景时从上一个实际合成画面淡出，只保留一份临时画面。暂停、跳转、减少动态或画布尺寸改变时直接切换。

自动档统计所有有效浏览器回调，默认跟随显示节奏。负载持续超出预算时，每 3 秒先后关闭后处理、降低粒子预算和分辨率、限制帧率。每稳定 20 秒恢复一级。主画布 `data-post` 和 `data-quality` 供界面同步调整玻璃效果。手动省电、标准、高、极致的上限分别为每秒 30、60、60、144 帧，Canvas2D 和减少动态模式使用每秒 30 帧的节奏。

运行 `pnpm exec vitest run packages/renderer` 验证时序、轨道、资源回退、粒子预算和连续 10 秒的 60、90、120、144 Hz 模拟回调。运行 `node packages/renderer/preview.mjs --cycle` 单独构建模块，在 Playwright 检查两景横竖屏的清晨、正午、黄昏、深夜、日间活动过渡和星图。添加 `--canvas` 检查 Canvas2D。截图默认存放于 `.local/renderer`，可通过 `RENDER_DIR` 改写。

默认后端用原生 WebGL2 绘制实例化光点、轨迹和前景。海面倒影采样独立天空纹理，水域遮罩保护岸线、渔舟和电线杆。WebGL2 缺失时使用 Canvas2D。GPU 上下文丢失会在主画布旁临时展示 Canvas2D，恢复后按当前时钟重新上传资源。一般情况下主画布支持用 drawImage 直接导出，临时降级期间可读取相邻的 `canvas[data-renderer="canvas2d"]`。

`node packages/renderer/preview.mjs --stress` 在 Chromium 中检查损坏的背景与缺失的日景、切景中途反向、连续切换 20 次的纹理创建与释放差值、强制丢失及恢复上下文。纹理差值仅覆盖渲染器拥有的 WebGL 纹理。预览默认使用 standard，`QUALITY` 可选 auto、low、standard、high 或 ultra。

`node packages/renderer/preview.mjs --extras` 增加海岸人物、雨夜、静态年份、关闭角色、心形与像素礼花截图。像素礼花仅供本机彩蛋调用，传入 `{shape:'star',color:'pixel'}` 及正常的坐标、能量和种子，即按格点爆开。

先在项目根运行 `pnpm build`，再运行 `node packages/renderer/live.mjs` 和 `node packages/renderer/live.mjs --canvas`。该脚本使用临时数据库、本机随机端口及四个独立浏览器会话，实际拖动、长按、短按并检查 WebSocket、同一时区亮点变化、静谧模式与异时区隔离。默认测试时区为上海和东京，在两地跨年演出的受保护时段应当避开发射测试。

`QUALITY=auto node packages/renderer/preview.mjs --bench` 使用 Playwright 的 chromium 通道读取实际 GL 设备名，记录 1440×810 CSS 像素下两景日常、正午雪景、黄昏海岸与跨年烟花的渲染器帧提交情况。各段预热约 1 秒、计时约 8 秒，数据写入截图目录的 `bench.json`。`callbacksPerSecond` 统计浏览器回调，`fps`、`frameP50Ms`、`frameP95Ms` 和 `longFramesOver50Ms` 只计入确实提交了绘制的帧。`submitP95Ms` 只计算 JS 提交耗时。独立无头渲染器测量不含首页 DOM、联网、GPU 完成和屏幕显示延迟，高刷和手机表现需在相应设备上验证。

压力检查还会提供损坏的替换图，跳回 T+12 秒，逐字节比较同一运行中两次固定种子截图。比对不使用概念图。互动脚本还会实际键入 Konami 顺序，检查本机亮点区域和远端事件数，勘验像素礼花只在本地播放。
