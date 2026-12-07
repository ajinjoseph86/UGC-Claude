const {chromium}=require('playwright'); const fs=require('fs'); const D=(process.env.PHOTOS||__dirname+'/real/');
(async()=>{const b=await chromium.launch(); const p=await b.newPage(); await p.goto('http://localhost:8788/404.html');
const outs=[];
for(const i of [6,7,8,9,10,11,12,14]){ const b64=fs.readFileSync(D+'u'+i+'.jpg').toString('base64');
 const r=await p.evaluate(async ([b64,i])=>{const m=await import('/js/process.js?'+Date.now()); const bl=await (await fetch('data:image/jpeg;base64,'+b64)).blob();
   const ph=await m.loadPhoto(new File([bl],'x.jpg',{type:'image/jpeg'}));
   const raw=m.findCard(ph,{trim:false}), fc=m.findCard(ph);
   const mv=raw.corners&&fc.corners?Math.max(...raw.corners.map((q,k)=>Math.hypot(q[0]-fc.corners[k][0],q[1]-fc.corners[k][1]))):0;
   // loosen: push each side out by a different amount, then trim
   const c=fc.corners, cx=c.reduce((a,q)=>a+q[0],0)/4, cy=c.reduce((a,q)=>a+q[1],0)/4;
   const lo=c.map((q,k)=>[q[0]+(q[0]-cx)*[0.05,0.02,0.06,0.03][k], q[1]+(q[1]-cy)*[0.04,0.07,0.02,0.05][k]]);
   const tr=m.trimTable(ph,lo,true);
   const err=c2=>Math.max(...c2.map((q,k)=>Math.hypot(q[0]-c[k][0],q[1]-c[k][1])));
   const per=tr.map((q,k)=>Math.round(Math.hypot(q[0]-c[k][0],q[1]-c[k][1]))); const t1=m.trimTable(ph,lo,true); return {per,knownBack:!!fc.knownBack,moved:Math.round(mv),looseErr:Math.round(err(lo)),trimErr:Math.round(err(tr)),
     a:m.warp(ph,lo,200,279).toDataURL('image/jpeg',0.8), b:m.warp(ph,tr,200,279).toDataURL('image/jpeg',0.8), c:m.warp(ph,fc.corners,200,279).toDataURL('image/jpeg',0.8)};},[b64,i]);
 console.log(i,r.per.join(" "),JSON.stringify({kb:r.knownBack,moved:r.moved,loose:r.looseErr,trim:r.trimErr}));
 for(const k of 'abc') fs.writeFileSync(__dirname+`/tr${i}${k}.jpg`,Buffer.from(r[k].split(',')[1],'base64'));}
await b.close();})();
