/**
 * 离线问答兜底测试
 *
 * 背景：菜谱问答必须经过云函数（模型密钥不能下发到客户端），而云函数受服务空间
 * 算力额度约束。额度见底时整个空间停服，这条链路就彻底失效——2026-10-24 起
 * 已连续遇到两次，用户看到的是「永远回答不了」。
 *
 * 但其中一类问题本来就有答案：用户问的正好是菜谱库里已有的菜。
 * 本测试锁定这条兜底的两个关键性质：
 *   1. **能答**：问库里有的菜，给出食材与步骤；
 *   2. **不乱答**：没有明确点出菜名时一律返回 null——宁可漏，不能错。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const SEED = JSON.parse(fs.readFileSync(path.join(ROOT, 'static/data/recipes.json'), 'utf8'))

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
	callFunction: () => Promise.reject(new Error('cloud should not be called'))
}

const local = await import('../utils/localAnswer.js')

test('问库里已有的菜，能给出食材与做法', async () => {
	const answer = await local.findLocalAnswer('番茄炒蛋怎么做才不出水？')
	assert.ok(answer, '菜名明确时必须有兜底答案')
	assert.equal(answer.title, '番茄炒蛋')
	assert.match(answer.text, /番茄/, '应包含食材')
	assert.match(answer.text, /\d+\.\s/, '应包含带序号的步骤')
})

test('多个菜名同时命中时取最具体的那个', () => {
	// 「玉米排骨汤」是「山药玉米排骨汤」的子串，问句里出现的是后者
	const dishes = SEED.filter((item) => item.name === '玉米排骨汤' || item.name === '山药玉米排骨汤')
	assert.equal(dishes.length, 2, '前置条件：这两个菜名在库里都存在')

	const matched = local.matchDish('山药玉米排骨汤要炖多久？', SEED)
	assert.equal(matched.name, '山药玉米排骨汤')

	// 只说短的，就答短的
	assert.equal(local.matchDish('玉米排骨汤要炖多久？', SEED).name, '玉米排骨汤')
})

test('没点出菜名时不猜——宁可漏，不能错', async () => {
	// 这是推荐类问题，不是问答；乱答一道菜比说「没查出来」更糟
	assert.equal(await local.findLocalAnswer('我有土豆和鸡腿，能做点什么？'), null)
	assert.equal(await local.findLocalAnswer('你是什么模型？'), null)
	assert.equal(await local.findLocalAnswer(''), null)
	assert.equal(await local.findLocalAnswer('   '), null)
	assert.equal(local.matchDish('随便来点吃的', SEED), null)
})

test('答案长度受控，不会把整篇菜谱倒给用户', () => {
	const recipe = SEED[0]
	const text = local.composeAnswer(recipe)
	assert.ok(text.length <= 260, `兜底答案应控制在 260 字内，实际 ${text.length}`)
	assert.match(text, new RegExp(String(recipe.minutes)), '应带上用时')
})
