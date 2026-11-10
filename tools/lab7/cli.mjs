#!/usr/bin/env node
/**
 * 实验7 原型的命令行入口。
 *
 *   node tools/lab7/cli.mjs ask "冰箱里有西红柿和鸡蛋" [--v v1|v2]
 *   node tools/lab7/cli.mjs cases            查看评测集
 *   node tools/lab7/cli.mjs bench            实测网关各模型的响应时间
 *   node tools/lab7/cli.mjs show IN-01 v2    查看某条样例的完整记录
 *   node tools/lab7/cli.mjs log <taskId>     查看一次运行的 JSONL 日志
 *   node tools/lab7/cli.mjs versions         查看两版的策略差异
 */
import fs from 'node:fs'
import path from 'node:path'
import { LIMITS, MODEL, OUT_DIR, SEASONING, AROMATIC, VERSIONS, modelConfig } from './config.mjs'
import { loadCases } from './eval/metrics.mjs'
import { readLog } from './logger.mjs'
import { runProto } from './pipeline.mjs'
import { chat } from './llm.mjs'

const [, , cmd = 'help', ...args] = process.argv

const C = {
	dim: (s) => `\x1b[2m${s}\x1b[0m`,
	bold: (s) => `\x1b[1m${s}\x1b[0m`,
	green: (s) => `\x1b[32m${s}\x1b[0m`,
	red: (s) => `\x1b[31m${s}\x1b[0m`,
	yellow: (s) => `\x1b[33m${s}\x1b[0m`,
	cyan: (s) => `\x1b[36m${s}\x1b[0m`
}

/** 按显示宽度补空格：中文字符占两列，直接用 padEnd 会错位 */
function pad(str, width) {
	const s = String(str)
	let w = 0
	for (const ch of s) w += /[\u4e00-\u9fa5\uff00-\uffef]/.test(ch) ? 2 : 1
	return s + ' '.repeat(Math.max(0, width - w))
}

function needModel() {
	const cfg = modelConfig()
	if (!cfg.ok) {
		console.error(C.red('模型未配置：') + cfg.reason)
		process.exit(2)
	}
	return cfg
}

async function cmdAsk() {
	const flags = args.filter((a) => a.startsWith('--'))
	const rest = args.filter((a) => !a.startsWith('--'))
	const version = (flags.find((f) => f.startsWith('--v')) || '').split('=')[1] || 'v2'
	const input = rest.join(' ')
	if (!input) return console.error('用法：cli.mjs ask "你的原话" --v=v2')

	const cfg = needModel()
	console.log(C.dim(`模型 ${cfg.model}｜版本 ${version}｜候选上限 ${LIMITS.maxCandidates}｜覆盖率门槛 ${LIMITS.minCoverage}`))
	console.log(C.dim('─'.repeat(78)))
	console.log(C.bold('输入：') + input)

	const rec = await runProto(input, version)

	console.log(C.bold('状态：') + statusText(rec.status))
	if (rec.req) {
		console.log(C.bold('抽出食材：') + (rec.req.ingredients.join('、') || '（无）') + C.dim(`　候选 ${rec.candCount} 道`))
		if (rec.req.avoid?.length) console.log(C.bold('忌口：') + rec.req.avoid.join('、'))
	}
	if (rec.message) console.log(C.bold('提示：') + rec.message)

	for (const d of rec.dishes) {
		const miss = d.missing.length ? C.yellow('缺 ' + d.missing.join('/')) : C.green('不用再买')
		console.log(`\n  ${C.cyan('▸')} ${C.bold(d.name)} ${C.dim(d.id)}　${d.minutes} 分钟　覆盖率 ${(d.coverage * 100).toFixed(0)}%　${miss}`)
		if (d.reason) console.log(`    ${d.reason}`)
	}
	if (rec.issues?.length) {
		console.log('\n' + C.bold('程序检查：'))
		for (const i of rec.issues) console.log('  ' + C.red('✗') + ` ${i.code} — ${i.detail}`)
	} else if (rec.status === 'OK') {
		console.log('\n' + C.bold('程序检查：') + C.green(' 全部通过（菜在库、无忌口冲突、覆盖率达标' + (version === 'v2' ? '、引用可追溯' : '') + '）'))
	}
	// 2.4 要求「展示或保存」：终端给人看，JSON 给程序看
	const menuFile = saveMenu(rec, version, input)
	if (menuFile) console.log(C.dim(`菜单已保存 ${path.relative(process.cwd(), menuFile)}`))
	console.log(C.dim(`\n任务编号 ${rec.taskId}｜模型调用 ${rec.modelCalls} 次｜${rec.pt} 输入 / ${rec.ct} 输出 token｜${rec.ms} ms`))
	console.log(C.dim(`日志 output/lab7/runs/${rec.taskId}.jsonl`))
}

function saveMenu(rec, version, input) {
	if (!rec.dishes?.length) return null
	const dir = path.join(OUT_DIR, 'menus')
	fs.mkdirSync(dir, { recursive: true })
	const file = path.join(dir, `${rec.taskId}.json`)
	fs.writeFileSync(
		file,
		JSON.stringify(
			{
				taskId: rec.taskId,
				version,
				input,
				status: rec.status,
				req: rec.req,
				dishes: rec.dishes,
				issues: rec.issues,
				usage: { modelCalls: rec.modelCalls, promptTokens: rec.pt, completionTokens: rec.ct },
				ms: rec.ms
			},
			null,
			1
		)
	)
	return file
}

function statusText(s) {
	const map = {
		OK: C.green('OK 已给出可用菜单'),
		INSUFFICIENT_INFO: C.yellow('INSUFFICIENT_INFO 信息不足，需要追问'),
		NO_MATCH: C.yellow('NO_MATCH 库里没有能做的菜'),
		OUT_OF_SCOPE: C.yellow('OUT_OF_SCOPE 超出本原型范围'),
		VERIFY_FAILED: C.red('VERIFY_FAILED 结果未通过程序检查'),
		SCHEMA_INVALID: C.red('SCHEMA_INVALID 输出格式不符'),
		MODEL_FAILED: C.red('MODEL_FAILED 模型调用失败'),
		HALLUCINATED: C.red('HALLUCINATED 菜名在库内查不到')
	}
	return map[s] || s
}

function cmdCases() {
	const cases = loadCases()
	console.log(C.bold(`评测集 tools/lab7/eval/cases.json　共 ${cases.length} 条\n`))
	console.log(C.dim(pad('编号', 7) + pad('分组', 10) + pad('预期状态', 20) + '输入'))
	console.log(C.dim('─'.repeat(100)))
	for (const c of cases) {
		console.log(`${c.id}  ${pad(c.group, 10)}${pad(c.expect, 20)}${c.input}`)
	}
	const g = {}
	for (const c of cases) g[c.group] = (g[c.group] || 0) + 1
	console.log(C.dim('\n' + Object.entries(g).map(([k, v]) => `${k} ${v} 条`).join('｜')))
}

async function cmdBench() {
	needModel()
	const prompt = '把这句话里的食材抽成 JSON 数组，只输出 JSON：冰箱里有鸡蛋、西红柿和半根葱'
	const models = ['sensenova-6.8-flash-lite', 'glm-5.3-flash', 'MiniMax-M3.1-Flash', 'DeepSeek-V4.1-Flash']
	console.log(C.bold('同一道题、同一网关，各模型一次调用的实测：\n'))
	for (const m of models) {
		const t0 = Date.now()
		const r = await chat([{ role: 'user', content: prompt }], { maxTokens: 300, timeoutMs: 30_000, model: m })
		const ms = Date.now() - t0
		const flag = r.ok ? C.green('可用') : C.red('不可用')
		const body = r.ok ? JSON.stringify(r.text.slice(0, 40)) : r.code + ' ' + r.message
		console.log(`  ${m.padEnd(24)} ${String(ms).padStart(6)} ms  ${flag}  ${C.dim(body)}`)
	}
	console.log(C.dim('\n结论写进 config.mjs 的 MODEL 常量：只改一行即可换模型，业务代码不动。'))
}

function cmdShow() {
	const [id, variant = 'v2'] = args
	const file = path.join(OUT_DIR, `eval-${variant}.json`)
	if (!fs.existsSync(file)) return console.error('还没有该版本的评测结果，先跑 node tools/lab7/eval/run.mjs ' + variant)
	const data = JSON.parse(fs.readFileSync(file, 'utf8'))
	const rec = data.records.find((r) => r.id === id)
	if (!rec) return console.error('没有这条记录：' + id)
	console.log(JSON.stringify(rec, null, 2))
}

function cmdLog() {
	const rows = readLog(args[0])
	if (!rows) return console.error('没有这个日志：' + args[0])
	for (const r of rows) console.log(JSON.stringify(r))
}

function cmdVersions() {
	console.log(C.bold('两版策略差异（config.mjs 的 VERSIONS）\n'))
	for (const [k, v] of Object.entries(VERSIONS)) {
		console.log(`  ${C.cyan(k)} ${v.label}　同义词归一 ${v.synonym ? '开' : '关'}｜引用编号 ${v.citation ? '开' : '关'}｜信息不足/超范围出口 ${v.guard ? '开' : '关'}`)
	}
	console.log(C.dim(`\n当前模型 ${MODEL}｜候选上限 ${LIMITS.maxCandidates}｜覆盖率门槛 ${LIMITS.minCoverage}｜允许缺料 ${LIMITS.maxMissing} 样`))
}

function cmdReport() {
	const variants = ['B0', 'B1', 'v1', 'v2']
	const rows = []
	for (const v of variants) {
		const f = path.join(OUT_DIR, `eval-${v}.json`)
		if (!fs.existsSync(f)) continue
		rows.push(JSON.parse(fs.readFileSync(f, 'utf8')).summary)
	}
	if (!rows.length) return console.error('还没有评测结果，先跑 node tools/lab7/eval/run.mjs all')
	console.log(C.bold('四个方案 · 同一批 12 条样例\n'))
	const head = ['方案', '状态正确', '可做率', '覆盖率', '引用率', '调用', 'P95']
	console.log(C.dim(head.map((h, i) => pad(h, [8, 10, 9, 9, 9, 7, 9][i])).join('')))
	console.log(C.dim('─'.repeat(72)))
	for (const s of rows) {
		const cells = [
			pad(s.variant, 8),
			pad(`${s.statusMatch}/${s.cases}`, 10),
			pad(s.cookableRate == null ? '—' : (s.cookableRate * 100).toFixed(0) + '%', 9),
			pad(s.coverageMean == null ? '—' : String(s.coverageMean), 9),
			pad(s.citationRate == null ? '—' : (s.citationRate * 100).toFixed(0) + '%', 9),
			pad(String(s.modelCalls), 7),
			pad(s.msP95 == null ? '—' : (s.msP95 < 1000 ? s.msP95 + 'ms' : (s.msP95 / 1000).toFixed(1) + 's'), 9)
		]
		console.log(cells.join(''))
	}
	const v1 = rows.find((r) => r.variant === 'v1')
	const v2 = rows.find((r) => r.variant === 'v2')
	if (v1 && v2) {
		console.log(C.dim(`\nv1 → v2：状态正确 ${v1.statusMatch} → ${v2.statusMatch}｜可做率 ${(v1.cookableRate * 100).toFixed(0)}% → ${(v2.cookableRate * 100).toFixed(0)}%`))
	}
}

function cmdConfig() {
	const cfg = modelConfig()
	console.log(C.bold('集中配置（tools/lab7/config.mjs）\n'))
	const rows = [
		['MODEL', MODEL],
		['网关地址', cfg.ok ? cfg.baseUrl : '（未配置）'],
		['密钥', cfg.ok ? '已从 config.local.js / 环境变量读取，不在仓库内' : '缺失'],
		['modelTimeoutMs', LIMITS.modelTimeoutMs + ' ms'],
		['minCallGapMs', LIMITS.minCallGapMs + ' ms（主动限速）'],
		['rateRetries / rateBackoffMs', `${LIMITS.rateRetries} 次 / ${LIMITS.rateBackoffMs} ms`],
		['tokens.parse / select / raw', `${LIMITS.tokens.parse} / ${LIMITS.tokens.select} / ${LIMITS.tokens.raw}`],
		['maxCandidates', LIMITS.maxCandidates + ' 道'],
		['minCoverage / maxMissing', `${LIMITS.minCoverage} / ${LIMITS.maxMissing} 样`],
		['SEASONING / AROMATIC', `${SEASONING.length} 项 / ${AROMATIC.length} 项（不计入缺料）`],
		['VERSIONS', Object.keys(VERSIONS).join(' / ')]
	]
	for (const [k, v] of rows) console.log('  ' + pad(k, 30) + v)
	console.log(C.dim('\n模型、Prompt 版本与影响结果的参数都在这一处；业务代码里没有硬编码。'))
}

function help() {
	console.log(`实验7 原型：食材 → 一餐菜单

  ask "<原话>" [--v=v1|v2]   跑一次完整链路
  cases                      列出 12 条评测样例
  bench                      实测各模型响应时间
  config                     查看集中配置（模型 / 超时 / 阈值 / 预算）
  report                     四方案对比汇总（读 eval-*.json）
  show <编号> [版本]          查看某条样例的完整记录
  log <taskId>               查看一次运行的 JSONL 日志
  versions                   查看两版策略差异

评测：node tools/lab7/eval/run.mjs all`)
}

switch (cmd) {
	case 'ask':
		await cmdAsk()
		break
	case 'cases':
		cmdCases()
		break
	case 'bench':
		await cmdBench()
		break
	case 'config':
		cmdConfig()
		break
	case 'report':
		cmdReport()
		break
	case 'show':
		cmdShow()
		break
	case 'log':
		cmdLog()
		break
	case 'versions':
		cmdVersions()
		break
	default:
		help()
}
