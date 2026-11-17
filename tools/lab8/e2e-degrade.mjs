#!/usr/bin/env node
/**
 * E2E-08 专用：把 chat 换成必定失败的实现，验证「AI 不可用 → 规则匹配」这条降级链路。
 *
 * 之所以单独跑：降级要看的是服务层行为，走 HTTP 时无法注入失败的模型。
 * 结果写 output/lab8/e2e-degrade.json，由 e2e.mjs 汇总进总表。
 */
import fs from 'node:fs'
import path from 'node:path'
import { createMealPlanService } from '../../server/mealPlanService.mjs'

const OUT_DIR = path.resolve('output/lab8')

const failingChat = async () => ({
	ok: false,
	code: 'MODEL_FAILED',
	message: '模拟模型不可用',
	ms: 1,
	attempts: 1
})

const service = createMealPlanService({ chat: failingChat })
const t0 = Date.now()
const result = await service({ text: '有番茄和鸡蛋，两个人吃' })
const ms = Date.now() - t0

const payload = {
	generatedAt: new Date().toISOString(),
	status: result.status,
	degraded: Boolean(result.degraded),
	degradedReason: result.degradedReason || '',
	canSwap: Boolean(result.canSwap),
	dishes: (result.dishes || []).length,
	names: (result.dishes || []).map((d) => d.name),
	message: result.message,
	ms
}

fs.mkdirSync(OUT_DIR, { recursive: true })
fs.writeFileSync(path.join(OUT_DIR, 'e2e-degrade.json'), JSON.stringify(payload, null, 1))
console.log(JSON.stringify(payload, null, 1))
