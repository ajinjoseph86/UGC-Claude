// Fault-injection test for the offline viewer: opens saved cards under simulated graphics failures (needs Playwright and test photos/video in the script's folder).
const {chromium}=require('playwright'); const S=__dirname+'/', D=S+'real/', fs=require('fs');
const URL='file:///home/user/UGC-Claude/card-offline/Card%20Viewer.html';
const glArgs={swiftshader:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'],
  angle:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']};
const faults={
  normal:'',
  linkOnce:`(()=>{let n=1;const g=WebGL2RenderingContext.prototype.getProgramParameter;WebGL2RenderingContext.prototype.getProgramParameter=function(p,k){if(k===this.LINK_STATUS&&n>0){n--;return false}return g.call(this,p,k)}})()`,
  linkAlways:`(()=>{const g=WebGL2RenderingContext.prototype.getProgramParameter;WebGL2RenderingContext.prototype.getProgramParameter=function(p,k){if(k===this.LINK_STATUS)return false;return g.call(this,p,k)}})()`,
  drawThrows:`(()=>{let n=4;const g=WebGL2RenderingContext.prototype.drawElements;WebGL2RenderingContext.prototype.drawElements=function(...a){if(n>0){n--;throw new Error('simulated driver error')}return g.apply(this,a)};const h=WebGL2RenderingContext.prototype.drawArrays;WebGL2RenderingContext.prototype.drawArrays=function(...a){if(n>0){n--;throw new Error('simulated driver error')}return h.apply(this,a)}})()`,
  noWebGL:`(()=>{const g=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,...a){if(/webgl/.test(t))return null;return g.call(this,t,...a)}})()`,
};
const expect={normal:'card',linkOnce:'card',drawThrows:'card',linkAlways:'msg',noWebGL:'msg'};
(async()=>{
 const dir=S+'robust-profile'; if(!process.env.KEEP) fs.rmSync(dir,{recursive:true,force:true});
 let fail=0;
 for(const [gname,args] of Object.entries(glArgs)){
  const ctx=await chromium.launchPersistentContext(dir,{args,viewport:{width:900,height:800}});
  let p=await ctx.newPage();
  if(gname==='swiftshader'&&!process.env.KEEP){   // make the test cards once: photo+video, and 3 angled photos
   await p.goto(URL); const done=()=>p.waitForFunction(()=>!document.querySelector('.slot .busy'),null,{timeout:300000});
   await p.fill('#cname','Video card');
   await p.locator('.slots[data-side=front] .slot input').first().setInputFiles(D+'u14.jpg'); await done();
   await p.locator('.slots[data-side=front] .slot.vid input').setInputFiles(S+'realvid/geed.mp4'); await done();
   await p.click('#save'); await p.locator('#pageMine:not([hidden])').waitFor({timeout:120000});
   await p.goto(URL);
   await p.fill('#cname','Photos card');
   await p.locator('.alt[data-side=front]').click();
   await p.locator('.slots[data-side=front] .slot input').first().setInputFiles([7,8,9].map(i=>D+'u'+i+'.jpg')); await done();
   await p.click('#save'); await p.locator('#pageMine:not([hidden])').waitFor({timeout:120000});
   await p.close();
  }
  for(const [fname,inj] of Object.entries(faults)) for(const ti of [0,1]){
   p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
   if(inj) await p.addInitScript(inj);
   await p.goto(URL); await p.click('#tabMine'); await p.locator('.tile').nth(ti).click(); await p.waitForTimeout(3500);
   const name=await p.locator('#name').textContent(), msg=await p.locator('#msg').textContent(), meta=await p.locator('#meta').textContent();
   const png=S+`rb-${gname}-${fname}-${ti}.png`; await p.screenshot({path:png});
   const {execSync}=require('child_process');
   const lum=+execSync(`python3 -c "from PIL import Image,ImageStat;im=Image.open('${png}').convert('L').crop((330,200,570,560));print(ImageStat.Stat(im).stddev[0])"`).toString();
   const shows = lum>20 ? 'card' : (msg.trim()? 'msg':'BLANK');
   const ok = !!name && (expect[fname]==='msg' ? msg.trim().length>0 : shows==='card');
   if(!ok) fail++;
   console.log(ok?'PASS':'FAIL',gname,fname,name,'->',shows,'| msg:',msg,'| meta:',meta, errs.length?'| errs '+errs.join(';'):'');
   await p.close();
  }
  await ctx.close();
 }
 console.log(fail?fail+' FAILED':'ALL PASSED'); process.exit(fail?1:0);
})();
