import test from 'node:test'
import assert from 'node:assert/strict'
import { createCustomRecipe, validateRecipeDraft } from '../utils/recipeDraft.js'

test('validates a hand-crafted recipe draft', () => {
	const result = validateRecipeDraft({
		name: '番茄鸡蛋面',
		minutes: '20',
		ingredientsText: '番茄\n鸡蛋\n面条',
		stepsText: '炒香番茄\n加入鸡蛋和面条'
	})

	assert.deepEqual(result, { valid: true, errors: {} })
})

test('reports missing name, time, ingredients, and steps', () => {
	const result = validateRecipeDraft({ name: '', minutes: '', ingredientsText: '', stepsText: '' })

	assert.deepEqual(result, {
		valid: false,
		errors: {
			name: '请填写菜名',
			minutes: '请填写 1–240 分钟',
			ingredientsText: '至少写一种食材',
			stepsText: '至少写一步做法'
		}
	})
})

test('creates a recipe compatible with the existing recipe pool', () => {
	const recipe = createCustomRecipe({
		name: '番茄鸡蛋面',
		minutes: '20',
		ingredientsText: '番茄\n鸡蛋\n面条',
		stepsText: '炒香番茄\n加入鸡蛋和面条',
		tagsText: '家常, 快捷'
	}, '2026-10-23T08:00:00.000Z')

	assert.equal(recipe.recipeId, 'custom-20261023080000')
	assert.equal(recipe.name, '番茄鸡蛋面')
	assert.equal(recipe.minutes, 20)
	assert.deepEqual(recipe.ingredients, ['番茄', '鸡蛋', '面条'])
	assert.deepEqual(recipe.steps, ['炒香番茄', '加入鸡蛋和面条'])
	assert.deepEqual(recipe.tags, ['家常', '快捷'])
	assert.equal(recipe.source, 'custom')
})
