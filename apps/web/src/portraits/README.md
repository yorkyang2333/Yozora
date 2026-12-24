# 静态角色立绘

`index.ts` 导出按选择器顺序排列的 `portraitIds`、`portraitViews`，以及对应的 `PortraitId`、`PortraitView` 类型。通过 `portraitThumbUrl(id)` 载入 160 × 160 头像，选择后用 `portraitUrl(id, view)` 载入单张全身图。省略视角时使用正面。`portraitThumbUrls` 和 `portraitUrls` 分别列出 15 张头像与 45 张全身图，便于分开缓存。不同视角的长宽比各异，按底部居中等比显示。角色名称和视角标签由调用方提供本地化文案。

```ts
import { isPortraitId, isPortraitView, portraitUrl } from './index'

function resolvePortrait(id: unknown, view: unknown) {
  return isPortraitId(id) && isPortraitView(view) ? portraitUrl(id, view) : null
}

resolvePortrait('qwen', 'side') // /portraits/qwen-side.webp
resolvePortrait('qwen', 'thumb') // null
resolvePortrait('../qwen', 'front') // null
```

运行和常规构建直接使用 [public/portraits](../../public/portraits) 的透明静态 WebP。图片的作者、版本、补绘说明和非商业使用范围见 [NOTICE.md](../../public/portraits/NOTICE.md)。对外发布前需逐项核实权利。原始图、设定板和制作缓存均不进入运行包。

从仓库根目录执行 `pnpm exec vitest run apps/web/src/portraits/index.test.ts` 校验路径、输入边界、图像数量、尺寸、透明通道、单帧标记与署名覆盖。浏览器验收时，在深色和浅色背景分别查看正面、侧身、背影和头像，重点核对发丝空隙、浅色衣料、道具和足部边缘。

重建图片时使用项目锁定的 Playwright Chromium，可通过 `pnpm exec playwright install chromium` 安装。将本项目已生成的 Llama 和混元三视图原件分别放入 `.local/portrait-sources/llama.png`、`.local/portrait-sources/hunyuan.png`。这两张 1536 × 1024 透明 PNG 仅保留在本地，不能从上游下载。执行 `node scripts/portraits.mjs --fetch` 按固定提交获取其余原图，缓存齐全后执行 `node scripts/portraits.mjs` 即可离线重建。脚本会先核对 [输入摘要](../../../../scripts/portraits-sources.json)，缺少原件或摘要不符会中止，避免混入其他版本。

[编码脚本](../../../../scripts/portraits.mjs) 按设定图坐标读取静态视角。原图已有透明通道时直接保留，白底和浅蓝底使用 Canvas 遮罩。每张图的[背景取样点](../../../../scripts/portraits-masks.json) 按取景后、高度至多 1920 像素的工作画布记录，原点在左上角。取样点标出发丝和衣袖之间不与外界连通的背景。更换原图时需复核取景、取样点、头像位置、摘要与署名，再检查浏览器实际画面。
