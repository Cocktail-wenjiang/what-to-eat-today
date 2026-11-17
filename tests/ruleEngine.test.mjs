import test from 'node:test'
import assert from 'node:assert/strict'
import { recommendByRules } from '../api/ruleEngine.js'

const recipes = Array.from({ length: 6 }, (_, index) => ({
	recipeId: `R-${index + 1}`,
	name: `菜谱${index + 1}`,
	minutes: 20,
	tags: ['清淡'],
	ingredients: ['番茄']
}))

const request = { max_minutes: 30, preference: '清淡', allergy: '' }

test('random recommendations vary with the random source', () => {
	const first = recommendByRules(recipes, request, () => 0)
	const second = recommendByRules(recipes, request, () => 0.99)

	assert.notDeepEqual(
		first.recommendations.map((recipe) => recipe.recipeId),
		second.recommendations.map((recipe) => recipe.recipeId)
	)
})

test('random recommendations still honor time, allergy, and preference rules', () => {
	const filteredRecipes = [
		...recipes,
		{ recipeId: 'too-slow', minutes: 40, tags: ['清淡'], ingredients: [] },
		{ recipeId: 'allergen', minutes: 10, tags: ['清淡'], ingredients: ['花生'] },
		{ recipeId: 'wrong-preference', minutes: 10, tags: ['高蛋白'], ingredients: [] }
	]
	const result = recommendByRules(filteredRecipes, { ...request, allergy: '花生' }, () => 0.5)

	assert.equal(result.recommendations.length, 3)
	assert.ok(result.recommendations.every((recipe) => recipes.includes(recipe)))
})
