import { ref } from 'vue'
import { createCustomRecipe, validateRecipeDraft } from '../utils/recipeDraft.js'

const STORAGE_KEY = 'eat-well-custom-recipes-v1'
const customRecipes = ref([])
let hydrated = false

function readStorage() {
	if (hydrated) return
	hydrated = true
	try {
		const raw = uni.getStorageSync(STORAGE_KEY)
		const list = typeof raw === 'string' ? JSON.parse(raw) : raw
		if (Array.isArray(list)) customRecipes.value = list.filter((recipe) => recipe?.source === 'custom' && recipe.recipeId)
	} catch (error) {
		console.warn('[custom-recipes] 读取失败，按空列表处理：', error?.message)
	}
}

function persist() {
	try {
		uni.setStorageSync(STORAGE_KEY, JSON.stringify(customRecipes.value))
	} catch (error) {
		console.warn('[custom-recipes] 保存失败：', error?.message)
	}
}

export function getCustomRecipes() {
	readStorage()
	return customRecipes.value.slice()
}

export function useCustomRecipes() {
	readStorage()

	function add(draft) {
		const validation = validateRecipeDraft(draft)
		if (!validation.valid) return { recipe: null, errors: validation.errors }

		const recipe = createCustomRecipe(draft)
		if (customRecipes.value.some((item) => item.recipeId === recipe.recipeId)) {
			recipe.recipeId = `${recipe.recipeId}-${Date.now().toString(36).slice(-4)}`
		}
		customRecipes.value = [recipe, ...customRecipes.value]
		persist()
		return { recipe, errors: {} }
	}

	function remove(recipeId) {
		if (!recipeId) return false
		const next = customRecipes.value.filter((recipe) => recipe.recipeId !== recipeId)
		if (next.length === customRecipes.value.length) return false
		customRecipes.value = next
		persist()
		return true
	}

	return { customRecipes, add, remove }
}
