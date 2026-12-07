/**
 * Perfect demo: marketing → sign in → real post-login product tour (both sites) + voice.
 */
const { spawn, execFileSync } = require('child_process')
const fs = require('fs')
const path = require('path')
const ffmpeg = require(path.join(__dirname, '..', 'node_modules', 'ffmpeg-static'))

const root = __dirname
const auth = path.join(root, 'assets-auth')
const perfect = path.join(root, 'assets-perfect')
const rawAuth = path.join(root, 'raw-auth')
const rawPerfect = path.join(root, 'raw-perfect')
const clips = path.join(root, 'clips-perfect')
const silentOut = path.join(root, 'jobround-demo-trupeer.mp4')
const voicedOut = path.join(root, 'jobround-demo-with-voice.mp4')
const silentCopy = 'D:\\Videos\\jobround-demo-trupeer.mp4'
const voicedCopy = 'D:\\Videos\\jobround-demo-with-voice.mp4'
const voiceFile = 'D:\\Videos\\jobround.ai'

fs.mkdirSync(clips, { recursive: true })

function findFile(...names) {
  for (const n of names) {
    for (const dir of [auth, perfect]) {
      const p = path.join(dir, n)
      if (fs.existsSync(p)) return p
    }
  }
  return null
}

function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpeg, args, { stdio: 'inherit', windowsHide: true })
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg ${code}`))))
  })
}

function duration(file) {
  try {
    execFileSync(ffmpeg, ['-i', file], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] })
  } catch (e) {
    const m = String(e.stderr || '').match(/Duration:\s*(\d+):(\d+):(\d+\.\d+)/)
    if (!m) return null
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])
  }
  return null
}

function vf(label) {
  const t = String(label).replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, '')
  return [
    'scale=1920:1080:force_original_aspect_ratio=increase:flags=lanczos',
    'crop=1920:1080',
    'setsar=1',
    'fps=25',
    'drawbox=x=0:y=ih-72:w=iw:h=72:color=black@0.42:t=fill',
    `drawtext=fontfile=/Windows/Fonts/segoeui.ttf:text='${t}':fontsize=22:fontcolor=white:x=32:y=h-46`,
  ].join(',')
}

async function still(id, files, label, sec) {
  const src = findFile(...(Array.isArray(files) ? files : [files]))
  if (!src) throw new Error('Missing still ' + files)
  const out = path.join(clips, `${id}.mp4`)
  console.log(id, 'still', path.basename(src), `${sec}s`)
  await run(['-y', '-loop', '1', '-framerate', '25', '-i', src, '-vf', vf(label), '-t', String(sec), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', out])
  return out
}

async function rec(id, file, dirs, label, sec) {
  let src = null
  for (const d of dirs) {
    const p = path.join(d, file)
    if (fs.existsSync(p)) {
      src = p
      break
    }
  }
  if (!src) throw new Error('Missing rec ' + file)
  const out = path.join(clips, `${id}.mp4`)
  const srcDur = duration(src) || sec
  console.log(id, 'rec', path.basename(src), `${srcDur.toFixed(1)}s -> ${sec}s`)
  const args = ['-y']
  if (srcDur + 0.05 < sec) args.push('-stream_loop', '-1', '-i', src, '-t', String(sec))
  else args.push('-i', src, '-t', String(sec))
  args.push('-vf', vf(label), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', out)
  await run(args)
  return out
}

// ~145s voice — sign in then full in-app walkthrough
const plan = [
  () => still('01', ['c-home.png'], 'www.jobround.ai - Candidate home', 7),
  () => still('02', ['c-login-form.png'], 'Candidate sign in with demo account', 7),
  () => still('03', ['c-welcome.png'], 'After sign in - set target roles and skills', 9),
  () => still('04', ['c-find.png'], 'Find interviewers matched to your skills', 9),
  () => still('05', ['c-matches.png', 'c-browse.png'], 'Matches and interviewer browse', 8),
  () => still('06', ['c-practice.png'], 'AI practice between live rounds', 8),
  () => still('07', ['c-preparation.png'], 'Job-specific preparation', 8),
  () => still('08', ['c-interviews.png'], 'My interviews and bookings', 7),
  () => still('09', ['c-how.png'], 'How JobRound works', 7),
  () => rec('10', 'i-home.webm', [rawPerfect], 'experts.jobround.ai - Interviewer workspace', 7),
  () => still('11', ['i-login-form.png'], 'Interviewer sign in', 6),
  () => still('12', ['i-welcome.png', 'i-setup.png'], 'After sign in - welcome and setup', 8),
  () => still('13', ['i-dashboard.png'], 'Interviewer dashboard', 8),
  () => still('14', ['i-bookings.png'], 'Bookings - confirm candidate requests', 8),
  () => still('15', ['i-calendar.png'], 'Calendar and availability', 7),
  () => still('16', ['i-services.png', 'i-profile.png'], 'Services and profile skills', 7),
  () => still('17', ['i-earnings.png'], 'Earnings and reviews', 6),
  () => still('18', ['c-home.png'], 'www.jobround.ai  |  experts.jobround.ai', 10),
]

async function main() {
  console.log('Building signed-in dual-site demo…')
  const parts = []
  for (const step of plan) parts.push(await step())

  const list = path.join(clips, 'concat.txt')
  fs.writeFileSync(list, parts.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n'))

  await run(['-y', '-f', 'concat', '-safe', '0', '-i', list, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', '-movflags', '+faststart', silentOut])
  fs.copyFileSync(silentOut, silentCopy)

  const vDur = duration(silentOut) || 130
  const aDur = duration(voiceFile) || 145
  const pad = Math.max(0, aDur - vDur + 0.05)
  console.log(`video ${vDur.toFixed(2)}s  voice ${aDur.toFixed(2)}s  pad ${pad.toFixed(2)}s`)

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

  const qa = path.join(root, 'preview-frames')
  fs.mkdirSync(qa, { recursive: true })
  for (const [ss, name] of [
    [10, 'signed-login.jpg'],
    [20, 'signed-welcome.jpg'],
    [35, 'signed-find.jpg'],
    [90, 'signed-dash.jpg'],
  ]) {
    await run(['-y', '-ss', String(ss), '-i', voicedOut, '-update', '1', '-frames:v', '1', path.join(qa, name)])
  }

  console.log('DONE', voicedCopy, (fs.statSync(voicedOut).size / 1024 / 1024).toFixed(1) + 'MB')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
