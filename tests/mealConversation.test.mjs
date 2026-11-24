import test from 'node:test'
import assert from 'node:assert/strict'
import { useMealConversation } from '../composables/useMealConversation.js'

test('对话显示菜单，换菜沿用已签名条件，新对话清空上下文', async () => {
	const requests = []
	const conversation = useMealConversation(async (body) => {
		requests.push(body)
		return {
			status: 'OK', message: '选好了', context: 'signed-context', canSwap: true,
			dishes: [{ recipeId: 'R-006', name: '番茄炒蛋', steps: ['炒蛋'] }], suggestions: []
		}
	})
	await conversation.send({ text: '有番茄和鸡蛋' })
	assert.equal(conversation.messages.value[1].dishes[0].name, '番茄炒蛋')
	assert.equal(conversation.canSwap.value, true)
	await conversation.send({ text: '换一道' })
	assert.equal(requests[1].action, 'swap')
	assert.equal(requests[1].context, 'signed-context')
	conversation.reset()
	assert.deepEqual(conversation.messages.value, [])
	assert.equal(conversation.canSwap.value, false)
	await conversation.send({ text: '有土豆' })
	assert.equal(requests[2].context, '')
})

test('清空对话后，旧请求完成不能回写消息和换菜状态', async () => {
	let finish
	const conversation = useMealConversation(() => new Promise((resolve) => { finish = resolve }))
	const pending = conversation.send({ text: '有番茄' })
	assert.equal(conversation.parsing.value, true)
	conversation.reset()
	finish({ status: 'OK', message: '旧结果', dishes: [], context: 'old', canSwap: true })
	await pending
	assert.deepEqual(conversation.messages.value, [])
	assert.equal(conversation.canSwap.value, false)
	assert.equal(conversation.parsing.value, false)
})

test('接口失败后可以重试，无候选时禁用换菜，已显示的结果仍保留', async () => {
	let count = 0
	const conversation = useMealConversation(async () => {
		count++
		if (count === 1) throw new Error('暂时不可用')
		return { status: 'NO_MORE', message: '没有更多菜了', dishes: [], suggestions: [], canSwap: false }
	})
	await conversation.send({ text: '有番茄' })
	assert.equal(conversation.messages.value[1].error, true)
	assert.equal(conversation.parsing.value, false)
	await conversation.send({ text: '再试一次' })
	assert.equal(conversation.messages.value[3].text, '没有更多菜了')
	assert.equal(conversation.canSwap.value, false)
})

test('放弃等待：立即停止等待，迟到的结果不再写回气泡', async () => {
	let finish
	const conversation = useMealConversation(() => new Promise((resolve) => { finish = resolve }))
	const pending = conversation.send({ text: '有番茄和鸡蛋' })
	assert.equal(conversation.parsing.value, true)
	const task = conversation.taskId.value
	assert.match(task, /^MP-\d{8}-\d{6}-[a-z0-9]{4}$/)
	const cancelled = conversation.cancel()
	assert.equal(cancelled, true)
	assert.equal(conversation.parsing.value, false)
	assert.equal(conversation.messages.value[1].pending, false)
	assert.equal(conversation.messages.value[1].canceled, true)
	finish({ status: 'OK', taskId: task, message: '迟到的结果', dishes: [{ recipeId: 'R-006' }], context: 'late', canSwap: true })
	await pending
	assert.equal(conversation.messages.value.length, 2)
	assert.equal(conversation.messages.value[1].dishes, undefined)
	assert.equal(conversation.canSwap.value, false)
})

test('任务编号随请求发出，编号对不上的结果不会写进气泡', async () => {
	const requests = []
	let finish
	const conversation = useMealConversation(async (body) => {
		requests.push(body)
		return new Promise((resolve) => { finish = resolve })
	})
	const pending = conversation.send({ text: '有番茄' })
	const sent = requests[0].taskId
	assert.match(sent, /^MP-/)
	finish({ status: 'OK', taskId: 'MP-OTHER-TASK', message: '别的任务', dishes: [{ recipeId: 'R-001' }], canSwap: true })
	await pending
	assert.equal(conversation.messages.value[1].dishes, undefined)
	assert.notEqual(conversation.messages.value[1].text, '别的任务')
})

test('刷新提示：未完成任务的标记只用来提示重新操作，不缓存结果', async () => {
	const store = new Map()
	globalThis.uni = {
		getStorageSync: (k) => store.get(k) || '',
		setStorageSync: (k, v) => store.set(k, v),
		removeStorageSync: (k) => store.delete(k)
	}
	try {
		const stalled = useMealConversation(() => new Promise(() => {}))
		stalled.send({ text: '有豆腐和葱' })
		assert.ok(store.get('what-to-eat:meal-pending'))
		// 刷新：新的会话实例读到标记，提示后立即清掉
		const reloaded = useMealConversation(async () => ({ status: 'OK', message: 'ok', dishes: [], canSwap: false }))
		assert.match(reloaded.restoreNotice.value, /没有完成/)
		assert.match(reloaded.restoreNotice.value, /重新说一次食材/)
		assert.equal(store.has('what-to-eat:meal-pending'), false)
		assert.deepEqual(reloaded.messages.value, [])
	} finally {
		delete globalThis.uni
	}
})

