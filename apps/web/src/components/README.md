# Liquid Glass 控件

[liquid-glass](liquid-glass/) 保留了 [上游提交 38ed8b9](https://github.com/bilalgursen/liquid-glass/tree/38ed8b9b2792e80cc6878230f395318a9c1d4d61/src/components/liquid-glass) 中项目用到的原始 TS 和 TSX 源码及 [MIT 许可](liquid-glass/LICENSE)。部署的许可副本位于 `/LIQUID-GLASS-LICENSE.txt`。版本升级时同时核对 UI SDK 的两个依赖、Tailwind 扫描范围、原始许可和离线清单。应用的样式与集成代码放在目录外。前端入口在 [main.tsx](../main.tsx) 按访问路径加载。

访客控件通过 [Glass.tsx](../public-ui/Glass.tsx) 适配，后台通过 [ui.tsx](../admin/ui.tsx) 和 [Preview.tsx](../admin/Preview.tsx) 使用。例如 `<Action onClick={() => s.open('settings')}>{t('settings')}</Action>` 会按当前渲染能力使用玻璃或普通按钮。声音滑条以百分数控制混音。导演滑条以毫秒读写预演时钟，步长为 100 毫秒。开启减少动态后使用原生滑条。上游控件自行管理透镜的 WebGL 视图，访客应用在软件渲染或低画质下还会主动切换轻量样式。分享功能只读取场景画布。

执行 `pnpm typecheck` 和 `pnpm test apps/web/src/admin apps/web/src/public-ui` 检查类型、时间轴与交互边界。构建后运行 `pnpm test:e2e --grep 'A08|idle control|charge cancels'`，分别核对实际拖动、快速按键、手势取消与键盘焦点。运行 `pnpm test:fluency` 对照两景在玻璃开启和不可用时的表现。
