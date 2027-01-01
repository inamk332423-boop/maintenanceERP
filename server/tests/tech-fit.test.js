'use strict';
/*
 * The technician and staff app fits every phone: 8 screen sizes (small phone to tablet, portrait and sideways), English and Arabic, every tab and a job.
 *   node server/tests/tech-fit.test.js
 * No server needed: it opens a copy of index.html with a one-line hook. Fails when the page scrolls sideways, a tab bar leaves the screen,
 * or something sticks out past the right edge.
 */
const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..', '..');
const VP = [[320, 568], [360, 640], [375, 667], [390, 844], [430, 932], [844, 390], [768, 1024], [1024, 768]];
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-fit-')), file = path.join(dir, 'index.html');
  const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), i = src.lastIndexOf('})();');
  fs.writeFileSync(file, src.slice(0, i) + 'window.__t=function(c){return eval(c)};\n' + src.slice(i));
  const b = await chromium.launch(); let bad = 0, n = 0;
  for (const lang of ['en', 'ar']) for (const [w, h] of VP) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 }), p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto('file://' + file); await p.fill('#lg-u', 'ahmed'); await p.fill('#lg-p', 'Tech@123'); await p.keyboard.press('Enter'); await p.waitForTimeout(600);
    if (lang === 'ar') await p.evaluate(() => window.__t("state.lang='ar';render();0"));
    for (const [tab, job] of [['home'], ['jobs'], ['alerts'], ['parts'], ['petty'], ['profile'], ['docs'], ['attend'], ['jobs', 'JS001']]) {
      await p.evaluate(([tab, job]) => window.__t("state.jobId=" + (job ? JSON.stringify(job) : 'null') + ";state.techTab=" + JSON.stringify(tab) + ";render();0"), [tab, job]); await p.waitForTimeout(120); n++;
      const r = await p.evaluate(() => {
        const ih = innerHeight, iw = innerWidth, out = [], ph = document.querySelector('.phone'), pr = ph.getBoundingClientRect();
        if (document.documentElement.scrollWidth > iw + 1) out.push('page scrolls sideways');
        if (pr.bottom > ih + 1) out.push('screen is taller than the window');
        const f = document.querySelector('.ph-foot'); if (f && f.getBoundingClientRect().bottom > ih + 1) out.push('tab bar off screen');
        ph.querySelectorAll('*').forEach(e => { if (e.closest('.tw,.nfov')) return; const r = e.getBoundingClientRect(); if (r.width && r.right > iw + 2 && getComputedStyle(e).position !== 'fixed') { let a = e.parentElement, sc = false; while (a && a !== ph) { const o = getComputedStyle(a).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden') { sc = true; break } a = a.parentElement } if (!sc && out.length < 3) out.push('sticks out: ' + e.tagName + '.' + String(e.className).slice(0, 24)) } });
        return out;
      });
      if (r.length) { bad++; console.log('FAILED ' + lang + ' ' + w + 'x' + h + ' ' + tab + (job ? ' job' : '') + ' ' + JSON.stringify(r)); }
    }
    if (errs.length) { bad++; console.log('FAILED page error ' + errs[0]); }
    await ctx.close();
  }
  await b.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log((bad ? 'FAILED ' + bad + ' of ' : 'ok     ') + n + ' screens checked (8 sizes x English and Arabic x 9 screens)');
  if (bad) { console.log('\n' + bad + ' FAILED'); process.exit(1); }
  console.log('\nALL PASSED');
})().catch(e => { console.error(e); process.exit(1); });
