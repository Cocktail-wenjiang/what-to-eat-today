import test from 'node:test'
import assert from 'node:assert/strict'
import { createMealPlanService } from '../server/mealPlanService.mjs'

const parsed = (extra = {}) => ({
	ingredients: ['西红柿', '鸡蛋'], quantities: {}, noPantry: [], avoid: [],
	servings: 2, maxMinutes: 30, needsMore: false, outOfScope: false, ...extra
})

function serviceFor(req = parsed(), choose) {
	const turns = []
	const service = createMealPlanService({
		secret: 'test-only-session-signing-key',
		chat: async (messages) => {
			turns.push(messages)
			const selecting = messages[1].content.includes('候选菜谱：')
			let data = req
			if (selecting) {
				const lines = [...messages[1].content.matchAll(/\[(C\d+)\] (R-\d+) ([^｜\n]+)/g)]
				data = { dishes: choose ? choose(lines) : lines.slice(0, 2).map((m) => ({
					recipeId: m[2], cite: m[1], reason: '用到手头的番茄和鸡蛋'
				})) }
			}
			return { ok: true, text: JSON.stringify(data), usage: {}, model: 'test-model', ms: 1 }
		}
	})
	return { service, turns }
}

test('口语选菜返回可打开的库内菜谱及换菜上下文，不泄露服务端信息', async () => {
	const { service } = serviceFor()
	const result = await service({ text: '有西红柿和鸡蛋，两个人吃' })
	assert.equal(result.status, 'OK')
	assert.ok(result.dishes.length)
	assert.equal(result.request.ingredients[0], '番茄')
	for (const dish of result.dishes) {
		assert.ok(dish.recipeId)
		assert.ok(dish.steps.length)
		assert.ok(dish.ingredients.length)
		assert.deepEqual(dish.missing, [])
	}
	assert.ok(result.context)
	assert.doesNotMatch(JSON.stringify(result), /test-model|apiKey|fallbackFrom|modelCalls|output\/lab7/)
})

test('换一道复用需求，排除上一轮全部菜品，再无候选时明确结束', async () => {
	const { service, turns } = serviceFor()
	let result = await service({ text: '有番茄和鸡蛋' })
	const seen = new Set([...result.dishes, ...result.suggestions].map((d) => d.recipeId))
	const firstTurns = turns.length
	result = await service({ action: 'swap', context: result.context })
	assert.equal(turns.length, firstTurns + 1, '换菜仅应调用选菜模型')
	for (const dish of [...result.dishes, ...result.suggestions]) {
		assert.ok(!seen.has(dish.recipeId), '换菜不能重复已展示的菜')
	}
	let count = 0
	while (result.status !== 'NO_MORE' && count++ < 30) {
		for (const dish of [...result.dishes, ...result.suggestions]) seen.add(dish.recipeId)
		result = await service({ action: 'swap', context: result.context })
		for (const dish of [...result.dishes, ...result.suggestions]) {
			assert.ok(!seen.has(dish.recipeId), '后续换菜不能回到较早展示的菜')
		}
	}
	assert.equal(result.status, 'NO_MORE')
	assert.equal(result.canSwap, false)
})

test('缺少食材信息时追问，不生成菜单', async () => {
	const { service, turns } = serviceFor(parsed({ ingredients: [], needsMore: true }))
	const result = await service({ text: '随便做点吧' })
	assert.equal(result.status, 'INSUFFICIENT_INFO')
	assert.deepEqual(result.dishes, [])
	assert.equal(turns.length, 1)
})

test('份量不足的菜只作为需补充的备选，不宣称现在就够做', async () => {
	const { service } = serviceFor(parsed({
		quantities: { 番茄: { qty: 0.01, unit: '个' }, 鸡蛋: { qty: 0.01, unit: '个' } }
	}), (lines) => lines.filter((m) => m[3] === '番茄炒蛋').map((m) => ({
		recipeId: m[2], cite: m[1], reason: '番茄和鸡蛋够两个人吃'
	})))
	const result = await service({ text: '只有一点番茄和鸡蛋，两个人吃' })
	assert.equal(result.status, 'NEEDS_SUPPLIES')
	assert.deepEqual(result.dishes, [])
	assert.ok(result.suggestions.some((d) => d.portionShort.length))
	assert.doesNotMatch(result.suggestions[0].reason, /够两个人吃/)
})

test('明确没有的调料必须显示缺料，不能归入常备调料', async () => {
	const { service } = serviceFor(parsed({ ingredients: ['豆腐', '葱'], noPantry: ['生抽'] }))
	const result = await service({ text: '有豆腐和葱，生抽用完了' })
	for (const dish of result.dishes) assert.ok(!dish.ingredients.includes('生抽'))
	assert.ok(result.suggestions.some((d) => d.missing.includes('生抽')))
})

test('时间上限和忌口在检索前生效，模型无法选择冲突菜品', async () => {
	const { service } = serviceFor(parsed({ maxMinutes: 5, avoid: ['鸡蛋'] }))
	const result = await service({ text: '有番茄和鸡蛋，不吃鸡蛋，五分钟' })
	for (const dish of [...result.dishes, ...result.suggestions]) {
		assert.ok(dish.minutes <= 5)
		assert.ok(!dish.ingredients.includes('鸡蛋'))
	}
})

test('引用错配和库外菜品不能通过结果检查', async () => {
	const { service } = serviceFor(parsed(), (lines) => [
		{ recipeId: lines[0][2], cite: 'C999', reason: '不用买菜' },
		{ recipeId: 'R-NOT-IN-LIB', cite: 'C1', reason: '随便编一道' }
	])
	const result = await service({ text: '有番茄和鸡蛋' })
	assert.equal(result.status, 'VERIFY_FAILED')
	assert.deepEqual(result.dishes, [])
})

test('篡改的上下文不能用来换菜，过长输入不发起模型调用', async () => {
	const { service, turns } = serviceFor()
	const first = await service({ text: '有番茄和鸡蛋' })
	const result = await service({ action: 'swap', context: first.context + 'tampered' })
	assert.equal(result.status, 'SESSION_EXPIRED')
	const calls = turns.length
	const invalid = await service({ text: '菜'.repeat(121) })
	assert.equal(invalid.status, 'INVALID_INPUT')
	assert.equal(turns.length, calls)
})

test('模型失败或格式错误时不能伪装为推荐成功', async () => {
	// 格式错误不降级：判 SCHEMA_INVALID，且不把半截结果当推荐返回
	const broken = createMealPlanService({
		secret: 'test-key',
		chat: async () => ({ ok: true, text: 'invalid JSON', usage: {}, model: 'test' })
	})
	const r1 = await broken({ text: '有番茄和鸡蛋' })
	assert.equal(r1.status, 'SCHEMA_INVALID')
	assert.deepEqual(r1.dishes, [])

	// 模型不可用可以降级到规则链路，但必须带 degraded 标记并关闭换菜，
	// 不能以正常结果的形式返回——否则用户会把规则结果当作模型结果。
	const down = createMealPlanService({
		secret: 'test-key',
		chat: async () => ({ ok: false, message: 'secret internal error' })
	})
	const r2 = await down({ text: '有番茄和鸡蛋' })
	assert.ok(r2.status === 'MODEL_FAILED' || r2.degraded === true, '失败必须显式表达')
	if (r2.degraded) {
		assert.match(r2.message, /规则匹配/)
		assert.equal(r2.canSwap, false)
	} else {
		assert.deepEqual(r2.dishes, [])
	}
	assert.doesNotMatch(JSON.stringify(r2), /secret internal error/)
})

test('忌口“虾”也排除“虾仁”，不能因食材名带修饰漏过', async () => {
	const { service, turns } = serviceFor(parsed({ ingredients: ['鸡蛋', '虾仁'], avoid: ['虾'] }))
	const result = await service({ text: '有鸡蛋和虾仁，但是这次不能吃虾' })
	assert.equal(result.status, 'OK')
	for (const dish of [...result.dishes, ...result.suggestions]) {
		assert.ok(dish.ingredients.every((name) => !name.includes('虾')))
	}
	const selectionInput = turns[1][1].content.split('候选菜谱：')[1]
	assert.doesNotMatch(selectionInput, /虾/)
})

test('模型不可用时，对无法核对的用时、忌口和调料限制停止推荐', async () => {
	const service = createMealPlanService({
		chat: async () => ({ ok: false, code: 'MODEL_UNAVAILABLE' })
	})
	for (const text of [
		'有番茄和鸡蛋，必须1分钟做完',
		'有鸡蛋和虾仁，但不能吃虾',
		'有豆腐和葱，生抽用完了'
	]) {
		const result = await service({ text })
		assert.equal(result.status, 'MODEL_FAILED', text)
		assert.deepEqual(result.dishes, [])
		assert.deepEqual(result.suggestions, [])
		assert.equal(result.canSwap, false)
		assert.match(result.message, /手动.*筛选/)
	}
	const normal = await service({ text: '有番茄和鸡蛋，想看看食谱' })
	assert.equal(normal.status, 'OK')
	assert.equal(normal.degraded, true)
	assert.ok(normal.dishes.length > 0)
	const unsupported = await service({ text: '有番茄和鸡蛋，帮我安排整周食谱' })
	assert.equal(unsupported.status, 'OUT_OF_SCOPE')
	assert.deepEqual(unsupported.dishes, [])
})

test('后续对话模型失败时，不使用会遗漏上轮忌口的无上下文规则匹配', async () => {
	const { service } = serviceFor(parsed({ avoid: ['虾'] }), (lines) => lines.slice(0, 1)
		.map(([_, cite, recipeId]) => ({ recipeId, cite, reason: '使用手头食材' })))
	const previous = await service({ text: '有番茄和鸡蛋，这次不吃虾' })
	assert.equal(previous.status, 'OK')
	assert.ok(previous.context)
	const offline = createMealPlanService({
		secret: 'test-only-session-signing-key',
		chat: async () => ({ ok: false, code: 'MODEL_UNAVAILABLE' })
	})
	const result = await offline({ text: '还有鸡蛋和虾仁', context: previous.context })
	assert.equal(result.status, 'MODEL_FAILED')
	assert.deepEqual(result.dishes, [])
	assert.deepEqual(result.suggestions, [])
})
