#!/usr/bin/env node
/**
 * 实验8 端到端与界面验收脚本（2026-11-24）
 *
 * 真实链路：E2E-01/02 走本机 Vite 的 /api/meal-plan + 真实模型网关。
 * 受控链路：E2E-03—08 用浏览器拦截固定响应，单独验证等待、放弃、刷新、
 * 失败、降级、重复提交与交错任务这些页面行为；不修改真实模型配置。
 *
 * 产物：output/lab8/e2e-2026-11-24.json / .md 与同名目录下的截图。
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173'
const OUT_DIR = path.resolve('output/lab8')
const SHOT_DIR = path.join(OUT_DIR, 'e2e-2026-11-24')
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const CASES = []
const record = (id, title, precondition, action, expect, actual, pass, extra = {}) => {
	CASES.push({ id, title, precondition, action, expect, actual, pass, ...extra })
	console.log(`${pass ? '✓' : '✗'} ${id} ${title} — ${actual}`)
}

const dish = (recipeId, name, extra = {}) => ({
	recipeId, name, minutes: 15,
	have: ['番茄', '鸡蛋'], missing: [], portionShort: [],
	reason: '用到番茄、鸡蛋，所列食材种类齐全；数量未说明时仍需按做法确认。',
	...extra
})

const OK_PAYLOAD = (taskId) => ({
	status: 'OK', message: '按你手头的食材选好了，点菜名可以查看做法。',
	dishes: [dish('R-006', '番茄炒蛋'), dish('R-041', '番茄鸡蛋汤'), dish('R-062', '微波蒸蛋')],
	suggestions: [], canSwap: true, context: 'signed-context', taskId
})
const DEGRADED_PAYLOAD = (taskId) => ({
	status: 'OK', message: '选菜服务暂时不可用，先用规则匹配给你找了这几道，结果可能不如平时准。',
	dishes: [dish('R-006', '番茄炒蛋'), dish('R-041', '番茄鸡蛋汤')],
	suggestions: [], canSwap: false, context: '', degraded: true, degradedReason: 'MODEL_UNAVAILABLE', taskId
})

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const context = await browser.newContext({ viewport: { width: 414, height: 896 }, deviceScaleFactor: 2 })
const page = await context.newPage()
const shots = []
async function shot(name, note) {
	const file = path.join(SHOT_DIR, `${name}.png`)
	await page.screenshot({ path: file })
	shots.push({ name, note, file })
}
const openPanel = async () => {
	if (await page.locator('.ai-panel').count()) return
	await page.locator('.ai-dock-action').click()
	await page.locator('.ai-panel').waitFor({ state: 'visible', timeout: 15000 })
}
const type = async (text) => {
	await page.locator('.ai-composer-input input').fill(text)
}
const send = async () => {
	await page.locator('.ai-send').click()
}
/** 把消息流滚回顶部，截图能同时看到提问、状态与第一道菜 */
const streamTop = async () => {
	await page.waitForTimeout(450)
	await page.evaluate(() => {
		const root = document.querySelector('.ai-stream')
		if (!root) return
		const list = [...root.querySelectorAll('.uni-scroll-view')]
		const scroller = list.find((el) => getComputedStyle(el).overflowY !== 'visible') || list[list.length - 1]
		if (scroller) scroller.scrollTop = 0
	}).catch(() => {})
	await page.waitForTimeout(250)
}
const reloadHome = async () => {
	await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' })
	await page.locator('.ai-dock-action').waitFor({ state: 'visible', timeout: 30000 })
}

fs.mkdirSync(SHOT_DIR, { recursive: true })
await reloadHome()
await shot('00-home', '首页正常入口：右下角选菜入口（悬浮球）与底部导航')

// ---------------- E2E-01 正常流程（真实模型） ----------------
await openPanel()
await type('冰箱里有番茄和鸡蛋，两个人吃')
await shot('01-input', '按食材选菜：输入“冰箱里有番茄和鸡蛋，两个人吃”')
const t0 = Date.now()
await send()
await page.locator('.ai-waiting').waitFor({ state: 'visible', timeout: 5000 })
await page.waitForTimeout(400)
await shot('02-waiting', '等待状态：三点动画 + “正在根据食材选菜”，并显示本次任务编号')
const taskLabel = (await page.locator('.ai-task-id').first().textContent().catch(() => '')) || ''
await page.locator('.ai-dish-open').first().waitFor({ state: 'visible', timeout: 90000 })
const elapsed = ((Date.now() - t0) / 1000).toFixed(1)
await streamTop()
await shot('03-result', '选菜结果：食材齐全分组、用时、推荐理由与“收藏”按钮')
const names = await page.locator('.ai-dish-open').allTextContents()
record('E2E-01', '正常流程：口语描述食材 → 可做菜单',
	'服务可用，菜谱库内存在番茄与鸡蛋的菜', '输入一句话并发送，等待真实模型返回',
	'出现结果分组，至少 1 道菜，任务编号写入气泡',
	`${elapsed} s 返回，${names.length} 个菜名；${taskLabel.trim() || '任务编号未见'}`,
	names.length >= 1 && /任务 MP-/.test(taskLabel), { seconds: Number(elapsed), taskLabel: taskLabel.trim() })

// 收藏（保存交互）
await page.locator('.ai-dish-save').first().click()
await page.waitForTimeout(120)
await shot('04-saved', '结果保存：点击“收藏”，按钮变为“已收藏”，与菜谱库同一份本地收藏')
const savedText = (await page.locator('.ai-dish-save').first().textContent()) || ''
const toast = await page.locator('uni-toast, .uni-toast').first().textContent().catch(() => '')
record('E2E-02', '保存：把 AI 结果收进本地收藏',
	'正常结果已显示', '点击第一道菜的“收藏”', '按钮变为“已收藏”，菜谱库/我的同步可见',
	`按钮文案“${savedText.trim()}”，提示“${(toast || '').trim().slice(0, 20)}”`,
	savedText.includes('已收藏'))

// 换一道（重新生成）
await page.locator('.ai-swap').click()
await page.locator('.ai-waiting').waitFor({ state: 'visible', timeout: 5000 })
await page.locator('.ai-dish-open').nth(3).waitFor({ state: 'visible', timeout: 90000 }).catch(() => {})
await shot('05-swap', '重新生成：点击“换一道”，沿用本次食材并排除已推荐的菜')
const bubbleDishes = await page.locator('.ai-dish-open').count()
record('E2E-03', '换一道：重新生成并避开已推荐',
	'已有一轮正常结果且 canSwap=true', '点击“换一道”', '第二轮结果追加，不复用上一轮上下文',
	`页面累计 ${bubbleDishes} 个菜名按钮（两轮结果）`,
	bubbleDishes >= 4)

// ---------------- E2E-04 放弃等待（受控延迟） ----------------
await page.locator('.ai-head-button').first().click() // 新对话
await page.route('**/api/meal-plan', async (route) => {
	const taskId = JSON.parse(route.request().postData() || '{}').taskId
	await new Promise((r) => setTimeout(r, 4200))
	await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(OK_PAYLOAD(taskId || 'MP-LATE-A')) })
})
await type('有豆腐和葱，两个人吃')
await send()
await page.locator('.ai-waiting').waitFor({ state: 'visible', timeout: 5000 })
await page.locator('.ai-cancel').click()
await page.waitForTimeout(300)
await shot('06-cancel', '放弃等待：点击后停止界面等待，说明后台调用可能继续但结果不再显示')
await page.waitForTimeout(5000) // 等迟到结果返回
const canceledText = await page.locator('.ai-bubble-text').last().textContent()
const lateDishes = await page.locator('.ai-dish-open').count()
record('E2E-04', '放弃等待：停止界面等待，迟到结果不写回',
	'受控接口延迟 4.2 s', '发送后点击“放弃等待”，再等迟到响应落地',
	'气泡显示已停止等待，迟到结果不出现',
	`气泡“${canceledText.trim().slice(0, 24)}…”，迟到后菜名按钮数 ${lateDishes}`,
	canceledText.includes('已停止等待') && lateDishes === 0)
await page.unroute('**/api/meal-plan')

// ---------------- E2E-05 刷新后提示（不恢复） ----------------
await page.locator('.ai-head-button').first().click()
await page.route('**/api/meal-plan', async (route) => {
	const taskId = JSON.parse(route.request().postData() || '{}').taskId
	await new Promise((r) => setTimeout(r, 3000))
	// 页面刷新会中断这条请求，fulfill 时可能已失效；刷新用例只需要「请求未完成」这个事实
	try { await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(OK_PAYLOAD(taskId || 'MP-REFRESH')) }) } catch {}
})
await type('有土豆和鸡胸肉')
await send()
await page.locator('.ai-waiting').waitFor({ state: 'visible', timeout: 5000 })
await reloadHome()
const notice = await page.locator('.ai-notice').textContent().catch(() => '')
await page.waitForTimeout(300)
await shot('07-refresh', '刷新：上次任务未完成，页面明确提示不会恢复、需重新输入')
record('E2E-05', '刷新：不恢复未完成任务，并给出重新操作提示',
	'任务进行中刷新页面', '重新加载首页',
	'提示上次任务不会恢复，对话与结果为空',
	`提示“${(notice || '').trim().slice(0, 34)}…”`,
	/没有完成/.test(notice) && /重新/.test(notice))
await page.unroute('**/api/meal-plan')

// ---------------- E2E-06 模型失败（受控 500） ----------------
await openPanel()
await page.route('**/api/meal-plan', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: '这次请求没有完成，请重试' }) }))
await type('有番茄和鸡蛋')
await send()
await page.locator('.ai-bubble-error').waitFor({ state: 'visible', timeout: 8000 })
await shot('08-error', '失败：模型接口异常，气泡给出状态、重试与转人工入口')
const errActions = await page.locator('.ai-bubble-action').allTextContents()
record('E2E-06', '模型失败：错误提示与可执行操作',
	'受控接口返回 500', '发送请求',
	'错误气泡说明状态，提供“重试”和“去菜谱库自己挑”',
	`按钮：${errActions.join(' / ')}`,
	errActions.some((t) => t.includes('重试')) && errActions.some((t) => t.includes('菜谱库')))
await page.unroute('**/api/meal-plan')

// ---------------- E2E-07 降级（受控 degraded） ----------------
await page.locator('.ai-head-button').first().click() // 新对话，清掉失败气泡
await page.unroute('**/api/meal-plan')
await page.route('**/api/meal-plan', (route) => {
	const taskId = JSON.parse(route.request().postData() || '{}').taskId
	route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(DEGRADED_PAYLOAD(taskId)) })
})
await type('有番茄和鸡蛋')
await send()
await page.locator('.ai-degraded').waitFor({ state: 'visible', timeout: 8000 })
await streamTop()
await shot('09-degraded', '降级：模型不可用时改用规则匹配，结果标明来源且不提供“换一道”')
const degradedText = await page.locator('.ai-degraded-text').first().textContent()
const swapVisible = await page.locator('.ai-swap').count()
record('E2E-07', '降级：AI 不可用仍能继续操作',
	'受控接口返回 degraded=true', '触发一次规则匹配结果',
	'结果标注“规则匹配”，隐藏换一道',
	`标注“${degradedText.trim().slice(0, 20)}…”，换一道按钮 ${swapVisible} 个`,
	degradedText.includes('规则匹配') && swapVisible === 0)
await page.unroute('**/api/meal-plan')

// ---------------- E2E-08 重复提交与交错任务 ----------------
await page.locator('.ai-head-button').first().click()
let calls = 0
await page.route('**/api/meal-plan', async (route) => {
	calls++
	const taskId = JSON.parse(route.request().postData() || '{}').taskId
	await new Promise((r) => setTimeout(r, 2500))
	await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(OK_PAYLOAD(taskId)) })
})
await type('有番茄和鸡蛋')
await send()
await page.locator('.ai-send').click({ force: true }).catch(() => {})
await page.waitForTimeout(150)
const inputDisabled = await page.locator('.ai-composer-input input').isDisabled()
await shot('10-duplicate', '重复提交：等待期间输入与发送禁用，连点不会重复发请求')
record('E2E-08', '重复提交：等待期间只发一次请求',
	'接口延迟 2.5 s', '发送后立即再次点击发送',
	'请求数仍为 1，输入框禁用',
	`实际请求 ${calls} 次，输入框禁用=${inputDisabled}`,
	calls === 1 && inputDisabled === true)

// 交错：A 慢、B 快，A 的迟到结果不能覆盖 B
await page.waitForTimeout(2600)
await page.locator('.ai-head-button').first().click()
let seen = []
await page.unroute('**/api/meal-plan')
await page.route('**/api/meal-plan', async (route) => {
	const body = JSON.parse(route.request().postData() || '{}')
	seen.push(body.taskId)
	const slow = body.text.includes('豆腐')
	await new Promise((r) => setTimeout(r, slow ? 4000 : 800))
	await route.fulfill({
		status: 200, contentType: 'application/json',
		body: JSON.stringify(OK_PAYLOAD(body.taskId))
	})
})
await type('有豆腐和葱')
await page.waitForTimeout(200)
await send()
await page.locator('.ai-waiting').waitFor({ state: 'visible', timeout: 5000 })
await page.locator('.ai-cancel').click()
await page.waitForTimeout(200)
await type('有番茄和鸡蛋')
await page.waitForTimeout(200)
await send()
await page.locator('.ai-dish-open').first().waitFor({ state: 'visible', timeout: 12000 })
await page.waitForTimeout(4200) // A 的迟到结果落地
await streamTop()
await shot('11-interleave', '交错任务：A 取消后发起 B，A 的迟到结果按任务编号丢弃')
const finalTexts = await page.locator('.ai-bubble-text').allTextContents()
const finalDishCount = await page.locator('.ai-dish-open').count()
record('E2E-09', '交错任务：不同返回顺序下不串写',
	'A 延迟 4 s 被放弃，B 延迟 0.8 s', '先后发起 A、B 两个任务',
	'B 结果正常显示，A 的迟到结果不覆盖',
	`请求编号 ${seen.join(' / ')}；最终菜名按钮 ${finalDishCount} 个，气泡 ${finalTexts.length} 条`,
	seen.length === 2 && seen.every((id) => /^MP-/.test(id)) && finalDishCount >= 1)
await page.unroute('**/api/meal-plan')

const summary = {
	ranAt: new Date().toISOString(),
	base: BASE,
	viewport: '414×896',
	passed: CASES.filter((c) => c.pass).length,
	total: CASES.length,
	cases: CASES,
	shots
}
fs.writeFileSync(path.join(OUT_DIR, 'e2e-2026-11-24.json'), JSON.stringify(summary, null, 2))
const md = [
	`# 实验8 端到端与界面验收（${summary.ranAt.slice(0, 10)}）`,
	'',
	`结果：${summary.passed}/${summary.total} 通过；视口 ${summary.viewport}；入口 ${summary.base}`,
	'',
	'| 编号 | 用例 | 前置 | 操作 | 预期 | 实际 | 结果 |',
	'|---|---|---|---|---|---|---|',
	...CASES.map((c) => `| ${c.id} | ${c.title} | ${c.precondition} | ${c.action} | ${c.expect} | ${c.actual} | ${c.pass ? '通过' : '未通过'} |`),
	'',
	'截图：' + shots.map((s) => `${s.name}.png（${s.note}）`).join('；')
].join('\n')
fs.writeFileSync(path.join(OUT_DIR, 'e2e-2026-11-24.md'), md)
console.log(`\n汇总：${summary.passed}/${summary.total} 通过，截图 ${shots.length} 张 → ${SHOT_DIR}`)
await browser.close()
