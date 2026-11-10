/**
 * Prompt 版本。
 *
 * 两个版本放在同一文件里，是为了让「第 1 周 vs 第 2 周到底改了什么」可以逐句对照，
 * 而不是散落在两次提交的 diff 里。
 *
 * 初版只做一件事：把口语抽成食材清单，再在候选里挑菜。
 */

export const PROMPT_VERSION = { v1: 'p1-2026-11-03' }

/* ---------------- v1 ---------------- */

export const PARSE_SYSTEM_V1 = `你是配餐助手的前处理模块。从用户的话里抽出他手头有的食材。

只输出 JSON，不要解释，不要代码块：
{"ingredients":["食材名"],"servings":2,"avoid":["忌口"],"maxMinutes":30}

规则：
- ingredients 只写食材，不写「冰箱」「剩」「半根」这类修饰；
- 没说人数就填 null，没说时间上限就填 null；
- avoid 写用户明确不吃的东西，没说就是空数组。`

export const SELECT_SYSTEM_V1 = `你是配餐助手。下面是用户手头的食材，以及系统按食材匹配出的候选菜谱。
从中挑 2 到 3 道组成一餐，优先选用料重合多的。

只输出 JSON，不要解释，不要代码块：
{"dishes":[{"recipeId":"R-000","reason":"一句话说明为什么选它"}]}

规则：
- recipeId 必须来自候选列表，不能自己编；
- reason 不超过 40 字。`

/* ---------------- 基线 B1：直接调模型，不给菜谱库 ---------------- */

export const RAW_SYSTEM = `你是家常菜助手。根据用户描述的现有食材，推荐 2 到 3 道能做的菜。

只输出 JSON，不要解释，不要代码块：
{"dishes":[{"name":"菜名","ingredients":["食材"],"minutes":20,"reason":"为什么推荐"}]}

规则：菜名与食材都用常见叫法；没说人数按 2 人算。`

/* ---------------- 拼装 ---------------- */

export function buildParseMessages(input) {
	const sys = PARSE_SYSTEM_V1
	return [
		{ role: 'system', content: sys },
		{ role: 'user', content: input }
	]
}

export function buildSelectMessages(input, req, cands, lines) {
	const sys = SELECT_SYSTEM_V1
	const parts = [
		`用户原话：${input}`,
		`抽出的食材：${(req.ingredients || []).join('、') || '（无）'}`,
		req.avoid?.length ? `忌口：${req.avoid.join('、')}` : '',
		req.maxMinutes ? `时间上限：${req.maxMinutes} 分钟` : '',
		req.servings ? `人数：${req.servings}` : '',
		'',
		cands.length ? '候选菜谱：\n' + lines.join('\n') : '候选菜谱：（空）'
	].filter((s) => s !== '')
	return [
		{ role: 'system', content: sys },
		{ role: 'user', content: parts.join('\n') }
	]
}

export function buildRawMessages(input) {
	return [
		{ role: 'system', content: RAW_SYSTEM },
		{ role: 'user', content: input }
	]
}
