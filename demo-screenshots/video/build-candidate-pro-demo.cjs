/**
 * Polished candidate product demo:
 * Gemini AI intro/outro + distinct signed-in feature screens (no Find-loop)
 * Subtle zoom + crossfades + job audio.mp3
 */
const { spawn, execFileSync } = require('child_process')
const fs = require('fs')
const path = require('path')
const ffmpeg = require(path.join(__dirname, '..', 'node_modules', 'ffmpeg-static'))

const root = __dirname
const stills = path.join(root, 'assets-candidate-signed')
const work = path.join(root, 'pro-work')
const clips = path.join(work, 'clips')
fs.mkdirSync(clips, { recursive: true })

const gemini = 'C:\\Users\\User\\Pictures\\gemini.mp4'
const voice = 'D:\\Videos\\job audio.mp3'
const liveA = 'D:\\Videos\\2026-12-05 14-19-26.mp4'
const liveB = 'D:\\Videos\\2026-12-05 14-19-48.mp4'
const out = 'D:\\Videos\\jobround-candidate-pro-demo.mp4'
const outCopy = path.join(root, 'jobround-candidate-pro-demo.mp4')
const mainCopy = 'D:\\Videos\\jobround-candidate-demo-voice.mp4'

const SCALE = 'scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,setsar=1'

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

function labelDraw(text) {
  const t = String(text).replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, '')
  return `drawbox=x=0:y=ih-68:w=iw:h=68:color=black@0.40:t=fill,drawtext=fontfile=/Windows/Fonts/segoeui.ttf:text='${t}':fontsize=20:fontcolor=white:x=28:y=h-42`
}

/** Gentle zoom (no shake): start slightly zoomed-out, ease in */
function stillVf(label, frames) {
  // zoompan on oversized canvas then crop — slow continuous zoom
  return [
    `scale=2112:1188:force_original_aspect_ratio=increase`,
    `crop=2112:1188`,
    `zoompan=z='min(1.06,1+0.00035*on)':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d=${frames}:s=1920x1080:fps=25`,
    'setsar=1',
    'fade=t=in:st=0:d=0.35',
    `fade=t=out:st=${(frames / 25 - 0.35).toFixed(2)}:d=0.35`,
    labelDraw(label),
  ].join(',')
}

async function clipStill(id, file, label, sec) {
  const src = path.join(stills, file)
  if (!fs.existsSync(src)) throw new Error('missing ' + file)
  const frames = Math.round(sec * 25)
  const outFile = path.join(clips, `${id}.mp4`)
  console.log(id, 'still', file, sec + 's')
  await run([
    '-y',
    '-loop',
    '1',
    '-framerate',
    '25',
    '-i',
    src,
    '-vf',
    stillVf(label, frames),
    '-t',
    String(sec),
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-an',
    outFile,
  ])
  return outFile
}

async function clipVideo(id, src, label, start, sec) {
  const outFile = path.join(clips, `${id}.mp4`)
  console.log(id, 'vid', path.basename(src), sec + 's')
  await run([
    '-y',
    '-ss',
    String(start),
    '-i',
    src,
    '-t',
    String(sec),
    '-vf',
    `${SCALE},fps=25,fade=t=in:st=0:d=0.3,fade=t=out:st=${(sec - 0.3).toFixed(2)}:d=0.3,${labelDraw(label)}`,
    '-an',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    outFile,
  ])
  return outFile
}

async function main() {
  // Distinct beats only — never repeat the same Find screen
  const parts = []
  parts.push(await clipVideo('01', gemini, 'jobround.ai — prepare with confidence', 0, 8))
  parts.push(await clipStill('02', '01-signin.png', 'Sign in', 4))
  parts.push(await clipStill('03', '02-welcome-empty.png', 'After sign-in — roles and skills', 5))
  parts.push(await clipStill('04', '04-find.png', 'Find Interviewer — skills selected', 5.5))
  parts.push(await clipStill('05', '06-job-match.png', 'Match to a job posting', 5))
  // Mid AI beat (gemini middle) between product sections
  parts.push(await clipVideo('06', gemini, 'Live mocks. Real matching.', 12, 6))
  parts.push(await clipStill('07', '10-practice.png', 'AI Practice hub', 5))
  parts.push(await clipStill('08', '11-practice-mock.png', 'AI mock interview setup', 5.5))
  parts.push(await clipStill('09', '13-preparation.png', 'AI Prep — study plan', 5.5))
  parts.push(await clipStill('10', '14-resume-skills.png', 'Resume skills / ATS', 4.5))
  parts.push(await clipStill('11', '15-resources.png', 'Resources', 4))
  parts.push(await clipStill('12', '08-interviews.png', 'My interviews', 4))
  parts.push(await clipStill('13', '16-notifications.png', 'Notifications', 3))
  // Gemini outro (second half)
  parts.push(await clipVideo('14', gemini, 'Practice with people who hire', 24, 9))

  const list = path.join(work, 'concat.txt')
  fs.writeFileSync(list, parts.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n'))
  const silent = path.join(work, 'silent.mp4')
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
    '-movflags',
    '+faststart',
    silent,
  ])

  const vDur = duration(silent)
  const aDur = duration(voice)
  console.log(`video ${vDur.toFixed(2)}s  audio ${aDur.toFixed(2)}s`)

  // Stretch video lightly to cover audio if short, else pad audio with silence
  if (vDur + 0.2 < aDur) {
    const pad = aDur - vDur + 0.05
    await run([
      '-y',
      '-i',
      silent,
      '-i',
      voice,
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
      out,
    ])
  } else {
    await run([
      '-y',
      '-i',
      silent,
      '-i',
      voice,
      '-filter_complex',
      `[1:a]apad=whole_dur=${vDur.toFixed(2)}[a]`,
      '-map',
      '0:v',
      '-map',
      '[a]',
      '-c:v',
      'copy',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-shortest',
      '-movflags',
      '+faststart',
      out,
    ])
  }

  fs.copyFileSync(out, outCopy)
  fs.copyFileSync(out, mainCopy)
  console.log('DONE', out, (fs.statSync(out).size / 1024 / 1024).toFixed(1) + 'MB', 'dur', duration(out).toFixed(1) + 's')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
