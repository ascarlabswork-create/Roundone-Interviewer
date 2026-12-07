/**
 * Records live site clips + builds a polished demo MP4 for Trupeer upload.
 * Public pages only (no login). Story AI frames bookend product screens.
 */
const { chromium } = require('playwright')
const { spawn } = require('child_process')
const fs = require('fs')
const path = require('path')

const root = __dirname
const rawDir = path.join(root, 'raw')
const clipsDir = path.join(root, 'clips')
const assetsDir = path.join(root, 'assets')
const outMp4 = path.join(root, 'jobround-demo-trupeer.mp4')
const ffmpeg = require(path.join(__dirname, '..', 'node_modules', 'ffmpeg-static'))

fs.mkdirSync(rawDir, { recursive: true })
fs.mkdirSync(clipsDir, { recursive: true })

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: 'inherit', windowsHide: true })
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`))))
  })
}

async function imageToClip(imagePath, outPath, seconds, label) {
  console.log('Clip', label, seconds + 's')
  // Scale to 1920x1080, slight zoom via zoompan for polish
  await run(ffmpeg, [
    '-y',
    '-loop',
    '1',
    '-i',
    imagePath,
    '-vf',
    `scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,zoompan=z='min(zoom+0.0008,1.08)':d=${Math.round(seconds * 25)}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1920x1080:fps=25,format=yuv420p`,
    '-t',
    String(seconds),
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-an',
    outPath,
  ])
}

async function webmToMp4(webmPath, outPath, maxSeconds) {
  const args = ['-y', '-i', webmPath]
  if (maxSeconds) args.push('-t', String(maxSeconds))
  args.push(
    '-vf',
    'scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,fps=25,format=yuv420p',
    '-c:v',
    'libx264',
    '-an',
    outPath,
  )
  await run(ffmpeg, args)
}

async function recordSites() {
  console.log('Recording live site clips…')
  const browser = await chromium.launch({ headless: true })

  async function record(url, fileBase, waitMs) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      recordVideo: { dir: rawDir, size: { width: 1440, height: 900 } },
    })
    const page = await context.newPage()
    console.log('  ', url)
    await page.goto(url, { waitUntil: 'networkidle', timeout: 90000 })
    await page.waitForTimeout(waitMs)
    await context.close()
    // Playwright names the video after the page; find newest webm
    const files = fs
      .readdirSync(rawDir)
      .filter((f) => f.endsWith('.webm'))
      .map((f) => ({ f, t: fs.statSync(path.join(rawDir, f)).mtimeMs }))
      .sort((a, b) => b.t - a.t)
    if (!files.length) throw new Error('No webm recorded for ' + url)
    const src = path.join(rawDir, files[0].f)
    const dest = path.join(rawDir, fileBase + '.webm')
    fs.renameSync(src, dest)
    return dest
  }

  await record('https://www.jobround.ai/', 'cand-home', 4500)
  await record('https://www.jobround.ai/candidate/how-it-works', 'cand-how', 4000)
  await record('https://www.jobround.ai/product-film?autoplay=1&chrome=0&narrate=0', 'cand-film', 52000)
  await record('https://experts.jobround.ai/', 'int-landing', 4500)
  await record('https://experts.jobround.ai/interviewer/register', 'int-register', 3500)

  await browser.close()
}

async function build() {
  // Story / AI frames
  await imageToClip(path.join(assetsDir, '01-fear.jpg'), path.join(clipsDir, '01-fear.mp4'), 8, 'fear open')
  await imageToClip(path.join(assetsDir, '02-bridge.jpg'), path.join(clipsDir, '02-bridge.mp4'), 5, 'bridge title')

  // Product screens as stills (reliable) + live film
  await imageToClip(path.join(assetsDir, 'i-landing.png'), path.join(clipsDir, '03-interviewer.mp4'), 6, 'interviewer')
  await imageToClip(path.join(assetsDir, 'c-home.png'), path.join(clipsDir, '04-candidate-home.mp4'), 6, 'candidate home')
  await imageToClip(path.join(assetsDir, 'c-how.png'), path.join(clipsDir, '05-how.mp4'), 5, 'how it works')

  const filmWebm = path.join(rawDir, 'cand-film.webm')
  if (fs.existsSync(filmWebm)) {
    await webmToMp4(filmWebm, path.join(clipsDir, '06-product-film.mp4'), 50)
  }

  const homeWebm = path.join(rawDir, 'cand-home.webm')
  if (fs.existsSync(homeWebm)) {
    await webmToMp4(homeWebm, path.join(clipsDir, '04b-cand-home-live.mp4'), 4)
  }
  const intWebm = path.join(rawDir, 'int-landing.webm')
  if (fs.existsSync(intWebm)) {
    await webmToMp4(intWebm, path.join(clipsDir, '03b-int-live.mp4'), 4)
  }

  await imageToClip(path.join(assetsDir, '04-confident.jpg'), path.join(clipsDir, '07-confident.mp4'), 6, 'confident')
  await imageToClip(path.join(assetsDir, '05-end.jpg'), path.join(clipsDir, '08-end.mp4'), 7, 'end card')

  // Concat list — prefer live clips when present
  const sequence = [
    '01-fear.mp4',
    '02-bridge.mp4',
    fs.existsSync(path.join(clipsDir, '03b-int-live.mp4')) ? '03b-int-live.mp4' : '03-interviewer.mp4',
    '03-interviewer.mp4',
    fs.existsSync(path.join(clipsDir, '04b-cand-home-live.mp4')) ? '04b-cand-home-live.mp4' : '04-candidate-home.mp4',
    '05-how.mp4',
    ...(fs.existsSync(path.join(clipsDir, '06-product-film.mp4')) ? ['06-product-film.mp4'] : []),
    '07-confident.mp4',
    '08-end.mp4',
  ]

  const listPath = path.join(clipsDir, 'concat.txt')
  fs.writeFileSync(
    listPath,
    sequence.map((name) => `file '${path.join(clipsDir, name).replace(/\\/g, '/')}'`).join('\n'),
  )

  console.log('Concatenating final MP4…')
  await run(ffmpeg, [
    '-y',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    listPath,
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    outMp4,
  ])

  console.log('DONE ->', outMp4)
  console.log('Size MB', (fs.statSync(outMp4).size / (1024 * 1024)).toFixed(1))
}

;(async () => {
  try {
    await recordSites()
    await build()
  } catch (err) {
    console.error(err)
    process.exit(1)
  }
})()
