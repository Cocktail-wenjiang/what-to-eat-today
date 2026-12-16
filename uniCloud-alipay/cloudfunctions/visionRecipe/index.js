'use strict'

const { redactPrivateText } = require('./privacy.cjs')

/**
 * 拍照识材云函数：一张图 → 只认食材 → 联网找做法 → 固定格式返回
 *
 * 与 aiParseRequest 的分工：
 *   aiParseRequest 把「一句话/一张图」解析成**表单条件**（人数、时间、口味），识图只是顺手填表；
 *   本函数是**独立的一条能力链**：图里有什么食材 → 用这些食材去网上找做法 → 整理成固定结构。
 *   两者不合并：前者的输出是三个数字加一个字符串，后者的输出是「食材 + 若干道菜 + 来源」，
 *   字段、失败语义、耗时量级都不同，合在一起只会让两边都难维护。
 *
 * 三段链路（每段都有独立超时与失败出口）：
 *   ① 识图   多模态模型看图，**只允许吐食材**（结构化字段之外的一切都丢弃）
 *   ② 检索   360 搜索取候选页 → 抓正文（必应作兜底）
 *   ③ 归纳   模型只依据抓到的正文整理菜谱，程序校验字段与来源，不采信模型给的数字
 *
 * 「只识别食材」这条产品约束靠三层落实，不靠提示词自觉：
 *   1. 输出契约：模型只能吐 { food, ingredients:[{name,amount}] }，没有描述画面、场景、人物的字段；
 *   2. 数据边界：normalizeIngredients() 逐条过滤——含数字、邮箱、证件号、非食物名词的条目直接丢弃，
 *      且**永不回显**被丢弃的内容（不回显才谈得上「不识别其余信息」）；
 *   3. 失败语义：画面不是食物时统一返回 NOT_FOOD，文案固定，不描述图里到底是什么。
 *
 * 计费约束：全链路只走免费网关，不引入任何按量付费的搜索 API；
 * 搜索用公开结果页 HTML，抓取失败就如实返回 SEARCH_EMPTY，不做付费兜底。
 */

/**
 * IPv4 优先。
 *
 * 实测（2026-11-10，本机与网关 api.hcnsec.cn）：同一个请求用 curl 0.3 s 连上，
 * 用 Node 的 fetch 却间歇性报 UND_ERR_CONNECT_TIMEOUT（10 s 连接超时），
 * 加上 --dns-result-order=ipv4first 后稳定成功。原因是网关域名同时有 AAAA 记录，
 * Node 默认先试 IPv6，连不通时并不会像 curl 那样快速回落到 IPv4，而是等满 10 秒。
 * 这段不改变业务逻辑，只是把 Node 的连接行为对齐 curl。
 * uniCloud 运行时若没有该 API（旧版 Node），静默跳过即可。
 */
try {
  // eslint-disable-next-line global-require
  require('node:dns').setDefaultResultOrder('ipv4first')
} catch (error) {
  // 老运行时没有这个方法，忽略
}

const LIMITS = {
  /** 图片 data URL 字符上限（约 675 KB 原始字节），与 aiParseRequest 对齐 */
  maxImageChars: 900 * 1024,
  /** 用户补充说明长度上限（只用于检索式，不进识图提示词） */
  maxNote: 40,
  /** 最多保留几样食材 */
  maxIngredients: 12,
  /** 单条食材名长度上限 */
  maxNameChars: 10,
  /** 检索式里最多带几样食材（再多只会稀释关键词） */
  maxQueryIngredients: 4,
  /** 最终送进模型的页面数。3 页正文会把归纳段的输入撑到 8k 字符，实测必超时，取 2 */
  maxPages: 2,
  /** 最多尝试抓几个候选页：JS 渲染页会白抓，必须多试几个才能凑够 maxPages */
  maxFetchAttempts: 5,
  /** 单页正文送进模型的字符上限 */
  maxPageChars: 1200,
  /** 最多返回几道菜 */
  maxDishes: 3,
  /** 每道菜最多几条步骤 */
  maxSteps: 20,

  // ---- 时间预算（单位 ms） ----
  // 关系必须严格递增：单次外呼 ≤ 该段预算 < 云函数超时(60s) < 客户端超时(65s)。
  // 只有递增，云函数才能先自己收尾，不会出现「用户已看到失败、云端还在跑、还在计费」。
  /** 识图段预算：sensenova 实测 8~14 s，给到 22 s 兜住网关长尾；重试共用这份预算 */
  visionTimeout: 30000,
  /** 检索段总预算：最多 4 个检索式 × 多引擎 + 5 次正文抓取，串行 */
  searchBudget: 12000,
  /** 想菜名（食材 → 菜名）的时间预算 */
  ideaTimeout: 10000,
  /** 归纳段预算。输入越长越慢，实测 2 页 × 1200 字符约 10~18 s */
  extractTimeout: 22000,
  /** 单次 HTTP 抓取上限 */
  fetchTimeout: 8000,
  /** 整条链路的总预算：必须小于云函数超时（55 s），留出收尾与返回的时间 */
  totalBudgetMs: 55000,
  /** 剩余预算低于此值就不再发起新请求 */
  minAttemptMs: 1500
}

/** 默认网关与模型（与 aiParseRequest 同源，换网关只改这里或环境变量） */
const DEFAULT_BASE_URL = 'https://api.hcnsec.cn/v1'
/**
 * 识图模型。
 *
 * 2026-11-10 在同一张菜品图上实测（tools/probe-vision.mjs）：
 *   sensenova-6.8-flash   10.6 s，直接给出合法 JSON，无多余叙述  ← 采用
 *   MiniMax-M3.1-Flash    超过 120 s 未返回（该模型强制长推理，识图档位不稳定）
 * 归纳任务同样用它：实测 6 s 出结构化 JSON，比换模型省一次鉴权与连接开销。
 */
const DEFAULT_VISION_MODEL = 'sensenova-6.8-flash'
const DEFAULT_EXTRACT_MODEL = 'sensenova-6.8-flash-lite'

/**
 * 识图提示词。
 *
 * 三条硬要求，缺一条「只识别食材」就守不住：
 *   1. 只输出两个字段，没有描述画面的位置——模型想多说也没地方写；
 *   2. 明确列出禁止识别的内容（人、脸、文字、证件、屏幕、地点、品牌、场景），
 *      并且要求「不要提及」而不只是「不要输出」，避免它在食材名里夹带；
 *   3. 与吃无关时 food=false、ingredients=[]，禁止猜——猜出来的食材会一路传到检索段，
 *      变成一条无中生有的菜谱。
 */
const VISION_PROMPT =
  '你是食材识别器，唯一任务是认出画面里能吃的东西。只输出 JSON：' +
  '{"food":true|false,"ingredients":[{"name":"食材通用中文名","amount":"画面可见数量，看不清就空串"}]}。' +
  '规则：' +
  '1) 只写食材本身，用常见叫法（番茄、鸡蛋、青椒、土豆、五花肉），最多 12 项；' +
  '2) 画面里的人、脸、身体、手势、文字、包装上的品牌、证件、屏幕内容、房间、地点、场景，' +
  '一律不识别、不描述、不在任何字段里提及；' +
  '3) 画面与食物无关时 food=false 且 ingredients=[]，不许猜测、不许拿常见食材凑数；' +
  '4) 只写食材，不要写菜名、不要写做法、不要写评价。'

/**
 * 「这几样能做什么」提示词。
 *
 * 为什么要有这一步：检索式的质量决定整条链路的成败。用食材拼检索式时，
 * 必应会把「番茄 鸡蛋 做法」拐到番茄小说官网（实体优先），360 虽然能给出菜谱页
 * 但高频访问会被限流。而用**菜名**检索（「西红柿炒鸡蛋 做法」）在三个引擎上都稳定命中菜谱站。
 * 所以先让模型把食材翻译成 2~3 个具体菜名，再去搜这些菜名——这一步换来的是检索稳定性。
 *
 * 约束「只用给定食材」是防止它推荐需要额外采购的菜：用户的场景是「手头只有这些」。
 */
const DISH_IDEA_PROMPT =
  '你是家常菜顾问。根据用户现有的食材，给出 3 个最可能做得成的家常菜名，只输出 JSON：{"dishes":["菜名"]}。' +
  '要求：' +
  '1) 每道菜的主料必须在给定食材内，最多允许缺 1 样常见配料（盐、油、生抽等调料不算）；' +
  '2) 只给常见家常菜，不要编造冷门菜名，不要写做法；' +
  '3) 菜名用最通用的叫法（西红柿炒鸡蛋 / 番茄炒蛋 都行，选一个）；' +
  '4) 给定食材做不成任何菜时返回空数组。'

/**
 * 归纳提示词。
 *
 * 「只依据资料」是这一段的全部价值：没有它，模型会凭记忆写出一份看起来很像、
 * 但网上根本没有的菜谱，来源链接就成了摆设。
 * 资料编号回填由程序做（sourceIndex → 真实 URL），模型只负责指认它用了第几份资料。
 */
const EXTRACT_PROMPT =
  '你是家常菜谱整理助手。只依据给定资料整理，不得补充资料里没有的步骤或用量。' +
  '输出 JSON：{"dishes":[{"name":"菜名","minutes":整数分钟,"difficulty":"简单|中等|稍难",' +
  '"uses":["用到的食材"],"steps":["步骤，一条一句"],"tips":"一句话要点，可为空串","sourceIndex":资料编号}]}。' +
  '要求：' +
  '1) 最多 3 道菜，优先选主要食材用得最多的；' +
  '2) 保留资料中的完整制作顺序，按切配、腌制、烹调、熟度检查和出锅拆成可操作的步骤，通常 6-12 条，最多 20 条，每条不超过 160 字；' +
  '资料提供的用量、切配尺寸、火候、温度、时长与熟度状态都应保留，分次用料写清各次用量，资料没有给出的数字不要编造；' +
  '3) uses 只能写用户现有的食材；' +
  '4) minutes 按资料里的时间估，资料没写就按步骤数量合理给整数；' +
  '5) 资料不足以支撑一道完整菜谱时，dishes 返回空数组，不要凑；' +
  '6) 每份资料最多出一道菜，不同资料的菜**不要合并**，菜名重复的只保留一条。'

/** 非食物名词：模型偶尔把容器、人物、场景当食材吐出来，这里兜一道 */
const NON_FOOD = [
  '人', '男人', '女人', '男孩', '女孩', '小孩', '手', '手指', '脸', '头发', '衣服', '背景',
  '桌子', '桌面', '盘子', '碗', '锅', '筷子', '勺子', '砧板', '厨房', '冰箱', '房间', '地板',
  '文字', '标签', 'logo', 'Logo', 'LOGO', '品牌', '包装袋', '快递', '身份证', '手机', '屏幕',
  '证件', '名片', '收据', '发票', '地址', '二维码'
]

/** 隐私特征：出现即判定「模型越界描述了无关信息」，整条结果作废 */
const PRIVACY_PATTERN =
  /(\d{17}[\dXx]|\b1[3-9]\d{9}\b|[\w.+-]+@[\w-]+\.[A-Za-z]{2,}|身份证|银行卡|护照号|家庭住址|门牌号)/

/** 允许出现在 amount 里的字符（数量词），其余一律清空——避免把描述性句子塞进数量字段 */
const AMOUNT_PATTERN = /^[0-9０-９一二三四五六七八九十半两百千万约.．\/、个只根颗瓣勺克片张把块条碗杯袋包盒串小大中]+$/

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function cleanText(value, maxLength) {
  return redactPrivateText(String(value == null ? '' : value).trim()).slice(0, maxLength)
}

function firstNonEmpty(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
}

/** 同目录私有配置（不进版本库），缺失时静默跳过 */
function readLocalConfig() {
  try {
    // eslint-disable-next-line global-require
    const local = require('./config.local.js')
    return local && typeof local === 'object' ? local : {}
  } catch (error) {
    return {}
  }
}

function readConfig() {
  const env = (typeof process !== 'undefined' && process.env) || {}
  const local = readLocalConfig()
  return {
    apiKey: firstNonEmpty(env.DASHSCOPE_API_KEY, env.AI_API_KEY, env.OPENAI_API_KEY, local.apiKey),
    baseUrl: firstNonEmpty(env.AI_API_URL, env.OPENAI_BASE_URL, local.baseUrl, DEFAULT_BASE_URL),
    visionModel: firstNonEmpty(env.AI_VISION_MODEL, local.visionModel, DEFAULT_VISION_MODEL),
    extractModel: firstNonEmpty(env.AI_EXTRACT_MODEL, local.extractModel, DEFAULT_EXTRACT_MODEL)
  }
}

function joinUrl(base, suffix) {
  return String(base || '').replace(/\/+$/, '') + suffix
}

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

/**
 * HTTP 取文本。
 * 云端 Node 16 没有全局 fetch，与 aiParseRequest 同样的双路径：
 * 优先 fetch，缺失时退回 uniCloud.httpclient。
 */
async function httpText(url, { headers = {}, timeoutMs = LIMITS.fetchTimeout, redirect = 'follow', withMeta = false } = {}) {
  const ms = Math.max(LIMITS.minAttemptMs, Number(timeoutMs) || LIMITS.fetchTimeout)
  const finalHeaders = { 'User-Agent': UA, 'Accept-Language': 'zh-CN,zh;q=0.9', ...headers }
  const pack = (text, cookies) => (withMeta ? { text, cookies } : text)

  if (typeof fetch === 'function') {
    const controller = typeof AbortController === 'function' ? new AbortController() : null
    const timer = controller ? setTimeout(() => controller.abort(), ms) : null
    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: finalHeaders,
        signal: controller ? controller.signal : undefined,
        redirect
      })
      if (!response.ok) {
        const error = new Error(`HTTP ${response.status}`)
        error.status = response.status
        throw error
      }
      // 搜狗/360 的跳转页要靠 Cookie 才认，搜完要把 Set-Cookie 带回给下一跳
      const cookies = typeof response.headers.getSetCookie === 'function'
        ? response.headers.getSetCookie().map((item) => item.split(';')[0]).join('; ')
        : ''
      return pack(await response.text(), cookies)
    } finally {
      if (timer) clearTimeout(timer)
    }
  }

  if (typeof uniCloud !== 'undefined' && uniCloud && uniCloud.httpclient) {
    const res = await uniCloud.httpclient.request(url, {
      method: 'GET',
      headers: finalHeaders,
      dataType: 'text',
      timeout: ms
    })
    if (!res || res.status < 200 || res.status >= 300) {
      const error = new Error(`HTTP ${res && res.status}`)
      error.status = res && res.status
      throw error
    }
    return pack(String(res.data || ''), '')
  }
  throw new Error('当前环境不支持 HTTP 请求')
}

/** 统一的 JSON POST（模型调用） */
async function postJson(url, headers, bodyText, timeoutMs) {
  const ms = Math.max(LIMITS.minAttemptMs, Number(timeoutMs) || LIMITS.fetchTimeout)

  if (typeof fetch === 'function') {
    const controller = typeof AbortController === 'function' ? new AbortController() : null
    const timer = controller ? setTimeout(() => controller.abort(), ms) : null
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: bodyText,
        signal: controller ? controller.signal : undefined
      })
      if (!response.ok) {
        const text = await response.text().catch(() => '')
        const error = new Error(`HTTP ${response.status} ${text.slice(0, 160)}`)
        error.status = response.status
        throw error
      }
      return await response.json()
    } catch (error) {
      if (error && error.name === 'AbortError') {
        const timeoutError = new Error('模型响应超时')
        timeoutError.timeout = true
        throw timeoutError
      }
      // undici 的 TypeError('fetch failed') 不带细节，真正的错因在 cause 里
      // （ECONNRESET / UND_ERR_SOCKET / 证书问题）。不把它写进 message，
      // 排查时只会看到一句没有信息量的 fetch failed。
      if (error && error.cause) {
        error.message = `${error.message}（${error.cause.code || error.cause.message || error.cause}）`
      }
      throw error
    } finally {
      if (timer) clearTimeout(timer)
    }
  }

  if (typeof uniCloud !== 'undefined' && uniCloud && uniCloud.httpclient) {
    const res = await uniCloud.httpclient.request(url, {
      method: 'POST',
      headers,
      content: bodyText,
      dataType: 'json',
      timeout: ms
    })
    if (!res || res.status < 200 || res.status >= 300) {
      const error = new Error(`HTTP ${res && res.status}`)
      error.status = res && res.status
      throw error
    }
    return res.data
  }
  throw new Error('当前环境不支持 HTTP 请求')
}

/**
 * 模型调用（带一次重试）。
 *
 * 网关抖动是常态而不是例外：实测同一张图、同一参数，连续两次调用一次 10.6 s 正常返回、
 * 下一次 20 s 超时，再下一次 connect timeout。识图与归纳都是「一次失败整条链路作废」的关键段，
 * 不重试的话，用户看到的是「时好时坏」，而不是一个稳定的产品。
 *
 * 重试只有一次，且两次共享同一份时间预算——重试的意义是兜住抖动，不是无限续命。
 */
async function callModel(config, body, timeoutMs, attempts = 2) {
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` }
  const url = joinUrl(config.baseUrl, '/chat/completions')
  const text = JSON.stringify(body)
  const start = Date.now()
  let last = null
  for (let i = 0; i < attempts; i++) {
    const remain = timeoutMs - (Date.now() - start)
    if (remain < LIMITS.minAttemptMs) break
    try {
      return await postJson(url, headers, text, remain)
    } catch (error) {
      last = error
      // 4xx 是请求本身的问题（模型名不对、参数不被接受），重试不会有不同结果
      if (error && error.status && error.status >= 400 && error.status < 500) throw error
    }
  }
  throw last || new Error('模型调用未开始')
}

function pickContent(payload) {
  const message = payload && payload.choices && payload.choices[0] && payload.choices[0].message
  if (!message) return ''
  const content = message.content
  if (typeof content === 'string' && content.trim()) return content
  if (Array.isArray(content)) {
    const joined = content
      .map((part) => (typeof part === 'string' ? part : (part && part.text) || ''))
      .join('')
    if (joined.trim()) return joined
  }
  const reasoning = message.reasoning_content
  return typeof reasoning === 'string' ? reasoning : ''
}

/** 模型输出里稳健取 JSON（模型常包 ```json 围栏或前后带解释） */
function extractJson(text) {
  if (text == null) return null
  if (typeof text === 'object') return text
  const raw = String(text).trim()
  if (!raw) return null
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenced ? fenced[1] : raw
  const start = candidate.indexOf('{')
  const end = candidate.lastIndexOf('}')
  if (start === -1 || end <= start) return null
  try {
    const parsed = JSON.parse(candidate.slice(start, end + 1))
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

function decodeEntities(text) {
  return String(text)
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
}

/** HTML → 纯文本（去脚本、样式、注释与标签，保留换行便于模型读步骤） */
function htmlToText(html) {
  return decodeEntities(
    String(html)
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<\/(p|div|li|h[1-6]|tr|br)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
}

/**
 * 检索：360 搜索结果页。
 *
 * 为什么不用必应：2026-11-10 实测，必应对多词中文查询会「认实体」——
 * 搜「土豆炖鸡腿 做法」返回的是土豆的百科与土豆网视频，搜「番茄 鸡蛋 做法」返回番茄小说官网，
 * 而同一时刻 360 与搜狗都能给出真实菜谱页。必应只在「菜名 + 做法」这种短查询上可用，
 * 因此保留为兜底，主路径走 360。
 *
 * 360 的链接是跳转地址，真实地址在 data-mdurl 属性里，必须取它——否则抓正文会抓到跳转页。
 */
async function search360(query, deadline) {
  const budget = Math.min(LIMITS.fetchTimeout, deadline - Date.now())
  if (budget < LIMITS.minAttemptMs) return []
  const url = `https://www.so.com/s?q=${encodeURIComponent(query)}`
  let html = ''
  try {
    html = await httpText(url, { timeoutMs: budget })
  } catch (error) {
    return []
  }
  const out = []
  for (const block of html.split(/<li class="res-list/).slice(1)) {
    const head = block.match(/<h3[^>]*class="res-title[^"]*"[^>]*>([\s\S]*?)<\/h3>/i)
    if (!head) continue
    const tag = head[1].match(/<a[^>]*>/i)
    if (!tag) continue
    /**
     * 真实地址在 data-mdurl 里，href 是 so.com/link?m=... 的跳转。
     * 这个跳转**带会话签名**：实测直接 GET 会返回 400（即使补上 Cookie 与 Referer），
     * 只有浏览器执行页面里的 JS 才会跳到目标站。所以宁可少几条结果，也只取 mdurl。
     */
    const target = normalizeUrl((tag[0].match(/data-mdurl="([^"]+)"/i) || [])[1] || '')
    if (!target) continue
    const title = htmlToText(head[1].replace(/<[^>]*>/g, ' ')).replace(/\n/g, ' ').slice(0, 80)
    if (!title) continue
    // 360 的摘要有两种 class：res-desc 是正文摘要，g-linkinfo 只是站点名，后者没有信息量
    const desc = block.match(/<p[^>]*class="res-desc[^"]*"[^>]*>([\s\S]*?)<\/p>/i)
    out.push({
      url: target,
      title,
      snippet: desc ? htmlToText(desc[1]).replace(/\n/g, ' ').slice(0, 160) : ''
    })
    if (out.length >= 8) break
  }
  return out
}

/**
 * 兜底检索：必应 RSS。
 *
 * 用 RSS 而不是抓 HTML：结果页是 JS 渲染 + 实体卡片，HTML 里既有广告位也有「相关实体」，
 * 解析规则一年改三回；RSS 只有 <item>，字段稳定，且同样免费。
 *
 * 必应的坑在**查询词**而不是解析：含「番茄」「土豆」这类有同名实体的词时，它会把整条查询
 * 拐到实体上（番茄小说、土豆网），后半句完全不看。实测加「家常菜谱」前缀能把这个拐弯掰回来
 * （返回搜狐/知乎/网易的家常菜合集），所以调用方给必应喂的检索式带了前缀。
 */
async function searchBing(query, deadline) {
  const budget = Math.min(LIMITS.fetchTimeout, deadline - Date.now())
  if (budget < LIMITS.minAttemptMs) return []
  let xml = ''
  try {
    xml = await httpText(`https://cn.bing.com/search?q=${encodeURIComponent(query)}&format=rss`, { timeoutMs: budget })
  } catch (error) {
    return []
  }
  const out = []
  for (const match of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const block = match[1]
    const title = htmlToText((block.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '').replace(/\n/g, ' ').slice(0, 80)
    const url = normalizeUrl(((block.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '').replace(/&amp;/g, '&'))
    if (!url || !title) continue
    const snippet = htmlToText((block.match(/<description>([\s\S]*?)<\/description>/) || [])[1] || '')
      .replace(/\n/g, ' ')
      .slice(0, 160)
    out.push({ url, title, snippet })
    if (out.length >= 8) break
  }
  return out
}

/**
 * 兜底检索：搜狗。
 *
 * 什么时候需要它：360 对同一 IP 的高频访问会返回「访问异常页面」（HTTP 200，但正文是验证页，
 * 一条结果都没有）。实测连续二十几次查询后触发，此后一段时间内 360 全部失效。
 * 这时候如果只有一条检索路径，整个功能就变成「偶尔能用」。
 *
 * 搜狗的代价是多一跳：结果链接是 /link?url=... 的编码地址，真实地址在一个
 * `window.location.replace("...")` 的跳转页里。因此每条结果要多花一次请求，
 * 所以只解析前 4 条，且只在 360 无结果时启用。
 */
async function searchSogou(query, deadline) {
  const remain = () => Math.min(LIMITS.fetchTimeout, deadline - Date.now())
  if (remain() < LIMITS.minAttemptMs) return []
  const searchUrl = `https://www.sogou.com/web?query=${encodeURIComponent(query)}`
  let page = null
  try {
    page = await httpText(searchUrl, { timeoutMs: remain(), withMeta: true })
  } catch (error) {
    return []
  }
  const html = page.text
  if (/访问异常|请输入验证码|antispider/i.test(html.slice(0, 4000))) return []

  const candidates = []
  for (const match of html.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/g)) {
    const link = match[1].match(/href="(\/link\?url=[^"]+)"/i)
    if (!link) continue
    const title = htmlToText(match[1].replace(/<[^>]*>/g, ' ')).replace(/\n/g, ' ').slice(0, 80)
    candidates.push({ href: link[1].replace(/&amp;/g, '&'), title })
    if (candidates.length >= 4) break
  }

  const out = []
  for (const item of candidates) {
    if (deadline - Date.now() < LIMITS.minAttemptMs) break
    try {
      const body = await httpText('https://www.sogou.com' + item.href, {
        headers: { Referer: searchUrl, Cookie: page.cookies },
        timeoutMs: remain()
      })
      const target = normalizeUrl(
        (body.match(/location\.replace\("([^"]+)"\)/i) || [])[1] ||
        (body.match(/URL='([^']+)'/i) || [])[1] ||
        ''
      )
      if (target) out.push({ url: target, title: item.title, snippet: '' })
    } catch (error) {
      // 单条解析失败不影响其余结果
    }
  }
  return out
}

/** 明显的非菜谱站点：视频、百科、电商、小说、问答，抓了也没正文 */
const JUNK_URL =
  /(so\.com\/link|ai\.so\.com|hao\.360\.com|360kuai|bilibili\.com|douyin|kuaishou|youtube|baike\.baidu|zhihu\.com\/question|douban\.com\/subject|taobao|tmall|jd\.com|pinduoduo|xiaohongshu|fanqienovel|tudou\.com|iqiyi|youku|qq\.com\/appdetail|apps\.microsoft)/i

/** 结果是否像菜谱页：标题或摘要里要出现做法类词，避免把食材科普当菜谱 */
const RECIPE_HINT = /(做法|菜谱|步骤|怎么做|家常|食谱|烹饪|下厨房|美食)/

/**
 * 菜谱站白名单。
 * 分两档而不是一档：简书、搜狐、美食天下这类是**服务端渲染**，抓下来就是完整步骤；
 * 豆果、下厨房的 cookbook 页是前端渲染，HTML 里只有评论墙，抓了也白抓。
 * 所以后者只给很低的加分，靠 fetchPage 的内容判定把它们淘汰掉。
 */
const RECIPE_SITE = /(jianshu\.com\/p\/|sohu\.com\/a\/|meishichina\.com\/recipe|xiangha\.com|shipu|caipu|meishi)/i
const RECIPE_SITE_WEAK = /(douguo\.com|xiachufang\.com)/i

/** 列表页/专题页只有标题，没有可照做的步骤，抓了也是浪费预算 */
const LIST_PAGE = /(xiachufang\.com\/category|\/category\/|\/tag\/|\/tags\/|\/search|\/list|\/topic)/i

function rankResults(list) {
  return list
    .filter((item) => item && item.url && !JUNK_URL.test(item.url) && !LIST_PAGE.test(item.url))
    .map((item) => {
      let score = 0
      if (RECIPE_SITE.test(item.url)) score += 4
      if (RECIPE_SITE_WEAK.test(item.url)) score += 1
      if (RECIPE_HINT.test(item.title)) score += 3
      if (RECIPE_HINT.test(item.snippet)) score += 2
      if (/\.(mp4|pdf|zip|apk|jpg|png)$/i.test(item.url)) score -= 5
      return { ...item, score }
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
}

/**
 * 抓正文：失败或「不像菜谱」都返回 null，不抛错（一个页面挂掉不该毁掉整次请求）。
 *
 * 必须做内容判定，只看 HTTP 200 是不够的：实测豆果/下厨房的 cookbook 页是前端渲染，
 * 抓到的是「作品列表 + 用户名」的评论墙，正文步骤根本不在 HTML 里；
 * 把这种页面送进模型，模型只能回一个空数组——看起来像「搜不到菜谱」，
 * 实际是抓错了东西。判定依据是烹饪动词与长度，二者都不满足就当没抓到。
 */
async function fetchPage(item, deadline) {
  const budget = Math.min(LIMITS.fetchTimeout, deadline - Date.now())
  if (budget < LIMITS.minAttemptMs) return null
  try {
    const html = await httpText(item.url, { timeoutMs: budget })
    const text = htmlToText(html)
    if (text.length < 600) return { reject: '正文过短' }
    if (!isRecipeText(text)) return { reject: '没有步骤正文' }
    return { ...item, text: text.slice(0, LIMITS.maxPageChars) }
  } catch (error) {
    return { reject: `HTTP ${(error && error.status) || (error && error.name) || 'error'}` }
  }
}

/**
 * 把长文截到「跟这次食材有关的那一段」。
 *
 * 合集类文章（「50 道家常菜做法大全」）动辄上万字，直接取前 1600 字大概率截在别的菜上，
 * 模型看不到目标菜的做法，只能回空数组——表现是「明明搜到了却整理不出来」。
 * 这里以食材首次出现的位置为锚点，取前后一段窗口，命中率比盲截高得多。
 */
function focusText(text, names, maxChars = LIMITS.maxPageChars) {
  if (text.length <= maxChars) return text
  // 前 400 字基本是站点导航，从后面开始找，避免被「首页 / 菜谱 / 家常菜」这类词误导
  const from = Math.min(400, Math.floor(text.length / 4))
  let anchor = -1
  for (const name of names) {
    const index = text.indexOf(name, from)
    if (index >= 0 && (anchor < 0 || index < anchor)) anchor = index
  }
  if (anchor < 0) return text.slice(0, maxChars)
  const start = Math.max(0, anchor - 300)
  return text.slice(start, start + maxChars)
}

/** 烹饪动词/量词：一页正文里出现 3 个以上，才当作「有步骤可读」的菜谱页 */
const COOK_WORDS = ['步骤', '做法', '锅中', '翻炒', '加入', '倒入', '大火', '小火', '中火', '分钟', '腌制', '出锅', '切块', '热油']

/**
 * 页面是否「有步骤可读」。
 *
 * 判定标准是「步骤/做法」字样 + 至少 4 个烹饪动词，而不是长度或 HTTP 状态：
 * 豆果 cookbook 页的评论区里也有「加入」「出锅」这类词，只数动词会被骗过去，
 * 结果是送进模型的是一面评论墙，模型只能回空数组。
 */
function isRecipeText(text) {
  /**
   * 最强信号是「步骤1 / 步骤2 …」这类编号：菜谱站无论怎么排版，步骤都会带编号。
   * 豆果的 cookbook 页正文只有一千多字（步骤短、页面其余部分是导航），
   * 用长度或烹饪动词数量都会误判；而步骤编号出现 3 次以上，基本可以确定有正文步骤。
   */
  const numbered = (text.match(/步骤\s*[0-9一二三四五六七八九十]/g) || []).length
  if (numbered >= 3) return true
  if (!/步骤|做法|烹饪过程/.test(text)) return false
  let hits = 0
  for (const word of COOK_WORDS) {
    if (text.includes(word)) hits++
  }
  if (hits >= 4) return true
  /**
   * 合集类文章（「50 道家常菜做法大全」）不用「步骤1」编号，而是「1. 番茄炒蛋」这种列表，
   * 动词密度也低。这类页面篇幅很长且确实含做法，放宽到「长正文 + 3 个动词」，
   * 否则模型永远只能拿到空结果。
   */
  return text.length > 1800 && hits >= 3
}

/**
 * 结果页里的 mdurl 偶尔带脏尾巴（实测豆果移动版会变成
 * `.../cookbook/783258.html?isapp=-1.html.html.html...`），
 * 直接展示给用户是一条打不开的链接，因此按第一个 .html 截断并做长度兜底。
 */
function normalizeUrl(url) {
  let value = String(url || '').trim()
  const cut = value.toLowerCase().indexOf('.html')
  if (cut > 0) value = value.slice(0, cut + 5)
  if (value.length > 180) value = value.slice(0, 180)
  return /^https?:\/\/[^\s]+$/i.test(value) ? value : ''
}

/**
 * 检索式。
 *
 * 2026-11-10 实测了三条路，结论直接决定了这里的写法：
 *   · 必应：对含「土豆」「番茄」这类有同名实体的查询会**整条跑偏**——
 *     搜「土豆炖鸡腿 做法」返回土豆百科与土豆网视频，搜「番茄 鸡蛋 做法」返回番茄小说官网，
 *     与查询后半段无关。因此不能作为主路径。
 *   · 菜谱站站内搜索（美食天下 / 下厨房 / 香哈）：Cloudflare 与滑动验证拦死，403/验证码。
 *   · 360：结果相关，且**支持 site:** 限定，能直接给出 douguo.com/cookbook 这类正文页。
 * 所以主路径是 360 + site: 限定（精确），再用通用检索式兜一层（覆盖白名单外的站点）。
 */
/**
 * 检索时不参与拼词的常备调料/香辛料。
 *
 * 它们出现在几乎每道菜里，写进检索式只会稀释关键词：实测「鸡蛋 香油 芝麻 做法」
 * 搜回来的全是「一碗芝麻配 2 个鸡蛋」这类冷门做法，而「鸡蛋 做法」能直接命中蛋羹、炒蛋。
 * 注意这些词**不参与检索，但仍保留在食材清单里**——用户看到的应该是完整的识别结果。
 */
const QUERY_SKIP = [
  '盐', '糖', '白糖', '冰糖', '油', '香油', '芝麻油', '橄榄油', '食用油', '生抽', '老抽', '酱油',
  '醋', '香醋', '米醋', '料酒', '蚝油', '淀粉', '胡椒', '黑胡椒', '白胡椒', '鸡精', '味精',
  '葱', '小葱', '姜', '蒜', '干辣椒', '辣椒', '花椒', '香菜', '芝麻', '水', '清水'
]

function buildQueries(ingredients, note, ideas = []) {
  const main = ingredients.filter((item) => !QUERY_SKIP.includes(item.name))
  const pool = main.length ? main : ingredients
  const names = pool.slice(0, LIMITS.maxQueryIngredients).map((item) => item.name)
  const joined = names.join(' ')
  /**
   * 菜名检索式排在最前面：命中率高、结果就是具体那道菜，抓下来就能整理出步骤。
   * 食材检索式留作兜底——菜名可能是模型编的，库里没有这道菜时只能回到食材。
   */
  const queries = []
  for (const dish of ideas) queries.push(`${dish} 做法`, `${dish} 菜谱 步骤`)
  if (note) queries.push(`${joined} ${note} 做法`)
  queries.push(`${joined} 做法 步骤`, `家常菜谱 ${joined} 做法`, `site:jianshu.com ${joined} 做法`)
  return [...new Set(queries)]
}

/**
 * 食材归一化：这是「只识别食材」的**数据边界**。
 *
 * 提示词只能请求，不能强制。模型完全可能在 name 里写「一个男人的手」或「冰箱里的番茄和牛奶」，
 * 也可能把包装上的电话写进 amount。这里逐条过筛，并且**丢弃即不回显**——
 * 只有做到「不进输出」，才算真的没识别其余信息。
 *
 * @returns {{list: Array<{name:string,amount:string}>, dropped: number, privacyHit: boolean}}
 */
function normalizeIngredients(raw) {
  const list = []
  const seen = new Set()
  let dropped = 0
  let privacyHit = false

  const items = Array.isArray(raw) ? raw : []
  for (const item of items) {
    const source = typeof item === 'string' ? { name: item } : item || {}
    const name = cleanText(source.name, LIMITS.maxNameChars)
    if (!name) {
      dropped++
      continue
    }
    if (PRIVACY_PATTERN.test(name) || PRIVACY_PATTERN.test(String(source.amount || ''))) {
      privacyHit = true
      dropped++
      continue
    }
    // 含数字/字母/标点 → 不是食材名，而是描述性文字
    if (!/^[\u4e00-\u9fa5·（）()]+$/.test(name)) {
      dropped++
      continue
    }
    /**
     * 含虚词或口语成分的，是句子而不是食材名（「番茄和鸡蛋放在一起」「看起来很新鲜」）。
     * 中文没有空格分词，只能靠这类功能词判断：真实的食材名（番茄、五花肉、小葱）
     * 不会包含「和、的、在、看、放、很」这些字。
     */
    if (/[和与的在了是有看放很这那些个把被从对到就都还又]/.test(name)) {
      dropped++
      continue
    }
    if (NON_FOOD.some((word) => name.includes(word))) {
      dropped++
      continue
    }
    if (seen.has(name)) {
      dropped++
      continue
    }
    seen.add(name)
    const amountRaw = cleanText(source.amount, 12)
    const amount = AMOUNT_PATTERN.test(amountRaw) ? amountRaw : ''
    list.push({ name, amount })
    if (list.length >= LIMITS.maxIngredients) break
  }
  return { list, dropped, privacyHit }
}

/** 识图：返回 { food, ingredients } 或 null（未配置密钥） */
async function recognize(image, config) {
  const body = {
    model: config.visionModel,
    temperature: 0,
    // 该模型会先花 token 思考再给正文，600 时实测出现过 content 为空（预算被思考吃光）
    max_tokens: 1200,
    messages: [
      { role: 'system', content: VISION_PROMPT },
      {
        role: 'user',
        content: [
          { type: 'image_url', image_url: { url: image } },
          { type: 'text', text: '识别画面里的食材，只输出 JSON。' }
        ]
      }
    ]
  }
  const payload = await callModel(config, body, LIMITS.visionTimeout)
  const parsed = extractJson(pickContent(payload))
  if (!parsed) return { ok: false, code: 'SCHEMA_INVALID', raw: pickContent(payload).slice(0, 200) }
  return { ok: true, food: parsed.food !== false, ingredients: parsed.ingredients }
}

/**
 * 归纳：把抓到的正文交给模型整理成固定结构，再由程序校验。
 *
 * 程序不采信的三件事：
 *   - sourceIndex：越界或缺失的菜直接丢弃（没有来源的菜谱等于编的）；
 *   - minutes：夹到 1~240，非数字给 null 而不是原样透传；
 *   - uses：只保留识别到的食材，模型顺手写进去的「生抽、蚝油」不进 uses（步骤里可以有）。
 */
/** 食材 → 候选菜名（失败时返回空数组，由上层退回食材检索式） */
async function suggestDishes(ingredients, config, timeoutMs) {
  const body = {
    model: config.extractModel,
    temperature: 0.2,
    max_tokens: 300,
    messages: [
      { role: 'system', content: DISH_IDEA_PROMPT },
      { role: 'user', content: `现有食材：${ingredients.map((item) => item.name).join('、')}` }
    ]
  }
  const payload = await callModel(config, body, timeoutMs)
  const parsed = extractJson(pickContent(payload))
  const list = Array.isArray(parsed && parsed.dishes) ? parsed.dishes : []
  return list
    .map((item) => cleanText(item, 12))
    .filter((item) => item && !/[和与的在了是有看放很这那些个把被从对到就都还又]/.test(item))
    .slice(0, 3)
}

async function extractDishes(ingredients, pages, config, timeoutMs = LIMITS.extractTimeout) {
  const ctx = pages
    .map((page, index) => `【资料${index + 1}】${page.title}\nURL: ${page.url}\n${page.text}`)
    .join('\n\n')
  const names = ingredients.map((item) => item.name)
  const body = {
    model: config.extractModel,
    temperature: 0,
    max_tokens: 2200,
    messages: [
      { role: 'system', content: EXTRACT_PROMPT },
      { role: 'user', content: `现有食材：${names.join('、')}\n\n${ctx}` }
    ]
  }
  const payload = await callModel(config, body, timeoutMs)
  const content = pickContent(payload)
  const parsed = extractJson(content)
  // 原文留一小段进日志：菜谱数为 0 时，只有能看到模型到底返回了什么，才知道是
  // 「资料里真没有」还是「字段不合规被程序丢掉」
  const raw = String(content || '').replace(/\s+/g, ' ').slice(0, 240)
  if (!parsed || !Array.isArray(parsed.dishes)) return { ok: false, code: 'SCHEMA_INVALID', raw }

  const have = new Set(names)
  const dishes = []
  const usedNames = new Set()
  for (const raw of parsed.dishes) {
    if (!raw || typeof raw !== 'object') continue
    const name = cleanText(raw.name, 20)
    if (!name || usedNames.has(name)) continue
    const index = Number(raw.sourceIndex)
    const page = Number.isInteger(index) && index >= 1 && index <= pages.length ? pages[index - 1] : null
    if (!page) continue

    const steps = (Array.isArray(raw.steps) ? raw.steps : [])
      .map((step) => cleanText(step, 240))
      .filter(Boolean)
      .slice(0, LIMITS.maxSteps)
    if (steps.length < 2) continue

    const minutesRaw = Number(raw.minutes)
    const uses = (Array.isArray(raw.uses) ? raw.uses : [])
      .map((item) => cleanText(item, LIMITS.maxNameChars))
      .filter((item) => have.has(item))

    dishes.push({
      name,
      minutes: Number.isFinite(minutesRaw) ? clamp(Math.round(minutesRaw), 1, 240) : null,
      difficulty: ['简单', '中等', '稍难'].includes(String(raw.difficulty)) ? String(raw.difficulty) : '简单',
      uses: uses.length ? uses : names.filter((item) => steps.join('').includes(item)).slice(0, 4),
      steps,
      tips: cleanText(raw.tips, 40),
      source: { title: page.title, url: page.url }
    })
    usedNames.add(name)
    if (dishes.length >= LIMITS.maxDishes) break
  }
  return { ok: true, dishes, raw, count: parsed.dishes.length }
}

/** 固定输出格式：成功 */
function okResult(ingredients, dishes, meta) {
  return {
    ok: true,
    status: 'OK',
    ingredients,
    dishes,
    message: `看到 ${ingredients.map((item) => item.name).join('、')}，找到 ${dishes.length} 道能做的菜。`,
    meta
  }
}

/** 固定输出格式：失败。文案里不出现任何画面内容，只有状态与下一步建议 */
function failResult(status, message, meta) {
  return { ok: false, status, ingredients: [], dishes: [], message, meta }
}

/**
 * 把结构化结果渲染成固定文本格式（CLI 演示、日志、以及客户端不支持富渲染时的兜底）。
 * 格式固定：食材一行，每道菜一段（菜名/用时/难度 → 用到 → 步骤 → 来源）。
 */
function toPlainText(result) {
  if (!result.ok) return `【${result.status}】${result.message}`
  const lines = [`食材：${result.ingredients.map((item) => (item.amount ? `${item.name}（${item.amount}）` : item.name)).join('、')}`]
  result.dishes.forEach((dish, index) => {
    const head = [`${index + 1}. ${dish.name}`, dish.minutes ? `${dish.minutes} 分钟` : '', dish.difficulty].filter(Boolean).join(' · ')
    lines.push('', head)
    if (dish.uses.length) lines.push(`   用到：${dish.uses.join('、')}`)
    dish.steps.forEach((step, stepIndex) => lines.push(`   ${stepIndex + 1}) ${step}`))
    if (dish.tips) lines.push(`   要点：${dish.tips}`)
    lines.push(`   来源：${dish.source.title} ${dish.source.url}`)
  })
  return lines.join('\n')
}

function normalizeImage(value) {
  const raw = typeof value === 'string' ? value.trim() : ''
  if (!raw) return { error: '没有收到图片' }
  const isDataUrl = /^data:image\/[a-z0-9.+-]+;base64,/i.test(raw)
  const isHttp = /^https?:\/\//i.test(raw)
  if (!isDataUrl && !isHttp) return { error: '这张图我打不开，换一张试试' }
  if (raw.length > LIMITS.maxImageChars) return { error: '图有点大，压小一点再发我' }
  return { image: raw }
}

exports.main = async (event) => {
  const t0 = Date.now()
  const meta = { model: '', ms: 0, searchCount: 0, pageCount: 0, dropped: 0, stages: [] }
  const imageResult = normalizeImage(event && event.image)
  if (imageResult.error) {
    return failResult('IMAGE_INVALID', imageResult.error, meta)
  }
  const image = imageResult.image
  const note = cleanText(event && event.note, LIMITS.maxNote)

  const config = readConfig()
  if (!config.apiKey) {
    return failResult('MODEL_UNAVAILABLE', '拍照识材这会儿还没准备妥当，稍后再试试吧', meta)
  }
  meta.model = config.visionModel

  // ---- ① 识图：只认食材 ----
  let vision
  try {
    vision = await recognize(image, config)
  } catch (error) {
    console.warn('[visionRecipe] 识图失败：', error && error.message)
    meta.stages.push({ step: 'vision', ok: false, message: String(error && error.message).slice(0, 120) })
    return failResult(
      error && error.timeout ? 'VISION_TIMEOUT' : 'VISION_FAILED',
      '这张图我有点看不明白，换个角度再拍一张试试',
      meta
    )
  }
  if (!vision.ok) {
    meta.stages.push({ step: 'vision', ok: false, code: vision.code })
    return failResult('VISION_FAILED', '这张图我有点看不明白，换个角度再拍一张试试', meta)
  }

  const normalized = normalizeIngredients(vision.ingredients)
  meta.dropped = normalized.dropped
  meta.stages.push({ step: 'vision', ok: true, food: vision.food, count: normalized.list.length, dropped: normalized.dropped })

  // 与吃无关、或全是被过滤掉的无关内容：统一出口，不描述图里是什么
  if (!vision.food || !normalized.list.length) {
    return failResult(
      'NOT_FOOD',
      '这张图里我没认出能用的食材。拍冰箱里的菜、案板上备好的料，或者直接说说你想做什么。',
      meta
    )
  }

  // ---- ② 联网检索 ----
  const deadline = Date.now() + LIMITS.searchBudget

  /**
   * 食材 → 菜名。这一步失败不影响主链路（退回食材检索式），所以单独 try 且不设重试：
   * 它只是「让检索更准」的优化，不是必需环节。
   */
  let ideas = []
  try {
    ideas = await suggestDishes(normalized.list, config, LIMITS.ideaTimeout)
  } catch (error) {
    console.warn('[visionRecipe] 想菜名失败，退回食材检索：', error && error.message)
  }
  meta.stages.push({ step: 'ideas', ok: ideas.length > 0, ideas })

  const queries = buildQueries(normalized.list, note, ideas)
  /**
   * 三个引擎按顺序试，谁先给出够用的候选就停：360（直连地址、质量最好）→
   * 搜狗（被 360 拉黑时顶上）→ 必应（前两个都空时兜底，且只对短查询有效）。
   * 目标条数按「抓取尝试上限」而不是「最终页数」定——JS 渲染页会被 fetchPage 淘汰，
   * 只准备 2 条候选，一旦都是评论墙就整次失败。
   */
  const seen = new Set()
  const hits = []
  const tried = []
  const merge = (list) => {
    for (const item of list) {
      if (seen.has(item.url)) continue
      seen.add(item.url)
      hits.push(item)
    }
  }
  for (const engine of [search360, searchSogou, searchBing]) {
    if (hits.length >= LIMITS.maxFetchAttempts) break
    /**
     * 同一引擎连续 2 个检索式都空，就判定它当前不可用（被限流会返回「访问异常页面」，
     * 正文里一条结果都没有）。继续换检索式只是把限流撞得更实，所以直接换下一个引擎。
     */
    let emptyRuns = 0
    for (const query of queries.slice(0, 4)) {
      if (hits.length >= LIMITS.maxFetchAttempts || emptyRuns >= 2) break
      if (Date.now() > deadline - LIMITS.minAttemptMs) break
      const list = rankResults(await engine(query, deadline))
      tried.push({ engine: engine.name, query, count: list.length })
      emptyRuns = list.length ? 0 : emptyRuns + 1
      merge(list)
    }
  }
  meta.searchCount = hits.length
  meta.stages.push({ step: 'search', ok: hits.length > 0, queries, tried, hits: hits.length })

  if (!hits.length) {
    return failResult('SEARCH_EMPTY', `没搜到用 ${normalized.list.map((item) => item.name).join('、')} 做的菜，换个说法再试试`, meta)
  }

  const pages = []
  const fetchLog = []
  let attempts = 0
  for (const item of hits) {
    if (pages.length >= LIMITS.maxPages || attempts >= LIMITS.maxFetchAttempts) break
    if (Date.now() > deadline - LIMITS.minAttemptMs) break
    attempts++
    const page = await fetchPage(item, deadline)
    if (page && page.text) {
      pages.push({ ...page, text: focusText(page.text, normalized.list.map((item) => item.name)) })
      fetchLog.push({ url: item.url, ok: true, chars: page.text.length })
    } else {
      fetchLog.push({ url: item.url, ok: false, reason: (page && page.reject) || '未知' })
    }
  }
  meta.pageCount = pages.length
  meta.stages.push({ step: 'fetch', ok: pages.length > 0, pages: pages.map((page) => page.url), fetchLog })

  if (!pages.length) {
    return failResult('SEARCH_EMPTY', '搜到了几个页面但都没能打开，稍后再试试', meta)
  }

  // ---- ③ 归纳 + 程序校验 ----
  /**
   * 归纳段的超时按「总预算剩余多少」动态给：识图与抓取已经花掉的时间必须从这里扣掉，
   * 否则三段各自按自己的上限跑，最坏情况会顶穿云函数超时——那时用户拿到的是一句失败，
   * 而云端还在跑、还在计费。
   */
  const remaining = LIMITS.totalBudgetMs - (Date.now() - t0)
  if (remaining < 6000) {
    meta.stages.push({ step: 'extract', ok: false, message: `总预算不足（剩余 ${remaining}ms）` })
    return failResult('EXTRACT_FAILED', '这次处理有点慢，稍后再试试', meta)
  }

  let extracted
  try {
    extracted = await extractDishes(normalized.list, pages, config, Math.min(LIMITS.extractTimeout, remaining))
  } catch (error) {
    console.warn('[visionRecipe] 归纳失败：', error && error.message)
    meta.stages.push({ step: 'extract', ok: false, message: String(error && error.message).slice(0, 120) })
    return failResult('EXTRACT_FAILED', '菜谱整理这一步没成功，稍后再试试', meta)
  }
  meta.stages.push({
    step: 'extract',
    ok: extracted.ok,
    model: extracted.count,
    kept: extracted.ok ? extracted.dishes.length : 0,
    raw: extracted.raw
  })
  if (!extracted.ok || !extracted.dishes.length) {
    return failResult('SEARCH_EMPTY', '这几页里没有能照着做的完整菜谱，换几样食材再试试', meta)
  }

  meta.ms = Date.now() - t0
  return okResult(normalized.list, extracted.dishes, meta)
}

/**
 * 仅供本地测试：tests/ 与 tools/vision 直接 require 本文件取内部函数。
 * uniCloud 运行时不读 main 之外的导出。
 */
exports.__internal = {
  normalizeIngredients,
  rankResults,
  search360,
  searchSogou,
  searchBing,
  fetchPage,
  isRecipeText,
  isRecipeText,
  normalizeUrl,
  buildQueries,
  toPlainText,
  htmlToText,
  extractJson,
  PRIVACY_PATTERN,
  NON_FOOD,
  LIMITS
}
