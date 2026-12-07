/**
 * Candidate AFTER sign-in demo: skills → find → all features.
 */
const { spawn, execFileSync } = require('child_process')
const fs = require('fs')
const path = require('path')
const ffmpeg = require(path.join(__dirname, '..', 'node_modules', 'ffmpeg-static'))

const root = __dirname
const metaFile = path.join(root, 'candidate-signed-scenes.json')
const clips = path.join(root, 'clips-candidate-signed')
const silentOut = path.join(root, 'jobround-candidate-signed-demo.mp4')
const silentCopy = 'D:\\Videos\\jobround-candidate-signed-demo.mp4'
const mainCopy = 'D:\\Videos\\jobround-candidate-demo.mp4'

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
    `drawtext=fontfile=/Windows/Fonts/segoeui.ttf:text='${t}':fontsize=20:fontcolor=white:x=28:y=h-44`,
  ].join(',')
}

function secFor(id) {
  if (id.includes('signin')) return 6
  if (id.includes('welcome')) return 8
  if (id.includes('find')) return 8
  if (id.includes('matches')) return 8
  if (id.includes('book') || id.includes('profile') && id.includes('interviewer')) return 8
  if (id.includes('practice')) return 7
  if (id.includes('preparation') || id.includes('resume')) return 7
  return 6
}

async function main() {
  const scenes = JSON.parse(fs.readFileSync(metaFile, 'utf8').replace(/^\uFEFF/, ''))
  const parts = []
  for (let i = 0; i < scenes.length; i++) {
    const s = scenes[i]
    if (!fs.existsSync(s.file)) throw new Error('Missing ' + s.file)
    const out = path.join(clips, `${String(i + 1).padStart(2, '0')}.mp4`)
    const sec = secFor(s.id)
    console.log(s.id, sec + 's', s.label)
    await run(['-y', '-loop', '1', '-framerate', '25', '-i', s.file, '-vf', vf(s.label), '-t', String(sec), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', out])
    parts.push(out)
  }
  const list = path.join(clips, 'concat.txt')
  fs.writeFileSync(list, parts.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n'))
  await run(['-y', '-f', 'concat', '-safe', '0', '-i', list, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', '-movflags', '+faststart', silentOut])
  fs.copyFileSync(silentOut, silentCopy)
  fs.copyFileSync(silentOut, mainCopy)
  console.log('DONE', silentCopy, (fs.statSync(silentOut).size / 1024 / 1024).toFixed(1) + 'MB', 'dur~' + duration(silentOut).toFixed(1) + 's', 'scenes', scenes.length)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
