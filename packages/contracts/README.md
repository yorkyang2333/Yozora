# 客户端契约

公共渲染和设置接口从 `@yozora/contracts` 导入。服务路由由根目录 `pnpm generate` 更新，JSON 用 camelCase。客户端提交写请求时携带幂等键，复用同键更改请求体返回 409。运行 `pnpm test` 和 `pnpm typecheck` 检查消费者。
