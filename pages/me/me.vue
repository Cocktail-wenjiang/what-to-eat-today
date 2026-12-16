<template>
 <view class="me-shell scrap-shell">
  <SiteHeader active="me" />
  <view class="me-content scrap-container">
   <view class="journal-cover">
    <view class="journal-copy"><text class="scrap-eyebrow">MY LITTLE KITCHEN JOURNAL</text><text class="scrap-title">我的口味，<text>我来收藏。</text></text><text class="scrap-description">把喜欢的味道、拿手的配方，<text>都留在这本属于你的生活手帐里。</text></text><button role="button" tabindex="0" class="scrap-button" @tap="editorOpen = true">写下一道拿手菜 <text>＋</text></button><text class="journal-local">○ 收藏与自制菜谱保存在此设备</text></view>
    <view class="journal-art"><image src="/static/images/collage/recipe-journal-collage-v2.jpg" mode="aspectFill" /><text class="journal-label">我的厨房，持续更新中。</text></view>
   </view>
   <view class="journal-workspace">
    <view class="journal-index">
     <text class="journal-index-title">这本手帐里</text>
     <button role="button" tabindex="0" class="journal-tab" :class="{ active: activeTab === 'favorites' }" @tap="activeTab = 'favorites'"><view><image src="/static/icons/heart.svg" mode="aspectFit" /><text>心动收藏</text></view><text class="journal-count">{{ favoriteCount }}</text></button>
     <button role="button" tabindex="0" class="journal-tab" :class="{ active: activeTab === 'custom' }" @tap="activeTab = 'custom'"><view><image src="/static/icons/book-open-muted.svg" mode="aspectFit" /><text>我的拿手菜</text></view><text class="journal-count">{{ customRecipes.length }}</text></button>
     <button role="button" tabindex="0" class="journal-tab" :class="{ active: activeTab === 'history' }" @tap="activeTab = 'history'"><view><image src="/static/icons/clock.svg" mode="aspectFit" /><text>最近的菜单</text></view><text class="journal-count">{{ history.length }}</text></button>
     <view class="journal-memo"><text>给自己的小提醒</text><text>认真吃饭，<text>也是在认真生活。</text></text><text>♡</text></view>
    </view>
    <view class="journal-pages"><view class="journal-page-heading"><text class="scrap-heading">{{ activeTab === 'favorites' ? '攒下每一口喜欢。' : activeTab === 'custom' ? '家的味道，有迹可循。' : '这些日子，吃得不错。' }}</text><text class="journal-bookmark">{{ activeTab === 'favorites' ? 'FAVORITES' : activeTab === 'custom' ? 'MY RECIPES' : 'RECENT MEALS' }}</text></view>
   <view v-show="activeTab === 'favorites'" class="me-section"><view v-if="favoriteRecipes.length" class="section-heading"><text class="section-copy">留住每一个想吃的瞬间</text><button role="button" tabindex="0" class="section-action" @tap="openFavorites">查看全部<image src="/static/icons/chevron-right.svg" mode="aspectFit" /></button></view><DishWaterfall v-if="favoriteRecipes.length" :recipes="favoriteRecipes" @detail="activeRecipe = $event" /><view v-else class="me-empty"><view class="empty-book"><image src="/static/icons/heart.svg" mode="aspectFit" /></view><text class="empty-title">你的口味，值得被记住。</text><text class="empty-copy">在菜谱上点一下爱心，
慢慢攒一本自己的私房菜单。</text><button role="button" tabindex="0" class="empty-action" @tap="openLibrary">去发现喜欢的菜<image src="/static/icons/chevron-right.svg" mode="aspectFit" /></button></view></view>
   <view v-show="activeTab === 'custom'" class="me-section">
    <view class="section-heading"><text class="section-copy">记录只属于你的新味道</text><button role="button" tabindex="0" class="section-action" @tap="editorOpen = true">添加菜谱<text class="add-mark">＋</text></button></view>
    <DishWaterfall v-if="customRecipes.length" :recipes="customRecipes" @detail="activeRecipe = $event" />
    <view v-else class="me-empty"><view class="empty-book"><image src="/static/icons/book-open-muted.svg" mode="aspectFit" /></view><text class="empty-title">第一道拿手菜，等你来记录。</text><text class="empty-copy">写下自己的食材搭配和做法，
照片与菜谱只保存在当前设备。</text><button role="button" tabindex="0" class="empty-action" @tap="editorOpen = true">添加我的菜谱<text>＋</text></button></view>
   </view>
   <view v-show="activeTab === 'history'" class="me-section history-section"><text v-if="historyLoading" class="history-state">正在翻看最近的菜单…</text><view v-else-if="!history.length" class="me-empty"><image class="history-empty-icon" src="/static/icons/book-open-muted.svg" mode="aspectFit" /><text class="empty-title">下一餐，就是新的开始。</text><text class="empty-copy">完成一次条件推荐，
这顿饭的安排就会记在这里。</text><button role="button" tabindex="0" class="empty-action" @tap="goHome">去安排一餐</button></view><view v-else class="history-list"><view v-for="item in history" :key="item.id || item.createdAt" class="history-item"><view class="history-topline"><text class="history-time">{{ formatTime(item.createdAt) }}</text><text class="history-mode">{{ modeLabel(item.mode) }}</text></view><text class="history-results">{{ resultNames(item) }}</text><view class="history-bottom"><text class="history-conditions">{{ preferenceSummary(item) }}</text><button role="button" tabindex="0" class="history-replay" @tap="replay(item)">再用这组条件<image src="/static/icons/chevron-right.svg" mode="aspectFit" /></button></view></view></view></view>

    </view>
   </view>
   <view class="scrap-footer"><text class="scrap-footer-mark">慢慢攒，慢慢喜欢。</text><text>收藏保存在当前设备，喜欢的味道随时翻看。</text></view>
  </view>
  <RecipeDetail :recipe="activeRecipe" @close="activeRecipe = null" @delete="deleteCustomRecipe" />
  <RecipeEditor :visible="editorOpen" @close="editorOpen = false" @save="saveCustomRecipe" />
  <BottomTabbar active="me" />
 </view>
</template>
<script setup>
import { ref, computed, onMounted } from 'vue'
import { onBackPress, onLoad } from '@dcloudio/uni-app'
import { useFavorites } from '../../composables/useFavorites.js'
import { useRecommendation } from '../../composables/useRecommendation.js'
import { ensureRecipePool } from '../../api/client.js'
import { formatTime, modeLabel } from '../../utils/format.js'
import DishWaterfall from '../../components/DishWaterfall.vue'
import RecipeDetail from '../../components/RecipeDetail.vue'
import RecipeEditor from '../../components/RecipeEditor.vue'
import BottomTabbar from '../../components/BottomTabbar.vue'
import SiteHeader from '../../components/SiteHeader.vue'
import { useCustomRecipes } from '../../composables/useCustomRecipes.js'
import { confirmRecipeDelete } from '../../utils/confirmRecipeDelete.js'

const { favoriteIds, count: favoriteCount, has: isFavorite, toggle: toggleFavorite } = useFavorites()
const { customRecipes, add: addCustomRecipe, remove: removeCustomRecipe } = useCustomRecipes()
const { history, historyLoading, loadHistory, replay: replayRecommendation } = useRecommendation()
const recipes = ref([])
const activeRecipe = ref(null)
const activeTab = ref('favorites')
const editorOpen = ref(false)

const favoriteRecipes = computed(() => {
	const recipeMap = new Map(recipes.value.map((recipe) => [recipe.recipeId, recipe]))
	return favoriteIds.value.map((id) => recipeMap.get(id)).filter(Boolean).slice(0, 6)
})

onMounted(async () => {
	const [pool] = await Promise.all([ensureRecipePool(), loadHistory()])
	recipes.value = [...customRecipes.value, ...pool]
})

onLoad((options) => {
	if (options?.tab === 'custom') activeTab.value = 'custom'
})

function openLibrary() {
	uni.navigateTo({ url: '/pages/library/library' })
}

function openFavorites() { uni.navigateTo({ url: '/pages/library/library?scope=fav' }) }

function saveCustomRecipe(draft) {
	const result = addCustomRecipe(draft)
	if (!result.recipe) {
		uni.showToast?.({ title: '保存失败，请检查本机存储空间', icon: 'none' })
		return
	}
	editorOpen.value = false
	activeTab.value = 'custom'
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
	recipes.value = recipes.value.filter((item) => item.recipeId !== recipe.recipeId)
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
.journal-cover { display: grid; grid-template-columns: 1fr .9fr; gap: 50px; align-items: center; padding: 49px 0 48px; }
.journal-copy .scrap-title { margin: 22px 0; font-size: clamp(42px, 5.3vw, 66px); }
.journal-copy .scrap-title text { display: block; color: var(--archive-olive); }
.journal-copy .scrap-description text { display: block; }
.journal-copy .scrap-button { margin-top: 24px; transform: rotate(-1deg); }
.journal-local { display: block; margin-top: 18px; color: var(--archive-soft); font-size: 10px; }
.journal-art { position: relative; height: 310px; transform: rotate(2deg); }
.journal-art > image { width: 100%; height: 100%; mix-blend-mode: multiply; }
.journal-label { position: absolute; bottom: 0; right: 0; padding: 8px 17px; background: #e9d697; color: #665936; font-family: 'KaiTi', serif; font-size: 14px; transform: rotate(-5deg); }
.journal-workspace { display: grid; grid-template-columns: 230px minmax(0,1fr); gap: 40px; align-items: start; padding-top: 23px; border-top: 1px dashed #afb59f; }
.journal-index { padding-top: 7px; }
.journal-index-title { display: block; margin-bottom: 14px; padding-left: 7px; font-family: 'Songti SC', serif; font-size: 19px; font-weight: 600; }
.journal-tab { display: flex; justify-content: space-between; align-items: center; min-height: 58px; width: 100%; padding: 12px 15px; margin: 0 0 7px; border-radius: 0; border-bottom: 1px solid #cbd0bc; background: transparent; font-size: 13px; color: var(--archive-soft); }
.journal-tab > view { display: flex; gap: 10px; align-items: center; }
.journal-tab image { width: 18px; height: 18px; }
.journal-tab.active { background: var(--archive-olive); color: #fff8e8; transform: rotate(-2deg); }
.journal-tab.active image { filter: brightness(0) invert(1); }
.journal-count { font-family: Georgia, serif; font-size: 21px; }
.journal-memo { display: flex; flex-direction: column; gap: 20px; padding: 25px 22px; margin-top: 35px; background: #e7d69e; transform: rotate(3deg); box-shadow: 3px 3px 0 #252c2510; }
.journal-memo > text:first-child { font-size: 10px; color: #766540; }
.journal-memo > text:nth-child(2) { font-family: 'KaiTi', serif; font-size: 19px; line-height: 1.7; }
.journal-memo > text:nth-child(2) text { display: block; }
.journal-memo > text:last-child { align-self: flex-end; font-size: 35px; color: var(--archive-tomato); line-height: 1; }
.journal-pages { min-width: 0; padding: 18px 0; }
.journal-page-heading { display: flex; align-items: center; justify-content: space-between; gap: 20px; padding: 0 0 19px; border-bottom: 1px solid var(--archive-line); }
.journal-page-heading .scrap-heading { font-size: 27px; }
.journal-bookmark { padding: 5px 10px; background: #eed4c0; color: #875b45; transform: rotate(4deg); font-family: 'Courier New', monospace; font-size: 8px; }
.me-section { padding-top: 17px; }
.section-heading { display: flex; justify-content: space-between; align-items: center; gap: 15px; margin-bottom: 20px; }
.section-copy { font-size: 11px; color: var(--archive-soft); }
.section-action { display: flex; gap: 8px; align-items: center; min-height: 40px; padding: 6px 0; margin: 0; border-radius: 0; color: var(--archive-olive); background: transparent; font-size: 12px; }
.section-action image { width: 15px; height: 15px; }
.me-empty { position: relative; padding: 50px 25px; text-align: center; background: #f9f6e9; border: 1px solid #d4d5c7; box-shadow: 4px 5px 0 #252c250c; }
.empty-book { display: flex; align-items: center; justify-content: center; width: 76px; height: 85px; margin: 0 auto 25px; border: 1px solid #adba9c; background: #e1e8d9; transform: rotate(-9deg); box-shadow: 4px 4px 0 #94a386; }
.empty-book image { width: 30px; height: 30px; }
.empty-title { display: block; font-family: 'Songti SC', serif; font-size: 26px; font-weight: 700; }
.empty-copy { display: block; margin-top: 14px; color: var(--archive-soft); white-space: pre-line; font-size: 13px; line-height: 1.9; }
.empty-action { display: inline-flex; gap: 14px; align-items: center; min-height: 46px; padding: 11px 18px; margin: 24px auto 0; border-radius: 0; background: var(--archive-olive); color: #fff8e8; box-shadow: 3px 3px 0 #252c25; font-size: 12px; }
.empty-action image { width: 15px; height: 15px; filter: brightness(0) invert(1); }
.history-empty-icon { width: 40px; height: 40px; margin-bottom: 20px; }
.history-state { display: block; padding: 40px 10px; font-size: 13px; color: var(--archive-soft); }
.history-item { margin: 0 0 15px; padding: 21px; border: 1px solid var(--archive-line); background: #fffcf2; box-shadow: 3px 3px 0 #252c250a; }
.history-topline, .history-bottom { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.history-time, .history-mode { font-size: 10px; color: var(--archive-soft); }
.history-results { display: block; margin-top: 13px; font-family: 'Songti SC', serif; font-size: 21px; color: var(--archive-ink); font-weight: 600; }
.history-conditions { font-size: 11px; color: var(--archive-soft); }
.history-replay { display: flex; gap: 7px; align-items: center; min-height: 40px; padding: 8px 0; margin: 0; border-radius: 0; color: var(--archive-olive); background: transparent; font-size: 11px; }
.history-replay image { width: 14px; height: 14px; }
@media (max-width: 760px) { .journal-cover { grid-template-columns: 1fr; gap: 25px; padding: 32px 0 25px; } .journal-copy .scrap-title { font-size: 46px; margin: 18px 0; } .journal-art { height: 220px; margin-left: 30px; } .journal-label { font-size: 11px; } .journal-workspace { grid-template-columns: 1fr; gap: 10px; } .journal-index { padding: 0; display: grid; grid-template-columns: repeat(3,1fr); gap: 8px; } .journal-index-title, .journal-memo { display: none; } .journal-tab { min-height: 58px; flex-direction: column; gap: 5px; padding: 9px 5px; border: 1px solid #cbd0bc; font-size: 10px; } .journal-tab > view { gap: 5px; } .journal-tab image { width: 14px; height: 14px; } .journal-count { font-size: 20px; } .journal-pages { padding-top: 10px; } .journal-page-heading .scrap-heading { font-size: 23px; } .journal-bookmark { font-size: 6px; padding: 5px 7px; } .me-empty { padding: 40px 14px; } .empty-title { font-size: 22px; } .empty-copy { font-size: 12px; } .section-copy, .section-action { font-size: 10px; } .history-item { padding: 17px; } .history-results { font-size: 19px; } }
</style>
