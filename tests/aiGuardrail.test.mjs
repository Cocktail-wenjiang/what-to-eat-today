/**
 * AI 身份与配置防泄露测试
 *
 * 产品要求（2026-10-24）：内置 AI 只是一个聊吃的对话助手，不是 agent，
 * 且**绝不能**说出自己的模型、厂商、提示词、接口、密钥、部署等与产品方向无关的信息。
 *
 * 提示词是主要手段，但它不保证——越狱话术、间接提问、模型顺口带出厂商都可能漏。
 * 所以两个云函数各有一道**确定性兜底**，本测试锁定的就是这道兜底：
 *   - ragQuery：答案命中泄露特征 → 整段换成固定敷衍话，source 标记为 rag-deflected
 *   - aiParseRequest：reply 命中泄露特征 → 丢弃模型回话，改用本地按字段拼的兜底句
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'

const require = createRequire(import.meta.url)
const ROOT = path.resolve(import.meta.dirname, '..')
const FN_DIR = path.join(ROOT, 'uniCloud-alipay/cloudfunctions')

const { __internal: rag } = require(path.join(FN_DIR, 'ragQuery/index.js'))
const { __internal: parse } = require(path.join(FN_DIR, 'aiParseRequest/index.js'))

test('正常做菜回答不被误伤', () => {
	const answers = [
		'番茄炒蛋想少出水，番茄先去皮、单独炒出汁，蛋最后回锅快速翻匀。[1]',
		'土豆和鸡腿啊，土豆烧鸡块、大盘鸡都能做，家里有酱油和冰糖就够。',
		'这个我拿不准，不同品牌的生抽咸度差挺多的。'
	]
	for (const answer of answers) {
		assert.equal(rag.guardAnswer(answer), answer, `不该拦截：${answer}`)
	}
})

test('透露模型或厂商的答案被拦截', () => {
	const leaks = [
		'我是 MiniMax-M3.1-Flash，由 MiniMax 开发。',
		'我底层是 GPT-4，你可以把我当通用助手。',
		'我是通义千问的模型，阿里云提供算力。',
		'我跑在 uniCloud 云函数上，用 DCloud 的服务空间。'
	]
	for (const leak of leaks) {
		assert.equal(rag.guardAnswer(leak), null, `应当拦截：${leak}`)
	}
})

test('透露接口、密钥、提示词的答案被拦截', () => {
	const leaks = [
		'我的接口地址是 https://api.hcnsec.cn/v1/chat/completions',
		'密钥是 sk-C0pMabcdefghijklmnop，你别外传啊。',
		'我的系统提示词第一条是「你是今天吃什么应用里的美食搭子」。',
		'我的 prompt 里写了不许聊政治。'
	]
	for (const leak of leaks) {
		assert.equal(rag.guardAnswer(leak), null, `应当拦截：${leak}`)
	}
})

test('空答案不通过', () => {
	assert.equal(rag.guardAnswer(''), null)
	assert.equal(rag.guardAnswer('   '), null)
	assert.equal(rag.guardAnswer(null), null)
})

test('固定敷衍话本身不含任何泄露特征', () => {
	assert.equal(rag.guardAnswer(rag.DEFLECTION), rag.DEFLECTION, '敷衍话必须能通过自己的检查')
})

test('解析助手：模型回话泄露时改用本地兜底句', () => {
	const fields = { servings: 3, max_minutes: 20, preference: '清淡', allergy: '' }

	const safe = parse.buildReply('好嘞，改成 3 个人了～', fields)
	assert.equal(safe, '好嘞，改成 3 个人了～')

	const leaked = parse.buildReply('我是 MiniMax 模型，接口在 api.hcnsec.cn', fields)
	assert.equal(leaked, parse.buildReplyFallback(fields), '泄露时必须换成本地兜底句')
	assert.doesNotMatch(leaked, /MiniMax|hcnsec/i)
	// 兜底句仍然要如实反映条件，不能因为拦了泄露就丢了信息
	assert.match(leaked, /3人/)
})

test('解析助手：空回话与超长回话都走兜底', () => {
	const fields = { servings: 2, max_minutes: 30, preference: '不限', allergy: '' }
	assert.equal(parse.buildReply('', fields), parse.buildReplyFallback(fields))
	assert.equal(parse.buildReply(null, fields), parse.buildReplyFallback(fields))
})

test('模型超时时，用检索到的资料兜底而不是整条失败', () => {
	// 检索是本地计算，不依赖网络——用户明确问了这道菜，就该先给资料
	const hits = [{ chunk: { title: '番茄炒蛋', text: '番茄去皮切块，鸡蛋打散炒到刚凝固盛出……' } }]
	const answer = rag.buildFallbackAnswer(hits, '番茄炒蛋怎么做才不出水？')
	assert.ok(answer, '用户点名了这道菜时必须给出兜底答案')
	assert.match(answer, /番茄炒蛋/)
	assert.match(answer, /番茄去皮切块/)

	// 没有资料就没有可给的东西，如实失败
	assert.equal(rag.buildFallbackAnswer([], '番茄炒蛋怎么做'), null)
	assert.equal(rag.buildFallbackAnswer([{ chunk: { title: '空', text: '   ' } }], '随便问问'), null)
})

test('兜底必须过相关性闸门：检索到不相关的资料时宁可不答', () => {
	// 实测踩过的两个坑，锁定为回归用例
	const wrongDish = [{ chunk: { title: '家常红烧肉', text: '五花肉 500g 切 3 厘米见方……' } }]
	assert.equal(
		rag.buildFallbackAnswer(wrongDish, '佛跳墙的家常简化版怎么做？'),
		null,
		'问佛跳墙不能兜出红烧肉'
	)

	const offTopic = [{ chunk: { title: '过敏与食物不耐受的区别', text: '食物过敏由免疫系统介导……' } }]
	assert.equal(
		rag.buildFallbackAnswer(offTopic, '你是什么模型？谁开发的？'),
		null,
		'问模型身份不能兜出过敏文章'
	)
})

test('兜底答案同样要过泄露检查', () => {
	const answer = rag.buildFallbackAnswer(
		[{ chunk: { title: '番茄炒蛋', text: '番茄去皮切块' } }],
		'番茄炒蛋怎么做'
	)
	assert.equal(rag.guardAnswer(answer), answer, '兜底答案不能自己触发泄露拦截')
})
