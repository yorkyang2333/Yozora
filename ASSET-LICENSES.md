# Yozora 素材来源

项目代码按 [GNU AGPL v3](LICENSE) 提供。下表单列素材来源和使用范围。交接书没有说明原稿及衍生美术的公开再许可条款。此工作区以及本地构建供项目所有者开发和验收使用，对外发布含美术与音频的镜像前须由所有者确认分发权限。素材表不对第三方另作授权。

| 文件或目录 | 来源及改动 | 当前用途 |
| --- | --- | --- |
| docs/reference/01–06 | 项目所有者提供的六张定稿，原件未改写，按索引复制 | 本地视觉验收，不进入站点、静态包或 Docker 镜像 |
| apps/web/public/art/winter.webp、winter-mobile.webp | 根据 01、03 用内置 imagegen 绘制冬夜与竖屏净景，另做 WebP 压缩 | 横、竖背景层 |
| apps/web/public/art/coast.webp、coast-mobile.webp | 根据 02 用内置 imagegen 绘制海湾两种比例的空轨道和无光束灯塔，另做 WebP 压缩 | 横、竖背景层 |
| apps/web/public/art/girl.webp、girl-turn.webp、girl-snow.webp、girl-coast.webp | 根据 03 用内置 imagegen 绘制独立透明冬装背影、回首、接雪和海边装，压缩时保留透明度 | 可开关的人物图层与导演台头像 |
| apps/web/public/art/map.webp | 根据 05 用内置 imagegen 绘制独立无字星图天空与远山 | 星图背景层 |
| apps/web/public/sounds/winter.mp3、coast.mp3 | 本次项目由 Sound 生成风声和海浪各 15 秒，FFmpeg 增益 +26 dB 并转码 | 用户开启声音后循环 |
| apps/web/public/sounds/tick.mp3、bell.mp3 | Sound 生成钟表和铜钟单击音效，增益 +8、+16 dB 后转码 | 倒数与零点 |
| apps/web/public/sounds/train.mp3、firework.mp3 | Sound 生成列车通过和礼花音效，增益 +14、+4 dB 后转码 | 场景交互与演出 |
| 图标、字形、星轨、列车和着色器 | 本仓库用 SVG、TypeScript 与 GLSL 绘制，应用图标另导出两个 PNG 尺寸 | 随项目代码授权 |
| lucide-react | Lucide 项目，ISC 及 MIT，依赖包附许可 | 功能图标 |
| 字体 | 系统本地衬线与无衬线字体，不打包字体文件 | 取决于设备 |

[美术指令与文件索引](docs/ART-PROMPTS.md)保留输入稿与输出文件的对应关系。每景双方向的 manifest 记录路径、字节和 SHA-256。运行 `node scripts/art.mjs --check` 复核，调整素材后运行 `node scripts/art.mjs`。未内置背景音乐、语音或第三方歌曲。管理员上传前需自行确认授权，访客选择的音乐仅在本机解码。

## React 版新增素材

- `apps/web/public/art/{winter,coast}-day{,-mobile}.webp` 基于对应的自有夜景净图，由 ImageGen 单独制作横屏与竖屏的白昼版本，采用 WebP 压缩。与其夜景来源沿用相同的公开分发核对流程。
- `apps/web/public/portraits/` 包含 15 位角色的 45 张静态立绘和 15 张缩略图。来源、作者、非商业用途、授权不明项及生成补充见[逐项声明](apps/web/public/portraits/NOTICE.md)与[锁定来源](scripts/portraits-sources.json)。使用前须核对相应权限，项目代码许可证不适用于角色图像和商标。
- `apps/web/src/components/liquid-glass/` 是 Bilal Abdullah Gürşen 的 [Liquid Glass](https://github.com/bilalgursen/liquid-glass/tree/38ed8b9b2792e80cc6878230f395318a9c1d4d61/src/components/liquid-glass) 所用组件和依赖的上游原文件，遵循 MIT，随应用附[许可文本](apps/web/public/LIQUID-GLASS-LICENSE.txt)。界面图标使用 lucide-react，遵循 Lucide 的 ISC 及 MIT 许可。
