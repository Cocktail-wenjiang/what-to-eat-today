<template>
 <view class="lib-shell scrap-shell">
  <SiteHeader active="library" />
  <view class="lib-content scrap-container">
   <view class="archive-cover">
    <view><text class="scrap-eyebrow">THE RECIPE ARCHIVE</text><text class="scrap-title">{{ pickForWheel ? '把心动的，加入转盘。' : '每一道，都值得留一页。' }}</text><text class="scrap-description">{{ pickForWheel ? '点选想吃的菜，为今晚收集一点可能。' : '搜一搜、翻一翻。今天想吃的味道，就藏在这里。' }}</text></view>
    <view class="archive-ticket"><text>家常味道</text><text class="archive-ticket-count">{{ pool.length || '—' }}</text><text>道日常灵感 / RECIPES</text></view>
   </view>
   <view class="archive-workspace">
    <view class="archive-sidebar">
     <view class="archive-filetab">菜谱索引</view>
     <view class="lib-search"><image src="/static/icons/search.svg" mode="aspectFit" /><input v-model="keyword" class="lib-search-input" aria-label="搜索菜名或食材" placeholder="菜名，或手边的食材" :maxlength="20" confirm-type="search" /><button role="button" tabindex="0" v-if="keyword" class="lib-search-clear" aria-label="清除搜索" @tap="keyword = ''">×</button></view>
     <view class="lib-scope"><button role="button" tabindex="0" class="lib-scope-item" :class="{ active: scope === 'all' }" @tap="scope = 'all'"><text>全部菜谱</text><text>↗</text></button><button role="button" tabindex="0" class="lib-scope-item" :class="{ active: scope === 'fav' }" @tap="scope = 'fav'"><text>我的收藏</text><text>{{ favoriteCount }}</text></button></view>
     <view class="archive-filter-group"><text class="archive-filter-title">今天有多少时间？</text><view class="lib-filter-chips"><button role="button" tabindex="0" v-for="option in MINUTE_OPTIONS" :key="option.value" class="lib-chip" :class="{ active: maxMinutes === option.value }" @tap="maxMinutes = option.value">{{ option.label }}</button></view></view>
     <view class="archive-filter-group"><text class="archive-filter-title">想吃哪一种味道？</text><view class="lib-tag-row"><button role="button" tabindex="0" class="lib-chip" :class="{ active: activeTag === '' }" @tap="activeTag = ''">随便看看</button><button role="button" tabindex="0" v-for="tag in tagOptions" :key="tag" class="lib-chip" :class="{ active: activeTag === tag }" @tap="activeTag = activeTag === tag ? '' : tag">{{ tag }}</button></view></view>
     <button role="button" tabindex="0" v-if="hasFilter" class="scrap-link" @tap="clearFilters">重置筛选 ↺</button>
     <button role="button" tabindex="0" v-if="!pickForWheel" class="archive-create" @tap="editorOpen = true"><text>＋</text><text>添一页我的拿手菜</text><text>记下你的独家配方</text></button>
     <button role="button" tabindex="0" v-else class="scrap-link" @tap="goBack">← 返回转盘</button>
    </view>
    <view class="archive-results">
     <view class="lib-summary"><text>{{ scope === 'fav' ? '你的私房收藏' : '翻到这些好味道' }}<text class="lib-result-count">{{ filtered.length }}</text></text><text class="lib-summary-hint">找到喜欢的，点一下爱心</text></view>
   <view v-if="loading" class="lib-state"><text class="lib-state-title">正在翻开菜谱…</text></view>
   <view v-else-if="!filtered.length" class="lib-state"><image src="/static/icons/book-open-muted.svg" mode="aspectFit" /><text class="lib-state-title">{{ emptyTitle }}</text><text class="lib-state-text">{{ emptyHint }}</text><button role="button" tabindex="0" class="lib-state-action" @tap="scope === 'fav' && !hasFilter ? scope = 'all' : clearFilters()">{{ scope === 'fav' && !hasFilter ? '去发现喜欢的菜' : '清除筛选条件' }}</button></view>
   <DishWaterfall v-else :recipes="visibleList" :selection-mode="pickForWheel" :selected-recipe-ids="selectedRecipeIds" :disabled-recipe-ids="includedRecipeIds" @detail="openDetail" @toggle-select="toggleSelection" />
   <button role="button" tabindex="0" v-if="hasMore" class="lib-more" @tap="loadMore">再发现 {{ nextBatch }} 道好味道<image src="/static/icons/chevron-right.svg" mode="aspectFit" /></button>
   <view v-else-if="filtered.length && !loading" class="lib-end"><text>每一道家常，都是好味道</text></view>
   <button v-if="!pickForWheel" role="button" tabindex="0" class="lib-create-entry" @tap="editorOpen = true"><image src="/static/icons/book-open-muted.svg" mode="aspectFit" /><view><text class="lib-create-title">也写下你的拿手菜</text><text class="lib-create-copy">让家的味道，有迹可循。</text></view><image src="/static/icons/chevron-right.svg" mode="aspectFit" /></button>
    </view>

   </view>
  </view>
  <RecipeDetail :recipe="activeRecipe" @close="activeRecipe = null" @delete="deleteCustomRecipe" />
  <RecipeEditor :visible="editorOpen" @close="editorOpen = false" @save="saveCustomRecipe" />
  <view v-if="pickForWheel" class="wheel-selection-bar"><view class="wheel-selection-inner"><text class="wheel-selection-summary" aria-live="polite">已选 {{ selectedRecipeIds.length }} 道菜</text><button role="button" tabindex="0" class="wheel-selection-confirm scrap-button" :disabled="!selectedRecipeIds.length || submitting" @tap="confirmWheelSelection">加入转盘{{ selectedRecipeIds.length ? '（' + selectedRecipeIds.length + '）' : '' }}</button></view></view>
  <BottomTabbar v-else active="library" />
 </view>
</template>
<script setup>
/**
 * 菜谱库
 *
 * 存在的原因：首页一次只给 3 道菜，菜谱池里的绝大多数内容从未出现在用户眼前
 *（当前种子数据 510 道，推荐最多露出 3 道，覆盖率不足 1%）。
 * 这一页把菜谱池变成**可主动浏览的内容**：搜索、按用时收窄、按口味筛选、收藏。
 *
 * 数据来源：ensureRecipePool()（随应用发布的本地菜谱数据，配置独立后端时走后端接口，
 * 复用首页同一条链路），因此断网时依然可用，不新增任何云端依赖。
 *
 * 收藏存在本地（见 composables/useFavorites.js），与首页、详情弹窗共享同一份状态。
 */
import { ref, computed, watch, onMounted } from 'vue'
import { onReachBottom, onLoad, onBackPress } from '@dcloudio/uni-app'
import { ensureRecipePool } from '../../api/client.js'
import { useFavorites } from '../../composables/useFavorites.js'
import DishWaterfall from '../../components/DishWaterfall.vue'
import RecipeDetail from '../../components/RecipeDetail.vue'
import RecipeEditor from '../../components/RecipeEditor.vue'
import BottomTabbar from '../../components/BottomTabbar.vue'
import SiteHeader from '../../components/SiteHeader.vue'
import { useCustomRecipes } from '../../composables/useCustomRecipes.js'
import { confirmRecipeDelete } from '../../utils/confirmRecipeDelete.js'
import { normalizeWheelOptions } from '../../utils/dinnerWheel.js'

const WHEEL_STORAGE_KEY = 'eat-well-dinner-wheel-v1'
const PENDING_LIBRARY_KEY = 'eat-well-dinner-wheel-pending-v1'
const pickForWheel = ref(false)
const selectedRecipeIds = ref([])
const existingWheelNames = ref([])
const submitting = ref(false)
const includedRecipeIds = computed(() => {
	const names = new Set(existingWheelNames.value.map((name) => name.toLocaleLowerCase()))
	return pool.value
		.filter((recipe) => names.has(normalizeWheelOptions([recipe.name])[0]?.toLocaleLowerCase()))
		.map((recipe) => recipe.recipeId)
})

/** 用时档位：0 表示不限 */
const MINUTE_OPTIONS = [
	{ label: '不限', value: 0 },
	{ label: '15 分', value: 15 },
	{ label: '30 分', value: 30 },
	{ label: '45 分', value: 45 },
	{ label: '60 分', value: 60 }
]

/**
 * 首屏渲染条数。
 * 菜谱池实际是 510 道（不是文档里写的 110 道），一次全渲染在小程序端会明显卡顿，
 * 因此分批渲染：首屏 + 触底自动追加。
 */
const PAGE_SIZE = 30
/** 标签筛选最多展示几个（按出现频次取前 N，避免筛选条变成一堵墙） */
const MAX_TAG_OPTIONS = 12
/**
 * 优先展示的标签。
 * 与 PlannerForm 的口味选项（清淡 / 高蛋白 / 素食 / 快捷）保持同一套词汇——
 * 用户在这里看到的分类，应该和他在表单里能选的条件是同一批词。
 */
const PRIORITY_TAGS = ['清淡', '高蛋白', '素食', '快捷']

const { count: favoriteCount, favoriteIds, has: isFavorite, toggle: toggleFavorite } = useFavorites()
const { add: addCustomRecipe, remove: removeCustomRecipe } = useCustomRecipes()

const pool = ref([])
const loading = ref(true)
const keyword = ref('')
const scope = ref('all')
const maxMinutes = ref(0)
const activeTag = ref('')
const visibleCount = ref(PAGE_SIZE)
const activeRecipe = ref(null)
const editorOpen = ref(false)

onMounted(async () => {
	try {
		pool.value = await ensureRecipePool()
	} finally {
		loading.value = false
	}
})

onLoad((options) => {
	if (options?.scope === 'fav') scope.value = 'fav'
	pickForWheel.value = options?.pickForWheel === '1'
	if (!pickForWheel.value) return
	try {
		const stored = uni.getStorageSync(WHEEL_STORAGE_KEY)
		existingWheelNames.value = normalizeWheelOptions(typeof stored === 'string' ? JSON.parse(stored || '[]') : stored)
	} catch (error) {
		console.warn('[library] 读取转盘选项失败：', error?.message)
	}
})

function toggleSelection(recipe) {
	if (submitting.value || includedRecipeIds.value.includes(recipe.recipeId)) return
	if (selectedRecipeIds.value.includes(recipe.recipeId)) {
		selectedRecipeIds.value = selectedRecipeIds.value.filter((id) => id !== recipe.recipeId)
		return
	}
	selectedRecipeIds.value = [...selectedRecipeIds.value, recipe.recipeId]
}

function confirmWheelSelection() {
	if (submitting.value || !selectedRecipeIds.value.length) return
	const selected = new Set(selectedRecipeIds.value)
	const names = normalizeWheelOptions(pool.value.filter((recipe) => selected.has(recipe.recipeId)).map((recipe) => recipe.name))
	if (!names.length) return
	try {
		uni.setStorageSync(PENDING_LIBRARY_KEY, JSON.stringify(names))
	} catch (error) {
		uni.showToast({ title: '保存失败，请检查本机存储空间', icon: 'none' })
		return
	}
	submitting.value = true
	uni.navigateBack({
		delta: 1,
		fail: () => uni.redirectTo({
			url: '/pages/wheel/wheel',
			fail: () => {
				submitting.value = false
				uni.showToast({ title: '返回失败，请再试一次', icon: 'none' })
			}
		})
	})
}

/** 触底自动追加，省去连续点击「再看一批」 */
onReachBottom(() => {
	if (hasMore.value) loadMore()
})

/** 收藏 id → 收藏顺序，用于「我的收藏」页按收藏时间倒序 */
const favoriteOrder = computed(() => {
	const map = {}
	favoriteIds.value.forEach((id, index) => {
		map[id] = index
	})
	return map
})

/** 从池子里统计标签频次，优先词汇前置，其余按频次降序 */
const tagOptions = computed(() => {
	const counter = {}
	pool.value.forEach((recipe) => {
		;(recipe.tags || []).forEach((tag) => {
			counter[tag] = (counter[tag] || 0) + 1
		})
	})
	return Object.keys(counter)
		.sort((a, b) => {
			const pa = PRIORITY_TAGS.indexOf(a)
			const pb = PRIORITY_TAGS.indexOf(b)
			if (pa !== -1 || pb !== -1) {
				if (pa === -1) return 1
				if (pb === -1) return -1
				return pa - pb
			}
			return counter[b] - counter[a] || a.localeCompare(b, 'zh')
		})
		.slice(0, MAX_TAG_OPTIONS)
})

const hasFilter = computed(
	() => !!keyword.value.trim() || maxMinutes.value > 0 || activeTag.value !== ''
)

/** 筛选后的完整列表 */
const filtered = computed(() => {
	const kw = keyword.value.trim().toLowerCase()
	let list = pool.value

	if (scope.value === 'fav') {
		list = list.filter((recipe) => isFavorite(recipe.recipeId))
	}
	if (kw) {
		list = list.filter((recipe) => {
			const name = String(recipe.name || '').toLowerCase()
			if (name.indexOf(kw) !== -1) return true
			// 食材与标签也参与检索：「鸡蛋」「素食」都能命中
			const haystack = [...(recipe.ingredients || []), ...(recipe.tags || [])]
				.join(' ')
				.toLowerCase()
			return haystack.indexOf(kw) !== -1
		})
	}
	if (maxMinutes.value > 0) {
		list = list.filter((recipe) => Number(recipe.minutes) <= maxMinutes.value)
	}
	if (activeTag.value) {
		list = list.filter((recipe) => (recipe.tags || []).indexOf(activeTag.value) !== -1)
	}

	// 「我的收藏」按收藏时间倒序，其余保持档案原始顺序（R-001 → R-110）
	if (scope.value === 'fav') {
		list = [...list].sort(
			(a, b) => (favoriteOrder.value[a.recipeId] ?? 999) - (favoriteOrder.value[b.recipeId] ?? 999)
		)
	}
	return list
})

const visibleList = computed(() => filtered.value.slice(0, visibleCount.value))
const hasMore = computed(() => filtered.value.length > visibleCount.value)
const nextBatch = computed(() => Math.min(PAGE_SIZE, filtered.value.length - visibleCount.value))

const emptyTitle = computed(() => {
	if (scope.value === 'fav' && !hasFilter.value) return '还没有收藏的菜'
	return '没有符合条件的菜'
})

const emptyHint = computed(() => {
	if (scope.value === 'fav' && !hasFilter.value) {
		return '看到喜欢的菜，点一下菜谱上的爱心，就能收进这里。'
	}
	return '试试放宽用时，或换一个口味关键词。'
})

/** 任何筛选条件变化都回到首屏条数，避免「筛完只剩 3 道却还显示加载更多」 */
watch([keyword, scope, maxMinutes, activeTag], () => {
	visibleCount.value = PAGE_SIZE
})

function loadMore() {
	visibleCount.value += PAGE_SIZE
}

function clearFilters() {
	keyword.value = ''
	maxMinutes.value = 0
	activeTag.value = ''
}

function openDetail(recipe) {
	activeRecipe.value = recipe
}

function saveCustomRecipe(draft) {
	const result = addCustomRecipe(draft)
	if (!result.recipe) {
		uni.showToast?.({ title: '保存失败，请检查本机存储空间', icon: 'none' })
		return
	}
	editorOpen.value = false
	uni.reLaunch({ url: '/pages/me/me?tab=custom' })
}

async function deleteCustomRecipe(recipe) {
	const confirmed = await confirmRecipeDelete(recipe, {
		ui: { showModal: uni.showModal, showToast: uni.showToast }
	})
	if (!confirmed || activeRecipe.value?.recipeId !== recipe.recipeId) return
	if (!removeCustomRecipe(recipe.recipeId)) {
		uni.showToast?.({ title: '删除失败，请检查本机存储空间', icon: 'none' })
		return
	}
	if (isFavorite(recipe.recipeId)) toggleFavorite(recipe.recipeId)
	activeRecipe.value = null
	pool.value = pool.value.filter((item) => item.recipeId !== recipe.recipeId)
}

/** 返回上一页；直接从外部打开本页时退回首页 */
function goBack() {
	uni.navigateBack({
		fail: () => uni.reLaunch({ url: pickForWheel.value ? '/pages/wheel/wheel' : '/pages/index/index' })
	})
}
onBackPress(() => { if (activeRecipe.value) { activeRecipe.value=null; return true } if(editorOpen.value) { editorOpen.value=false; return true } return false })
</script>
<style scoped>
.archive-cover { display: grid; grid-template-columns: 1fr 210px; gap: 48px; align-items: center; padding: 48px 0 44px; }
.archive-cover .scrap-title { max-width: 750px; font-size: clamp(33px, 4.6vw, 57px); margin: 19px 0 17px; }
.archive-ticket { display: flex; align-items: center; flex-direction: column; padding: 16px 12px; background: #e6bb5f; transform: rotate(5deg); outline: 1px dashed #8c763a; outline-offset: -7px; clip-path: polygon(0 4%, 4% 0, 96% 0, 100% 4%, 100% 96%, 96% 100%, 4% 100%, 0 96%); font-size: 10px; }
.archive-ticket-count { font-family: Georgia, serif; font-size: 64px; font-weight: 700; line-height: 1.2; }
.archive-workspace { display: grid; grid-template-columns: 240px minmax(0,1fr); gap: 35px; align-items: start; }
.archive-sidebar { position: sticky; top: 22px; padding: 27px 20px 20px; background: #e1e5d6; border: 1px solid #c0c8ad; box-shadow: 4px 4px 0 #252c250d; }
.archive-filetab { display: table; padding: 6px 14px; margin: -42px 0 22px -10px; transform: rotate(-4deg); background: var(--archive-olive); color: #fffaf0; font-family: 'Songti SC', serif; font-size: 17px; }
.lib-search { display: flex; gap: 8px; align-items: center; min-height: 44px; border-bottom: 1px solid #879578; background: #f8f6e9; padding: 0 9px; }
.lib-search > image { width: 17px; height: 17px; }
.lib-search-input { flex: 1; width: 0; min-width: 0; height: 44px; color: var(--archive-ink); font-size: 11px; }
.lib-search-clear { width: 28px; padding: 0; margin: 0; background: transparent; font-size: 22px; }
.lib-scope { display: flex; flex-direction: column; margin-top: 16px; }
.lib-scope-item { display: flex; justify-content: space-between; align-items: center; min-height: 45px; margin: 0; padding: 10px 9px; border-bottom: 1px dashed #b5bea4; border-radius: 0; color: var(--archive-soft); background: transparent; font-size: 12px; }
.lib-scope-item.active { color: var(--archive-olive); font-weight: 750; background: #f4f2e5; }
.archive-filter-group { margin-top: 25px; }
.archive-filter-title { display: block; margin-bottom: 11px; font-size: 12px; font-weight: 650; }
.lib-filter-chips, .lib-tag-row { display: flex; flex-wrap: wrap; gap: 6px; }
.lib-chip { min-height: 31px; padding: 5px 9px; margin: 0; border: 1px solid #a8b29a; background: transparent; color: #637057; border-radius: 0; font-size: 10px; }
.lib-chip.active { color: #fffaf0; background: var(--archive-olive); border-color: var(--archive-olive); }
.archive-create { display: flex; flex-direction: column; gap: 5px; width: 100%; margin: 26px 0 0; padding: 17px 12px; border: 1px dashed #9f8661; border-radius: 0; background: #eadab7; color: #594e37; text-align: left; transform: rotate(-2deg); }
.archive-create > text:first-child { font-size: 27px; line-height: 1; }
.archive-create > text:nth-child(2) { font-size: 13px; font-family: 'Songti SC', serif; font-weight: 700; }
.archive-create > text:last-child { font-size: 9px; }
.archive-results { min-width: 0; }
.lib-summary { display: flex; justify-content: space-between; gap: 12px; align-items: center; min-height: 49px; margin-bottom: 16px; border-bottom: 1px solid var(--archive-line); font-size: 13px; }
.lib-result-count { margin-left: 10px; font-family: Georgia, serif; font-size: 22px; color: var(--archive-tomato); }
.lib-summary-hint { color: var(--archive-soft); font-size: 10px; }
.lib-state { padding: 65px 20px; text-align: center; background: #fffaf076; }
.lib-state > image { width: 40px; height: 40px; margin-bottom: 17px; }
.lib-state-title { display: block; font-family: 'Songti SC', serif; font-size: 25px; font-weight: 700; }
.lib-state-text { display: block; margin: 14px auto 23px; max-width: 310px; color: var(--archive-soft); font-size: 13px; }
.lib-state-action { display: inline-flex; min-height: 45px; align-items: center; padding: 10px 18px; margin: 0; border-radius: 0; background: var(--archive-olive); color: #fffaf0; font-size: 13px; }
.lib-more { display: flex; justify-content: center; gap: 14px; width: 100%; min-height: 48px; padding: 12px; margin: 13px 0; border: 1px dashed #adb59b; border-radius: 0; color: var(--archive-olive); background: transparent; font-size: 12px; }
.lib-more image { width: 17px; height: 17px; }
.lib-end { margin: 20px 0; padding: 10px; text-align: center; font-family: 'Songti SC', serif; color: var(--archive-soft); font-size: 12px; }
.lib-create-entry { display: flex; gap: 14px; width: 100%; align-items: center; margin: 28px 0 0; padding: 22px; border: 1px solid var(--archive-line); border-radius: 0; background: #f6f1df; text-align: left; }
.lib-create-entry > image { width: 22px; height: 22px; }
.lib-create-entry > view { flex: 1; }
.lib-create-title { display: block; font-size: 15px; font-weight: 600; }
.lib-create-copy { display: block; margin-top: 5px; color: var(--archive-soft); font-size: 11px; }
.wheel-selection-bar { position: fixed; z-index: 400; left: 0; right: 0; bottom: 0; padding: 13px 24px calc(13px + env(safe-area-inset-bottom)); border-top: 1px solid var(--archive-line); background: #fffcf2; }
.wheel-selection-inner { display: flex; gap: 15px; justify-content: space-between; align-items: center; max-width: 1000px; margin: auto; }
.wheel-selection-summary { font-size: 13px; }
@media (max-width: 1000px) { .archive-workspace { grid-template-columns: 210px minmax(0,1fr); gap: 24px; } }
@media (max-width: 760px) { .archive-cover { grid-template-columns: 1fr 90px; gap: 15px; padding: 32px 0 35px; } .archive-cover .scrap-title { font-size: 33px; margin: 15px 0; } .archive-cover .scrap-eyebrow { font-size: 8px; } .archive-ticket { padding: 15px 8px; font-size: 8px; } .archive-ticket-count { font-size: 37px; } .archive-ticket > text:last-child { font-size: 6px; } .archive-workspace { grid-template-columns: 1fr; gap: 15px; } .archive-sidebar { position: relative; top: auto; padding: 22px 16px 14px; } .archive-filetab { margin-top: -34px; margin-bottom: 13px; font-size: 14px; } .lib-search { min-height: 46px; } .lib-search-input { font-size: 12px; } .lib-scope { flex-direction: row; gap: 7px; margin-top: 11px; } .lib-scope-item { flex: 1; border: 1px solid #b5bea4; gap: 12px; padding: 8px; min-height: 36px; font-size: 11px; } .archive-filter-group { margin-top: 15px; } .archive-filter-title { margin-bottom: 8px; font-size: 10px; } .lib-chip { font-size: 9px; min-height: 29px; padding: 5px 9px; } .archive-create { flex-direction: row; align-items: center; gap: 7px; margin-top: 15px; padding: 10px; transform: none; } .archive-create > text:first-child { font-size: 19px; } .archive-create > text:nth-child(2) { font-size: 11px; } .archive-create > text:last-child { margin-left: auto; font-size: 8px; } .lib-summary { margin-bottom: 13px; font-size: 12px; } .lib-summary-hint { font-size: 9px; } }
</style>
