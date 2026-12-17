/** 规范转盘选项：去掉空值、首尾空白与重复项，但不限制选项数量。 */
export function normalizeWheelOptions(options) {
	if (!Array.isArray(options)) return []
	const seen = new Set()
	const result = []
	for (const value of options) {
		if (typeof value !== 'string') continue
		const name = value.trim().slice(0, 40)
		const key = name.toLocaleLowerCase()
		if (!name || seen.has(key)) continue
		seen.add(key)
		result.push(name)
	}
	return result
}

export function addWheelOption(options, value) {
	const current = normalizeWheelOptions(options)
	const name = typeof value === 'string' ? value.trim().slice(0, 40) : ''
	if (!name) return { options: current, added: false, reason: 'empty' }
	if (current.some((item) => item.toLocaleLowerCase() === name.toLocaleLowerCase())) {
		return { options: current, added: false, reason: 'duplicate' }
	}
	return { options: [...current, name], added: true, reason: '' }
}

export function removeWheelOption(options, index) {
	const current = normalizeWheelOptions(options)
	if (!Number.isInteger(index) || index < 0 || index >= current.length) return current
	return current.filter((_, itemIndex) => itemIndex !== index)
}

/** 把选项从 fromIndex 移到 toIndex（原位插入，其余项顺延），越界或原地不动时原样返回。 */
export function moveWheelOption(options, fromIndex, toIndex) {
	const current = normalizeWheelOptions(options)
	if (!Number.isInteger(fromIndex) || !Number.isInteger(toIndex)) return current
	if (fromIndex < 0 || fromIndex >= current.length || toIndex < 0 || toIndex >= current.length) return current
	if (fromIndex === toIndex) return current
	const next = current.slice()
	const [moved] = next.splice(fromIndex, 1)
	next.splice(toIndex, 0, moved)
	return next
}

/** 从候选项中等概率抽一个，兼容旧调用留下的第二个“上一项”参数。 */
export function pickRandomItem(items, randomOrPrevious = Math.random, maybeRandom) {
	if (!Array.isArray(items) || !items.length) return null
	const random = typeof randomOrPrevious === 'function'
		? randomOrPrevious
		: typeof maybeRandom === 'function' ? maybeRandom : Math.random
	const value = Number(random())
	const fraction = Number.isFinite(value) ? Math.min(Math.max(value, 0), 0.999999999) : 0
	return items[Math.floor(fraction * items.length)]
}

/** 为连续随机推荐提供变化感；转盘抽签不要使用此函数，以保证各项机会相同。 */
export function pickRandomItemExcluding(items, excludedItem, random = Math.random) {
	if (!Array.isArray(items) || !items.length) return null
	const candidates = items.length > 1
		? items.filter((item) => item !== excludedItem)
		: items
	return pickRandomItem(candidates.length ? candidates : items, random)
}

/**
 * 计算转盘下一次的旋转角度。CSS conic-gradient 从正上方开始顺时针，
 * 固定指针也在正上方；每次至少完整转 `fullTurns` 圈后停在中奖扇区中央。
 */
export function getNextWheelRotation(currentRotation, winningIndex, count, fullTurns = 5) {
	if (!Number.isInteger(count) || count < 1) return Number(currentRotation) || 0
	if (!Number.isInteger(winningIndex) || winningIndex < 0 || winningIndex >= count) {
		return Number(currentRotation) || 0
	}
	const current = Number(currentRotation) || 0
	const segment = 360 / count
	const target = ((360 - (winningIndex + 0.5) * segment) % 360 + 360) % 360
	const normalizedCurrent = ((current % 360) + 360) % 360
	const delta = (target - normalizedCurrent + 360) % 360
	const turns = Math.max(1, Math.floor(Number(fullTurns) || 5))
	return current + turns * 360 + delta
}
