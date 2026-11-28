import { createRequire } from 'node:module'
import { readFileSync, mkdirSync, realpathSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const project = dirname(fileURLToPath(import.meta.url))
const url = process.env.CAPTURE_URL
const output = process.env.CAPTURE_DIR
const runtime = join(process.env.HOME || '', '.local/share/omgithub-playwright')
const transient = (message, cause) => Object.assign(new Error(message, cause ? { cause } : undefined), { exitCode: 75 })

let browser
let exitCode = 1
try {
  if (!url || !output) throw new Error('Set CAPTURE_URL and CAPTURE_DIR.')
  const parsedUrl = new URL(url)
  if (!['http:', 'https:'].includes(parsedUrl.protocol)) throw new Error('CAPTURE_URL must use HTTP or HTTPS.')
  const absoluteOutput = resolve(output)
  if (absoluteOutput === project || absoluteOutput.startsWith(project + sep)) {
    throw new Error('CAPTURE_DIR must be outside the source project.')
  }
  mkdirSync(absoluteOutput, { recursive: true })
  const realOutput = realpathSync(absoluteOutput)
  if (realOutput === realpathSync(project) || realOutput.startsWith(realpathSync(project) + sep)) {
    throw new Error('CAPTURE_DIR resolves inside the source project.')
  }

  const require = createRequire(join(runtime, 'package.json'))
  const { chromium } = require('playwright')
  const configPath = join(runtime, process.platform === 'darwin' ? 'metal.json' : 'linux.json')
  const config = JSON.parse(readFileSync(configPath, 'utf8'))
  if (process.platform === 'linux') {
    process.env.DISPLAY ||= ':' + readFileSync(join(runtime, 'display'), 'utf8').trim()
  }

  try {
    browser = await chromium.launch({ ...config.browser.launchOptions, timeout: 30000 })
  } catch (error) {
    throw transient('Browser launch failed.', error)
  }

  for (const [name, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844]]) {
    let page
    try {
      page = await browser.newPage({ viewport: { width, height } })
    } catch (error) {
      throw transient(`Could not create ${name} browser page.`, error)
    }

    const defects = []
    page.on('pageerror', error => defects.push(`JavaScript error: ${error.message}`))
    page.on('response', response => {
      let sameOrigin = false
      try { sameOrigin = new URL(response.url()).origin === parsedUrl.origin } catch {}
      if (sameOrigin && response.status() >= 400) {
        defects.push(`HTTP ${response.status()} loading ${response.url()}`)
      }
    })

    let response
    try {
      response = await page.goto(url, { waitUntil: 'load', timeout: 45000 })
    } catch (error) {
      throw transient(`Navigation failed for ${name}.`, error)
    }
    if (!response) throw transient(`No HTTP response while loading ${name}.`)
    if (!response.ok()) {
      const status = response.status()
      if (status === 408 || status === 429 || status >= 500) {
        throw transient(`Temporary HTTP ${status} while loading ${name}.`)
      }
      throw new Error(`HTTP ${status} while loading ${name}.`)
    }

    try {
      await page.locator('#app .modal, #app .phone').first().waitFor({ state: 'visible', timeout: 20000 })
    } catch (error) {
      throw new Error(`The application did not render visible game content in ${name}: ${error.message}`)
    }

    const createClub = page.locator('#app #start')
    if (await createClub.count()) {
      try {
        await createClub.click({ timeout: 5000 })
        await page.locator('#app .phone').waitFor({ state: 'visible', timeout: 10000 })
      } catch (error) {
        throw new Error(`The club setup screen failed to start the game in ${name}: ${error.message}`)
      }
    }
    if (defects.length) throw new Error(`${name} page defects: ${defects.join('; ')}`)

    try {
      await page.screenshot({ path: join(realOutput, `final-${name}.png`), fullPage: true, timeout: 30000 })
    } catch (error) {
      throw transient(`Screenshot capture failed for ${name}.`, error)
    }
    await page.close()
    console.log(`Captured ${name} (${width}x${height}) from ${url}`)
  }
  exitCode = 0
} catch (error) {
  console.error(error)
  exitCode = error.exitCode || 1
} finally {
  if (browser) {
    try { await browser.close() }
    catch (error) {
      console.error('Browser close failed:', error)
      if (!exitCode) exitCode = 75
    }
  }
}
process.exitCode = exitCode
