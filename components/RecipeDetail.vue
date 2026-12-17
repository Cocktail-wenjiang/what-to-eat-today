<template>
 <view v-if="recipe" class="detail-overlay" @tap="$emit('close')">
  <view ref="panel" class="detail-panel" role="dialog" aria-modal="true" :aria-label="recipe.name + '的做法'" tabindex="-1" @tap.stop>
   <view class="detail-media"><image v-if="recipe.image" class="detail-cover" :src="recipe.image" mode="aspectFill" :alt="recipe.name" /><view v-else class="detail-cover detail-no-photo"><image src="/static/icons/book-open-muted.svg" mode="aspectFit" /></view><view class="detail-handle" /><button role="button" tabindex="0" class="detail-close" aria-label="关闭菜谱详情" @tap="$emit('close')"><image src="/static/icons/x.svg" mode="aspectFit" /></button><view class="detail-photo-label"><text>{{ recipeMinutes }} 分钟，把好味道端上桌</text></view></view>
   <view class="detail-content"><view class="detail-sheet-heading"><text>RECIPE / 家常菜档案</text><text>好味道，慢慢做。</text></view>
    <view class="detail-title-row"><view><text class="detail-title">{{ recipe.name }}</text><view class="detail-tags"><text v-for="tag in (recipe.tags || []).slice(0, 3)" :key="tag">{{ tag }}</text></view></view><button role="button" tabindex="0" v-if="recipe.recipeId" class="detail-fav" :class="{ on: favorited }" :aria-label="favorited ? '取消收藏' : '收藏菜谱'" :aria-pressed="favorited" @tap="toggleFavorite"><image :src="favorited ? '/static/icons/heart-filled.svg' : '/static/icons/heart.svg'" mode="aspectFit" /><text>{{ favorited ? '已收藏' : '收藏' }}</text></button></view>
    <view class="detail-metrics"><view><text class="metric-num">{{ recipeMinutes }}<text class="metric-unit"> 分钟</text></text><text class="metric-label">预计制作</text></view><view><text class="metric-num">{{ preparationIngredients.length }}<text class="metric-unit"> 种</text></text><text class="metric-label">准备食材</text></view><view><text class="metric-num">{{ cookingSteps.length }}<text class="metric-unit"> 步</text></text><text class="metric-label">好味道上桌</text></view></view>
    <view class="detail-block">
     <view class="block-heading"><text class="block-title">准备食材</text><text class="block-caption">已备 {{ checkedIngredients.length }} / {{ preparationIngredients.length }}</text></view>
     <text class="block-hint">按下方步骤的整道菜用量准备，轻点勾选。</text>
     <view class="detail-ingredients">
      <button role="button" tabindex="0" v-for="(item,index) in preparationIngredients" :key="index" class="ingredient" :class="{ checked: checkedIngredients.includes(index) }" :aria-pressed="checkedIngredients.includes(index)" @tap="toggleIngredient(index)">
       <view class="ingredient-check"><image v-if="checkedIngredients.includes(index)" src="/static/icons/check.svg" mode="aspectFit" /></view>
       <view class="ingredient-copy"><view class="ingredient-line"><text class="ingredient-name">{{ item.name }}</text><text class="ingredient-quantity">{{ item.quantity }}</text></view><text v-if="item.note" class="ingredient-note">{{ item.note }}</text></view>
      </button>
     </view>
    </view>
    <text v-if="recipe.source !== 'custom'" class="block-hint">火候、时间与温度为参考，按步骤检查熟度。长时间泡发、冷藏和冷却请提前安排。</text>
    <view v-if="cooking && currentStep >= 0 && cookingSteps.length" class="focus-card" aria-live="polite">
     <view class="focus-card-heading"><text>专注这一步</text><text>{{ currentStep + 1 }} / {{ cookingSteps.length }}</text></view>
     <text class="focus-step-text">{{ cookingSteps[currentStep] }}</text>
     <view class="focus-controls"><button role="button" tabindex="0" :disabled="currentStep === 0" @tap="moveFocus(-1)">上一步</button><button role="button" tabindex="0" class="focus-complete" :aria-pressed="completedSteps.includes(currentStep)" @tap="toggleStep(currentStep)">{{ completedSteps.includes(currentStep) ? '撤回完成' : '这步完成' }}</button><button role="button" tabindex="0" :disabled="currentStep >= cookingSteps.length - 1" @tap="moveFocus(1)">下一步</button></view>
    </view>
    <view v-if="cooking" class="timer-card">
     <view class="timer-heading"><view><text class="timer-title">厨房计时器</text><text class="timer-hint">按当前烹饪需要自行设定</text></view><text class="timer-clock" aria-live="polite">{{ timerLabel }}</text></view>
     <view class="timer-adjust"><button role="button" tabindex="0" aria-label="减少一分钟" :disabled="timerRunning || timerMinutes <= 1" @tap="adjustTimer(-1)">−</button><text>{{ timerMinutes }} 分钟</text><button role="button" tabindex="0" aria-label="增加一分钟" :disabled="timerRunning || timerMinutes >= 180" @tap="adjustTimer(1)">+</button></view>
     <view class="timer-presets"><button role="button" tabindex="0" v-for="minutes in timerPresets" :key="minutes" :class="{ selected: timerMinutes === minutes }" :aria-pressed="timerMinutes === minutes" :disabled="timerRunning" @tap="setTimerMinutes(minutes)">{{ minutes }} 分钟</button></view>
     <view class="timer-actions"><button role="button" tabindex="0" class="timer-start" @tap="toggleTimer">{{ timerRunning ? '暂停计时' : timerRemainingSeconds < timerMinutes * 60 && timerRemainingSeconds > 0 ? '继续计时' : '开始计时' }}</button><button role="button" tabindex="0" class="timer-reset" :disabled="timerRunning" @tap="resetTimer">重设</button></view>
     <text v-if="timerFinished" class="timer-finished">时间到啦，记得检查锅里的状态。</text>
    </view>
    <view class="detail-block steps-block"><view class="block-heading"><text class="block-title">一起做这道菜</text><text class="block-caption">{{ cooking ? '已完成 ' + completedSteps.length + ' 步' : '慢慢来，照着做就好' }}</text></view><view v-for="(step,index) in cookingSteps" :key="index" class="detail-step" :class="{ done: completedSteps.includes(index), current: cooking && currentStep === index }"><view class="step-no"><image v-if="completedSteps.includes(index)" src="/static/icons/check.svg" mode="aspectFit" /><text v-else>{{ String(index + 1).padStart(2, '0') }}</text></view><view class="step-main"><text class="step-text">{{ step }}</text><button role="button" tabindex="0" v-if="cooking" class="step-complete" :aria-pressed="completedSteps.includes(index)" @tap="toggleStep(index)">{{ completedSteps.includes(index) ? '已完成 · 点此撤回' : '完成这一步' }}</button></view></view></view>
    <view v-if="stepsComplete" class="cooking-finished"><text>这一道，完成了。</text><text>趁热上桌，好好享用吧。</text></view>
    <button role="button" tabindex="0" v-if="recipe.source === 'custom'" class="detail-delete" @tap="deleteRecipe">删除这道自制菜</button>
   </view>
   <view class="detail-bottom"><button role="button" tabindex="0" class="cooking-button" @tap="toggleCooking"><image src="/static/icons/book-open-selected.svg" mode="aspectFit" /><text>{{ cooking ? '退出做菜模式' : '开始做菜' }}</text><text v-if="!cooking" class="cooking-helper">一步一步，做出好味道</text></button></view>
  </view>
 </view>
</template>
<script setup>
import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue'
import { useFavorites } from '../composables/useFavorites.js'
import { getRecipeIngredients, loadRecipeIngredientCatalog, resolveRecipeContent } from '../utils/recipeIngredients.js'
const props = defineProps({ recipe: { type: Object, default: null } })
const emit = defineEmits(['close', 'delete'])
const { has, toggle } = useFavorites()
const favorited = computed(() => props.recipe ? has(props.recipe.recipeId) : false)
const panel = ref(null)
const cooking = ref(false)
const checkedIngredients = ref([])
const ingredientCatalog = ref([])
const catalogPending = ref(false)
const currentRecipe = computed(() => resolveRecipeContent(props.recipe, ingredientCatalog.value))
const cookingSteps = computed(() => currentRecipe.value?.steps || [])
const recipeMinutes = computed(() => currentRecipe.value?.minutes)
const preparationIngredients = computed(() => {
 const items = getRecipeIngredients(currentRecipe.value)
 return catalogPending.value
  ? items.map(item => item.quantity === '用量待补充' ? { ...item, quantity: '…' } : item)
  : items
})
watch(() => props.recipe, async (recipe) => {
 if (!recipe || recipe.source === 'custom' || ingredientCatalog.value.length) return
 catalogPending.value = true
 try {
  ingredientCatalog.value = await loadRecipeIngredientCatalog()
 } finally {
  catalogPending.value = false
 }
}, { immediate: true })
const completedSteps = ref([])
const currentStep = ref(0)
const timerPresets = [1, 3, 5, 10, 15]
const timerMinutes = ref(5)
const timerRemainingSeconds = ref(5 * 60)
const timerRunning = ref(false)
const timerFinished = ref(false)
watch(cookingSteps, (steps, previous) => {
 if (steps === previous) return
 completedSteps.value = []
 currentStep.value = 0
 checkedIngredients.value = []
 resetTimer()
})
const timerLabel = computed(() => {
 const minutes = Math.floor(timerRemainingSeconds.value / 60)
 const seconds = timerRemainingSeconds.value % 60
 return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
})
const stepsComplete = computed(() => {
 const totalSteps = cookingSteps.value.length
 return totalSteps > 0 && completedSteps.value.length === totalSteps
})
let timerInterval = null
let timerEndsAt = 0
function toggleIngredient(index) { checkedIngredients.value = checkedIngredients.value.includes(index) ? checkedIngredients.value.filter(i => i !== index) : [...checkedIngredients.value,index] }
function toggleStep(index) {
 if (completedSteps.value.includes(index)) {
  completedSteps.value = completedSteps.value.filter(i => i !== index)
  currentStep.value = index
  return
 }
 completedSteps.value = [...completedSteps.value, index]
 if (currentStep.value === index) {
  const nextStep = cookingSteps.value.findIndex((_, stepIndex) => stepIndex > index && !completedSteps.value.includes(stepIndex))
  if (nextStep >= 0) currentStep.value = nextStep
 }
}
function moveFocus(direction) {
 const nextStep = currentStep.value + direction
 if (nextStep >= 0 && nextStep < cookingSteps.value.length) currentStep.value = nextStep
}
function toggleFavorite() { if (props.recipe) toggle(props.recipe.recipeId) }
function deleteRecipe() { if (props.recipe?.source === 'custom') emit('delete',props.recipe) }
function toggleCooking() {
 if (cooking.value) {
  cooking.value = false
  resetTimer()
  return
 }
 const steps = cookingSteps.value
 const firstUnfinished = steps.findIndex((_, index) => !completedSteps.value.includes(index))
 currentStep.value = firstUnfinished >= 0 ? firstUnfinished : Math.max(steps.length - 1, 0)
 cooking.value = true
}
function setTimerMinutes(minutes) {
 if (timerRunning.value) return
 timerMinutes.value = Math.max(1, Math.min(180, Number(minutes) || 1))
 timerRemainingSeconds.value = timerMinutes.value * 60
 timerFinished.value = false
}
function adjustTimer(amount) {
 setTimerMinutes(timerMinutes.value + amount)
}
function clearTimerInterval() {
 if (timerInterval) clearInterval(timerInterval)
 timerInterval = null
}
function updateTimer() {
 timerRemainingSeconds.value = Math.max(0, Math.ceil((timerEndsAt - Date.now()) / 1000))
 if (timerRemainingSeconds.value > 0) return
 clearTimerInterval()
 timerRunning.value = false
 timerFinished.value = true
 if (typeof uni !== 'undefined' && typeof uni.showToast === 'function') {
  uni.showToast({ title: '计时结束', icon: 'none' })
 }
}
function toggleTimer() {
 if (timerRunning.value) {
  updateTimer()
  if (!timerRunning.value) return
  clearTimerInterval()
  timerRunning.value = false
  return
 }
 if (!timerRemainingSeconds.value) timerRemainingSeconds.value = timerMinutes.value * 60
 timerEndsAt = Date.now() + timerRemainingSeconds.value * 1000
 timerFinished.value = false
 timerRunning.value = true
 timerInterval = setInterval(updateTimer, 1000)
}
function resetTimer() {
 clearTimerInterval()
 timerRunning.value = false
 timerFinished.value = false
 timerRemainingSeconds.value = timerMinutes.value * 60
}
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
 cooking.value = false; checkedIngredients.value = []; completedSteps.value = []; currentStep.value = 0; timerMinutes.value = 5; resetTimer()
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
 clearTimerInterval()
 // #ifdef H5
 unlock()
 // #endif
})
</script>
<style scoped>
.detail-overlay { position: fixed; top: 0; right: 0; bottom: 0; left: 0; z-index: 1300; display: flex; align-items: flex-end; justify-content: center; background: rgba(36,31,23,.52); }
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
.focus-card { margin-top: 24px; padding: 18px; border: 1px solid rgba(88, 106, 75, .17); border-radius: 12px; background: #e8ece0; }
.focus-card-heading { display: flex; align-items: center; justify-content: space-between; color: var(--archive-olive); font-size: 11px; font-weight: 650; }
.focus-step-text { display: block; margin-top: 12px; color: var(--archive-ink); font-size: 15px; line-height: 1.9; overflow-wrap: anywhere; }
.focus-controls { display: flex; gap: 8px; margin-top: 15px; }
.focus-controls button { flex: 1; min-height: 44px; margin: 0; padding: 8px 10px; border-radius: 8px; color: var(--archive-olive); background: rgba(255, 253, 245, .72); font-size: 11px; }
.focus-controls button:disabled { opacity: .45; }
.focus-controls .focus-complete { color: #fffdf5; background: var(--archive-olive); }
.timer-card { margin-top: 14px; padding: 18px; border: 1px solid var(--archive-line); border-radius: 12px; background: #f4f0e8; }
.timer-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.timer-title, .timer-hint { display: block; }
.timer-title { font-size: 14px; font-weight: 650; }
.timer-hint { margin-top: 5px; color: var(--archive-soft); font-size: 10px; }
.timer-clock { color: var(--archive-olive); font-family: Georgia, serif; font-size: 29px; font-variant-numeric: tabular-nums; letter-spacing: .04em; }
.timer-adjust { display: flex; align-items: center; justify-content: center; gap: 16px; margin-top: 16px; }
.timer-adjust button { display: flex; align-items: center; justify-content: center; width: 42px; height: 42px; margin: 0; border-radius: 50%; color: var(--archive-olive); background: #e8ece0; font-size: 21px; }
.timer-adjust button:disabled { opacity: .45; }
.timer-adjust text { min-width: 60px; color: var(--archive-ink); font-size: 12px; text-align: center; }
.timer-presets { display: flex; flex-wrap: wrap; justify-content: center; gap: 7px; margin-top: 12px; }
.timer-presets button { min-height: 34px; margin: 0; padding: 6px 11px; border-radius: 7px; color: var(--archive-soft); background: #ebe6db; font-size: 10px; }
.timer-presets button.selected { color: var(--archive-olive); background: #dfe5d5; }
.timer-actions { display: flex; gap: 8px; margin-top: 14px; }
.timer-actions button { min-height: 44px; margin: 0; padding: 9px 14px; border-radius: 8px; font-size: 11px; }
.timer-actions .timer-start { flex: 1; color: #fffdf5; background: var(--archive-olive); }
.timer-actions .timer-reset { color: var(--archive-olive); background: #e8ece0; }
.timer-actions .timer-reset:disabled { opacity: .45; }
.timer-finished { display: block; margin-top: 11px; color: var(--archive-tomato); font-size: 11px; text-align: center; }
.detail-block { margin-top: 30px; }
.block-heading { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.block-title { font-size: 19px; font-weight: 650; }
.block-caption { color: var(--archive-soft); font-size: 10px; }
.block-hint { display: block; margin-top: 5px; color: var(--archive-soft); font-size: 11px; }
.detail-ingredients { display: grid; grid-template-columns: 1fr 1fr; gap: 0 18px; margin-top: 12px; }
.ingredient { display: flex; align-items: center; gap: 9px; min-height: 47px; margin: 0; padding: 8px 0; border-bottom: 1px solid var(--archive-line); border-radius: 0; color: var(--archive-ink); background: transparent; font-size: 13px; text-align: left; }
.ingredient-check { display: flex; align-items: center; justify-content: center; width: 17px; height: 17px; flex-shrink: 0; border: 1px solid #bcb9ab; border-radius: 5px; }
.ingredient-check image, .ingredient-check uni-image { width: 13px; height: 13px; }
.ingredient-copy { flex: 1; min-width: 0; }
.ingredient-line { display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap; gap: 4px 8px; }
.ingredient-name { overflow-wrap: anywhere; }
.ingredient-quantity { margin-left: auto; color: var(--archive-olive); font-size: 12px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.ingredient-note { display: block; margin-top: 3px; color: var(--archive-soft); font-size: 10px; line-height: 1.5; overflow-wrap: anywhere; }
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

.detail-overlay { align-items: center; padding: 28px; background: #1d3029b8; backdrop-filter: blur(5px); }
.detail-panel { display: grid; grid-template-columns: .85fr 1.15fr; max-width: 1080px; width: 100%; max-height: calc(100vh - 56px); max-height: calc(100dvh - 56px); border: 1px solid #252c25; border-radius: 0; background: #fffcf2; box-shadow: 8px 8px 0 #d4bc7e; }
.detail-media { position: sticky; grid-column: 1; grid-row: 1 / 3; top: 0; height: calc(100vh - 58px); height: calc(100dvh - 58px); padding: 20px; background: #dce3d3; }
.detail-cover { height: calc(100% - 65px); border: 10px solid #fffcf2; box-shadow: 4px 5px 0 #252c252b; transform: rotate(-3deg); }
.detail-handle { display: none; }
.detail-photo-label { left: 28px; right: 25px; bottom: 24px; padding: 0; background: transparent; color: #4d6345; font-family: 'KaiTi', serif; font-size: 16px; text-align: center; transform: rotate(-3deg); }
.detail-close { position: fixed; z-index: 2; top: 42px; right: max(42px, calc((100vw - 1080px) / 2 + 16px)); width: 38px; height: 38px; padding: 10px; background: #fffcf2; border: 1px solid #252c25; border-radius: 0; box-shadow: 2px 2px 0 #252c25; }
.detail-content { grid-column: 2; padding: 31px 32px 25px; }
.detail-sheet-heading { display: flex; justify-content: space-between; gap: 15px; margin: 0 32px 29px 0; padding-bottom: 10px; border-bottom: 1px dashed #b9c2aa; font-family: 'Courier New', monospace; color: #7c866e; font-size: 8px; letter-spacing: .04em; }
.detail-sheet-heading > text:last-child { font-family: 'KaiTi', serif; letter-spacing: 0; font-size: 10px; }
.detail-title { font-size: 37px; line-height: 1.3; }
.detail-tags { gap: 7px; flex-wrap: wrap; margin-top: 15px; }
.detail-tags > text { padding: 3px 7px; background: #e4e8d6; font-size: 10px; }
.detail-fav { color: #986d55; }
.detail-metrics { padding: 18px 0; margin-top: 25px; border-style: dashed; }
.metric-num { font-size: 30px; color: var(--archive-olive); }
.focus-card, .timer-card { border: 1px solid #c1cbb0; border-radius: 0; background: #e7ebdc; box-shadow: 3px 3px 0 #252c250a; }
.focus-controls button, .timer-presets button, .timer-actions button, .step-complete { border-radius: 0; }
.detail-ingredients { gap: 0 16px; }
.ingredient { border-bottom: 1px solid #d8daca; font-size: 13px; }
.ingredient-check { border-radius: 0; background: #f4f1e1; border-color: #9eaf90; }
.detail-step { border-bottom-style: dashed; }
.step-no { color: var(--archive-tomato); font-size: 27px; }
.step-text { font-size: 14px; }
.detail-bottom { grid-column: 2; padding: 14px 25px; background: #fffcf2f5; border-top: 1px dashed #b9c2aa; }
.cooking-button { border: 1px solid #252c25; border-radius: 0; box-shadow: 3px 3px 0 #252c25; background: var(--archive-olive); }
.cooking-finished { border-radius: 0; }
@media (max-width: 760px) { .detail-overlay { padding: 12px; align-items: flex-end; } .detail-panel { display: block; max-height: calc(100vh - 24px); max-height: calc(100dvh - 24px); box-shadow: 4px 0 0 #d4bc7e; } .detail-media { position: relative; height: 280px; padding: 16px 18px 31px; } .detail-cover { height: 100%; border-width: 7px; transform: rotate(-2deg); } .detail-photo-label { bottom: 7px; font-size: 11px; } .detail-close { position: absolute; top: 19px; right: 19px; } .detail-content { padding: 24px 21px; } .detail-sheet-heading { margin: 0 0 23px; } .detail-title { font-size: 30px; } .detail-bottom { padding: 13px 18px calc(13px + env(safe-area-inset-bottom)); } .cooking-helper { font-size: 8px; } }
</style>
