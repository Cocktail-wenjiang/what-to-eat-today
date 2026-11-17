import test from 'node:test'
import assert from 'node:assert/strict'
import { useRecommendation } from '../composables/useRecommendation.js'
import { createMealPlanService } from '../server/mealPlanService.mjs'

test('首页导出选菜模式状态和动作，两种模式的消息独立，重置清空全部对话', async () => {
	globalThis.uni = { getStorageSync: () => '', setStorageSync() {} }
	globalThis.uniCloud = {
		callFunction: async ({ name }) => {
			assert.equal(name, 'mealPlan')
			return { result: {
				status: 'OK', message: '已选菜', dishes: [{ recipeId: 'R-006' }],
				context: 'signed', canSwap: true
			} }
		}
	}
	const state = useRecommendation()
	assert.equal(state.aiMode.value, 'meal')
	await state.sendAiMessage({ text: '有番茄和鸡蛋' })
	assert.equal(state.aiMessages.value[1].dishes[0].recipeId, 'R-006')
	assert.equal(state.aiCanSwap.value, true)
	state.setAiMode('conditions')
	assert.deepEqual(state.aiMessages.value, [])
	assert.equal(state.aiCanSwap.value, false)
	state.reset()
	state.setAiMode('meal')
	assert.deepEqual(state.aiMessages.value, [])
	assert.equal(state.aiParsing.value, false)
	delete globalThis.uniCloud
	delete globalThis.uni
})

test('HTTP和云函数收到空值、数组或非对象时不触发模型请求', async () => {
	const service = createMealPlanService({ chat: () => { throw new Error('不应请求模型') } })
	for (const body of [null, [], '有番茄', 1]) {
		assert.equal((await service(body)).status, 'INVALID_INPUT')
	}
	assert.equal((await service({ action: 'swap', context: 'e30.' + '好'.repeat(43) })).status, 'SESSION_EXPIRED')
})
