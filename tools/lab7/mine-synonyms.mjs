#!/usr/bin/env node
/**
 * 同义词候选挖掘。
 *
 * 背景：synonyms.json 是人工维护的「口语别名 → 库内标准名」映射。
 * 新菜谱进来后，菜名里会出现库里没有的叫法，全靠人工盯不住。
 * 这个脚本把候选挖出来，人只负责确认。
 *
 * 方法（不依赖模型）：
 *   1. 用「库内标准名 + 已有别名」作词典，对菜名做最长匹配分词；
 *   2. 切不动的连续片段就是「菜名里用了、库里没有」的词，例如
 *      「牛油果吐司」切出「牛油果」「吐司」，其中「吐司」不在词典里；
 *   3. 到该菜谱的食材表里找与这个片段字符重合最多的标准名 B，
 *      重合度 ≥ 0.5 时记为候选 A → B（「吐司」→「全麦吐司」）。
 *
 * 用最长匹配而不是滑窗，是因为滑窗会把「西兰花」切出「西兰」「兰花」这类半词，
 * 看上去像别名，实际没有意义。
 *
 * 用法：node tools/lab7/mine-synonyms.mjs [--min=1] [--write]
 * 输出：output/lab7/synonyms-candidates.json；--write 时并入 synonyms.json
 */
import fs from 'node:fs'
import path from 'node:path'
import { OUT_DIR } from './config.mjs'
import { loadRecipes, loadSynonyms } from './retrieve.mjs'

const args = process.argv.slice(2)
const num = (name, def) => {
	const a = args.find((s) => s.startsWith('--' + name + '='))
	return a ? Number(a.split('=')[1]) : def
}
const MIN_COUNT = num('min', 1)
const WRITE = args.includes('--write')

const recipes = loadRecipes()
const synonyms = loadSynonyms()
const canon = new Set()
for (const r of recipes) for (const i of r.ingredients) canon.add(i)
const known = new Set(Object.keys(synonyms))

/** 词典：标准名与已有别名，按长度降序，保证最长匹配 */
const dict = [...new Set([...canon, ...known])].sort((a, b) => b.length - a.length)

/**
 * 最长匹配分词。返回切不动的片段（长度 ≥ 2）。
 * @param {string} name 菜名
 */
function segments(name) {
	const out = []
	let buf = ''
	let i = 0
	while (i < name.length) {
		let hit = ''
		for (const w of dict) {
			if (w.length > 1 && name.startsWith(w, i)) {
				hit = w
				break
			}
		}
		if (hit) {
			if (buf.length >= 2) out.push(buf)
			buf = ''
			i += hit.length
		} else {
			buf += name[i]
			i++
		}
	}
	if (buf.length >= 2) out.push(buf)
	return out
}

/** 片段与标准名的字符重合度 */
function overlap(a, b) {
	const sb = new Set(b)
	let n = 0
	for (const ch of new Set(a)) if (sb.has(ch)) n++
	return n / new Set(a).size
}

/**
 * 片段过滤：
 *   1. 含烹饪动作或形态字（蒜蓉、干煸、蒸蛋）的不是食材别名；
 *   2. 片段里已含某个标准食材名（「蒜蓉」含「蒜」）说明它是菜名的一部分，不是别名。
 */
const STOP = [
	'炒', '烧', '炖', '蒸', '煮', '拌', '煎', '炸', '焖', '烤', '卤', '烩', '爆', '熘', '熬', '煸', '扣',
	'汤', '羹', '粥', '饭', '面', '饼', '包', '饺', '卷', '丝', '片', '丁', '块', '末', '泥', '酱', '汁',
	'糕', '昔', '茶', '奶', '味', '式', '鲜', '香', '辣', '酸', '甜', '咸', '清', '凉', '热', '干', '焖'
]
const stopChars = new Set(STOP.join(''))
// 单字食材也要算：蒜、葱、姜、盐、油、糖、醋出现在菜名里同样说明片段是菜名的一部分
const canonList = [...canon]

function isNoise(seg) {
	if ([...seg].some((ch) => stopChars.has(ch))) return true
	return canonList.some((c) => seg.includes(c))
}

/** 只接受「片段是标准名的一部分」或「标准名是片段的一部分」，不做模糊字符重合 */
function relates(seg, b) {
	return b.includes(seg) || seg.includes(b)
}

/** alias -> { target -> 次数 } */
const found = new Map()
for (const r of recipes) {
	for (const seg of segments(r.name)) {
		// 片段本身是标准名或已有别名时跳过（分词已保证，双保险）
		if (canon.has(seg) || known.has(seg)) continue
		if (isNoise(seg)) continue
		const best = r.ingredients
			.filter((b) => relates(seg, b))
			.map((b) => ({ b, score: overlap(seg, b) }))
			.sort((x, y) => y.score - x.score || x.b.length - y.b.length)[0]
		if (!best) continue
		if (!found.has(seg)) found.set(seg, new Map())
		const m = found.get(seg)
		m.set(best.b, (m.get(best.b) || 0) + 1)
	}
}

const rows = []
for (const [alias, m] of found) {
	const total = [...m.values()].reduce((a, b) => a + b, 0)
	if (total < MIN_COUNT) continue
	const [target, n] = [...m.entries()].sort((a, b) => b[1] - a[1])[0]
	rows.push({ alias, target, count: total, ratio: Number((n / total).toFixed(2)), source: '菜名分词' })
}
rows.sort((a, b) => b.count - a.count || b.alias.localeCompare(a.alias))

fs.mkdirSync(OUT_DIR, { recursive: true })
const file = path.join(OUT_DIR, 'synonyms-candidates.json')
fs.writeFileSync(
	file,
	JSON.stringify(
		{ generatedAt: new Date().toISOString(), params: { minCount: MIN_COUNT }, total: rows.length, candidates: rows },
		null,
		1
	)
)

console.log(
	`菜谱 ${recipes.length} 条｜库内食材 ${canon.size} 个｜已有别名 ${known.size} 组｜候选 ${rows.length} 条\n`
)
console.log('别名'.padEnd(10) + '建议映射'.padEnd(16) + '次数'.padEnd(6) + '一致性')
console.log('─'.repeat(48))
for (const r of rows) {
	console.log(r.alias.padEnd(10) + r.target.padEnd(16) + String(r.count).padEnd(6) + r.ratio)
}
console.log(`\n-> ${file}`)

if (WRITE) {
	const file2 = new URL('./synonyms.json', import.meta.url)
	const merged = JSON.parse(fs.readFileSync(file2, 'utf8'))
	let added = 0
	for (const r of rows) {
		if (merged[r.alias]) continue
		merged[r.alias] = r.target
		added++
	}
	fs.writeFileSync(file2, JSON.stringify(merged, null, 2))
	console.log(`已并入 synonyms.json：新增 ${added} 组，现共 ${Object.keys(merged).filter((k) => !k.startsWith('_')).length} 组`)
}
