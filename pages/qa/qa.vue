<template>
 <view class="qa-shell">
  <SiteHeader active="qa" />
  <view class="qa-workspace">
  <view class="qa-letter-cover"><text class="scrap-eyebrow">LETTERS FROM THE KITCHEN</text><text class="qa-cover-title">厨房里的问号，<text>聊聊就好了。</text></text><CollageArtwork variant="letter" /><view class="qa-letter-caption"><text>给你一个，热乎的答案。</text><text>做法 · 火候 · 食材搭配</text></view></view>
  <view class="qa-chat-window">
  <view class="qa-topbar">
   <view class="qa-brand">
    <view class="qa-brand-icon"><image src="/static/icons/message-circle-more.svg" mode="aspectFit" /></view>
    <view><text class="brand-name">厨房来信</text><text class="brand-sub">{{ asking ? '正在整理回答…' : '关于吃饭的事，慢慢聊。' }}</text></view>
   </view>
   <button role="button" tabindex="0" class="qa-clear" aria-label="清空对话" :disabled="asking || !messages.length" @tap="clearChat">
    <image src="/static/icons/refresh.svg" mode="aspectFit" /><text>清空对话</text>
   </button>
  </view>
  <!-- 直接定位避免减少动画设置取消 transitionend 后，滚动容器一直停留在 overflow:hidden。 -->
  <scroll-view class="qa-stream" scroll-y :scroll-top="scrollTop" :scroll-with-animation="false" :show-scrollbar="false">
<view v-if="!messages.length" class="qa-empty"><text class="qa-greeting">嗨，今天在厨房遇见什么啦？</text><text class="qa-empty-hint">写下你的问题，或者从这几封小来信开始。</text><view class="qa-samples"><button role="button" tabindex="0" v-for="(sample,index) in SAMPLES" :key="sample" class="qa-sample" @tap="useSample(sample)"><text class="qa-sample-seal">{{ index === 0 ? '火候' : index === 1 ? '食材' : '做法' }}</text><text class="qa-sample-text">{{ sample }}</text><text class="qa-sample-arrow">↗</text></button></view><text class="qa-signature">认真回答每一个关于吃饭的小问题。 ♡</text></view>
   <view v-for="item in messages" :key="item.id" class="qa-row" :class="item.role === 'user' ? 'qa-row-user' : 'qa-row-ai'">
    <view v-if="item.role !== 'user'" class="qa-message-avatar"><image src="/static/icons/message-circle-more.svg" mode="aspectFit" /></view>
    <view class="qa-bubble" :class="[item.role === 'user' ? 'qa-bubble-user' : 'qa-bubble-ai', item.error ? 'qa-bubble-error' : '']">
     <view v-if="item.pending" class="qa-typing" role="status"><text class="qa-typing-text">请稍等片刻</text><view class="qa-dot" /><view class="qa-dot" /><view class="qa-dot" /></view>
     <template v-else><image v-if="item.image" class="qa-bubble-image" :src="item.image" mode="widthFix" /><text class="qa-bubble-text">{{ item.text }}</text></template>
    </view>
   </view>
   <view class="qa-stream-end" />
  </scroll-view>
  <view class="qa-compose-area">
   <view v-if="photoPath" class="qa-attachment">
    <image class="qa-attachment-image" :src="photoPath" mode="aspectFill" />
    <text class="qa-attachment-label">图片已添加，可继续输入问题</text>
    <button role="button" tabindex="0" class="qa-attachment-remove" :disabled="asking" aria-label="移除图片" @tap="removePhoto">×</button>
   </view>
   <view class="qa-composer">
    <button role="button" tabindex="0" class="qa-image-button" :disabled="asking" aria-label="添加图片识别" @tap="selectImage"><image src="/static/icons/camera.svg" mode="aspectFit" /><text>图片</text></button>
    <view class="qa-composer-field"><input :key="inputVersion" v-model="draft" class="qa-composer-input" :disabled="asking" aria-label="输入做饭问题" placeholder="写下你的厨房小问题…" :maxlength="MAX_LEN" confirm-type="send" @paste="pasteImage" @confirm="sendText" /></view>
    <button role="button" tabindex="0" class="qa-send" :disabled="!canSend" aria-label="发送问题" @tap="sendText"><image src="/static/icons/arrow-up-light.svg" mode="aspectFit" /></button>
   </view>
  </view>
  </view>
  </view>
  <BottomTabbar active="qa" />
 </view>
</template>
<script setup>
import { ref, computed, watch, nextTick } from 'vue'
import { onUnload } from '@dcloudio/uni-app'
import BottomTabbar from '../../components/BottomTabbar.vue'
import SiteHeader from '../../components/SiteHeader.vue'
import CollageArtwork from '../../components/CollageArtwork.vue'
import { requestQa } from '../../api/qa.js'
import { findLocalAnswer } from '../../utils/localAnswer.js'
import { choosePhoto, toImageDataUrl } from '../../utils/image.js'

const MAX_LEN = 200
// 先搜索再生成，服务端总预算 58 秒，函数上限 65 秒。
const TIMEOUT = 70000
const SAMPLES = [
  '微波蒸蛋要蒸几分钟？',
  '番茄炒蛋怎么做才不出水？',
  '我有土豆和鸡腿，能做点什么？'
]
const messages = ref([])
const draft = ref('')
const photoPath = ref('')
const photoMime = ref('')
const inputVersion = ref(0)
const asking = ref(false)
const scrollTop = ref(0)
const canSend = computed(() => !asking.value && (!!draft.value.trim() || !!photoPath.value))
let seq = 0
let disposed = false
onUnload(() => {
  disposed = true
  releasePhotoUrl(photoPath.value)
})

watch(() => [messages.value.length, asking.value], () => {
  nextTick(() => { if (!disposed) scrollTop.value += 100000 })
})

function replaceMessage(id, fields) {
  if (disposed) return
  const index = messages.value.findIndex((item) => item.id === id)
  if (index !== -1) messages.value[index] = { id, role: 'assistant', pending: false, ...fields }
}

async function replyFromLocal(question, id) {
  try {
    const local = await findLocalAnswer(question)
    if (!local) return false
    replaceMessage(id, {
      text: `这会儿没能细说，先把《${local.title}》的做法给你：${local.text}`,
      error: false
    })
    return true
  } catch {
    return false
  }
}

async function ask(question, imagePath = '', imageMime = '') {
  const text = String(question || '').trim().slice(0, MAX_LEN)
  if ((!text && !imagePath) || asking.value) return
  asking.value = true
  let image = ''
  if (imagePath) {
    try {
      image = (await toImageDataUrl(imagePath, imageMime)).dataUrl
    } catch (error) {
      asking.value = false
      uni.showToast({ title: error?.message || '图片读取失败，请重新选择', icon: 'none' })
      return
    }
  }
  if (imagePath && photoPath.value === imagePath) {
    photoPath.value = ''
    photoMime.value = ''
    draft.value = ''
    inputVersion.value++
    releasePhotoUrl(imagePath)
  }
  const prompt = text || '请识别图片内容，并回答我的问题。'
  const history = messages.value
    .filter((item) => !item.pending && !item.error && item.text)
    .map((item) => ({ role: item.role, content: item.text }))
    .slice(-6)
  messages.value.push({ id: ++seq, role: 'user', text: prompt, image })
  const id = ++seq
  messages.value.push({ id, role: 'assistant', pending: true })
  try {
    const result = await requestQa({ question: prompt, history, ...(image ? { image } : {}) }, TIMEOUT)
    if (result.ok && result.answer) {
      replaceMessage(id, {
        text: String(result.answer), error: false
      })
    } else if (image || !(await replyFromLocal(text, id))) {
      replaceMessage(id, {
        text: '这次没有整理出回答，请稍后再问一次。', error: true
      })
    }
  } catch {
    if (image || !(await replyFromLocal(text, id))) {
      replaceMessage(id, { text: '网络好像开小差了，检查一下再问我一次吧。', error: true })
    }
  } finally {
    if (!disposed) asking.value = false
  }
}

function sendText() {
  if (!canSend.value) return
  const text = draft.value.trim()
  if (!photoPath.value) {
    draft.value = ''
    inputVersion.value++
  }
  ask(text, photoPath.value, photoMime.value)
}

function useSample(sample) {
  if (!asking.value) ask(sample)
}

async function selectImage() {
  if (asking.value) return
  const path = await choosePhoto()
  if (!path) return
  const extension = path.toLowerCase().match(/\.(png|jpe?g|webp|gif|bmp)(?:[?#]|$)/)?.[1] || ''
  const mime = extension === 'jpg' || extension === 'jpeg' ? 'image/jpeg' : extension ? `image/${extension}` : ''
  setPhoto(path, mime)
}

function setPhoto(path, mime = '') {
  if (asking.value || !path) return
  if (photoPath.value !== path) releasePhotoUrl(photoPath.value)
  photoPath.value = path
  photoMime.value = mime
}

function releasePhotoUrl(path) {
  // #ifdef H5
  if (path.startsWith('blob:') && typeof URL !== 'undefined') URL.revokeObjectURL(path)
  // #endif
}

function removePhoto() {
  if (asking.value) return
  releasePhotoUrl(photoPath.value)
  photoPath.value = ''
  photoMime.value = ''
}

function pasteImage(event) {
  // #ifdef H5
  const items = event.clipboardData?.items
  if (!items) return
  for (const item of items) {
    if (!item.type.startsWith('image/')) continue
    const file = item.getAsFile()
    if (!file) continue
    event.preventDefault()
    setPhoto(URL.createObjectURL(file), file.type === 'image/jpg' ? 'image/jpeg' : file.type)
    return
  }
  // #endif
}

function clearChat() {
  if (asking.value) return
  messages.value = []
  draft.value = ''
  removePhoto()
  inputVersion.value++
  scrollTop.value = 0
  uni.showToast({ title: '对话已清空', icon: 'none' })
}
</script>
<style scoped>
.qa-shell { box-sizing: border-box; display: flex; flex-direction: column; width: 100%; min-width: 0; height: 100vh; height: 100dvh; padding: calc(var(--status-bar-height, 0px) + 12px) 12px calc(86px + env(safe-area-inset-bottom)); color: var(--archive-ink); background: var(--archive-paper); }
.qa-chat-window { display: flex; flex: 1; flex-direction: column; min-height: 0; width: 100%; max-width: 900px; margin: 0 auto; overflow: hidden; border: 1px solid var(--archive-line); border-radius: 20px; background: #f3f1e9; box-shadow: 0 8px 30px rgba(48, 47, 41, .05); }
.qa-topbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-shrink: 0; width: 100%; padding: 16px; border-bottom: 1px solid var(--archive-line); background: #fffdf8; }
.qa-brand { display: flex; align-items: center; gap: 10px; }
.qa-brand-icon { display: flex; align-items: center; justify-content: center; width: 38px; height: 38px; border-radius: 12px; background: var(--archive-olive-soft); }
.qa-brand-icon image, .qa-brand-icon uni-image { width: 21px; height: 21px; }
.brand-name { display: block; font-size: 17px; font-weight: 650; }
.brand-sub { display: block; margin-top: 4px; color: var(--archive-soft); font-size: 10px; }
.qa-clear { display: flex; flex-shrink: 0; align-items: center; justify-content: center; gap: 6px; min-height: 40px; margin: 0; padding: 9px 11px; border: 1px solid var(--archive-line); border-radius: 10px; color: var(--archive-olive); background: #f6f7f1; font-size: 11px; }
.qa-clear[disabled] { opacity: .42; }
.qa-clear image, .qa-clear uni-image { width: 15px; height: 15px; }
.qa-stream { flex: 1; height: 0; min-height: 0; width: 100%; padding: 0 16px; }
.qa-empty { padding: 30px 8px 20px; }
.qa-welcome-symbol { display: flex; align-items: center; justify-content: center; width: 48px; height: 48px; margin-bottom: 21px; border-radius: 15px; background: #ece8dc; }
.qa-welcome-symbol image, .qa-welcome-symbol uni-image { width: 27px; height: 27px; }
.qa-empty-title { display: block; color: var(--archive-ink); font-family: 'Songti SC','SimSun',serif; font-size: 28px; font-weight: 700; line-height: 1.55; }
.qa-title-second { display: block; color: var(--archive-tomato); }
.qa-empty-hint { display: block; margin-top: 13px; color: var(--archive-soft); font-size: 12px; line-height: 1.9; white-space: pre-line; }
.qa-samples { display: flex; flex-direction: column; gap: 0; margin-top: 26px; border-top: 1px solid var(--archive-line); }
.qa-sample { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 58px; margin: 0; padding: 12px 0; border-bottom: 1px solid var(--archive-line); border-radius: 0; background: transparent; text-align: left; }
.qa-sample-mark { width: 17px; height: 17px; flex-shrink: 0; }
.qa-sample-text { flex: 1; color: var(--archive-ink); font-size: 12px; line-height: 1.7; }
.qa-sample-arrow { width: 15px; height: 15px; }
.qa-row { display: flex; align-items: flex-start; gap: 8px; width: 100%; max-width: 720px; margin: 23px auto 0; }
.qa-row-user { justify-content: flex-end; }
.qa-message-avatar { display: flex; align-items: center; justify-content: center; width: 28px; height: 28px; flex: 0 0 28px; margin-top: 3px; border-radius: 9px; background: var(--archive-olive-soft); }
.qa-message-avatar image, .qa-message-avatar uni-image { width: 16px; height: 16px; }
.qa-bubble { min-width: 0; max-width: 88%; padding: 13px 15px; }
.qa-bubble-ai { position: relative; max-width: calc(100% - 36px); border: 1px solid #e8e3d8; border-radius: 4px 16px 16px 16px; background: #fffdf8; box-shadow: 0 2px 5px rgba(48, 47, 41, .025); }
.qa-bubble-user { border-radius: 16px 4px 16px 16px; background: var(--archive-olive); box-shadow: 0 2px 5px rgba(48, 47, 41, .05); }
.qa-bubble-text { color: var(--archive-ink); font-size: 14px; line-height: 1.95; white-space: pre-wrap; overflow-wrap: anywhere; }
.qa-bubble-image { display: block; width: 100%; max-width: 260px; max-height: 320px; margin: 0 0 9px; border-radius: 10px; }
.qa-bubble-user .qa-bubble-text { color: #fffdf5; }
.qa-bubble-error { background: var(--archive-tomato-soft); }
.qa-bubble-error .qa-bubble-text { color: var(--archive-tomato); }
.qa-typing { display: flex; align-items: center; gap: 4px; min-height: 24px; }
.qa-typing-text { margin-right: 5px; color: var(--archive-soft); font-size: 12px; }
.qa-dot { width: 4px; height: 4px; border-radius: 50%; background: var(--archive-olive); animation: qa-pulse 1.2s ease-in-out infinite; }
.qa-dot:nth-last-child(2) { animation-delay: .16s; }
.qa-dot:last-child { animation-delay: .32s; }
@keyframes qa-pulse { 0%,70%,100% { opacity: .3; } 35% { opacity: 1; } }
.qa-stream-end { height: 25px; }
.qa-compose-area { flex-shrink: 0; width: 100%; padding: 13px; border-top: 1px solid var(--archive-line); background: #fffdf8; }
.qa-attachment { display: flex; align-items: center; gap: 10px; max-width: 720px; margin: 0 auto 10px; padding: 8px 10px; border: 1px solid var(--archive-line); border-radius: 10px; background: #faf8f2; }
.qa-attachment-image { width: 46px; height: 46px; flex: 0 0 46px; border-radius: 7px; }
.qa-attachment-label { flex: 1; min-width: 0; color: var(--archive-soft); font-size: 11px; }
.qa-attachment-remove { width: 30px; height: 30px; margin: 0; padding: 0; border-radius: 50%; color: var(--archive-soft); background: #eeeae1; font-size: 20px; line-height: 1; }
.qa-composer { display: flex; align-items: center; gap: 8px; padding: 5px; border: 1px solid #ded7ca; border-radius: 13px; background: #faf8f2; }
.qa-composer:focus-within { border-color: #8b9a81; box-shadow: 0 0 0 2px rgba(82, 99, 75, .08); }
.qa-image-button { display: flex; flex: 0 0 auto; align-items: center; justify-content: center; gap: 4px; min-width: 66px; height: 43px; margin: 0; padding: 0 8px; border-radius: 9px; color: var(--archive-olive); background: var(--archive-olive-soft); font-size: 12px; }
.qa-image-button image, .qa-image-button uni-image { width: 17px; height: 17px; }
.qa-image-button[disabled] { opacity: .45; }
.qa-composer-field { flex: 1; min-width: 0; }
.qa-composer-input { width: 100%; height: 43px; padding: 0 9px; color: var(--archive-ink); font-size: 13px; }
.qa-send { display: flex; align-items: center; justify-content: center; width: 43px; height: 43px; flex: 0 0 43px; margin: 0; padding: 11px; border-radius: 9px; color: #fff; background: var(--archive-olive); }
.qa-send image, .qa-send uni-image { width: 20px; height: 20px; }
.qa-send[disabled] { background: #e8e4db; opacity: 1; }
.qa-send[disabled] image, .qa-send[disabled] uni-image { opacity: .6; filter: brightness(.5); }
@media (min-width: 700px) {
 .qa-shell { padding: clamp(12px, 2.5vh, 24px) clamp(16px, 3vw, 36px) calc(86px + env(safe-area-inset-bottom)); }
 .qa-topbar { padding: 17px clamp(20px, 3vw, 32px); }
 .qa-stream { padding: 0 clamp(20px, 3vw, 32px); }
 .qa-empty { max-width: 600px; margin: 0 auto; padding-top: 40px; }
 .qa-empty-title { font-size: 34px; }
 .qa-empty-hint, .qa-sample-text { font-size: 14px; }
 .qa-bubble-user { max-width: 75%; }
 .qa-compose-area { padding: 16px clamp(20px, 3vw, 32px); }
 .qa-composer { max-width: 720px; margin: 0 auto; }
 .qa-attachment { width: 100%; }
}
@media (max-height: 600px) and (min-width: 700px) {
 .qa-shell { padding-top: 8px; }
 .qa-topbar { padding-top: 9px; padding-bottom: 9px; }
 .qa-empty { padding-top: 20px; }
 .qa-compose-area { padding-top: 8px; padding-bottom: 8px; }
}
@media (prefers-reduced-motion: reduce) { .qa-dot { animation: none; opacity: .7; } }

/* Letter-writing workspace. */
.qa-shell { padding: 0 0 25px; background: transparent; }
.qa-workspace { display: grid; grid-template-columns: .7fr 1.3fr; flex: 1; min-height: 0; gap: 42px; max-width: 1280px; width: 100%; padding: 32px 40px 0; margin: auto; }
.qa-letter-cover { position: relative; padding-top: 28px; min-width: 0; }
.qa-cover-title { display: block; margin: 23px 0 20px; font-size: clamp(32px, 3.4vw, 46px); font-weight: 800; line-height: 1.4; letter-spacing: -.05em; }
.qa-cover-title text { display: block; color: var(--archive-olive); }
.qa-letter-cover :deep(.collage-artwork) { height: 230px; margin: 0 -10px 0 -24px; }
.qa-letter-caption { display: flex; flex-direction: column; gap: 9px; margin-top: 25px; border-top: 1px dashed #b1b99f; padding-top: 18px; }
.qa-letter-caption > text:first-child { font-family: 'KaiTi', serif; font-size: 20px; color: var(--archive-olive); }
.qa-letter-caption > text:last-child { color: var(--archive-soft); font-size: 10px; }
.qa-chat-window { position: relative; border: 1px solid #b7bfaa; border-radius: 0; background: #f8f5e9; box-shadow: 5px 6px 0 #252c2514; }
.qa-topbar { background: #e0e5d7; padding: 18px 22px; border-color: #c4cbb7; }
.qa-brand-icon { background: #f8f5e9; border-radius: 0; transform: rotate(-6deg); }
.brand-name { font-family: 'Songti SC', serif; font-size: 22px; }
.brand-sub { font-size: 10px; }
.qa-clear { border-radius: 0; background: transparent; border-color: #aeb99e; font-size: 10px; }
.qa-stream { padding: 0 24px; }
.qa-empty { padding: 32px 0 20px; max-width: 100%; }
.qa-greeting { display: block; font-family: 'Songti SC', serif; font-size: 26px; font-weight: 700; line-height: 1.6; }
.qa-empty-hint { font-size: 11px; margin-top: 13px; }
.qa-samples { gap: 13px; margin-top: 27px; border: 0; }
.qa-sample { gap: 13px; padding: 17px 14px; min-height: 74px; border: 1px solid #d9d7c3; background: #fffcf2; box-shadow: 3px 3px 0 #252c250c; transform: rotate(-1deg); }
.qa-sample:nth-child(even) { background: #eee0b3; transform: rotate(1deg); }
.qa-sample-seal { display: flex; align-items: center; justify-content: center; width: 31px; height: 34px; flex-shrink: 0; border: 1px dashed #a0926d; color: #81714c; font-family: 'Songti SC', serif; font-size: 11px; transform: rotate(-6deg); }
.qa-sample-text { font-size: 12px; }
.qa-sample-arrow { width: auto; height: auto; font-size: 21px; color: var(--archive-tomato); }
.qa-signature { display: block; margin-top: 27px; font-size: 11px; color: #7e846e; font-family: 'KaiTi', serif; text-align: right; }
.qa-compose-area { background: #f8f5e9; border-top: 1px dashed #c4cbb7; padding: 17px; }
.qa-composer { border: 1px solid #aeb99e; background: #fffcf2; border-radius: 0; padding: 5px; }
.qa-image-button, .qa-send { border-radius: 0; }
.qa-image-button { background: #e1e6d7; }
.qa-send { background: var(--archive-tomato); }
.qa-message-avatar { border-radius: 0; transform: rotate(-4deg); }
.qa-bubble-ai { border-radius: 0; border-color: #d1d5bf; box-shadow: 3px 3px 0 #252c250b; background: #fffcf2; }
.qa-bubble-user { border-radius: 0; background: var(--archive-olive); box-shadow: 3px 3px 0 #252c2514; }
@media (max-width: 1000px) { .qa-workspace { grid-template-columns: .62fr 1.38fr; gap: 25px; padding-right: 26px; padding-left: 26px; } .qa-cover-title { font-size: 32px; } .qa-letter-cover :deep(.collage-artwork) { min-height: 180px; height: 180px; } .qa-greeting { font-size: 23px; } }
@media (max-width: 760px) { .qa-shell { padding: 0 0 calc(87px + env(safe-area-inset-bottom)); } .qa-workspace { display: flex; padding: 15px 15px 0; gap: 0; } .qa-letter-cover { display: none; } .qa-chat-window { width: 100%; } .qa-topbar { padding: 14px; } .brand-name { font-size: 20px; } .brand-sub { font-size: 9px; } .qa-clear { padding: 8px; font-size: 9px; } .qa-stream { padding: 0 16px; } .qa-empty { padding: 27px 2px 20px; } .qa-greeting { font-size: 24px; } .qa-empty-hint { font-size: 11px; } .qa-sample { padding: 13px 10px; min-height: 66px; gap: 9px; } .qa-sample-text { font-size: 11px; } .qa-compose-area { padding: 12px; } .qa-composer-input { font-size: 12px; padding: 0 3px; } .qa-image-button { min-width: 43px; padding: 0 9px; } .qa-image-button > text { display: none; } .qa-bubble-text { font-size: 13px; } }
@media (max-height: 650px) and (min-width: 761px) { .qa-workspace { padding-top: 15px; } .qa-letter-cover :deep(.collage-artwork) { height: 140px; min-height: 140px; } .qa-cover-title { margin: 15px 0; font-size: 32px; } .qa-letter-caption { margin-top: 15px; } .qa-empty { padding-top: 18px; } .qa-samples { gap: 8px; margin-top: 15px; } .qa-sample { min-height: 60px; padding-top: 10px; padding-bottom: 10px; } }
</style>
