/**
 * Sign in with demo accounts and capture post-login flows for both sites.
 */
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')

const root = __dirname
const outStill = path.join(root, 'assets-auth')
const outRaw = path.join(root, 'raw-auth')
fs.mkdirSync(outStill, { recursive: true })
fs.mkdirSync(outRaw, { recursive: true })

const VIEW = { width: 1440, height: 900 }
function readJson(file) {
  const raw = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
  return JSON.parse(raw)
}
const cand = readJson(path.join(root, 'demo-session-candidate.json'))
const intv = readJson(path.join(root, 'demo-session-interviewer.json'))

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

async function shot(page, name) {
  const file = path.join(outStill, `${name}.png`)
  await page.waitForTimeout(1200)
  await page.screenshot({ path: file, fullPage: false })
  console.log('SHOT', name, page.url())
  return file
}

async function typeLogin(page, email, password, { emailSel, passSel, submitText }) {
  // Prefer password sign-in if code login is default
  const pwLink = page.getByRole('button', { name: /sign in with a password|password/i }).first()
  if (await pwLink.isVisible().catch(() => false)) await pwLink.click().catch(() => {})
  await page.waitForTimeout(400)
  const emailInput = page.locator(emailSel).first()
  await emailInput.waitFor({ state: 'visible', timeout: 15000 })
  await emailInput.fill('')
  await emailInput.type(email, { delay: 25 })
  const passInput = page.locator(passSel).first()
  if (await passInput.isVisible().catch(() => false)) {
    await passInput.fill('')
    await passInput.type(password, { delay: 25 })
  }
  const btn = page.getByRole('button', { name: new RegExp(submitText, 'i') }).first()
  await btn.click()
  await page.waitForTimeout(3500)
}

async function captureCandidate(browser) {
  const context = await browser.newContext({
    viewport: VIEW,
    recordVideo: { dir: outRaw, size: VIEW },
  })
  const page = await context.newPage()

  // 1) Show login + type dummy credentials
  await page.goto('https://www.jobround.ai/candidate/login?open=signin', {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  })
  await page.waitForTimeout(2000)
  await shot(page, 'c-login-form')
  await typeLogin(page, cand.email, cand.password, {
    emailSel: 'input[type="email"]',
    passSel: 'input[type="password"]',
    submitText: 'Sign In',
  })
  await shot(page, 'c-after-login')

  // If still on login, inject session and reload
  if (page.url().includes('/login') || page.url().includes('open=signin')) {
    console.log('UI login may need session inject; injecting…')
    await context.close()
    const ctx2 = await browser.newContext({
      viewport: VIEW,
      recordVideo: { dir: outRaw, size: VIEW },
    })
    const p = await ctx2.newPage()
    await injectSession(p, cand)
    await p.goto('https://www.jobround.ai/candidate/welcome', {
      waitUntil: 'networkidle',
      timeout: 90000,
    }).catch(() => p.goto('https://www.jobround.ai/candidate/welcome', { waitUntil: 'domcontentloaded' }))
    await captureCandidatePages(p, ctx2)
    return
  }

  await captureCandidatePages(page, context)
}

async function captureCandidatePages(page, context) {
  const routes = [
    ['c-welcome', 'https://www.jobround.ai/candidate/welcome'],
    ['c-find', 'https://www.jobround.ai/candidate/find'],
    ['c-matches', 'https://www.jobround.ai/candidate/matches'],
    ['c-browse', 'https://www.jobround.ai/candidate/interviewers'],
    ['c-interviews', 'https://www.jobround.ai/candidate/interviews'],
    ['c-practice', 'https://www.jobround.ai/candidate/practice'],
    ['c-preparation', 'https://www.jobround.ai/candidate/preparation'],
    ['c-profile', 'https://www.jobround.ai/candidate/profile'],
    ['c-how', 'https://www.jobround.ai/candidate/how-it-works'],
  ]
  for (const [name, url] of routes) {
    await page.goto(url, { waitUntil: 'networkidle', timeout: 90000 }).catch(() =>
      page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 }),
    )
    await page.waitForTimeout(2000)
    // try dismiss modals
    for (const t of ['Got it', 'Continue', 'Skip', 'Not now', 'Close']) {
      const b = page.getByRole('button', { name: new RegExp(`^${t}$`, 'i') }).first()
      if (await b.isVisible().catch(() => false)) await b.click().catch(() => {})
    }
    await shot(page, name)
    // short dwell for recording
    await page.waitForTimeout(2500)
  }
  const video = await page.video()
  await page.close()
  await new Promise((r) => setTimeout(r, 600))
  if (video) {
    const tmp = await video.path()
    fs.copyFileSync(tmp, path.join(outRaw, 'candidate-tour.webm'))
    try {
      fs.unlinkSync(tmp)
    } catch {}
  }
  await context.close()
  console.log('CANDIDATE DONE')
}

async function captureInterviewer(browser) {
  const context = await browser.newContext({
    viewport: VIEW,
    recordVideo: { dir: outRaw, size: VIEW },
  })
  const page = await context.newPage()
  await injectSession(page, intv)

  // Open login and also show password form for narrative, then go authenticated
  await page.goto('https://experts.jobround.ai/interviewer/login?open=signin', {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  })
  await page.waitForTimeout(1500)
  await shot(page, 'i-login-form')
  // Try UI login first
  try {
    await typeLogin(page, intv.email, intv.password, {
      emailSel: 'input[type="email"]',
      passSel: 'input[type="password"]',
      submitText: 'Sign In',
    })
  } catch (e) {
    console.log('int UI login skip', e.message)
  }

  const routes = [
    ['i-welcome', 'https://experts.jobround.ai/interviewer/welcome'],
    ['i-setup', 'https://experts.jobround.ai/interviewer/setup'],
    ['i-home', 'https://experts.jobround.ai/interviewer/home'],
    ['i-dashboard', 'https://experts.jobround.ai/interviewer/dashboard'],
    ['i-bookings', 'https://experts.jobround.ai/interviewer/bookings'],
    ['i-calendar', 'https://experts.jobround.ai/interviewer/calendar'],
    ['i-services', 'https://experts.jobround.ai/interviewer/services'],
    ['i-profile', 'https://experts.jobround.ai/interviewer/profile'],
    ['i-earnings', 'https://experts.jobround.ai/interviewer/earnings'],
    ['i-reviews', 'https://experts.jobround.ai/interviewer/reviews'],
  ]
  for (const [name, url] of routes) {
    await page.goto(url, { waitUntil: 'networkidle', timeout: 90000 }).catch(() =>
      page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 }),
    )
    await page.waitForTimeout(2200)
    for (const t of ['Got it', 'Continue', 'Skip', 'Not now', 'Save and continue', 'Next']) {
      const b = page.getByRole('button', { name: new RegExp(t, 'i') }).first()
      if (await b.isVisible().catch(() => false)) await b.click().catch(() => {})
    }
    await shot(page, name)
    await page.waitForTimeout(2000)
  }
  const video = await page.video()
  await page.close()
  await new Promise((r) => setTimeout(r, 600))
  if (video) {
    const tmp = await video.path()
    fs.copyFileSync(tmp, path.join(outRaw, 'interviewer-tour.webm'))
    try {
      fs.unlinkSync(tmp)
    } catch {}
  }
  await context.close()
  console.log('INTERVIEWER DONE')
}

async function main() {
  const browser = await chromium.launch({ headless: true })
  await captureCandidate(browser)
  await captureInterviewer(browser)
  await browser.close()
  console.log('AUTH CAPTURE COMPLETE')
  console.log(fs.readdirSync(outStill).join(', '))
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
