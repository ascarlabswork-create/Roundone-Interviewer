/**
 * Full www.jobround.ai candidate tour — public + signed-in features.
 */
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')

const root = __dirname
const outStill = path.join(root, 'assets-candidate-full')
const outMeta = path.join(root, 'candidate-full-scenes.json')
fs.mkdirSync(outStill, { recursive: true })

const VIEW = { width: 1440, height: 900 }
const BASE = 'https://www.jobround.ai'

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
}

async function injectSession(page, session) {
  await page.addInitScript((s) => {
    const payload = {
      access_token: s.access_token,
      refresh_token: s.refresh_token,
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      token_type: 'bearer',
      user: null,
    }
    localStorage.setItem('sb-fhcrxjrqtojixgqemofp-auth-token', JSON.stringify(payload))
  }, session)
}

async function dismiss(page) {
  for (const t of ['Got it', 'Continue', 'Skip', 'Not now', 'Close', 'Maybe later', 'Dismiss']) {
    const b = page.getByRole('button', { name: new RegExp(`^${t}$`, 'i') }).first()
    if (await b.isVisible().catch(() => false)) await b.click().catch(() => {})
  }
}

async function shot(page, name, label, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => {})
  await page.waitForTimeout(2500)
  try {
    await page.waitForLoadState('networkidle', { timeout: 12000 })
  } catch {}
  await dismiss(page)
  const file = path.join(outStill, `${name}.png`)
  await page.screenshot({ path: file, fullPage: false })
  console.log('OK', name, label)
  return { id: name, label, file, url }
}

async function refreshLogin(page, cand) {
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY
  // Re-login if session inject fails — use password API via page evaluate
  const login = await page.evaluate(
    async ({ email, password, url, key }) => {
      const r = await fetch(`${url}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: { apikey: key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      if (!r.ok) return { ok: false, status: r.status }
      const data = await r.json()
      const payload = {
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        expires_in: data.expires_in,
        expires_at: Math.floor(Date.now() / 1000) + data.expires_in,
        token_type: 'bearer',
        user: data.user,
      }
      localStorage.setItem('sb-fhcrxjrqtojixgqemofp-auth-token', JSON.stringify(payload))
      return { ok: true }
    },
    {
      email: cand.email,
      password: cand.password,
      url: 'https://fhcrxjrqtojixgqemofp.supabase.co',
      key: 'sb_publishable_JzwI7AhgWXIU7hs9Xg0cJw_W_Q6inmY',
    },
  )
  if (login.ok) await page.reload({ waitUntil: 'domcontentloaded' })
  return login.ok
}

async function main() {
  const cand = readJson(path.join(root, 'demo-session-candidate.json'))
  const browser = await chromium.launch({ headless: true })
  const scenes = []

  // Public marketing
  const pub = [
    ['01-home', 'Home', `${BASE}/`],
    ['02-how', 'How it works', `${BASE}/candidate/how-it-works`],
    ['03-contact', 'Contact', `${BASE}/contact`],
    ['04-pricing', 'Pricing', `${BASE}/pricing`],
    ['05-film', 'Product film', `${BASE}/product-film`],
    ['06-login', 'Sign in', `${BASE}/candidate/login?open=signin`],
    ['07-register', 'Create account', `${BASE}/candidate/register?open=signup`],
  ]

  const page = await browser.newPage({ viewport: VIEW })
  for (const [id, label, url] of pub) scenes.push(await shot(page, id, label, url))

  // Home scroll sections
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
  await page.evaluate(() => window.scrollTo(0, 800))
  await page.waitForTimeout(800)
  await page.screenshot({ path: path.join(outStill, '08-home-demo-section.png') })
  scenes.push({ id: '08-home-demo-section', label: 'Platform demo on home', file: path.join(outStill, '08-home-demo-section.png'), url: `${BASE}/` })

  await page.close()

  // Authenticated product features
  const ctx = await browser.newContext({ viewport: VIEW })
  const ap = await ctx.newPage()
  await injectSession(ap, cand)
  await ap.goto(`${BASE}/candidate/welcome`, { waitUntil: 'domcontentloaded' })
  await ap.waitForTimeout(2000)
  if (ap.url().includes('/login')) {
    await refreshLogin(ap, cand)
    await ap.goto(`${BASE}/candidate/welcome`, { waitUntil: 'domcontentloaded' })
  }

  const authed = [
    ['09-welcome', 'Welcome — roles & skills', `${BASE}/candidate/welcome`],
    ['10-find', 'Find interviewers', `${BASE}/candidate/find`],
    ['11-matches', 'Best matches', `${BASE}/candidate/matches`],
    ['12-job-match', 'Match to a job posting', `${BASE}/candidate/job-match`],
    ['13-browse', 'Browse interviewers', `${BASE}/candidate/interviewers`],
    ['14-interviews', 'My interviews', `${BASE}/candidate/interviews`],
    ['15-progress', 'Progress tracking', `${BASE}/candidate/progress`],
    ['16-practice', 'AI practice hub', `${BASE}/candidate/practice`],
    ['17-practice-mock', 'AI mock interview', `${BASE}/candidate/practice/mock`],
    ['18-practice-history', 'Practice history', `${BASE}/candidate/practice/history`],
    ['19-preparation', 'AI preparation', `${BASE}/candidate/preparation`],
    ['20-resume-skills', 'Resume skills', `${BASE}/candidate/resume-skills`],
    ['21-resources', 'Resources', `${BASE}/candidate/resources`],
    ['22-notifications', 'Notifications', `${BASE}/candidate/notifications`],
    ['23-profile', 'Profile', `${BASE}/candidate/profile`],
  ]

  for (const [id, label, url] of authed) scenes.push(await shot(ap, id, label, url))

  // Try first interviewer profile from browse page
  await ap.goto(`${BASE}/candidate/interviewers`, { waitUntil: 'domcontentloaded' })
  await ap.waitForTimeout(2500)
  const profileLink = ap.locator('a[href*="/candidate/interviewers/"]').first()
  if (await profileLink.isVisible().catch(() => false)) {
    const href = await profileLink.getAttribute('href')
    if (href && !href.includes('/book')) {
      const full = href.startsWith('http') ? href : `${BASE}${href}`
      scenes.push(await shot(ap, '24-interviewer-profile', 'Interviewer profile', full))
      const bookUrl = full.replace(/\/?$/, '/book')
      scenes.push(await shot(ap, '25-book-slot', 'Book a slot', bookUrl))
    }
  } else {
    scenes.push(await shot(ap, '24-interviewer-profile', 'Browse interviewers', `${BASE}/candidate/interviewers`))
  }

  await ap.close()
  await ctx.close()
  await browser.close()

  fs.writeFileSync(outMeta, JSON.stringify(scenes, null, 2))
  console.log('CAPTURE DONE', scenes.length, 'scenes')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})