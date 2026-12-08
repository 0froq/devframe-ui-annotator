import { createApp } from 'vue'
import App from './App.vue'

createApp(App).mount('#app')

// The page script is served by the playground host, not bundled: load it after
// the app so the fixture page looks like any other app with a dock script on it.
const pageScript = document.createElement('script')
pageScript.type = 'module'
pageScript.src = '/__df-inject/index.mjs'
document.head.append(pageScript)

