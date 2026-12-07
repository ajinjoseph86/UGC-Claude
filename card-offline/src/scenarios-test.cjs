// Many upload scenarios end to end: upload, save, then check what was saved is upright, tightly cropped and sane.
const {chromium}=require('playwright'); const S=__dirname+'/', D=process.env.PHOTOS||S+'real/';
const SC=[
  ['A baseline',            [14,7,8],       []],
  ['B straight+tilt upside',[71,81,9],      []],
  ['C tilted upside down',  [14,71,81],     []],
  ['D five photos',         [12,9,8,7,14],  []],
  ['E one upside-down',     [81],           []],
  ['F rotated std backs',   [9,81],         [101,111,61]],
  ['G five + backs',        [14,7,8,12,9],  [6,10]],
  ['H wrong card mixed in', [14,7,6],       []],
  ['I only upright tilts',  [7,8],          []],
];
(async()=>{const b=await chromium.launch(); let fails=0; let ref=null;
for(const [name,front,back] of SC){
 const p=await (await b.newContext({viewport:{width:1100,height:820}})).newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file:///home/user/UGC-Claude/card-offline/Card%20Viewer.html');
 const done=()=>p.waitForFunction(()=>!document.querySelector('.slot .busy'),null,{timeout:300000});
 await p.fill('#cname',name);
 await p.locator('.slots[data-side=front] .slot input').first().setInputFiles(front.map(i=>D+'u'+i+'.jpg')); await done();
 if(back.length){ await p.locator('.slots[data-side=back] .slot input').first().setInputFiles(back.map(i=>D+'u'+i+'.jpg')); await done(); }
 await p.click('#save'); await p.locator('#pageMine:not([hidden])').waitFor({timeout:180000});
 const r=await p.evaluate(async(ref)=>{
  const db=await new Promise(res=>{const q=indexedDB.open('card-viewer',1); q.onsuccess=()=>res(q.result);});
  const c=(await new Promise(res=>{const q=db.transaction('cards').objectStore('cards').getAll(); q.onsuccess=()=>res(q.result);}))[0];
  const img=async bl=>{const bm=await createImageBitmap(bl); const cv=document.createElement('canvas'); cv.width=bm.width; cv.height=bm.height; cv.getContext('2d').drawImage(bm,0,0); return cv;};
  const W=96,H=134;
  const edge=(src,sx,sy,sw,sh)=>{const t=document.createElement('canvas'); t.width=W; t.height=H; const x=t.getContext('2d'); x.drawImage(src,sx,sy,sw,sh,0,0,W,H);
    const d=x.getImageData(0,0,W,H).data, L=new Float32Array(W*H); for(let i=0;i<L.length;i++) L[i]=d[i*4]+d[i*4+1]+d[i*4+2];
    const B=new Float32Array(L.length); for(let y=0;y<H;y++) for(let xx=0;xx<W;xx++){ let s=0,n=0; for(let dy=-2;dy<=2;dy++) for(let dx=-2;dx<=2;dx++){const X=xx+dx,Y=y+dy; if(X>=0&&Y>=0&&X<W&&Y<H){s+=L[Y*W+X];n++;}} B[y*W+xx]=Math.abs(L[y*W+xx]-s/n);} return Array.from(B);};
  const corr=(A,Bv,rot)=>{const m=10; let sa=0,sb=0,n=0; const at=(x,y)=>rot?Bv[(H-1-y)*W+(W-1-x)]:Bv[y*W+x];
    for(let y=m;y<H-m;y++)for(let x=m;x<W-m;x++){sa+=A[y*W+x];sb+=at(x,y);n++;} sa/=n; sb/=n; let ab=0,aa=0,bb=0;
    for(let y=m;y<H-m;y++)for(let x=m;x<W-m;x++){const a=A[y*W+x]-sa,bq=at(x,y)-sb; ab+=a*bq; aa+=a*a; bb+=bq*bq;} return ab/Math.sqrt(aa*bb+1e-9);};
  const f=await img(c.front), fe=edge(f,0,0,f.width,f.height);
  const out={front:null,cells:[],dirs:(c.photoDirs||[]).length,standardBack:!c.back,frontEdge:fe,size:[f.width,f.height]};
  // white table left on the card: fraction of pale colourless pixels in the outer 2% frame
  const t=document.createElement('canvas'); t.width=200; t.height=279; const tx=t.getContext('2d'); tx.drawImage(f,0,0,200,279); const d=tx.getImageData(0,0,200,279).data;
  let pale=0,tot=0; for(let y=0;y<279;y++) for(let x=0;x<200;x++){ if(x>3&&x<196&&y>5&&y<273) continue; if((x<14||x>185)&&(y<14||y>264)) continue; const i=(y*200+x)*4, mx=Math.max(d[i],d[i+1],d[i+2]), mn=Math.min(d[i],d[i+1],d[i+2]); tot++; if(mn>150&&mx-mn<30) pale++; }
  out.pale=pale/tot;
  if(ref){ out.front={up:corr(ref,fe,false),down:corr(ref,fe,true)};
    if(c.photos){ const a=await img(c.photos), [cols,rows]=c.photoGrid, cw=a.width/cols, ch=a.height/rows;
      for(let k=0;k<out.dirs;k++){ const e=edge(a,(k%cols)*cw,Math.floor(k/cols)*ch,cw,ch); out.cells.push({up:corr(ref,e,false),down:corr(ref,e,true)}); } } }
  return out;},ref);
 if(!ref){ ref=r.frontEdge; r.front={up:1,down:0}; }
 const checks=[];
 checks.push(['no page errors',errs.length===0,errs.join('; ')]);
 checks.push(['front upright',r.front.up>r.front.down+0.1,`up ${r.front.up.toFixed(2)} down ${r.front.down.toFixed(2)}`]);
 checks.push(['front matches the card',r.front.up>0.35,r.front.up.toFixed(2)]);
 checks.push(['no white table on the edges',r.pale<0.12,(r.pale*100).toFixed(1)+'% pale']);
 r.cells.forEach((cl,k)=>checks.push([`swap photo ${k+1} upright`,cl.up>cl.down+0.1,`up ${cl.up.toFixed(2)} down ${cl.down.toFixed(2)}`]));
 if(name.startsWith('H')) checks.push(['back photo left out of the front',r.dirs<=1,r.dirs+' swap photos']);
 if(back.length) checks.push(['standard back recognised',r.standardBack,'']);
 for(const [k,ok,info] of checks){ if(!ok) fails++; console.log(`${ok?'PASS':'FAIL'} [${name}] ${k} ${info}`); }
 await p.context().close();
}
console.log(fails?`${fails} FAILED`:'ALL PASSED'); await b.close();})();
