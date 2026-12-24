import { createRoot } from 'react-dom/client'

async function boot() {
  const { default: App } =
    import.meta.env.MODE !== 'static' && /^\/admin(?:\/|$)/.test(location.pathname)
      ? await import('./admin/Admin')
      : await import('./public-ui/Home')
  const root = createRoot(document.getElementById('app')!)
  root.render(<App />)
  if (import.meta.hot) import.meta.hot.dispose(() => root.unmount())
}
void boot()
