/**
 * 评测的判据与汇总。与「怎么跑」分开，避免 CLI 一 import 就触发整轮评测。
 *
 * 判据只有一条：结果状态是否等于 cases.json 里写的 expect；
 * 预期为 OK 的样例还要求至少给出一道菜。
 * 其余指标（库内率、可做率、覆盖率、引用率）都是对输出的统计，不参与判定，
 * 这样「符合预期」与「指标好看」不会被混为一谈。
 */
import fs from 'node:fs'
import path from 'node:path'
import { CASES_FILE, OUT_DIR } from '../config.mjs'

export function loadCases() {
	return JSON.parse(fs.readFileSync(CASES_FILE, 'utf8')).cases
}

export function statusMatch(rec, c) {
	if (rec.status !== c.expect) return false
	if (c.expect !== 'OK') return true
	return (rec.dishes || []).length >= 1
}

function pct(arr, p) {
	if (!arr.length) return null
	const a = [...arr].sort((x, y) => x - y)
	const i = Math.min(a.length - 1, Math.floor((p / 100) * a.length))
	return a[i]
}

export function summarize(variant, records, cases) {
	const byId = new Map(cases.map((c) => [c.id, c]))
	const dishes = records.flatMap((r) => r.dishes || [])
	const inLib = dishes.filter((d) => (variant === 'B1' ? d.inLib : Boolean(d.id)))
	const cookable = dishes.filter((d) => (d.missing || []).length === 0 && d.id)
	const withCoverage = dishes.filter((d) => typeof d.coverage === 'number' && d.coverage > 0)
	const cited = dishes.filter((d) => d.cite)
	// 耗时只统计「模型调用成功完成」的运行：MODEL_FAILED 的耗时里大部分是限流退避与超时等待，
	// 反映的是网关状态而不是链路耗时，混进来会把 P95 拉到几分钟。
	const ms = records.filter((r) => r.status !== 'MODEL_FAILED').map((r) => r.ms).filter((x) => typeof x === 'number')
	const ok = records.filter((r) => statusMatch(r, byId.get(r.id) || { expect: 'OK' }))
	const avoidViolations = records.reduce((n, r) => n + (r.issues || []).filter((i) => i.code === 'AVOID_CONFLICT').length, 0)
	const issueCount = records.reduce((n, r) => n + (r.issues || []).length, 0)

	return {
		variant,
		cases: records.length,
		statusMatch: ok.length,
		statusMatchRate: records.length ? +(ok.length / records.length).toFixed(3) : 0,
		dishes: dishes.length,
		inLibRate: dishes.length ? +(inLib.length / dishes.length).toFixed(3) : 0,
		cookableRate: dishes.length ? +(cookable.length / dishes.length).toFixed(3) : 0,
		coverageMean: withCoverage.length ? +(withCoverage.reduce((s, d) => s + d.coverage, 0) / withCoverage.length).toFixed(3) : null,
		// 引用可追溯只有 v2 及之后要求：v1 的 cite 字段是候选序号，不代表「模型被要求给出引用」
		citationRate: ['v2', 'v3'].includes(variant) && dishes.length ? +(cited.length / dishes.length).toFixed(3) : null,
		// 份量不足只统计 v3：v1/v2 没有份量判断，记为 null 而不是 0
		portionShort: variant === 'v3' ? dishes.filter((d) => (d.portionShort || []).length > 0).length : null,
		avoidViolations,
		issueCount,
		modelCalls: records.reduce((s, r) => s + (r.modelCalls || 0), 0),
		pt: records.reduce((s, r) => s + (r.pt || 0), 0),
		ct: records.reduce((s, r) => s + (r.ct || 0), 0),
		msP50: pct(ms, 50),
		msP95: pct(ms, 95),
		msMax: ms.length ? Math.max(...ms) : null
	}
}

export function writeResult(result) {
	fs.mkdirSync(OUT_DIR, { recursive: true })
	const file = path.join(OUT_DIR, `eval-${result.variant}.json`)
	fs.writeFileSync(file, JSON.stringify({ generatedAt: new Date().toISOString(), ...result }, null, 1))
	fs.writeFileSync(path.join(OUT_DIR, `eval-${result.variant}.md`), toMarkdown(result))
	return file
}

function toMarkdown({ variant, summary, records }) {
	const head = `# 评测结果 ${variant}\n\n生成时间：${new Date().toLocaleString('zh-CN')}\n\n`
	const s = Object.entries(summary)
		.map(([k, v]) => `- ${k}: ${v}`)
		.join('\n')
	const rows = records
		.map((r) => `| ${r.id} | ${r.group} | ${r.status} | ${r.ok ? '符合' : '不符'} | ${r.dishes.map((d) => d.name).join('、') || '—'} | ${r.ms} | ${r.modelCalls} |`)
		.join('\n')
	return (
		head +
		s +
		`\n\n| 编号 | 分组 | 状态 | 判定 | 输出菜名 | 耗时 ms | 模型调用 |\n| --- | --- | --- | --- | --- | --- | --- |\n` +
		rows +
		'\n'
	)
}
