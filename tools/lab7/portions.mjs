/**
 * 份量解析：从菜谱的 steps 文本里抽出「食材 + 数量 + 单位」。
 *
 * 菜谱数据没有单独的份量字段，但做法文本里普遍写着「番茄 2 个」「虾仁 150g」
 * 「蒜 3 瓣」。510 条里 482 条能解析出至少一项主料用量（94.5%），
 * 因此不需要新建数据表，直接用现有文本推断。
 *
 * 解析不出来的食材不做份量判断——宁可漏报，不误报「你料不够」。
 */
import { PORTION } from './config.mjs'

const UNIT_RE = '(个|根|棵|把|块|片|瓣|只|条|颗|朵|张|罐|盒|袋|斤|克|g|kg|ml|毫升|勺|碗)'
const RE = new RegExp(`([\\u4e00-\\u9fa5]{1,6})\\s*(\\d+(?:\\.\\d+)?)\\s*${UNIT_RE}`, 'g')

/** 单位归一：中文单位保留，重量/体积归到克与毫升 */
function normUnit(u) {
	if (u === 'g') return '克'
	if (u === 'kg') return '克'
	if (u === '毫升') return 'ml'
	if (u === '斤') return '克'
	return u
}

/** 斤换算成克，其余数量原样返回 */
function normQty(q, u) {
	if (u === 'kg') return q * 1000
	if (u === '斤') return q * 500
	return q
}

/**
 * @returns {Record<string, {qty:number, unit:string}>} 食材 -> 用量
 */
export function parsePortions(recipe) {
	const out = {}
	const names = recipe.ingredients || []
	for (const step of recipe.steps || []) {
		RE.lastIndex = 0
		let m
		while ((m = RE.exec(step))) {
			const name = m[1]
			// 只认菜谱自己列出的食材，避免把「中火 2 分钟」这类当成用量
			if (!names.includes(name)) continue
			const unit = normUnit(m[3])
			const qty = normQty(Number(m[2]), m[3])
			if (!Number.isFinite(qty) || qty <= 0) continue
			// 同一食材多次出现时取最大值（步骤里可能分次下料）
			if (!out[name] || out[name].qty < qty) out[name] = { qty, unit }
		}
	}
	return out
}

/**
 * 比较用户手头的数量与菜谱需求。
 * 只在「同食材、同单位」时比较；单位不同（个 vs 克）无法换算，直接跳过。
 *
 * @param {Record<string, {qty:number, unit:string}>} need 菜谱需求
 * @param {Record<string, {qty:number, unit:string}>} have 用户口述
 * @returns {{name:string, have:number, need:number, unit:string}[]}
 */
export function shortPortions(need, have) {
	const out = []
	for (const [name, req] of Object.entries(need || {})) {
		const mine = have?.[name]
		if (!mine) continue
		if (mine.unit !== req.unit) continue
		if (!PORTION.units.includes(req.unit)) continue
		if (mine.qty < req.qty * PORTION.tolerance) {
			out.push({ name, have: mine.qty, need: req.qty, unit: req.unit })
		}
	}
	return out
}
