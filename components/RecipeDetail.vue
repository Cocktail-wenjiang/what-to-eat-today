<template>
 <view v-if="recipe" class="detail-overlay" @tap="$emit('close')">
  <view ref="panel" class="detail-panel" role="dialog" aria-modal="true" :aria-label="recipe.name + '的做法'" tabindex="-1" @tap.stop>
   <view class="detail-media"><image v-if="recipe.image" class="detail-cover" :src="recipe.image" mode="aspectFill" :alt="recipe.name" /><view v-else class="detail-cover detail-no-photo"><image src="/static/icons/book-open-muted.svg" mode="aspectFit" /></view><view class="detail-handle" /><button role="button" tabindex="0" class="detail-close" aria-label="关闭菜谱详情" @tap="$emit('close')"><image src="/static/icons/x.svg" mode="aspectFit" /></button><view class="detail-photo-label"><text>{{ recipe.minutes }} 分钟，把好味道端上桌</text></view></view>
   <view class="detail-content">
    <view class="detail-title-row"><view><text class="detail-title">{{ recipe.name }}</text><view class="detail-tags"><text v-for="tag in (recipe.tags || []).slice(0, 3)" :key="tag">{{ tag }}</text></view></view><button role="button" tabindex="0" v-if="recipe.recipeId" class="detail-fav" :class="{ on: favorited }" :aria-label="favorited ? '取消收藏' : '收藏菜谱'" :aria-pressed="favorited" @tap="toggleFavorite"><image :src="favorited ? '/static/icons/heart-filled.svg' : '/static/icons/heart.svg'" mode="aspectFit" /><text>{{ favorited ? '已收藏' : '收藏' }}</text></button></view>
    <view class="detail-metrics"><view><text class="metric-num">{{ recipe.minutes }}<text class="metric-unit"> 分钟</text></text><text class="metric-label">烹饪用时</text></view><view><text class="metric-num">{{ (recipe.ingredients || []).length }}<text class="metric-unit"> 种</text></text><text class="metric-label">准备食材</text></view><view><text class="metric-num">{{ (recipe.steps || []).length }}<text class="metric-unit"> 步</text></text><text class="metric-label">好味道上桌</text></view></view>
    <view class="detail-block"><view class="block-heading"><text class="block-title">准备食材</text><text class="block-caption">已备 {{ checkedIngredients.length }} / {{ (recipe.ingredients || []).length }}</text></view><text class="block-hint">备好一项，轻点勾选。</text><view class="detail-ingredients"><button role="button" tabindex="0" v-for="(item,index) in recipe.ingredients" :key="index" class="ingredient" :class="{ checked: checkedIngredients.includes(index) }" :aria-pressed="checkedIngredients.includes(index)" @tap="toggleIngredient(index)"><view class="ingredient-check"><image v-if="checkedIngredients.includes(index)" src="/static/icons/check.svg" mode="aspectFit" /></view><text>{{ item }}</text></button></view></view>
    <view class="detail-block steps-block"><view class="block-heading"><text class="block-title">一起做这道菜</text><text class="block-caption">{{ cooking ? '已完成 ' + completedSteps.length + ' 步' : '慢慢来，照着做就好' }}</text></view><view v-for="(step,index) in recipe.steps" :key="index" class="detail-step" :class="{ done: completedSteps.includes(index), current: cooking && currentStep === index }"><view class="step-no"><image v-if="completedSteps.includes(index)" src="/static/icons/check.svg" mode="aspectFit" /><text v-else>{{ String(index + 1).padStart(2, '0') }}</text></view><view class="step-main"><text class="step-text">{{ step }}</text><button role="button" tabindex="0" v-if="cooking" class="step-complete" :aria-pressed="completedSteps.includes(index)" @tap="toggleStep(index)">{{ completedSteps.includes(index) ? '已完成 · 点此撤回' : '完成这一步' }}</button></view></view></view>
    <view v-if="cooking && completedSteps.length === (recipe.steps || []).length" class="cooking-finished"><text>这一道，完成了。</text><text>趁热上桌，好好享用吧。</text></view>
    <button role="button" tabindex="0" v-if="recipe.source === 'custom'" class="detail-delete" @tap="deleteRecipe">删除这道自制菜</button>
   </view>
   <view class="detail-bottom"><button role="button" tabindex="0" class="cooking-button" @tap="toggleCooking"><image src="/static/icons/book-open-selected.svg" mode="aspectFit" /><text>{{ cooking ? '退出做菜模式' : '开始做菜' }}</text><text v-if="!cooking" class="cooking-helper">一步一步，做出好味道</text></button></view>
  </view>
 </view>
</template>
<script setup>
import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue'
import { useFavorites } from '../composables/useFavorites.js'
const props = defineProps({ recipe: { type: Object, default: null } })
const emit = defineEmits(['close', 'delete'])
const { has, toggle } = useFavorites()
const favorited = computed(() => props.recipe ? has(props.recipe.recipeId) : false)
const panel = ref(null)
const cooking = ref(false)
const checkedIngredients = ref([])
const completedSteps = ref([])
const currentStep = computed(() => (props.recipe?.steps || []).findIndex((_,i) => !completedSteps.value.includes(i)))
function toggleIngredient(index) { checkedIngredients.value = checkedIngredients.value.includes(index) ? checkedIngredients.value.filter(i => i !== index) : [...checkedIngredients.value,index] }
function toggleStep(index) { completedSteps.value = completedSteps.value.includes(index) ? completedSteps.value.filter(i => i !== index) : [...completedSteps.value,index] }
function toggleFavorite() { if (props.recipe) toggle(props.recipe.recipeId) }
function deleteRecipe() { if (props.recipe?.source === 'custom') emit('delete',props.recipe) }
function toggleCooking() { cooking.value = !cooking.value }
// #ifdef H5
let previousFocus = null
let previousOverflow = ''
let locked = false
function unlock() {
 if (!locked) return
 document.removeEventListener('keydown', dialogKeys, true)
 document.body.style.overflow = previousOverflow
 locked = false
 previousFocus?.focus?.({preventScroll:true})
}
// #endif
watch(() => props.recipe, async recipe => {
 cooking.value = false; checkedIngredients.value = []; completedSteps.value = []
 // #ifdef H5
 if (recipe) {
  if (!locked) { previousFocus = document.activeElement; previousOverflow = document.body.style.overflow; document.body.style.overflow='hidden'; locked = true }
  document.addEventListener('keydown', dialogKeys, true)
  await nextTick()
  const node=panel.value?.$el || panel.value
  if(node) { node.scrollTop=0; node.focus?.({preventScroll:true}) }
 } else unlock()
 // #endif
})
function dialogKeys(event) {
 // #ifdef H5
 if (document.querySelector('uni-modal')?.getClientRects().length) return
 if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); emit('close'); return }
 if (event.key !== 'Tab') return
 const node=panel.value?.$el || panel.value
 const items=[...(node?.querySelectorAll('button, uni-button, input, [tabindex="0"]') || [])].filter(n => n.getClientRects().length)
 if (!items.length) { event.preventDefault(); return }
 const first=items[0], last=items[items.length-1]
 if (event.shiftKey && (document.activeElement===first || document.activeElement===node)) { event.preventDefault(); last.focus() }
 else if (!event.shiftKey && (document.activeElement===last || document.activeElement===node)) { event.preventDefault(); first.focus() }
 // #endif
}
onBeforeUnmount(() => {
 // #ifdef H5
 unlock()
 // #endif
})
</script>
<style scoped>
.detail-overlay { position: fixed; inset: 0; z-index: 1300; display: flex; align-items: flex-end; justify-content: center; background: rgba(36,31,23,.52); }
.detail-panel { position: relative; width: 100%; max-height: calc(100% - var(--status-bar-height, 0px) - 16px); overflow-y: auto; overscroll-behavior: contain; border-radius: 19px 19px 0 0; background: var(--archive-paper); outline: none; }
.detail-media { position: relative; height: 265px; background: var(--archive-paper-deep); }
.detail-cover { display: block; width: 100%; height: 100%; }
.detail-no-photo { display: flex; align-items: center; justify-content: center; }
.detail-no-photo image, .detail-no-photo uni-image { width: 50px; height: 50px; }
.detail-handle { position: absolute; top: 9px; left: calc(50% - 17px); width: 34px; height: 4px; border-radius: 3px; background: rgba(255,255,255,.8); }
.detail-close { position: absolute; top: 15px; right: 14px; display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; margin: 0; padding: 13px; border-radius: 50%; background: rgba(250,248,242,.96); }
.detail-close image, .detail-close uni-image { width: 18px; height: 18px; }
.detail-photo-label { position: absolute; right: 0; bottom: 0; left: 0; padding: 40px 22px 17px; background: linear-gradient(transparent,rgba(27,23,16,.52)); color: #fffdf5; font-size: 11px; }
.detail-content { padding: 23px 23px 15px; }
.detail-title-row { display: flex; align-items: center; justify-content: space-between; gap: 15px; }
.detail-title-row > view, .detail-title-row > uni-view { flex: 1; min-width: 0; }
.detail-title { display: block; font-family: 'Songti SC','SimSun',serif; font-size: 29px; font-weight: 700; line-height: 1.4; }
.detail-tags { display: flex; gap: 12px; margin-top: 10px; color: var(--archive-soft); font-size: 11px; }
.detail-fav { display: flex; align-items: center; flex-direction: column; gap: 4px; min-width: 50px; min-height: 50px; margin: 0; padding: 7px; color: var(--archive-soft); background: transparent; font-size: 10px; }
.detail-fav image, .detail-fav uni-image { width: 23px; height: 23px; }
.detail-fav.on { color: var(--archive-tomato); }
.detail-metrics { display: flex; margin-top: 25px; padding: 19px 0; border-top: 1px solid var(--archive-line); border-bottom: 1px solid var(--archive-line); }
.detail-metrics > view, .detail-metrics > uni-view { flex: 1; text-align: center; }
.detail-metrics > view + view, .detail-metrics > uni-view + uni-view { border-left: 1px solid var(--archive-line); }
.metric-num { display: block; color: var(--archive-ink); font-family: Georgia,serif; font-size: 27px; line-height: 1.2; }
.metric-unit { font-family: 'PingFang SC','Microsoft YaHei',sans-serif; font-size: 10px; }
.metric-label { display: block; margin-top: 6px; color: var(--archive-soft); font-size: 10px; }
.detail-block { margin-top: 30px; }
.block-heading { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.block-title { font-size: 19px; font-weight: 650; }
.block-caption { color: var(--archive-soft); font-size: 10px; }
.block-hint { display: block; margin-top: 5px; color: var(--archive-soft); font-size: 11px; }
.detail-ingredients { display: grid; grid-template-columns: 1fr 1fr; gap: 0 18px; margin-top: 12px; }
.ingredient { display: flex; align-items: center; gap: 9px; min-height: 47px; margin: 0; padding: 8px 0; border-bottom: 1px solid var(--archive-line); border-radius: 0; color: var(--archive-ink); background: transparent; font-size: 13px; text-align: left; }
.ingredient-check { display: flex; align-items: center; justify-content: center; width: 17px; height: 17px; flex-shrink: 0; border: 1px solid #bcb9ab; border-radius: 5px; }
.ingredient-check image, .ingredient-check uni-image { width: 13px; height: 13px; }
.ingredient.checked { color: var(--archive-soft); text-decoration: line-through; }
.ingredient.checked .ingredient-check { border-color: var(--archive-olive); background: var(--archive-olive-soft); }
.steps-block > .block-heading { margin-bottom: 9px; }
.detail-step { display: flex; gap: 14px; padding: 20px 0; border-bottom: 1px solid var(--archive-line); }
.step-no { display: flex; align-items: flex-start; justify-content: center; width: 28px; flex-shrink: 0; color: #a9957e; font-family: Georgia,serif; font-size: 23px; line-height: 1.5; }
.step-no image, .step-no uni-image { width: 22px; height: 22px; margin-top: 5px; }
.step-main { flex: 1; min-width: 0; }
.step-text { color: var(--archive-ink); font-size: 14px; line-height: 1.95; overflow-wrap: anywhere; }
.detail-step.done .step-text { color: var(--archive-soft); }
.detail-step.current .step-no { color: var(--archive-tomato); }
.step-complete { display: inline-flex; align-items: center; min-height: 44px; margin: 10px 0 0; padding: 0 14px; border-radius: 8px; color: var(--archive-olive); background: var(--archive-olive-soft); font-size: 12px; }
.cooking-finished { margin-top: 24px; padding: 24px; border-radius: 12px; color: var(--archive-olive); background: var(--archive-olive-soft); text-align: center; }
.cooking-finished text, .cooking-finished uni-text { display: block; font-size: 18px; }
.cooking-finished text + text, .cooking-finished uni-text + uni-text { margin-top: 8px; font-size: 12px; }
.detail-bottom { position: sticky; bottom: 0; padding: 12px 20px calc(12px + env(safe-area-inset-bottom)); background: rgba(250,248,242,.96); border-top: 1px solid var(--archive-line); }
.cooking-button { display: flex; align-items: center; justify-content: center; gap: 9px; width: 100%; min-height: 49px; margin: 0; padding: 10px; border-radius: 10px; color: #fffdf5; background: var(--archive-olive); font-size: 14px; font-weight: 500; }
.cooking-button image, .cooking-button uni-image { width: 18px; height: 18px; filter: brightness(0) invert(1); }
.cooking-helper { padding-left: 6px; color: #f0f2eb; font-size: 10px; font-weight: 400; }
.detail-delete { display: block; min-height: 44px; margin: 20px auto 0; padding: 10px; color: var(--archive-tomato); background: transparent; font-size: 12px; }
@media (min-width: 700px) { .detail-overlay { align-items: center; padding: 25px; } .detail-panel { max-width: 620px; max-height: 92vh; border-radius: 16px; } .detail-media { height: 310px; } .detail-content { padding: 28px 32px 20px; } }
@media (prefers-reduced-motion: no-preference) { .detail-panel { animation: detail-in .35s cubic-bezier(.16,1,.3,1); } @keyframes detail-in { from { transform: translateY(32px); opacity: .65; } to { transform: translateY(0); opacity: 1; } } }
</style>
