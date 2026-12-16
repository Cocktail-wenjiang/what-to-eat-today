const { test } = require('node:test')
const assert = require('node:assert/strict')
const { chromium } = require('playwright')

const baseUrl = process.env.QA_TEST_URL || 'http://localhost:5173'
const answer = Array.from({ length: 30 }, (_, index) =>
  `第${index + 1}步，把小米洗净后放进锅里，加入清水，小火慢煮并适时搅拌。`
).join('\n\n')
const source = { index: 1, title: '小米粥食谱来源', url: 'https://food.example.com/millet' }

for (const settings of [
  { name: 'desktop', width: 886, height: 858, reducedMotion: 'no-preference' },
  { name: 'desktop reduced motion', width: 886, height: 858, reducedMotion: 'reduce' },
  { name: 'mobile reduced motion', width: 390, height: 844, reducedMotion: 'reduce' }
]) {
  test(`chat remains scrollable after long replies on ${settings.name}`, async () => {
    const browser = await chromium.launch({ headless: true, channel: 'chrome' })
    try {
      const page = await browser.newPage({
        viewport: { width: settings.width, height: settings.height },
        reducedMotion: settings.reducedMotion
      })
      page.setDefaultTimeout(3000)
      const requests = []
      await page.route('**/api/qa', (route) => {
        requests.push(route.request().postDataJSON())
        return route.fulfill({
          json: { ok: true, answer, citations: [source], search: { status: 'searched', sources: [source] } }
        })
      })
      await page.goto(`${baseUrl}/#/pages/qa/qa`)
      await page.waitForLoadState('networkidle')
      const input = page.getByRole('textbox', { name: '输入做饭问题' })
      await input.fill('我想喝小米粥')
      await page.getByRole('button', { name: '发送问题' }).click()
      await page.waitForFunction(() =>
        document.querySelectorAll('.qa-row-ai:not(:has(.qa-typing))').length === 1
      )
      assert.equal(await page.locator('.qa-row-ai').innerText(), answer)
      await page.waitForFunction(() => document.querySelector('.qa-composer-input input').value === '')
      await page.waitForFunction(() => {
        const content = document.querySelector('.qa-stream .uni-scroll-view-content')
        return content && getComputedStyle(content.parentElement).overflowY === 'auto' &&
          getComputedStyle(content).transform === 'none'
      }, null, { timeout: 3000 })
      const stream = page.locator('.qa-stream .uni-scroll-view-content').locator('..')
      const box = await stream.boundingBox()
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await page.mouse.wheel(0, -10000)
      await page.waitForFunction(() =>
        document.querySelector('.qa-stream .uni-scroll-view-content').parentElement.scrollTop < 5
      )
      await page.mouse.wheel(0, 10000)
      await page.waitForFunction(() => {
        const el = document.querySelector('.qa-stream .uni-scroll-view-content').parentElement
        return el.scrollTop > 100 && el.scrollHeight - el.clientHeight - el.scrollTop < 5
      })
      await input.fill('我想喝腊八粥')
      await page.getByRole('button', { name: '发送问题' }).click()
      await page.waitForFunction(() =>
        document.querySelectorAll('.qa-row-ai:not(:has(.qa-typing))').length === 2
      )
      await page.waitForFunction(() => {
        const content = document.querySelector('.qa-stream .uni-scroll-view-content')
        const el = content.parentElement
        return getComputedStyle(el).overflowY === 'auto' &&
          getComputedStyle(content).transform === 'none' &&
          el.scrollHeight - el.clientHeight - el.scrollTop < 5
      }, null, { timeout: 3000 })
      const composer = await page.locator('.qa-compose-area').boundingBox()
      const tabbar = await page.locator('.bottom-tabbar').boundingBox()
      const composerLimit = tabbar ? tabbar.y : settings.height
      assert.ok(composer.y + composer.height <= composerLimit + 1)
      assert.ok(composer.y >= 0)
      assert.equal(requests[1].history.length, 2)
      await input.fill('尚未发送的草稿')
      await page.getByRole('button', { name: '清空对话' }).click()
      await page.waitForFunction(() => document.querySelectorAll('.qa-row').length === 0)
      await page.waitForFunction(() => document.querySelector('.qa-composer-input input').value === '')
      assert.equal(await input.inputValue(), '')
      await input.fill('重新聊一碗面')
      await page.getByRole('button', { name: '发送问题' }).click()
      await page.waitForFunction(() =>
        document.querySelectorAll('.qa-row-ai:not(:has(.qa-typing))').length === 1
      )
      assert.deepEqual(requests[2].history, [])
    } finally {
      await browser.close()
    }
  })
}
