/**
 * 收藏（本地）
 *
 * 为什么存在本地而不是云端：
 *  - 收藏是「个人偏好」，属于高频读、低频写的数据，放本地零延迟；
 *  - 项目硬性约束是不引入任何按量付费能力，且当前没有账号体系（见路线图「不做清单」），
 *    没有身份就无法安全地把收藏写到公共集合里；
 *  - 本地存储不涉及隐私合规问题，卸载即消失，语义清晰。
 *
 * 状态放在模块级（而非组件内），这样首页、菜谱库、详情弹窗共享同一份收藏，
 * 任意一处切换后，其他位置立即同步，不需要事件总线或跨页通信。
 */
import { ref, computed } from 'vue'

const STORAGE_KEY = 'eat-well-favorites-v1'

/** 收藏的 recipeId 列表，最近收藏的排在前面 */
const favoriteIds = ref([])
/** 是否已从本地读取过，避免重复读盘 */
let hydrated = false

/** 读取本地收藏。任何异常都按「空收藏」处理，绝不因此阻断页面 */
function hydrate() {
	if (hydrated) return
	hydrated = true
	try {
		const raw = uni.getStorageSync(STORAGE_KEY)
		if (!raw) return
		const list = typeof raw === 'string' ? JSON.parse(raw) : raw
		if (Array.isArray(list)) {
			favoriteIds.value = list.filter((id) => typeof id === 'string' && id)
		}
	} catch (err) {
		console.warn('[favorites] 读取失败，按空收藏处理：', err && err.message)
	}
}

function persist() {
	try {
		uni.setStorageSync(STORAGE_KEY, JSON.stringify(favoriteIds.value))
	} catch (err) {
		// 存储写满或被禁用时不打断交互：本次会话内仍可正常收藏，只是刷新后丢失
		console.warn('[favorites] 保存失败：', err && err.message)
	}
}

export function useFavorites() {
	hydrate()

	const count = computed(() => favoriteIds.value.length)

	/** 是否已收藏 */
	function has(recipeId) {
		if (!recipeId) return false
		return favoriteIds.value.indexOf(recipeId) !== -1
	}

	/**
	 * 切换收藏状态。
	 * @returns {boolean} 切换后是否为「已收藏」
	 */
	function toggle(recipeId) {
		if (!recipeId) return false
		const index = favoriteIds.value.indexOf(recipeId)
		if (index === -1) {
			// 新收藏放最前，菜谱库的「收藏」页天然按收藏时间倒序
			favoriteIds.value = [recipeId, ...favoriteIds.value]
		} else {
			favoriteIds.value = favoriteIds.value.filter((id) => id !== recipeId)
		}
		persist()
		return index === -1
	}

	function clear() {
		favoriteIds.value = []
		persist()
	}

	return { favoriteIds, count, has, toggle, clear }
}
