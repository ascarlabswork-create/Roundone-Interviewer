/**
 * Capture real viewport screenshots + short recordings from both live sites.
 */
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')

const outStill = path.join(__dirname, 'assets-perfect')
const outRaw = path.join(__dirname, 'raw-perfect')
fs.mkdirSync(outStill, { recursive: true })
fs.mkdirSync(outRaw, { recursive: true })

const VIEW = { width: 1440, height: 900 }

async function shot(page, name, url) {
  console.log('SHOT', name, url)
  await page.goto(url, { waitUntil: 'networkidle', timeout: 90000 }).catch(() =>
    page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 })
  )
  await page.waitForTimeout(1800)
  // dismiss cookie banners if any
  for (const sel of ['button:has-text("Accept")', 'button:has-text("Got it")', '[aria-label="Close"]']) {
    const el = page.locator(sel).first()
    if (await el.isVisible().catch(() => false)) await el.click().catch(() => {})
  }
  await page.waitForTimeout(400)
  const file = path.join(outStill, `${name}.png`)
  await page.screenshot({ path: file, fullPage: false })
  return file
}

async function main() {
  const browser = await chromium.launch({ headless: true })

  // Stills
  const page = await browser.newPage({ viewport: VIEW })
  const stills = [
    ['c-home', 'https://www.jobround.ai/'],
    ['c-how', 'https://www.jobround.ai/candidate/how-it-works'],
    ['c-login', 'https://www.jobround.ai/candidate/login'],
    ['c-register', 'https://www.jobround.ai/candidate/register'],
    ['c-pricing', 'https://www.jobround.ai/pricing'],
    ['c-contact', 'https://www.jobround.ai/contact'],
    ['i-home', 'https://experts.jobround.ai/'],
    ['i-login', 'https://experts.jobround.ai/interviewer/login'],
    ['i-register', 'https://experts.jobround.ai/interviewer/register'],
  ]
  for (const [n, u] of stills) await shot(page, n, u)

  // Scroll stills on home (features / demo sections) by scrolling then shot
  await page.goto('https://www.jobround.ai/', { waitUntil: 'networkidle', timeout: 90000 }).catch(() => {})
  await page.waitForTimeout(1500)
  await page.evaluate(() => window.scrollTo(0, 700))
  await page.waitForTimeout(800)
  await page.screenshot({ path: path.join(outStill, 'c-home-mid.png'), fullPage: false })
  await page.evaluate(() => window.scrollTo(0, 1400))
  await page.waitForTimeout(800)
  await page.screenshot({ path: path.join(outStill, 'c-home-lower.png'), fullPage: false })
  await page.close()

  // Recordings with video
  const context = await browser.newContext({
    viewport: VIEW,
    recordVideo: { dir: outRaw, size: VIEW },
  })

  async function rec(name, url, ms, scroll = 0) {
    const p = await context.newPage()
    await p.goto(url, { waitUntil: 'networkidle', timeout: 90000 }).catch(() =>
      p.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 })
    )
    await p.waitForTimeout(2000)
    const t0 = Date.now()
    if (scroll > 0) {
      const steps = 10
      for (let i = 0; i < steps; i++) {
        await p.mouse.wheel(0, scroll / steps)
        await p.waitForTimeout(ms / (steps + 1))
      }
    }
    const left = ms - (Date.now() - t0)
    if (left > 0) await p.waitForTimeout(left)
    const v = await p.video()
    await p.close()
    await new Promise((r) => setTimeout(r, 500))
    const tmp = await v.path()
    const dest = path.join(outRaw, `${name}.webm`)
    fs.copyFileSync(tmp, dest)
    try {
      fs.unlinkSync(tmp)
    } catch {}
    console.log('SAVED', dest, fs.statSync(dest).size)
  }

  await rec('c-home', 'https://www.jobround.ai/', 9000, 900)
  await rec('c-how', 'https://www.jobround.ai/candidate/how-it-works', 7000, 600)
  await rec('i-home', 'https://experts.jobround.ai/', 8000, 500)
  await rec('i-register', 'https://experts.jobround.ai/interviewer/register', 6000, 400)

  await context.close()
  await browser.close()
  console.log('CAPTURE DONE')
  console.log(fs.readdirSync(outStill).join(', '))
  console.log(fs.readdirSync(outRaw).filter((f) => f.endsWith('.webm')).join(', '))
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
