<template>
 <view class="me-shell">
  <view class="me-topbar"><text class="me-page-title">我的</text><view class="me-local"><view /><text>此设备上的厨房</text></view></view>
  <view class="me-content">
   <view class="profile-cover"><image class="profile-photo" src="/static/images/app/personal-cookbook-v1.jpg" mode="aspectFill" /><view class="profile-wash" /><view class="profile-copy"><text class="profile-title">我的厨房</text><text class="profile-subtitle">把喜欢的味道，<text class="profile-second-line">好好收藏。</text></text></view><view class="profile-avatar"><image src="/static/icons/user-round-selected.svg" mode="aspectFit" /></view></view>
   <view class="metric-band"><view class="metric-item"><text class="me-stat-value">{{ favoriteCount }}</text><text class="me-stat-label">道喜欢的菜</text></view><view class="metric-item"><text class="me-stat-value">{{ history.length }}</text><text class="me-stat-label">次用心安排</text></view><view class="profile-quote"><text>厨房很小，<text class="profile-second-line">装得下生活。</text></text></view></view>
   <view class="profile-tabs"><button role="button" tabindex="0" class="profile-tab" :class="{ active: activeTab === 'favorites' }" @tap="activeTab = 'favorites'">我的收藏<text v-if="favoriteCount">{{ favoriteCount }}</text></button><button role="button" tabindex="0" class="profile-tab" :class="{ active: activeTab === 'history' }" @tap="activeTab = 'history'">最近菜单</button></view>
   <view v-show="activeTab === 'favorites'" class="me-section"><view v-if="favoriteRecipes.length" class="section-heading"><text class="section-copy">留住每一个想吃的瞬间</text><button role="button" tabindex="0" class="section-action" @tap="openFavorites">查看全部<image src="/static/icons/chevron-right.svg" mode="aspectFit" /></button></view><DishWaterfall v-if="favoriteRecipes.length" :recipes="favoriteRecipes" @detail="activeRecipe = $event" /><view v-else class="me-empty"><view class="empty-book"><image src="/static/icons/heart.svg" mode="aspectFit" /></view><text class="empty-title">你的口味，值得被记住。</text><text class="empty-copy">在菜谱上点一下爱心，
慢慢攒一本自己的私房菜单。</text><button role="button" tabindex="0" class="empty-action" @tap="openLibrary">去发现喜欢的菜<image src="/static/icons/chevron-right.svg" mode="aspectFit" /></button></view></view>
   <view v-show="activeTab === 'history'" class="me-section history-section"><text v-if="historyLoading" class="history-state">正在翻看最近的菜单…</text><view v-else-if="!history.length" class="me-empty"><image class="history-empty-icon" src="/static/icons/book-open-muted.svg" mode="aspectFit" /><text class="empty-title">下一餐，就是新的开始。</text><text class="empty-copy">完成一次条件推荐，
这顿饭的安排就会记在这里。</text><button role="button" tabindex="0" class="empty-action" @tap="goHome">去安排一餐</button></view><view v-else class="history-list"><view v-for="item in history" :key="item.id || item.createdAt" class="history-item"><view class="history-topline"><text class="history-time">{{ formatTime(item.createdAt) }}</text><text class="history-mode">{{ modeLabel(item.mode) }}</text></view><text class="history-results">{{ resultNames(item) }}</text><view class="history-bottom"><text class="history-conditions">{{ preferenceSummary(item) }}</text><button role="button" tabindex="0" class="history-replay" @tap="replay(item)">再用这组条件<image src="/static/icons/chevron-right.svg" mode="aspectFit" /></button></view></view></view></view>
   <text class="me-footnote">收藏保存在当前设备，喜欢的味道随时翻看。</text>
  </view>
  <RecipeDetail :recipe="activeRecipe" @close="activeRecipe = null" @delete="deleteCustomRecipe" />
  <BottomTabbar active="me" />
 </view>
</template>
<script setup>
import { ref, computed, onMounted } from 'vue'
import { onBackPress } from '@dcloudio/uni-app'
import { useFavorites } from '../../composables/useFavorites.js'
import { useRecommendation } from '../../composables/useRecommendation.js'
import { ensureRecipePool } from '../../api/client.js'
import { formatTime, modeLabel } from '../../utils/format.js'
import DishWaterfall from '../../components/DishWaterfall.vue'
import RecipeDetail from '../../components/RecipeDetail.vue'
import BottomTabbar from '../../components/BottomTabbar.vue'
import { useCustomRecipes } from '../../composables/useCustomRecipes.js'

const { favoriteIds, count: favoriteCount, has: isFavorite, toggle: toggleFavorite } = useFavorites()
const { remove: removeCustomRecipe } = useCustomRecipes()
const { history, historyLoading, loadHistory, replay: replayRecommendation } = useRecommendation()
const recipes = ref([])
const activeRecipe = ref(null)
const activeTab = ref('favorites')

const favoriteRecipes = computed(() => {
	const recipeMap = new Map(recipes.value.map((recipe) => [recipe.recipeId, recipe]))
	return favoriteIds.value.map((id) => recipeMap.get(id)).filter(Boolean).slice(0, 6)
})

onMounted(async () => {
	const [pool] = await Promise.all([ensureRecipePool(), loadHistory()])
	recipes.value = pool
})

function openLibrary() {
	uni.navigateTo({ url: '/pages/library/library' })
}

function openFavorites() { uni.navigateTo({ url: '/pages/library/library?scope=fav' }) }

function deleteCustomRecipe(recipe) {
	if (!recipe?.recipeId) return
	const remove = () => {
		removeCustomRecipe(recipe.recipeId)
		if (isFavorite(recipe.recipeId)) toggleFavorite(recipe.recipeId)
		activeRecipe.value = null
		recipes.value = recipes.value.filter((item) => item.recipeId !== recipe.recipeId)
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

function preferenceSummary(item) {
	const parts = [`${item.servings} 人`, `${item.maxMinutes} 分钟`, item.preference || '不限']
	if (item.allergy) parts.push(`忌 ${item.allergy}`)
	return parts.join(' · ')
}

function resultNames(item) {
	const names = (item.recommendations || []).map((recipe) => recipe.name).filter(Boolean)
	return names.length ? names.join('、') : '当次没有匹配菜谱'
}

async function replay(item) {
	await replayRecommendation(item)
	uni.reLaunch({ url: '/pages/index/index' })
}

function goHome() { uni.reLaunch({url:'/pages/index/index'}) }
onBackPress(() => { if(activeRecipe.value) { activeRecipe.value=null; return true } return false })
</script>
<style scoped>
.me-shell { min-height: 100vh; padding-bottom: calc(105px + env(safe-area-inset-bottom)); background: var(--archive-paper); }
.me-topbar { display: flex; align-items: center; justify-content: space-between; max-width: 1160px; margin: 0 auto; padding: calc(var(--status-bar-height, 0px) + 29px) 20px 23px; }
.me-page-title { font-size: 28px; font-weight: 650; letter-spacing: -.03em; }
.me-local { display: flex; align-items: center; gap: 6px; color: var(--archive-soft); font-size: 10px; }
.me-local > view, .me-local > uni-view { width: 5px; height: 5px; border-radius: 50%; background: var(--archive-olive); }
.me-content { max-width: 1160px; margin: 0 auto; padding: 0 20px; }
.profile-cover { position: relative; height: 194px; overflow: hidden; border-radius: 14px; background: #eee7d9; }
.profile-photo { position: absolute; top: 0; right: 0; width: 76%; height: 100%; }
.profile-wash { position: absolute; inset: 0; background: linear-gradient(90deg,#eee7d9 6%,rgba(238,231,217,.96) 30%,rgba(238,231,217,.05) 100%); }
.profile-copy { position: relative; padding: 29px 23px; }
.profile-second-line { display: block; }
.profile-title { display: block; font-family: 'Songti SC','SimSun',serif; font-size: 31px; font-weight: 700; }
.profile-subtitle { display: block; margin-top: 10px; color: #625c4c; font-size: 13px; line-height: 1.85; white-space: pre-line; }
.profile-avatar { position: absolute; right: 16px; bottom: 16px; display: flex; align-items: center; justify-content: center; width: 42px; height: 42px; border-radius: 50%; background: rgba(250,248,242,.92); }
.profile-avatar image, .profile-avatar uni-image { width: 22px; height: 22px; }
.metric-band { display: flex; align-items: center; gap: 27px; padding: 25px 4px 27px; }
.metric-item { flex-shrink: 0; }
.me-stat-value { display: block; color: var(--archive-ink); font-family: Georgia,serif; font-size: 29px; line-height: 1.2; font-variant-numeric: tabular-nums; }
.me-stat-label { display: block; margin-top: 6px; color: var(--archive-soft); font-size: 10px; }
.profile-quote { margin-left: auto; padding-left: 20px; border-left: 1px solid var(--archive-line); color: var(--archive-soft); font-family: 'Songti SC','SimSun',serif; font-size: 12px; line-height: 1.8; white-space: pre-line; }
.profile-tabs { display: flex; gap: 28px; border-bottom: 1px solid var(--archive-line); }
.profile-tab { position: relative; display: flex; align-items: center; gap: 6px; min-height: 49px; margin: 0; padding: 0; border-radius: 0; color: var(--archive-soft); background: transparent; font-size: 16px; }
.profile-tab text, .profile-tab uni-text { font-size: 10px; }
.profile-tab.active { color: var(--archive-ink); font-weight: 650; }
.profile-tab.active::after { content: ''; position: absolute; right: 0; bottom: -1px; left: 0; height: 3px; top: auto; width: auto; transform: none; border-radius: 3px; background: var(--archive-olive); }
.me-section { padding-top: 17px; }
.section-heading { display: flex; align-items: center; justify-content: space-between; margin-bottom: 13px; }
.section-copy { color: var(--archive-soft); font-size: 11px; }
.section-action { display: flex; align-items: center; gap: 3px; min-height: 44px; margin: 0; padding: 0; color: var(--archive-soft); background: transparent; font-size: 11px; }
.section-action image, .section-action uni-image { width: 14px; height: 14px; }
.me-empty { padding: 30px 10px 40px; text-align: center; }
.empty-book { display: flex; align-items: center; justify-content: center; width: 60px; height: 70px; margin: 0 auto 22px; border: 1px solid #ddd3c0; border-radius: 3px 10px 10px 3px; background: #eee8dc; transform: rotate(-8deg); box-shadow: 3px 7px 16px rgba(70,55,30,.1); }
.empty-book image, .empty-book uni-image { width: 25px; height: 25px; }
.empty-title { display: block; font-family: 'Songti SC','SimSun',serif; font-size: 21px; font-weight: 600; }
.empty-copy { display: block; margin-top: 11px; color: var(--archive-soft); font-size: 12px; line-height: 1.9; white-space: pre-line; }
.empty-action { display: inline-flex; align-items: center; gap: 12px; min-height: 44px; margin: 22px auto 0; padding: 0 19px; border-radius: 9px; color: #fffdf5; background: var(--archive-olive); font-size: 12px; }
.empty-action image, .empty-action uni-image { width: 14px; height: 14px; filter: brightness(0) invert(1); }
.history-empty-icon { width: 36px; height: 36px; margin-bottom: 22px; }
.history-state { display: block; padding: 30px 0; color: var(--archive-soft); font-size: 13px; }
.history-item { padding: 18px 0; border-bottom: 1px solid var(--archive-line); }
.history-topline, .history-bottom { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.history-time, .history-mode { color: var(--archive-soft); font-size: 10px; }
.history-results { display: block; margin-top: 10px; color: var(--archive-ink); font-size: 15px; font-weight: 500; line-height: 1.7; }
.history-bottom { margin-top: 5px; }
.history-conditions { color: var(--archive-soft); font-size: 11px; }
.history-replay { display: flex; align-items: center; gap: 3px; min-height: 44px; margin: 0; padding: 0; color: var(--archive-olive); background: transparent; font-size: 11px; }
.history-replay image, .history-replay uni-image { width: 13px; height: 13px; }
.me-footnote { display: block; margin-top: 30px; color: var(--archive-soft); font-size: 10px; text-align: center; }
@media (min-width: 700px) { .profile-cover { max-width: 620px; height: 240px; } .profile-copy { padding: 40px; } .profile-title { font-size: 38px; } .metric-band { max-width: 620px; } .me-empty { padding-top: 50px; } }
</style>
