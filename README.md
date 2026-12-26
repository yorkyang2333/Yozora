# Yozora 夜空

[简体中文](README.md) · [繁體中文](docs/zh-TW.md) · [English](docs/en.md) · [日本語](docs/ja.md)

Yozora 是一场在浏览器里实时绘制的跨年演出。首页按所选时区倒数，也可以由管理员设为全球同一瞬间的固定活动。山城与海岸各有横竖两版日景和夜景。天色、窗灯、列车和海面反光随时间变化。白天的活动在开场前两分钟进入暮色，倒数前一分进入星夜，礼花落下后渐渐恢复日光。互动服务离线时，已经打开的页面仍会依靠本机时钟完成演出。

在项目目录运行以下命令即可用本地源码构建和启动，首次构建需要网络。

```sh
docker compose up -d --build --wait
```

打开[主站](http://127.0.0.1:8080/)或[从最后 12 秒开始预演](http://127.0.0.1:8080/?rehearse=12)。预演使用独立时间轴，不会向大厅发指令。点击右上角扬声器解锁音频。点击天空发射礼花，按住可蓄力。点击角色可以与夜空打招呼。点击星轨可查看全年进度，连续点击左上角三次会显示隐藏星座。

在「设置 → 陪伴角色」里选择 15 位角色中的一位，切换正面、侧身或背影。角色、朝向与显示开关保存在当前浏览器，切景和刷新都会保留。静态截图和海报带上当前立绘，15 秒无声视频只录制场景。公开分享角色图片或发布站点前，请先核对[逐项素材声明](apps/web/public/portraits/NOTICE.md)。

[管理后台](http://127.0.0.1:8080/admin)首次使用需创建 Owner。运行 `docker compose logs yozora`，在本机打开启动时输出的完整初始化链接。链接只可用一次，15 分钟内有效，不要对外分享日志。过期后可在尚未初始化的实例执行 `docker compose exec yozora /app/yozora setup reset`，使用新输出的链接。修改宿主机映射端口后也要按实际端口访问。设置过密码后用用户名和密码直接登录。

导演台默认展示真实时间。时间轴从 T−120 秒开始，零点在第 120 秒，结束在第 180 秒。拖动时间轴进入私人预演。播放完毕会停在 03:00，切换后台栏目也会保留预演状态。点击「返回直播」后才能操作现场，广播前还需确认。管理员可设定目标、场景、天气、角色、声音提示和审核策略。用资源库上传并勾选多个素材，可整组发布或恢复历史版本。恢复备份前须先上传 ZIP 预检，确认会使所有旧会话失效。含管理员数据的备份应妥善保管。

服务默认监听宿主机 127.0.0.1:8080。Compose 使用一个命名卷挂载到 /data，进程以 UID 10001 运行。停止用 `docker compose down`，保留命名卷。请勿同时让多个进程写同一个卷。数据库、资源与配置升级前先在站点设置里备份。

| 环境变量 | 用途 |
| --- | --- |
| YOZORA_IMAGE | 默认使用本地构建的 `yozora:local`。使用预构建镜像时可设置为 `ghcr.io/yorkyang2333/yozora:main` 或固定到 `sha-<完整提交号>`。 |
| YOZORA_PORT | 宿主机端口，默认 8080 |
| YOZORA_BASE_URL | 公网部署时设为准确的站点源，例如 https://newyear.example.org。反向代理须转发 Host、WebSocket Upgrade，并在公网启用 HTTPS。 |
| YOZORA_EPHEMERAL_VISITORS | 设为 1 使用内存保存新访客数据，重启后清空。管理员和站点配置仍持久化。 |

GitHub Actions 在 `main` 验证通过后发布 Linux amd64 和 arm64 镜像。正式版标签仍更新 `latest`。在服务器的 `.env` 设置 `YOZORA_IMAGE` 和 `YOZORA_BASE_URL` 后，运行 `docker compose pull yozora` 和 `docker compose up -d --no-build --wait`。私有镜像需要先登录 GHCR。升级时沿用原 Compose 项目名和数据卷。

镜像构建默认从 mirror.gcr.io/library 获取 Node 和 Go 基础镜像。如需直连 Docker Hub，执行 `docker compose build --build-arg REGISTRY=docker.io/library`，再执行 `docker compose up -d --no-build --wait`。首次部署不依赖已发布的应用镜像。HTTP 端点 `/healthz` 检查进程，`/readyz` 检查数据库版本与嵌入页面。反向代理须让 API、后台、HTML、服务工作线程和健康检查绕过缓存。

在 HTTPS 或 localhost 打开设置，选择离线包并保存当前场景，即可在断网后刷新。每包包含该场景的横竖屏昼夜图、15 张头像、保存时所选角色的三个视角、星图、脚本、字形与可选音效。换人后可重新保存。离线包不缓存帖子、会话接口或后台。年度回忆只存在当前浏览器的 IndexedDB，默认不在演出中展示，投影与导出均排除回忆。个人音乐文件只在浏览器解码。

本地开发使用 Node 22 或更新版本、package.json 锁定的 pnpm 和 Go 1.26 或更新版本。先运行 `pnpm install --frozen-lockfile`，再运行 `pnpm dev`，访问 Vite 输出的地址。若 8080 已占用，可用 `YOZORA_DEV_PORT=18234 pnpm dev` 启动独立后端，Vite 代理和开发数据目录会同步切换。需要独立二进制时运行 `pnpm build`，再运行 `./yozora --listen 127.0.0.1:8080 --data-dir ./data`。用 `pnpm build:static` 可在 dist 生成纯静态站点，按网站根路径托管，使用设备时间并关闭后台和在线互动。

访客端和后台使用 React 19 与 Liquid Glass。[前端实现与验收](docs/REACT.md)记录入口、动效、自动画质、性能测量与回退方式。

```sh
pnpm generate
node scripts/art.mjs --check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
(cd server && go vet ./... && go test ./... && go test -race ./...)
docker compose build
node scripts/smoke.mjs
```

[开发交接书分章](docs/README.md)保留原始目标和验收标准。[任务进度](TASKS.md)、[验证记录](docs/VALIDATION.md)、[服务运维](server/README.md)、[联调接口](server/CLIENT.md)和[素材来源](ASSET-LICENSES.md)说明实际交付范围。代码采用 [GNU AGPL v3](LICENSE)。发布前需检查资源分发范围、服务时间源与实际网络容量。
