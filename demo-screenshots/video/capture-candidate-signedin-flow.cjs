/**
 * Candidate demo AFTER sign-in: add skills → find → all product features.
 * Must land on real /candidate/* pages (not marketing home).
 */
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')

const root = __dirname
const outStill = path.join(root, 'assets-candidate-signed')
const outMeta = path.join(root, 'candidate-signed-scenes.json')
fs.mkdirSync(outStill, { recursive: true })

const VIEW = { width: 1440, height: 900 }
const BASE = 'https://www.jobround.ai'
const ANON = 'sb_publishable_JzwI7AhgWXIU7hs9Xg0cJw_W_Q6inmY'

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
}

async function loginInPage(page, cand) {
  const result = await page.evaluate(
    async ({ email, password, anon }) => {
      const r = await fetch('https://fhcrxjrqtojixgqemofp.supabase.co/auth/v1/token?grant_type=password', {
        method: 'POST',
        headers: { apikey: anon, Authorization: `Bearer ${anon}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      if (!r.ok) return { ok: false, status: r.status, body: await r.text() }
      const data = await r.json()
      const payload = {
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        expires_in: data.expires_in || 3600,
        expires_at: Math.floor(Date.now() / 1000) + (data.expires_in || 3600),
        token_type: 'bearer',
        user: data.user,
      }
      localStorage.setItem('sb-fhcrxjrqtojixgqemofp-auth-token', JSON.stringify(payload))
      return { ok: true, email: data.user?.email }
    },
    { email: cand.email, password: cand.password, anon: ANON },
  )
  if (!result.ok) throw new Error('Login failed: ' + JSON.stringify(result))
  console.log('SESSION', result.email)
  return result
}

async function dismiss(page) {
  for (const t of ['Got it', 'Continue', 'Skip', 'Not now', 'Close', 'Maybe later', 'Dismiss', 'Accept']) {
    const b = page.getByRole('button', { name: new RegExp(`^${t}$`, 'i') }).first()
    if (await b.isVisible().catch(() => false)) await b.click().catch(() => {})
  }
}

async function shot(page, name, label) {
  await page.waitForTimeout(900)
  await dismiss(page)
  const file = path.join(outStill, `${name}.png`)
  await page.screenshot({ path: file, fullPage: false })
  const url = page.url()
  console.log('SHOT', name, url.includes('/candidate/') || url.includes('jobround') ? 'ok' : 'WARN', '→', label)
  return { id: name, label, file, url }
}

async function gotoAuth(page, pathSuffix) {
  const url = `${BASE}${pathSuffix}`
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 })
  await page.waitForTimeout(2000)
  // If bounced to marketing, re-login and retry once
  if (!page.url().includes('/candidate/') && !page.url().includes('/pricing') && pathSuffix.startsWith('/candidate')) {
    console.log('BOUNCED', page.url(), 'retry login')
    await loginInPage(page, readJson(path.join(root, 'demo-session-candidate.json')))
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 })
    await page.waitForTimeout(2500)
  }
}

async function clickChip(page, text) {
  const chip = page.getByRole('button', { name: new RegExp(`^\\+?\\s*${text}$`, 'i') }).first()
  if (await chip.isVisible().catch(() => false)) {
    await chip.click()
    return true
  }
  const any = page.locator(`button:has-text("${text}")`).first()
  if (await any.isVisible().catch(() => false)) {
    await any.click()
    return true
  }
  return false
}

async function fillWelcome(page) {
  // Roles: click suggested chips (preferred) or combobox + Add
  for (const role of ['Software Engineer', 'ML Engineer']) {
    const ok = await clickChip(page, role)
    if (!ok) console.log('role chip miss', role)
    await page.waitForTimeout(250)
  }
  const roleInput = page.locator('#welcome-role').first()
  if (await roleInput.isVisible().catch(() => false)) {
    const tag = await roleInput.evaluate((el) => el.tagName.toLowerCase())
    if (tag === 'input') {
      // already may have chips; skip typing unless none selected
      const countText = await page.locator('text=/\\d+ roles/i').first().textContent().catch(() => '')
      if (countText && /0 roles/i.test(countText)) {
        await roleInput.fill('Software Engineer')
        const addRole = page.getByRole('button', { name: /^\+?\s*Add$/i }).first()
        if (await addRole.isVisible().catch(() => false)) await addRole.click()
      }
    } else if (tag === 'select') {
      await roleInput.selectOption({ label: 'Software Engineer' }).catch(() => roleInput.selectOption({ index: 1 }))
    }
  }

  const level = page.locator('#welcome-level')
  if (await level.isVisible().catch(() => false)) {
    const tag = await level.evaluate((el) => el.tagName.toLowerCase())
    if (tag === 'select') await level.selectOption({ index: 2 }).catch(() => {})
  }

  const type = page.locator('#welcome-type')
  if (await type.isVisible().catch(() => false)) {
    const tag = await type.evaluate((el) => el.tagName.toLowerCase())
    if (tag === 'select') await type.selectOption({ index: 1 }).catch(() => {})
  }

  // Skills via suggested chips
  for (const skill of ['Python', 'Machine Learning', 'System Design', 'SQL', 'React']) {
    await clickChip(page, skill)
    await page.waitForTimeout(250)
  }

  // Manual skill add if needed
  const skillInput = page.locator('#welcome-skill, input[placeholder*="skill" i], input[placeholder*="py" i]').first()
  if (await skillInput.isVisible().catch(() => false)) {
    await skillInput.fill('AWS')
    const addBtns = page.getByRole('button', { name: /^\+?\s*Add$/i })
    const n = await addBtns.count()
    if (n > 0) await addBtns.nth(Math.min(1, n - 1)).click().catch(() => addBtns.first().click())
  }

  await page.waitForTimeout(600)
}

async function main() {
  const cand = readJson(path.join(root, 'demo-session-candidate.json'))
  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ viewport: VIEW })
  const page = await context.newPage()
  const scenes = []

  // Bootstrap on origin then login
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 90000 })
  await loginInPage(page, cand)

  // Sign-in form visual (for story) then jump into product
  await page.goto(`${BASE}/candidate/login?open=signin`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
  scenes.push(await shot(page, '01-signin', 'Sign in to candidate app'))

  await loginInPage(page, cand)
  await gotoAuth(page, '/candidate/welcome')
  scenes.push(await shot(page, '02-welcome-empty', 'After sign-in — set roles and skills'))

  try {
    await fillWelcome(page)
  } catch (e) {
    console.log('fillWelcome warn', e.message)
  }
  scenes.push(await shot(page, '03-welcome-skills', 'Roles and skills selected'))

  // Submit welcome if button exists
  const findBtn = page.getByRole('button', { name: /Find interviewers|Save and continue|Continue|Save/i }).first()
  if (await findBtn.isVisible().catch(() => false)) {
    await findBtn.click()
    await page.waitForTimeout(3000)
  } else {
    await gotoAuth(page, '/candidate/find')
  }
  scenes.push(await shot(page, '04-find', 'Find interviewers with your skills'))

  // Try to run find if there's a search button
  const search = page.getByRole('button', { name: /Find My Matches|Find My Interviewer|Search|Match/i }).first()
  if (await search.isVisible().catch(() => false)) {
    await search.click()
    await page.waitForTimeout(3500)
    scenes.push(await shot(page, '05-matches-result', 'Matched interviewers by skill overlap'))
  } else {
    await gotoAuth(page, '/candidate/matches')
    scenes.push(await shot(page, '05-matches-result', 'Best matches for your skills'))
  }

  const tour = [
    ['06-job-match', '/candidate/job-match', 'Match interviewers to a job posting'],
    ['07-browse', '/candidate/interviewers', 'Browse all interviewers'],
    ['08-interviews', '/candidate/interviews', 'My interviews'],
    ['09-progress', '/candidate/progress', 'Progress tracking'],
    ['10-practice', '/candidate/practice', 'AI practice hub'],
    ['11-practice-mock', '/candidate/practice/mock', 'Start AI mock interview'],
    ['12-practice-history', '/candidate/practice/history', 'Practice history'],
    ['13-preparation', '/candidate/preparation', 'AI job preparation'],
    ['14-resume-skills', '/candidate/resume-skills', 'Resume skill analysis'],
    ['15-resources', '/candidate/resources', 'Resources'],
    ['16-notifications', '/candidate/notifications', 'Notifications'],
    ['17-profile', '/candidate/profile', 'Candidate profile'],
  ]

  for (const [id, pathSuffix, label] of tour) {
    await gotoAuth(page, pathSuffix)
    scenes.push(await shot(page, id, label))
  }

  // Interviewer profile + book if available
  await gotoAuth(page, '/candidate/interviewers')
  await page.waitForTimeout(2000)
  const profileLink = page.locator('a[href*="/candidate/interviewers/"]').filter({ hasNotText: /book/i }).first()
  if (await profileLink.isVisible().catch(() => false)) {
    await profileLink.click()
    await page.waitForTimeout(2500)
    scenes.push(await shot(page, '18-interviewer-profile', 'Interviewer profile details'))
    const book = page.getByRole('link', { name: /Book|Schedule|Select/i }).first()
    const bookAlt = page.locator('a[href*="/book"]').first()
    if (await book.isVisible().catch(() => false)) {
      await book.click()
      await page.waitForTimeout(2500)
      scenes.push(await shot(page, '19-book-slot', 'Book a live interview slot'))
    } else if (await bookAlt.isVisible().catch(() => false)) {
      await bookAlt.click()
      await page.waitForTimeout(2500)
      scenes.push(await shot(page, '19-book-slot', 'Book a live interview slot'))
    }
  }

  // End on find again (filled journey)
  await gotoAuth(page, '/candidate/find')
  scenes.push(await shot(page, '20-find-end', 'Ready to find your next mock'))

  await browser.close()
  fs.writeFileSync(outMeta, JSON.stringify(scenes, null, 2))
  console.log('DONE', scenes.length, 'scenes')
  for (const s of scenes) console.log('-', s.id, s.url)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})