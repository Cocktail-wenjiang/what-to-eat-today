<template>
 <view class="site-header">
  <CollageBackdrop />
  <view class="site-header-inner" :style="rightReserve ? { paddingRight: rightReserve + 'px' } : undefined">
   <button role="button" tabindex="0" class="site-wordmark" aria-label="今天吃什么首页" @tap="navigate('/pages/index/index')">
    <view class="wordmark-cutout">吃</view>
    <view class="wordmark-copy"><text>今天吃什么</text><text class="wordmark-caption">把日子，过得有滋有味</text></view>
   </button>
   <view class="site-nav">
    <button role="button" tabindex="0" v-for="item in navigation" :key="item.key" class="site-nav-link" :class="{ selected: active === item.key }" :aria-current="active === item.key ? 'page' : undefined" @tap="navigate(item.url)">{{ item.label }}</button>
   </view>
   <button role="button" tabindex="0" class="site-camera" aria-label="拍照识材" @tap="navigate('/pages/shot/shot')"><image src="/static/icons/camera.svg" mode="aspectFit" /><text>拍照找灵感</text></button>
  </view>
 </view>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import CollageBackdrop from './CollageBackdrop.vue'
defineProps({ active: { type: String, default: '' } })
const rightReserve = ref(0)
// #ifndef H5
onMounted(() => {
 const menu = uni.getMenuButtonBoundingClientRect?.()
 if (menu?.width) rightReserve.value = uni.getSystemInfoSync().windowWidth - menu.left + 12
})
// #endif
const navigation = [
 { key: 'recommend', label: '今日灵感', url: '/pages/index/index' },
 { key: 'library', label: '菜谱档案', url: '/pages/library/library' },
 { key: 'wheel', label: '好运转盘', url: '/pages/wheel/wheel' },
 { key: 'qa', label: '厨房来信', url: '/pages/qa/qa' },
 { key: 'me', label: '我的手帐', url: '/pages/me/me' }
]
let navigating = false
function navigate(url) {
 const pages = getCurrentPages()
 const current = pages[pages.length - 1]
 if (navigating || current?.route === url.slice(1)) return
 navigating = true
 uni.reLaunch({ url, complete: () => { navigating = false } })
}
</script>

<style scoped>
.site-header { padding-top: var(--status-bar-height, 0px); border-bottom: 1px solid var(--archive-line); }
.site-header-inner { display: flex; align-items: center; justify-content: space-between; gap: 24px; max-width: 1280px; min-height: 104px; padding: 16px 40px; margin: auto; }
.site-wordmark { display: flex; align-items: center; gap: 12px; flex-shrink: 0; padding: 0; margin: 0; background: transparent; color: var(--archive-ink); text-align: left; }
.wordmark-cutout { display: flex; align-items: center; justify-content: center; width: 47px; height: 49px; color: #fff9eb; background: var(--archive-tomato); font-family: 'STKaiti', 'KaiTi', serif; font-size: 35px; transform: rotate(-8deg); box-shadow: 3px 3px 0 #253f31; clip-path: polygon(3% 0, 96% 3%, 100% 94%, 0 100%); }
.wordmark-copy { display: flex; flex-direction: column; font-size: 23px; font-weight: 850; letter-spacing: -.05em; }
.wordmark-caption { margin-top: 3px; font-size: 9px; font-weight: 400; letter-spacing: .12em; color: var(--archive-soft); }
.site-nav { display: flex; gap: 19px; align-items: center; }
.site-nav-link { position: relative; min-height: 44px; margin: 0; padding: 10px 3px; font-size: 13px; color: var(--archive-soft); background: transparent; border-radius: 0; }
.site-nav-link.selected { color: var(--archive-ink); font-weight: 750; }
.site-nav-link.selected::after { content: ''; position: absolute; bottom: 5px; left: 0; right: 0; height: 7px; background: #e7bc5b; opacity: .65; transform: rotate(-3deg); z-index: -1; }
.site-camera { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 43px; padding: 10px 14px; margin: 0; border: 1px solid var(--archive-ink); border-radius: 0; background: #f8f3e5; color: var(--archive-ink); font-size: 12px; box-shadow: 3px 3px 0 var(--archive-ink); transform: rotate(2deg); }
.site-camera image { width: 19px; height: 19px; }
@media (max-width: 1000px) { .site-header-inner { padding: 15px 26px; } .site-nav { gap: 12px; } .site-nav-link { font-size: 12px; } .site-camera text { display: none; } .site-camera { width: 43px; padding: 8px; } }
@media (max-width: 760px) { .site-header-inner { min-height: 82px; padding: 14px 22px; } .site-nav { display: none; } .wordmark-copy { font-size: 20px; } .wordmark-cutout { width: 39px; height: 41px; font-size: 30px; } .wordmark-caption { font-size: 8px; } }
</style>
