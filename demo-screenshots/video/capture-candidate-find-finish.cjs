/**
 * Finish find/matches after skills are already saved on the demo account.
 */
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')

const root = __dirname
const outStill = path.join(root, 'assets-candidate-signed')
const outMeta = path.join(root, 'candidate-signed-scenes.json')
const VIEW = { width: 1440, height: 900 }
const BASE = 'https://www.jobround.ai'
const ANON = 'sb_publishable_JzwI7AhgWXIU7hs9Xg0cJw_W_Q6inmY'

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
}

async function loginInPage(page, cand) {
  await page.evaluate(
    async ({ email, password, anon }) => {
      const r = await fetch('https://fhcrxjrqtojixgqemofp.supabase.co/auth/v1/token?grant_type=password', {
        method: 'POST',
        headers: { apikey: anon, Authorization: `Bearer ${anon}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(JSON.stringify(data))
      localStorage.setItem(
        'sb-fhcrxjrqtojixgqemofp-auth-token',
        JSON.stringify({
          access_token: data.access_token,
          refresh_token: data.refresh_token,
          expires_in: data.expires_in || 3600,
          expires_at: Math.floor(Date.now() / 1000) + (data.expires_in || 3600),
          token_type: 'bearer',
          user: data.user,
        }),
      )
    },
    { email: cand.email, password: cand.password, anon: ANON },
  )
}

async function shot(page, name, label) {
  await page.waitForTimeout(1200)
  const file = path.join(outStill, `${name}.png`)
  await page.screenshot({ path: file, fullPage: false })
  console.log('SHOT', name, page.url())
  return { id: name, label, file, url: page.url() }
}

async function main() {
  const cand = readJson(path.join(root, 'demo-session-candidate.json'))
  const scenes = fs.existsSync(outMeta) ? JSON.parse(fs.readFileSync(outMeta, 'utf8')) : []
  const byId = Object.fromEntries(scenes.map((s) => [s.id, s]))

  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: VIEW })
  await page.goto(BASE, { waitUntil: 'domcontentloaded' })
  await loginInPage(page, cand)

  // Welcome: ensure save completes if still there
  await page.goto(`${BASE}/candidate/welcome`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2000)
  byId['03-welcome-skills'] = await shot(page, '03-welcome-skills', 'Roles and skills selected')

  const save = page.getByRole('button', { name: /Save and open home|Find interviewers|Save/i }).first()
  if (await save.isVisible().catch(() => false)) {
    await save.click()
    await page.waitForTimeout(4000)
  }

  // Find page
  await page.goto(`${BASE}/candidate/find`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2500)
  byId['04-find'] = await shot(page, '04-find', 'Find interviewers with your skills')

  // Add skills on find if empty
  for (const skill of ['Python', 'Machine Learning', 'System Design']) {
    const chip = page.getByRole('button', { name: new RegExp(skill, 'i') }).first()
    if (await chip.isVisible().catch(() => false)) await chip.click().catch(() => {})
  }
  const add = page.getByRole('button', { name: /^\+?\s*Add$/i }).first()
  const skillBox = page.locator('input[placeholder*="Java" i], input[placeholder*="skill" i]').first()
  if (await skillBox.isVisible().catch(() => false)) {
    await skillBox.fill('Python')
    if (await add.isVisible().catch(() => false)) await add.click().catch(() => {})
  }

  const findBtn = page.getByRole('button', { name: /Find My Matches|Find My Interviewer|Search/i }).first()
  if (await findBtn.isVisible().catch(() => false)) {
    await findBtn.click()
    await page.waitForTimeout(4500)
  }
  byId['05-matches-result'] = await shot(page, '05-matches-result', 'Matched interviewers by skill overlap')

  // Browse + try profile/book
  await page.goto(`${BASE}/candidate/interviewers`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2500)
  byId['07-browse'] = await shot(page, '07-browse', 'Browse all interviewers')

  const cards = page.locator('a[href*="/candidate/interviewers/"]')
  const n = await cards.count()
  console.log('interviewer links', n)
  if (n > 0) {
    await cards.first().click()
    await page.waitForTimeout(2500)
    byId['18-interviewer-profile'] = await shot(page, '18-interviewer-profile', 'Interviewer profile details')
    const book = page.locator('a[href*="/book"], button:has-text("Book")').first()
    if (await book.isVisible().catch(() => false)) {
      await book.click()
      await page.waitForTimeout(2500)
      byId['19-book-slot'] = await shot(page, '19-book-slot', 'Book a live interview slot')
    }
  }

  // Practice + prep refresh (skills-aware)
  await page.goto(`${BASE}/candidate/practice`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2000)
  byId['10-practice'] = await shot(page, '10-practice', 'AI practice hub')

  await page.goto(`${BASE}/candidate/preparation`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2000)
  byId['13-preparation'] = await shot(page, '13-preparation', 'AI job preparation')

  await page.goto(`${BASE}/candidate/find`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
  byId['20-find-end'] = await shot(page, '20-find-end', 'Ready to find your next mock')

  await browser.close()

  const order = [
    '01-signin',
    '02-welcome-empty',
    '03-welcome-skills',
    '04-find',
    '05-matches-result',
    '06-job-match',
    '07-browse',
    '18-interviewer-profile',
    '19-book-slot',
    '08-interviews',
    '09-progress',
    '10-practice',
    '11-practice-mock',
    '12-practice-history',
    '13-preparation',
    '14-resume-skills',
    '15-resources',
    '16-notifications',
    '17-profile',
    '20-find-end',
  ]
  const next = order.filter((id) => byId[id]).map((id) => byId[id])
  fs.writeFileSync(outMeta, JSON.stringify(next, null, 2))
  console.log('UPDATED', next.length)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})