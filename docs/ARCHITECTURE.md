# ARCHITECTURE.md · 运行边界

采用 pnpm workspace。apps/web 放 Vue 3、TypeScript strict、Vite 与 Tailwind，按需加载 PixiJS v8、GSAP 和后台。packages/clock、show、renderer、audio、contracts、fixtures 独立测试。server/cmd/yozora 启动 Go + Chi，internal 下拆 config、httpapi、realtime、store、moderation、assets。前端构建后嵌入 Go，资源覆盖层在 /data。单实例拥有 SQLite WAL 与内存广播中心，核心路径不依赖 Redis、第三方登录或外部网络。

**数据流**　HTML 和轻量时钟优先加载 → 获取公开配置和时间样本 → 选择目标与本地偏好 → 启动时间轴 → 场景、音轨、实时连接分别就绪。每帧单向传递 ClockSnapshot → ShowFrame → renderer/audio。Vue 仅订阅秒级数字及状态变化。无 WebSocket 时保留时钟和本地特效。静态构建使用相同接口的本地适配器，禁用后台、校时及在线功能，明确显示设备时间。

**时钟算法**　以 performance.now() 的毫秒为单调坐标。请求发出 m0，服务端接收和发送的 UTC 毫秒为 s1、s2，收到响应 m3。净延迟 d=(m3−m0)−(s2−s1)，映射偏移 b=((s1−m0)+(s2−m3))/2。舍弃负延迟、页面休眠跨越和超时样本。启动采 7 次，取净延迟最低 3 次的 b 中位数，now=m+b。每 60 秒加随机抖动复测，T−120 与 T−20 额外测。小偏移以限速微调，最后十秒锁定已稳定的映射。唤醒、大漂移、首次迟到立即重定位，跳过已过的提示，禁止倒放。VPS 时钟需外部校准。诊断显示 RTT、样本离散、最后同步、来源、漂移。50 ms 为正常网络下实测目标，路径不对称时标记不确定，不能以 RTT 代替真实误差。

**数据模型**　主键默认随机字符串，时间统一 UTC 毫秒。schema_migrations(version,applied_at)，settings(key,json,revision)，events(id,mode,zone,target_ms,script_rev)，assets(id,kind,digest,path,state)，scripts(id,rev,json)，admins(id,role,credential_hash)，sessions(id_hash,actor_id,expires_at)，posts(id,kind,owner_id,alias,body,trajectory,state,created_at,expires_at)，likes(post_id,actor_id) 联合唯一，reports(id,post_id,actor_id,reason,state)，audit(id,actor_id,action,object_id,created_at)。索引覆盖 posts(kind,state,created_at,id)、过期清理、待处理举报。短写事务串行化，繁忙有界重试，迁移前一致性备份。烟花、在线人数、原始 IP 和年度回忆不入表。
