<template>
	<!-- ===== 悬浮纸签（面板打开时隐藏，避免从遮罩下透出） ===== -->
	<view
		v-if="!visible"
		class="ai-fab"
		:class="{ 'ai-fab-dragging': fabDragging, 'ai-fab-snapping': fabSnapping, 'ai-fab-left': fabEdgeSide === 'left' }"
		:style="fabStyle"
		@pointerdown.stop.prevent="startFabDrag"
		@pointermove.stop="moveFabDrag"
		@pointerup.stop="endFabDrag"
		@pointercancel.stop="endFabDrag"
		@touchstart.stop="startFabDrag"
		@touchmove.stop="moveFabDrag"
		@touchend.stop="endFabDrag"
		@touchcancel.stop="endFabDrag"
	>

		<button role="button" tabindex="0" class="ai-dock-action ai-dock-ask" aria-label="打开选菜助手" @tap.stop="handleFabTap">
			<image class="ai-dock-icon" src="/static/icons/message-circle-more.svg" mode="aspectFit" />
		</button>
	</view>

	<!-- ===== 对话面板 =====
	     从底部升起的整屏宽面板：输入条贴近拇指，长列表有足够空间。
	     遮罩不参与点击关闭——对话里点空白处收起会误伤正在读的长回复。 -->
	<view v-else class="ai-overlay">
		<view ref="assistantPanel" class="ai-panel" role="dialog" aria-modal="true" aria-label="选菜助手" tabindex="-1">
			<!-- 头部：只留标题与两个动作，不堆说明文字 -->
			<view class="ai-head">
				<view class="ai-head-main">
					<text class="ai-head-title">今天，做点什么？</text><text class="ai-head-sub">说说手头食材，帮你挑一顿好饭。</text>
				</view>
				<view class="ai-head-actions">
					<button role="button" tabindex="0" v-if="messages.length" class="ai-head-button" :disabled="parsing" @tap="$emit('reset-chat')">
						<text>新对话</text>
					</button>
					<button role="button" tabindex="0" class="ai-head-button ai-head-close" aria-label="关闭选菜助手" @tap="$emit('close')"><image class="ui-icon" src="/static/icons/x.svg" mode="aspectFit" aria-hidden="true" /></button>
				</view>
			</view>

			<view class="ai-modes">
				<button role="button" tabindex="0" class="ai-mode" :class="{ active: mode === 'meal' }" @tap="$emit('mode-change', 'meal')">按食材选菜</button>
				<button role="button" tabindex="0" class="ai-mode" :class="{ active: mode === 'conditions' }" @tap="$emit('mode-change', 'conditions')">填写筛选条件</button>
			</view>

			<!-- 消息流 -->
			<scroll-view
				class="ai-stream"
				scroll-y
				:scroll-top="scrollTop"
				:scroll-with-animation="false"
				:show-scrollbar="false"
			>
				<!-- 空状态：只给引导语与几个可点的例子 -->
				<view v-if="!messages.length" class="ai-empty">
					<view class="ai-welcome-icon"><image src="/static/icons/sparkles-selected.svg" mode="aspectFit" /></view><text class="ai-empty-title">{{ mode === 'meal' ? '打开冰箱，灵感就来了。' : '这顿饭，按你的节奏来。' }}</text>
					<text class="ai-empty-hint">{{ mode === 'meal' ? '说说冰箱里有什么，直接选菜、查看做法。数量和用完的调料也可以一起说。' : '说人数、用时和口味，帮你填好首页的筛选条件。' }}</text>
					<view class="ai-phrase-row">
						<button role="button" tabindex="0"
							v-for="phrase in quickPhrases"
							:key="phrase"
							class="ai-phrase"
							@tap="usePhrase(phrase)"
						>
							<text>{{ phrase }}</text><image class="ai-phrase-arrow" src="/static/icons/chevron-right.svg" mode="aspectFit" />
						</button>
					</view>
				</view>

				<!-- 对话气泡：用户靠右（番茄红），AI 靠左（纸白） -->
				<view
					v-for="item in messages"
					:key="item.id"
					class="ai-row"
					:class="item.role === 'user' ? 'ai-row-user' : 'ai-row-ai'"
				>
					<view
						class="ai-bubble"
						:class="[
							item.role === 'user' ? 'ai-bubble-user' : 'ai-bubble-ai',
							item.error ? 'ai-bubble-error' : ''
						]"
					>
						<image
							v-if="item.image"
							class="ai-bubble-image"
							:src="item.image"
							mode="aspectFill"
						/>
						<view v-if="item.pending" class="ai-waiting">
							<view class="ai-typing"><view class="ai-dot" /><view class="ai-dot" /><view class="ai-dot" /></view>
							<text class="ai-pending-hint">{{ mode === 'meal' ? '正在根据食材选菜，请稍等…' : '正在整理条件…' }}</text>
							<text v-if="item.taskId" class="ai-task-id">任务 {{ item.taskId }}</text>
							<text v-if="slowWaiting" class="ai-pending-slow">还在处理，模型有时需要半分钟，可以再等一会</text>
							<button role="button" tabindex="0" class="ai-cancel" @tap="$emit('cancel')">放弃等待</button>
						</view>
						<text v-else-if="item.text" class="ai-bubble-text">{{ item.text }}</text>
						<view v-if="item.degraded" class="ai-degraded">
							<text class="ai-degraded-text">规则匹配结果（选菜服务暂不可用，本次暂不支持换一道）</text>
						</view>
						<view v-if="item.error" class="ai-bubble-actions">
							<button role="button" tabindex="0" class="ai-bubble-action" :disabled="parsing" @tap="$emit('retry')">重试</button>
							<button role="button" tabindex="0" class="ai-bubble-action" @tap="$emit('manual')">去菜谱库自己挑</button>
						</view>
						<view v-if="item.dishes?.length" class="ai-meal-list">
							<text class="ai-meal-label">食材种类齐全</text>
							<view v-for="dish in item.dishes" :key="dish.recipeId" class="ai-meal-card">
								<button role="button" tabindex="0" class="ai-dish-open" @tap="$emit('recipe', dish)">
									<text>{{ dish.name }}</text><text class="ai-dish-time">{{ dish.minutes }}分钟 · 看做法 ↗</text>
								</button>
								<text class="ai-meal-note">已有：{{ dish.have.join('、') }}</text>
								<text class="ai-meal-note">{{ dish.reason }}</text>
								<button role="button" tabindex="0" class="ai-dish-save" :class="{ saved: isSaved(dish.recipeId) }" @tap.stop="$emit('save', dish)">{{ isSaved(dish.recipeId) ? '已收藏' : '收藏' }}</button>
							</view>
						</view>
						<view v-if="item.suggestions?.length" class="ai-meal-list">
							<text class="ai-meal-label ai-supply-label">需要补充后再做</text>
							<view v-for="dish in item.suggestions" :key="dish.recipeId" class="ai-meal-card ai-meal-partial">
								<button role="button" tabindex="0" class="ai-dish-open" @tap="$emit('recipe', dish)">
									<text>{{ dish.name }}</text><text class="ai-dish-time">{{ dish.minutes }}分钟 · 看做法 ↗</text>
								</button>
								<text v-if="dish.missing.length" class="ai-meal-warning">缺少：{{ dish.missing.join('、') }}</text>
								<text v-for="short in dish.portionShort" :key="short.name" class="ai-meal-warning">{{ short.name }}不足：需{{ short.need }}{{ short.unit }}，现有{{ short.have }}{{ short.unit }}</text>
								<button role="button" tabindex="0" class="ai-dish-save" :class="{ saved: isSaved(dish.recipeId) }" @tap.stop="$emit('save', dish)">{{ isSaved(dish.recipeId) ? '已收藏' : '收藏' }}</button>
							</view>
						</view>
					</view>
				</view>

				<!-- 滚动锚点：仅用于给消息流留出一点底部留白 -->
				<view class="ai-stream-end" />
			</scroll-view>

			<view v-if="mode === 'meal' && canSwap" class="ai-meal-actions">
				<button role="button" tabindex="0" class="ai-swap" :disabled="parsing" @tap="$emit('send', { action: 'swap' })">换一道</button>
				<text class="ai-swap-hint">沿用这次食材，避开已经推荐的菜</text>
			</view>

			<!-- 待发送的图片：可以先挂上、再补一句说明 -->
			<view v-if="photoPath" class="ai-attach">
				<image class="ai-attach-thumb" :src="photoPath" mode="aspectFill" />
				<text class="ai-attach-name">已选图片</text>
				<view class="ai-attach-clear" @tap="clearPhoto"><text>移除</text></view>
			</view>

			<!-- 输入条 -->
			<view class="ai-composer">
				<button role="button" tabindex="0" v-if="mode === 'conditions'" class="ai-composer-photo" :disabled="parsing" aria-label="选择食材图片" @tap="pickPhoto"><image class="ui-icon" src="/static/icons/camera.svg" mode="aspectFit" aria-hidden="true" /></button>
				<view class="ai-composer-field">
					<input
						class="ai-composer-input"
						type="text"
						v-model="draft"
						:disabled="parsing"
						:placeholder="mode === 'meal' ? '有什么食材？几个人吃？' : '人数、用时和口味'"
						placeholder-style="color: #666d65"
						aria-label="输入食材或用餐要求"
						:maxlength="AI_MAX_LEN"
						confirm-type="send"
						@confirm="sendText"
					/>
				</view>
				<button role="button" tabindex="0"
					class="ai-send"
					:disabled="!canSend"
					aria-label="发送消息"
					:class="{ disabled: !canSend }"
					@tap="sendText"
				>
					<image class="ui-icon" src="/static/icons/arrow-up-light.svg" mode="aspectFit" aria-hidden="true" />
				</button>
			</view>
		</view>
	</view>
</template>

<script setup>
/**
 * AI 助手悬浮窗（对话流形态）
 *
 * 形态：右下角常驻悬浮球 → 点击从底部升起对话面板。
 *
 * 与上一版（表单式面板）的区别：
 *  - 解析成功**不再自动收起**。多轮对话的前提是面板留着，用户才能接着说
 *    「再快一点」「换成素的」；收起由用户主动点 ✕ 决定；
 *  - 提示条改由页面在「关闭面板时」展示——那才是用户回到表单、想看「填了什么」的时刻。
 *
 * 职责边界：
 *  - 本组件只负责「输入与呈现」：草稿文本、待发图片、气泡渲染、滚到底；
 *  - 对话状态与请求归 useRecommendation（`messages` / `parsing`），组件不碰云端；
 *  - 可见性由页面持有，因为「关闭时展示提示条」需要页面拿到最终条件。
 */
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { choosePhoto } from '../utils/image.js'

/** 输入长度上限，与云函数的 maxText 保持一致 */
const AI_MAX_LEN = 120

/** 快捷语句：覆盖最常见场景，点一下即作为一条用户消息发出 */
const QUICK_PHRASES = [
	'两个人吃，清淡点，30分钟内',
	'一个人，快手菜，20分钟搞定',
	'高蛋白，健身餐，别超过40分钟',
	'不吃辣，不要花生'
]
const MEAL_PHRASES = [
	'有两个番茄和三个鸡蛋，两个人吃',
	'有土豆和鸡胸肉，30分钟内',
	'有豆腐和葱，生抽用完了'
]
const quickPhrases = computed(() => props.mode === 'meal' ? MEAL_PHRASES : QUICK_PHRASES)

const props = defineProps({
	/** 面板是否可见（悬浮球在面板打开时隐藏） */
	visible: { type: Boolean, default: false },
	mode: { type: String, default: 'meal' },
	canSwap: { type: Boolean, default: false },
	/** 已收藏的菜谱编号：结果卡片据此显示「已收藏 / 收藏」 */
	savedIds: { type: Array, default: () => [] },
	/** 正在等待 AI 回话 */
	parsing: { type: Boolean, default: false },
	/** 对话消息流：[{ id, role, text, image, error, pending }] */
	messages: { type: Array, default: () => [] }
})

const emit = defineEmits(['open', 'close', 'send', 'reset-chat', 'mode-change', 'recipe', 'cancel', 'save', 'manual', 'retry'])

function isSaved(recipeId) {
	return Boolean(recipeId) && props.savedIds.includes(recipeId)
}

/** 等待超过 8 秒后补一句说明：模型调用可能到几十秒，只有三点动画会让人以为卡住 */
const slowWaiting = ref(false)
let slowTimer = null
watch(
	() => props.parsing,
	(v) => {
		clearTimeout(slowTimer)
		if (v) slowTimer = setTimeout(() => { slowWaiting.value = true }, 8000)
		else slowWaiting.value = false
	}
)


/** 输入框草稿（组件内部状态，不写入表单草稿） */
const draft = ref('')
/** 待发送图片的本地路径，仅用于预览 */
const photoPath = ref('')
watch(() => props.mode, () => {
	draft.value = ''
	photoPath.value = ''
})

/** 悬浮纸签位置：首次使用沿用 CSS 默认位，拖动后改用 viewport 坐标并持久化。 */
const FAB_STORAGE_KEY = 'ai-assistant-dock-position'
const FAB_WIDTH = 56
const FAB_HEIGHT = 56
const FAB_EDGE_GAP = 0
const FAB_BOTTOM_GAP = 100
const fabPosition = ref({ x: null, y: null })
const fabEdgeSide = ref('right')
const fabDragging = ref(false)
const fabSnapping = ref(false)
const fabMoved = ref(false)
const suppressFabTap = ref(false)
const fabDrag = {
	startX: 0,
	startY: 0,
	originX: 0,
	originY: 0,
	viewportWidth: 0,
	viewportHeight: 0
}
const fabStyle = computed(() => {
	if (fabPosition.value.x === null || fabPosition.value.y === null) return {}
	return {
		left: `${fabPosition.value.x}px`,
		top: `${fabPosition.value.y}px`,
		right: 'auto',
		bottom: 'auto'
	}
})

onMounted(() => {
	try {
		const saved = uni.getStorageSync(FAB_STORAGE_KEY)
		if (saved && Number.isFinite(Number(saved.x)) && Number.isFinite(Number(saved.y))) {
			const viewport = getViewport()
			fabPosition.value = clampFabPosition(Number(saved.x), Number(saved.y), viewport)
			fabEdgeSide.value = fabPosition.value.x + FAB_WIDTH / 2 < viewport.width / 2 ? 'left' : 'right'
		}
	} catch (error) {
		// 本地存储不可用时回退到 CSS 默认位置，不影响悬浮入口使用。
	}
})

function getViewport() {
	if (typeof window !== 'undefined') {
		return { width: window.innerWidth, height: window.innerHeight }
	}
	const systemInfo = uni.getSystemInfoSync()
	return { width: systemInfo.windowWidth, height: systemInfo.windowHeight }
}

function clampFabPosition(x, y, viewport = getViewport()) {
	return {
		x: Math.min(Math.max(x, FAB_EDGE_GAP), Math.max(FAB_EDGE_GAP, viewport.width - FAB_WIDTH - FAB_EDGE_GAP)),
		y: Math.min(Math.max(y, FAB_EDGE_GAP), Math.max(FAB_EDGE_GAP, viewport.height - FAB_HEIGHT - FAB_BOTTOM_GAP))
	}
}

function getTouchPoint(event) {
	if (Number.isFinite(event.clientX) && Number.isFinite(event.clientY)) {
		return { x: event.clientX, y: event.clientY }
	}
	const touch = event.touches?.[0] || event.changedTouches?.[0]
	return touch ? { x: touch.clientX ?? touch.pageX, y: touch.clientY ?? touch.pageY } : null
}

function getFabOrigin(viewport) {
	if (fabPosition.value.x !== null && fabPosition.value.y !== null) return fabPosition.value
	return {
		x: fabEdgeSide.value === 'left' ? FAB_EDGE_GAP : viewport.width - FAB_WIDTH - FAB_EDGE_GAP,
		y: viewport.height - FAB_HEIGHT - FAB_BOTTOM_GAP
	}
}

function startFabDrag(event) {
	const point = getTouchPoint(event)
	if (!point) return
	if (Number.isFinite(event.pointerId) && event.currentTarget?.setPointerCapture) {
		event.currentTarget.setPointerCapture(event.pointerId)
	}
	fabSnapping.value = false
	const viewport = getViewport()
	const origin = getFabOrigin(viewport)
	fabDrag.startX = point.x
	fabDrag.startY = point.y
	fabDrag.originX = origin.x
	fabDrag.originY = origin.y
	fabDrag.viewportWidth = viewport.width
	fabDrag.viewportHeight = viewport.height
	fabMoved.value = false
	fabDragging.value = true
}

function moveFabDrag(event) {
	if (!fabDragging.value) return
	const point = getTouchPoint(event)
	if (!point) return
	const deltaX = point.x - fabDrag.startX
	const deltaY = point.y - fabDrag.startY
	if (Math.abs(deltaX) > 8 || Math.abs(deltaY) > 8) fabMoved.value = true
	const next = clampFabPosition(
		fabDrag.originX + deltaX,
		fabDrag.originY + deltaY,
		{ width: fabDrag.viewportWidth, height: fabDrag.viewportHeight }
	)
	fabPosition.value = next
}

function endFabDrag(event) {
	if (!fabDragging.value) return
	// pointer capture 让拖动离开纸签后仍能收到移动事件，松手时释放它。
	if (Number.isFinite(event?.pointerId) && event.currentTarget?.releasePointerCapture) {
		event.currentTarget.releasePointerCapture(event.pointerId)
	}
	fabDragging.value = false
	if (!fabMoved.value) return

	const viewport = getViewport()
	const current = clampFabPosition(fabPosition.value.x, fabPosition.value.y, viewport)
	const snappedX = current.x + FAB_WIDTH / 2 < viewport.width / 2
	fabEdgeSide.value = snappedX ? 'left' : 'right'
	fabPosition.value = {
		x: snappedX ? FAB_EDGE_GAP : viewport.width - FAB_WIDTH - FAB_EDGE_GAP,
		y: current.y
	}
	fabSnapping.value = true
	setTimeout(() => { fabSnapping.value = false }, 280)
	try {
		uni.setStorageSync(FAB_STORAGE_KEY, fabPosition.value)
	} catch (error) {
		// 位置记忆失败时仍保留本次会话中的位置。
	}
	suppressFabTap.value = true
	setTimeout(() => { suppressFabTap.value = false }, 160)
}

function handleFabTap() {
	if (suppressFabTap.value || fabMoved.value) return
	emit('open')
}

function scrollToHome() {
	if (suppressFabTap.value || fabMoved.value) return
	uni.pageScrollTo({ scrollTop: 0, duration: 320 })
}

/**
 * 触发「滚到底」的哨兵值。
 *
 * 不用 `scroll-into-view` + 底部锚点：实测 uni-app H5 下锚点 id 变化后滚动位置纹丝不动
 * （scrollTop 恒为 0，而 scrollMax 已涨到 429，消息被压在输入条后面）。
 * `scroll-top` 是 scroll-view 的核心属性、三端一致，但**只在值变化时才应用**，
 * 所以这里每次自增一个远大于任何真实高度的值——浏览器会把超出的部分夹到最大值，
 * 效果就是稳定滚到底。面板关闭时归零，避免无意义地一直累加。
 */
const scrollTop = ref(0)
const SCROLL_SENTINEL = 100000
let scrollTimer
onUnmounted(() => clearTimeout(scrollTimer))

/** 消息数量或「等待中」状态一变就滚到底：气泡是随后才长高的，必须等一次 DOM 更新 */
watch(
	() => [props.messages.length, props.parsing, props.mode, props.visible],
	() => {
		clearTimeout(scrollTimer)
		if (!props.visible) return
		nextTick(() => {
			scrollTop.value += SCROLL_SENTINEL
			// uni-scroll-view 会在自己的更新周期重新测量内容高度，
			// 卡片展开后再滚一次，避免按“等待中”气泡的旧高度停在半截。
			scrollTimer = setTimeout(() => {
				if (props.visible) scrollTop.value += SCROLL_SENTINEL
			}, 120)
		})
	}
)

const canSend = computed(() => !props.parsing && (!!draft.value.trim() || !!photoPath.value))

/** 面板关闭时清掉输入残留（对话本身保留，重开还能接着聊） */
watch(
	() => props.visible,
	(value) => {
		if (!value) {
			draft.value = ''
			photoPath.value = ''
			// 归零哨兵：重开时从「贴顶」开始，再按需滚到底
			scrollTop.value = 0
		}
	}
)

/** 快捷语句：直接作为一条消息发出，不落进输入框再让用户按一次发送 */
function usePhrase(phrase) {
	if (props.parsing) return
	emit('send', { text: phrase })
}

function sendText() {
	if (!canSend.value) return
	const text = draft.value.trim()
	const path = photoPath.value
	draft.value = ''
	photoPath.value = ''
	emit('send', { text, path })
}

/** 选图：先挂到输入条上方预览，用户可补一句话再一起发出去 */
async function pickPhoto() {
	if (props.parsing) return
	const path = await choosePhoto()
	if (!path) return
	photoPath.value = path
}

function clearPhoto() {
	photoPath.value = ''
}

const assistantPanel = ref(null)
// #ifdef H5
let assistantPreviousFocus = null
let assistantPreviousOverflow = ''
let assistantLocked = false
function unlockAssistant() {
 if (!assistantLocked) return
 document.removeEventListener('keydown', assistantKeys, true)
 document.body.style.overflow = assistantPreviousOverflow
 assistantLocked = false
 assistantPreviousFocus?.focus?.({preventScroll:true})
}
watch(() => props.visible, async visible => {
 if (visible) {
  assistantPreviousFocus = document.activeElement
  assistantPreviousOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'; assistantLocked = true
  document.addEventListener('keydown', assistantKeys, true)
  await nextTick()
  const node=assistantPanel.value?.$el || assistantPanel.value
  node?.focus?.({preventScroll:true})
 } else unlockAssistant()
})
onUnmounted(unlockAssistant)
// #endif
function assistantKeys(event) {
 // #ifdef H5
 if (document.querySelector('.detail-panel')) return
 if (event.key === 'Escape') { event.stopPropagation(); event.preventDefault(); emit('close'); return }
 if (event.key !== 'Tab') return
 const node=assistantPanel.value?.$el || assistantPanel.value
 const items=[...(node?.querySelectorAll('uni-button,button,input') || [])].filter(n => n.getClientRects().length && !n.hasAttribute('disabled'))
 const first=items[0],last=items[items.length-1]
 if (event.shiftKey && (document.activeElement===first || document.activeElement===node)) { event.preventDefault(); last?.focus() }
 else if (!event.shiftKey && (document.activeElement===last || document.activeElement===node)) { event.preventDefault(); first?.focus() }
 // #endif
}

</script>

<style scoped>
.ui-icon { display: block; width: 22px; height: 22px; flex-shrink: 0; }
.ai-fab { position: fixed; right: 0; bottom: calc(100px + env(safe-area-inset-bottom)); z-index: 500; width: 56px; height: 56px; display: flex; align-items: center; justify-content: center; touch-action: none; user-select: none; }
.ai-dock-action { display: flex; align-items: center; justify-content: center; width: 48px; height: 48px; margin: 0; padding: 0; border: 1px solid var(--archive-line); border-radius: 16px; background: #fff; }
.ai-dock-icon { width: 24px; height: 24px; }
.ai-fab-snapping { transition: left .2s ease-out, top .2s ease-out; }
.ai-overlay { position: fixed; inset: 0; z-index: 1200; display: flex; background: var(--archive-paper); }
.ai-panel { display: flex; flex-direction: column; width: 100%; height: 100%; min-height: 0; overflow: hidden; background: var(--archive-paper); }
.ai-head { display: flex; flex-shrink: 0; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 12px 10px 20px; background: #fffefa; }
/* #ifndef H5 */
.ai-head { padding-top: calc(var(--status-bar-height) + 10px); }
/* #endif */
.ai-head-main { min-width: 0; }
.ai-head-title { display: block; color: var(--archive-ink); font-size: 21px; font-weight: 700; }
.ai-head-actions { display: flex; align-items: center; flex-shrink: 0; }
.ai-head-button { display: flex; align-items: center; justify-content: center; min-width: 48px; min-height: 48px; margin: 0; padding: 0 10px; border-radius: 10px; background: transparent; color: var(--archive-olive); font-size: 14px; }
.ai-modes { display: flex; flex-shrink: 0; gap: 4px; padding: 4px; margin: 0 16px 12px; border: 1px solid var(--archive-line); border-radius: 12px; background: #fffefa; }
.ai-mode { display: flex; flex: 1; align-items: center; justify-content: center; min-width: 0; min-height: 48px; margin: 0; padding: 0 6px; border-radius: 9px; color: var(--archive-soft); background: transparent; font-size: 14px; }
.ai-mode.active { color: #fff; background: var(--archive-olive); font-weight: 600; }
.ai-stream { flex: 1; height: 0; min-height: 0; padding: 0 16px; }
.ai-empty { padding: 26px 4px; }
.ai-empty-title { display: block; color: var(--archive-ink); font-family: 'Songti SC', serif; font-size: 24px; font-weight: 700; line-height: 1.5; }
.ai-empty-hint { display: block; margin-top: 12px; color: var(--archive-soft); font-size: 15px; line-height: 1.8; }
.ai-phrase-row { display: flex; flex-direction: column; gap: 10px; margin-top: 24px; }
.ai-phrase { display: flex; align-items: center; min-height: 56px; margin: 0; padding: 14px 16px; border: 1px solid var(--archive-line); border-radius: 12px; background: #fffefa; color: var(--archive-ink); font-size: 15px; text-align: left; line-height: 1.6; }
.ai-row { display: flex; margin-top: 16px; }
.ai-row-user { justify-content: flex-end; }
.ai-bubble { max-width: 100%; padding: 14px 16px; border-radius: 14px; }
.ai-bubble-user { max-width: 88%; color: #fff; background: var(--archive-olive); border-bottom-right-radius: 4px; }
.ai-bubble-ai { width: 100%; background: #fffefa; border-bottom-left-radius: 4px; }
.ai-bubble-text { color: var(--archive-ink); font-size: 16px; line-height: 1.85; overflow-wrap: anywhere; white-space: pre-wrap; }
.ai-bubble-user .ai-bubble-text { color: #fff; }
.ai-bubble-error { background: var(--archive-tomato-soft); }
.ai-pending-slow { display: block; margin-top: 6px; color: var(--archive-soft); font-size: 13px; line-height: 1.6; }
.ai-task-id { display: block; margin-top: 4px; color: var(--archive-soft); font-size: 11px; letter-spacing: .2px; }
.ai-cancel { display: flex; align-items: center; justify-content: center; width: fit-content; min-height: 40px; margin: 8px 0 0; padding: 0 14px; border: 1px solid var(--archive-line); border-radius: 20px; background: transparent; color: var(--archive-olive); font-size: 13px; }
.ai-bubble-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.ai-bubble-action { display: flex; align-items: center; justify-content: center; min-height: 40px; margin: 0; padding: 0 14px; border: 1px solid var(--archive-olive); border-radius: 20px; background: transparent; color: var(--archive-olive); font-size: 13px; }
.ai-dish-save { display: flex; align-items: center; justify-content: center; width: fit-content; min-height: 36px; margin: 8px 0 0; padding: 0 12px; border: 1px solid var(--archive-line); border-radius: 18px; background: transparent; color: var(--archive-olive); font-size: 12px; }
.ai-dish-save.saved { border-color: var(--archive-olive); background: var(--archive-olive-soft); color: var(--archive-olive); }
.ai-degraded { margin-top: 8px; padding: 6px 9px; border-radius: 8px; background: var(--archive-paper-deep, #f2f3f5); }
.ai-degraded-text { font-size: 12px; color: var(--archive-soft); line-height: 1.6; }
.ai-bubble-error .ai-bubble-text { color: var(--archive-tomato); }
.ai-bubble-image { display: block; width: 160px; height: 120px; margin-bottom: 10px; border-radius: 10px; }
.ai-pending-hint { display: block; color: var(--archive-soft); font-size: 14px; line-height: 1.7; }
.ai-typing { display: flex; align-items: center; gap: 5px; min-height: 24px; }
.ai-dot { width: 5px; height: 5px; border-radius: 50%; background: var(--archive-olive); }
.ai-meal-list { margin-top: 20px; }
.ai-meal-label { display: block; color: var(--archive-olive); font-size: 14px; font-weight: 600; }
.ai-supply-label { color: var(--archive-tomato); }
.ai-meal-card { margin-top: 8px; padding: 10px 0 14px; border-bottom: 1px solid var(--archive-line); }
.ai-dish-open { display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 4px; width: 100%; min-height: 56px; margin: 0; padding: 4px 0; color: var(--archive-ink); background: transparent; text-align: left; font-size: 18px; font-weight: 600; line-height: 1.5; }
.ai-dish-time { color: var(--archive-olive); font-size: 13px; font-weight: 400; }
.ai-meal-note, .ai-meal-warning { display: block; margin-top: 6px; color: var(--archive-soft); font-size: 14px; line-height: 1.75; overflow-wrap: anywhere; }
.ai-meal-warning { color: var(--archive-tomato); }
.ai-stream-end { height: 24px; }
.ai-meal-actions { display: flex; flex-shrink: 0; align-items: center; gap: 12px; padding: 10px 16px; border-top: 1px solid var(--archive-line); background: #fffefa; }
.ai-swap { display: flex; align-items: center; justify-content: center; flex-shrink: 0; min-height: 48px; margin: 0; padding: 0 20px; border: 1px solid var(--archive-olive); border-radius: 24px; background: transparent; color: var(--archive-olive); font-size: 15px; }
.ai-swap-hint { color: var(--archive-soft); font-size: 12px; line-height: 1.6; }
.ai-composer { display: flex; flex-shrink: 0; align-items: center; gap: 8px; padding: 12px 16px calc(12px + env(safe-area-inset-bottom)); border-top: 1px solid var(--archive-line); background: #fffefa; }
.ai-composer-field { display: flex; align-items: center; flex: 1; min-width: 0; border: 1px solid #cbd2c7; border-radius: 12px; background: var(--archive-paper); }
.ai-composer-input { width: 100%; height: 48px; min-width: 0; padding: 0 12px; font-size: 16px; color: var(--archive-ink); }
.ai-composer-photo, .ai-send { display: flex; align-items: center; justify-content: center; width: 48px; height: 48px; flex: 0 0 48px; margin: 0; padding: 0; border-radius: 12px; }
.ai-composer-photo { background: var(--archive-olive-soft); }
.ai-send { background: var(--archive-olive); }
.ai-attach { display: flex; flex-shrink: 0; align-items: center; gap: 10px; padding: 8px 16px; background: #fffefa; }
.ai-attach-thumb { width: 48px; height: 48px; border-radius: 8px; }
.ai-attach-name { flex: 1; color: var(--archive-soft); font-size: 14px; }
.ai-attach-clear { display: flex; align-items: center; min-height: 48px; padding: 0 12px; color: var(--archive-tomato); font-size: 14px; }
.disabled { opacity: .48; }

.ai-fab { right: 12px; bottom: calc(94px + env(safe-area-inset-bottom)); width: 50px; height: 50px; }
.ai-dock-action { width: 45px; height: 45px; border: 0; border-radius: 50%; background: #fffdf8; box-shadow: 0 4px 18px rgba(59,48,29,.13); }
.ai-dock-icon { width: 22px; height: 22px; }
.ai-panel { height: 100vh; height: 100dvh; outline: none; }
.ai-head { padding: calc(var(--status-bar-height, 0px) + 20px) 13px 19px 22px; background: transparent; }
.ai-head-title { font-size: 19px; }
.ai-head-sub { display: block; margin-top: 5px; color: var(--archive-soft); font-size: 10px; }
.ai-head-button { font-size: 12px; }
.ai-modes { gap: 3px; margin: 0 20px 10px; padding: 4px; border: 0; border-radius: 10px; background: #ece8df; }
.ai-mode { min-height: 39px; border-radius: 7px; font-size: 12px; }
.ai-mode.active { color: var(--archive-ink); background: #fffdf8; }
.ai-stream { padding-right: 20px; padding-left: 20px; }
.ai-empty { padding: 33px 0 15px; }
.ai-welcome-icon { display: flex; align-items: center; justify-content: center; width: 48px; height: 48px; margin-bottom: 19px; border-radius: 14px; background: var(--archive-olive-soft); }
.ai-welcome-icon image, .ai-welcome-icon uni-image { width: 26px; height: 26px; }
.ai-empty-title { font-size: 26px; line-height: 1.6; }
.ai-empty-hint { margin-top: 11px; font-size: 13px; line-height: 1.9; }
.ai-phrase-row { gap: 0; margin-top: 25px; border-top: 1px solid var(--archive-line); }
.ai-phrase { justify-content: space-between; gap: 14px; min-height: 65px; padding: 15px 0; border: 0; border-bottom: 1px solid var(--archive-line); border-radius: 0; background: transparent; font-size: 12px; }
.ai-phrase text, .ai-phrase uni-text { flex: 1; }
.ai-phrase-arrow { width: 15px; height: 15px; flex-shrink: 0; }
.ai-bubble-ai { padding: 15px; border-radius: 3px 13px 13px 13px; background: #eeeae1; }
.ai-bubble-user { border-radius: 13px 3px 13px 13px; }
.ai-bubble-text { font-size: 14px; }
.ai-dish-open { font-size: 17px; }
.ai-meal-note, .ai-meal-warning { font-size: 12px; }
.ai-composer { padding: 12px 16px calc(16px + env(safe-area-inset-bottom)); border-top: 0; background: var(--archive-paper); }
.ai-composer-field { border-color: #ddd5c6; background: #fffdf8; }
.ai-composer-input { height: 48px; font-size: 14px; }
.ai-send { border-radius: 11px; }
@media (min-width: 700px) { .ai-overlay { align-items: center; justify-content: center; padding: 24px; background: rgba(36,31,23,.5); } .ai-panel { max-width: 620px; height: min(820px,92dvh); border-radius: 16px; } }
</style>
