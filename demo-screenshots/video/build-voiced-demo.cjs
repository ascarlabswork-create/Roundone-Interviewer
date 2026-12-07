/**
 * Builds a blank-free voiced demo MP4:
 * story → interviewer sign-in/welcome/skills/bookings →
 * candidate sign-in/welcome/find/matches/book → close.
 */
const { spawn, execFileSync } = require('child_process')
const fs = require('fs')
const path = require('path')
const { chromium } = require(path.join(__dirname, '..', 'node_modules', 'playwright'))
const ffmpeg = require(path.join(__dirname, '..', 'node_modules', 'ffmpeg-static'))

const root = __dirname
const assets = path.join(root, 'assets')
const clips = path.join(root, 'clips2')
const voiceDir = path.join(root, 'voice')
const outMp4 = path.join(root, 'jobround-demo-trupeer.mp4')

fs.mkdirSync(clips, { recursive: true })
fs.mkdirSync(voiceDir, { recursive: true })

const scenes = [
  {
    id: '01',
    image: '01-fear.jpg',
    label: 'Anxious before tomorrow',
    voice:
      'Tomorrow is my interview, and I am scared I will freeze. I need real practice, not just reading notes.',
  },
  {
    id: '02',
    image: '02-bridge.jpg',
    label: 'jobround.ai',
    voice:
      'That is exactly why jobround.ai exists. Live mock interviews with professionals, matched by the skills you care about.',
  },
  {
    id: '03',
    image: 'i-landing.png',
    label: 'Interviewer workspace',
    voice:
      'Interviewers start on experts.jobround.ai — a workspace for bookings, calendar, skills, and feedback.',
  },
  {
    id: '04',
    image: 'i-login.png',
    label: 'Interviewer sign in',
    voice: 'They sign in with Google or email, then enter the interviewer workspace.',
  },
  {
    id: '05',
    image: 'i-welcome.jpg',
    label: 'Welcome — add skills',
    voice:
      'On the welcome and profile flow, interviewers add the skills they can assess — like Python, Machine Learning, and System Design — then save.',
  },
  {
    id: '06',
    image: 'i-landing.png',
    label: 'Availability and features',
    voice:
      'They set availability so candidates can book real slots, and manage services, notifications, and earnings in one place.',
  },
  {
    id: '07',
    image: 'c-home.png',
    label: 'Candidate home',
    voice:
      'Candidates open jobround.ai — prepare with live mocks first, then keep improving with AI practice between rounds.',
  },
  {
    id: '08',
    image: 'c-login.png',
    label: 'Candidate sign in',
    voice: 'After sign in, candidates are taken into the product — welcome, find, matches, and interviews.',
  },
  {
    id: '09',
    image: 'c-welcome.jpg',
    label: 'Welcome — role and skills',
    voice:
      'The welcome page asks for target role and skills. Candidates choose the same skills interviewers offer — Python, Machine Learning, System Design.',
  },
  {
    id: '10',
    image: 'c-find.jpg',
    label: 'Find by skills',
    voice:
      'On Find, they refine skills and preferences, then search for interviewers ranked by skill overlap.',
  },
  {
    id: '11',
    image: 'c-matches.jpg',
    label: 'Matched interviewers',
    voice:
      'Matches show interviewers who share those skills. Same skills on both sides — that is honest matching, not an illusion.',
  },
  {
    id: '12',
    image: 'c-book.jpg',
    label: 'Book a live slot',
    voice: 'They pick an open time and book a live mock interview with that expert.',
  },
  {
    id: '13',
    image: 'i-bookings.jpg',
    label: 'Interviewer confirms',
    voice:
      'Back on the interviewer side, the pending booking shows the candidate skills. One click confirms the session.',
  },
  {
    id: '14',
    image: 'c-how.png',
    label: 'Full candidate journey',
    voice:
      'Candidates also get how-it-works guidance, interviews history, AI practice, preparation, and feedback after the call.',
  },
  {
    id: '15',
    image: '04-confident.jpg',
    label: 'Ready for tomorrow',
    voice: 'Now tomorrow feels different — practiced, matched, and ready.',
  },
  {
    id: '16',
    image: '05-end.jpg',
    label: 'End card',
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

function speakToWav(text, wavPath) {
  const ps = `
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.Rate = -1
try { $s.SelectVoiceByHints([System.Speech.Synthesis.VoiceGender]::Female) } catch {}
$s.SetOutputToWaveFile('${wavPath.replace(/'/g, "''")}')
$s.Speak(@'
${text.replace(/'/g, "''")}
'@)
$s.Dispose()
`
  const script = path.join(voiceDir, 'speak-temp.ps1')
  fs.writeFileSync(script, ps, 'utf8')
  execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script], {
    stdio: 'inherit',
    windowsHide: true,
  })
}

function wavDurationSeconds(wavPath) {
  // ffprobe via ffmpeg -i
  try {
    const out = execFileSync(ffmpeg, ['-i', wavPath], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] })
    return 4
  } catch (e) {
    const msg = String(e.stderr || e.message || '')
    const m = msg.match(/Duration:\s*(\d+):(\d+):(\d+\.\d+)/)
    if (!m) return 5
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])
  }
}

async function refreshLiveShots() {
  console.log('Refreshing live public pages (no blank iframes)…')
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
    console.log(' ', url)
    await page.goto(url, { waitUntil: 'networkidle', timeout: 90000 })
    await page.waitForTimeout(1800)
    await page.screenshot({ path: path.join(assets, file), fullPage: false })
  }
  await browser.close()
}

async function buildScene(scene) {
  const img = path.join(assets, scene.image)
  if (!fs.existsSync(img)) throw new Error('Missing image ' + scene.image)
  const wav = path.join(voiceDir, `${scene.id}.wav`)
  const mp4 = path.join(clips, `${scene.id}.mp4`)
  console.log('Scene', scene.id, scene.label)
  speakToWav(scene.voice, wav)
  const dur = Math.max(3.5, wavDurationSeconds(wav) + 0.35)
  // Image + audio muxed; subtle zoom; burn-in caption bar
  const escape = scene.label.replace(/:/g, '\\:').replace(/'/g, "")
  await run(ffmpeg, [
    '-y',
    '-loop',
    '1',
    '-i',
    img,
    '-i',
    wav,
    '-vf',
    `scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,zoompan=z='min(1.0+0.0006*on,1.06)':d=${Math.round(dur * 25)}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1920x1080:fps=25,drawbox=x=0:y=ih-90:w=iw:h=90:color=black@0.55:t=fill,drawtext=fontfile=/Windows/Fonts/arial.ttf:text='${escape}':fontsize=28:fontcolor=white:x=48:y=h-58`,
    '-t',
    String(dur),
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-shortest',
    mp4,
  ])
  return mp4
}

async function main() {
  await refreshLiveShots()
  const parts = []
  for (const scene of scenes) {
    parts.push(await buildScene(scene))
  }
  const list = path.join(clips, 'concat.txt')
  fs.writeFileSync(list, parts.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n'))
  console.log('Concat final…')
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
    '-c:a',
    'aac',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    outMp4,
  ])
  console.log('DONE', outMp4, (fs.statSync(outMp4).size / 1024 / 1024).toFixed(1), 'MB')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
