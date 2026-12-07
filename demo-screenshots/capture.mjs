const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");

const outRoot = "D:/roundone/Interviewer/demo-screenshots";
fs.mkdirSync(path.join(outRoot, "candidate"), { recursive: true });
fs.mkdirSync(path.join(outRoot, "interviewer"), { recursive: true });

const shots = [
  { url: "https://www.jobround.ai/", file: "candidate/01-home.png", wait: 2500 },
  { url: "https://www.jobround.ai/candidate/login", file: "candidate/02-login.png", wait: 2000 },
  { url: "https://www.jobround.ai/candidate/how-it-works", file: "candidate/03-how-it-works.png", wait: 2000 },
  { url: "https://www.jobround.ai/candidate/register", file: "candidate/04-register.png", wait: 2000 },
  { url: "https://experts.jobround.ai/", file: "interviewer/01-login.png", wait: 2500 },
  { url: "https://experts.jobround.ai/interviewer/register", file: "interviewer/02-register.png", wait: 2000 },
  { url: "https://experts.jobround.ai/interviewer/login", file: "interviewer/03-login-direct.png", wait: 2000 },
];

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  for (const shot of shots) {
    console.log("Capturing", shot.url);
    try {
      await page.goto(shot.url, { waitUntil: "networkidle", timeout: 60000 });
      await page.waitForTimeout(shot.wait);
      const full = path.join(outRoot, shot.file);
      await page.screenshot({ path: full, fullPage: false });
      console.log("Saved", full);
    } catch (e) {
      console.error("Failed", shot.url, e.message);
    }
  }
  await browser.close();
  console.log("DONE");
})();
