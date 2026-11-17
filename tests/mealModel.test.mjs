import test from 'node:test'
import assert from 'node:assert/strict'
import { createBudgetedChat } from '../server/mealModel.mjs'

test('模型失败时切换备用型号，整轮剩余时间限制每次调用', async () => {
	let now = 100
	const seen = []
	const chat = createBudgetedChat({
		config: { apiKey: 'test', baseUrl: 'https://unused.invalid', model: 'first' },
		models: ['first', 'second'], deadline: 1100, now: () => now,
		transport: async (config, body, timeout) => {
			seen.push([body.model, timeout])
			if (body.model === 'first') { now = 900; throw new Error('timeout') }
			return { choices: [{ message: { content: '{"ingredients":[]}' } }], usage: {} }
		}
	})
	const result = await chat([{ role: 'user', content: 'test' }], { maxTokens: 4000 })
	assert.equal(result.ok, true)
	assert.equal(result.model, 'second')
	assert.deepEqual(seen, [['first', 1000], ['second', 200]])
	assert.equal((await chat([{ role: 'user', content: 'test' }])).ok, true)
	now = 1101
	const expired = await chat([{ role: 'user', content: 'test' }])
	assert.equal(expired.ok, false)
})

test('缺少配置不发网络请求，错误消息不包含上游响应', async () => {
	const chat = createBudgetedChat({
		config: {}, transport: async () => { throw new Error('must not run') }
	})
	const result = await chat([])
	assert.equal(result.ok, false)
	assert.doesNotMatch(JSON.stringify(result), /must not run/)
})
