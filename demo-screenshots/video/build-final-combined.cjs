/**
 * gemini.mp4 (split) + silent site demo + updated voice.mp3
 */
const { spawn, execFileSync } = require('child_process')
const fs = require('fs')
const path = require('path')
const ffmpeg = require(path.join(__dirname, '..', 'node_modules', 'ffmpeg-static'))

const gemini = 'C:\\Users\\User\\Pictures\\gemini.mp4'
const voice = 'D:\\Videos\\updated voice.mp3'
const siteSilent = 'D:\\Videos\\jobround-demo-trupeer.mp4'
const out = 'D:\\Videos\\jobround-demo-final.mp4'
const outCopy = path.join(__dirname, 'jobround-demo-final.mp4')
const work = path.join(__dirname, 'combined-work')
fs.mkdirSync(work, { recursive: true })

const SCALE = 'scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,setsar=1,fps=25'

function run(args) {
  return new Promise((resolve, reject) => {
    const c = spawn(ffmpeg, args, { stdio: 'inherit', windowsHide: true })
    c.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(String(code)))))
  })
}

function dur(file) {
  try {
    execFileSync(ffmpeg, ['-i', file], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] })
  } catch (e) {
    const m = String(e.stderr || '').match(/Duration:\s*(\d+):(\d+):(\d+\.\d+)/)
    if (!m) return 0
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])
  }
  return 0
}

async function normVideo(inFile, outFile, tStart, tLen) {
  await run([
    '-y',
    '-ss',
    String(tStart),
    '-i',
    inFile,
    '-t',
    String(tLen),
    '-vf',
    SCALE,
    '-an',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    outFile,
  ])
}

async function main() {
  const voiceDur = dur(voice)
  const gemDur = dur(gemini)
  const half = gemDur / 2
  const siteDur = Math.max(1, voiceDur - gemDur)
  console.log(`voice ${voiceDur.toFixed(2)}s  gemini ${gemDur.toFixed(2)}s  site ${siteDur.toFixed(2)}s`)

  const g1 = path.join(work, 'gemini-intro.mp4')
  const g2 = path.join(work, 'gemini-outro.mp4')
  const mid = path.join(work, 'site-mid.mp4')
  const silent = path.join(work, 'silent-full.mp4')

  await normVideo(gemini, g1, 0, half)
  await normVideo(gemini, g2, half, half)
  await normVideo(siteSilent, mid, 0, siteDur)

  const list = path.join(work, 'concat.txt')
  fs.writeFileSync(list, [g1, mid, g2].map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n'))

  await run([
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
    silent,
  ])

  const vDur = dur(silent)
  const pad = Math.max(0, voiceDur - vDur + 0.05)
  console.log(`concat video ${vDur.toFixed(2)}s  pad ${pad.toFixed(2)}s`)

  await run([
    '-y',
    '-i',
    silent,
    '-i',
    voice,
    '-filter_complex',
    pad > 0 ? `[0:v]tpad=stop_mode=clone:stop_duration=${pad.toFixed(2)}[v]` : `[0:v]copy[v]`,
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
    out,
  ])

  fs.copyFileSync(out, outCopy)
  console.log('DONE', out, (fs.statSync(out).size / 1024 / 1024).toFixed(1) + 'MB')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})