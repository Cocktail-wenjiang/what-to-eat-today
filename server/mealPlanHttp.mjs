import { randomUUID } from 'node:crypto'
import { readMealModelConfig } from './model-config.mjs'
import { MODEL_CHAIN } from './meal-planner/config.mjs'
import { createMealPlanService } from './mealPlanService.mjs'
import { createBudgetedChat } from './mealModel.mjs'

/** Vite开发服务器和构建后的预览服务器共用。 */
export function mealPlanPlugin() {
	const secret = process.env.MEAL_SESSION_SECRET || randomUUID()
	let active = 0
	function install(server) {
		server.middlewares.use('/api/meal-plan', async (req, res) => {
			res.setHeader('Content-Type', 'application/json; charset=utf-8')
			res.setHeader('Cache-Control', 'no-store')
			if (req.method !== 'POST') {
				res.statusCode = 405
				res.end(JSON.stringify({ message: '请提交选菜条件' }))
				return
			}
			const origin = req.headers.origin
			let sameOrigin = true
			try { if (origin) sameOrigin = new URL(origin).host === req.headers.host } catch { sameOrigin = false }
			if (!sameOrigin) {
				res.statusCode = 403
				res.end(JSON.stringify({ message: '请从应用页面发起请求' }))
				return
			}
			if (active >= 2) {
				res.statusCode = 429
				res.end(JSON.stringify({ message: '正在选菜，请稍后重试' }))
				return
			}
			active++
			try {
				let raw = ''
				req.setEncoding('utf8')
				for await (const chunk of req) {
					raw += chunk.toString('utf8')
					if (Buffer.byteLength(raw) > 24000) throw new Error('Request too large')
				}
				let body
				try { body = JSON.parse(raw) } catch {
					res.statusCode = 400
					res.end(JSON.stringify({ message: '没有读到选菜条件，请重试' }))
					return
				}
				const config = readMealModelConfig()
				const model = process.env.LAB7_MODEL || config.model
				const chat = createBudgetedChat({
					config, models: model ? [model, ...MODEL_CHAIN.filter((m) => m !== model)] : MODEL_CHAIN
				})
				const service = createMealPlanService({ chat, secret })
				const result = await service(body)
				res.end(JSON.stringify(result))
			} catch (error) {
				res.statusCode = 400
				res.end(JSON.stringify({ message: '这次请求没有完成，请重试' }))
			} finally { active-- }
		})
	}
	return { name: 'meal-plan-api', configureServer: install, configurePreviewServer: install }
}
