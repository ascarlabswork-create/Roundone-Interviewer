const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");

const outRoot = "D:/roundone/Interviewer/demo-screenshots";
fs.mkdirSync(path.join(outRoot, "candidate"), { recursive: true });
fs.mkdirSync(path.join(outRoot, "interviewer"), { recursive: true });

async function shot(page, url, file, opts = {}) {
  const full = path.join(outRoot, file);
  console.log("Capturing", url, "->", file);
  try {
    await page.goto(url, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForTimeout(opts.wait ?? 1800);
    if (opts.scrollTo) {
      await page.evaluate((sel) => {
        const el = document.querySelector(sel);
        if (el) el.scrollIntoView({ block: "start" });
      }, opts.scrollTo);
      await page.waitForTimeout(800);
    }
    if (opts.fullPage) {
      await page.screenshot({ path: full, fullPage: true });
    } else {
      await page.screenshot({ path: full, fullPage: false });
    }
    console.log("Saved", full);
  } catch (e) {
    console.error("Failed", url, e.message);
  }
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  // Candidate public + marketing
  await shot(page, "https://www.jobround.ai/", "candidate/01-home.png");
  await shot(page, "https://www.jobround.ai/", "candidate/01b-home-full.png", { fullPage: true, wait: 2500 });
  await shot(page, "https://www.jobround.ai/candidate/login", "candidate/02-login.png");
  await shot(page, "https://www.jobround.ai/candidate/how-it-works", "candidate/03-how-it-works.png");
  await shot(page, "https://www.jobround.ai/candidate/how-it-works", "candidate/03b-how-it-works-full.png", { fullPage: true });
  await shot(page, "https://www.jobround.ai/candidate/register", "candidate/04-register.png");
  await shot(page, "https://www.jobround.ai/pricing", "candidate/05-pricing.png", { fullPage: true });
  await shot(page, "https://www.jobround.ai/contact", "candidate/06-contact.png", { fullPage: true });
  await shot(page, "https://www.jobround.ai/product-film", "candidate/07-product-film.png", { wait: 2500 });
  await shot(page, "https://www.jobround.ai/privacy", "candidate/08-privacy.png");
  await shot(page, "https://www.jobround.ai/terms", "candidate/09-terms.png");
  await shot(page, "https://www.jobround.ai/#features", "candidate/10-home-features.png", { wait: 2200 });
  await shot(page, "https://www.jobround.ai/#stories", "candidate/11-home-stories.png", { wait: 2200 });
  await shot(page, "https://www.jobround.ai/#demo", "candidate/12-home-demo.png", { wait: 2200 });

  // Auth-gated candidate URLs (expect login redirect — still useful to show gate)
  for (const [route, name] of [
    ["/candidate/find", "13-find-gate"],
    ["/candidate/matches", "14-matches-gate"],
    ["/candidate/interviewers", "15-interviewers-gate"],
    ["/candidate/interviews", "16-interviews-gate"],
    ["/candidate/practice", "17-practice-gate"],
    ["/candidate/practice/mock", "18-ai-practice-gate"],
    ["/candidate/preparation", "19-preparation-gate"],
    ["/candidate/resume-skills", "20-resume-skills-gate"],
    ["/candidate/profile", "21-profile-gate"],
    ["/candidate/resources", "22-resources-gate"],
  ]) {
    await shot(page, "https://www.jobround.ai" + route, "candidate/" + name + ".png");
  }

  // Interviewer public
  await shot(page, "https://experts.jobround.ai/", "interviewer/01-login.png", { wait: 2200 });
  await shot(page, "https://experts.jobround.ai/", "interviewer/01b-landing-full.png", { fullPage: true, wait: 2500 });
  await shot(page, "https://experts.jobround.ai/interviewer/register", "interviewer/02-register.png");
  await shot(page, "https://experts.jobround.ai/interviewer/login", "interviewer/03-login-direct.png");
  await shot(page, "https://experts.jobround.ai/interviewer/reset-password", "interviewer/04-reset-password.png");
  await shot(page, "https://experts.jobround.ai/admin/login", "interviewer/05-admin-login.png");

  // Interviewer legal if present
  for (const [route, name] of [
    ["/privacy", "06-privacy"],
    ["/terms", "07-terms"],
    ["/cookies", "08-cookies"],
  ]) {
    await shot(page, "https://experts.jobround.ai" + route, "interviewer/" + name + ".png");
  }

  // Auth-gated interviewer URLs
  for (const [route, name] of [
    ["/interviewer/dashboard", "10-dashboard-gate"],
    ["/interviewer/home", "11-home-gate"],
    ["/interviewer/bookings", "12-bookings-gate"],
    ["/interviewer/calendar", "13-calendar-gate"],
    ["/interviewer/services", "14-services-gate"],
    ["/interviewer/profile", "15-profile-gate"],
    ["/interviewer/earnings", "16-earnings-gate"],
    ["/interviewer/reviews", "17-reviews-gate"],
    ["/interviewer/notifications", "18-notifications-gate"],
    ["/interviewer/verification", "19-verification-gate"],
    ["/interviewer/settings", "20-settings-gate"],
    ["/interviewer/welcome", "21-welcome-gate"],
    ["/interviewer/setup", "22-setup-gate"],
  ]) {
    await shot(page, "https://experts.jobround.ai" + route, "interviewer/" + name + ".png");
  }

  await browser.close();
  console.log("DONE");
})();
