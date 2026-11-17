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
