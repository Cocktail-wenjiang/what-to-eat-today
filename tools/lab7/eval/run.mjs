/**
 * 评测运行器：同一批样例、同一套判据，跑不同版本/基线，输出可对比的汇总。
 *
 * 用法：
 *   node tools/lab7/eval/run.mjs v1      只跑初版
 *   node tools/lab7/eval/run.mjs v2      只跑修订版
 *   node tools/lab7/eval/run.mjs B0      无 AI 基线
 *   node tools/lab7/eval/run.mjs B1      直接调模型基线
 *   node tools/lab7/eval/run.mjs all     依次跑 v1 v2 B0 B1
 */
import fs from 'node:fs'
import path from 'node:path'
import { OUT_DIR } from '../config.mjs'
import { runProto, runRaw, runRule } from '../pipeline.mjs'
import { loadCases, statusMatch, summarize, writeResult } from './metrics.mjs'

const VARIANTS = {
	v1: (input) => runProto(input, 'v1'),
	v2: (input) => runProto(input, 'v2'),
	v3: (input) => runProto(input, 'v3'),
	B0: (input) => Promise.resolve(runRule(input)),
	B1: (input) => runRaw(input)
}

export async function runVariant(variant, { quiet = false, only = null } = {}) {
	const all = loadCases()
	const cases = only ? all.filter((c) => only.includes(c.id)) : all
	const run = VARIANTS[variant]
	const records = []
	for (const c of cases) {
		const t0 = Date.now()
		const rec = await run(c.input)
		rec.id = c.id
		rec.group = c.group
		rec.expect = c.expect
		rec.ms = rec.ms ?? Date.now() - t0
		rec.ok = statusMatch(rec, c)
		records.push(rec)
		if (!quiet) {
			const mark = rec.ok ? '✓' : '✗'
			const names = rec.dishes.map((d) => d.name).join('/') || '—'
			console.log(`  ${mark} ${c.id} ${String(rec.status).padEnd(17)} ${String(rec.ms).padStart(6)}ms  ${names}`)
		}
	}
	return { variant, summary: summarize(variant, records, cases), records }
}

/**
 * 把单条重跑的结果并回原有评测文件。
 * 只用于「网关限流/超时导致的 MODEL_FAILED」这类与被测方案无关的失败：
 * 重跑后仍失败就保留失败，不隐藏。
 */
function mergeResult(variant, fresh) {
	const file = path.join(OUT_DIR, `eval-${variant}.json`)
	if (!fs.existsSync(file)) return fresh
	const old = JSON.parse(fs.readFileSync(file, 'utf8'))
	const byId = new Map(old.records.map((r) => [r.id, r]))
	for (const r of fresh.records) byId.set(r.id, r)
	const records = old.records.map((r) => byId.get(r.id))
	return { variant, summary: summarize(variant, records, loadCases()), records }
}

const target = process.argv[2] || 'all'
const onlyArg = process.argv.find((a) => a.startsWith('--only='))
const only = onlyArg ? onlyArg.slice(7).split(',').map((s) => s.trim()).filter(Boolean) : null
const merge = process.argv.includes('--merge')
const list = target === 'all' ? ['v1', 'v2', 'v3', 'B0', 'B1'] : [target]
for (const v of list) {
	if (!VARIANTS[v]) {
		console.error(`未知版本 ${v}，可选：${Object.keys(VARIANTS).join(' / ')} / all`)
		process.exit(1)
	}
	console.log(`\n== ${v} ==${only ? '（只跑 ' + only.join(',') + '）' : ''}`)
	const t0 = Date.now()
	let result = await runVariant(v, { only })
	if (merge && only) result = mergeResult(v, result)
	const file = writeResult(result)
	const s = result.summary
	console.log(
		`  符合预期 ${s.statusMatch}/${s.cases}｜库内率 ${s.inLibRate}｜可做率 ${s.cookableRate}｜` +
			`覆盖率 ${s.coverageMean}｜引用率 ${s.citationRate}｜调用 ${s.modelCalls} 次｜${((Date.now() - t0) / 1000).toFixed(1)}s`
	)
	console.log(`  -> ${file}`)
}
