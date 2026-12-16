import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dest = path.join(root, 'uniCloud-alipay/cloudfunctions/mealPlan')
const files = [
	'server/mealPlanService.mjs', 'server/mealModel.mjs', 'server/model-config.mjs', 'server/aiPrivacy.cjs',
	...['config', 'pipeline', 'retrieve', 'portions', 'verify', 'prompt', 'llm', 'logger', 'session'].map((name) => `server/meal-planner/${name}.mjs`),
	'server/meal-planner/synonyms.json', 'static/data/recipes.json'
]
for (const file of files) {
	const target = path.join(dest, 'runtime', file)
	fs.mkdirSync(path.dirname(target), { recursive: true })
	fs.copyFileSync(path.join(root, file), target)
}
fs.copyFileSync(path.join(root, 'server/mealPlanCloud.cjs'), path.join(dest, 'index.js'))
for (const name of ['ragQuery', 'aiParseRequest', 'visionRecipe']) {
	fs.copyFileSync(path.join(root, 'server/aiPrivacy.cjs'),
		path.join(root, 'uniCloud-alipay/cloudfunctions', name, 'privacy.cjs'))
}
fs.writeFileSync(path.join(dest, 'package.json'), JSON.stringify({
	name: 'mealPlan', version: '1.0.0', main: 'index.js',
	description: '按现有食材选菜、缺料和份量检查、连续换菜',
	'cloudfunction-config': { memorySize: 256, timeout: 55 }
}, null, 2) + '\n')
// 本地私有配置单独保管，构建不会复制任何现有密钥。
fs.writeFileSync(path.join(dest, 'config.example.js'), `module.exports = {
	apiKey: '', // 在 config.local.js 填写，或设置服务端 AI_API_KEY
	baseUrl: 'https://api.hcnsec.cn/v1',
	model: 'MiniMax-M3.1-Flash'
}
`)
console.log('mealPlan 云函数已生成，复用项目中的选菜链路与510条菜谱。')
