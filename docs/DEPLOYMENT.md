# DEPLOYMENT.md · 构建与运维

目标交付为单容器、单卷、一条启动命令。下例是待实现的发行契约，镜像尚需构建发布。假定宿主机反代到本机端口。独立容器反代改用同一 Docker 网络的服务名。域名可替换，先核实 VPS 的 CPU、内存、带宽和反代，再给出容量结论。

```yaml
services:
  yozora:
    image: ghcr.io/yorkyang2333/yozora:latest
    restart: unless-stopped
    ports:
      - "127.0.0.1:8080:8080"
    volumes:
      - ./data:/data
    environment:
      TZ: Asia/Shanghai
      YOZORA_BASE_URL: https://newyear.yorkyang2333.top
    healthcheck:
      test: ["CMD", "/app/yozora", "healthcheck"]
      interval: 30s
      timeout: 3s
      retries: 3
```

1. 多阶段 Dockerfile 使用锁定的 pnpm 依赖构建 web，再构建包含前端、时区数据和 SQLite 驱动的 Go 二进制。运行层提供 CA 和非 root 用户，约定 UID 10001，启动前确保 /data 可写。默认监听 :8080。二进制版支持 --data-dir 与 --listen。启动优先级为显式环境变量、已保存配置、默认值，面板标出锁定字段。

2. 本地未发版时运行 docker build -t yozora:dev .，替换示例镜像为 yozora:dev。准备可写数据目录后执行 docker compose config 和 docker compose up -d。查看 docker compose logs yozora 获取初始化入口，勿把凭据贴到工单。GET /healthz 仅测进程，GET /readyz 检查迁移和静态清单；healthcheck 子命令访问后者。重启后初始令牌失效且配置仍在。

3. Cloudflare 代理域名指向源站，源站配置有效证书与严格 TLS，反代透传 Host、转发协议和 WebSocket Upgrade。仅信任已配置代理来源。/api/*、/admin*、HTML、服务工作线程和健康检查绕过边缘缓存，带摘要的资源长缓存。核对 /time 连续响应时间递增、/ws 实际路径为 /api/v1/ws 且升级成功、静态资源命中缓存。用国内移动网络实测。

4. GitHub Actions 在 PR 运行 lint、类型、契约、Go、前端、端到端和容器冒烟。版本标签构建 linux/amd64 与 linux/arm64 的 GHCR 清单，稳定版才更新 latest，二进制与摘要单独发布。公开版本在页脚或关于页提供对应版本源码入口。仓库 README 提供四语入口和资源许可索引。生产锁定已验证版本或摘要。

5. 升级前备份并在新目录演练。升级后核对版本、就绪、校时、预演和发帖。失败时切回旧摘要，若迁移不兼容则配套恢复升级前快照。禁止同时让两个实例写同一卷。监测连接数、广播队列、丢弃量、内存、磁盘、接口延迟和校时失败率。过载先暂停发帖与远端礼花，再切只读，保留静态场景和本地演出。
