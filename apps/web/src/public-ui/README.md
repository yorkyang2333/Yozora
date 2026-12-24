# 访客界面

`Home.tsx` 在主画布挂载后调用 `startSession(canvas, plate, host)`，卸载时调用返回值的 `dispose()`。公开类型 `Session` 在 [session.ts](session.ts) 中定义。一个会话拥有演出时钟、渲染器、音频、实时连接、触控和计时器。React 通过 `useSyncExternalStore` 订阅 Valtio 的秒数、阶段、偏好与连接状态。演出循环直接向渲染器和音频发送帧，粒子、倒计时淡入淡出与灯光无需逐帧重绘 React 树。

`s.open('settings')` 打开设置，`s.open('')` 收起当前面板。星图通过 `s.closeMap()` 退出并把焦点还给入口。按钮组、选项和开关统一经 [Glass.tsx](Glass.tsx) 选择玻璃或轻量样式。浏览器的 `dialog` 负责焦点、Escape 与背景隔离。首次打开先显示上方常用操作，再用 React 19 的 `useDeferredValue` 补齐时区列表和开关。

`s.simulate(-12000)` 在本地播放最后十二秒，`s.simulate(null)` 回到实时时钟。嵌入页仅处理同源父窗口发来的预演消息，不读取访客偏好和回忆，也不订阅大厅。演出时间由 Clock 提供。设置时区影响当地天色，固定活动的绝对目标保持不变。跨频道时先清除旧的场景和置顶指令，再应用新快照。

[展示计算](presentation.ts) 接受纯数据，可单独验证下面两种情况。

```ts
import { appearance, sceneImage } from './presentation'

sceneImage('coast', true, true) // /art/coast-day-mobile.webp
appearance({ companion: 'kimi', facing: 'side', showCompanion: true }, 'coast', false)
// { id: 'kimi', facing: 'side', visible: true, custom: false }
appearance({ companion: '', facing: 'back' }, 'winter', true, '/uploads/character.webp')
// { id: 'kimi', facing: 'back', visible: true, custom: true }
```

换景失败时保留已加载的画面。离线时选择未保存的立绘，面板会显示原因，联网后会重试。发送失败会保留草稿。同一页面内，若发送已到达服务器但响应丢失，重复提交相同内容会复用请求标识。匿名发送省略昵称。回忆只从本机 IndexedDB 读取，投影、嵌入页与导出都不绘制回忆。

运行 `pnpm test apps/web/src/public-ui` 验证展示逻辑。运行 `pnpm build` 后用 `pnpm exec playwright test tests/interaction.spec.ts tests/portraits.spec.ts tests/site.spec.ts` 检查交互、导出和离线。整页流畅度用 `pnpm test:fluency` 测量，指标口径见[重构记录](../../../../docs/REACT.md)。
