# API.md · 先冻结契约

源文件 contracts/openapi.yaml 与 contracts/events.schema.json，生成 TS 客户端和 Go 对应类型，CI 重生成并检查差异。下列路径前加 /api/v1，健康检查除外。JSON 使用 camelCase。写操作带 Idempotency-Key，按会话和路由去重，相同键不同正文返回 409。错误为 {code,messageKey,requestId,retryAfterMs?}。400 格式，401 未登录，403 权限，409 版本冲突，413 超限，422 内容规则，429 限流，503 暂不可用。

| 请求 | 输入与输出 |
| - | - |
| GET /time | {s1:整数,s2:整数}，禁止缓存 |
| GET /bootstrap | {revision,event,scenes,defaults,features,showUrl,assetRev}，不含密钥 |
| POST /session | 签发访客 Cookie，返回 alias、csrf、expiresAt |
| GET /posts?kind=wish&limit=30&cursor=… | {items,nextCursor}，按 createdAt 与 id 倒序，最多 50 条，只读已通过记录 |
| POST /posts | {kind,body,alias?,anonymous,trajectory?} → 201 可见或 202 待审，返回 id 与 state |
| DELETE /posts/{id} | 本人或审核员，204，推送撤回 |
| PUT 或 DELETE /posts/{id}/like | 幂等，返回 liked、count |
| POST /posts/{id}/reports | {reason} → 202，同一人重复举报合并 |
| POST /admin/setup、/admin/login、/admin/logout | 初始化、登录、注销，独立管理员会话 |
| GET 或 PATCH /admin/settings | 更新需 If-Match 版本，返回新版本 |
| GET /admin/queue，POST /admin/posts/{id}/decision | 待审及举报队列，approve、reject、remove、mute，记录理由 |
| POST /admin/assets，POST /admin/releases | 暂存上传，校验后按资源清单发布或选旧版回滚 |
| POST /admin/cues | {eventKey,type,payload,executeAtMs,expiresAtMs} → 202 与 cueId |
| POST /admin/backups，POST /admin/restore | 导出一致快照，恢复先 dryRun 再凭短效确认标识提交 |

**实时协议**　同源 /api/v1/ws，访客会话校验后发 hello，带 v、eventKey、lastSeq。服务端回 snapshot，带 seq、online、effectiveSettings、activeCues。公共帖子为 global，事件键由 eventId 与 targetMs 组成，客户端只能订阅有效目标。服务端封包示例如下。

```json
{"v":1,"type":"firework","id":"fw-183","seq":183,"eventKey":"ny@1798732800000","executeAtMs":1798732790000,"expiresAtMs":1798732792500,"payload":{"x":0.34,"y":0.23,"shape":"star","color":"gold","power":0.7,"seed":42}}
```

x、y 落在归一化天空范围，power 为 0–1。客户端只上送 intent 和 clientId，服务端决定时间、种子和序号。本人先本地反馈，回声按 clientId 去重。其余事件为 presence、post.add、post.remove、like.update、cue、settings.changed、ping/pong。每 20 秒心跳，60 秒无响应清理，重连 1–30 秒指数退避加抖动。序号断层取新快照和帖子增量，不补放历史烟花。慢连接先丢装饰事件，队列满则断开重连。每会话烟花初始限速每秒 1 次、突发 3 次，每目标最多广播 8 次/秒，50 ms 合批，客户端另设可见上限。
