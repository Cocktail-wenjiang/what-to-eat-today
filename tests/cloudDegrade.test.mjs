/**
 * 云端降级与熔断测试
 *
 * 背景：2026-10-24 该阿里云空间云函数资源（GBs）耗尽，阿里云对每次 invoke
 * 都返回 `FC invoke failed, resource exhausted`。这次事故暴露两个问题：
 *
 *   1. 「云库直连」并不能在额度耗尽时兜底——clientDB 底层同样是云函数；
 *   2. 客户端没有任何熔断，用户每操作一次就打一次注定失败的请求。
 *
 * 本测试用 mock 的 uniCloud 复现该场景，锁定两条不变式：
 *   - 配额耗尽后，**推荐链路仍能出结果**（走本地种子 + 本地规则）；
 *   - 配额耗尽后，**不再发起任何云端调用**（callCount 不增长）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const SEED = JSON.parse(fs.readFileSync(path.join(ROOT, 'static/data/recipes.json'), 'utf8'))

/** 云端调用计数——所有「不该再调云端」的断言都看它 */
let callCount = 0
/** 云端行为：'quota' 额度耗尽，'ok' 正常，'empty' 新空间库为空 */
let cloudMode = 'quota'

globalThis.uni = {
	request({ url, success, fail }) {
		if (url === '/static/data/recipes.json') {
			success({ data: SEED })
			return
		}
		fail && fail(new Error('not found'))
	},
	getStorageSync() {
		return ''
	},
	setStorageSync() {}
}

globalThis.uniCloud = {
	callFunction({ name }) {
		callCount += 1
		if (cloudMode === 'quota') {
			const error = new Error('FC invoke failed, resource exhausted.')
			error.errMsg = 'cloud.callFunction:fail FC invoke failed, resource exhausted.'
			return Promise.reject(error)
		}
		if (name === 'recommend') {
			if (cloudMode === 'empty') {
				// 新空间刚建、菜谱还没导入：云函数如实报告库为空
				return Promise.resolve({
					result: { error: '菜谱库为空', code: 'EMPTY_LIBRARY', recommendations: [] }
				})
			}
			return Promise.resolve({
				result: { id: 'h1', mode: 'recommend-cloud', recommendations: [] }
			})
		}
		return Promise.resolve({ result: { ok: true, answer: '可以呀' } })
	},
	database() {
		return {
			collection() {
				return {
					count: () => Promise.resolve({ result: { total: 0 } }),
					add: () => {
						// 额度耗尽时连写库也会被拒；库为空但额度正常时写入应当成功
						if (cloudMode === 'quota') {
							return Promise.reject(new Error('FC invoke failed, resource exhausted.'))
						}
						return Promise.resolve({ result: { id: 'h1' } })
					},
					orderBy: () => ({ limit: () => ({ get: () => Promise.reject(new Error('quota')) }) }),
					skip: () => ({ limit: () => ({ get: () => Promise.resolve({ result: { data: [] } }) }) }),
					get: () => Promise.resolve({ result: { data: [] } })
				}
			}
		}
	}
}

const client = await import('../api/client.js')
const health = await import('../utils/cloudHealth.js')

test('配额耗尽：推荐仍能出结果，且只试一次云端', async () => {
	health.__resetCloudHealth()
	callCount = 0
	cloudMode = 'quota'

	const result = await client.requestRecommendation({
		servings: 2,
		max_minutes: 30,
		preference: '不限',
		allergy: ''
	})

	// 结果必须存在——用户不该因为云端挂了而看不到菜
	assert.ok(result.recommendations.length > 0, '降级后仍应有推荐结果')
	assert.equal(result.degraded, true, '应标记为降级')
	assert.equal(callCount, 1, `配额耗尽只该试一次云端，实际 ${callCount} 次`)
	assert.equal(health.isQuotaExhausted(), true, '应进入配额耗尽冷却')
})

test('配额耗尽：后续调用不再发起任何云端请求', async () => {
	const before = callCount
	const result = await client.requestRecommendation({
		servings: 2,
		max_minutes: 30,
		preference: '不限',
		allergy: ''
	})

	assert.ok(result.recommendations.length > 0)
	assert.equal(callCount, before, `熔断后不该再调云端，实际新增 ${callCount - before} 次`)
})

test('配额耗尽：AI 解析快速失败，不发起云端请求', async () => {
	const before = callCount
	await assert.rejects(
		() => client.parseNaturalLanguage('两个人吃，二十分钟'),
		(error) => {
			assert.equal(error.name, 'ApiError')
			assert.match(error.detail || '', /配额耗尽/, 'detail 应说明是配额耗尽')
			return true
		}
	)
	assert.equal(callCount, before, '熔断后 AI 解析不该调云端')
})

test('菜谱池直接读本地，零云端调用', async () => {
	const before = callCount
	const pool = await client.ensureRecipePool()
	assert.ok(pool.length >= 510, `本地种子应有 510 条，实际 ${pool.length}`)
	assert.equal(callCount, before, '菜谱池不该触发云端调用')
})

test('成功一次即解除熔断', async () => {
	health.__resetCloudHealth()
	cloudMode = 'ok'
	callCount = 0

	await client.requestRecommendation({
		servings: 2,
		max_minutes: 30,
		preference: '不限',
		allergy: ''
	})

	assert.equal(health.isCloudHealthy(), true)
	assert.equal(callCount, 1, '健康状态下应走主通道，只调一次')
})

test('错误分类：配额 / 瞬时 / 业务', () => {
	assert.equal(health.classifyCloudError('FC invoke failed, resource exhausted.'), 'quota')
	assert.equal(health.classifyCloudError({ errMsg: 'PrePayResourceExhausted' }), 'quota')
	assert.equal(health.classifyCloudError('resource_exhausted'), 'quota')
	assert.equal(health.classifyCloudError('请求超时'), 'transient')
	assert.equal(health.classifyCloudError('ETIMEDOUT'), 'transient')
	assert.equal(health.classifyCloudError('参数校验失败'), 'other')
	assert.equal(health.classifyCloudError(null), 'other')
})

test('瞬时失败需要连续两次才熔断', () => {
	health.__resetCloudHealth()
	health.noteFailure(new Error('请求超时'))
	assert.equal(health.isCloudHealthy(), true, '单次抖动不该熔断')
	health.noteFailure(new Error('请求超时'))
	assert.equal(health.isCloudHealthy(), false, '连续两次应熔断')
	health.noteSuccess()
	assert.equal(health.isCloudHealthy(), true, '成功一次即恢复')
})

test('业务错误不参与熔断', () => {
	health.__resetCloudHealth()
	health.noteFailure(new Error('参数校验失败'))
	assert.equal(health.isCloudHealthy(), true)
})

test('云端菜谱库为空时降级到本地，而不是给用户空页面', async () => {
	health.__resetCloudHealth()
	cloudMode = 'empty'
	callCount = 0

	const result = await client.requestRecommendation({
		servings: 2,
		max_minutes: 30,
		preference: '不限',
		allergy: ''
	})

	assert.ok(result.recommendations.length > 0, '库为空时必须回落到本地菜谱')
	assert.equal(result.degraded, true)
	assert.equal(callCount, 1, '只该尝试一次云端')
	// 库为空是结构性故障而非额度问题，不应触发 10 分钟长冷却
	assert.equal(health.isQuotaExhausted(), false, '库为空不该被误判为额度耗尽')
})

/**
 * 运行时云空间识别。
 *
 * 换空间事故的排查难点在于：H5 的 spaceId 由 HBuilderX 注入，**源码里查不到**，
 * 所以「请求到底打到哪个空间」只能靠运行时自报。这个能力一旦坏掉（比如读 config
 * 抛错把启动流程带崩），排查就会退回「靠猜」。
 */
test('能读出运行时云空间，并区分「取不到」的两种原因', () => {
	health.__resetCloudHealth()

	globalThis.uniCloud = { ...globalThis.uniCloud, config: { provider: 'alipay', spaceId: 'env-test', endpoint: 'https://x' } }
	assert.deepEqual(health.describeCloudTarget(), {
		provider: 'alipay',
		spaceId: 'env-test',
		endpoint: 'https://x',
		readable: true
	})
	assert.match(health.cloudTargetLine(), /alipay \/ env-test/)

	// 已注入但没有 config：不能抛错，要如实说「取不到」
	globalThis.uniCloud = { callFunction: () => Promise.resolve({}) }
	const target = health.describeCloudTarget()
	assert.equal(target.readable, false)
	assert.equal(target.spaceId, '')
	assert.match(health.cloudTargetLine(), /取不到/)

	// uniCloud 完全不存在（非 uni 环境 / 构建早期）同样不能抛
	const saved = globalThis.uniCloud
	globalThis.uniCloud = undefined
	assert.equal(health.describeCloudTarget().readable, false)
	globalThis.uniCloud = saved
})
