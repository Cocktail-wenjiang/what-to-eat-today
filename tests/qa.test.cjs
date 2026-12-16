const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createHandler } = require('../uniCloud-alipay/cloudfunctions/ragQuery/index.js')

const config = {
  apiKey: 'test-model-key',
  baseUrl: 'https://model.example.com/v1',
  model: 'test-model',
  searchMode: 'auto'
}
const question = '我想喝小米粥'
const answer = '可以煮一碗小米粥，先把小米淘洗干净，再加水煮至软糯。'
const completion = {
  choices: [{ message: { role: 'assistant', content: answer }, finish_reason: 'stop' }],
  usage: { prompt_tokens: 100, completion_tokens: 30 }
}

for (const failure of [
  { name: 'unsupported Responses endpoint', status: 404 },
  { name: 'unsupported search tool', status: 400 },
  { name: 'search timeout' },
  { name: 'invalid Responses payload', payload: { error: { code: 'unsupported' } } }
]) {
  test(`answers through chat completions after ${failure.name}`, async () => {
    const handler = createHandler({
      getConfig: () => config,
      audit: () => {},
      request: async (url, _headers, raw) => {
        if (url.endsWith('/responses')) {
          if (failure.payload) return failure.payload
          throw Object.assign(new Error(failure.name), { status: failure.status })
        }
        assert.equal(url, 'https://model.example.com/v1/chat/completions')
        const body = JSON.parse(raw)
        assert.ok(body.messages.at(-1).content.includes(question))
        assert.ok(body.messages.at(-1).content.includes('unavailable'))
        return completion
      }
    })
    const result = await handler({ question })
    assert.equal(result.ok, true)
    assert.equal(result.answer, answer)
    assert.equal(result.search.status, 'unavailable')
    assert.deepEqual(result.search.sources, [])
    assert.equal(result.modelCalls, 2)
    assert.equal(result.outputTokens, 30)
  })
}

test('reserves generation time when native search consumes its timeout', async () => {
  let time = 0
  const handler = createHandler({
    getConfig: () => config,
    now: () => time,
    audit: () => {},
    request: async (url, _headers, _raw, timeout) => {
      if (url.endsWith('/responses')) {
        time += timeout
        throw new Error('Search timeout')
      }
      // 当前网关实测约 31 秒完成普通回答，搜索耗时后仍应允许生成完成。
      assert.ok(timeout >= 31000)
      time += 31000
      return completion
    }
  })
  const result = await handler({ question })
  assert.equal(result.ok, true)
  assert.equal(result.answer, answer)
  assert.ok(result.ms >= 31000 && result.ms <= 58000)
})

test('preserves native search answers and verified web citations', async () => {
  let time = 0
  const handler = createHandler({
    getConfig: () => config,
    now: () => time,
    audit: () => {},
    request: async (url, _headers, _raw, timeout) => {
      assert.ok(url.endsWith('/responses'))
      // 原生搜索接口同时生成回答，正常完成可能超过外部搜索的 8 秒上限。
      if (timeout < 15000) throw new Error('Native answer timeout')
      time += 15000
      return {
        status: 'completed',
        output: [
          { type: 'web_search_call', status: 'completed' },
          {
            type: 'message', role: 'assistant',
            content: [{
              type: 'output_text', text: answer,
              annotations: [{ type: 'url_citation', title: '小米粥', url: 'https://food.example.com/millet' }]
            }]
          }
        ],
        usage: { input_tokens: 100, output_tokens: 30 }
      }
    }
  })
  const result = await handler({ question })
  assert.equal(result.ok, true)
  assert.equal(result.answer, answer)
  assert.equal(result.search.status, 'searched')
  assert.equal(result.citations[0].url, 'https://food.example.com/millet')
  assert.equal(result.modelCalls, 1)
  assert.equal(result.toolCalls, 1)
})

test('keeps external search sources out of the answer text', async () => {
  const handler = createHandler({
    getConfig: () => ({
      ...config, searchApiKey: 'test-search-key', searchApiUrl: 'https://search.example.com/search'
    }),
    audit: () => {},
    request: async (url, _headers, raw) => {
      if (url.endsWith('/search')) {
        return { results: [{ title: '小米粥', url: 'https://food.example.com/millet', content: '小米加水煮粥。' }] }
      }
      const context = JSON.parse(raw).messages.at(-1).content
      const [, webIndex] = context.match(/【资料(\d+)】《小米粥》\n网页来源/)
      return {
        ...completion,
        choices: [{ message: { content: `${answer}[1]［${webIndex}］\n\n**回答参考**\n[${webIndex}] 小米粥 · 网页资料` } }]
      }
    }
  })
  const result = await handler({ question })
  assert.equal(result.ok, true)
  assert.equal(result.search.status, 'searched')
  const [webSource] = result.search.sources
  assert.equal(webSource.url, 'https://food.example.com/millet')
  assert.ok(result.citations.some((citation) => citation.index === webSource.index))
  assert.equal(result.answer, answer)
  assert.equal(result.modelCalls, 1)
  assert.equal(result.toolCalls, 1)
})

for (const status of [401, 403]) {
  test(`stops on authentication failure ${status}`, async () => {
    const handler = createHandler({
      getConfig: () => config,
      audit: () => {},
      request: async () => { throw Object.assign(new Error('Unauthorized'), { status }) }
    })
    const result = await handler({ question })
    assert.equal(result.ok, false)
    assert.equal(result.error, 'model-unavailable')
    assert.equal(result.modelCalls, 1)
  })
}

test('returns a service error when both model interfaces fail', async () => {
  const handler = createHandler({
    getConfig: () => config,
    audit: () => {},
    request: async () => { throw Object.assign(new Error('Unavailable'), { status: 503 }) }
  })
  const result = await handler({ question })
  assert.equal(result.ok, false)
  assert.equal(result.error, 'model-unavailable')
  assert.equal(result.search.status, 'unavailable')
  assert.equal(result.modelCalls, 2)
})

test('sends a pasted image and its question to the vision model', async () => {
  const image = 'data:image/png;base64,AQID'
  const handler = createHandler({
    getConfig: () => ({ ...config, visionModel: 'test-vision-model' }),
    audit: () => {},
    request: async (url, _headers, raw) => {
      assert.equal(url, 'https://model.example.com/v1/chat/completions')
      const body = JSON.parse(raw)
      assert.equal(body.model, 'test-vision-model')
      const content = body.messages.at(-1).content
      assert.ok(Array.isArray(content))
      assert.ok(content[0].text.includes('这张图里的食材有哪些？'))
      assert.deepEqual(content[1], { type: 'image_url', image_url: { url: image } })
      return completion
    }
  })

  const result = await handler({ question: '这张图里的食材有哪些？', image })
  assert.equal(result.ok, true)
  assert.equal(result.answer, answer)
})

test('accepts an image without a typed question', async () => {
  const handler = createHandler({
    getConfig: () => config,
    audit: () => {},
    request: async (_url, _headers, raw) => {
      const content = JSON.parse(raw).messages.at(-1).content
      assert.ok(content[0].text.includes('请识别图片内容，并给出简要说明。'))
      assert.equal(content[1].type, 'image_url')
      return completion
    }
  })

  const result = await handler({ image: 'data:image/jpeg;base64,AQID' })
  assert.equal(result.ok, true)
})

test('rejects invalid inline images before calling the model', async () => {
  const handler = createHandler({
    getConfig: () => config,
    audit: () => {},
    request: async () => { throw new Error('Unexpected model request') }
  })

  const result = await handler({ question, image: 'data:text/plain;base64,AQID' })
  assert.equal(result.ok, false)
  assert.equal(result.error, 'invalid-image')
  assert.equal(result.modelCalls, 0)
})
