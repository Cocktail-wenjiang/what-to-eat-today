import { cp, mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const target = path.join(root, 'output', '今天吃什么-前后端分离提交')
const ignored = new Set([
	'.git',
	'.hbuilderx',
	'node_modules',
	'dist',
	'output',
	'unpackage',
	'.playwright-cli'
])

function shouldInclude(source) {
	const name = path.basename(source)
	const isEnvironmentFile = name === '.env' || (name.startsWith('.env.') && name !== '.env.example')
	const isPrivateFile =
		name === 'config.local.js' ||
		/^credentials.*\.json$/i.test(name) ||
		/\.(pem|key|p12|pfx)$/i.test(name)

	return !ignored.has(name) && !isEnvironmentFile && !isPrivateFile
}

await rm(target, { recursive: true, force: true })
await mkdir(path.dirname(target), { recursive: true })

const entries = await readdir(root, { withFileTypes: true })
for (const entry of entries) {
	if (!shouldInclude(entry.name)) continue
	await cp(path.join(root, entry.name), path.join(target, entry.name), {
		recursive: entry.isDirectory(),
		filter: shouldInclude
	})
}

await writeFile(
	path.join(target, 'SUBMISSION.md'),
	`# 今天吃什么提交包

这个目录已经排除了 node_modules、dist、.git 和本地运行缓存。

## 启动方式

\`\`\`powershell
npm install
copy .env.example .env
npm run backend:start
\`\`\`

另开一个终端运行前端。独立部署前端时，在 \`.env\` 中填写：

\`\`\`dotenv
VITE_API_BASE_URL=http://127.0.0.1:8787
\`\`\`

图片由后端 \`/media/:file\` 接口提供，后续可以把 \`MEDIA_DIR\` 指向对象存储同步目录。
`,
	'utf8'
)

console.log(`Submission prepared at ${target}`)
