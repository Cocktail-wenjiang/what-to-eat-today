'use strict';

/**
 * 推荐云函数（uniCloud）
 *
 * 与原有实现保持完全一致的推荐语义：
 *   - max_minutes 为硬性上限（菜谱用时必须 <= 上限）
 *   - allergy 为硬性排除（对 ingredients + tags 做子串匹配）
 *   - preference 为软性条件；若无命中则放宽口味兜底（mode = rule-fallback）
 *
 * 查询策略（2026-10-24 调整）：
 *   - 用时上限**下推到数据库**，不再每次把全量 510 条拉进内存再筛；
 *   - 口味作为软条件优先下推（tags 数组包含），命中不到再退回「仅用时」查询，
 *     与原来的「先 pick 后 pickFallback」在结果上完全等价；
 *   - 忌口仍是内存子串匹配（跨字段拼接语义在数据库侧无法等价表达）。
 *   动机：云函数按「内存 × 执行时长」计费，每次调用都扫全量会把这个时长固定抬高。
 *
 * 入参（event）：
 *   servings     用餐人数 1~20
 *   max_minutes  最大用时 5~240
 *   preference   口味偏好 1~30 字
 *   allergy      忌口食材，可空
 *
 * 返回：
 *   { id, recommendations: [...], mode, database }
 *   recommendations 每条含 reason（生活化推荐理由）与 fitTags（本次命中的短标签），
 *   两者同源，均由 buildFitTags() 派生，供卡片展示。
 */

const COLLECTION_RECIPES = 'recipes';
const COLLECTION_HISTORY = 'recommendation_history';
const MAX_RESULTS = 3;

// ---------- 校验 ----------
function validate(event) {
    const errors = [];
    const servings = Number(event.servings);
    const maxMinutes = Number(event.max_minutes);
    const preference = String(event.preference == null ? '' : event.preference).trim();
    const allergy = String(event.allergy == null ? '' : event.allergy).trim();

    if (!Number.isInteger(servings) || servings < 1 || servings > 20) {
        errors.push({ field: 'servings', msg: '用餐人数需为 1~20 的整数' });
    }
    if (!Number.isInteger(maxMinutes) || maxMinutes < 5 || maxMinutes > 240) {
        errors.push({ field: 'max_minutes', msg: '最大用时需为 5~240 的整数' });
    }
    if (preference.length < 1 || preference.length > 30) {
        errors.push({ field: 'preference', msg: '口味偏好长度需为 1~30 字' });
    }
    if (allergy.length > 30) {
        errors.push({ field: 'allergy', msg: '忌口食材不超过 30 字' });
    }

    return { errors, value: { servings, maxMinutes, preference, allergy } };
}

// ---------- 规则推荐 ----------
function pick(recipes, { maxMinutes, preference, allergy }) {
    const matches = [];
    for (const recipe of recipes) {
        const tags = recipe.tags || [];
        const ingredients = recipe.ingredients || [];
        const searchable = ingredients.concat(tags).join(' ');

        if (Number(recipe.minutes) > maxMinutes) continue;
        if (allergy && searchable.indexOf(allergy) !== -1) continue;
        if (preference !== '不限' && tags.indexOf(preference) === -1) continue;

        matches.push(recipe);
    }
    return matches;
}

function pickFallback(recipes, { maxMinutes, allergy }) {
    const out = [];
    for (const recipe of recipes) {
        const ingredients = recipe.ingredients || [];
        if (Number(recipe.minutes) > maxMinutes) continue;
        if (allergy && ingredients.join(' ').indexOf(allergy) !== -1) continue;
        out.push(recipe);
    }
    return out;
}

function shuffle(items) {
    const shuffled = items.slice();
    for (let index = shuffled.length - 1; index > 0; index -= 1) {
        const swapIndex = Math.floor(Math.random() * (index + 1));
        const current = shuffled[index];
        shuffled[index] = shuffled[swapIndex];
        shuffled[swapIndex] = current;
    }
    return shuffled;
}

/** 统一裁剪成前端需要的字段 */
function toResult(recipe) {
    return {
        recipeId: recipe._id,
        name: recipe.name,
        ingredients: recipe.ingredients || [],
        steps: recipe.steps || [],
        minutes: recipe.minutes,
        tags: recipe.tags || [],
        // 菜品图路径（/static/images/recipes/R-0XX.jpg），由数据源透传
        image: recipe.image || '',
        fitTags: [],
        reason: '',
        source: 'db'
    };
}

/**
 * 本次匹配命中的短标签（卡片上的小徽标）。
 * 与 buildReason 同源：标签是理由的拆解，避免「徽标」与「文案」互相矛盾。
 */
function buildFitTags(recipe, value) {
    const fit = [];
    const minutes = Number(recipe.minutes);
    if (Number.isFinite(minutes) && minutes <= value.maxMinutes) fit.push(`${minutes}分钟内`);
    if (value.preference !== '不限' && (recipe.tags || []).includes(value.preference)) {
        fit.push(value.preference);
    }
    if (value.allergy) fit.push(`无${value.allergy}`);
    return fit;
}

function buildReason(recipe, value) {
    const fit = buildFitTags(recipe, value);
    return fit.length ? `适合这次安排：${fit.join('，')}。` : '这道菜步骤简单，适合按现在的时间安排。';
}

/**
 * 分批取满足条件的菜谱。
 *
 * 条件在**数据库侧**过滤（`minutes <= max_minutes` 是硬条件，与 pick() 里的判断同义），
 * 而不是先把全量 510 条拉进内存再筛：
 *   - 云函数按「内存 × 执行时长」计费，每次调用都拉全量会把这个时长固定抬高；
 *   - 默认条件（30 分钟内）通常只能命中其中一部分，下推后连查询轮次都会减少。
 *
 * ⚠️ 这里依赖 `minutes` 在库中是**数值类型**（recipes.json 的 510 条全部为 number）。
 * 若将来导入的数据把 minutes 存成字符串，会被 lte 漏掉，需同步修正数据。
 *
 * @param {object} coll 集合引用
 * @param {object} where 数据库侧筛选条件
 * @returns {Promise<Array>} 命中的菜谱（可能多批）
 */
async function queryAll(coll, where) {
    // uniCloud 单次查询默认上限 100，命中数可能超过，需分批取
    const LIMIT = 100;
    const countRes = await coll.where(where).count();
    const total = (countRes && countRes.total) || 0;
    const list = [];
    for (let skip = 0; skip < total; skip += LIMIT) {
        const res = await coll.where(where).skip(skip).limit(LIMIT).get();
        list.push(...(res.data || []));
    }
    return list;
}

exports.main = async (event) => {
    const { errors, value } = validate(event);
    if (errors.length) {
        return { error: '参数校验失败', details: errors };
    }

    const db = uniCloud.database();
    const command = db.command;
    const coll = db.collection(COLLECTION_RECIPES);

    // 用时上限是硬条件，下推给数据库；口味是软条件，命中不到才放宽，
    // 因此「口味不限」只需查一次，「指定口味」最多查两次（先带口味，再退回仅用时）。
    const byMinutes = { minutes: command.lte(value.maxMinutes) };

    let mode = 'recommend-cloud';
    let picked = [];

    if (value.preference === '不限') {
        const recipes = await queryAll(coll, byMinutes);
        picked = pick(recipes, value);
        if (!picked.length) {
            mode = 'rule-fallback';
            picked = pickFallback(recipes, value);
        }
    } else {
        // tags 是数组，`{ tags: 口味 }` 即「数组包含该值」，与 pick() 的 indexOf 判断等价
        const withPreference = await queryAll(coll, {
            minutes: command.lte(value.maxMinutes),
            tags: value.preference
        });
        picked = pick(withPreference, value);
        if (!picked.length) {
            mode = 'rule-fallback';
            const recipes = await queryAll(coll, byMinutes);
            picked = pickFallback(recipes, value);
        }
    }

    // 随机决定「选哪几道」（每次推荐有变化），但展示顺序仍按用时升序 ——
    // 前者是产品诉求，后者是契约测试（tools/test_uni_cloud_function.mjs「排序稳定性」）的要求。
    // 直接 shuffle 后不排序会让该测试随机失败，故先取前 N 再排序。
    const results = shuffle(picked)
        .slice(0, MAX_RESULTS)
        .sort((a, b) => Number(a.minutes) - Number(b.minutes) || String(a._id).localeCompare(String(b._id)))
        .map((recipe) => {
        const result = toResult(recipe);
        result.fitTags = buildFitTags(recipe, value);
        result.reason = buildReason(recipe, value);
        return result;
    });

    /**
     * 结果为空时，必须区分两种情况——它们的处理方式完全相反：
     *
     *   1. **库里根本没有数据**（新空间刚建、数据还没导入）：这是结构性故障，
     *      客户端应当降级到本地内置菜谱，而不是给用户看一个空页面。
     *   2. **库里有数据，只是这组条件筛不出**（5 分钟内 + 严格忌口）：这是正常的
     *      业务空结果，客户端应如实展示「没有匹配的菜」，不该偷偷换数据源。
     *
     * 只有在结果为空的路径上才多查一次总数，正常推荐不会为此多付一次查询。
     * 返回 `code` 而不是只返回 error，是因为客户端需要**可编程地**区分这两者——
     * 单看 error 文案做字符串匹配太脆弱。
     */
    if (!results.length) {
        try {
            const totalRes = await coll.count();
            const libraryTotal = (totalRes && totalRes.total) || 0;
            if (!libraryTotal) {
                return { error: '菜谱库为空', code: 'EMPTY_LIBRARY', recommendations: [] };
            }
        } catch (e) {
            console.error('查询菜谱库总数失败：', e && e.message);
        }
    }

    // 写入历史（失败不影响推荐结果）
    let historyId = null;
    try {
        const historyRes = await db.collection(COLLECTION_HISTORY).add({
            servings: value.servings,
            max_minutes: value.maxMinutes,
            preference: value.preference,
            allergy: value.allergy || '',
            recommendations: results,
            mode,
            created_at: Date.now()
        });
        historyId = historyRes.id || null;
    } catch (e) {
        console.error('写入推荐历史失败：', e && e.message);
    }

    return {
        id: historyId,
        recommendations: results,
        mode,
        database: 'uniCloud-aliyun'
    };
};
