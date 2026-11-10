/**
 * Prompt 版本。
 *
 * 两个版本放在同一文件里，是为了让「第 1 周 vs 第 2 周到底改了什么」可以逐句对照，
 * 而不是散落在两次提交的 diff 里。
 *
 * v1 的问题（评测暴露，见报告 3.5/3.6）：
 *   1. 抽食材不做归一，用户说「西红柿」，库里 36 道番茄菜一道也进不了候选；
 *   2. 选菜不要求引用，理由与候选对不上时无从核查；
 *   3. 没有「信息不足 / 超出范围」的出口，候选为空时仍然硬凑菜。
 * v2 针对这三条各加一条硬约束，并把「候选为空」显式变成一种合法输出。
 */

export const PROMPT_VERSION = { v1: 'p1-2026-11-03', v2: 'p2-2026-11-10' }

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

/* ---------------- v2 ---------------- */

export const PARSE_SYSTEM_V2 = `你是配餐助手的前处理模块。从用户的话里抽出他手头有的食材。

只输出 JSON，不要解释，不要代码块：
{"ingredients":["食材名"],"servings":2,"avoid":["忌口"],"maxMinutes":30,
 "needsMore":false,"question":"","outOfScope":false,"scopeReason":""}

规则：
- ingredients 用日常叫法即可（西红柿、土豆、大蒜都行），系统会做同义词归一；
- 只写食材本身，去掉「冰箱」「剩」「半根」「一棵」这类修饰和数量；
- 用户没有说出任何具体食材时，needsMore 置 true，并在 question 里用一句话问清「手头有什么」；
- 用户要的是整周食谱、营养处方、代买食材这类本原型不做的能力时，outOfScope 置 true，scopeReason 写一句原因；
- 两者都不成立时，needsMore 与 outOfScope 都是 false，其余字段按实际填。`

export const SELECT_SYSTEM_V2 = `你是配餐助手。下面是用户手头的食材，以及系统按食材匹配出的候选菜谱（每条带 [C1] 这样的编号）。

从中挑 2 到 3 道组成一餐。选择标准依次是：用料重合多、能在用户给的时间内做完、口味不冲突。

只输出 JSON，不要解释，不要代码块：
{"dishes":[{"recipeId":"R-000","cite":"C1","reason":"一句话说明为什么选它"}]}

规则：
- recipeId 与 cite 必须来自候选列表，cite 写该菜对应的编号（不带方括号），不能自己编；
- reason 要写清「用到你哪几样、还缺什么」，不超过 45 字；
- 用户说了忌口，含忌口食材的候选一律不选；
- 候选列表为空时输出 {"dishes":[]}，不要凭印象补菜。`

/* ---------------- 基线 B1：直接调模型，不给菜谱库 ---------------- */

export const RAW_SYSTEM = `你是家常菜助手。根据用户描述的现有食材，推荐 2 到 3 道能做的菜。

只输出 JSON，不要解释，不要代码块：
{"dishes":[{"name":"菜名","ingredients":["食材"],"minutes":20,"reason":"为什么推荐"}]}

规则：菜名与食材都用常见叫法；没说人数按 2 人算。`

/* ---------------- 拼装 ---------------- */

export function buildParseMessages(version, input) {
	const sys = version === 'v2' ? PARSE_SYSTEM_V2 : PARSE_SYSTEM_V1
	return [
		{ role: 'system', content: sys },
		{ role: 'user', content: input }
	]
}

export function buildSelectMessages(version, input, req, cands, lines) {
	const sys = version === 'v2' ? SELECT_SYSTEM_V2 : SELECT_SYSTEM_V1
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
