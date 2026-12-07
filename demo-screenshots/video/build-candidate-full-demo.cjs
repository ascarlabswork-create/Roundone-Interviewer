/**
 * Candidate-only full feature demo (www.jobround.ai).
 */
const { spawn, execFileSync } = require('child_process')
const fs = require('fs')
const path = require('path')
const ffmpeg = require(path.join(__dirname, '..', 'node_modules', 'ffmpeg-static'))

const root = __dirname
const assets = path.join(root, 'assets-candidate-full')
const metaFile = path.join(root, 'candidate-full-scenes.json')
const clips = path.join(root, 'clips-candidate-full')
const silentOut = path.join(root, 'jobround-candidate-demo.mp4')
const voicedOut = path.join(root, 'jobround-candidate-demo-voice.mp4')
const silentCopy = 'D:\\Videos\\jobround-candidate-demo.mp4'
const voicedCopy = 'D:\\Videos\\jobround-candidate-demo-voice.mp4'
const voiceFile = process.env.CANDIDATE_DEMO_VOICE || '' // optional; omit dual-site voice by default

fs.mkdirSync(clips, { recursive: true })

function run(args) {
  return new Promise((resolve, reject) => {
    const c = spawn(ffmpeg, args, { stdio: 'inherit', windowsHide: true })
    c.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(String(code)))))
  })
}

function duration(file) {
  try {
    execFileSync(ffmpeg, ['-i', file], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] })
  } catch (e) {
    const m = String(e.stderr || '').match(/Duration:\s*(\d+):(\d+):(\d+\.\d+)/)
    if (!m) return 0
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])
  }
  return 0
}

function vf(label) {
  const t = String(label).replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, '')
  return [
    'scale=1920:1080:force_original_aspect_ratio=increase:flags=lanczos',
    'crop=1920:1080',
    'setsar=1',
    'fps=25',
    'drawbox=x=0:y=ih-70:w=iw:h=70:color=black@0.42:t=fill',
    `drawtext=fontfile=/Windows/Fonts/segoeui.ttf:text='www.jobround.ai — ${t}':fontsize=20:fontcolor=white:x=28:y=h-44`,
  ].join(',')
}

// Seconds per scene — shorter for simple pages, longer for key flows
const SEC = {
  home: 8,
  how: 7,
  contact: 5,
  pricing: 6,
  film: 6,
  login: 6,
  register: 6,
  welcome: 8,
  find: 8,
  matches: 7,
  job: 7,
  browse: 7,
  interviews: 7,
  progress: 6,
  practice: 7,
  mock: 8,
  history: 6,
  prep: 7,
  resume: 7,
  resources: 6,
  notifications: 5,
  profile: 7,
  interviewer: 8,
  book: 8,
  default: 6,
}

function secondsFor(id) {
  if (id.includes('home') && !id.includes('demo')) return SEC.home
  if (id.includes('how')) return SEC.how
  if (id.includes('contact')) return SEC.contact
  if (id.includes('pricing')) return SEC.pricing
  if (id.includes('film')) return SEC.film
  if (id.includes('login')) return SEC.login
  if (id.includes('register')) return SEC.register
  if (id.includes('welcome')) return SEC.welcome
  if (id.includes('find')) return SEC.find
  if (id.includes('matches')) return SEC.matches
  if (id.includes('job-match')) return SEC.job
  if (id.includes('browse')) return SEC.browse
  if (id.includes('interviews')) return SEC.interviews
  if (id.includes('progress')) return SEC.progress
  if (id.includes('practice-mock')) return SEC.mock
  if (id.includes('practice-history')) return SEC.history
  if (id.includes('practice')) return SEC.practice
  if (id.includes('preparation')) return SEC.prep
  if (id.includes('resume')) return SEC.resume
  if (id.includes('resources')) return SEC.resources
  if (id.includes('notifications')) return SEC.notifications
  if (id.includes('profile')) return SEC.profile
  if (id.includes('book')) return SEC.book
  if (id.includes('interviewer')) return SEC.interviewer
  return SEC.default
}

async function clip(scene, index) {
  const sec = secondsFor(scene.id)
  const out = path.join(clips, `${String(index + 1).padStart(2, '0')}-${scene.id}.mp4`)
  console.log(scene.id, sec + 's', scene.label)
  await run([
    '-y',
    '-loop',
    '1',
    '-framerate',
    '25',
    '-i',
    scene.file,
    '-vf',
    vf(scene.label),
    '-t',
    String(sec),
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-an',
    out,
  ])
  return out
}

async function main() {
  if (!fs.existsSync(metaFile)) throw new Error('Run capture-candidate-full.cjs first')
  const scenes = JSON.parse(fs.readFileSync(metaFile, 'utf8'))
  const parts = []
  for (let i = 0; i < scenes.length; i++) parts.push(await clip(scenes[i], i))

  const list = path.join(clips, 'concat.txt')
  fs.writeFileSync(list, parts.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n'))
  await run(['-y', '-f', 'concat', '-safe', '0', '-i', list, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', '-movflags', '+faststart', silentOut])
  fs.copyFileSync(silentOut, silentCopy)

  if (voiceFile && fs.existsSync(voiceFile)) {
    const vDur = duration(silentOut)
    const aDur = duration(voiceFile)
    const pad = Math.max(0, aDur - vDur + 0.05)
    await run([
      '-y',
      '-i',
      silentOut,
      '-i',
      voiceFile,
      '-filter_complex',
      `[0:v]tpad=stop_mode=clone:stop_duration=${pad.toFixed(2)}[v]`,
      '-map',
      '[v]',
      '-map',
      '1:a',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-shortest',
      '-movflags',
      '+faststart',
      voicedOut,
    ])
    fs.copyFileSync(voicedOut, voicedCopy)
    console.log('VOICED', voicedCopy, (fs.statSync(voicedOut).size / 1024 / 1024).toFixed(1) + 'MB')
  }

  console.log('SILENT', silentCopy, (fs.statSync(silentOut).size / 1024 / 1024).toFixed(1) + 'MB', `scenes=${scenes.length}`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})