<template>
 <view ref="pageRoot" class="app-shell scrap-shell">
  <SiteHeader active="recommend" />
  <view class="scrap-container">
   <view class="cover-board">
    <view class="cover-copy">
     <view class="cover-topline"><text class="scrap-eyebrow">EVERYDAY, A LITTLE INSPIRATION</text><text class="cover-date">{{ heroDate }}</text></view>
     <text class="cover-title">今天，<text class="title-cutout">好好吃饭。</text></text>
     <text class="cover-description">打开冰箱，也打开一点生活的灵感。<text>一顿家常饭，值得认真期待。</text></text>
     <button role="button" tabindex="0" class="cover-explore scrap-link" @tap="openLibrary">翻翻今天的菜谱 <text>↗</text></button>
     <view class="cover-handwriting">不知道吃什么？往下看看 ↓</view>
    </view>
    <view class="cover-art"><CollageArtwork /><view class="cover-stamp"><text>好好生活</text><text>从这一餐开始</text></view></view>
   </view>
   <view class="decision-desk">
    <view class="ingredient-note">
     <view class="scrap-tape" /><view class="ingredient-stitch" aria-hidden="true" /><view class="desk-label"><text>冰箱里有什么？</text><image class="desk-utensil" src="/static/icons/kitchen-spatula.svg" mode="aspectFit" aria-hidden="true" /></view>
     <text class="desk-description">告诉我手边的食材，一起拼出这一餐。</text>
     <view class="ingredient-composer"><input v-model="ingredientDraft" aria-label="手边的食材" placeholder="比如：鸡蛋、番茄，还有一点豆腐…" :maxlength="300" confirm-type="send" @confirm="planFromIngredients" /><button role="button" tabindex="0" aria-label="按食材选菜" @tap="planFromIngredients"><text>找灵感</text><text>↗</text></button></view>
     <view class="ingredient-bottom"><text>也可以直接聊聊今天想吃什么</text><button role="button" tabindex="0" @tap="scrollToPlanner">按人数、时间来选 →</button></view>
    </view>
    <button role="button" tabindex="0" class="desk-card camera-note" @tap="openShot"><view class="desk-card-stitch" aria-hidden="true" /><view class="desk-card-tape camera-tape" aria-hidden="true" /><image src="/static/icons/camera.svg" mode="aspectFit" /><text class="desk-card-title">拍一张，<text>灵感就来了。</text></text><view><text>拍照识材</text><text>↗</text></view></button>
    <button role="button" tabindex="0" class="desk-card luck-note" @tap="openDinnerWheel"><view class="desk-card-stitch" aria-hidden="true" /><view class="desk-card-tape luck-tape" aria-hidden="true" /><image class="luck-utensil" src="/static/icons/kitchen-pan.svg" mode="aspectFit" aria-hidden="true" /><text class="desk-card-title">纠结的今晚，<text>交给好运。</text></text><view><text>转盘抽一道</text><text>↗</text></view></button>
   </view>
   <view v-if="aiNotice" class="ai-notice">{{ aiNotice }}</view>
   <view class="condition-section"><button role="button" tabindex="0" class="condition-toggle" :aria-expanded="plannerExpanded" @tap="togglePlanner"><view><text class="condition-pin">＋</text><text>给这一餐定个小计划</text></view><view><text>{{ form.servings }} 人 / {{ form.max_minutes }} 分钟 / {{ form.preference }}</text><text>{{ plannerExpanded ? '收起 −' : '展开 ＋' }}</text></view></button><PlannerForm v-show="plannerExpanded" :form="form" :errors="errors" :loading="loading" :status-text="statusText" :status="status" @submit="handleSubmit" @reset="reset" @validate="validateField" @choose-preference="choosePreference" /></view>
   <view v-if="hasSubmitted || status === 'loading'" id="planner-results" class="results-section">
    <view class="scrap-section-head"><view><text class="scrap-eyebrow">YOUR MEAL PLAN</text><text class="scrap-heading">为这一餐，挑好了。</text><text v-if="results.length" class="section-sub">{{ displayedResults.length }} 道菜 · {{ planSummary || matchNote || '按你的条件推荐' }}</text></view></view>
    <view v-if="results.length" class="result-tools"><button role="button" tabindex="0" v-for="tag in availableTags" :key="tag" class="filter-chip" :class="{ active: activeTag === tag }" @tap="toggleTag(tag)">{{ tag }}</button><button role="button" tabindex="0" v-if="activeTag" class="scrap-link" @tap="clearFilters">清除筛选</button></view>
    <ResultSkeleton v-if="status === 'loading'" /><EmptyState v-else-if="status === 'error'" variant="error" :message="errorMessage" @retry="handleSubmit" /><EmptyState v-else-if="!results.length" :variant="emptyVariant" :suggestions="suggestions" @retry="relaxAndRetry" @apply="applySuggestion" /><view v-else-if="filteredEmpty" class="filtered-empty"><text>这个分类暂时没有合适的菜。</text><button role="button" tabindex="0" class="scrap-link" @tap="clearFilters">清除筛选</button></view><view v-else ref="recipeList"><DishWaterfall :recipes="displayedResults" @detail="openDetail" /></view>
   </view>
   <view class="editorial-pair">
    <button role="button" tabindex="0" class="daily-page" @tap="openDailyRecipe"><view class="daily-photo"><image :src="dailyRecipe?.image || '/static/images/app/home-editorial-v1.jpg'" mode="aspectFill" :alt="dailyRecipe?.name || '今日灵感菜谱'" /><view class="daily-photo-tape" /><text class="daily-label">今日的一点偏爱</text></view><view class="daily-caption"><view><text class="scrap-eyebrow">ON THE TABLE TODAY</text><text class="daily-name">{{ dailyRecipe?.name || '今天，也要好好吃饭' }}</text><text class="daily-meta">{{ dailyRecipe?.minutes || '—' }} 分钟 · {{ dailyIngredients }}</text></view><text class="daily-arrow">↗</text></view></button>
    <view class="letter-note"><image class="letter-utensil" src="/static/icons/kitchen-whisk.svg" mode="aspectFit" aria-hidden="true" /><text class="scrap-eyebrow">A NOTE FROM YOUR KITCHEN</text><text class="letter-title">有些小问题，<text>聊一聊就好了。</text></text><text class="scrap-description">火候、做法、食材搭配，<text>把厨房里的问号，都交给这里。</text></text><button role="button" tabindex="0" class="scrap-button scrap-button-light" @tap="openQa">给厨房写封信 <text>↗</text></button><view class="letter-rule" /></view>
   </view>
   <view class="discover-section">
    <view class="scrap-section-head"><view><text class="scrap-eyebrow">THE RECIPE SCRAPBOOK</text><text class="scrap-heading">把喜欢的味道，<text>贴进生活。</text></text></view><button role="button" tabindex="0" class="scrap-link refresh-button" @tap="refreshDiscover"><image src="/static/icons/refresh.svg" mode="aspectFit" />换一页灵感</button></view>
    <scroll-view class="discovery-scroll" scroll-x :show-scrollbar="false"><view class="discovery-tabs"><button role="button" tabindex="0" v-for="tag in discoverTabs" :key="tag" class="discovery-tab" :class="{ active: discoverTag === tag }" :aria-pressed="discoverTag === tag" @tap="changeDiscover(tag)">{{ tag || '随手翻翻' }}</button></view></scroll-view>
    <DishWaterfall v-if="discoverRecipes.length" :recipes="discoverRecipes" @detail="openDetail" /><ResultSkeleton v-else />
    <button role="button" tabindex="0" class="browse-all" @tap="openLibrary"><text>还想再看看？</text><text>翻开全部 {{ recipeCount }} 道菜谱 ↗</text></button>
   </view>
   <HistoryPanel v-if="history.length" :items="history" :loading="historyLoading" @replay="replay" @view-all="openHistoryRecords" />
   <view class="scrap-footer"><text class="scrap-footer-mark">日子有滋有味。</text><text>今天吃什么 · 你的日常吃饭手帐</text><text>菜谱与营养信息供日常参考</text></view>
  </view>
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
import SiteHeader from '../../components/SiteHeader.vue'
import CollageArtwork from '../../components/CollageArtwork.vue'
import { modeLabel } from '../../utils/format.js'
import { confirmRecipeDelete } from '../../utils/confirmRecipeDelete.js'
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
	planSummary,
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
	aiOpen,
	aiUnread,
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
const ingredientDraft = ref('')
async function planFromIngredients() {
 const text = ingredientDraft.value.trim()
 openMealAi()
 if (text) { ingredientDraft.value = ''; await handleAiSend({ text }) }
}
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
const dailyRecipe = computed(() => {
 const available = recipePool.value.filter(recipe => recipe?.recipeId && recipe?.name)
 if (!available.length) return null
 const today = new Date()
 const localDay = new Date(today.getFullYear(), today.getMonth(), today.getDate())
 const dayNumber = Math.floor(localDay.getTime() / 86400000)
 return available[dayNumber % available.length]
})
const dailyIngredients = computed(() => dailyRecipe.value?.ingredients?.slice(0, 3).join(' · ') || '灵感加载中')
function changeDiscover(tag) { discoverTag.value=tag; discoverOffset.value=0 }
function refreshDiscover() { discoverOffset.value += 8 }
function togglePlanner() { plannerExpanded.value = !plannerExpanded.value }

const heroDate = new Date().toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' })

let resultMotion

// ===== AI 助手悬浮窗 =====
/** 关闭面板后的提示条文案；错误不在此展示，错误留在对话里让用户就地重说 */
const aiNotice = ref('')
let noticeTimer = null

function openAi() {
	aiOpen.value = true
	aiUnread.value = false
	// 只清掉上一次的提示条；**对话本身保留**——多轮对话的价值就在于能接着上一句说
	aiNotice.value = ''
}

function openMealAi() {
	setAiMode('meal')
	openAi()
}

async function scrollToPlanner() {
	plannerExpanded.value = true
	await nextTick()
	uni.pageScrollTo({ selector: '.planner', duration: 360 })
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
 * 注意只统计严格匹配（不含降级兜底），
 * 否则「口味改为不限」这类建议的增量会被掩盖。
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
let poolLoadingPromise = null
async function loadRecipePool() {
	if (recipePool.value.length) return recipePool.value
	if (!poolLoadingPromise) {
		poolLoadingPromise = ensureRecipePool()
			.then((pool) => {
				recipePool.value = Array.isArray(pool) ? pool : []
				return recipePool.value
			})
			.finally(() => {
				poolLoadingPromise = null
			})
	}
	return poolLoadingPromise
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
	if (aiUnread.value || aiParsing.value) openAi()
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
		uni.showToast({ title: saved ? '已收藏，可在“我的手帐”里找到' : '已取消收藏', icon: 'none' })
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

async function openDailyRecipe() {
	try {
		const pool = await loadRecipePool()
		const recipe = dailyRecipe.value || pool[0]
		if (recipe) {
			openDetail(recipe)
			return
		}
	} catch {
		// 菜谱池不可用时仍保留可达的菜谱库入口
	}
	openLibrary()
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
	recipePool.value = recipePool.value.filter((item) => item.recipeId !== recipe.recipeId)
	results.value = results.value.filter((item) => item.recipeId !== recipe.recipeId)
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

/** 首页只展示最近 3 条菜单，其余记录去手帐页的「历史菜谱记录」里查看 */
function openHistoryRecords() {
	uni.navigateTo({ url: '/pages/me/me?tab=history' })
}

function openDinnerWheel() {
	uni.navigateTo({ url: '/pages/wheel/wheel' })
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
.app-shell { color: var(--archive-ink); }
.cover-board { display: grid; grid-template-columns: 1fr .93fr; gap: 20px; position: relative; padding: 57px 0 44px; align-items: center; }
.cover-copy { position: relative; z-index: 1; }
.cover-topline { display: flex; justify-content: space-between; gap: 10px; margin-bottom: 27px; }
.cover-date { font-family: 'Courier New', monospace; font-size: 11px; color: var(--archive-soft); }
.cover-title { display: block; font-size: clamp(46px, 5.7vw, 76px); line-height: 1.3; font-weight: 900; letter-spacing: -.075em; }
.title-cutout { display: table; margin-top: 3px; padding: 0 17px 5px 9px; background: var(--archive-olive); color: #f9f3df; transform: rotate(-2deg); clip-path: polygon(0 4%, 99% 0, 100% 95%, 1% 100%); }
.cover-description { display: block; margin-top: 25px; color: var(--archive-soft); font-size: 14px; line-height: 1.9; }
.cover-description text { display: block; }
.cover-explore { margin-top: 12px; font-weight: 600; }
.cover-explore > text { font-size: 23px; }
.cover-handwriting { margin-top: 16px; font-family: 'STKaiti', 'KaiTi', serif; font-size: 16px; color: #777b66; transform: rotate(-3deg); }
.cover-art { position: relative; min-width: 0; }
.cover-art :deep(.collage-artwork) { height: 380px; }
.cover-stamp { position: absolute; right: -2px; bottom: 18px; display: flex; flex-direction: column; align-items: center; justify-content: center; width: 109px; height: 109px; border: 2px dashed var(--archive-tomato); border-radius: 50%; color: var(--archive-tomato); background: #f4efdfa8; transform: rotate(12deg); font-family: 'Songti SC', serif; font-size: 15px; font-weight: 700; }
.cover-stamp text + text { margin-top: 3px; font-size: 11px; }
.decision-desk { display: grid; grid-template-columns: 1.9fr 1fr 1fr; gap: 20px; align-items: stretch; margin: 16px 0 32px; }
.ingredient-note { position: relative; padding: 29px 27px 19px; border: 1px solid #9b87514d; background: #eadb9d; box-shadow: 0 0 0 4px #f5efdf, 0 0 0 5px #98865766, 7px 8px 0 -1px #d4c58b, 10px 12px 0 1px #252c2517; transform: rotate(-.7deg); }
.ingredient-stitch { position: absolute; top: 7px; right: 7px; bottom: 7px; left: 7px; z-index: 1; border: 1px dashed #806d3d66; pointer-events: none; }
.ingredient-note > .desk-label, .ingredient-note > .desk-description, .ingredient-note > .ingredient-composer, .ingredient-note > .ingredient-bottom { position: relative; z-index: 2; }
.desk-label { display: flex; align-items: center; justify-content: space-between; gap: 16px; font-size: 25px; font-weight: 750; letter-spacing: -.04em; }
.desk-utensil { flex: 0 0 36px; width: 36px; height: 36px; }
.desk-description { display: block; margin: 4px 0 20px; font-size: 12px; color: #68603f; }
.ingredient-composer { display: flex; min-height: 52px; border-bottom: 1px solid #81774e; background: #fff9e6; }
.ingredient-composer input { flex: 1; width: 0; height: 52px; padding: 0 12px; font-size: 12px; }
.ingredient-composer button { display: flex; align-items: center; justify-content: center; gap: 10px; padding: 10px 14px; margin: 0; border-radius: 0; color: #fffaf0; background: var(--archive-olive); font-size: 12px; }
.ingredient-bottom { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 5px; margin-top: 12px; color: #6b6549; font-size: 9px; }
.ingredient-bottom button { min-height: 30px; padding: 5px 0; margin: 0; background: transparent; font-size: 10px; color: #384b30; }
.desk-card { position: relative; display: flex; flex-direction: column; justify-content: space-between; align-items: flex-start; gap: 15px; padding: 24px; margin: 0; border: 1px solid #5b6c6640; border-radius: 0; text-align: left; box-shadow: 0 0 0 4px #f5efdf, 0 0 0 5px #68736155, 7px 8px 0 -1px #cbd4c9, 10px 12px 0 1px #252c2517; }
.desk-card-stitch { position: absolute; top: 6px; right: 6px; bottom: 6px; left: 6px; z-index: 1; border: 1px dashed #5a6d6577; pointer-events: none; }
.desk-card > image, .desk-card > text, .desk-card > view:not(.desk-card-stitch):not(.desk-card-tape) { position: relative; z-index: 2; }
.desk-card-tape { position: absolute; z-index: 3; top: -7px; right: 20px; width: 49px; height: 16px; opacity: .86; transform: rotate(7deg); pointer-events: none; background: repeating-linear-gradient(90deg, #e8cf8ab8 0 7px, #fff9e4c9 7px 14px); }
.camera-tape { right: 22px; transform: rotate(-5deg); }
.luck-tape { right: 28px; background: repeating-linear-gradient(90deg, #f1d47cbd 0 7px, #fbf3d4d1 7px 14px); }
.camera-note { background: #dce4ed; transform: rotate(1.4deg); }
.camera-note > image { width: 29px; height: 29px; }
.desk-card-title { font-family: 'Songti SC', serif; font-size: 23px; font-weight: 700; line-height: 1.45; }
.desk-card-title text { display: block; }
.desk-card > view:not(.desk-card-stitch):not(.desk-card-tape) { display: flex; align-items: center; justify-content: space-between; width: 100%; font-size: 11px; }
.desk-card > view > text:last-child { font-size: 23px; }
.luck-note { background: #d94b35; color: #fff7df; border-color: #8f362d88; transform: rotate(-1deg); }
.luck-note .desk-card-stitch { border-color: #f7e7bd99; }
.luck-utensil { flex-shrink: 0; width: 36px; height: 36px; }
.condition-section { margin-bottom: 35px; border-top: 1px dashed #a3aa92; border-bottom: 1px dashed #a3aa92; }
.condition-toggle { display: flex; align-items: center; justify-content: space-between; gap: 15px; width: 100%; padding: 14px 0; margin: 0; border-radius: 0; color: var(--archive-ink); background: transparent; font-size: 13px; }
.condition-toggle > view { display: flex; align-items: center; gap: 14px; }
.condition-toggle > view:last-child { font-size: 11px; color: var(--archive-soft); }
.condition-pin { font-size: 24px; color: var(--archive-tomato); }
.ai-notice { padding: 16px; margin: 20px 0; border-left: 3px solid var(--archive-olive); background: #e0e6d7; font-size: 13px; }
.results-section { margin: 40px 0; scroll-margin-top: 20px; }
.result-tools { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 20px; }
.filter-chip { padding: 8px 16px; margin: 0; color: var(--archive-soft); background: #f6f1e2; font-size: 12px; }
.section-sub { display: block; margin-top: 8px; font-size: 12px; color: var(--archive-soft); }
.editorial-pair { display: grid; grid-template-columns: 1.2fr .8fr; gap: 55px; align-items: center; margin: 58px 0 68px; }
.daily-page { position: relative; width: 100%; margin: 0; padding: 11px 11px 18px; background: #fffcf2; border-radius: 0; box-shadow: 4px 5px 0 #252c2517; transform: rotate(-2deg); text-align: left; }
.daily-photo { height: 240px; position: relative; }
.daily-photo > image { width: 100%; height: 100%; }
.daily-photo-tape { position: absolute; width: 80px; height: 27px; top: -21px; left: 40%; background: #a4b4978c; transform: rotate(-7deg); }
.daily-label { position: absolute; left: 12px; bottom: 13px; padding: 6px 12px; background: #fbf7e8; color: var(--archive-olive); font-size: 12px; transform: rotate(3deg); }
.daily-caption { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 17px 13px 0; }
.daily-name { display: block; margin-top: 7px; font-family: 'Songti SC', serif; font-size: 26px; font-weight: 700; color: var(--archive-ink); }
.daily-meta { display: block; margin-top: 7px; font-size: 11px; color: var(--archive-soft); }
.daily-arrow { color: var(--archive-tomato); font-size: 34px; }
.letter-note { position: relative; padding: 20px 10px 20px 0; }
.letter-utensil { position: absolute; right: 0; top: -25px; width: 72px; height: 80px; transform: rotate(12deg); }
.letter-title { display: block; margin: 24px 0 18px; font-family: 'Songti SC', serif; font-size: 34px; font-weight: 700; line-height: 1.5; letter-spacing: -.04em; }
.letter-title text, .letter-note .scrap-description text { display: block; }
.letter-note .scrap-button { margin-top: 25px; }
.letter-rule { margin-top: 28px; width: 100%; height: 8px; border-top: 1px solid var(--archive-olive); border-bottom: 1px solid var(--archive-olive); transform: rotate(-1deg); }
.discover-section { margin-top: 35px; }
.refresh-button > image { width: 15px; height: 15px; }
.discovery-scroll { margin-bottom: 27px; width: 100%; }
.discovery-tabs { display: flex; gap: 9px; width: max-content; padding: 2px 0 5px; }
.discovery-tab { min-width: 75px; min-height: 40px; padding: 9px 18px; margin: 0; border: 1px solid #bfc3ae; border-radius: 0; color: var(--archive-soft); background: transparent; font-size: 12px; }
.discovery-tab.active { color: #fff9e8; border-color: var(--archive-olive); background: var(--archive-olive); transform: rotate(-2deg); }
.browse-all { display: flex; justify-content: space-between; gap: 15px; width: 100%; padding: 21px 0; margin: 10px 0 0; border-top: 1px dashed var(--archive-line); border-bottom: 1px dashed var(--archive-line); border-radius: 0; background: transparent; color: var(--archive-soft); font-size: 13px; }
.browse-all > text:last-child { color: var(--archive-olive); font-weight: 600; }
@media (hover: hover) { .desk-card:hover { transform: translateY(-5px) rotate(0); } .daily-page:hover { transform: rotate(-.5deg); } }
@media (max-width: 1000px) { .decision-desk { gap: 15px; grid-template-columns: 1.8fr 1fr 1fr; } .desk-card { padding: 20px 17px; } .desk-card-title { font-size: 21px; } .ingredient-note { padding: 25px 20px 16px; } .ingredient-bottom > text { display: none; } .cover-art :deep(.collage-artwork) { height: 330px; } }
@media (max-width: 760px) {
 .cover-board { grid-template-columns: 1fr; padding: 30px 0 0; gap: 6px; }
 .cover-topline { margin-bottom: 21px; } .cover-topline .scrap-eyebrow { font-size: 8px; }
 .cover-title { font-size: clamp(45px, 10vw, 65px); } .cover-description { margin-top: 21px; font-size: 13px; } .cover-explore { margin-top: 8px; }
 .cover-handwriting { display: none; } .cover-art { margin: -15px 0 0 40px; } .cover-art :deep(.collage-artwork) { height: 220px; min-height: 220px; }
 .cover-stamp { width: 76px; height: 76px; right: -4px; bottom: 9px; font-size: 12px; } .cover-stamp text + text { font-size: 8px; }
 .decision-desk { grid-template-columns: 1fr 1fr; gap: 15px; margin-top: 12px; } .ingredient-note { grid-column: 1 / -1; padding: 25px 19px 15px; }
 .desk-label { font-size: 24px; } .desk-description { margin-bottom: 15px; } .ingredient-composer input { font-size: 12px; padding: 0 10px; } .ingredient-composer button { padding: 10px 11px; gap: 7px; }
 .ingredient-bottom > text { display: block; font-size: 8px; } .ingredient-bottom button { font-size: 9px; }
 .desk-card { min-height: 185px; padding: 20px 14px 15px; gap: 12px; } .desk-card-title { font-size: clamp(15px, 4.6vw, 18px); line-height: 1.5; }
 .condition-toggle { align-items: flex-start; font-size: 12px; } .condition-toggle > view { gap: 8px; } .condition-toggle > view:last-child { flex-direction: column; align-items: flex-end; font-size: 9px; gap: 2px; } .condition-pin { font-size: 20px; }
 .editorial-pair { grid-template-columns: 1fr; gap: 33px; margin: 42px 4px 40px; } .daily-photo { height: 220px; } .daily-name { font-size: 25px; }
 .letter-note { padding: 20px 14px; } .letter-title { font-size: 29px; margin-top: 20px; } .letter-utensil { right: 11px; top: 5px; width: 58px; height: 64px; }
 .discover-section .scrap-heading { max-width: none; font-size: 25px; } .discover-section .scrap-heading text { display: block; } .refresh-button { align-self: flex-end; font-size: 10px; white-space: nowrap; gap: 5px; } .refresh-button > image { width: 13px; height: 13px; }
 .discovery-tab { min-width: 65px; min-height: 38px; padding: 8px 13px; font-size: 11px; } .browse-all { font-size: 11px; }
}
</style>
