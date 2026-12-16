const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const root = path.resolve(__dirname, '..')
const recipes = JSON.parse(fs.readFileSync(path.join(root, 'static/data/recipes.json'), 'utf8'))
const recipe = id => recipes.find(item => item.recipeId === id)
const helpers = import(pathToFileURL(path.join(root, 'utils/recipeIngredients.js')))

test('built-in instructions retain ordered operations and observable cooking details', () => {
	for (const item of recipes) {
		assert.ok(item.steps.length >= 4, item.name)
		assert.ok(item.steps.every(step => typeof step === 'string' && step.trim().length >= 10), item.name)
		assert.match(item.steps.join(''), /分钟|秒|厘米|毫米|凝固|软|沥|搅/, item.name)
	}
})

test('ribs give coating, batch frying, temperature and doneness instructions', () => {
	const steps = recipe('R-225').steps
	assert.equal(steps.length, 9)
	for (const pattern of [/冷藏腌 30 分钟/, /沥掉多余腌汁/, /淀粉 40 克/, /160～170℃/, /两到三批/, /至少 75℃/, /复炸 30～60 秒/, /椒盐 5 克/]) {
		assert.match(steps.join(''), pattern)
	}
})

test('long braises and fermentation describe realistic time and checkpoints', () => {
	assert.ok(recipe('R-026').minutes >= 100)
	assert.match(recipe('R-026').steps.join(''), /75～90 分钟/)
	assert.match(recipe('R-035').steps.join(''), /70～90 分钟/)
	assert.match(recipe('R-420').steps.join(''), /两倍大|孔洞缓慢回弹/)
	assert.match(recipe('R-489').steps.join(''), /完全冷却/)
})

test('operational notes match the dish and follow its cooking order', () => {
	for (const item of recipes) {
		if (!/粥/.test(item.name)) assert.doesNotMatch(item.steps.join(''), /米粒开花/, item.name)
	}
	assert.doesNotMatch(recipe('R-429').steps.join(''), /翻面时用铲子/)
	const fish = recipe('R-300').steps
	assert.ok(fish.findIndex(step => /鱼片逐片滑入/.test(step)) < fish.findIndex(step => /中心温度达到 63℃/.test(step)))
	assert.match(recipe('R-427').steps.join(''), /尾端压在底下/)
	assert.match(recipe('R-465').steps.join(''), /蛋液全部凝固/)
})

test('split ingredients agree with preparation quantities for corrected recipes', () => {
	const details = id => Object.fromEntries(recipe(id).ingredientDetails.map(item => [item.name, item.amount]))
	assert.equal(details('R-004').燕麦, 30)
	assert.equal(details('R-036').糖, 10)
	assert.equal(details('R-036').淀粉, 10)
	assert.equal(details('R-037').清水, 230)
	assert.equal(details('R-049').淀粉, 35)
	assert.equal(details('R-420').面粉, 320)
	assert.equal(details('R-425').面粉, 320)
	assert.equal(details('R-425').食用油, 35)
	assert.equal(details('R-495').木薯淀粉, 300)
	assert.equal(details('R-500').昆布汤, undefined)
})

test('saved recipes with existing quantities still resolve updated steps and minutes', async () => {
	const { resolveRecipeContent } = await helpers
	const saved = {
		...recipe('R-225'),
		steps: ['炒熟即可'],
		minutes: 20,
		reason: '历史推荐',
		source: 'db'
	}
	const resolved = resolveRecipeContent(saved, recipes)
	assert.deepEqual(resolved.steps, recipe('R-225').steps)
	assert.equal(resolved.minutes, 65)
	assert.equal(resolved.reason, '历史推荐')
	assert.deepEqual(saved.steps, ['炒熟即可'])
	assert.equal(resolveRecipeContent({ ...saved, name: '另一道菜' }, recipes).steps[0], '炒熟即可')
	const custom = { ...saved, source: 'custom' }
	assert.equal(resolveRecipeContent(custom, recipes), custom)
	assert.equal(resolveRecipeContent(saved, []), saved)
	assert.equal(resolveRecipeContent(null, recipes), null)
})

test('portion checks use preparation totals while legacy text remains supported', async () => {
	const { parsePortions } = await import(pathToFileURL(path.join(root, 'server/meal-planner/portions.mjs')))
	assert.deepEqual(parsePortions({
		ingredients: ['面粉'],
		ingredientDetails: [{ name: '面粉', amount: 320, unit: '克' }],
		steps: ['面粉 300 克和面', '面粉 20 克调油酥']
	}), { 面粉: { qty: 320, unit: '克' } })
	assert.deepEqual(parsePortions({
		ingredients: ['鸡蛋'], steps: ['鸡蛋 2 个打散']
	}), { 鸡蛋: { qty: 2, unit: '个' } })
})

test('detail navigation and photo fallback consume the full resolved instruction list', () => {
	const detail = fs.readFileSync(path.join(root, 'components/RecipeDetail.vue'), 'utf8')
	assert.doesNotMatch(detail, /props\.recipe\?\.steps|in recipe\.steps|recipe\.steps\[currentStep\]/)
	assert.match(detail, /in cookingSteps/)
	const photo = fs.readFileSync(path.join(root, 'api/visionRecipe.js'), 'utf8')
	assert.doesNotMatch(photo, /steps:.*slice/)
})
