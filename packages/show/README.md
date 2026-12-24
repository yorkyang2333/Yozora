# @yozora/show

每个直播、预演或回放实例各持有一个 `new ShowRunner()`。每帧调用 `runner.frame(snapshot,settings.script,settings.event.scriptRev)`。进入 T−120 秒时冻结独立的脚本副本，在 T+60 秒后释放。使用 `evaluate(snapshot)` 可以直接计算无状态帧。调用者按 runId、cueId 去重瞬时动作，晚到跳过历史动作。收到持续动作可依据 `snapshot.t+120000-cue.atMs` 计算已过时长。

`validScript` 只接受 180 秒、版本号为 1、最多 256 条 cue 的白名单数据。同轨重叠、时间超界或无效字段返回 false，播放器将继续执行内置演出。合法示例如下。

```json
{"id":"new-year","version":1,"durationMs":180000,"cues":[{"id":"first-star","track":"fx","action":"meteor","atMs":15000,"durationMs":0,"args":{}}]}
```

在仓库根目录运行 `pnpm test packages/show` 和 `pnpm typecheck`。
