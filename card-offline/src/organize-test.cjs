// Test for organizing cards in the offline viewer (folders, sort, search, drag to reorder, select/move/delete, rename).
const {chromium}=require('playwright'); const S=__dirname+'/', D=S+'real/';
const URL='file:///home/user/UGC-Claude/card-offline/Card%20Viewer.html';
let fail=0; const ok=(c,m)=>{console.log(c?'PASS':'FAIL',m); if(!c) fail++;};
(async()=>{
 const ctx=await chromium.launchPersistentContext(S+'org-profile',{args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'],viewport:{width:1000,height:900}});
 const p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('dialog',d=>d.accept(p.__ans||''));
 const ans=v=>{p.__ans=v;};
 await p.goto(URL);
 const done=()=>p.waitForFunction(()=>!document.querySelector('.slot .busy'),null,{timeout:300000});
 // upload a third card straight into a new folder
 await p.fill('#cname','Zeta card'); await p.fill('#cfolder','Rares');
 await p.locator('.slots[data-side=front] .slot input').first().setInputFiles(D+'u12.jpg'); await done();
 await p.click('#save'); await p.locator('#pageMine:not([hidden])').waitFor({timeout:120000});
 const names=()=>p.$$eval('#grid .tile .nm',e=>e.map(x=>x.textContent));
 ok((await names())[0]==='Zeta card','new card shows first: '+(await names()));
 ok(await p.locator('#folders button',{hasText:'Rares'}).count()===1,'folder chip from upload');
 await p.locator('#folders button',{hasText:'Rares'}).click(); ok(JSON.stringify(await names())==='["Zeta card"]','folder filter');
 await p.locator('#folders button',{hasText:'All'}).click();
 // sort
 await p.selectOption('#sort','az'); ok(JSON.stringify(await names())==='["Photos card","Video card","Zeta card"]','sort A–Z');
 await p.selectOption('#sort','mine');
 // search
 await p.fill('#q','vid'); ok(JSON.stringify(await names())==='["Video card"]','search'); await p.fill('#q','');
 // organize: drag Zeta (first) after the last card
 await p.click('#orgBtn'); ok(!(await p.locator('#orgBar').isHidden()),'organize bar shows');
 const before=await names();
 const a=await p.locator('#grid .tile').nth(0).boundingBox(), b=await p.locator('#grid .tile').nth(2).boundingBox();
 await p.mouse.move(a.x+a.width/2,a.y+a.height/2); await p.mouse.down(); await p.mouse.move(a.x+a.width/2+20,a.y+a.height/2,{steps:3});
 await p.mouse.move(b.x+b.width*0.8,b.y+b.height/2,{steps:10}); await p.mouse.up(); await p.waitForTimeout(400);
 const after=await names(); ok(after[2]==='Zeta card' && after.length===3,'drag reorder: '+before+' -> '+after);
 await p.reload(); await p.click('#tabMine'); ok(JSON.stringify(await names())===JSON.stringify(after),'order kept after reload');
 // select two and move to a new folder
 await p.click('#orgBtn');
 await p.locator('#grid .tile').nth(0).click(); await p.locator('#grid .tile').nth(1).click();
 ok((await p.textContent('#selN'))==='2 selected','select 2');
 ans('Ultras'); await p.selectOption('#moveTo','new'); await p.waitForTimeout(300);
 await p.locator('#folders button',{hasText:'Ultras'}).click(); ok((await names()).length===2,'moved 2 into new folder');
 // drag a card onto a folder chip
 await p.locator('#folders button',{hasText:'All'}).click();
 const z=await p.locator('#grid .tile',{hasText:'Zeta card'}).boundingBox(), chip=await p.locator('#folders button',{hasText:'Ultras'}).boundingBox();
 await p.mouse.move(z.x+z.width/2,z.y+z.height/2); await p.mouse.down(); await p.mouse.move(z.x+z.width/2+20,z.y+40,{steps:3});
 await p.mouse.move(chip.x+chip.width/2,chip.y+chip.height/2,{steps:10}); await p.mouse.up(); await p.waitForTimeout(400);
 await p.locator('#folders button',{hasText:'Ultras'}).click(); ok((await names()).length===3,'drop onto folder chip');
 // rename folder, remove folder
 ans('Ultraman'); await p.click('#renFld'); await p.waitForTimeout(300);
 ok(await p.locator('#folders button',{hasText:'Ultraman'}).count()===1,'rename folder');
 await p.click('#delFld'); await p.waitForTimeout(300); ok(await p.locator('#folders button',{hasText:'Ultraman'}).count()===0 && (await names()).length===3,'remove folder keeps cards');
 await p.click('#orgBtn');
 // viewer: rename + folder
 await p.locator('#grid .tile',{hasText:'Video card'}).click(); await p.waitForFunction(()=>document.body.dataset.ready==='1');
 ans('Geed Galaxy'); await p.click('#ren'); await p.waitForTimeout(300); ok((await p.textContent('#name'))==='Geed Galaxy','rename in viewer');
 ans('Favourites'); await p.selectOption('#vFolder','new'); await p.waitForTimeout(300);
 await p.click('#close'); ok(await p.locator('#folders button',{hasText:'Favourites'}).count()===1 && (await names()).includes('Geed Galaxy'),'folder from viewer');
 // multi-delete
 await p.click('#orgBtn'); await p.locator('#grid .tile',{hasText:'Zeta card'}).click(); await p.click('#delSel'); await p.waitForTimeout(400);
 ok((await names()).length===2,'delete selected');
 // phone width: no sideways scroll
 await p.setViewportSize({width:375,height:800}); await p.waitForTimeout(300);
 ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'phone: no sideways scroll');
 await p.screenshot({path:S+'org-phone.png'}); await p.setViewportSize({width:1000,height:900}); await p.screenshot({path:S+'org-desk.png'});
 ok(!errs.length,'no page errors '+errs);
 await ctx.close(); console.log(fail?fail+' FAILED':'ALL PASSED'); process.exit(fail?1:0);
})();
