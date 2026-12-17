<template>
	<view class="wheel-page">
  <SiteHeader active="wheel" />
		<view class="page-content">
			<view class="intro"><button role="button" tabindex="0" class="scrap-link wheel-back" aria-label="返回" @tap="goBack">← 返回上一页</button>
				<text class="eyebrow">A LITTLE LUCK FOR DINNER</text>
				<text class="page-title">选择困难？<text>好运来帮忙。</text></text>
				<text class="page-subtitle">想吃的都放进去，剩下的交给好运气。</text>
			</view>

			<view class="luck-workspace">
			<view class="wheel-section">
				<view class="section-heading">
					<view>
						<text class="section-title">自定义转盘</text>
						<text class="section-subtitle">{{ wheelOptions.length }} 个选项 · 每个机会相同</text>
					</view>
					<text class="local-badge">只存在本机</text>
				</view>

				<view class="wheel-card">
					<view class="wheel-stage">
						<view class="wheel-pointer"><view /></view>
						<view
							class="wheel-disc"
							:class="{ spinning }"
							:style="{ background: wheelGradient, transform: 'rotate(' + wheelRotation + 'deg)', transitionDuration: spinDuration + 'ms' }"
							aria-hidden="true"
						>
							<view
								v-for="label in wheelLabels"
								:key="label.name"
								class="wheel-label-anchor"
								:style="{ left: label.left + '%', top: label.top + '%' }"
							>
								<text class="wheel-label" :class="{ 'wheel-label-number': wheelOptions.length > 8 }">{{ label.name }}</text>
							</view>
							<view class="wheel-center">
								<text>{{ spinning ? '好运转动中' : '今晚吃' }}</text>
							</view>
						</view>
					</view>
					<text class="wheel-hint">{{ wheelHint }}</text>
					<button role="button" tabindex="0" class="spin-button" :disabled="spinning || wheelOptions.length < 2" @tap="spinWheel">
						<image src="/static/icons/refresh.svg" mode="aspectFit" />
						<text>{{ spinning ? '正在转呢…' : '转起来' }}</text>
					</button>
					<view v-if="wheelResult" class="wheel-result" aria-live="polite">
						<text class="result-kicker">今晚的好运菜</text>
						<text class="result-number">第 {{ wheelOptions.indexOf(wheelResult) + 1 }} 号</text>
						<text class="result-name">{{ wheelResult }}</text>
						<text v-if="!wheelResultRecipe" class="result-note">这是你的自定义选项。</text>
						<button role="button" tabindex="0" v-else class="result-recipe-button" @tap="openRecipe(wheelResultRecipe)">打开真实菜谱 <image src="/static/icons/chevron-right.svg" mode="aspectFit" /></button>
					</view>
				</view>
			</view>

			<view class="luck-notes">
			<view class="random-card">
				<view class="random-copy">
					<text class="card-kicker">不想纠结？</text>
					<text class="random-title">从菜谱库随机抽一道</text>
					<text class="random-subtitle">真实菜谱 · {{ recipePool.length || '—' }} 道家常菜</text>
				</view>
				<button role="button" tabindex="0" class="random-button" :disabled="poolLoading || !recipePool.length" @tap="drawRandomRecipe">
					<image src="/static/icons/refresh.svg" mode="aspectFit" />
					<text>{{ randomRecipe ? '再抽一道' : '抽一道' }}</text>
				</button>
				<view v-if="randomRecipe" class="random-result">
					<image class="random-image" :src="randomRecipe.image || '/static/images/app/home-editorial-v1.jpg'" mode="aspectFill" :alt="randomRecipe.name" />
					<view class="random-result-copy">
						<text class="random-dish-name">{{ randomRecipe.name }}</text>
						<text class="random-dish-meta">{{ randomRecipe.minutes || '—' }} 分钟 · {{ (randomRecipe.ingredients || []).slice(0, 3).join(' · ') }}</text>
					</view>
					<button role="button" tabindex="0" class="random-add" aria-label="把这道菜加入转盘" :disabled="spinning" @tap="addRecipeToWheel(randomRecipe)">
						<image src="/static/icons/plus.svg" mode="aspectFit" />
					</button>
					<button role="button" tabindex="0" class="random-open" @tap="openRecipe(randomRecipe)">看看做法</button>
				</view>
			</view>

<view class="options-section">
				<view class="section-heading options-heading">
					<view>
						<text class="section-title">把想吃的放进来</text>
						<text class="section-subtitle">没有数量上限，慢慢加成你的专属菜单。</text>
					</view>
				</view>

				<view class="add-form">
					<input
						v-model="newOption"
						class="option-input"
						placeholder="输入一道菜，比如：葱油拌面"
						placeholder-style="color: #969184"
						:maxlength="40"
						:disabled="spinning"
						confirm-type="done"
						@confirm="addTypedOption"
					/>
					<button role="button" tabindex="0" class="add-button" :disabled="spinning || !newOption.trim()" @tap="addTypedOption">
						<image src="/static/icons/plus.svg" mode="aspectFit" /><text>加入转盘</text>
					</button>
				</view>
				<view class="library-actions">
					<button role="button" tabindex="0" class="choose-from-library" :disabled="spinning" @tap="openFullLibrary">
						<image src="/static/icons/book-open-muted.svg" mode="aspectFit" />
						<text>打开菜谱档案挑几道</text>
					</button>
					<button role="button" tabindex="0" class="add-from-library" :disabled="spinning || poolLoading || !recipePool.length" @tap="addRandomRecipeToWheel">
						<text>随机加一道</text>
						<text class="add-from-library-note">自动避开已有选项</text>
					</button>
				</view>

				<text v-if="wheelOptions.length > 1" class="sort-hint">按住卡片拖动可调整顺序，编号和转盘扇区会自动重排。</text>
				<view v-if="wheelOptions.length" class="option-list" :class="{ 'option-list-sorting': draggingOption !== '' }">
					<view
						v-for="(option, index) in wheelOptions"
						:key="option"
						class="option-chip"
						:class="{ 'option-chip-winner': option === wheelResult, 'option-chip-dragging': option === draggingOption }"
					>
						<text class="option-number">{{ String(index + 1).padStart(2, '0') }}</text>
						<text class="option-name">{{ option }}</text>
						<button role="button" tabindex="0" class="remove-option" :disabled="spinning" :aria-label="'移除' + option" @tap="removeOption(index)">
							<image src="/static/icons/x.svg" mode="aspectFit" />
						</button>
					</view>
				</view>
				<view v-else class="empty-options">
					<text class="empty-mark">＋</text>
					<text class="empty-title">转盘还空着呢</text>
					<text class="empty-copy">写下一道菜，给今晚多一个可能。</text>
				</view>
				<text class="storage-note">选项保存在这台设备上。想加多少，就加多少。</text>
			</view>

			</view>
			</view>
			<view class="signoff">愿今天的饭，也有一点惊喜。</view>
		</view>

		<RecipeDetail :recipe="activeRecipe" @close="activeRecipe = null" />
  <BottomTabbar active="wheel" />
	</view>
</template>

<script setup>
import SiteHeader from '../../components/SiteHeader.vue'
import BottomTabbar from '../../components/BottomTabbar.vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { onBackPress, onHide, onLoad, onShow } from '@dcloudio/uni-app'
import { ensureRecipePool } from '../../api/client.js'
import RecipeDetail from '../../components/RecipeDetail.vue'
import {
	addWheelOption as createWheelOption,
	getNextWheelRotation,
	moveWheelOption,
	normalizeWheelOptions,
	pickRandomItem,
	pickRandomItemExcluding,
	removeWheelOption as deleteWheelOption
} from '../../utils/dinnerWheel.js'

const STORAGE_KEY = 'eat-well-dinner-wheel-v1'
const PENDING_LIBRARY_KEY = 'eat-well-dinner-wheel-pending-v1'
const STARTER_DISHES = ['番茄炒蛋', '蒜蓉西兰花', '香煎豆腐', '虾仁滑蛋', '青椒土豆丝', '番茄豆腐汤', '蒜香烤鸡翅', '清蒸鲈鱼']
const WHEEL_COLORS = ['#c96d4d', '#d9b97a', '#73826a', '#e8d9bb', '#9b735c', '#adb59a', '#bd8065', '#d1c39f']
const wheelOptions = ref([])
const recipePool = ref([])
const poolLoading = ref(true)
const newOption = ref('')
const randomRecipe = ref(null)
const lastRandomRecipe = ref(null)
const wheelRotation = ref(0)
const spinDuration = ref(5000)
const wheelResult = ref('')
const spinning = ref(false)
const activeRecipe = ref(null)
const draggingOption = ref('')
let spinTimer = null
let optionsEdited = false
let hasSavedOptions = false

const wheelGradient = computed(() => {
	const count = wheelOptions.value.length
	if (!count) return 'conic-gradient(#ebe6db 0deg 360deg)'
	const step = 360 / count
	const stops = wheelOptions.value.map((_, index) => {
		const start = index * step
		const end = (index + 1) * step
		return `${WHEEL_COLORS[index % WHEEL_COLORS.length]} ${start}deg ${end}deg`
	})
	return `conic-gradient(${stops.join(', ')})`
})
const wheelLabels = computed(() => {
	const count = wheelOptions.value.length
	if (count < 2 || count > 24) return []
	return wheelOptions.value.map((name, index) => {
		const angle = (index + 0.5) * 2 * Math.PI / count
		return {
			name: count <= 8 ? name : String(index + 1).padStart(2, '0'),
			left: 50 + Math.sin(angle) * 35,
			top: 50 - Math.cos(angle) * 35
		}
	})
})
const wheelHint = computed(() => {
	if (spinning.value) return '停下来之前，先别偷看答案。'
	if (wheelOptions.value.length < 2) return '再加一道菜，就可以开转啦。'
	if (wheelOptions.value.length > 24) return '全部选项都参与抽签，结果会显示对应编号。'
	if (wheelOptions.value.length > 8) return '扇区编号对应下方清单，每道菜机会相同。'
	return '轻轻一点，让晚饭自己做决定。'
})
const wheelResultRecipe = computed(() => {
	if (!wheelResult.value) return null
	const key = wheelResult.value.trim().toLocaleLowerCase()
	return recipePool.value.find((recipe) => String(recipe.name || '').trim().toLocaleLowerCase() === key) || null
})

onLoad(() => {
	try {
		const stored = uni.getStorageSync(STORAGE_KEY)
		if (stored !== '' && stored !== null && stored !== undefined) {
			const parsed = typeof stored === 'string' ? JSON.parse(stored) : stored
			if (Array.isArray(parsed)) {
				wheelOptions.value = normalizeWheelOptions(parsed)
				hasSavedOptions = true
			}
		}
	} catch (error) {
		console.warn('[dinner-wheel] 读取选项失败：', error?.message)
	}
})

onMounted(async () => {
	// #ifdef H5
	document.addEventListener('mousedown', onOptionListMouseDown)
	document.addEventListener('touchstart', onOptionListTouchStart, { passive: true })
	// #endif
	try {
		const recipes = await ensureRecipePool()
		recipePool.value = Array.isArray(recipes) ? recipes.filter((recipe) => recipe?.recipeId && recipe?.name) : []
		if (!hasSavedOptions && !optionsEdited && recipePool.value.length) {
			const starterNames = STARTER_DISHES
				.map((name) => recipePool.value.find((recipe) => recipe.name === name)?.name)
				.filter(Boolean)
			wheelOptions.value = normalizeWheelOptions(starterNames.length >= 2 ? starterNames : recipePool.value.slice(0, 8).map((recipe) => recipe.name))
			persistOptions()
		}
	} catch (error) {
		console.warn('[dinner-wheel] 菜谱库暂不可用：', error?.message)
	} finally {
		poolLoading.value = false
	}
})

onShow(() => {
	consumeLibrarySelection()
})

onHide(() => {
	// #ifdef H5
	cancelOptionDrag()
	// #endif
})

function persistOptions() {
	try {
		uni.setStorageSync(STORAGE_KEY, JSON.stringify(wheelOptions.value))
		return true
	} catch (error) {
		console.warn('[dinner-wheel] 保存选项失败：', error?.message)
		return false
	}
}

function showNotice(title) {
	uni.showToast({ title, icon: 'none' })
}

function consumeLibrarySelection() {
	let pending
	try {
		pending = uni.getStorageSync(PENDING_LIBRARY_KEY)
	} catch (error) {
		console.warn('[dinner-wheel] 读取菜谱选择失败：', error?.message)
		return
	}
	let names
	try {
		names = normalizeWheelOptions(typeof pending === 'string' ? JSON.parse(pending) : pending)
	} catch {
		return
	}
	let added = 0
	for (const name of names) {
		const result = createWheelOption(wheelOptions.value, name)
		if (!result.added) continue
		wheelOptions.value = result.options
		added += 1
	}
	if (!added) {
		if (pending) uni.removeStorageSync(PENDING_LIBRARY_KEY)
		return
	}
	optionsEdited = true
	wheelResult.value = ''
	if (persistOptions()) {
		uni.removeStorageSync(PENDING_LIBRARY_KEY)
		showNotice(`已从菜谱档案加入 ${added} 道`)
	} else {
		showNotice('已加入，本机保存失败')
	}
}

function drawRandomRecipe() {
	const recipe = pickRandomItemExcluding(recipePool.value, lastRandomRecipe.value)
	if (!recipe) {
		showNotice('菜谱还在准备，再试一次')
		return
	}
	lastRandomRecipe.value = recipe
	randomRecipe.value = recipe
}

function addOption(name) {
	const result = createWheelOption(wheelOptions.value, name)
	if (!result.added) {
		showNotice(result.reason === 'duplicate' ? '这道已经在转盘里啦' : '先写下一道菜名')
		return false
	}
	optionsEdited = true
	wheelOptions.value = result.options
	showNotice(persistOptions() ? `已加入「${result.options[result.options.length - 1]}」` : '已加入，本机保存失败')
	wheelResult.value = ''
	return true
}

function addTypedOption() {
	if (spinning.value) return
	if (addOption(newOption.value)) newOption.value = ''
}

function addRecipeToWheel(recipe) {
	if (!recipe?.name || spinning.value) return
	addOption(recipe.name)
}

function addRandomRecipeToWheel() {
	if (spinning.value) return
	const existing = new Set(wheelOptions.value.map((name) => name.toLocaleLowerCase()))
	const candidates = recipePool.value.filter((recipe) => !existing.has(String(recipe.name || '').trim().toLocaleLowerCase()))
	const recipe = pickRandomItem(candidates)
	if (!recipe) {
		showNotice('菜谱库里的菜都已经放进转盘啦')
		return
	}
	addOption(recipe.name)
}

function openFullLibrary() {
	uni.navigateTo({ url: '/pages/library/library?pickForWheel=1' })
}

function removeOption(index) {
	if (spinning.value) return
	optionsEdited = true
	wheelOptions.value = deleteWheelOption(wheelOptions.value, index)
	if (!persistOptions()) showNotice('本机保存失败，重开页面可能恢复之前的选项')
	wheelResult.value = ''
}

// #ifdef H5
const DRAG_START_DISTANCE = 4
const TOUCH_SCROLL_DISTANCE = 8
const TOUCH_LONG_PRESS_DELAY = 320
const AUTO_SCROLL_EDGE = 72
let optionDrag = null

function findTouch(touchList, touchId) {
	if (!touchList) return null
	for (let index = 0; index < touchList.length; index += 1) {
		if (touchList[index].identifier === touchId) return touchList[index]
	}
	return null
}

function getOptionListContext(target) {
	if (!target || typeof target.closest !== 'function' || target.closest('.remove-option')) return null
	const chip = target.closest('.option-chip')
	const list = chip ? chip.closest('.option-list') : null
	if (!chip || !list) return null
	const chipIndex = Array.from(list.querySelectorAll('.option-chip')).indexOf(chip)
	const name = chipIndex >= 0 ? wheelOptions.value[chipIndex] : ''
	return name ? { list, name } : null
}

function onOptionListMouseDown(event) {
	if (event.button !== 0 || spinning.value || optionDrag) return
	const context = getOptionListContext(event.target)
	if (!context) return
	event.preventDefault()
	optionDrag = {
		list: context.list, name: context.name, pointerType: 'mouse', touchId: null,
		startX: event.clientX, startY: event.clientY, lastX: event.clientX, lastY: event.clientY,
		active: false, changed: false, pressTimer: null, frame: 0
	}
	window.addEventListener('mousemove', onOptionDragMouseMove)
	window.addEventListener('mouseup', onOptionDragEnd)
	window.addEventListener('blur', onOptionDragEnd)
}

function onOptionListTouchStart(event) {
	if (spinning.value || optionDrag || !event.touches || event.touches.length !== 1) return
	const context = getOptionListContext(event.target)
	if (!context) return
	const touch = event.touches[0]
	const drag = {
		list: context.list, name: context.name, pointerType: 'touch', touchId: touch.identifier,
		startX: touch.clientX, startY: touch.clientY, lastX: touch.clientX, lastY: touch.clientY,
		active: false, changed: false, pressTimer: null, frame: 0
	}
	optionDrag = drag
	// 触屏用长按进入排序；长按前手指滑动超过阈值仍按正常滚动处理
	drag.pressTimer = setTimeout(() => {
		if (optionDrag !== drag) return
		drag.pressTimer = null
		activateOptionDrag()
	}, TOUCH_LONG_PRESS_DELAY)
	window.addEventListener('touchmove', onOptionDragTouchMove, { passive: false })
	window.addEventListener('touchend', onOptionDragTouchEnd)
	window.addEventListener('touchcancel', onOptionDragTouchEnd)
	window.addEventListener('blur', onOptionDragEnd)
}

function onOptionDragMouseMove(event) {
	if (!optionDrag || optionDrag.pointerType !== 'mouse') return
	event.preventDefault()
	optionDrag.lastX = event.clientX
	optionDrag.lastY = event.clientY
	if (!optionDrag.active) {
		if (Math.hypot(event.clientX - optionDrag.startX, event.clientY - optionDrag.startY) < DRAG_START_DISTANCE) return
		activateOptionDrag()
	}
	moveOptionToPointer(event.clientX, event.clientY)
}

function onOptionDragTouchMove(event) {
	if (!optionDrag || optionDrag.pointerType !== 'touch') return
	const touch = findTouch(event.touches, optionDrag.touchId)
	if (!touch) return
	optionDrag.lastX = touch.clientX
	optionDrag.lastY = touch.clientY
	if (!optionDrag.active) {
		if (Math.hypot(touch.clientX - optionDrag.startX, touch.clientY - optionDrag.startY) > TOUCH_SCROLL_DISTANCE) cancelOptionDrag()
		return
	}
	if (event.cancelable) event.preventDefault()
	moveOptionToPointer(touch.clientX, touch.clientY)
}

function onOptionDragTouchEnd(event) {
	if (!optionDrag || optionDrag.pointerType !== 'touch') return
	if (!findTouch(event.changedTouches, optionDrag.touchId)) return
	finishOptionDrag()
}

function onOptionDragEnd() {
	if (!optionDrag || optionDrag.pointerType !== 'mouse') return
	finishOptionDrag()
}

function activateOptionDrag() {
	if (!optionDrag || optionDrag.active) return
	optionDrag.active = true
	draggingOption.value = optionDrag.name
	startOptionAutoScroll()
}

function moveOptionToPointer(x, y) {
	if (!optionDrag) return
	const chips = Array.from(optionDrag.list.querySelectorAll('.option-chip'))
	if (chips.length < 2) return
	let nearestIndex = -1
	let nearestDistance = Infinity
	for (let index = 0; index < chips.length; index += 1) {
		const rect = chips[index].getBoundingClientRect()
		const dx = Math.max(rect.left - x, 0, x - rect.right)
		const dy = Math.max(rect.top - y, 0, y - rect.bottom)
		const distance = dx * dx + dy * dy
		if (distance < nearestDistance) {
			nearestDistance = distance
			nearestIndex = index
		}
	}
	const currentIndex = wheelOptions.value.indexOf(optionDrag.name)
	if (nearestIndex < 0 || currentIndex < 0 || nearestIndex === currentIndex) return
	wheelOptions.value = moveWheelOption(wheelOptions.value, currentIndex, nearestIndex)
	optionDrag.changed = true
}

function getPageScrollTarget(list) {
	let node = list ? list.parentElement : null
	while (node && node !== document.body && node !== document.documentElement) {
		const overflowY = window.getComputedStyle(node).overflowY
		if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight + 1) return node
		node = node.parentElement
	}
	return document.scrollingElement || document.documentElement
}

function scrollPageBy(target, delta) {
	if (!target) return false
	if (target === document.scrollingElement || target === document.documentElement || target === document.body) {
		const before = window.scrollY
		window.scrollBy(0, delta)
		return window.scrollY !== before
	}
	const before = target.scrollTop
	target.scrollTop = before + delta
	return target.scrollTop !== before
}

function startOptionAutoScroll() {
	if (!optionDrag || typeof window === 'undefined') return
	const scrollTarget = getPageScrollTarget(optionDrag.list)
	const isWindowScroll = !scrollTarget || scrollTarget === document.scrollingElement || scrollTarget === document.documentElement || scrollTarget === document.body
	const step = () => {
		if (!optionDrag || !optionDrag.active) return
		const top = isWindowScroll ? 0 : scrollTarget.getBoundingClientRect().top
		const bottom = isWindowScroll ? window.innerHeight : scrollTarget.getBoundingClientRect().bottom
		const y = optionDrag.lastY
		let delta = 0
		if (y < top + AUTO_SCROLL_EDGE) delta = -Math.min(18, Math.ceil((top + AUTO_SCROLL_EDGE - y) / 3))
		else if (y > bottom - AUTO_SCROLL_EDGE) delta = Math.min(18, Math.ceil((y - (bottom - AUTO_SCROLL_EDGE)) / 3))
		if (delta && scrollPageBy(scrollTarget, delta)) moveOptionToPointer(optionDrag.lastX, optionDrag.lastY)
		optionDrag.frame = window.requestAnimationFrame(step)
	}
	optionDrag.frame = window.requestAnimationFrame(step)
}

function teardownOptionDrag() {
	if (optionDrag) {
		if (optionDrag.pressTimer) clearTimeout(optionDrag.pressTimer)
		if (optionDrag.frame) window.cancelAnimationFrame(optionDrag.frame)
	}
	window.removeEventListener('mousemove', onOptionDragMouseMove)
	window.removeEventListener('mouseup', onOptionDragEnd)
	window.removeEventListener('touchmove', onOptionDragTouchMove)
	window.removeEventListener('touchend', onOptionDragTouchEnd)
	window.removeEventListener('touchcancel', onOptionDragTouchEnd)
	window.removeEventListener('blur', onOptionDragEnd)
	optionDrag = null
	draggingOption.value = ''
}

function cancelOptionDrag() {
	if (optionDrag) teardownOptionDrag()
}

function finishOptionDrag() {
	if (!optionDrag) return
	const reordered = optionDrag.active && optionDrag.changed
	teardownOptionDrag()
	if (!reordered) return
	optionsEdited = true
	if (!persistOptions()) showNotice('本机保存失败，调整后的顺序可能无法保留')
}
// #endif

function spinWheel() {
	if (spinning.value || wheelOptions.value.length < 2) return
	const option = pickRandomItem(wheelOptions.value)
	const winningIndex = wheelOptions.value.indexOf(option)
	if (winningIndex < 0) return
	wheelResult.value = ''
	spinning.value = true
	spinDuration.value = getReducedMotion() ? 650 : 5000
	wheelRotation.value = getNextWheelRotation(wheelRotation.value, winningIndex, wheelOptions.value.length, 6)
	if (spinTimer) clearTimeout(spinTimer)
	spinTimer = setTimeout(() => {
		wheelResult.value = option
		spinning.value = false
		spinTimer = null
	}, spinDuration.value + 100)
}

function getReducedMotion() {
	// #ifdef H5
	return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
	// #endif
	return false
}

function openRecipe(recipe) {
	if (recipe) activeRecipe.value = recipe
}

function goBack() {
	uni.navigateBack({ delta: 1, fail: () => uni.reLaunch({ url: '/pages/index/index' }) })
}

onBackPress(() => {
	if (!activeRecipe.value) return false
	activeRecipe.value = null
	return true
})

onBeforeUnmount(() => {
	if (spinTimer) clearTimeout(spinTimer)
	// #ifdef H5
	document.removeEventListener('mousedown', onOptionListMouseDown)
	document.removeEventListener('touchstart', onOptionListTouchStart)
	cancelOptionDrag()
	// #endif
})
</script>

<style scoped>
.wheel-page { min-height: 100vh; padding-bottom: calc(34px + env(safe-area-inset-bottom)); color: var(--archive-ink); background: var(--archive-paper); }
.page-topbar { display: flex; align-items: center; gap: 10px; max-width: 820px; margin: 0 auto; padding: calc(var(--status-bar-height, 0px) + 12px) 21px 12px; }
.back-button { display: flex; align-items: center; justify-content: center; width: 42px; height: 42px; margin: 0; padding: 11px; border-radius: 50%; background: #efebe2; transform: rotate(180deg); }
.back-button image, .back-button uni-image { width: 19px; height: 19px; }
.topbar-copy { display: flex; flex: 1; flex-direction: column; gap: 2px; }
.topbar-title { font-size: 15px; font-weight: 650; }
.topbar-note { color: var(--archive-soft); font-size: 10px; }
.topbar-stamp { display: flex; align-items: center; justify-content: center; width: 31px; height: 34px; border-radius: 9px 9px 9px 2px; color: #fffdf5; background: var(--archive-olive); font-family: 'STKaiti','KaiTi',serif; font-size: 21px; }
.page-content { max-width: 740px; margin: 0 auto; padding: 16px 20px 0; }
.intro { padding: 8px 2px 21px; }
.eyebrow { color: #a47b5f; font-family: Georgia,serif; font-size: 9px; letter-spacing: .15em; }
.page-title { display: block; margin-top: 9px; font-family: 'Songti SC','SimSun',serif; font-size: 28px; font-weight: 700; line-height: 1.45; }
.page-title text { color: var(--archive-tomato); }
.page-subtitle { display: block; margin-top: 7px; color: var(--archive-soft); font-size: 12px; }
.random-card { position: relative; display: flex; align-items: center; flex-wrap: wrap; gap: 12px; padding: 19px; border: 1px solid rgba(165, 139, 101, .15); border-radius: 14px; background: linear-gradient(135deg, #f1e9d9, #f5f0e6 70%); }
.random-copy { flex: 1; min-width: 175px; }
.card-kicker, .random-title, .random-subtitle { display: block; }
.card-kicker { color: #a47b5f; font-size: 10px; }
.random-title { margin-top: 4px; color: var(--archive-ink); font-size: 15px; font-weight: 650; }
.random-subtitle { margin-top: 5px; color: var(--archive-soft); font-size: 10px; }
.random-button { display: flex; align-items: center; justify-content: center; gap: 6px; min-height: 43px; margin: 0; padding: 9px 13px; border-radius: 8px; color: #fffdf5; background: #a86a4d; font-size: 11px; }
.random-button image, .random-button uni-image { width: 15px; height: 15px; filter: brightness(0) invert(1); }
.random-button:disabled { opacity: .55; }
.random-result { display: flex; align-items: center; gap: 10px; width: 100%; padding-top: 13px; border-top: 1px solid rgba(130, 106, 75, .16); }
.random-image { width: 58px; height: 58px; flex-shrink: 0; border-radius: 9px; background: #ded5c4; }
.random-result-copy { flex: 1; min-width: 0; }
.random-dish-name, .random-dish-meta { display: block; }
.random-dish-name { overflow-wrap: anywhere; color: var(--archive-ink); font-family: 'Songti SC','SimSun',serif; font-size: 17px; font-weight: 700; }
.random-dish-meta { margin-top: 5px; color: var(--archive-soft); font-size: 10px; line-height: 1.5; }
.random-add { display: flex; align-items: center; justify-content: center; width: 40px; height: 40px; flex-shrink: 0; margin: 0; padding: 11px; border-radius: 50%; color: var(--archive-olive); background: #e4e8db; }
.random-add image, .random-add uni-image { width: 18px; height: 18px; }
.random-open { min-height: 40px; margin: 0; padding: 8px 10px; border-radius: 7px; color: var(--archive-olive); background: #fffdf5; font-size: 10px; }
.wheel-section { margin-top: 31px; }
.section-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
.section-title, .section-subtitle { display: block; }
.section-title { font-size: 20px; font-weight: 650; letter-spacing: -.03em; }
.section-subtitle { margin-top: 5px; color: var(--archive-soft); font-size: 10px; }
.local-badge { padding: 6px 8px; border-radius: 6px; color: var(--archive-olive); background: #e8ece0; font-size: 9px; white-space: nowrap; }
.wheel-card { padding: 23px 18px 19px; border: 1px solid var(--archive-line); border-radius: 15px; background: #fffdf8; box-shadow: 0 10px 32px rgba(55, 48, 34, .045); text-align: center; }
.wheel-stage { position: relative; width: min(100%, 320px); margin: 0 auto; padding: 9px; border: 1px solid #e7dfd1; border-radius: 50%; background: #f7f1e7; box-shadow: 0 6px 15px rgba(73, 56, 39, .12), inset 0 0 0 4px rgba(255,255,255,.65); }
/* 用撑高垫片保持 1:1 正方形，不依赖 aspect-ratio，旧版手机 WebView 里转盘也能正常显示 */
.wheel-stage::before { content: ''; display: block; padding-top: 100%; }
.wheel-pointer { position: absolute; z-index: 3; top: -3px; left: calc(50% - 13px); display: flex; justify-content: center; width: 26px; height: 34px; filter: drop-shadow(0 2px 2px rgba(43, 37, 27, .24)); }
.wheel-pointer view, .wheel-pointer uni-view { width: 0; height: 0; border-top: 28px solid #fbf7ee; border-right: 13px solid transparent; border-left: 13px solid transparent; }
.wheel-disc { position: absolute; top: 11px; right: 11px; bottom: 11px; left: 11px; overflow: hidden; border: 4px solid #fffaf0; border-radius: 50%; box-shadow: inset 0 0 0 1px rgba(65, 58, 46, .13); transition: transform 5s cubic-bezier(.12,.76,.11,1); }
.wheel-disc.spinning { will-change: transform; }
.wheel-label-anchor { position: absolute; width: 0; height: 0; }
.wheel-label { display: block; width: 74px; overflow: hidden; color: #302d24; font-size: 10px; font-weight: 650; line-height: 1.4; text-align: center; text-overflow: ellipsis; white-space: nowrap; transform: translate(-50%, -50%); }
.wheel-label.wheel-label-number { width: 22px; font-size: 10px; letter-spacing: -.04em; }
.wheel-center { position: absolute; top: 50%; left: 50%; display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 1px; width: 78px; height: 78px; border: 4px solid #fffaf0; border-radius: 50%; color: var(--archive-olive); background: #f8f3e8; box-shadow: 0 2px 8px rgba(54, 44, 31, .18); font-family: 'Songti SC','SimSun',serif; font-size: 12px; font-weight: 700; transform: translate(-50%, -50%); }
.wheel-hint { display: block; min-height: 16px; margin-top: 17px; color: var(--archive-soft); font-size: 10px; }
.spin-button { display: flex; align-items: center; justify-content: center; gap: 8px; width: min(100%, 250px); min-height: 48px; margin: 12px auto 0; padding: 10px 16px; border-radius: 9px; color: #fffdf5; background: var(--archive-olive); font-size: 14px; font-weight: 650; letter-spacing: .04em; }
.spin-button image, .spin-button uni-image { width: 18px; height: 18px; filter: brightness(0) invert(1); }
.spin-button:disabled { opacity: .55; }
.wheel-result { display: flex; align-items: center; flex-direction: column; gap: 5px; margin-top: 18px; padding: 15px 10px 3px; border-top: 1px solid var(--archive-line); animation: result-in .35s ease-out both; }
.result-kicker { color: #a47b5f; font-size: 10px; letter-spacing: .06em; }
.result-number { color: var(--archive-soft); font-size: 10px; }
.result-name { max-width: 100%; overflow-wrap: anywhere; color: var(--archive-ink); font-family: 'Songti SC','SimSun',serif; font-size: 24px; font-weight: 700; line-height: 1.4; }
.result-note { color: var(--archive-soft); font-size: 10px; line-height: 1.7; }
.result-recipe-button { display: flex; align-items: center; gap: 4px; min-height: 38px; margin: 2px 0 0; padding: 7px 10px; color: var(--archive-olive); background: transparent; font-size: 11px; }
.result-recipe-button image, .result-recipe-button uni-image { width: 14px; height: 14px; }
.options-section { margin-top: 32px; }
.options-heading { margin-bottom: 13px; }
.add-form { display: flex; align-items: center; gap: 8px; padding: 7px; border: 1px solid var(--archive-line); border-radius: 10px; background: #fffdf8; }
.option-input { flex: 1; width: 0; min-width: 0; height: 43px; padding: 0 10px; color: var(--archive-ink); font-size: 12px; }
.add-button { display: flex; align-items: center; justify-content: center; gap: 5px; min-height: 41px; margin: 0; padding: 8px 12px; border-radius: 7px; color: #fffdf5; background: #a86a4d; font-size: 10px; white-space: nowrap; }
.add-button image, .add-button uni-image { width: 15px; height: 15px; filter: brightness(0) invert(1); }
.add-button:disabled, .add-from-library:disabled { opacity: .48; }
.add-from-library { display: flex; align-items: center; gap: 7px; min-height: 44px; margin: 6px 0 0; padding: 6px 7px; color: var(--archive-olive); background: transparent; font-size: 10px; }
.library-actions { display: flex; align-items: center; gap: 6px; margin-top: 6px; }
.choose-from-library { display: flex; align-items: center; gap: 6px; min-height: 44px; margin: 0; padding: 6px 7px; color: var(--archive-olive); background: transparent; font-size: 10px; white-space: nowrap; }
.choose-from-library image, .choose-from-library uni-image { width: 17px; height: 17px; }
.library-actions .add-from-library { flex: 1; margin: 0; }
.add-from-library image, .add-from-library uni-image { width: 17px; height: 17px; }
.add-from-library-note { color: var(--archive-soft); font-size: 9px; }
.option-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-top: 12px; }
.option-chip { display: flex; align-items: center; gap: 8px; min-width: 0; min-height: 44px; padding: 5px 7px 5px 10px; border: 1px solid rgba(113,108,97,.12); border-radius: 8px; background: #f5f1e9; }
.option-chip-winner { border-color: var(--archive-olive); background: #e8ece0; }
.option-number { color: #a47b5f; font-family: Georgia,serif; font-size: 9px; }
.option-name { flex: 1; min-width: 0; overflow: hidden; color: var(--archive-ink); font-size: 10px; text-overflow: ellipsis; white-space: nowrap; }
.remove-option { display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; flex-shrink: 0; margin: 0; padding: 9px; border-radius: 50%; background: transparent; }
.remove-option image, .remove-option uni-image { width: 13px; height: 13px; opacity: .55; }
.empty-options { display: flex; align-items: center; flex-direction: column; gap: 5px; padding: 27px 12px; border: 1px dashed #d9d2c4; border-radius: 10px; color: var(--archive-soft); background: rgba(255, 253, 248, .55); }
.empty-mark { color: #b8875e; font-size: 21px; }
.empty-title { color: var(--archive-ink); font-size: 12px; font-weight: 600; }
.empty-copy { font-size: 10px; }
.storage-note { display: block; margin-top: 13px; color: var(--archive-soft); font-size: 9px; text-align: center; }
.signoff { padding: 35px 0 12px; color: #9b8975; font-family: 'Songti SC','SimSun',serif; font-size: 14px; text-align: center; }
@keyframes result-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
@media (min-width: 700px) { .page-topbar { padding-top: 20px; } .page-content { padding-top: 22px; } .page-title { font-size: 38px; } .wheel-card { padding: 28px; } .wheel-stage { width: 340px; } .wheel-label { font-size: 12px; } }
@media (max-width: 360px) { .page-content { padding-right: 15px; padding-left: 15px; } .random-card { padding: 15px; } .random-button { padding-right: 10px; padding-left: 10px; } .random-result { flex-wrap: wrap; } .random-result-copy { min-width: 100px; } .random-open { margin-left: auto; } .wheel-card { padding-right: 12px; padding-left: 12px; } .wheel-center { width: 68px; height: 68px; } .wheel-label { width: 65px; font-size: 9px; } .option-list { gap: 6px; } .option-chip { gap: 5px; padding-left: 7px; } }
@media (prefers-reduced-motion: reduce) { .wheel-page .wheel-disc { transition: transform .65s cubic-bezier(.12,.76,.11,1) !important; animation: none !important; } .wheel-result { animation: none; } }

.wheel-page { background: transparent; padding-bottom: 25px; }
.page-content { max-width: 1280px; padding: 0 40px; }
.intro { position: relative; padding: 28px 0 38px; }
.wheel-back { margin-bottom: 18px; font-size: 11px; }
.eyebrow { display: block; color: var(--archive-olive); font-size: 10px; font-family: 'Courier New', monospace; }
.page-title { font-family: inherit; font-size: clamp(39px,5vw,62px); line-height: 1.25; margin-top: 20px; letter-spacing: -.06em; font-weight: 850; }
.page-title text { display: inline-block; padding: 0 12px 4px; margin-left: 10px; color: #fff7df; background: var(--archive-tomato); transform: rotate(-3deg); }
.page-subtitle { margin-top: 19px; font-size: 13px; }
.luck-workspace { display: grid; grid-template-columns: 1.03fr .97fr; gap: 42px; align-items: start; }
.wheel-section { margin-top: 0; }
.wheel-section .section-heading { padding: 0 5px; margin-bottom: 20px; }
.section-title { font-family: 'Songti SC', serif; font-size: 25px; }
.section-subtitle { font-size: 11px; }
.local-badge { border-radius: 0; padding: 6px 10px; background: #dfe6d1; font-size: 9px; transform: rotate(3deg); }
@media (max-width: 760px) { .local-badge { padding: 5px 9px; background: #cfdcc0; color: #1f3a2b; font-size: 11px; font-weight: 600; letter-spacing: .02em; transform: none; } }
.wheel-card { position: relative; padding: 37px 30px 28px; border: 1px solid #aab99e; border-radius: 0; background: #e3e8d8; box-shadow: 6px 7px 0 #252c2518; }
.wheel-card::before { content: ''; position: absolute; width: 92px; height: 24px; top: -12px; left: 38%; background: #dcc28e99; transform: rotate(-5deg); }
.wheel-stage { width: min(100%, 340px); padding: 11px; border: 2px solid #2c503c; background: #f4e9c4; box-shadow: 0 0 0 5px #a5b594, 0 0 0 6px #74856d; }
.wheel-disc { border: 4px solid #fff7e6; }
.wheel-pointer view { border-top-color: #d94b35; }
.wheel-center { border: 4px solid #fff7e6; background: var(--archive-olive); color: #fff7e6; }
.spin-button { margin-top: 17px; min-height: 50px; border: 1px solid #252c25; border-radius: 0; background: var(--archive-tomato); box-shadow: 4px 4px 0 #252c25; }
.wheel-hint { margin-top: 25px; font-size: 11px; }
.wheel-result { border-top: 1px dashed #aab99e; }
.result-name { color: var(--archive-tomato); }
.luck-notes { padding-top: 5px; }
.random-card { border: 1px solid #d2bd83; border-radius: 0; background: #ead99f; padding: 24px; transform: rotate(1deg); box-shadow: 4px 4px 0 #252c250e; }
.card-kicker { color: #7e6b3e; font-size: 11px; }
.random-title { font-family: 'Songti SC', serif; font-size: 22px; line-height: 1.5; }
.random-subtitle { font-size: 10px; margin-top: 8px; }
.random-button { border-radius: 0; border: 1px solid #252c25; background: #f9f4e5; color: var(--archive-ink); box-shadow: 2px 2px 0 #252c25; }
.random-button image { filter: none; }
.random-image, .random-add, .random-open { border-radius: 0; }
.options-section { margin-top: 30px; padding: 25px; background: #fffcf2; border: 1px solid var(--archive-line); box-shadow: 4px 5px 0 #252c250f; transform: rotate(-.5deg); }
.options-heading .section-title { font-size: 23px; }
.add-form { border-radius: 0; border: 1px solid #aab99e; padding: 5px; background: #f5f2e4; }
.add-button { border-radius: 0; background: var(--archive-olive); }
.option-input { font-size: 11px; padding: 0 6px; }
.library-actions { flex-wrap: wrap; gap: 2px 12px; }
.choose-from-library, .add-from-library { padding-left: 0; padding-right: 0; font-size: 10px; }
.add-from-library-note { display: none; }
.option-chip { border: 1px solid #cfd2bd; border-radius: 0; padding: 6px 6px 6px 10px; background: #f2efdf; }
.option-chip:nth-child(3n) { background: #e3e8d8; }
.option-chip-winner { border-color: var(--archive-tomato); background: #f1d5c4; }
.option-number { color: var(--archive-tomato); }
.empty-options { border-radius: 0; }
.signoff { padding: 39px 0 15px; color: var(--archive-olive); font-size: 18px; font-family: 'KaiTi', serif; }
@media (max-width: 760px) { .wheel-page { padding-bottom: calc(100px + env(safe-area-inset-bottom)); } .page-content { padding: 0 22px; } .intro { padding: 20px 0 30px; } .wheel-back { margin-bottom: 14px; } .page-title { font-size: 43px; margin-top: 17px; } .page-title text { display: table; margin: 9px 0 0; } .page-subtitle { font-size: 12px; } .luck-workspace { grid-template-columns: 1fr; gap: 30px; } .wheel-card { padding: 30px 20px 25px; } .wheel-stage { max-width: 290px; } .wheel-section .section-heading { margin-bottom: 20px; } .random-card { padding: 21px 18px; } .random-title { font-size: 20px; } .random-copy { min-width: 155px; } .options-section { padding: 24px 17px; } .options-heading .section-title { font-size: 23px; } .random-result { flex-wrap: wrap; } .random-result-copy { min-width: 130px; } .random-dish-name { font-size: 18px; } .random-open { min-width: 80px; } }
.sort-hint { display: block; margin-top: 13px; color: var(--archive-soft); font-size: 10px; line-height: 1.6; }
.sort-hint + .option-list { margin-top: 6px; }
.option-list .option-chip { cursor: grab; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; transition: border-color .16s ease, background-color .16s ease, box-shadow .16s ease, transform .16s ease; }
.option-list.option-list-sorting, .option-list-sorting .option-chip { cursor: grabbing; }
.option-chip.option-chip-dragging { position: relative; z-index: 3; border-color: var(--archive-olive); background: #fff8e6; box-shadow: 4px 6px 0 rgba(37, 44, 37, .18); cursor: grabbing; transform: translateY(-2px) scale(1.035) rotate(-1deg); transition: none; }
@media (prefers-reduced-motion: reduce) { .option-list .option-chip { transition: none; } .option-chip.option-chip-dragging { transform: none; } }
</style>
