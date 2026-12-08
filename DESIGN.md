---
name: 今天吃什么
description: 温暖克制的日常饮食界面，以真实食物与清晰操作为中心。
colors:
  paper: "#faf8f2"
  paper-deep: "#efebe2"
  ink: "#302f29"
  secondary: "#716c61"
  olive: "#52634b"
  olive-soft: "#e9ede3"
  tomato: "#a3523d"
  tomato-soft: "#f9ede6"
  line: "#e6e0d5"
typography:
  headline:
    fontFamily: "Songti SC, SimSun, serif"
    fontSize: "27px"
    fontWeight: 700
    lineHeight: 1.55
  title:
    fontFamily: "PingFang SC, Microsoft YaHei, sans-serif"
    fontSize: "21px"
    fontWeight: 650
  body:
    fontFamily: "PingFang SC, Microsoft YaHei, sans-serif"
    fontSize: "14px"
    lineHeight: 1.95
rounded:
  control: "9px"
  photo: "13px"
  hero: "15px"
spacing:
  small: "8px"
  feed: "14px"
  gutter: "20px"
components:
  button-primary:
    backgroundColor: "{colors.olive}"
    textColor: "{colors.paper}"
    rounded: "{rounded.control}"
    height: "49px"
  chip-selected:
    backgroundColor: "{colors.olive}"
    textColor: "{colors.paper}"
    rounded: "8px"
    height: "38px"
---

## Overview

以家常饭的真实温度建立质感。米白占主导，真实食物摄影承担表现力；操作界面保持安静、清楚和一致。延续已记录的手机优先、双列瀑布流和少量绿色点缀要求。

## Colors

颜色规范以 App.vue 的 archive 变量为准，uni.scss 保持同源。绿色负责选中与主要动作，番茄色用于少量标题强调及错误。食物本身提供丰富颜色。

## Typography

中文宋体用于编辑感标题，中文无衬线用于操作与阅读，Georgia 用于用时等数字。标题与按钮避免堆积英文装饰标签。做法正文为 14px、1.95 行高；元信息低于正文层级，不替代关键说明。

## Layout

页面左右留白 20px，内容最大宽度 1160px。菜谱组件用 14px 栏距按估计高度分栏，手机两列，700px 起三列，1100px 起四列。菜品图固定比例组合产生错落，不依赖图片加载后的尺寸，避免布局位移。首页条件按需展开；搜索和标签在菜谱库独立工作。

## Elevation & Depth

以纸色层次、摄影及细分隔线建立层次，不给每道菜套容器。悬浮助手使用低强度柔和阴影；导航的透明度用于浮于内容上的功能边界。详情和助手通过遮罩明确独立操作范围。

## Shapes

图片 13–15px 圆角，输入和按钮 8–12px。圆形用于收藏、关闭等小型图标动作。常规内容行不用描边包裹，页面内不逐层套卡片。

## Components

DishWaterfall 为首页、菜谱库和个人收藏的共同呈现组件；收藏按钮独立于详情按钮，反馈来自实际本地状态。RecipeDetail 支持勾选食材、做菜模式和逐步完成；更换菜谱时清空临时进度。问答保留真实消息、等待、来源和失败状态。底部导航始终保持四个固定目的地。

H5 需显式重置 uni-button 伪元素的默认边框，避免组件默认样式晚加载造成多余线框。弹层管理焦点、Esc、Tab 与页面滚动；uni-input 的标签同步到实际输入元素。

## Do's and Don'ts

- 保留真实菜谱、用时、食材与步骤，不编造评价、上线量或推荐效果。
- 保持米白主色，用食物图片表达吸引力，少量绿色承载动作。
- 所有改动须检查实际页面和主要操作；视口模拟与真机验证分别记录。
- 不把占位回复混入正式问答；不将调用密钥放入前端。
- 保留减少动效选项，关键内容不能依赖动画完成才出现。
