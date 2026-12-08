<template>
 <view class="lib-shell">
  <view class="lib-topbar"><view><text class="brand-name">菜谱库</text><text class="brand-sub">每一道，都是生活的滋味。</text></view><button role="button" tabindex="0" class="lib-create" aria-label="写下自己的菜谱" @tap="editorOpen = true"><image src="/static/icons/plus.svg" mode="aspectFit" /></button></view>
  <view class="lib-content">
   <view class="lib-search"><image src="/static/icons/search.svg" mode="aspectFit" /><input v-model="keyword" class="lib-search-input" aria-label="搜索菜名或食材" placeholder="想吃什么？搜菜名或食材" placeholder-style="color: #716c61" :maxlength="20" confirm-type="search" /><button role="button" tabindex="0" v-if="keyword" class="lib-search-clear" aria-label="清除搜索" @tap="keyword = ''"><image src="/static/icons/x.svg" mode="aspectFit" /></button></view>
   <view class="lib-scope"><button role="button" tabindex="0" class="lib-scope-item" :class="{ active: scope === 'all' }" @tap="scope = 'all'">全部菜谱</button><button role="button" tabindex="0" class="lib-scope-item" :class="{ active: scope === 'fav' }" @tap="scope = 'fav'">我的收藏<text v-if="favoriteCount" class="lib-scope-num">{{ favoriteCount }}</text></button><button role="button" tabindex="0" class="filter-toggle" :class="{ on: filtersOpen || maxMinutes > 0 }" :aria-expanded="filtersOpen" @tap="filtersOpen = !filtersOpen"><image src="/static/icons/sliders.svg" mode="aspectFit" /><text>筛选</text><text v-if="maxMinutes" class="filter-dot" /></button></view>
   <view v-if="filtersOpen" class="lib-filter-row"><text class="lib-filter-label">最多用时</text><view class="lib-filter-chips"><button role="button" tabindex="0" v-for="option in MINUTE_OPTIONS" :key="option.value" class="lib-chip" :class="{ active: maxMinutes === option.value }" @tap="maxMinutes = option.value">{{ option.label }}</button></view></view>
   <scroll-view class="lib-tag-scroll" scroll-x :show-scrollbar="false"><view class="lib-tag-row"><button role="button" tabindex="0" class="lib-chip" :class="{ active: activeTag === '' }" @tap="activeTag = ''">全部口味</button><button role="button" tabindex="0" v-for="tag in tagOptions" :key="tag" class="lib-chip" :class="{ active: activeTag === tag }" @tap="activeTag = activeTag === tag ? '' : tag">{{ tag }}</button></view></scroll-view>
   <view class="lib-summary"><text>{{ scope === 'fav' ? '收藏了' : '发现' }} {{ filtered.length }} 道好味道</text><button role="button" tabindex="0" v-if="hasFilter" @tap="clearFilters">重置筛选</button><text v-else class="lib-summary-hint">总有一道，正合心意</text></view>
   <view v-if="loading" class="lib-state"><text class="lib-state-title">正在翻开菜谱…</text></view>
   <view v-else-if="!filtered.length" class="lib-state"><image src="/static/icons/book-open-muted.svg" mode="aspectFit" /><text class="lib-state-title">{{ emptyTitle }}</text><text class="lib-state-text">{{ emptyHint }}</text><button role="button" tabindex="0" class="lib-state-action" @tap="scope === 'fav' && !hasFilter ? scope = 'all' : clearFilters()">{{ scope === 'fav' && !hasFilter ? '去发现喜欢的菜' : '清除筛选条件' }}</button></view>
   <DishWaterfall v-else :recipes="visibleList" @detail="openDetail" />
   <button role="button" tabindex="0" v-if="hasMore" class="lib-more" @tap="loadMore">再发现 {{ nextBatch }} 道好味道<image src="/static/icons/chevron-right.svg" mode="aspectFit" /></button>
   <view v-else-if="filtered.length && !loading" class="lib-end"><text>每一道家常，都是好味道</text></view>
   <button role="button" tabindex="0" class="lib-create-entry" @tap="editorOpen = true"><image src="/static/icons/book-open-muted.svg" mode="aspectFit" /><view><text class="lib-create-title">也写下你的拿手菜</text><text class="lib-create-copy">让家的味道，有迹可循。</text></view><image src="/static/icons/chevron-right.svg" mode="aspectFit" /></button>
  </view>
  <RecipeDetail :recipe="activeRecipe" @close="activeRecipe = null" @delete="deleteCustomRecipe" />
  <RecipeEditor :visible="editorOpen" @close="editorOpen = false" @save="saveCustomRecipe" />
  <BottomTabbar active="library" />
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
 * 数据来源：ensureRecipePool()（云库 → 本地种子，复用首页同一条链路），
 * 因此断网时依然可用，不新增任何云端依赖。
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
import { useCustomRecipes } from '../../composables/useCustomRecipes.js'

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
const filtersOpen = ref(false)
/** 图片加载失败的 recipeId 集合：降级成首字占位，避免整页出现破图 */
const brokenImages = ref({})

onMounted(async () => {
	try {
		pool.value = await ensureRecipePool()
	} finally {
		loading.value = false
	}
})

onLoad((options) => {
	if (options?.scope === 'fav') scope.value = 'fav'
})

/** 触底自动追加，省去连续点击「再看一批」 */
onReachBottom(() => {
	if (hasMore.value) loadMore()
})

function markBroken(recipeId) {
	if (!recipeId || brokenImages.value[recipeId]) return
	brokenImages.value = { ...brokenImages.value, [recipeId]: true }
}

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

async function saveCustomRecipe(draft) {
	const result = addCustomRecipe(draft)
	if (!result.recipe) return
	editorOpen.value = false
	loading.value = true
	try {
		pool.value = await ensureRecipePool()
		scope.value = 'all'
		keyword.value = result.recipe.name
	} finally {
		loading.value = false
	}
}

function deleteCustomRecipe(recipe) {
	if (!recipe?.recipeId) return
	const remove = () => {
		removeCustomRecipe(recipe.recipeId)
		if (isFavorite(recipe.recipeId)) toggleFavorite(recipe.recipeId)
		activeRecipe.value = null
		pool.value = pool.value.filter((item) => item.recipeId !== recipe.recipeId)
	}
	if (typeof uni.showModal !== 'function') {
		remove()
		return
	}
	uni.showModal({
		title: '删除这道自制菜？',
		content: '删除后不会影响内置菜谱。',
		confirmText: '删除',
		confirmColor: '#b8422e',
		success: ({ confirm }) => confirm && remove()
	})
}

/** 返回上一页；直接从外部打开本页时退回首页 */
function goBack() {
	uni.navigateBack({
		fail: () => uni.reLaunch({ url: '/pages/index/index' })
	})
}
onBackPress(() => { if (activeRecipe.value) { activeRecipe.value=null; return true } if(editorOpen.value) { editorOpen.value=false; return true } return false })
</script>
<style scoped>

.lib-shell { min-height: 100vh; padding-bottom: calc(105px + env(safe-area-inset-bottom)); background: var(--archive-paper); }
.lib-topbar { display: flex; align-items: center; justify-content: space-between; max-width: 1160px; margin: 0 auto; padding: calc(var(--status-bar-height, 0px) + 29px) 20px 22px; }
.brand-name { display: block; font-size: 28px; font-weight: 650; letter-spacing: -.03em; }
.brand-sub { display: block; margin-top: 6px; color: var(--archive-soft); font-size: 12px; }
.lib-create { display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; margin: 0; padding: 12px; border-radius: 50%; background: #eee9df; }
.lib-create image, .lib-create uni-image { width: 21px; height: 21px; }
.lib-content { max-width: 1160px; margin: 0 auto; padding: 0 20px; }
.lib-search { display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 0 14px; border-radius: 11px; background: #eeeae2; }
.lib-search > image, .lib-search > uni-image { width: 18px; height: 18px; opacity: .8; }
.lib-search-input { flex: 1; min-width: 0; height: 48px; color: var(--archive-ink); font-size: 13px; }
.lib-search-clear { display: flex; align-items: center; justify-content: center; width: 40px; height: 44px; margin: 0 -9px 0 0; padding: 12px; background: transparent; }
.lib-search-clear image, .lib-search-clear uni-image { width: 16px; height: 16px; }
.lib-scope { display: flex; align-items: center; gap: 23px; margin-top: 15px; border-bottom: 1px solid var(--archive-line); }
.lib-scope-item { position: relative; display: flex; align-items: center; gap: 5px; min-height: 52px; margin: 0; padding: 0; border-radius: 0; color: var(--archive-soft); background: transparent; font-size: 15px; }
.lib-scope-item.active { color: var(--archive-ink); font-weight: 650; }
.lib-scope-item.active::after { content: ''; position: absolute; right: 0; bottom: -1px; left: 0; height: 3px; top: auto; width: auto; transform: none; border-radius: 3px; background: var(--archive-olive); }
.lib-scope-num { color: var(--archive-soft); font-size: 10px; }
.filter-toggle { display: flex; align-items: center; justify-content: flex-end; gap: 5px; min-height: 44px; margin: 0 0 0 auto; padding: 0; color: var(--archive-soft); background: transparent; font-size: 11px; }
.filter-toggle image, .filter-toggle uni-image { width: 17px; height: 17px; }
.filter-dot { width: 5px; height: 5px; border-radius: 50%; background: var(--archive-tomato); }
.lib-filter-row { padding: 16px 0 4px; }
.lib-filter-label { display: block; margin-bottom: 10px; color: var(--archive-soft); font-size: 12px; }
.lib-filter-chips, .lib-tag-row { display: flex; gap: 8px; }
.lib-filter-chips { flex-wrap: wrap; }
.lib-tag-scroll { margin-top: 18px; width: 100%; }
.lib-tag-row { width: max-content; }
.lib-chip { display: flex; align-items: center; justify-content: center; min-height: 38px; margin: 0; padding: 0 14px; border-radius: 8px; background: #efece4; color: var(--archive-soft); font-size: 11px; white-space: nowrap; }
.lib-chip.active { color: #fffdf5; background: var(--archive-olive); }
.lib-summary { display: flex; align-items: center; justify-content: space-between; min-height: 55px; color: var(--archive-soft); font-size: 11px; }
.lib-summary-hint { font-size: 10px; }
.lib-summary button, .lib-summary uni-button { min-height: 44px; margin: 0; padding: 8px 0 8px 10px; color: var(--archive-tomato); background: transparent; font-size: 11px; }
.lib-state { padding: 55px 15px 65px; text-align: center; }
.lib-state > image, .lib-state > uni-image { width: 42px; height: 42px; margin-bottom: 18px; }
.lib-state-title { display: block; font-size: 20px; font-weight: 600; }
.lib-state-text { display: block; max-width: 270px; margin: 10px auto 20px; color: var(--archive-soft); font-size: 13px; line-height: 1.8; }
.lib-state-action { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; margin: 0; padding: 0 20px; border-radius: 9px; color: #fff; background: var(--archive-olive); font-size: 13px; }
.lib-more { display: flex; align-items: center; justify-content: center; gap: 14px; width: 100%; min-height: 50px; margin: 4px 0 20px; border: 1px solid var(--archive-line); border-radius: 10px; background: transparent; color: var(--archive-soft); font-size: 12px; }
.lib-more image, .lib-more uni-image { width: 15px; height: 15px; }
.lib-end { padding: 15px 0 30px; color: var(--archive-soft); text-align: center; font-family: 'Songti SC',serif; font-size: 12px; }
.lib-create-entry { display: flex; align-items: center; gap: 14px; width: 100%; margin: 15px 0 0; padding: 20px 0; border-top: 1px solid var(--archive-line); border-radius: 0; background: transparent; text-align: left; }
.lib-create-entry > image, .lib-create-entry > uni-image { width: 21px; height: 21px; }
.lib-create-entry > view, .lib-create-entry > uni-view { flex: 1; }
.lib-create-entry > image:last-child, .lib-create-entry > uni-image:last-child { width: 16px; height: 16px; }
.lib-create-title { display: block; color: var(--archive-ink); font-size: 14px; font-weight: 600; }
.lib-create-copy { display: block; margin-top: 5px; color: var(--archive-soft); font-size: 11px; }
@media (min-width: 700px) { .lib-topbar { padding-top: 40px; } .lib-search { max-width: 560px; } .lib-chip { font-size: 13px; } .lib-summary { font-size: 13px; } }

</style>
