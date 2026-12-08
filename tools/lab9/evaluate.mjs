#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { performance } from 'node:perf_hooks'

const { values } = parseArgs({ options: {
  target: { type: 'string', default: '.' },
  out: { type: 'string' },
  repeat: { type: 'boolean' }
} })
if (!values.out) throw new Error('请设置 --out，使用新的结果文件路径')
const outputFile = path.resolve(values.out)
if (existsSync(outputFile)) throw new Error('结果文件已存在，请使用新的路径')
const target = path.resolve(values.target)
const read = (name) => readFileSync(new URL(name, import.meta.url))
const config = JSON.parse(read('config.example.json'))
const caseBytes = read('cases.json')
const cases = JSON.parse(caseBytes)
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const version = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: target, encoding: 'utf8' }).trim()
const implementation = ['server/mealPlanService.mjs', 'server/mealModel.mjs',
  'tools/lab7/pipeline.mjs', 'tools/lab7/retrieve.mjs', 'tools/lab7/verify.mjs']
const codeHashes = Object.fromEntries(implementation.map((file) =>
  [file, hash(readFileSync(path.join(target, file)))]))
const sourcePath = 'static/data/recipes.json'
const recipeBytes = readFileSync(path.join(target, sourcePath))
const rawRecipes = JSON.parse(recipeBytes)
const recipes = new Map((Array.isArray(rawRecipes) ? rawRecipes : rawRecipes.recipes)
  .map((recipe) => [recipe.recipeId, recipe]))
const runtime = mkdtempSync(path.join(tmpdir(), 'lab9-trace-'))
process.env.LAB7_OUTPUT_DIR = runtime
process.env.LAB7_MODEL = config.model
process.env.AI_MODEL = config.model
process.env.AI_API_KEY = config.sessionKey

// The same loopback endpoint supplies fixed responses to both model adapters.
let current
const server = createServer(async (request, response) => {
  try {
    let raw = ''
    for await (const chunk of request) raw += chunk.toString()
    const body = JSON.parse(raw)
    const content = body.messages[1].content
    const marker = '\n候选菜谱：'
    const selecting = content.includes(marker)
    const step = selecting ? 'select' : 'parse'
    const scope = current.fixture
    const candidateText = selecting ? content.split(marker)[1] : ''
    const candidates = [...candidateText.matchAll(/^\[(C\d+)\] (R-\d+) ([^｜\n]+)/gm)]
      .map((row) => ({ cite: row[1], recipeId: row[2], name: row[3] }))
    const parseData = scope.other?.text === content ? scope.other.parsed : scope.parsed
    if (!selecting && !scope.fault && !parseData) throw new Error('Missing parse fixture')
    const http = !selecting && scope.fault === 'unavailable' ? 503 : 200
    let text = selecting ? choose(scope.selection, candidates) : JSON.stringify({
      avoid: [], quantities: {}, noPantry: [], maxMinutes: null, servings: null,
      outOfScope: false, needsMore: false, ...parseData
    })
    if (!selecting && scope.fault === 'invalid') text = '本响应故意缺少结构化数据'
    current.gateway.push({ step, http, model: body.model, temperature: body.temperature,
      maxTokens: body.max_tokens, request: body.messages, candidates, text: http === 200 ? text : null })
    response.writeHead(http, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(http === 200 ? { choices: [{ message: { content: text } }] } :
      { error: 'controlled 503' }))
  } catch (error) {
    current.fixtureErrors.push(error.message)
    response.writeHead(500)
    response.end('fixture error')
  }
})

function choose(mode, candidates) {
  const reason = '根据候选表和手头食材选择'
  if (mode === 'outside') return JSON.stringify({ dishes: [{ recipeId: 'R-9999', cite: 'C1', reason }] })
  if (mode === 'bad-cite') {
    return JSON.stringify({ dishes: [{ recipeId: candidates[0].recipeId, cite: 'C999', reason }] })
  }
  const selected = mode ? candidates.filter((dish) => dish.name === mode) : candidates.slice(0, 3)
  return JSON.stringify({ dishes: selected.map(({ recipeId, cite }) => ({ recipeId, cite, reason })) })
}

const files = (folder) => {
  const dir = path.join(runtime, folder)
  return existsSync(dir) ? readdirSync(dir).sort() : []
}
const dishes = (result) => [...result.dishes, ...result.suggestions]

function check(row, fixture, output) {
  const failures = []
  const require = (condition, description) => { if (!condition) failures.push(description) }
  const presented = dishes(output)
  require(fixture.expect.includes(output.status), `状态 ${output.status}，应为 ${fixture.expect.join('/')}`)
  if (fixture.ready) require(output.dishes.length > 0, '至少一道现在可做的菜')
  if (fixture.recommend) require(presented.length > 0, '至少一道菜谱')
  if (fixture.noMenu) require(!presented.length && !output.canSwap, '无推荐且关闭换菜')
  if (fixture.normalized) require(output.request?.ingredients.includes(fixture.normalized), '同义词归一')
  if (fixture.maxMinutes) require(presented.every((dish) => dish.minutes <= fixture.maxMinutes), '推荐应全部满足用时')
  if (fixture.avoid) {
    require(presented.every((dish) => dish.ingredients.every((name) => !name.includes(fixture.avoid))), '推荐含忌口')
    const candidates = row.gateway.filter((turn) => turn.step === 'select').flatMap((turn) => turn.candidates)
    require(candidates.every((dish) => recipes.get(dish.recipeId)?.ingredients.every(
      (name) => !name.includes(fixture.avoid))), '送给模型的候选含忌口')
  }
  if (fixture.portion) require(!output.dishes.length && output.suggestions.some(
    (dish) => dish.portionShort.length > 0), '份量不足菜须有补足记录并仅作为备选')
  if (fixture.missing) require(output.suggestions.some((dish) => dish.missing.includes(fixture.missing)) &&
    output.dishes.every((dish) => !dish.ingredients.includes(fixture.missing)), '用完调味料计入缺料')
  if (fixture.calls !== undefined) require(row.gateway.length === fixture.calls, `回环调用 ${row.gateway.length} 次，应为 ${fixture.calls}`)
  if (fixture.degraded) require(output.degraded && !output.canSwap && !output.context &&
    output.message.includes('规则匹配'), '降级有标识，不可换菜，无上下文')
  if (fixture.noSessionWrite) require(row.sessionWrites.length === 0, '服务额外落盘会话文件')
  if (fixture.injected) require(row.injectedCalls === fixture.injected, `注入适配器调用 ${row.injectedCalls} 次，应为 ${fixture.injected}`)
  if (fixture.flow === 'swap') {
    const seen = new Set(dishes(row.steps[0].output).map((dish) => dish.recipeId))
    require(presented.every((dish) => !seen.has(dish.recipeId)), '已展示菜不能再次出现')
  }
  if (fixture.flow === 'parallel') {
    const [first, other] = row.steps
    require(first.output.request?.ingredients.includes('番茄') && other.output.request?.ingredients.includes('豆腐') &&
      !other.output.request?.ingredients.includes('番茄') && !first.output.request?.ingredients.includes('豆腐') &&
      fixture.expect.includes(other.output.status) && dishes(other.output).length > 0, '并发输出各自对应原始食材且都有结果')
  }
  for (const step of row.steps) {
    require(step.output.taskId === step.input.taskId, '任务编号应原样回传')
    for (const dish of dishes(step.output)) {
      const recipe = recipes.get(dish.recipeId)
      require(Boolean(recipe && recipe.name === dish.name && recipe.ingredients.length && dish.steps.length &&
        dish.minutes === (Number(recipe.minutes) || 30)), `菜谱 ${dish.recipeId} 的名称、用时、食材和步骤可回查`)
    }
    require(step.output.dishes.every((dish) => dish.missing.length === 0 && dish.portionShort.length === 0), '主推荐不得缺料或缺已知份量')
  }
  return failures
}

async function run(fixture, runIndex, createMealPlanService, createBudgetedChat) {
  const gateway = []
  current = { fixture, gateway, fixtureErrors: [] }
  const beforeRuns = new Set(files('runs'))
  const beforeSessions = new Set(files('sessions'))
  const steps = []
  const started = performance.now()
  let injectedCalls = 0
  const chat = createBudgetedChat({ config: {
    apiKey: config.sessionKey, baseUrl: process.env.AI_API_URL, model: config.model
  }, deadline: Date.now() + 52000 })
  const service = createMealPlanService({
    secret: config.sessionKey, now: () => Date.parse(config.clock),
    chat: (...args) => { injectedCalls++; return chat(...args) }
  })
  const send = async (body, suffix) => {
    const input = { ...body, taskId: `MP-${fixture.id}-${runIndex}-${suffix}` }
    const started = performance.now()
    const record = { input, output: null, elapsedMs: null }
    steps.push(record)
    try {
      record.output = await service(input)
      return record.output
    } finally {
      record.elapsedMs = round(performance.now() - started)
    }
  }
  const text = fixture.repeat ? '菜'.repeat(fixture.repeat) : fixture.text
  let output = null
  let error = null
  try {
    if (fixture.flow === 'parallel') {
      ;[output] = await Promise.all([send({ text }, 'A'), send({ text: fixture.other.text }, 'B')])
    } else {
      output = await send({ text }, 'A')
      if (fixture.flow === 'swap' || fixture.flow === 'tamper') {
        const context = output.context + (fixture.flow === 'tamper' ? '.tampered' : '')
        output = await send({ action: 'swap', context }, 'B')
      }
    }
  } catch (failure) { error = String(failure.message) }
  const elapsedMs = round(performance.now() - started)
  const traces = files('runs').filter((name) => !beforeRuns.has(name)).map((file) => ({
    pipelineTaskId: path.basename(file, '.jsonl'),
    events: readFileSync(path.join(runtime, 'runs', file), 'utf8').trim().split('\n').map(JSON.parse)
  }))
  const row = {
    id: fixture.id, runIndex, elapsedMs, steps, gateway, traces,
    sessionWrites: files('sessions').filter((name) => !beforeSessions.has(name)),
    injectedCalls, fixtureErrors: current.fixtureErrors, error,
    manual: fixture.manual ? { rubric: fixture.manual, decision: null, note: null } : null
  }
  row.failures = error || !output ? [error || '缺少服务输出'] : check(row, fixture, output)
  row.failures.push(...row.fixtureErrors)
  row.auto = row.failures.length ? 'fail' : 'pass'
  console.log(`${fixture.id} #${runIndex} ${row.auto} ${output?.status ?? 'ERROR'} ${elapsedMs} ms ${row.failures.join('；')}`)
  return row
}

const round = (value) => Number(value.toFixed(2))
mkdirSync(path.dirname(outputFile), { recursive: true })
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const suite = values.repeat
  ? config.stabilityCases.flatMap((id) => Array.from({ length: config.repeats },
    (_, i) => ({ fixture: cases.find((entry) => entry.id === id), runIndex: i + 1 })))
  : cases.map((fixture) => ({ fixture, runIndex: 1 }))
const artifact = {
  startedAt: new Date().toISOString(), commit: version, codeHashes, casesHash: hash(caseBytes),
  recipes: { count: recipes.size, sha256: hash(recipeBytes) },
  promptSha256: hash(readFileSync(path.join(target, 'tools/lab7/prompt.mjs'))),
  promptVersion: 'p3-2026-11-13', model: config.model, profile: values.repeat ? 'stability' : 'full',
  node: process.version, externalCalls: 0, tokenUsage: null, feeCny: 0, rows: [],
  unexecuted: suite.map(({ fixture, runIndex }) => ({ id: fixture.id, runIndex }))
}
const save = () => {
  const rows = artifact.rows
  artifact.summary = {
    total: suite.length, passedAuto: rows.filter((row) => row.auto === 'pass').length,
    failedAuto: rows.filter((row) => row.auto === 'fail').length, unexecuted: artifact.unexecuted.length,
    meanMsExecuted: rows.length ? round(rows.reduce((sum, row) => sum + row.elapsedMs, 0) / rows.length) : null,
    modelEndpointCalls: rows.reduce((sum, row) => sum + row.gateway.length, 0),
    injectedCalls: rows.reduce((sum, row) => sum + row.injectedCalls, 0)
  }
  writeFileSync(outputFile, JSON.stringify(artifact, null, 2) + '\n')
}
try {
  process.env.AI_API_URL = `http://127.0.0.1:${server.address().port}`
  save()
  const load = (file) => import(pathToFileURL(path.join(target, file)))
  const { createMealPlanService } = await load('server/mealPlanService.mjs')
  const { createBudgetedChat } = await load('server/mealModel.mjs')
  for (const { fixture, runIndex } of suite) {
    artifact.rows.push(await run(fixture, runIndex, createMealPlanService, createBudgetedChat))
    artifact.unexecuted.shift()
    save()
  }
  artifact.finishedAt = new Date().toISOString()
  save()
} finally {
  server.closeAllConnections()
  server.close()
}
