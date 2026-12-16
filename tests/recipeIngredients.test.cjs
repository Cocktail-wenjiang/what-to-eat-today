const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const root = path.resolve(__dirname, '..')
const recipes = JSON.parse(fs.readFileSync(path.join(root, 'static/data/recipes.json'), 'utf8'))
const ingredientHelpers = import(pathToFileURL(path.join(root, 'utils/recipeIngredients.js')))

test('every built-in recipe has named ingredients with positive quantities and explicit units', () => {
	const liquidNames = new Set(['生抽', '老抽', '酱油', '料酒', '香醋', '食用油', '橄榄油', '清水'])
	const solidNames = new Set(['盐', '糖', '椒盐', '黑胡椒', '白胡椒', '淀粉'])
	assert.equal(recipes.length, 510)
	for (const recipe of recipes) {
		assert.ok(recipe.ingredientDetails.length > 0, recipe.name)
		const names = recipe.ingredientDetails.map((item) => item.name)
		assert.equal(new Set(names).size, names.length, recipe.name)
		for (const item of recipe.ingredientDetails) {
			assert.ok(item.name && item.unit, recipe.name)
			assert.ok(Number.isFinite(item.amount) && item.amount > 0, `${recipe.name} ${item.name}`)
			if (liquidNames.has(item.name)) assert.equal(item.unit, '毫升', `${recipe.name} ${item.name}`)
			if (solidNames.has(item.name)) assert.equal(item.unit, '克', `${recipe.name} ${item.name}`)
		}
	}
})

test('椒盐排骨 includes its marinade, coating and frying oil', async () => {
	const { getRecipeIngredients } = await ingredientHelpers
	const recipe = recipes.find((item) => item.recipeId === 'R-225')
	const items = getRecipeIngredients(recipe)
	assert.equal(items.length, 9)
	assert.equal(items.find((item) => item.name === '生抽').quantity, '20 毫升')
	assert.equal(items.find((item) => item.name === '料酒').quantity, '15 毫升')
	assert.equal(items.find((item) => item.name === '椒盐').quantity, '5 克')
	assert.equal(items.find((item) => item.name === '淀粉').quantity, '40 克')
	assert.match(items.find((item) => item.name === '食用油').note, /炸制备油/)
	assert.match(items.find((item) => item.name === '生抽').note, /参考用量/)
	assert.match(recipe.steps.join(' '), /生抽 20 毫升/)
})

test('split additions are totaled in the preparation list', () => {
	const recipe = recipes.find((item) => item.recipeId === 'R-006')
	assert.equal(recipe.ingredientDetails.find((item) => item.name === '食用油').amount, 45)
	assert.equal(recipe.ingredientDetails.find((item) => item.name === '盐').amount, 4)
})

test('cloud seed and packaged meal planner retain the same ingredient details', () => {
	const cloudRows = fs.readFileSync(path.join(root, 'uniCloud-alipay/database/recipes.json'), 'utf8')
		.trim().split(/\r?\n/).map((line) => JSON.parse(line))
	const cloudRecipes = new Map(cloudRows.map((recipe) => [recipe._id, recipe]))
	const packaged = JSON.parse(fs.readFileSync(path.join(root,
		'uniCloud-alipay/cloudfunctions/mealPlan/runtime/static/data/recipes.json'), 'utf8'))
	assert.deepEqual(packaged, recipes)
	for (const recipe of recipes) {
		assert.deepEqual(cloudRecipes.get(recipe.recipeId).ingredientDetails, recipe.ingredientDetails)
		assert.deepEqual(cloudRecipes.get(recipe.recipeId).steps, recipe.steps)
	}
})

test('legacy custom recipes retain their written quantities and expose missing amounts', async () => {
	const { getRecipeIngredients } = await ingredientHelpers
	assert.deepEqual(getRecipeIngredients({
		ingredients: ['鸡蛋 2 个', '生抽 15ml', '盐 2 克', '葱']
	}), [
		{ name: '鸡蛋', quantity: '2 个', note: '' },
		{ name: '生抽', quantity: '15ml', note: '' },
		{ name: '盐', quantity: '2 克', note: '' },
		{ name: '葱', quantity: '用量待补充', note: '' }
	])
})

test('older saved recipes can load the bundled ingredient catalogue once', async () => {
	const { loadRecipeIngredientCatalog } = await ingredientHelpers
	let requests = 0
	global.uni = {
		request(options) {
			requests++
			assert.equal(options.url, '/static/data/recipes.json')
			queueMicrotask(() => options.success({ data: recipes }))
		}
	}
	try {
		const [first, second] = await Promise.all([
			loadRecipeIngredientCatalog(),
			loadRecipeIngredientCatalog()
		])
		assert.equal(first.length, 510)
		assert.equal(first, second)
		assert.equal(requests, 1)
	} finally {
		delete global.uni
	}
})
