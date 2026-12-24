# @yozora/clock

调用 `const clock=createClock()` 和 `clock.start()` 开始校时。每帧读取 `const s=snapshot(clock.now(),event,zone)`，再传入 `clock.setTarget(s.targetMs)`。卸载时执行 `clock.dispose()`。纯静态版传 `{offline:true}` 避免网络请求。回放使用 `new VirtualClock(s.targetMs,-12000,true)` 并以 `seek(t)` 定位到相对零点的毫秒数。

七次测量中至少三次有效才会更新映射。失败时 `clock.diagnostics().source` 返回 device 或 holdover，表示仍用设备时间或最后一次有效映射。rtt 和 spread 仅供诊断，单条链路无法独立测量或排除单向延迟偏差。窗口休眠恢复时读取系统经过的时间，联网后重新采样。解析自定义本地时间用 `localChoices('2026-11-01T01:30','America/New_York')`，夏令时重叠会返回两个偏移，空档和无效日期返回空数组。未知时区及非法固定目标抛出 RangeError。

在仓库根目录运行 `pnpm test packages/clock` 和 `pnpm typecheck`。
