<template>
 <view class="collage-backdrop" aria-hidden="true">
  <view class="background-paper background-paper-cream" />
  <view class="background-paper background-paper-grid"><view class="background-tape" /></view>
  <view class="background-paper background-paper-green" />
  <view class="background-postmark"><view /><view /></view>
 </view>
</template>

<style scoped>
.collage-backdrop {
 position: fixed;
 top: 0;
 right: 0;
 bottom: 0;
 left: 0;
 z-index: -1;
 overflow: hidden;
 pointer-events: none;
 background-color: #eeeade;
 background-image:
  radial-gradient(ellipse at 48% 26%, #fffdf480 0, #fffdf400 67%),
  radial-gradient(ellipse at 0 100%, #d6c9a34d 0, #d6c9a300 50%),
  repeating-linear-gradient(104deg, #8a785508 0 1px, transparent 1px 7px),
  repeating-linear-gradient(8deg, #fffdf52b 0 1px, transparent 1px 5px);
}
.background-paper { position: absolute; }
.background-paper-cream {
 top: 95px;
 left: calc(50% - 930px);
 width: 335px;
 height: 510px;
 transform: rotate(-11deg);
 background: #e3d2a757;
 box-shadow: 3px 4px 9px #6556320b;
 clip-path: polygon(0 0, 98% 1%, 97% 8%, 100% 13%, 97% 19%, 99% 25%, 97% 33%, 100% 39%, 98% 45%, 100% 52%, 97% 60%, 99% 67%, 97% 74%, 100% 82%, 98% 90%, 100% 99%, 0 100%);
}
.background-paper-cream::after {
 content: '';
 position: absolute;
 top: 0;
 bottom: 0;
 right: 21px;
 width: 1px;
 background: #a4946b24;
 box-shadow: 3px 0 0 #fffcf24d;
}
.background-paper-grid {
 top: 36%;
 right: calc(50% - 910px);
 width: 285px;
 height: 345px;
 transform: rotate(9deg);
 border: 1px solid #a6b0a021;
 background-color: #d9e0d43b;
 background-image: linear-gradient(#7d96821c 1px, transparent 1px), linear-gradient(90deg, #7d96821c 1px, transparent 1px);
 background-size: 19px 19px;
 box-shadow: -3px 4px 0 #686b4c08;
}
.background-tape {
 position: absolute;
 top: -12px;
 left: 22px;
 width: 88px;
 height: 28px;
 transform: rotate(-17deg);
 background: #c7aa6540;
 clip-path: polygon(2% 0, 98% 3%, 96% 18%, 100% 31%, 97% 48%, 100% 68%, 96% 83%, 99% 100%, 0 96%, 3% 81%, 0 65%, 3% 47%, 0 29%);
}
.background-paper-green {
 left: calc(50% - 920px);
 bottom: -165px;
 width: 340px;
 height: 320px;
 transform: rotate(18deg);
 background: #b4c1a02e;
 clip-path: polygon(0 3%, 93% 0, 95% 5%, 98% 7%, 96% 10%, 100% 13%, 97% 17%, 99% 20%, 97% 26%, 100% 30%, 98% 35%, 99% 100%, 0 100%);
}
.background-postmark {
 position: absolute;
 left: calc(50% - 709px);
 bottom: 124px;
 width: 82px;
 height: 82px;
 transform: rotate(-22deg);
 border: 1px solid #b8664c26;
 border-radius: 50%;
}
.background-postmark::before {
 content: '';
 position: absolute;
 top: 5px;
 right: 5px;
 bottom: 5px;
 left: 5px;
 border: 1px dashed #b8664c20;
 border-radius: 50%;
}
.background-postmark > view {
 position: absolute;
 top: 35px;
 left: -25px;
 width: 130px;
 height: 7px;
 border-top: 1px solid #b8664c20;
 border-bottom: 1px solid #b8664c20;
}
.background-postmark > view + view { top: 47px; }
@media (max-width: 1100px) {
 .background-paper-cream { left: -235px; }
 .background-paper-grid { right: -220px; }
 .background-paper-green { left: -255px; }
 .background-postmark { left: -33px; opacity: .65; }
}
@media (max-width: 760px) {
 .background-paper-cream { top: 150px; left: -285px; height: 370px; opacity: .7; }
 .background-paper-grid { top: 51%; right: -253px; height: 260px; background-size: 15px 15px; opacity: .75; }
 .background-tape { left: 4px; }
 .background-paper-green { left: -300px; bottom: -195px; }
 .background-postmark { left: -57px; bottom: 112px; opacity: .5; }
}
</style>
