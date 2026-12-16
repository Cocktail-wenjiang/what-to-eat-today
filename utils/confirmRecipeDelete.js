const pending = new Set()

/** 确认只对本次目标有效，取消、超时及组件故障均保留原记录。 */
export async function confirmRecipeDelete(recipe, { ui = globalThis.uni, timeoutMs = 30000 } = {}) {
	if (recipe?.source !== 'custom' || !recipe.recipeId || pending.has(recipe.recipeId)) return false
	if (typeof ui?.showModal !== 'function') {
		ui?.showToast?.({ title: '暂时无法确认删除，请稍后重试', icon: 'none' })
		return false
	}
	pending.add(recipe.recipeId)
	try {
		return await new Promise((resolve) => {
			let settled = false
			let timer
			const finish = (approved) => {
				if (settled) return
				settled = true
				clearTimeout(timer)
				resolve(approved)
			}
			timer = setTimeout(() => finish(false), timeoutMs)
			try {
				ui.showModal({
					title: '删除这道自制菜？',
					content: `将删除「${recipe.name || '未命名菜谱'}」和保存在本机的照片，删除后无法找回。`,
					confirmText: '删除',
					confirmColor: '#b8422e',
					success: (result) => finish(result?.confirm === true),
					fail: () => finish(false)
				})
			} catch {
				finish(false)
			}
		})
	} finally {
		pending.delete(recipe.recipeId)
	}
}
