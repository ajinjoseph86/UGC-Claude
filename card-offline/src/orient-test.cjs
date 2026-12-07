// Visual check: back photos fed in upside down come out upright (screenshots ob0-3.png next to the script).
const {chromium}=require('playwright'); const S=__dirname+'/', D=S+'real/';
(async()=>{const b=await chromium.launch(); let k=0;
for(const set of [[6,10,11],[61,10,111],[6,101,111],[111,61,101]]){
 const p=await b.newPage({viewport:{width:1000,height:800}});
 await p.goto('file:///home/user/UGC-Claude/card-offline/Card%20Viewer.html');
 await p.locator('.slots[data-side=back] .slot input').first().setInputFiles(set.map(i=>D+'u'+i+'.jpg'));
 await p.waitForFunction(()=>!document.querySelector('.slot .busy'),null,{timeout:120000}); await p.waitForTimeout(2500);
 await p.locator('.slots[data-side=back]').screenshot({path:S+`ob${k++}.png`}); await p.close(); }
await b.close();})();
