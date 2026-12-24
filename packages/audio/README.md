# @yozora/audio

调用 `createAudio()` 创建独立播放器，在用户手势中 `await engine.unlock()`，返回 false 时维持静音。播放前不会请求内置声音或打开 AudioContext。切换场景调用 `engine.scene('winter')` 或 `engine.scene('coast')`。用 `engine.setGain('ambient',0.5)`、`engine.muteTrack('music',true)` 和 `engine.mute(true)` 控制音量。卸载时务必 `engine.dispose()`。

每帧传入 `engine.frame(showFrame,runId)`，默认 runId 为事件键，每次主动回放应使用独立 runId。取消静音和页面恢复都跳过错过的瞬时提示。内置文件路径为 `/sounds/{winter,coast,bell,tick,train,firework}.mp3`，缺失或解码失败时相应声道保持安静。

用户选取授权的本地文件后，可调用 `await engine.music(file,{climaxMs:30000,fadeMs:500})`，时间轴将零点对齐至第 30 秒。可选 loopStartMs 与 loopEndMs 指定循环片段。传 null 停止，服务器资源只接受同源 /uploads/ 路径。解锁前指定的音乐将延迟至解锁后加载，不上传本地文件。运行 `pnpm test packages/audio` 和 `pnpm typecheck` 验证。
