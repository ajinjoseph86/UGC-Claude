// My cards test: folders, sort, search, drag to rearrange (mouse and touch), menus, selection, dialogs, viewer actions.
const {chromium}=require('playwright'); const S=__dirname+'/', D=S+'real/';
const URL='file:///home/user/UGC-Claude/card-offline/Card%20Viewer.html';
let fail=0; const ok=(c,m)=>{console.log(c?'PASS':'FAIL',m); if(!c) fail++;};
(async()=>{
 const fs=require('fs'); fs.rmSync(S+'org2-profile',{recursive:true,force:true}); fs.cpSync(S+'robust-profile',S+'org2-profile',{recursive:true});
 const ctx=await chromium.launchPersistentContext(S+'org2-profile',{args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'],viewport:{width:1000,height:900}});
 const p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
 const answer=async(v)=>{ await p.locator('#ask[open]').waitFor(); if(v!==undefined) await p.fill('#askI',v); await p.click('#askOk'); await p.waitForTimeout(250); };
 const cancel=async()=>{ await p.locator('#ask[open]').waitFor(); await p.click('#askNo'); await p.waitForTimeout(200); };
 const names=()=>p.$$eval('#grid .tile .nm',e=>e.map(x=>x.textContent));
 const chip=t=>p.locator('#folders button',{hasText:t});
 const menu=async(name,item)=>{ const t=p.locator('#grid .tile',{hasText:name}); await t.hover(); await t.locator('.dots').click(); await p.locator('#pop button',{hasText:item}).click(); await p.waitForTimeout(300); };
 let ghostShape=null;
 const drag=async(from,to,frac=0.8)=>{ const a=await from.boundingBox(), b=await to.boundingBox();
   await p.mouse.move(a.x+a.width/2,a.y+a.height/2); await p.mouse.down(); await p.mouse.move(a.x+a.width/2+15,a.y+a.height/2,{steps:3});
   await p.mouse.move(b.x+b.width*frac,b.y+b.height/2,{steps:12});
   ghostShape=await p.$eval('.ghost',g=>{const r=g.getBoundingClientRect(); return g.offsetHeight/g.offsetWidth;}).catch(()=>null);
   await p.mouse.up(); await p.waitForTimeout(400); };
 await p.goto(URL);
 ok((await p.textContent('#tabAdd'))==='Add card' && (await p.textContent('#save'))==='Upload','tab says "Add card", button says "Upload"');
 ok(await p.locator('.slot.vid, .alt').count()===0,'no video option');
 ok(await p.locator('.slots[data-side=front] .slot').count()===5 && await p.locator('.slots[data-side=back] .slot').count()===3,'5 photo slots on the front, 3 on the back');
 // add a card into a new folder
 const done=()=>p.waitForFunction(()=>!document.querySelector('.slot .busy'),null,{timeout:300000});
 ok(await p.locator('#cfolder').count()===0,'no folder box on the add page');
 await p.fill('#cname','Zeta card');
 await p.locator('.slots[data-side=front] .slot input').first().setInputFiles(D+'u12.jpg'); await done();
 await p.click('#save'); await p.locator('#pageMine:not([hidden])').waitFor({timeout:120000});
 ok((await names())[0]==='Zeta card','new card first: '+(await names()));
 await menu('Zeta card','New folder'); await answer('Rares'); ok(await chip('Rares').count()===1,'menu: new folder');
 await chip('Rares').click(); ok(JSON.stringify(await names())==='["Zeta card"]','folder filter');
 await chip('All').click();
 await p.selectOption('#sort','az'); ok(JSON.stringify(await names())==='["Photos card","Video card","Zeta card"]','sort A–Z');
 ok((await p.textContent('#hint2')).includes('My order'),'hint explains how to rearrange when sorted');
 await p.selectOption('#sort','mine');
 await p.fill('#q','vid'); ok(JSON.stringify(await names())==='["Video card"]','search');
 await p.fill('#q','zzz'); ok((await p.textContent('#empty')).includes('No matches'),'no-match message'); await p.fill('#q','');
 // mouse drag: first card to the end
 await drag(p.locator('#grid .tile').nth(0),p.locator('#grid .tile').nth(2));
 ok((await names())[2]==='Zeta card','mouse drag rearranges: '+(await names()));
 ok(await p.locator('#viewer').isHidden(),'dragging does not open the card');
 await p.reload(); await p.click('#tabMine'); ok((await names())[2]==='Zeta card','order kept after reload');
 // menu: move earlier / to start
 await menu('Zeta card','Move earlier'); ok((await names())[1]==='Zeta card','menu: move earlier');
 await menu('Zeta card','Move to start'); ok((await names())[0]==='Zeta card','menu: move to start');
 // menu: rename (cancel, then OK)
 await menu('Zeta card','Rename'); await cancel(); ok((await names())[0]==='Zeta card','rename cancelled');
 await menu('Zeta card','Rename'); await answer('Zeta Prime'); ok((await names())[0]==='Zeta Prime','menu: rename');
 // menu: move to new folder
 await menu('Video card','New folder'); await answer('Ultras'); ok(await chip('Ultras').count()===1,'menu: move to new folder');
 // selection: tick two, bar shows, move via bar
 await p.locator('#grid .tile',{hasText:'Photos card'}).hover(); await p.locator('#grid .tile',{hasText:'Photos card'}).locator('.ck').click();
 ok(!(await p.locator('#selbar').isHidden()) && (await p.textContent('#selN'))==='1 selected','select with ✓ shows the bar');
 await p.locator('#grid .tile',{hasText:'Zeta Prime'}).click(); ok((await p.textContent('#selN'))==='2 selected','while selecting, clicking a card selects it');
 ok(await p.locator('#viewer').isHidden(),'…and does not open it');
 await p.selectOption('#moveTo','f:Ultras'); await p.waitForTimeout(300);
 await chip('Ultras').click(); ok((await names()).length===3,'bar: move to folder'); await chip('All').click();
 ok(await p.locator('#selbar').isHidden(),'selection cleared after moving');
 await p.click('#grid .tile >> nth=0 >> .ck',{force:true}); await p.click('#selAll'); ok((await p.textContent('#selN'))==='3 selected','select all');
 await p.keyboard.press('Escape'); await p.waitForTimeout(200); ok(await p.locator('#selbar').isHidden(),'Escape clears selection');
 // folder menu: rename then remove
 await chip('Ultras').click(); await chip('Ultras').locator('.more').click(); await p.locator('#pop button',{hasText:'Rename folder'}).click(); await answer('Ultraman');
 ok(await chip('Ultraman').count()===1 && (await names()).length===3,'folder rename');
 // drag 2 selected cards onto another folder chip
 await chip('All').click(); await p.locator('#folders .newf').click(); await answer('Favourites'); await chip('All').click();
 await p.click('#grid .tile >> nth=0 >> .ck',{force:true}); await p.click('#grid .tile >> nth=1 >> .ck',{force:true});
 await drag(p.locator('#grid .tile').nth(0), chip('Favourites'), 0.5);
 ok(ghostShape&&Math.abs(ghostShape-88/63)<0.03,'drag preview keeps the card shape ('+(ghostShape&&ghostShape.toFixed(3))+', card is '+(88/63).toFixed(3)+')');
 await chip('Favourites').click(); ok((await names()).length===2,'drag selected cards onto a folder'); await chip('All').click();
 await chip('Ultraman').click(); await chip('Ultraman').locator('.more').click(); await p.locator('#pop button',{hasText:'Remove folder'}).click(); await answer();
 ok(await chip('Ultraman').count()===0 && (await chip('All').textContent()).includes('3'),'remove folder keeps cards');
 // viewer: rename, folder, delete with dialog
 await p.locator('#grid .tile',{hasText:'Video card'}).click(); await p.waitForFunction(()=>document.body.dataset.ready==='1');
 await p.click('#ren'); await answer('Geed Galaxy'); ok((await p.textContent('#name'))==='Geed Galaxy','viewer rename');
 await p.selectOption('#vFolder','new'); await answer('Showcase');
 await p.click('#close'); ok(await chip('Showcase').count()===1 && (await names()).includes('Geed Galaxy'),'viewer: folder');
 // delete from menu (cancel, then confirm)
 await menu('Zeta Prime','Delete'); await cancel(); ok((await names()).includes('Zeta Prime'),'delete cancelled');
 await menu('Zeta Prime','Delete'); await answer(); ok(!(await names()).includes('Zeta Prime'),'delete confirmed');
 await chip('Showcase').click(); await p.locator('#grid .tile').first().locator('.dots').click({force:true}); await p.locator('#pop button',{hasText:'No folder'}).click();
 ok((await p.textContent('#empty')).includes('empty'),'empty-folder message');
 ok(!errs.length,'no page errors '+errs);
 await ctx.close();

 // touch phone: press-and-hold drags, a quick swipe scrolls instead
 const ctx2=await chromium.launchPersistentContext(S+'org2-profile',{args:['--use-angle=swiftshader','--enable-unsafe-swiftshader'],viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 const q=await ctx2.newPage(); const errs2=[]; q.on('pageerror',e=>errs2.push(e.message)); await q.goto(URL); await q.click('#tabMine');
 const cdp=await ctx2.newCDPSession(q);
 const touch=async(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});
 const nm=()=>q.$$eval('#grid .tile .nm',e=>e.map(x=>x.textContent));
 const before=await nm(); const a=await q.locator('#grid .tile').nth(0).boundingBox(), b=await q.locator('#grid .tile').nth(1).boundingBox();
 // swipe (no hold): must not rearrange
 await touch('touchStart',a.x+40,a.y+60); for(let i=1;i<=6;i++){ await touch('touchMove',a.x+40+i*20,a.y+60); } await touch('touchEnd'); await q.waitForTimeout(300);
 ok(JSON.stringify(await nm())===JSON.stringify(before),'touch: quick swipe does not drag');
 // hold then drag past the second card
 await touch('touchStart',a.x+40,a.y+60); await q.waitForTimeout(550);
 for(let i=1;i<=10;i++){ await touch('touchMove',a.x+40+(b.x+b.width*0.8-a.x-40)*i/10,a.y+60+(b.y+b.height/2-a.y-60)*i/10); await q.waitForTimeout(16); }
 await touch('touchEnd'); await q.waitForTimeout(500);
 const after=await nm(); ok(after[1]===before[0],'touch: press-and-hold drag rearranges: '+before+' -> '+after);
 ok(await q.locator('#viewer').isHidden(),'touch drag does not open the card');
 await q.locator('#grid .tile').nth(0).tap(); await q.waitForTimeout(500); ok(!(await q.locator('#viewer').isHidden()),'touch: tap opens the card'); await q.click('#close');
 ok(await q.locator('#grid .tile .ck').first().evaluate(e=>getComputedStyle(e).opacity==='1'),'touch: ✓ and ⋯ always visible');
 ok(await q.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'phone: no sideways scroll');
 await q.screenshot({path:S+'org2-phone.png'});
 ok(!errs2.length,'no page errors on phone '+errs2);
 await ctx2.close(); console.log(fail?fail+' FAILED':'ALL PASSED'); process.exit(fail?1:0);
})();
