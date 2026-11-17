/**
 * 超时链不变量测试
 *
 * 两条 AI 链路都依赖同一个严格递增关系：
 *
 *     单次外呼上限 ≤ 路径总预算 < 云函数超时 < 客户端超时
 *
 * 破坏它的后果是**静默多花钱**：客户端先超时，用户那边已经看到失败，
 * 而云端还在跑、还在按「内存 × 时长」计费——等于为一次用户看不到的调用付钱。
 * 这个约束此前只写在注释里，改参数时很容易顾此失彼，所以用测试钉住。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const FN_DIR = path.join(ROOT, 'uniCloud-alipay/cloudfunctions')

const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8')

/** 从源码里取一个常量值，兼容云函数的 `name: 123` 与客户端的 `const NAME = 123` 两种写法 */
function numberFrom(source, name) {
	const match = source.match(new RegExp(`\\b${name}\\s*[=:]\\s*(\\d+)`))
	assert.ok(match, `没找到 ${name}，配置改名了？`)
	return Number(match[1])
}

const ragSrc = readFileSync(path.join(FN_DIR, 'ragQuery/index.js'), 'utf8')
const parseSrc = readFileSync(path.join(FN_DIR, 'aiParseRequest/index.js'), 'utf8')
const ragPkg = JSON.parse(readFileSync(path.join(FN_DIR, 'ragQuery/package.json'), 'utf8'))
const parsePkg = JSON.parse(readFileSync(path.join(FN_DIR, 'aiParseRequest/package.json'), 'utf8'))
const clientSrc = read('api/client.js')
const qaSrc = read('pages/qa/qa.vue')

test('问答链路：请求上限 ≤ 函数超时 ≤ 客户端超时', () => {
	const request = numberFrom(ragSrc, 'requestTimeout')
	const fn = ragPkg['cloudfunction-config'].timeout * 1000
	const client = numberFrom(qaSrc, 'TIMEOUT')

	assert.ok(request < fn, `请求上限 ${request} 应小于函数超时 ${fn}`)
	assert.ok(fn < client, `函数超时 ${fn} 应小于客户端超时 ${client}`)
})

test('解析链路：识图单次上限 ≤ 路径总预算 < 函数超时 < 客户端超时', () => {
	const imageRequest = numberFrom(parseSrc, 'imageRequestTimeout')
	const imageBudget = numberFrom(parseSrc, 'imageBudget')
	const textRequest = numberFrom(parseSrc, 'requestTimeout')
	const textBudget = numberFrom(parseSrc, 'textBudget')
	const fn = parsePkg['cloudfunction-config'].timeout * 1000
	const client = numberFrom(clientSrc, 'AI_PARSE_TIMEOUT_MS')

	assert.ok(imageRequest <= imageBudget, `识图单次 ${imageRequest} 应不超过总预算 ${imageBudget}`)
	assert.ok(imageBudget < fn, `识图总预算 ${imageBudget} 应小于函数超时 ${fn}`)
	assert.ok(fn < client, `函数超时 ${fn} 应小于客户端超时 ${client}`)
	assert.ok(textRequest <= textBudget, `文本单次 ${textRequest} 应不超过总预算 ${textBudget}`)
	assert.ok(textBudget < fn, `文本总预算 ${textBudget} 应小于函数超时 ${fn}`)
})

test('内存规格与实测峰值匹配（128 MB 是当前取值）', () => {
	assert.equal(parsePkg['cloudfunction-config'].memorySize, 128)
	assert.equal(ragPkg['cloudfunction-config'].memorySize, 128)
})
