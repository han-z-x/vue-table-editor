import { createApp } from 'vue'
import App from './App.vue'
// 样式需要单独引入：组件样式与 KaTeX 样式都在这一个文件里，字体在包内的 fonts/ 目录下
import 'vue-table-editor/style.css'

createApp(App).mount('#app')
