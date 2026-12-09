import { createApp } from 'vue'
import App from './App.vue'
import { router } from './router'
import { applyCachedReadingPreferences } from './composables/useReadingPreferences'
import './assets/css/main.css'

applyCachedReadingPreferences()

createApp(App)
  .use(router)
  .mount('#app')
