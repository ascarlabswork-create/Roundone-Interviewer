const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')

const root = __dirname
const out = path.join(root, 'assets-candidate-signed')
const cand = JSON.parse(fs.readFileSync(path.join(root, 'demo-session-candidate.json'), 'utf8').replace(/^\uFEFF/, ''))
const ANON = 'sb_publishable_JzwI7AhgWXIU7hs9Xg0cJw_W_Q6inmY'
const BASE = 'https://www.jobround.ai'

async function login(page) {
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

async function clickText(page, text) {
  const b = page.getByRole('button', { name: new RegExp(`^\\+?\\s*${text}$`, 'i') }).first()
  if (await b.isVisible().catch(() => false)) {
    await b.click()
    return true
  }
  return false
}

async function main() {
  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await page.goto(BASE, { waitUntil: 'domcontentloaded' })
  await login(page)

  await page.goto(`${BASE}/candidate/welcome`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2000)
  for (const t of ['Software Engineer', 'ML Engineer', 'Python', 'Machine Learning', 'System Design', 'SQL', 'React']) {
    await clickText(page, t)
    await page.waitForTimeout(120)
  }
  // manual AWS
  const skillInp = page.locator('input[placeholder*="skill" i], input[placeholder*="py" i]').first()
  if (await skillInp.isVisible().catch(() => false)) {
    await skillInp.fill('AWS')
    const adds = page.getByRole('button', { name: /^\+?\s*Add$/i })
    const n = await adds.count()
    if (n) await adds.nth(Math.min(1, n - 1)).click().catch(() => {})
  }
  await page.waitForTimeout(500)
  await page.screenshot({ path: path.join(out, '03-welcome-skills.png'), fullPage: false })
  console.log('03 welcome', page.url())

  const save = page.getByRole('button', { name: /Save and open home|Find interviewers|Save/i }).first()
  if (await save.isVisible().catch(() => false)) {
    await save.click()
    await page.waitForTimeout(3500)
  }

  await page.goto(`${BASE}/candidate/find`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2200)
  const findInp = page.locator('input[placeholder*="Java" i], input[placeholder*="AWS" i], input[placeholder*="Microservices" i]').first()
  for (const sk of ['Python', 'Machine Learning', 'System Design', 'React', 'AWS']) {
    if (!(await findInp.isVisible().catch(() => false))) break
    await findInp.click()
    await findInp.fill(sk)
    await page.waitForTimeout(200)
    // pick suggestion if any
    const opt = page.getByRole('option', { name: new RegExp(sk, 'i') }).first()
    if (await opt.isVisible().catch(() => false)) await opt.click()
    else {
      const add = page.getByRole('button', { name: /^\+?\s*Add$/i }).first()
      if (await add.isVisible().catch(() => false)) await add.click()
    }
    await page.waitForTimeout(250)
  }
  await page.screenshot({ path: path.join(out, '04-find.png'), fullPage: false })
  console.log('04 find', page.url())

  const findBtn = page.getByRole('button', { name: /Find My Matches|Find My Interviewer/i }).first()
  if (await findBtn.isVisible().catch(() => false)) {
    await findBtn.click()
    await page.waitForTimeout(5500)
  }
  await page.screenshot({ path: path.join(out, '05-matches-result.png'), fullPage: false })
  console.log('05 after click', page.url())

  await page.goto(`${BASE}/candidate/matches`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(3500)
  await page.screenshot({ path: path.join(out, '05b-matches-page.png'), fullPage: false })
  console.log('05b matches', page.url())

  // Update meta to prefer 05b if it looks better (has matches content)
  const metaPath = path.join(root, 'candidate-signed-scenes.json')
  const scenes = JSON.parse(fs.readFileSync(metaPath, 'utf8'))
  for (const s of scenes) {
    if (s.id === '03-welcome-skills') {
      s.file = path.join(out, '03-welcome-skills.png')
      s.url = `${BASE}/candidate/welcome`
      s.label = 'Roles and skills selected'
    }
    if (s.id === '04-find') {
      s.file = path.join(out, '04-find.png')
      s.label = 'Find interviewers with your skills'
    }
    if (s.id === '05-matches-result') {
      // Prefer dedicated matches page shot
      const alt = path.join(out, '05b-matches-page.png')
      s.file = fs.existsSync(alt) ? alt : path.join(out, '05-matches-result.png')
      s.label = 'Matched interviewers by skill overlap'
      s.url = `${BASE}/candidate/matches`
    }
  }
  fs.writeFileSync(metaPath, JSON.stringify(scenes, null, 2))
  await browser.close()
  console.log('FIXED key shots')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
