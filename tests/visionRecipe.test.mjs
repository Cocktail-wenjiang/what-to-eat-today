/**
 * 拍照识材的「只识别食材」约束测试
 *
 * 这条产品要求（只允许识别食材，不得识别画面里其余信息）靠三层落实：
 *   1. 输出契约：模型只能吐 { food, ingredients:[{name,amount}] }；
 *   2. 数据边界：normalizeIngredients 逐条过筛，非食物名词、含数字/证件/邮箱的条目一律丢弃；
 *   3. 失败语义：不是食物时统一 NOT_FOOD，文案不描述画面内容。
 *
 * 提示词是主要手段但不可测——模型每次回答都可能不同。本测试锁定的是第 2、3 层：
 * 只要这两层成立，即使模型越界输出，界面上也不会出现食材以外的信息。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'

const require = createRequire(import.meta.url)
const ROOT = path.resolve(import.meta.dirname, '..')
const { __internal } = require(path.join(ROOT, 'uniCloud-alipay/cloudfunctions/visionRecipe/index.js'))

const { normalizeIngredients, normalizeUrl, toPlainText, buildQueries, rankResults, isRecipeText, PRIVACY_PATTERN } = __internal

test('正常食材全部保留', () => {
	const { list, dropped } = normalizeIngredients([
		{ name: '番茄', amount: '2个' },
		{ name: '鸡蛋', amount: '3个' },
		{ name: '小葱', amount: '少许' }
	])
	assert.deepEqual(list.map((item) => item.name), ['番茄', '鸡蛋', '小葱'])
	assert.equal(list[0].amount, '2个')
	assert.equal(dropped, 0)
})

test('画面里的人、场景、容器一律不进结果', () => {
	const { list, dropped } = normalizeIngredients([
		{ name: '一个男人的手' },
		{ name: '桌面' },
		{ name: '手机屏幕' },
		{ name: '冰箱' },
		{ name: '番茄' }
	])
	assert.deepEqual(list.map((item) => item.name), ['番茄'])
	assert.equal(dropped, 4)
})

test('含证件号/手机号/邮箱的条目被丢弃，并标记隐私命中', () => {
	const { list, privacyHit } = normalizeIngredients([
		{ name: '番茄' },
		{ name: '张三 13800138000' },
		{ name: '身份证 110101199003071234' },
		{ name: 'abc@example.com' }
	])
	assert.deepEqual(list.map((item) => item.name), ['番茄'])
	assert.equal(privacyHit, true)
	assert.ok(PRIVACY_PATTERN.test('110101199003071234'))
})

test('描述性长句不会被当成食材', () => {
	const { list } = normalizeIngredients([
		{ name: '番茄和鸡蛋放在一起' },
		{ name: '看起来很新鲜' },
		{ name: '番茄' }
	])
	assert.deepEqual(list.map((item) => item.name), ['番茄'])
})

test('数量字段只接受数量词，描述性文字清空', () => {
	const { list } = normalizeIngredients([
		{ name: '番茄', amount: '两个' },
		{ name: '鸡蛋', amount: '看起来有三四个' }
	])
	assert.equal(list[0].amount, '两个')
	assert.equal(list[1].amount, '')
})

test('重复食材去重', () => {
	const { list } = normalizeIngredients([{ name: '番茄' }, { name: '番茄' }])
	assert.equal(list.length, 1)
})

test('不是食物时列表为空（交由上层返回 NOT_FOOD）', () => {
	const { list } = normalizeIngredients([{ name: '男人' }, { name: '桌子' }])
	assert.equal(list.length, 0)
})

test('结果页里的脏链接被截断成可访问地址', () => {
	assert.equal(
		normalizeUrl('http://mwx.douguo.com/cookbook/783258.html?isapp=-1.html.html.html'),
		'http://mwx.douguo.com/cookbook/783258.html'
	)
	assert.equal(normalizeUrl('https://www.xiachufang.com/recipe/106613940/'), 'https://www.xiachufang.com/recipe/106613940/')
	assert.equal(normalizeUrl('javascript:alert(1)'), '')
})

test('固定输出格式包含食材、菜名、步骤与来源', () => {
	const text = toPlainText({
		ok: true,
		status: 'OK',
		ingredients: [{ name: '番茄', amount: '2个' }, { name: '鸡蛋', amount: '' }],
		dishes: [
			{
				name: '番茄炒蛋',
				minutes: 15,
				difficulty: '简单',
				uses: ['番茄', '鸡蛋'],
				steps: ['番茄切块', '鸡蛋打散炒熟', '合炒调味'],
				tips: '番茄先去皮更容易出汁',
				source: { title: '西红柿炒鸡蛋的做法_美食天下', url: 'https://home.meishichina.com/recipe-27219.html' }
			}
		]
	})
	assert.ok(text.startsWith('食材：番茄（2个）、鸡蛋'), '首行应为食材清单')
	assert.match(text, /1\. 番茄炒蛋 · 15 分钟 · 简单/)
	assert.match(text, /用到：番茄、鸡蛋/)
	assert.match(text, /1\) 番茄切块/)
	assert.match(text, /来源：西红柿炒鸡蛋的做法_美食天下 https:\/\/home\.meishichina\.com/)
})

test('失败时只给状态与建议，不复述画面内容', () => {
	const text = toPlainText({ ok: false, status: 'NOT_FOOD', message: '这张图里我没认出能用的食材。', ingredients: [], dishes: [] })
	assert.match(text, /^【NOT_FOOD】/)
	assert.ok(!text.includes('人'), '失败文案不得提及画面内容')
})

test('常备调料不参与检索式', () => {
	const queries = buildQueries([{ name: '鸡蛋' }, { name: '香油' }, { name: '芝麻' }], '')
	assert.ok(queries.every((query) => !query.includes('香油')))
	assert.ok(queries.some((query) => query.includes('鸡蛋')))
})

test('视频、百科、小说站点的结果被过滤', () => {
	const ranked = rankResults([
		{ url: 'https://www.bilibili.com/video/BV1', title: '西红柿炒鸡蛋 做法', snippet: '' },
		{ url: 'https://baike.baidu.com/item/番茄', title: '番茄 百度百科', snippet: '' },
		{ url: 'https://fanqienovel.com/', title: '番茄小说网', snippet: '' },
		{ url: 'https://www.so.com/link?m=abc', title: '西红柿炒鸡蛋的做法', snippet: '' }
	])
	assert.equal(ranked.length, 0)
})

test('菜谱页判定：有步骤编号或足够动词', () => {
	assert.equal(isRecipeText('步骤1 切块\n步骤2 下锅\n步骤3 出锅'), true)
	assert.equal(isRecipeText('首页 菜谱 精选 最新 菜单 常见菜式'.repeat(20)), false)
})
