# AGENTS.md · 仓库协作规则

主集成者维护根配置、pnpm 锁文件、公共契约和迁移序号。每个并行任务用独立分支或 worktree，先写依赖与允许修改的目录，避免交叉重构。公共接口变化先更新样例和兼容测试再让消费者迁移。生成客户端由命令更新，禁止手改。保留用户未提交修改，不写入真实密钥、线上导出、个人回忆或私有链接。提交使用 Conventional Commits。

每个模块附 README、公开类型、成功与失败样例、单测和验收命令。只从 Clock 读取演出时间，只从可注入种子读取演出随机数。禁止在每个粒子上使用 Vue 响应式状态。所有订阅、定时器、纹理、音频和网络连接提供释放路径。UI 文案均走 i18n。CI 使用虚拟时间、固定字体和固定视口，测试控制器仅在测试构建存在。

根脚本由 T01 建立。安装 pnpm install --frozen-lockfile；开发 pnpm dev；校验 pnpm lint、pnpm typecheck、pnpm test、pnpm test:e2e、pnpm build；后端在 server 下运行 go test ./... 和 go test -race ./...。未运行的命令逐项标记原因。每次合并后运行 T12 的跨模块冒烟。
