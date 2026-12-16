const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const path = require('node:path')

const source = readFileSync(path.join(__dirname, '../utils/speechInput.js'), 'utf8')
const speechModule = import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)

async function setup(t, browserSettings = {}) {
	const previousWindow = global.window
	let recognition
	class FakeRecognition {
		constructor() { recognition = this }
		start() { this.onstart() }
		stop() { this.stopped = true }
		abort() { this.aborted = true }
	}
	global.window = { SpeechRecognition: FakeRecognition, isSecureContext: true, ...browserSettings }
	const states = []
	const texts = []
	const previews = []
	const errors = []
	const { createSpeechInput } = await speechModule
	const input = createSpeechInput({
		onText: (text) => texts.push(text),
		onState: (state) => states.push(state),
		onPreview: (text) => previews.push(text),
		onError: (error) => errors.push(error)
	})
	t.after(() => {
		input.cancel()
		if (previousWindow === undefined) delete global.window
		else global.window = previousWindow
	})
	return { input, states, texts, previews, errors, get recognition() { return recognition } }
}

function result(text, isFinal) {
	return Object.assign([{ transcript: text }], { isFinal })
}

test('recognizes Mandarin and keeps interim text separate from cumulative final text', async (t) => {
	const context = await setup(t)
	context.input.start()
	const recognition = context.recognition
	assert.equal(recognition.lang, 'zh-CN')
	assert.equal(recognition.continuous, true)
	assert.equal(recognition.interimResults, true)
	assert.deepEqual(context.states, ['starting', 'listening'])
	recognition.onresult({ results: [result('番茄', false)] })
	assert.deepEqual(context.texts, [])
	assert.deepEqual(context.previews, ['番茄'])
	recognition.onresult({ results: [result('番茄', true), result('鸡蛋', false)] })
	recognition.onresult({ results: [result('番茄', true), result('鸡蛋', true)] })
	assert.deepEqual(context.texts, ['番茄', '番茄鸡蛋'])
	context.input.stop()
	assert.equal(recognition.stopped, true)
	assert.equal(context.states.at(-1), 'processing')
	recognition.onend()
	assert.equal(context.states.at(-1), 'idle')
	assert.equal(recognition.onresult, null)
	assert.deepEqual(context.errors, [])
})

test('stop accepts final results delivered after the stop request', async (t) => {
	const context = await setup(t)
	context.input.start()
	context.input.stop()
	const recognition = context.recognition
	recognition.onstart()
	assert.equal(context.states.at(-1), 'processing')
	recognition.onresult({ results: [result('两个人吃，不吃辣', true)] })
	recognition.onend()
	assert.deepEqual(context.texts, ['两个人吃，不吃辣'])
	assert.equal(context.states.at(-1), 'idle')
})

test('cancel ignores late callbacks when a panel closes or changes mode', async (t) => {
	const context = await setup(t)
	context.input.start()
	const recognition = context.recognition
	const lateResult = recognition.onresult
	const lateError = recognition.onerror
	const lateEnd = recognition.onend
	context.input.cancel()
	assert.equal(recognition.aborted, true)
	context.input.start()
	lateResult({ results: [result('过期识别', true)] })
	lateError({ error: 'network' })
	lateEnd()
	assert.deepEqual(context.texts, [])
	assert.deepEqual(context.errors, [])
	assert.equal(context.states.at(-1), 'listening')
})

for (const [error, message] of [
	['not-allowed', /麦克风权限/],
	['network', /网络/],
	['audio-capture', /麦克风/]
]) {
	test(`recovers after ${error}`, async (t) => {
		const context = await setup(t)
		context.input.start()
		const recognition = context.recognition
		recognition.onerror({ error })
		assert.equal(recognition.aborted, true)
		assert.equal(context.states.at(-1), 'idle')
		assert.match(context.errors[0], message)
		context.input.start()
		assert.notEqual(context.recognition, recognition)
		assert.equal(context.states.at(-1), 'listening')
	})
}

test('reports empty recognition without adding text', async (t) => {
	const context = await setup(t)
	context.input.start()
	context.recognition.onend()
	assert.deepEqual(context.texts, [])
	assert.match(context.errors[0], /没有听清/)
	assert.equal(context.states.at(-1), 'idle')
})

test('reports unsupported browsers and insecure origins', async (t) => {
	const context = await setup(t, { SpeechRecognition: undefined })
	context.input.start()
	assert.match(context.errors[0], /不支持语音输入/)
	global.window.isSecureContext = false
	global.window.SpeechRecognition = class {}
	context.input.start()
	assert.match(context.errors[1], /HTTPS/)
	assert.equal(context.recognition, undefined)
})

test('uses the prefixed browser API and recovers from startup failure', async (t) => {
	class PrefixedRecognition {
		start() { throw new Error('Microphone failure') }
		abort() { this.aborted = true }
	}
	const context = await setup(t, { SpeechRecognition: undefined, webkitSpeechRecognition: PrefixedRecognition })
	context.input.start()
	assert.deepEqual(context.states, ['starting', 'idle'])
	assert.match(context.errors[0], /启动失败/)
})
