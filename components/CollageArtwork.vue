<template>
 <view class="collage-artwork" :class="'artwork-' + variant" aria-hidden="true">
  <image v-if="!failed" class="collage-generated" src="/static/images/collage/kitchen-prep-collage-v2.jpg" mode="aspectFill" @error="failed = true" />
  <view v-else class="collage-fallback"><view class="art-paper art-paper-green" /><view class="art-paper art-paper-blue" /><view class="art-sun" /><image class="art-utensil" src="/static/icons/kitchen-ladle.svg" mode="aspectFit" /><view class="art-loop" /></view>
  <view class="art-tape" />
 </view>
</template>
<script setup>
import { ref } from 'vue'
defineProps({ variant: { type: String, default: 'cover' } })
const failed = ref(false)
</script>
<style scoped>
.collage-artwork { position: relative; min-height: 260px; }
.collage-generated { width: 100%; height: 100%; position: absolute; top: 0; right: 0; bottom: 0; left: 0; mix-blend-mode: multiply; }
.collage-fallback { position: absolute; top: 0; right: 0; bottom: 0; left: 0; overflow: hidden; }
.art-paper { position: absolute; width: 55%; height: 65%; clip-path: polygon(0 5%, 96% 0, 100% 96%, 4% 100%); }
.art-paper-green { right: 5%; top: 4%; background: #325742; transform: rotate(12deg); }
.art-paper-blue { left: 12%; bottom: 5%; background: #4b6fbd; transform: rotate(-15deg); }
.art-sun { position: absolute; width: 155px; height: 155px; border-radius: 50%; background: #e7bc5b; top: 10%; left: 4%; }
.art-utensil { position: absolute; right: 3%; bottom: -3%; width: 52%; height: 78%; transform: rotate(-10deg); }
.art-loop { position: absolute; width: 42%; height: 32%; left: 25%; top: 33%; border: 7px double #f7f1df; border-radius: 50%; transform: rotate(-30deg); }
.art-tape { position: absolute; width: 82px; height: 24px; right: 18%; top: -7px; background: repeating-linear-gradient(90deg, rgba(71, 105, 67, .4) 0 7px, rgba(246, 242, 214, .55) 7px 14px); transform: rotate(12deg); opacity: .85; }
.artwork-letter { min-height: 195px; }
</style>
