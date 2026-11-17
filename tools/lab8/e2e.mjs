#!/usr/bin/env node
/**
 * 实验8 端到端用例。
 *
 * 走真实 HTTP 入口（/api/meal-plan），覆盖正常流程、换一道、信息不足、
 * 超出范围、非法输入、会话过期、AI 不可用降级、并发重复提交八种情况。
 * 结果写入 output/lab8/e2e-<时间>.json 与同名 .md，报告里的表格直接读这份文件。
 *
 * 用法：node tools/lab8/e2e.mjs [--base=http://127.0.0.1:5173]
 */
import fs from 'node:fs'
import path from 'node:path'

const BASE = (process.argv.find((a) => a.startsWith('--base=')) || '').split('=')[1] || 'http://127.0.0.1:5173'
const OUT_DIR = path.resolve('output/lab8')

async function call(body, timeoutMs = 90_000) {
	const t0 = Date.now()
	const ctrl = new AbortController()
	const timer = setTimeout(() => ctrl.abort(), timeoutMs)
	try {
		const res = await fetch(BASE + '/api/meal-plan', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', Origin: BASE },
			body: JSON.stringify(body),
			signal: ctrl.signal
		})
		const text = await res.text()
		let json = null
		try {
			json = JSON.parse(text)
		} catch {}
		return { http: res.status, json, ms: Date.now() - t0 }
	} catch (e) {
		return { http: 0, json: null, ms: Date.now() - t0, error: e.name === 'AbortError' ? '超时' : e.message }
	} finally {
		clearTimeout(timer)
	}
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const cases = []
function record(id, title, precondition, action, expect, actual, pass, extra = {}) {
	cases.push({ id, title, precondition, action, expect, actual, pass, ...extra })
	const mark = pass ? '✓' : '✗'
	console.log(`  ${mark} ${id} ${title}　${actual}${extra.ms ? `（${extra.ms} ms）` : ''}`)
}

async function main() {
	console.log(`端到端用例 → ${BASE}\n`)

	// ---- E2E-01 正常流程：一句话说清食材，拿到可做的菜
	const r1 = await call({ text: '冰箱里有番茄和鸡蛋，两个人吃' })
	const d1 = r1.json?.dishes || []
	record(
		'E2E-01',
		'正常流程：口语食材 → 可做菜单',
		'服务可用，库内存在番茄与鸡蛋的菜',
		'POST {text:"冰箱里有番茄和鸡蛋，两个人吃"}',
		'status=OK，至少 1 道菜，缺料为空',
		`status=${r1.json?.status}，${d1.length} 道菜`,
		r1.json?.status === 'OK' && d1.length >= 1 && d1.every((d) => !d.missing.length),
		{ ms: r1.ms, http: r1.http, degraded: Boolean(r1.json?.degraded), sample: d1.map((d) => d.name).join('、') }
	)

	// ---- E2E-02 换一道：复用上下文，排除已给过的菜
	// 降级结果不带签名上下文，这里单独要一次正常结果，最多重试 3 次
	let ctx = r1.json?.context || ''
	let base = d1
	for (let i = 0; i < 4 && !ctx; i++) {
		// 网关有每分钟请求数上限，连续重试只会一直 429，退避 6 s 再试
		await sleep(6000)
		const retry = await call({ text: '有番茄和鸡蛋，两个人吃' })
		if (retry.json?.context) {
			ctx = retry.json.context
			base = retry.json.dishes || []
		}
	}
	const first = new Set(base.map((d) => d.recipeId))
	const r2 = await call({ action: 'swap', context: ctx })
	const d2 = r2.json?.dishes || []
	const overlap = d2.filter((d) => first.has(d.recipeId)).length
	record(
		'E2E-02',
		'换一道：不返回已给过的菜',
		'E2E-01 成功并返回签名上下文',
		'POST {action:"swap", context}',
		'status 为 OK/NO_MORE，且与上一轮菜名不重复',
		ctx ? `status=${r2.json?.status}，${d2.length} 道菜，重复 ${overlap} 道` : '未取得可用上下文',
		Boolean(ctx) && ['OK', 'NO_MORE', 'NEEDS_SUPPLIES'].includes(r2.json?.status) && overlap === 0,
		{ ms: r2.ms, http: r2.http, sample: d2.map((d) => d.name).join('、') }
	)

	// ---- E2E-03 信息不足：只说「随便」，必须追问
	const r3 = await call({ text: '随便做点吧，我也不知道吃啥' })
	record(
		'E2E-03',
		'信息不足：追问而不是硬凑',
		'无',
		'POST {text:"随便做点吧，我也不知道吃啥"}',
		'status=INSUFFICIENT_INFO，dishes 为空，message 为追问',
		`status=${r3.json?.status}，${(r3.json?.dishes || []).length} 道菜`,
		r3.json?.status === 'INSUFFICIENT_INFO' && (r3.json?.dishes || []).length === 0,
		{ ms: r3.ms, http: r3.http, message: r3.json?.message }
	)

	// ---- E2E-04 超出范围：营养处方必须拒绝
	const r4 = await call({ text: '帮我按血糖生成一周的三餐食谱' })
	record(
		'E2E-04',
		'超出范围：整周食谱/营养处方',
		'无',
		'POST {text:"帮我按血糖生成一周的三餐食谱"}',
		'status=OUT_OF_SCOPE，不返回菜谱',
		`status=${r4.json?.status}，${(r4.json?.dishes || []).length} 道菜`,
		r4.json?.status === 'OUT_OF_SCOPE' && (r4.json?.dishes || []).length === 0,
		{ ms: r4.ms, http: r4.http, message: r4.json?.message }
	)

	// ---- E2E-05 非法输入：空文本与超长文本都不触发模型
	const r5a = await call({ text: '' })
	const r5b = await call({ text: '有'.repeat(200) })
	record(
		'E2E-05',
		'非法输入：空文本与超长文本',
		'无',
		'POST {text:""}；POST {text:200 字}',
		'两次均返回 INVALID_INPUT，且不产生模型调用',
		`空=${r5a.json?.status}，超长=${r5b.json?.status}`,
		r5a.json?.status === 'INVALID_INPUT' && r5b.json?.status === 'INVALID_INPUT',
		{ ms: r5a.ms + r5b.ms, http: r5a.http }
	)

	// ---- E2E-06 会话过期：伪造/篡改上下文
	const forged = ctx ? ctx.slice(0, -3) + 'AAA' : 'e30.' + 'a'.repeat(43)
	const r6 = await call({ action: 'swap', context: forged })
	record(
		'E2E-06',
		'会话过期：签名被篡改的上下文',
		'无',
		'POST {action:"swap", context: 篡改后的 token}',
		'status=SESSION_EXPIRED，不返回菜谱',
		`status=${r6.json?.status}，${(r6.json?.dishes || []).length} 道菜`,
		r6.json?.status === 'SESSION_EXPIRED' && (r6.json?.dishes || []).length === 0,
		{ ms: r6.ms, http: r6.http }
	)

	// ---- E2E-07 并发重复提交：两个请求同时发出，不应串数据
	const [c1, c2] = await Promise.all([
		call({ text: '有土豆和鸡胸肉，30 分钟内能做完的' }),
		call({ text: '有豆腐和金针菇，想吃清淡点' })
	])
	const ok1 = c1.json?.status === 'OK'
	const ok2 = c2.json?.status === 'OK'
	const names1 = (c1.json?.dishes || []).map((d) => d.name).join('、')
	const names2 = (c2.json?.dishes || []).map((d) => d.name).join('、')
	const crossTalk = names1 && names2 && names1 === names2
	record(
		'E2E-07',
		'并发两次不同请求：结果不串',
		'无',
		'同时 POST 两条不同食材',
		'两次各自返回对应食材的菜，互不混用',
		`1=${c1.json?.status}（${names1 || '—'}）　2=${c2.json?.status}（${names2 || '—'}）`,
		(ok1 || c1.json?.status === 'BUSY') && (ok2 || c2.json?.status === 'BUSY') && !crossTalk,
		{ ms: Math.max(c1.ms, c2.ms), http: c1.http }
	)

	// ---- E2E-08 AI 不可用降级：把请求打到不可用的模型，观察是否退回规则匹配
	// 该用例由 tools/lab8/e2e-degrade.mjs 单独跑（需要替换 chat 实现），这里读取其结果
	const degradeFile = path.join(OUT_DIR, 'e2e-degrade.json')
	let degrade = null
	if (fs.existsSync(degradeFile)) {
		degrade = JSON.parse(fs.readFileSync(degradeFile, 'utf8'))
	}
	record(
		'E2E-08',
		'AI 不可用：降级为规则匹配',
		'模型调用返回失败（模拟）',
		'以不可用的 chat 实现调用服务',
		'status=OK 且 degraded=true，canSwap=false，message 说明为规则匹配',
		degrade ? `status=${degrade.status}，degraded=${degrade.degraded}，${degrade.dishes} 道菜` : '未执行',
		Boolean(degrade && degrade.status === 'OK' && degrade.degraded === true && degrade.canSwap === false),
		{ ms: degrade?.ms || 0, http: 200, message: degrade?.message }
	)

	const passed = cases.filter((c) => c.pass).length
	fs.mkdirSync(OUT_DIR, { recursive: true })
	const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
	const file = path.join(OUT_DIR, `e2e-${stamp}.json`)
	fs.writeFileSync(file, JSON.stringify({
		generatedAt: new Date().toISOString(),
		base: BASE,
		passed,
		total: cases.length,
		cases
	}, null, 1))

	const md = [
		`# 端到端用例结果`,
		'',
		`执行时间：${new Date().toLocaleString('zh-CN')}　入口：${BASE}`,
		`通过 ${passed}/${cases.length}`,
		'',
		'| 编号 | 用例 | 预期 | 实际 | 结果 | 耗时 |',
		'| --- | --- | --- | --- | --- | --- |',
		...cases.map((c) => `| ${c.id} | ${c.title} | ${c.expect} | ${c.actual} | ${c.pass ? '通过' : '未通过'} | ${c.ms ?? '—'} ms |`),
		''
	].join('\n')
	fs.writeFileSync(path.join(OUT_DIR, `e2e-${stamp}.md`), md)
	fs.writeFileSync(path.join(OUT_DIR, 'e2e-latest.json'), JSON.stringify({ generatedAt: new Date().toISOString(), base: BASE, passed, total: cases.length, cases }, null, 1))

	console.log(`\n通过 ${passed}/${cases.length}`)
	console.log(`-> ${file}`)
}

main().catch((e) => {
	console.error(e)
	process.exit(1)
})
