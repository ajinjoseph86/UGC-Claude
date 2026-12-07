const {chromium}=require('playwright'); const S=process.env.OUT||__dirname+'/', D=process.env.PHOTOS||__dirname+'/real/';
(async()=>{const b=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const errs=[];
for(const [vw,vh,tag] of [[1280,860,'desk'],[390,844,'phone']]){
const ctx=await b.newContext({viewport:{width:vw,height:vh},deviceScaleFactor:1}); const p=await ctx.newPage(); p.on('pageerror',e=>errs.push(e.message));
await p.goto('file:///home/user/UGC-Claude/card-offline/Card%20Viewer.html');
await p.screenshot({path:S+`d-${tag}-add0.png`,fullPage:tag==='phone'});
await p.fill('#cname','Ultraman Geed');
await p.locator('.slots[data-side=front] .slot input').first().setInputFiles([14,7].map(i=>D+'u'+i+'.jpg'));
await p.waitForFunction(()=>!document.querySelector('.slot .busy'),null,{timeout:120000}); await p.waitForTimeout(1500);
await p.mouse.move(5,5); await p.screenshot({path:S+`d-${tag}-add1.png`,fullPage:tag==='phone'});
await p.locator('.slots[data-side=front] .slot input').first().setInputFiles([D+'u8.jpg']);
await p.waitForFunction(()=>!document.querySelector('.slot .busy'),null,{timeout:120000});
await p.click('#save'); await p.locator('#pageMine:not([hidden])').waitFor({timeout:120000}); await p.waitForTimeout(500);
await p.screenshot({path:S+`d-${tag}-mine.png`});
await p.locator('.tile').first().click(); await p.waitForFunction(()=>document.body.dataset.ready==='1'); await p.waitForTimeout(1500);
await p.screenshot({path:S+`d-${tag}-view.png`});
console.log(tag,'no sideways scroll:',await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
await ctx.close();}
console.log('errors',errs); await b.close();})();
