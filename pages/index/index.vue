<template>
 <view ref="pageRoot" class="app-shell">
  <view class="topbar" :style="topbarRightReserve ? { paddingRight: topbarRightReserve + 'px' } : null">
   <view class="brand"><view class="brand-mark"><text>食</text></view><view class="brand-copy"><text class="brand-name">今天吃什么</text><text class="brand-note">家常菜，先从今天开始</text></view></view>
   <button role="button" tabindex="0" class="topbar-library" aria-label="搜索菜谱" @tap="openLibrary"><image class="ui-icon" src="/static/icons/search.svg" mode="aspectFit" /><text>找菜</text></button>
  </view>
  <view class="page-wrap">
   <view class="hero">
    <view class="hero-intro"><view><text class="hero-title">先看看冰箱，<text class="hero-em">今晚吃什么。</text></text><text class="hero-lede">把手边的食材，变成一顿热饭。</text></view><text class="hero-date">{{ heroDate }}</text></view>
    <view class="hero-visual">
     <image class="hero-food" src="/static/images/app/home-editorial-v1.jpg" mode="aspectFill" alt="暖色餐桌上的家常番茄炒蛋与新鲜食材" />
     <view class="hero-shade" />
     <view class="hero-note hero-note-left"><text class="hero-note-kicker">今日食材</text><text class="hero-note-value">番茄 · 鸡蛋 · 葱</text></view>
     <view class="hero-caption"><view><text class="hero-photo-kicker">一盘家常菜</text><text class="hero-photo-title">番茄炒蛋，<text class="hero-caption-second">先从一件小事开始。</text></text></view><button role="button" tabindex="0" class="hero-photo-action" aria-label="按手边食材选菜" @tap="openMealAi"><image src="/static/icons/chevron-right.svg" mode="aspectFit" /></button></view>
    </view>
    <view class="hero-actions">
     <button role="button" tabindex="0" class="hero-primary" @tap="openMealAi"><image class="ui-icon" src="/static/icons/sparkles-selected.svg" mode="aspectFit" /><view><text class="action-title">说说手边有什么</text><text class="action-sub">按食材和时间挑一顿</text></view><image class="action-arrow" src="/static/icons/chevron-right.svg" mode="aspectFit" /></button>
     <button role="button" tabindex="0" class="hero-secondary" @tap="openShot"><image class="ui-icon" src="/static/icons/camera.svg" mode="aspectFit" /><text>拍照识材</text></button>
    </view>
   </view>
   <view v-if="aiNotice" class="ai-notice"><text>{{ aiNotice }}</text></view>
   <view class="condition-section">
    <button role="button" tabindex="0" class="condition-toggle" :aria-expanded="plannerExpanded" @tap="togglePlanner"><view class="condition-label"><image src="/static/icons/sliders.svg" mode="aspectFit" /><text>这顿想怎么吃</text></view><view class="condition-summary"><text>{{ form.servings }} 人 · {{ form.max_minutes }} 分钟 · {{ form.preference }}</text><image :class="{ expanded: plannerExpanded }" src="/static/icons/chevron-right.svg" mode="aspectFit" /></view></button>
    <PlannerForm v-show="plannerExpanded" :form="form" :errors="errors" :loading="loading" :status-text="statusText" :status="status" @submit="handleSubmit" @reset="reset" @validate="validateField" @choose-preference="choosePreference" />
   </view>
   <view v-if="hasSubmitted || status === 'loading'" id="planner-results" class="results-section">
    <view class="section-heading"><view><text class="section-title">为这顿饭挑好了</text><text v-if="results.length" class="section-sub">{{ displayedResults.length }} 道菜 · {{ matchNote || '按你的条件推荐' }}</text></view></view>
    <view v-if="results.length" class="result-tools"><button role="button" tabindex="0" v-for="tag in availableTags" :key="tag" class="filter-chip" :class="{ active: activeTag === tag }" @tap="toggleTag(tag)">{{ tag }}</button><button role="button" tabindex="0" v-if="activeTag" class="text-button" @tap="clearFilters">清除</button></view>
    <ResultSkeleton v-if="status === 'loading'" />
    <EmptyState v-else-if="status === 'error'" variant="error" :message="errorMessage" @retry="handleSubmit" />
    <EmptyState v-else-if="!results.length" :variant="emptyVariant" :suggestions="suggestions" @retry="relaxAndRetry" @apply="applySuggestion" />
    <view v-else-if="filteredEmpty" class="filtered-empty"><text>这个分类暂时没有合适的菜。</text><button role="button" tabindex="0" class="text-button" @tap="clearFilters">清除筛选</button></view>
    <view v-else ref="recipeList" class="recipe-list"><DishWaterfall :recipes="displayedResults" @detail="openDetail" /></view>
   </view>
   <view class="discover-section">
    <view class="section-heading"><view><text class="section-title">先从一道家常菜开始</text><text class="section-sub">按口味、时间和手边食材慢慢挑。</text></view><button role="button" tabindex="0" class="refresh-button" @tap="refreshDiscover"><image src="/static/icons/refresh.svg" mode="aspectFit" /><text>换一批</text></button></view>
    <scroll-view class="discovery-scroll" scroll-x :show-scrollbar="false"><view class="discovery-tabs"><button role="button" tabindex="0" v-for="tag in discoverTabs" :key="tag" class="discovery-tab" :class="{ active: discoverTag === tag }" :aria-pressed="discoverTag === tag" @tap="changeDiscover(tag)">{{ tag || '为你精选' }}</button></view></scroll-view>
    <DishWaterfall v-if="discoverRecipes.length" :recipes="discoverRecipes" @detail="openDetail" />
    <ResultSkeleton v-else />
    <button role="button" tabindex="0" class="browse-all" @tap="openLibrary"><text>去菜谱库，发现更多好味道</text><view><text>{{ recipeCount }} 道家常菜</text><image src="/static/icons/chevron-right.svg" mode="aspectFit" /></view></button>
   </view>
   <HistoryPanel v-if="history.length" :items="history" :loading="historyLoading" @replay="replay" />
   <view class="kitchen-note" @tap="openQa"><image src="/static/icons/message-circle-more.svg" mode="aspectFit" /><view><text class="note-title">厨房里的小问题，都有人回答。</text><text class="note-copy">做法、火候、食材搭配，来问一问。</text></view><image class="note-arrow" src="/static/icons/chevron-right.svg" mode="aspectFit" /></view>
  </view>
  <view class="footer"><text>好好吃饭，就是好好爱自己。</text><text class="footer-fine">菜谱与营养信息供日常参考</text></view>
  <RecipeDetail :recipe="activeRecipe" @close="closeDetail" @delete="deleteCustomRecipe" />
  <AiAssistant :visible="aiOpen" :parsing="aiParsing" :messages="aiMessages" :mode="aiMode" :can-swap="aiCanSwap" :saved-ids="favoriteIds" @open="openAi" @close="closeAi" @send="handleAiSend" @reset-chat="resetAiChat" @mode-change="setAiMode" @recipe="openAiRecipe" @cancel="cancelAi" @save="saveAiDish" @manual="openManual" @retry="retryAi" />
  <BottomTabbar active="recommend" />
 </view>
</template>
<script setup>
/**
 * 首页
 * 负责：页面骨架（品牌栏 / Hero / 表单 / 结果 / 历史 / 页脚）
 *       结果区的标签筛选、空状态建议、以及把结果滚动到可视区。
 */
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { onShow, onBackPress } from '@dcloudio/uni-app'
import { useRecommendation } from '../../composables/useRecommendation.js'
import PlannerForm from '../../components/PlannerForm.vue'
import DishWaterfall from '../../components/DishWaterfall.vue'
import RecipeDetail from '../../components/RecipeDetail.vue'
import HistoryPanel from '../../components/HistoryPanel.vue'
import ResultSkeleton from '../../components/ResultSkeleton.vue'
import EmptyState from '../../components/EmptyState.vue'
import AiAssistant from '../../components/AiAssistant.vue'
import BottomTabbar from '../../components/BottomTabbar.vue'
import { modeLabel } from '../../utils/format.js'
import { countStrictMatches } from '../../api/ruleEngine.js'
import { ensureRecipePool } from '../../api/client.js'
import { useCustomRecipes } from '../../composables/useCustomRecipes.js'
import { useFavorites } from '../../composables/useFavorites.js'
// #ifdef H5
import { gsap } from 'gsap'
import { Flip } from 'gsap/Flip'
gsap.registerPlugin(Flip)
// #endif

const {
	form,
	errors,
	results,
	history,
	loading,
	historyLoading,
	status,
	errorMessage,
	usedMode,
	hasSubmitted,
	statusText,
	aiParsing,
	aiMessage,
	aiError,
	aiMessages,
	aiMode,
	aiCanSwap,
	restoreNotice,
	setAiMode,
	submit,
	sendAiMessage,
	resetAiChat,
	cancelAi,
	retryAi,
	loadHistory,
	replay,
	reset,
	validateField,
	choosePreference
} = useRecommendation()
const { remove: removeCustomRecipe } = useCustomRecipes()
const { favoriteIds, has: isFavorite, toggle: toggleFavorite } = useFavorites()

/** 当前打开详情的菜谱 */
const activeRecipe = ref(null)
const pageRoot = ref(null)
const plannerExpanded = ref(false)
const discoverTag = ref('')
const discoverOffset = ref(0)
const discoverTabs = ['', '快捷', '下饭', '素食', '高蛋白']
const discoverPool = computed(() => {
 const lead = ['番茄炒蛋', '可乐鸡翅', '蒜蓉西兰花', '香菇滑鸡', '麻婆豆腐', '番茄炖牛腩', '红烧肉', '糖醋排骨']
 const list = [...recipePool.value].sort((a,b) => {
  const rank = n => lead.indexOf(n) < 0 ? 1000 : lead.indexOf(n)
  return rank(a.name)-rank(b.name)
 })
 return discoverTag.value ? list.filter(r => (r.tags || []).includes(discoverTag.value)) : list
})
const discoverRecipes = computed(() => {
 const list=discoverPool.value
 if(!list.length) return []
 return Array.from({length:Math.min(8,list.length)}, (_,i)=>list[(discoverOffset.value+i)%list.length])
})
function changeDiscover(tag) { discoverTag.value=tag; discoverOffset.value=0 }
function refreshDiscover() { discoverOffset.value += 8 }
function togglePlanner() { plannerExpanded.value = !plannerExpanded.value }

const heroDate = new Date().toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' })

/**
 * 品牌栏右侧避让宽度。
 *
 * pages.json 设了 `navigationStyle: "custom"`——因为原生导航栏与页面自带的品牌栏内容重复
 * （H5 下会同时出现「今天吃什么」导航栏和「eat well / 今天吃什么」品牌栏）。
 * 关掉原生导航栏后页面会顶到屏幕最上方：竖向由 CSS 的 `var(--status-bar-height)` 兜住，
 * 但小程序右上角的胶囊按钮是浮层、不占文档流，只能按它的实际位置算一个右内边距。
 * H5 / App 端没有胶囊，保持 0。
 */
const topbarRightReserve = ref(0)
// #ifndef H5
onMounted(() => {
	const rect =
		typeof uni.getMenuButtonBoundingClientRect === 'function'
			? uni.getMenuButtonBoundingClientRect()
			: null
	if (rect && rect.width) {
		const { windowWidth } = uni.getSystemInfoSync()
		topbarRightReserve.value = Math.max(0, windowWidth - rect.left + 8)
	}
})
// #endif

let resultMotion

// ===== AI 助手悬浮窗 =====
/** 悬浮窗是否展开（可见性由页面持有） */
const aiOpen = ref(false)
/** 关闭面板后的提示条文案；错误不在此展示，错误留在对话里让用户就地重说 */
const aiNotice = ref('')
let noticeTimer = null

function openAi() {
	aiOpen.value = true
	// 只清掉上一次的提示条；**对话本身保留**——多轮对话的价值就在于能接着上一句说
	aiNotice.value = ''
}

function openMealAi() {
	setAiMode('meal')
	openAi()
}

function scrollToPlanner() {
	plannerExpanded.value = true
	uni.pageScrollTo({ selector: '.planner', duration: 360 })
}

function chooseQuickPreference(preference) {
	choosePreference(preference)
	scrollToPlanner()
}

function closeAi() {
	aiOpen.value = false
	// 对话流里解析成功不再自动收起面板，所以「理解结果」改在用户主动关闭时展示：
	// 这一刻用户回到表单，正是想确认「到底填了什么」的时候。
	if (aiMode.value === 'conditions' && aiMessage.value && !aiError.value) { plannerExpanded.value = true; showAiNotice(aiMessage.value) }
}

/** 把提示条滚到可视区。
 *
 * H5 端 `uni.pageScrollTo` 会**忽略 `offsetTop`**（实测 -40 / -16 / 0 / 16 四种取值 scrollY 完全一致），
 * 所以 H5 自己按文档位置滚，好在提示条上方留出与页面左右边距同量级的呼吸空间
 * （页面已设 navigationStyle: custom，没有导航栏兜底，不加偏移会贴到屏幕最顶边）；
 * 其他端用 `offsetTop` 负值达到同样效果。
 */
function scrollToNotice() {
	// #ifdef H5
	const el = document.querySelector('.ai-notice')
	if (el) {
		const reduce =
			typeof window.matchMedia === 'function' &&
			window.matchMedia('(prefers-reduced-motion: reduce)').matches
		window.scrollTo({
			top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - 16),
			behavior: reduce ? 'auto' : 'smooth'
		})
		return
	}
	// #endif
	uni.pageScrollTo({
		selector: '.ai-notice',
		offsetTop: -16,
		duration: 260,
		fail: () => uni.pageScrollTo({ selector: '.planner', duration: 260 })
	})
}

/**
 * 展示「我理解的是…」提示条：挂在表单上方 + 滚到可视区，9 秒后自动消失。
 *
 * 滚动目标是提示条而不是 `.planner`：提示条在表单上方，滚到表单会把提示条顶出可视区，
 * 用户就看不到「AI 到底填了什么」，只看到表单莫名其妙变了。
 */
function showAiNotice(text) {
	aiNotice.value = text
	if (noticeTimer) clearTimeout(noticeTimer)
	noticeTimer = setTimeout(() => {
		aiNotice.value = ''
	}, 9000)
	// 提示条此刻刚由 v-if 渲染出来，等一次 DOM 更新再滚
	nextTick(scrollToNotice)
}

// ===== 结果区标签筛选 =====
const activeTag = ref('')
const recipeList = ref(null)
let filterAnimating = false

/** 当前结果中出现过的全部标签 */
const availableTags = computed(() => {
	const set = new Set()
	results.value.forEach((r) => (r.tags || []).forEach((t) => set.add(t)))
	return Array.from(set)
})

/** 应用标签筛选后的列表 */
const displayedResults = computed(() => {
	if (!activeTag.value) return results.value
	return results.value.filter((r) => (r.tags || []).includes(activeTag.value))
})

/** 筛选后为空但原本有结果时，提示用户 */
const filteredEmpty = computed(
	() => results.value.length > 0 && displayedResults.value.length === 0
)

function recipeListElement() {
	const node = recipeList.value
	return node && (node.$el || node)
}

function setActiveTag(tag) {
	const nextTag = activeTag.value === tag ? '' : tag
	// #ifdef H5
	const root = recipeListElement()
	const cards = root ? root.querySelectorAll('.dish-card') : []
	const state = cards.length ? Flip.getState(cards) : null
	filterAnimating = Boolean(state)
	activeTag.value = nextTag
	if (state) {
		nextTick(() => {
			Flip.from(state, {
				duration: 0.42,
				ease: 'power2.inOut',
				nested: true,
				scale: false,
				absolute: false,
				clearProps: 'transform'
			})
		})
	}
	// #endif
	// #ifndef H5
	activeTag.value = nextTag
	// #endif
}

function toggleTag(tag) {
	setActiveTag(tag)
}
function clearFilters() {
	if (activeTag.value) setActiveTag(activeTag.value)
}

// ===== 空状态的可操作建议 =====
/**
 * 依次尝试放宽单个条件，统计各方案能严格命中多少条，
 * 只保留有命中的方案，按命中数降序，最多 3 条。
 *
 * 注意用 countStrictMatches 而非 recommendByRules：
 * 后者带降级兜底（软条件无命中时会放开口味），
 * 会让「口味改为不限」这类建议的增量被掩盖。
 */
const recipePool = ref([])

const suggestions = computed(() => {
	if (status.value !== 'empty' || !hasSubmitted.value) return []

	const base = {
		servings: Number(form.servings),
		max_minutes: Number(form.max_minutes),
		preference: form.preference,
		allergy: form.allergy
	}
	const pool = recipePool.value
	if (!pool.length) return []

	const candidates = []

	// 放宽用时到 60 分钟
	if (base.max_minutes < 60) {
		const count = countStrictMatches(pool, { ...base, max_minutes: 60 })
		if (count) {
			candidates.push({ label: '把用时放宽到 60 分钟', count, patch: { max_minutes: 60 } })
		}
	}

	// 口味改为不限
	if (base.preference !== '不限') {
		const count = countStrictMatches(pool, { ...base, preference: '不限' })
		if (count) {
			candidates.push({ label: '口味改为「不限」', count, patch: { preference: '不限' } })
		}
	}

	// 去掉忌口
	if (base.allergy) {
		const count = countStrictMatches(pool, { ...base, allergy: '' })
		if (count) {
			candidates.push({ label: `去掉忌口「${base.allergy}」`, count, patch: { allergy: '' } })
		}
	}

	// 用时过紧时，同时放宽用时+口味往往才是真正可行的方案
	if (base.max_minutes < 60 && base.preference !== '不限') {
		const count = countStrictMatches(pool, { ...base, max_minutes: 60, preference: '不限' })
		if (count) {
			const already = candidates.some((c) => c.count === count)
			if (!already) {
				candidates.push({
					label: '用时放宽到 60 分钟 + 口味不限',
					count,
					patch: { max_minutes: 60, preference: '不限' }
				})
			}
		}
	}

	return candidates.sort((a, b) => b.count - a.count).slice(0, 3)
})

/**
 * 菜谱池缓存（供建议计算与 Hero 数字用），首次需要时加载。
 * 加载顺序：uniCloud 云库 → 本地种子。
 * 之所以需要本地兜底：云库不可达时若不回退，
 * 建议列表会静默退化为无效的「放宽条件重新推荐」按钮。
 */
let poolLoading = false
async function loadRecipePool() {
	if (recipePool.value.length || poolLoading) return
	poolLoading = true
	try {
		recipePool.value = await ensureRecipePool()
	} finally {
		poolLoading = false
	}
}

/** Hero 展示的菜谱总数，未加载完成时显示占位 */
const recipeCount = computed(() =>
	recipePool.value.length ? String(recipePool.value.length) : '—'
)


/** 结果口径提示：仅在放宽口味条件后给出，精确命中时不展示内部模式名 */
const matchNote = computed(() => modeLabel(usedMode.value))

/** 空状态形态：未搜索 / 搜索后无结果 */
const emptyVariant = computed(() => (hasSubmitted.value ? 'empty' : 'idle'))

// #ifdef H5
/**
 * GSAP 作用域元素。
 *
 * uni-app H5 会把 `<view>` 编译成组件（产物里是 `_component_v_uni_view`），
 * 所以 `<view ref="pageRoot">` 拿到的 `pageRoot.value` 是**组件实例**而不是 DOM 元素。
 * 直接把实例当 scope 传给 gsap，会让 `gsap.utils.selector()` 打
 * 「Invalid scope」警告并静默退化成 document 作用域——那样 `.recipe-card` 之类的
 * 选择器就管不住范围了。这里统一取组件实例的根元素。
 */
function gsapScope() {
	const node = pageRoot.value
	if (!node) return null
	return node.$el || node
}
// #endif

onMounted(() => {
	loadRecipePool()
	loadHistory()
	// 刷新/重进页面时，如果上次任务没有跑到结束，明确提示不会恢复
	if (restoreNotice?.value) showAiNotice(restoreNotice.value)
})

onBeforeUnmount(() => {
	if (noticeTimer) clearTimeout(noticeTimer)
	// #ifdef H5
	resultMotion?.revert()
	// #endif
})

// uni-app 页面级生命周期：从后台回前台时刷新历史
onShow(() => {
	loadHistory()
})

/** 应用某条放宽建议并重新推荐 */
async function applySuggestion(patch) {
	Object.assign(form, patch)
	await handleSubmit()
}

/**
 * 发一条消息给 AI（文字 / 照片）。
 *
 * 对话流里**不自动收起面板**：用户随时可以接着说「再快一点」。
 * 失败也不阻断流程——错误作为一条 AI 回话留在对话里，用户就地重说即可。
 */
async function handleAiSend(payload) {
	await sendAiMessage(payload || {})
}

let detailFromAi = false
function openAiRecipe(recipe) {
	aiOpen.value = false
	activeRecipe.value = recipe
	detailFromAi = true
}

/** 收藏 AI 结果里的菜：同一份本地收藏，菜谱库与详情页会同步显示 */
function saveAiDish(dish) {
	if (!dish?.recipeId) return
	const saved = toggleFavorite(dish.recipeId)
	if (typeof uni.showToast === 'function') {
		uni.showToast({ title: saved ? '已收藏，可在“我的”里找到' : '已取消收藏', icon: 'none' })
	}
}

/** AI 不可用或结果不满意时转人工：收起面板，去菜谱库自己挑 */
function openManual() {
	aiOpen.value = false
	openLibrary()
}

function openDetail(recipe) {
	detailFromAi = false
	activeRecipe.value = recipe
}

function closeDetail() {
	activeRecipe.value = null
	if (detailFromAi) aiOpen.value = true
	detailFromAi = false
}

onBackPress(() => {
	if (activeRecipe.value) { closeDetail(); return true }
	if (aiOpen.value) { closeAi(); return true }
	return false
})

function deleteCustomRecipe(recipe) {
	if (!recipe?.recipeId) return
	const remove = () => {
		removeCustomRecipe(recipe.recipeId)
		if (isFavorite(recipe.recipeId)) toggleFavorite(recipe.recipeId)
		activeRecipe.value = null
		recipePool.value = recipePool.value.filter((item) => item.recipeId !== recipe.recipeId)
		results.value = results.value.filter((item) => item.recipeId !== recipe.recipeId)
	}
	if (typeof uni.showModal !== 'function') return remove()
	uni.showModal({
		title: '删除这道自制菜？',
		content: '删除后不会影响内置菜谱。',
		confirmText: '删除',
		confirmColor: '#b8422e',
		success: ({ confirm }) => confirm && remove()
	})
}

/** 打开知识问答页 */
function openShot() { uni.navigateTo({ url: '/pages/shot/shot' }) }

function openQa() {
	uni.navigateTo({ url: '/pages/qa/qa' })
}

/** 打开菜谱库：把「只能被推荐 3 道」变成「可以自己翻」 */
function openLibrary() {
	uni.navigateTo({ url: '/pages/library/library' })
}

function openMe() {
	uni.navigateTo({ url: '/pages/me/me' })
}

function scrollToTop() {
	uni.pageScrollTo({ scrollTop: 0, duration: 320 })
}

function scrollToHistory() {
	uni.pageScrollTo({ selector: '.history-panel', duration: 320 })
}

/** 提交后滚动到结果区，让用户立刻看到反馈 */
async function handleSubmit() {
	activeTag.value = ''
	await submit()
	if (status.value === 'success' || status.value === 'empty') {
		await nextTick()
		uni.pageScrollTo({ selector: '.results-section', duration: 260 })
	}
}

/** 空状态里的通用「放宽条件」：用时 +30 分钟、口味不限 */
async function relaxAndRetry() {
	form.max_minutes = Math.min(60, Number(form.max_minutes) + 30)
	form.preference = '不限'
	await handleSubmit()
}

watch(status, (value) => {
	if (value === 'empty') loadRecipePool()
})

// #ifdef H5
// Results arrive asynchronously; animate only after Vue renders the new cards.
watch(displayedResults, (items) => {
	if (filterAnimating) {
		filterAnimating = false
		return
	}
	resultMotion?.revert()
	const scopeEl = gsapScope()
	if (!items.length || !scopeEl) return
	resultMotion = gsap.matchMedia()
	resultMotion.add('(prefers-reduced-motion: no-preference)', () => {
		gsap.from('.dish-card', {
			y: 20, autoAlpha: 0, duration: 0.5, stagger: 0.09,
			ease: 'power3.out', clearProps: 'transform,opacity,visibility'
		})
	}, scopeEl)
}, { flush: 'post' })
// #endif
</script>
<style scoped>
.app-shell { min-height: 100vh; padding-bottom: calc(100px + env(safe-area-inset-bottom)); color: var(--archive-ink); background: var(--archive-paper); }
.topbar { display: flex; align-items: center; justify-content: space-between; max-width: 1160px; min-height: 64px; margin: 0 auto; padding: calc(var(--status-bar-height, 0px) + 12px) 22px 10px; }
.brand { display: flex; align-items: center; gap: 10px; }
.brand-mark { display: flex; align-items: center; justify-content: center; width: 31px; height: 34px; border-radius: 9px 9px 9px 2px; color: #fffdf5; background: var(--archive-olive); font-family: 'STKaiti', 'KaiTi', serif; font-size: 23px; }
.brand-copy { display: flex; flex-direction: column; gap: 1px; }
.brand-name { color: var(--archive-ink); font-size: 17px; font-weight: 650; letter-spacing: -.03em; }
.brand-note { color: var(--archive-soft); font-size: 9px; letter-spacing: .02em; }
.topbar-library { display: flex; align-items: center; justify-content: center; gap: 5px; min-width: 48px; height: 44px; margin: 0 -6px 0 0; padding: 8px 4px; border-radius: 10px; color: var(--archive-olive); background: transparent; font-size: 11px; }
.ui-icon { width: 22px; height: 22px; flex-shrink: 0; }
.page-wrap { max-width: 1160px; margin: 0 auto; padding: 0 20px 0; }
.hero-intro { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; padding: 5px 0 18px; }
.hero-title { display: block; max-width: 320px; font-family: 'Songti SC', 'SimSun', serif; font-size: 29px; font-weight: 700; line-height: 1.45; letter-spacing: -.03em; }
.hero-caption-second { display: block; }
.hero-em { color: var(--archive-tomato); }
.hero-lede { display: block; margin-top: 6px; color: var(--archive-soft); font-size: 12px; line-height: 1.7; }
.hero-date { margin-bottom: 3px; color: var(--archive-soft); font-family: Georgia, serif; font-size: 13px; }
.hero-visual { position: relative; height: 270px; overflow: hidden; border-radius: 15px; background: #e9dfce; box-shadow: var(--archive-shadow); }
.hero-food { display: block; width: 100%; height: 100%; }
.hero-shade { position: absolute; inset: 0; background: rgba(35, 29, 17, .2); }
.hero-caption { position: absolute; right: 18px; bottom: 18px; left: 20px; display: flex; align-items: flex-end; justify-content: space-between; gap: 14px; }
.hero-photo-kicker { display: block; margin-bottom: 4px; color: rgba(255,253,245,.78); font-size: 10px; letter-spacing: .08em; }
.hero-photo-title { color: #fffdf5; font-family: 'Songti SC', 'SimSun', serif; font-size: 23px; font-weight: 600; line-height: 1.45; white-space: pre-line; text-shadow: 0 2px 12px rgba(20, 16, 10, .32); }
.hero-photo-action { display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; margin: 0; padding: 12px; border-radius: 50%; background: #fffdf5; box-shadow: 0 8px 16px rgba(25, 24, 20, .14); }
.hero-photo-action image, .hero-photo-action uni-image { width: 20px; height: 20px; }
.hero-note { position: absolute; top: 16px; display: flex; flex-direction: column; gap: 2px; padding: 9px 11px; border: 1px solid rgba(255,255,255,.55); border-radius: 10px; color: #fffdf5; background: rgba(38, 34, 26, .22); backdrop-filter: blur(8px); }
.hero-note-left { left: 16px; }
.hero-note-kicker { font-size: 9px; letter-spacing: .08em; opacity: .8; }
.hero-note-value { font-size: 11px; font-weight: 600; }
.hero-actions { display: flex; gap: 11px; margin-top: 13px; }
.hero-primary, .hero-secondary { display: flex; align-items: center; gap: 11px; min-height: 69px; margin: 0; padding: 12px 15px; border-radius: 12px; text-align: left; }
.hero-primary { flex: 1; min-width: 0; color: var(--archive-ink); background: #e8ece0; }
.hero-primary > .ui-icon { filter: grayscale(1); }
.hero-secondary { justify-content: center; flex-direction: column; gap: 5px; min-width: 92px; color: var(--archive-ink); background: #f0ece4; font-size: 11px; }
.action-title, .action-sub { display: block; }
.action-title { font-size: 14px; font-weight: 600; }
.action-sub { margin-top: 4px; color: var(--archive-soft); font-size: 10px; }
.action-arrow { width: 17px; height: 17px; margin-left: auto; flex-shrink: 0; }
.condition-section { margin-top: 22px; border-top: 1px solid var(--archive-line); border-bottom: 1px solid var(--archive-line); }
.condition-toggle { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; min-height: 59px; margin: 0; padding: 10px 0; border-radius: 0; background: transparent; }
.condition-label, .condition-summary { display: flex; align-items: center; gap: 7px; }
.condition-label { font-size: 12px; font-weight: 600; }
.condition-label image, .condition-label uni-image { width: 19px; height: 19px; }
.condition-summary { color: var(--archive-soft); font-size: 10px; }
.condition-summary image, .condition-summary uni-image { width: 15px; height: 15px; transition: transform .25s; }
.condition-summary image.expanded, .condition-summary uni-image.expanded { transform: rotate(90deg); }
.ai-notice { margin-top: 14px; padding: 12px; border-radius: 8px; color: var(--archive-olive); background: var(--archive-olive-soft); font-size: 13px; }
.results-section, .discover-section { margin-top: 34px; scroll-margin-top: 20px; }
.section-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 16px; }
.section-title { display: block; font-size: 22px; font-weight: 650; letter-spacing: -.03em; }
.section-sub { display: block; margin-top: 6px; color: var(--archive-soft); font-size: 11px; }
.refresh-button { display: flex; align-items: center; gap: 5px; min-width: 60px; min-height: 44px; margin: 0; padding: 0; color: var(--archive-soft); background: transparent; font-size: 11px; }
.refresh-button image, .refresh-button uni-image { width: 14px; height: 14px; }
.discovery-scroll { width: 100%; margin: -1px 0 19px; }
.discovery-tabs { display: flex; gap: 8px; width: max-content; }
.discovery-tab { display: flex; align-items: center; justify-content: center; min-height: 38px; margin: 0; padding: 0 15px; border: 1px solid transparent; border-radius: 8px; color: var(--archive-soft); background: #efece4; font-size: 11px; white-space: nowrap; }
.discovery-tab.active { color: #fffdf5; background: var(--archive-olive); }
.result-tools { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 16px; }
.filter-chip { min-height: 36px; margin: 0; padding: 7px 12px; border-radius: 7px; color: var(--archive-soft); background: #efece4; font-size: 12px; }
.filter-chip.active { color: #fff; background: var(--archive-olive); }
.text-button { min-height: 40px; margin: 0; padding: 8px 12px; color: var(--archive-tomato); background: transparent; font-size: 12px; }
.filtered-empty { padding: 24px; color: var(--archive-soft); font-size: 14px; text-align: center; }
.browse-all { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; min-height: 58px; margin: 3px 0 0; padding: 14px 0; border-radius: 0; border-top: 1px solid var(--archive-line); border-bottom: 1px solid var(--archive-line); background: transparent; color: var(--archive-ink); font-size: 12px; }
.browse-all > view, .browse-all > uni-view { display: flex; align-items: center; gap: 5px; color: var(--archive-soft); font-size: 10px; }
.browse-all image, .browse-all uni-image { width: 14px; height: 14px; }
.kitchen-note { display: flex; align-items: center; gap: 12px; margin-top: 26px; padding: 20px 0; }
.kitchen-note > image, .kitchen-note > uni-image { width: 26px; height: 26px; }
.kitchen-note > view, .kitchen-note > uni-view { flex: 1; }
.note-title, .note-copy { display: block; }
.note-title { font-size: 13px; font-weight: 600; }
.note-copy { margin-top: 5px; color: var(--archive-soft); font-size: 11px; }
.kitchen-note .note-arrow { width: 17px; height: 17px; }
.footer { margin-top: 30px; text-align: center; color: var(--archive-soft); font-family: 'Songti SC', 'SimSun', serif; font-size: 13px; }
.footer text, .footer uni-text { display: block; }
.footer .footer-fine { margin-top: 8px; font-family: inherit; font-size: 10px; opacity: .8; }
@keyframes hero-arrive { from { clip-path: inset(0 0 8% 0 round 15px); transform: translateY(8px); } to { clip-path: inset(0 0 0 0 round 15px); transform: translateY(0); } }
@media (prefers-reduced-motion: no-preference) { .hero-visual { animation: hero-arrive .8s cubic-bezier(.16,1,.3,1) both; } }
@media (min-width: 700px) { .topbar { padding-top: 20px; } .page-wrap { padding-top: 15px; } .hero { position: relative; display: grid; grid-template-columns: .8fr 1.2fr; column-gap: 40px; align-items: center; } .hero-intro { padding: 20px 0; } .hero-title { max-width: 330px; font-size: 42px; line-height: 1.45; } .hero-em { display: block; } .hero-lede { margin-top: 17px; font-size: 14px; } .hero-date { display: none; } .hero-visual { grid-column: 2; grid-row: 1 / 3; height: 382px; } .hero-actions { align-self: start; margin-top: 0; } .condition-section { margin-top: 30px; } .condition-summary, .condition-label { font-size: 14px; } .section-title { font-size: 27px; } .section-sub { font-size: 13px; } .discovery-tab { min-height: 42px; font-size: 13px; } .browse-all { font-size: 15px; } }
@media (max-width: 699px) { .hero { display: flex; flex-direction: column; } .hero-visual { order: 1; width: 100%; } .hero-intro { order: 2; width: 100%; padding: 20px 0 15px; } .hero-title { max-width: 100%; font-size: 28px; } .hero-em { display: block; } .hero-actions { order: 3; width: 100%; margin-top: 0; } }
@media (max-width: 350px) { .page-wrap { padding-right: 16px; padding-left: 16px; } .hero-title { font-size: 23px; } .hero-date { display: none; } .hero-visual { height: 236px; } .hero-primary { padding: 10px; gap: 8px; } .hero-secondary { min-width: 75px; padding: 10px; } .action-sub { font-size: 9px; } .condition-summary { font-size: 9px; } .discovery-tab { padding-right: 12px; padding-left: 12px; } }
</style>
