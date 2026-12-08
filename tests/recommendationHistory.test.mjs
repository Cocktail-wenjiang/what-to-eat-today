import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { requestHistory, requestRecommendation } from '../api/client.js'

const require = createRequire(import.meta.url)
const { main: recommend } = require('../uniCloud-alipay/cloudfunctions/recommend/index.js')
const schema = JSON.parse(readFileSync(new URL('../uniCloud-alipay/database/recommendation_history.schema.json', import.meta.url), 'utf8'))
const recipe = { name: '蒸蛋', recipeId: 'test-egg', ingredients: ['鸡蛋'], minutes: 10, steps: ['蒸熟'] }
const request = { servings: 2, max_minutes: 30, preference: '不限', allergy: '虾' }

test('SEC-12 旧历史集合拒绝客户端读写', () => {
  assert.deepEqual(schema.permission, { read: false, create: false, update: false, delete: false })
})

test('SEC-13 云端推荐只查询菜谱集合', async () => {
  const collections = []
  const cursor = {
    where: () => cursor, skip: () => cursor, limit: () => cursor,
    get: async () => ({ data: [{ ...recipe, _id: 'test-egg' }] }), count: async () => ({ total: 1 }),
    add: async () => ({ id: 'legacy-write' })
  }
  globalThis.uniCloud = { database: () => ({ command: { lte: (value) => value }, collection: (name) => { collections.push(name); return cursor } }) }
  const result = await recommend(request)
  assert.ok(result.recommendations.length)
  assert.deepEqual(collections, ['recipes'])
})

test('SEC-14 推荐历史从当前设备读取，云端失败时也能保存', async () => {
  const device = new Map()
  let cloudDatabaseCalls = 0
  const collections = {
    add: async () => ({ result: { id: 'legacy-write' } }),
    orderBy: () => ({ limit: () => ({ get: async () => ({ result: { data: [] } }) }) })
  }
  globalThis.uni = {
    request: ({ success }) => success({ data: [recipe] }),
    getStorageSync: (key) => device.get(key),
    setStorageSync: (key, value) => device.set(key, structuredClone(value)),
    removeStorageSync: (key) => device.delete(key)
  }
  globalThis.uniCloud = {
    callFunction: async () => { throw new Error('模拟服务不可用') },
    database: () => { cloudDatabaseCalls += 1; return { collection: () => collections } }
  }
  assert.ok((await requestRecommendation(request)).recommendations.length)
  const { list } = await requestHistory()
  assert.equal(list.length, 1)
  assert.equal(list[0].allergy, request.allergy)
  assert.deepEqual(list[0].recommendations, [{ name: recipe.name }])
  device.clear()
  assert.deepEqual((await requestHistory()).list, [])
  assert.equal(cloudDatabaseCalls, 0)
})

test('SEC-15 本机历史最多保留50条', async () => {
  const device = new Map()
  globalThis.uni = {
    getStorageSync: (key) => device.get(key),
    setStorageSync: (key, value) => device.set(key, structuredClone(value))
  }
  globalThis.uniCloud = {
    callFunction: async () => ({
      result: { mode: 'recommend-cloud', recommendations: [{ name: '蒸蛋' }] }
    })
  }
  for (let index = 0; index < 55; index += 1) {
    await requestRecommendation({ ...request, servings: (index % 20) + 1 })
  }
  assert.equal((await requestHistory(100)).list.length, 50)
})
