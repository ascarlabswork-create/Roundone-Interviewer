/**
 * Full 16:9 JobRound demo — viewport screenshots only (no tall full-page strips).
 * Includes Master_Your_Job_Interview_no_VEED.mp4 with blurred side fill.
 */
const { spawn, execFileSync } = require('child_process')
const fs = require('fs')
const path = require('path')
const ffmpeg = require(path.join(__dirname, '..', 'node_modules', 'ffmpeg-static'))

const root = __dirname
const cand = path.join(__dirname, '..', 'candidate')
const intv = path.join(__dirname, '..', 'interviewer')
const real = path.join(root, 'assets-real')
const clips = path.join(root, 'clips-real')
const silentOut = path.join(root, 'jobround-demo-trupeer.mp4')
const voicedOut = path.join(root, 'jobround-demo-with-voice.mp4')
const voicedCopy = 'D:\\Videos\\jobround-demo-with-voice.mp4'
const silentCopy = 'D:\\Videos\\jobround-demo-trupeer.mp4'
const voiceFile = 'D:\\Videos\\jobround.ai'
const masterClip = 'D:\\Videos\\Master_Your_Job_Interview_no_VEED.mp4'

fs.mkdirSync(clips, { recursive: true })

function resolve(...names) {
  for (const n of names) {
    for (const dir of [real, cand, intv]) {
      const p = path.join(dir, n)
      if (fs.existsSync(p)) return p
    }
  }
  return null
}

// Viewport captures only (≈1440x900) — never tall full-page PNGs
const scenes = [
  { id: '01', type: 'img', files: ['01-cand-home.png', '01-home.png'], label: 'www.jobround.ai', seconds: 10 },
  { id: '02', type: 'img', files: ['10-home-features.png'], label: 'Built for serious preparation', seconds: 8 },
  { id: '03', type: 'img', files: ['04-cand-how.png', '03-how-it-works.png'], label: 'How JobRound works', seconds: 9 },
  { id: '04', type: 'img', files: ['12-home-demo.png'], label: 'See how JobRound.ai works', seconds: 8 },
  { id: '05', type: 'master', file: masterClip, label: 'Product walkthrough', seconds: null },
  { id: '06', type: 'img', files: ['02-cand-login.png', '02-login.png'], label: 'Candidate sign in', seconds: 8 },
  { id: '07', type: 'img', files: ['03-cand-register.png', '04-register.png'], label: 'Create candidate account', seconds: 7 },
  { id: '08', type: 'img', files: ['05-cand-pricing.png', '05-pricing.png'], label: 'Pricing', seconds: 7 },
  { id: '09', type: 'img', files: ['06-cand-contact.png', '06-contact.png'], label: 'Contact', seconds: 6 },
  { id: '10', type: 'img', files: ['13-int-landing.png', '01-login.png'], label: 'experts.jobround.ai', seconds: 10 },
  { id: '11', type: 'img', files: ['14-int-login.png', '03-login-direct.png'], label: 'Interviewer sign in', seconds: 7 },
  { id: '12', type: 'img', files: ['15-int-register.png', '02-register.png'], label: 'Join as interviewer', seconds: 7 },
  { id: '13', type: 'img', files: ['01-cand-home.png', '01-home.png'], label: 'jobround.ai — Start practicing', seconds: 9 },
]

function run(bin, args) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(bin, args, { stdio: 'inherit', windowsHide: true })
    child.on('exit', (code) => (code === 0 ? resolvePromise() : reject(new Error(`ffmpeg exit ${code}`))))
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

// Fill 1920x1080 completely (crop center) — no black side pillars
const FILL =
  'scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=25,setsar=1'

function labelVf(text) {
  const t = text.replace(/:/g, '\\:').replace(/'/g, '')
  return `drawbox=x=0:y=ih-88:w=iw:h=88:color=black@0.55:t=fill,drawtext=fontfile=/Windows/Fonts/arial.ttf:text='${t}':fontsize=26:fontcolor=white:x=40:y=h-56`
}

async function clipImg(scene) {
  const img = resolve(...scene.files)
  if (!img) throw new Error('Missing ' + scene.id + ': ' + scene.files.join(', '))
  const out = path.join(clips, `${scene.id}.mp4`)
  console.log(scene.id, 'IMG', path.basename(img), scene.label)
  await run(ffmpeg, [
    '-y',
    '-loop',
    '1',
    '-framerate',
    '25',
    '-i',
    img,
    '-vf',
    `${FILL},${labelVf(scene.label)}`,
    '-t',
    String(scene.seconds),
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-an',
    out,
  ])
  return out
}

/** Vertical master → full 16:9 with blurred backdrop (no thin strip) */
async function clipMaster(scene) {
  if (!fs.existsSync(scene.file)) throw new Error('Missing master clip: ' + scene.file)
  const out = path.join(clips, `${scene.id}.mp4`)
  const dur = duration(scene.file) || 17.2
  console.log(scene.id, 'MASTER', path.basename(scene.file), `${dur.toFixed(1)}s`)
  // Blurred full-bleed background + centered portrait video
  await run(ffmpeg, [
    '-y',
    '-i',
    scene.file,
    '-filter_complex',
    `[0:v]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,boxblur=20:1,eq=brightness=-0.05[bg];` +
      `[0:v]scale=-1:1080,setsar=1[fg];` +
      `[bg][fg]overlay=(W-w)/2:(H-h)/2,fps=25,${labelVf(scene.label)}[v]`,
    '-map',
    '[v]',
    '-an',
    '-t',
    String(dur),
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    out,
  ])
  return out
}

async function main() {
  console.log('Building full-frame 16:9 demo (no tall strips)…')
  const parts = []
  for (const s of scenes) {
    if (s.type === 'master') parts.push(await clipMaster(s))
    else parts.push(await clipImg(s))
  }

  const list = path.join(clips, 'concat.txt')
  fs.writeFileSync(list, parts.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n'))

  console.log('Concat silent…')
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
    silentOut,
  ])
  fs.copyFileSync(silentOut, silentCopy)

  if (!fs.existsSync(voiceFile)) {
    console.log('DONE silent only', silentOut)
    return
  }

  const vDur = duration(silentOut) || 120
  const aDur = duration(voiceFile) || 145
  const pad = Math.max(0, aDur - vDur + 0.1)
  console.log(`video ${vDur.toFixed(2)}s  audio ${aDur.toFixed(2)}s  pad ${pad.toFixed(2)}s`)

  await run(ffmpeg, [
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
  console.log('DONE', voicedOut, (fs.statSync(voicedOut).size / 1024 / 1024).toFixed(1) + 'MB')
  console.log('COPY', voicedCopy)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
