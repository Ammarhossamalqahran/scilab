import puppeteer from 'puppeteer-core';
const BASE = process.env.BASE || 'https://mijharak.amarhossam0000.workers.dev';
const launch = () => puppeteer.launch({ executablePath:'/usr/bin/google-chrome', headless:'new',
  args:['--no-sandbox','--disable-dev-shm-usage','--lang=ar','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const out = {};
for (const [route, tag] of [['/', 'home'], ['/specimen/kidney-cortex/', 'specimen']]) {
  const b = await launch();
  const p = await b.newPage();
  await p.setCacheEnabled(false);
  const cdp = await p.createCDPSession();
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  const sizes = new Map();
  cdp.on('Network.responseReceived', (e) => {
    const t = e.type; if (!['Script','Stylesheet','Document','Image','Font','Fetch','XHR'].includes(t)) return;
    sizes.set(e.requestId, { url: e.response.url, type: t, size: 0 });
  });
  cdp.on('Network.loadingFinished', (e) => { const r = sizes.get(e.requestId); if (r) r.size = e.encodedDataLength; });
  await p.setViewport({ width:390, height:844, deviceScaleFactor:2, isMobile:true, hasTouch:true });
  await p.evaluateOnNewDocument(() => { try { localStorage.setItem('scilab-welcome','skipped'); } catch {} });
  await p.goto(BASE + route, { waitUntil:'networkidle2', timeout:90000 });
  await new Promise(r=>setTimeout(r,2500));
  const rows = [...sizes.values()];
  const sum = (pred) => Math.round(rows.filter(pred).reduce((a,r)=>a+r.size,0)/1024);
  out[tag] = {
    totalKB: sum(()=>true),
    jsKB: sum(r=>r.type==='Script'),
    cssKB: sum(r=>r.type==='Stylesheet'),
    imgKB: sum(r=>r.type==='Image'),
    fontKB: sum(r=>r.type==='Font'),
    docKB: sum(r=>r.type==='Document'),
    biggest: rows.sort((a,b)=>b.size-a.size).slice(0,5).map(r=>`${Math.round(r.size/1024)}K ${r.url.split('/').pop().slice(0,34)}`),
  };
  await p.close();
  await b.close();
}
console.log(JSON.stringify(out,null,1));
