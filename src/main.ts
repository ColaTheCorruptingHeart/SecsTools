import './assets/main.css'
import 'element-plus/dist/index.css'

import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import ElementPlus from 'element-plus'

// Let the browser activate the new worker after existing tabs close, without reloading editors.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(error => {
    console.error('Service worker registration failed:', error)
  })
}

const app = createApp(App)

app.use(router)
app.use(ElementPlus)

app.mount('#app')
