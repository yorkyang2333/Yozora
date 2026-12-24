import { createApp } from 'vue'

async function boot() {
  const app =
    import.meta.env.MODE !== 'static' && /^\/admin(?:\/|$)/.test(location.pathname)
      ? await import('./admin/Admin.vue')
      : await import('./public-ui/Home.vue')
  createApp(app.default).mount('#app')
}
void boot()
