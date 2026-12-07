const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");
const out = "D:/roundone/Interviewer/demo-screenshots/video/assets-real";
fs.mkdirSync(out, { recursive: true });

const shots = [
  // Candidate — real public pages only
  ["https://www.jobround.ai/", "01-cand-home.png", 2200],
  ["https://www.jobround.ai/candidate/login", "02-cand-login.png", 1800],
  ["https://www.jobround.ai/candidate/register", "03-cand-register.png", 1800],
  ["https://www.jobround.ai/candidate/how-it-works", "04-cand-how.png", 2000],
  ["https://www.jobround.ai/pricing", "05-cand-pricing.png", 1800],
  ["https://www.jobround.ai/contact", "06-cand-contact.png", 1500],
  // Auth-gated routes show the real site auth UI (not fake mockups)
  ["https://www.jobround.ai/candidate/find", "07-cand-find-auth.png", 2000],
  ["https://www.jobround.ai/candidate/matches", "08-cand-matches-auth.png", 2000],
  ["https://www.jobround.ai/candidate/interviewers", "09-cand-browse-auth.png", 2000],
  ["https://www.jobround.ai/candidate/interviews", "10-cand-interviews-auth.png", 1800],
  ["https://www.jobround.ai/candidate/practice", "11-cand-practice-auth.png", 1800],
  ["https://www.jobround.ai/candidate/welcome", "12-cand-welcome-auth.png", 1800],
  // Interviewer — real public pages
  ["https://experts.jobround.ai/", "13-int-landing.png", 2200],
  ["https://experts.jobround.ai/interviewer/login", "14-int-login.png", 1800],
  ["https://experts.jobround.ai/interviewer/register", "15-int-register.png", 1800],
  ["https://experts.jobround.ai/interviewer/dashboard", "16-int-dashboard-auth.png", 2000],
  ["https://experts.jobround.ai/interviewer/bookings", "17-int-bookings-auth.png", 2000],
  ["https://experts.jobround.ai/interviewer/calendar", "18-int-calendar-auth.png", 1800],
  ["https://experts.jobround.ai/interviewer/profile", "19-int-profile-auth.png", 1800],
  ["https://experts.jobround.ai/interviewer/welcome", "20-int-welcome-auth.png", 1800],
  ["https://experts.jobround.ai/interviewer/setup", "21-int-setup-auth.png", 1800],
];

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  for (const [url, file, wait] of shots) {
    console.log(file, url);
    try {
      await page.goto(url, { waitUntil: "networkidle", timeout: 90000 });
      await page.waitForTimeout(wait);
      await page.screenshot({ path: path.join(out, file), fullPage: false });
    } catch (e) {
      console.error("FAIL", file, e.message);
    }
  }
  // Full-page home for richer hero
  await page.goto("https://www.jobround.ai/", { waitUntil: "networkidle", timeout: 90000 });
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(out, "01b-cand-home-full.png"), fullPage: true });
  await page.goto("https://experts.jobround.ai/", { waitUntil: "networkidle", timeout: 90000 });
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(out, "13b-int-landing-full.png"), fullPage: true });
  await browser.close();
  console.log("CAPTURE DONE", fs.readdirSync(out).length);
})();
