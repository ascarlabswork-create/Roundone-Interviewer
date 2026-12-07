/**
 * Silent demo MP4 (no audio) + writes ElevenLabs script beside it.
 */
const { spawn } = require('child_process')
const fs = require('fs')
const path = require('path')
const { chromium } = require(path.join(__dirname, '..', 'node_modules', 'playwright'))
const ffmpeg = require(path.join(__dirname, '..', 'node_modules', 'ffmpeg-static'))

const root = __dirname
const assets = path.join(root, 'assets')
const clips = path.join(root, 'clips-silent')
const outMp4 = path.join(root, 'jobround-demo-trupeer.mp4')
const scriptPath = path.join(root, 'ELEVENLABS_VOICE_SCRIPT.txt')

fs.mkdirSync(clips, { recursive: true })

const scenes = [
  {
    id: '01',
    image: '01-fear.jpg',
    label: 'Anxious before tomorrow',
    seconds: 7,
    voice:
      'Tomorrow is my interview, and I am scared I will freeze. I need real practice, not just reading notes.',
  },
  {
    id: '02',
    image: '02-bridge.jpg',
    label: 'jobround.ai',
    seconds: 6,
    voice:
      'That is exactly why jobround.ai exists. Live mock interviews with professionals, matched by the skills you care about.',
  },
  {
    id: '03',
    image: 'i-landing.png',
    label: 'Interviewer workspace',
    seconds: 6,
    voice:
      'Interviewers start on experts.jobround.ai — a workspace for bookings, calendar, skills, and feedback.',
  },
  {
    id: '04',
    image: 'i-login.png',
    label: 'Interviewer sign in',
    seconds: 5,
    voice: 'They sign in with Google or email, then enter the interviewer workspace.',
  },
  {
    id: '05',
    image: 'i-welcome.jpg',
    label: 'Welcome — add skills',
    seconds: 8,
    voice:
      'On the welcome and profile flow, interviewers add the skills they can assess — like Python, Machine Learning, and System Design — then save.',
  },
  {
    id: '06',
    image: 'i-landing.png',
    label: 'Availability and features',
    seconds: 7,
    voice:
      'They set availability so candidates can book real slots, and manage services, notifications, and earnings in one place.',
  },
  {
    id: '07',
    image: 'c-home.png',
    label: 'Candidate home',
    seconds: 6,
    voice:
      'Candidates open jobround.ai — prepare with live mocks first, then keep improving with AI practice between rounds.',
  },
  {
    id: '08',
    image: 'c-login.png',
    label: 'Candidate sign in',
    seconds: 5,
    voice: 'After sign in, candidates are taken into the product — welcome, find, matches, and interviews.',
  },
  {
    id: '09',
    image: 'c-welcome.jpg',
    label: 'Welcome — role and skills',
    seconds: 8,
    voice:
      'The welcome page asks for target role and skills. Candidates choose the same skills interviewers offer — Python, Machine Learning, System Design.',
  },
  {
    id: '10',
    image: 'c-find.jpg',
    label: 'Find by skills',
    seconds: 7,
    voice:
      'On Find, they refine skills and preferences, then search for interviewers ranked by skill overlap.',
  },
  {
    id: '11',
    image: 'c-matches.jpg',
    label: 'Matched interviewers',
    seconds: 7,
    voice:
      'Matches show interviewers who share those skills. Same skills on both sides — that is honest matching.',
  },
  {
    id: '12',
    image: 'c-book.jpg',
    label: 'Book a live slot',
    seconds: 6,
    voice: 'They pick an open time and book a live mock interview with that expert.',
  },
  {
    id: '13',
    image: 'i-bookings.jpg',
    label: 'Interviewer confirms',
    seconds: 7,
    voice:
      'Back on the interviewer side, the pending booking shows the candidate skills. One click confirms the session.',
  },
  {
    id: '14',
    image: 'c-how.png',
    label: 'Full candidate journey',
    seconds: 7,
    voice:
      'Candidates also get how-it-works guidance, interviews history, AI practice, preparation, and feedback after the call.',
  },
  {
    id: '15',
    image: '04-confident.jpg',
    label: 'Ready for tomorrow',
    seconds: 5,
    voice: 'Now tomorrow feels different — practiced, matched, and ready.',
  },
  {
    id: '16',
    image: '05-end.jpg',
    label: 'End card',
    seconds: 7,
    voice:
      'jobround.ai — candidates at www.jobround.ai, interviewers at experts.jobround.ai. Practice with people who hire.',
  },
]

function run(bin, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: 'inherit', windowsHide: true })
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${bin} exit ${code}`))))
  })
}

async function refreshLiveShots() {
  console.log('Refreshing live public pages…')
  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const shots = [
    ['https://www.jobround.ai/', 'c-home.png'],
    ['https://www.jobround.ai/candidate/login', 'c-login.png'],
    ['https://www.jobround.ai/candidate/how-it-works', 'c-how.png'],
    ['https://experts.jobround.ai/', 'i-landing.png'],
    ['https://experts.jobround.ai/interviewer/login', 'i-login.png'],
  ]
  for (const [url, file] of shots) {
    await page.goto(url, { waitUntil: 'networkidle', timeout: 90000 })
    await page.waitForTimeout(1500)
    await page.screenshot({ path: path.join(assets, file), fullPage: false })
  }
  await browser.close()
}

async function buildScene(scene) {
  const img = path.join(assets, scene.image)
  if (!fs.existsSync(img)) throw new Error('Missing ' + scene.image)
  const mp4 = path.join(clips, `${scene.id}.mp4`)
  const escape = scene.label.replace(/:/g, '\\:').replace(/'/g, '')
  console.log('Scene', scene.id, scene.label, scene.seconds + 's')
  // Static frame only — no zoompan (that was causing the shake).
  await run(ffmpeg, [
    '-y',
    '-loop',
    '1',
    '-framerate',
    '25',
    '-i',
    img,
    '-vf',
    `scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:black,fps=25,drawbox=x=0:y=ih-90:w=iw:h=90:color=black@0.55:t=fill,drawtext=fontfile=/Windows/Fonts/arial.ttf:text='${escape}':fontsize=28:fontcolor=white:x=48:y=h-58`,
    '-t',
    String(scene.seconds),
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-an',
    mp4,
  ])
  return mp4
}

function writeElevenLabsScript() {
  const total = scenes.reduce((s, x) => s + x.seconds, 0)
  let t = 0
  const lines = []
  lines.push('ELEVENLABS — jobround.ai demo voiceover')
  lines.push('')
  lines.push('SETTINGS PROMPT (paste in ElevenLabs voice/settings notes):')
  lines.push(
    'Warm, calm, premium SaaS narrator. Clear American or Indian-English accent. Medium pace, reassuring mentor tone — not salesy, not robotic. Soft confidence. Pause briefly between sentences. Pronounce jobround.ai as "job round dot A I".',
  )
  lines.push('')
  lines.push('VOICE: Rachel / Sarah / Jessica (calm female) OR Adam / Antoni (calm male)')
  lines.push('STABILITY: ~45–55  |  SIMILARITY: ~75  |  STYLE: ~20  |  SPEAKER BOOST: on')
  lines.push('')
  lines.push(`TIMED SCRIPT (video is silent; total ~${total}s)`)
  lines.push('Align each block to the scene timestamps below.')
  lines.push('')

  for (const scene of scenes) {
    const start = t
    const end = t + scene.seconds
    const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
    lines.push(`[${mmss(start)} – ${mmss(end)}] ${scene.label}`)
    lines.push(scene.voice)
    lines.push('')
    t = end
  }

  lines.push('--- FULL CONTINUOUS SCRIPT (generate as one take, then sync) ---')
  lines.push('')
  lines.push(scenes.map((s) => s.voice).join(' '))
  lines.push('')

  fs.writeFileSync(scriptPath, lines.join('\n'), 'utf8')
  console.log('Wrote', scriptPath)
}

async function main() {
  writeElevenLabsScript()
  await refreshLiveShots()
  const parts = []
  for (const scene of scenes) parts.push(await buildScene(scene))
  const list = path.join(clips, 'concat.txt')
  fs.writeFileSync(list, parts.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n'))
  await run(ffmpeg, [
    '-y',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    list,
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-an',
    '-movflags',
    '+faststart',
    outMp4,
  ])
  console.log('DONE silent', outMp4, (fs.statSync(outMp4).size / 1024 / 1024).toFixed(1), 'MB')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
