import { defineConfig, loadEnv } from 'vite'
import uni from '@dcloudio/vite-plugin-uni'
import { mealPlanPlugin } from './server/mealPlanHttp.mjs'
import { qaPlugin } from './server/qaHttp.mjs'

/**
 * uni-app（Vue3 + Vite）编译配置
 *
 * 这个文件的作用是让项目既能在 HBuilderX 里运行，也能脱离 HBuilderX 用命令行编译：
 *   npm run dev:h5      → 本地开发服务器（改代码热更新）
 *   npm run build:h5    → 生产构建，产物在 dist/build/h5
 *
 * 之所以要引入它：在此之前本工程只能靠 HBuilderX 内置编译器运行，
 * 任何改动都无法在命令行验证，等于「改完不知道对不对」。
 */
export default defineConfig(({ mode }) => ({
	plugins: [uni(), mealPlanPlugin(), qaPlugin({ env: { ...loadEnv(mode, process.cwd(), ''), ...process.env } })]
}))
