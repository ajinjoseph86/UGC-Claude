// Card photo processing, all in the browser: find the card in a photo, straighten it,
// and build the gloss map for a card back. No libraries, no uploads.
export const TW = 900, TH = 1257;      // straightened card size
export const THW = 240, THH = 335;     // thumbnail size

export function toBlob(canvas, q = 0.88) {
  return new Promise((res, rej) => canvas.toBlob(b => b ? res(b) : rej(new Error('Could not encode image')), 'image/jpeg', q));
}
export function scaled(canvas, w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(canvas, 0, 0, w, h); return c;
}

export async function loadPhoto(file){
  const url=URL.createObjectURL(file);
  try{
    const img=await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=()=>rej(new Error('Could not read that image.'));i.src=url;});
    const sc=Math.min(1,2600/Math.max(img.naturalWidth,img.naturalHeight));
    const c=document.createElement('canvas'); c.width=Math.round(img.naturalWidth*sc); c.height=Math.round(img.naturalHeight*sc);
    c.getContext('2d').drawImage(img,0,0,c.width,c.height);
    return c;
  } finally { URL.revokeObjectURL(url); }
}

// Find the card by its edges: a card has four long, straight, crisp sides.
// 1) edge strength + direction (from brightness and colour), 2) vote for straight lines,
// 3) try sets of 4 lines that make a rectangle with card proportions (63:88) and are
//    backed by real edges all along; prefer the outermost one (the card's outer border),
// 4) snap each side to the exact edge on a sharper copy of the photo.
function grads(src,S){
  const sc=S/Math.max(src.width,src.height), w=Math.max(8,Math.round(src.width*sc)), h=Math.max(8,Math.round(src.height*sc));
  const c=document.createElement('canvas'); c.width=w; c.height=h;
  const g=c.getContext('2d',{willReadFrequently:true}); g.drawImage(src,0,0,w,h);
  const d=g.getImageData(0,0,w,h).data, N=w*h;
  const ch=[new Float32Array(N),new Float32Array(N),new Float32Array(N)];
  for(let i=0;i<N;i++){const r=d[i*4],gg=d[i*4+1],b=d[i*4+2],s=r+gg+b+1; ch[0][i]=(r+gg+b)/3; ch[1][i]=r/s*600; ch[2][i]=gg/s*600;}
  const gx=new Float32Array(N), gy=new Float32Array(N), mag=new Float32Array(N), L=ch[0];
  for(const c0 of ch){ const c1=blur1(c0,w,h);
    for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x;
      const X=(c1[i-w+1]+2*c1[i+1]+c1[i+w+1])-(c1[i-w-1]+2*c1[i-1]+c1[i+w-1]);
      const Y=(c1[i+w-1]+2*c1[i+w]+c1[i+w+1])-(c1[i-w-1]+2*c1[i-w]+c1[i-w+1]);
      const m=X*X+Y*Y; if(m>mag[i]){mag[i]=m;gx[i]=X;gy[i]=Y;}}}
  for(let i=0;i<N;i++) mag[i]=Math.sqrt(mag[i]);
  return {w,h,sc,gx,gy,mag,L:blur1(L,w,h)};
}
function blur1(a,w,h){ // two passes of 3x3 box ~ small gaussian
  let s=a, t=new Float32Array(a.length);
  for(let p=0;p<2;p++){ const o=new Float32Array(a.length);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;t[i]=(s[i-(x>0)]+s[i]+s[i+(x<w-1)])/3;}
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;o[i]=(t[i-(y>0?w:0)]+t[i]+t[i+(y<h-1?w:0)])/3;}
    s=o; }
  return s;
}
let lastScore=0, lastSupport=0, plainBg=false;
// relaxed=true also accepts a card shot at an angle (squashed, trapezoid outline)
export function detectCorners(src,relaxed=false){
  const G=grads(src,480), {w,h,gx,gy,mag}=G, N=w*h;
  const sorted=Float32Array.from(mag).sort(), thr=sorted[Math.floor(N*0.9)]||1;
  // Hough with gradient-direction voting
  const NT=180, diag=Math.ceil(Math.hypot(w,h))+1, RW=2*diag;
  const acc=new Float32Array(NT*RW);
  const cosT=new Float32Array(NT), sinT=new Float32Array(NT);
  for(let t=0;t<NT;t++){cosT[t]=Math.cos(t*Math.PI/NT);sinT[t]=Math.sin(t*Math.PI/NT);}
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x; if(mag[i]<=thr) continue;
    let a=Math.atan2(gy[i],gx[i]); if(a<0)a+=Math.PI; if(a>=Math.PI)a-=Math.PI;
    const t0=Math.round(a/Math.PI*NT);
    for(let dt=-2;dt<=2;dt++){const t=((t0+dt)%NT+NT)%NT; const r=Math.round(x*cosT[t]+y*sinT[t])+diag; acc[t*RW+r]+=mag[i];}}
  const A2=new Float32Array(acc.length);
  for(let t=0;t<NT;t++)for(let r=1;r<RW-1;r++){let s=0;for(let dt=-1;dt<=1;dt++){const tt=(t+dt+NT)%NT;s+=acc[tt*RW+r-1]+2*acc[tt*RW+r]+acc[tt*RW+r+1];}A2[t*RW+r]=s;}
  const peaks=[];
  for(let k=0;k<40;k++){let bi=-1,bv=0;for(let i=0;i<A2.length;i++)if(A2[i]>bv){bv=A2[i];bi=i;}
    if(bi<0) break; const t=Math.floor(bi/RW), r=bi%RW; peaks.push({t:t*Math.PI/NT,r:r-diag});
    for(let dt=-4;dt<=4;dt++){const tt=t+dt; const wrapT=((tt%NT)+NT)%NT; const rr0= (tt<0||tt>=NT) ? RW-r : r;
      for(let dr=-2;dr<=2;dr++){const q=rr0+dr; if(q>=0&&q<RW) A2[wrapT*RW+q]=0;}}}
  // dilated edge map for support checks
  const E=new Uint8Array(N); for(let i=0;i<N;i++) E[i]=mag[i]>thr*0.6?1:0;
  const ED=new Uint8Array(N); for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){let v=0;for(let dy=-1;dy<=1&&!v;dy++)for(let dx=-1;dx<=1;dx++)if(E[(y+dy)*w+x+dx]){v=1;break;}ED[y*w+x]=v;}
  const inter=(p,q)=>{const a=Math.cos(p.t),b=Math.sin(p.t),c=Math.cos(q.t),d=Math.sin(q.t),det=a*d-b*c; if(Math.abs(det)<1e-3)return null;
    return [(p.r*d-b*q.r)/det,(a*q.r-p.r*c)/det];};
  const support=(p,q)=>{const n=Math.max(5,Math.round(Math.hypot(q[0]-p[0],q[1]-p[1]))); let ok=0,tot=0;
    for(let k=0;k<n;k++){const f=0.05+0.9*k/(n-1), x=Math.round(p[0]+(q[0]-p[0])*f), y=Math.round(p[1]+(q[1]-p[1])*f); tot++;
      if(x>=0&&y>=0&&x<w&&y<h&&ED[y*w+x]) ok++;} return ok/tot;};
  const par=(p,q)=>Math.abs(Math.sin(p.t-q.t))<(relaxed?0.36:0.17);
  const cands=[];
  for(let i=0;i<peaks.length;i++)for(let j=i+1;j<peaks.length;j++){ if(!par(peaks[i],peaks[j])) continue;
    for(let k=0;k<peaks.length;k++)for(let l=k+1;l<peaks.length;l++){
      if(k===i||k===j||l===i||l===j||!par(peaks[k],peaks[l])) continue;
      if(Math.abs(Math.cos(peaks[i].t-peaks[k].t))>0.35) continue;
      const P=[inter(peaks[i],peaks[k]),inter(peaks[k],peaks[j]),inter(peaks[j],peaks[l]),inter(peaks[l],peaks[i])];
      if(P.some(p=>!p||p[0]<-w*.05||p[0]>w*1.05||p[1]<-h*.05||p[1]>h*1.05)) continue;
      const sd=m=>Math.hypot(P[(m+1)%4][0]-P[m][0],P[(m+1)%4][1]-P[m][1]);
      const s1=(sd(0)+sd(2))/2, s2=(sd(1)+sd(3))/2; if(Math.min(s1,s2)<Math.min(w,h)*0.15) continue;
      const ratio=Math.min(s1,s2)/Math.max(s1,s2); if(relaxed ? (ratio<0.4||ratio>0.86) : Math.abs(ratio-0.716)>0.14) continue;
      const sup=[0,1,2,3].map(m=>support(P[m],P[(m+1)%4]));
      const mean=(sup[0]+sup[1]+sup[2]+sup[3])/4, mn=Math.min(...sup);
      const area=Math.abs(P.reduce((a,p,m)=>{const q=P[(m+1)%4];return a+p[0]*q[1]-q[0]*p[1];},0))/2/N;
      cands.push({P,area,score:mean+0.5*mn-(relaxed?0:2.5*Math.abs(ratio-0.716))+(relaxed?0.6:0.3)*Math.min(area,0.6),mn,lines:[peaks[i],peaks[j],peaks[k],peaks[l]]});
    }}
  if(!cands.length) return null;
  const pick=cands.reduce((a,b)=>b.score>a.score?b:a);
  if(pick.score<1.1) return null;
  lastScore=pick.score;
  // white-border check: if a parallel line sits just outside a side and the strip between is light
  // and neutral (the card's white edge, not table), move that side out to it
  const bL=(()=>{const v=[];const m=Math.max(2,Math.round(Math.min(w,h)*0.03));
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(x<m||y<m||x>=w-m||y>=h-m)v.push(G.L[y*w+x]);v.sort((p,q)=>p-q);return v[v.length>>1];})();
  // background colour (the table), from the photo's outer ring, to tell card from table
  const rgb=(()=>{const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(src,0,0,w,h);return g.getImageData(0,0,w,h).data;})();
  const bg=(()=>{const m=Math.max(2,Math.round(Math.min(w,h)*0.03)),v=[[],[],[]];
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(x<m||y<m||x>=w-m||y>=h-m){const i=(y*w+x)*4;v[0].push(rgb[i]);v[1].push(rgb[i+1]);v[2].push(rgb[i+2]);}
    return v.map(a=>{a.sort((p,q)=>p-q);return a[a.length>>1];});})();
  const notTable=(x,y)=>{const i=(y*w+x)*4;return Math.hypot(rgb[i]-bg[0],rgb[i+1]-bg[1],rgb[i+2]-bg[2]);};
  let sides=pick.lines.slice();
  const P0=pick.P, ccx=(P0[0][0]+P0[1][0]+P0[2][0]+P0[3][0])/4, ccy=(P0[0][1]+P0[1][1]+P0[2][1]+P0[3][1])/4;
  const shortSide=Math.min(Math.hypot(P0[1][0]-P0[0][0],P0[1][1]-P0[0][1]),Math.hypot(P0[2][0]-P0[1][0],P0[2][1]-P0[1][1]));
  for(let k=0;k<4;k++){
    const ln=sides[k], cs=ccx*Math.cos(ln.t)+ccy*Math.sin(ln.t)-ln.r;   // centroid side
    let bestO=null;
    for(const q of peaks){
      if(q===ln) continue;
      const same=Math.abs(Math.sin(q.t-ln.t))<0.06; if(!same) continue;
      const flipQ=Math.cos(q.t-ln.t)<0; const qr=flipQ?-q.r:q.r;    // express q with ln's angle
      const off=(qr-ln.r)*(cs>0?-1:1);                               // >0 means outward
      if(off<1.5||off>shortSide*0.5) continue;
      // sample the strip between the two lines along the side
      const EP=[[3,0],[1,2],[0,1],[2,3]][k], A=P0[EP[0]], B=P0[EP[1]]; const nx=Math.cos(ln.t)*(cs>0?-1:1), ny=Math.sin(ln.t)*(cs>0?-1:1);
      let sum=0,n=0,sup=0;
      for(let f=0.1;f<=0.9;f+=0.02){const x=A[0]+(B[0]-A[0])*f+nx*off*0.5, y=A[1]+(B[1]-A[1])*f+ny*off*0.5;
        const xi=Math.round(x),yi=Math.round(y); if(xi<0||yi<0||xi>=w||yi>=h) continue; sum+=G.L[yi*w+xi]; n++;
        const xo=Math.round(x+nx*off*0.5), yo=Math.round(y+ny*off*0.5); if(xo>=0&&yo>=0&&xo<w&&yo<h&&ED[yo*w+xo]) sup++;}
      if(!n) continue;
      // thin light strip = the card's white border; wider strip = more card (a printed line was picked
      // instead of the real edge): every depth of the strip must look unlike the table
      let ok = off<=shortSide*0.09 && sum/n>bL+15 && sup/n>0.35;
      if(!ok && sup/n>0.45){
        let cardLike=0,tot=0;
        for(const dep of [0.2,0.5,0.8]) for(let f=0.1;f<=0.9;f+=0.05){
          const xi=Math.round(A[0]+(B[0]-A[0])*f+nx*off*dep), yi=Math.round(A[1]+(B[1]-A[1])*f+ny*off*dep);
          if(xi<0||yi<0||xi>=w||yi>=h) continue; tot++; if(notTable(xi,yi)>28) cardLike++; }
        ok = tot>0 && cardLike/tot>0.85;
      }
      if(ok && (!bestO||off>bestO.off)) bestO={t:ln.t,r:ln.r+off*(cs>0?-1:1),off};
    }
    if(bestO) sides[k]={t:bestO.t,r:bestO.r};
  }
  // On a plain table: grow each side outward while the pixels just beyond it are still card.
  // This fixes outlines that stopped at a strong printed line inside the card.
  const ringM=Math.max(2,Math.round(Math.min(w,h)*0.03)); let ringN=0,ringT=0;
  for(let y=0;y<h;y+=2)for(let x=0;x<w;x+=2)if(x<ringM||y<ringM||x>=w-ringM||y>=h-ringM){ringN++; if(notTable(x,y)<28) ringT++;}
  plainBg = ringN>0 && ringT/ringN>0.8;
  const quad=()=>{const Q=[inter(sides[0],sides[2]),inter(sides[2],sides[1]),inter(sides[1],sides[3]),inter(sides[3],sides[0])];return Q.every(Boolean)?Q:null;};
  if(plainBg){
    const reach=(A,B,nx,ny,f0,f1)=>{           // how far past the side the card continues, over part of the side
      let off=0;
      for(let o=1;o<Math.max(w,h);o++){
        let card=0,tot=0;
        for(let f=f0;f<=f1+1e-9;f+=0.03){const xi=Math.round(A[0]+(B[0]-A[0])*f+nx*o), yi=Math.round(A[1]+(B[1]-A[1])*f+ny*o);
          if(xi<0||yi<0||xi>=w||yi>=h) continue; tot++; if(notTable(xi,yi)>28) card++;}
        if(!tot||card/tot<0.35) break; off=o;
      }
      return off;
    };
    for(let iter=0;iter<4;iter++){
      const Q=quad(); if(!Q) break; let moved=false;
      const qx=(Q[0][0]+Q[1][0]+Q[2][0]+Q[3][0])/4, qy=(Q[0][1]+Q[1][1]+Q[2][1]+Q[3][1])/4;
      for(let k=0;k<4;k++){
        const ln=sides[k], sg=(qx*Math.cos(ln.t)+qy*Math.sin(ln.t)-ln.r)>0?-1:1, nx=Math.cos(ln.t)*sg, ny=Math.sin(ln.t)*sg;
        const EP=[[3,0],[1,2],[0,1],[2,3]][k], A=Q[EP[0]], B=Q[EP[1]];
        const oa=reach(A,B,nx,ny,0.1,0.3), ob=reach(A,B,nx,ny,0.7,0.9);
        if(oa<2&&ob<2) continue;
        // new side through the two grown points (lets the side tilt onto the real edge)
        const pa=[A[0]+(B[0]-A[0])*0.2+nx*oa, A[1]+(B[1]-A[1])*0.2+ny*oa], pb=[A[0]+(B[0]-A[0])*0.8+nx*ob, A[1]+(B[1]-A[1])*0.8+ny*ob];
        const dx=pb[0]-pa[0], dy=pb[1]-pa[1], L=Math.hypot(dx,dy); if(L<1) continue;
        const t=Math.atan2(dx/L,-dy/L);
        sides[k]={t, r:pa[0]*Math.cos(t)+pa[1]*Math.sin(t)}; moved=true;
      }
      if(!moved) break;
    }
  }
  const PP=quad();
  if(PP) lastSupport=[0,1,2,3].reduce((a,m)=>a+support(PP[m],PP[(m+1)%4]),0)/4;
  let P=(PP||pick.P).map(p=>[p[0]/G.sc,p[1]/G.sc]);
  // order: top-left, top-right, bottom-right, bottom-left
  const cx=P.reduce((a,p)=>a+p[0],0)/4, cy=P.reduce((a,p)=>a+p[1],0)/4;
  P.sort((a,b)=>Math.atan2(a[1]-cy,a[0]-cx)-Math.atan2(b[1]-cy,b[0]-cx));   // clockwise from top-left-ish
  let s0=0; for(let i=1;i<4;i++) if(P[i][0]+P[i][1]<P[s0][0]+P[s0][1]) s0=i;
  P=[0,1,2,3].map(k=>P[(s0+k)%4]);
  return refine(src,P);
}
// snap each side to the strongest edge nearby on a 1400px copy, then re-intersect
function refine(src,P){
  const G=grads(src,1400), {w,h,L}=G, sc=G.sc;
  const Q=P.map(p=>[p[0]*sc,p[1]*sc]);
  const cx=(Q[0][0]+Q[1][0]+Q[2][0]+Q[3][0])/4, cy=(Q[0][1]+Q[1][1]+Q[2][1]+Q[3][1])/4;
  const at=(x,y)=>{x=Math.max(0,Math.min(w-1.001,x));y=Math.max(0,Math.min(h-1.001,y));const x0=x|0,y0=y|0,fx=x-x0,fy=y-y0,i=y0*w+x0;
    return (L[i]*(1-fx)+L[i+1]*fx)*(1-fy)+(L[i+w]*(1-fx)+L[i+w+1]*fx)*fy;};
  const lines=[];
  for(let k=0;k<4;k++){
    const a=Q[k], b=Q[(k+1)%4]; let dx=b[0]-a[0], dy=b[1]-a[1]; const len=Math.hypot(dx,dy); dx/=len; dy/=len;
    let nx=-dy, ny=dx; if(((a[0]+b[0])/2-cx)*nx+((a[1]+b[1])/2-cy)*ny<0){nx=-nx;ny=-ny;}   // outward
    const pts=[];
    for(let t=0.12;t<=0.88;t+=0.01){ const px=a[0]+(b[0]-a[0])*t, py=a[1]+(b[1]-a[1])*t;
      // edge profile from outside (s=+9) to inside (s=-9); take the OUTERMOST strong edge,
      // so the card's outer border wins over the printed frame just inside it
      const prof=[]; for(let s=9;s>=-9;s-=0.5) prof.push([s,Math.abs(at(px+nx*(s+1),py+ny*(s+1))-at(px+nx*(s-1),py+ny*(s-1)))]);
      const bv=Math.max(...prof.map(p=>p[1])); if(bv<=6) continue;
      for(let k=0;k<prof.length;k++){ const v=prof[k][1];
        if(v>=bv*0.5 && v>12 && (k===0||v>=prof[k-1][1]) && (k===prof.length-1||v>=prof[k+1][1])){ pts.push([px+nx*prof[k][0],py+ny*prof[k][0]]); break; } } }
    if(pts.length<15) return P;
    // robust line fit: fit, drop worst 25%, refit
    let line=null;
    for(let it=0;it<2;it++){
      let use=pts; if(line){ const dd=pts.map(p=>Math.abs((p[0]-line.p[0])*-line.d[1]+(p[1]-line.p[1])*line.d[0])); const cut=[...dd].sort((x,y)=>x-y)[Math.floor(dd.length*0.75)]; use=pts.filter((p,i)=>dd[i]<=cut); }
      let sx=0,sy=0; for(const p of use){sx+=p[0];sy+=p[1];} sx/=use.length; sy/=use.length;
      let xx=0,xy=0,yy=0; for(const p of use){const u=p[0]-sx,v=p[1]-sy;xx+=u*u;xy+=u*v;yy+=v*v;}
      const ang=0.5*Math.atan2(2*xy,xx-yy); line={p:[sx,sy],d:[Math.cos(ang),Math.sin(ang)]};
    }
    lines.push(line);
  }
  const R=[];
  for(let k=0;k<4;k++){const A=lines[(k+3)%4], B=lines[k];
    const det=A.d[0]*(-B.d[1])-(-B.d[0])*A.d[1]; if(Math.abs(det)<1e-6) return P;
    const rx=B.p[0]-A.p[0], ry=B.p[1]-A.p[1]; const t=(rx*(-B.d[1])-(-B.d[0])*ry)/det;
    R.push([(A.p[0]+A.d[0]*t)/sc,(A.p[1]+A.d[1]*t)/sc]);}
  const lim=Math.max(src.width,src.height)*0.03;
  return R.every((r,i)=>Math.hypot(r[0]-P[i][0],r[1]-P[i][1])<lim) ? R : P;
}

// homography mapping output pixel (u,v) -> source pixel
function homography(dst,srcPts){
  const A=[],b=[];
  for(let i=0;i<4;i++){const [x,y]=dst[i],[X,Y]=srcPts[i];
    A.push([x,y,1,0,0,0,-x*X,-y*X]); b.push(X); A.push([0,0,0,x,y,1,-x*Y,-y*Y]); b.push(Y);}
  for(let i=0;i<8;i++){let p=i;for(let r=i+1;r<8;r++)if(Math.abs(A[r][i])>Math.abs(A[p][i]))p=r;
    [A[i],A[p]]=[A[p],A[i]];[b[i],b[p]]=[b[p],b[i]];
    for(let r=0;r<8;r++){if(r===i)continue;const f=A[r][i]/A[i][i];for(let c=i;c<8;c++)A[r][c]-=f*A[i][c];b[r]-=f*b[i];}}
  return b.map((v,i)=>v/A[i][i]);
}
export function warp(src,corners,ow,oh){
  const sw=src.width, sh=src.height;
  const sd=src.getContext('2d',{willReadFrequently:true}).getImageData(0,0,sw,sh).data;
  const hm=homography([[0,0],[ow,0],[ow,oh],[0,oh]],corners);
  const out=document.createElement('canvas'); out.width=ow; out.height=oh;
  const og=out.getContext('2d'); const od=og.createImageData(ow,oh); const o=od.data;
  for(let y=0;y<oh;y++){ for(let x=0;x<ow;x++){
    const u=x+0.5,v=y+0.5, z=hm[6]*u+hm[7]*v+1;
    let X=(hm[0]*u+hm[1]*v+hm[2])/z-0.5, Y=(hm[3]*u+hm[4]*v+hm[5])/z-0.5;
    X=Math.max(0,Math.min(sw-1.001,X)); Y=Math.max(0,Math.min(sh-1.001,Y));
    const x0=X|0,y0=Y|0,fx=X-x0,fy=Y-y0, i00=(y0*sw+x0)*4, i10=i00+4, i01=i00+sw*4, i11=i01+4, oi=(y*ow+x)*4;
    for(let c=0;c<3;c++) o[oi+c]=(sd[i00+c]*(1-fx)+sd[i10+c]*fx)*(1-fy)+(sd[i01+c]*(1-fx)+sd[i11+c]*fx)*fy;
    o[oi+3]=255; }}
  og.putImageData(od,0,0); return out;
}

// separable box blur (3 passes ~ Gaussian)
function blur(a,w,h,r){
  let s=Float32Array.from(a), t=new Float32Array(a.length);
  for(let pass=0;pass<3;pass++){
    for(let y=0;y<h;y++){let acc=0;const o=y*w;for(let x=-r;x<=r;x++)acc+=s[o+Math.min(w-1,Math.max(0,x))];
      for(let x=0;x<w;x++){t[o+x]=acc/(2*r+1);acc+=s[o+Math.min(w-1,x+r+1)]-s[o+Math.max(0,x-r)];}}
    for(let x=0;x<w;x++){let acc=0;for(let y=-r;y<=r;y++)acc+=t[Math.min(h-1,Math.max(0,y))*w+x];
      for(let y=0;y<h;y++){s[y*w+x]=acc/(2*r+1);acc+=t[Math.min(h-1,y+r+1)*w+x]-t[Math.max(0,y-r)*w+x];}}
  }
  return s;
}
// gloss map for the back: smooth swirl shapes are darker than their surroundings
export function backMaskFrom(cv){
  const w=cv.width,h=cv.height,d=cv.getContext('2d').getImageData(0,0,w,h).data;
  const G=new Float32Array(w*h); for(let i=0;i<w*h;i++)G[i]=d[i*4]*0.299+d[i*4+1]*0.587+d[i*4+2]*0.114;
  const pad=Math.round(w*0.047);
  const big=blur(G,w,h,20), sm=blur(G,w,h,2);
  const out=document.createElement('canvas'); out.width=w; out.height=h;
  const og=out.getContext('2d'), od=og.createImageData(w,h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;
    let v = (x<pad||y<pad||x>=w-pad||y>=h-pad) ? 60 : (G[i]>185 ? 100 : Math.max(0,Math.min(255,128+(big[i]-sm[i])*9)));
    od.data[i*4]=od.data[i*4+1]=od.data[i*4+2]=v; od.data[i*4+3]=255;}
  og.putImageData(od,0,0); return out;
}

// Find the card and say how sure we are. A card shot as advised fills a good part of the frame
// and gives a strong, clean outline; anything else is flagged for a human check.
// Straight shots are tried first; angled shots (squashed outline) get a second, looser pass.
function runFind(src,relaxed){
  lastScore=0; lastSupport=0; plainBg=false;
  const corners=detectCorners(src,relaxed);
  if(!corners) return {corners:null,sure:false,area:0,score:0};
  const area=Math.abs(corners.reduce((a,p,i)=>{const q=corners[(i+1)%4];return a+p[0]*q[1]-q[0]*p[1];},0))/2/(src.width*src.height);
  // sure: strong outline, or on a plain table the grown outline is backed by edges all round
  return {corners,area,score:lastScore,sure:area>=0.08&&(lastScore>=1.4||(plainBg&&lastSupport>=0.8))};
}
// The real width/height of the rectangle a quad shows, with perspective taken out (typical phone lens).
// A card is 63/88 = 0.716; a cut-out missing a strip of the card comes out wider or narrower.
function trueAspect(c,w,h){
  const A=[],B=[], P=[[0,0],[1,0],[1,1],[0,1]];
  for(let i=0;i<4;i++){ const [X,Y]=P[i], [x,y]=c[i]; A.push([X,Y,1,0,0,0,-x*X,-x*Y]); B.push(x); A.push([0,0,0,X,Y,1,-y*X,-y*Y]); B.push(y); }
  const v=solve(A,B); if(!v) return 99;
  const f=0.8*Math.max(w,h), cx=w/2, cy=h/2, col=k=>{ const a=[v[k],v[3+k],k<2?v[6+k]:1]; return [(a[0]-cx*a[2])/f,(a[1]-cy*a[2])/f,a[2]]; };
  return Math.hypot(...col(0))/Math.hypot(...col(1));
}
export function findCard(src, opts={}){
  const res=findCard0(src);
  if(res.corners&&!res.knownBack&&opts.trim!==false){ try{ res.corners=trimTable(src,res.corners,opts.trim!=='even'); }catch(e){} }
  return res;
}
function findCard0(src){
  const r=segmentCard(src);
  if(r&&r.sure&&r.knownBack) return r;
  const a=runFind(src,false); let out=a;
  if(!a.sure){ const b=runFind(src,true); out=(b.sure||(!a.corners&&b.corners)||b.score>a.score) ? b : a; }
  if(out.corners) out.corners=portrait(out.corners);
  if(r&&r.sure){
    // both found a card: keep the one shaped more like a real card (63 x 88, allowing for perspective)
    const inFrame=c=>c.every(p=>p[0]>-2&&p[1]>-2&&p[0]<src.width+2&&p[1]<src.height+2);
    const off=c=>Math.abs(Math.log(trueAspect(c,src.width,src.height)/0.716));
    if(!out.sure||!out.corners||!inFrame(out.corners)||off(r.corners)<=off(out.corners)+0.015) return r;
  }
  return out;
}
// Which way up: try the 4 ways of reading the outline and keep the one that best matches the main photo.
export function orientLike(ref,photo,corners){
  const tw=48, th=67, R=lumSmall(scaled(ref,tw,th)); let best=corners, bd=Infinity;
  for(let k=0;k<4;k++){
    const c=[0,1,2,3].map(i=>corners[(i+k)%4]), T=lumSmall(warp(photo,c,tw,th));
    let mr=0,mt=0; for(let i=0;i<R.length;i++){mr+=R[i];mt+=T[i];} mr/=R.length; mt/=R.length;
    let dd=0; for(let i=0;i<R.length;i++) dd+=Math.abs((R[i]-mr)-(T[i]-mt));
    if(dd<bd){bd=dd;best=c;}
  }
  return best;
}
function lumSmall(cv){ const d=cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data, L=new Float32Array(cv.width*cv.height);
  for(let i=0;i<L.length;i++) L[i]=d[i*4]*0.299+d[i*4+1]*0.587+d[i*4+2]*0.114; return L; }

// ---------- region finder ----------
// On a plain table the card is the one big patch that is "not table": coloured, or much darker.
// Take that patch, wrap it in the tightest 4-sided outline, fit each side to the patch edge,
// then look just outside each side for a light card border (white border on a light table).
const quantA=(a,q)=>{ if(!a.length) return 0; const b=Float32Array.from(a).sort(); return b[Math.min(b.length-1,Math.floor(q*b.length))]; };
function hull(pts){
  pts.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const cr=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]), lo=[], up=[];
  for(const p of pts){ while(lo.length>=2&&cr(lo[lo.length-2],lo[lo.length-1],p)<=0) lo.pop(); lo.push(p); }
  for(let i=pts.length-1;i>=0;i--){ const p=pts[i]; while(up.length>=2&&cr(up[up.length-2],up[up.length-1],p)<=0) up.pop(); up.push(p); }
  up.pop(); lo.pop(); return lo.concat(up);
}
function meet(a1,a2,b1,b2){
  const d=(a2[0]-a1[0])*(b2[1]-b1[1])-(a2[1]-a1[1])*(b2[0]-b1[0]); if(Math.abs(d)<1e-9) return null;
  const t=((b1[0]-a1[0])*(b2[1]-b1[1])-(b1[1]-a1[1])*(b2[0]-b1[0]))/d;
  return [a1[0]+t*(a2[0]-a1[0]), a1[1]+t*(a2[1]-a1[1])];
}
// smallest-growth reduction of a convex polygon to 4 corners (cuts off rounded corners cleanly)
function toQuad(P){
  P=P.slice(); const tri=(a,b,c)=>Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))/2;
  while(P.length>4){
    let best=-1, bx=null, ba=Infinity; const n=P.length;
    for(let i=0;i<n;i++){
      const a0=P[(i-1+n)%n], a=P[i], b=P[(i+1)%n], b1=P[(i+2)%n];
      const X=meet(a0,a,b1,b); if(!X) continue;
      // X must lie beyond edge a-b (outside the polygon)
      const side=(b[0]-a[0])*(X[1]-a[1])-(b[1]-a[1])*(X[0]-a[0]), inside=(b[0]-a[0])*(a0[1]-a[1])-(b[1]-a[1])*(a0[0]-a[0]);
      if(side*inside>0) continue;
      const ar=tri(a,b,X); if(ar<ba){ba=ar;best=i;bx=X;}
    }
    if(best<0) return null;
    if(best===P.length-1){ P.pop(); P.shift(); P.push(bx); } else P.splice(best,2,bx);
  }
  return P;
}
function orderQuad(Q){
  const cx=Q.reduce((a,p)=>a+p[0],0)/4, cy=Q.reduce((a,p)=>a+p[1],0)/4;
  Q=Q.slice().sort((a,b)=>Math.atan2(a[1]-cy,a[0]-cx)-Math.atan2(b[1]-cy,b[0]-cx));
  let k=0; for(let i=1;i<4;i++) if(Q[i][0]+Q[i][1]<Q[k][0]+Q[k][1]) k=i;
  return [0,1,2,3].map(i=>Q[(k+i)%4]);
}
export function portrait(c){                 // card lying sideways: make its long sides the left/right
  const d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  return d(c[0],c[1])+d(c[2],c[3])>d(c[1],c[2])+d(c[3],c[0]) ? [c[3],c[0],c[1],c[2]] : c;
}
export function segmentCard(src){
  const S=1000, sc=Math.min(1,S/Math.max(src.width,src.height)), w=Math.round(src.width*sc), h=Math.round(src.height*sc), N=w*h;
  const cv=document.createElement('canvas'); cv.width=w; cv.height=h;
  const g=cv.getContext('2d',{willReadFrequently:true}); g.drawImage(src,0,0,w,h);
  const d=g.getImageData(0,0,w,h).data, L=new Float32Array(N), A=new Float32Array(N), B=new Float32Array(N);
  for(let i=0;i<N;i++){ const r=d[i*4],gg=d[i*4+1],b=d[i*4+2],s=r+gg+b+3; L[i]=s/3; A[i]=(r+1)/s*300; B[i]=(b+1)/s*300; }
  const m=Math.max(3,Math.round(Math.min(w,h)*0.04)), ring=[];
  for(let y=0;y<h;y+=2) for(let x=0;x<w;x+=2) if(x<m||y<m||x>=w-m||y>=h-m) ring.push(y*w+x);
  const tA=quantA(ring.map(i=>A[i]),0.5), tB=quantA(ring.map(i=>B[i]),0.5), tL=quantA(ring.map(i=>L[i]),0.75);
  const dist=i=>Math.hypot(A[i]-tA,B[i]-tB);
  const thr=Math.max(10,quantA(ring.map(dist),0.98)+5);
  // card = more colourful than the table, much darker, or clearly lighter (a light card on a grey table)
  let tHi=quantA(ring.map(i=>L[i]),0.98)+Math.max(25,(255-tL)*0.35); if(tHi>235||tL>170) tHi=Infinity;   // light table: glare would read as lighter, so only for grey/dark tables
  let mask=new Float32Array(N); for(let i=0;i<N;i++) mask[i]=(dist(i)>thr||L[i]<tL*0.45||L[i]>tHi)?1:0;
  // close small gaps (thin light lines inside the card), then drop specks
  mask=maxFilter(maxFilter(mask,w,h,2,1),w,h,2,w); mask=maxFilter(maxFilter(mask,w,h,2,1,true),w,h,2,w,true);
  // largest connected patch
  const lab=new Int32Array(N), q=new Int32Array(N); let best=0, bestN=0, cur=0;
  for(let i=0;i<N;i++){ if(!mask[i]||lab[i]) continue; cur++; let qh=0,qt=0,n=0; q[qt++]=i; lab[i]=cur;
    while(qh<qt){ const j=q[qh++]; n++; const x=j%w, y=(j/w)|0;
      if(x>0&&mask[j-1]&&!lab[j-1]){lab[j-1]=cur;q[qt++]=j-1;} if(x<w-1&&mask[j+1]&&!lab[j+1]){lab[j+1]=cur;q[qt++]=j+1;}
      if(y>0&&mask[j-w]&&!lab[j-w]){lab[j-w]=cur;q[qt++]=j-w;} if(y<h-1&&mask[j+w]&&!lab[j+w]){lab[j+w]=cur;q[qt++]=j+w;} }
    if(n>bestN){bestN=n;best=cur;} }
  if(bestN<N*0.03) return null;
  // light parts inside the card (white text, silver foil) read as table: count enclosed holes as card
  let inside=bestN; {
    const out=new Uint8Array(N), st=new Int32Array(N); let sp=0;
    const push=j=>{ if(!out[j]&&lab[j]!==best){ out[j]=1; st[sp++]=j; } };
    for(let x=0;x<w;x++){ push(x); push((h-1)*w+x); } for(let y=0;y<h;y++){ push(y*w); push(y*w+w-1); }
    while(sp){ const j=st[--sp], x=j%w, y=(j/w)|0; if(x>0)push(j-1); if(x<w-1)push(j+1); if(y>0)push(j-w); if(y<h-1)push(j+w); }
    let o=0; for(let i=0;i<N;i++) o+=out[i]; inside=N-o;
  }
  // outline points: first/last patch pixel of every row and column
  const pts=[]; let touch=0;
  for(let y=0;y<h;y++){ let a=-1,b=-1; for(let x=0;x<w;x++) if(lab[y*w+x]===best){ if(a<0)a=x; b=x; } if(a>=0){ pts.push([a,y],[b,y]); if(a===0||b===w-1) touch++; } }
  for(let x=0;x<w;x++){ let a=-1,b=-1; for(let y=0;y<h;y++) if(lab[y*w+x]===best){ if(a<0)a=y; b=y; } if(a>=0){ pts.push([x,a],[x,b]); if(a===0||b===h-1) touch++; } }
  const H=hull(pts.map(p=>p.slice())); if(H.length<4) return null;
  let Q=toQuad(H); if(!Q) return null; Q=orderQuad(Q);
  // fit each side to the outline points along its middle part (ignores rounded corners)
  const short=Math.min(Math.hypot(Q[1][0]-Q[0][0],Q[1][1]-Q[0][1]),Math.hypot(Q[3][0]-Q[0][0],Q[3][1]-Q[0][1]));
  const lines=[];
  for(let k=0;k<4;k++){
    const P0=Q[k], P1=Q[(k+1)%4], dx=P1[0]-P0[0], dy=P1[1]-P0[1], len=Math.hypot(dx,dy), ux=dx/len, uy=dy/len;
    const sel=pts.filter(p=>{ const t=((p[0]-P0[0])*ux+(p[1]-P0[1])*uy)/len, off=Math.abs((p[0]-P0[0])*uy-(p[1]-P0[1])*ux); return t>0.15&&t<0.85&&off<short*0.03; });
    if(sel.length<10){ lines.push([P0,P1]); continue; }
    let mx=0,my=0; for(const p of sel){mx+=p[0];my+=p[1];} mx/=sel.length; my/=sel.length;
    let sxx=0,syy=0,sxy=0; for(const p of sel){const a=p[0]-mx,b=p[1]-my; sxx+=a*a; syy+=b*b; sxy+=a*b;}
    const th=0.5*Math.atan2(2*sxy,sxx-syy), vx=Math.cos(th), vy=Math.sin(th);
    lines.push([[mx,my],[mx+vx,my+vy]]);
  }
  let C=[0,1,2,3].map(k=>meet(...lines[(k+3)%4],...lines[k]));
  if(C.some(c=>!c)) C=Q;
  const fill=inside/Math.max(1,Math.abs(C.reduce((a,p,i)=>{const r=C[(i+1)%4];return a+p[0]*r[1]-r[0]*p[1];},0))/2);
  // The game's standard back: a red panel inside a 42 px white border (on a 900 x 1257 card).
  // If we found that red panel, the card's outer edge follows exactly, in perspective.
  {
    const P=portrait(orderQuad(C)).map(p=>[p[0]/sc,p[1]/sc]), t=warp(src,P,40,56).getContext('2d').getImageData(0,0,40,56).data;
    let red=0; for(let i=0;i<t.length;i+=4) if(t[i]>t[i+1]+50&&t[i]>t[i+2]+50) red++;
    if(red/(t.length/4)>0.6){
      const IW=815, IH=1172, Bd=42, hm=homography([[0,0],[IW,0],[IW,IH],[0,IH]],P);
      const map=(u,v)=>{const z=hm[6]*u+hm[7]*v+1; return [(hm[0]*u+hm[1]*v+hm[2])/z,(hm[3]*u+hm[4]*v+hm[5])/z];};
      const corners=[map(-Bd,-Bd),map(IW+Bd,-Bd),map(IW+Bd,IH+Bd),map(-Bd,IH+Bd)];
      const area=Math.abs(corners.reduce((a,p,i)=>{const r=corners[(i+1)%4];return a+p[0]*r[1]-r[0]*p[1];},0))/2/(src.width*src.height);
      return {corners, area, score:fill, sure: fill>0.88&&area>0.04&&touch<4, region:true, knownBack:true};
    }
  }
  // refine each side on the photo itself: walk in from the table to where the card starts, at many spots,
  // then fit a straight line through those spots, dropping outliers (rounded corners, light print at the edge)
  {
    const cx0=(C[0][0]+C[1][0]+C[2][0]+C[3][0])/4, cy0=(C[0][1]+C[1][1]+C[2][1]+C[3][1])/4, nl=[];
    const isCard=(x,y)=>{ x=Math.round(x); y=Math.round(y); if(x<0||y<0||x>=w||y>=h) return false; const i=y*w+x; return dist(i)>thr*0.8||L[i]<tL*0.82||L[i]>tHi; };
    for(let k=0;k<4;k++){
      const P0=C[k], P1=C[(k+1)%4]; let nx=P1[1]-P0[1], ny=-(P1[0]-P0[0]); const ln=Math.hypot(nx,ny); nx/=ln; ny/=ln;
      if((cx0-(P0[0]+P1[0])/2)*nx+(cy0-(P0[1]+P1[1])/2)*ny>0){nx=-nx;ny=-ny;}          // outward
      const D=Math.min(ln, short), reach=Math.max(6,D*0.05), sp=[];
      for(let t=0.12;t<=0.881;t+=0.02){
        const bx=P0[0]+(P1[0]-P0[0])*t, by=P0[1]+(P1[1]-P0[1])*t;
        for(let o=reach;o>=-reach*1.6;o-=0.5){ const x=bx+nx*o, y=by+ny*o;
          if(isCard(x,y)&&isCard(x-nx,y-ny)&&isCard(x-2*nx,y-2*ny)){ if(o<reach-0.5) sp.push([x,y]); break; } }
      }
      if(sp.length<12){ nl.push(lines[k]); continue; }
      let pts2=sp, L2=null;
      for(let it=0;it<3;it++){
        let mx=0,my=0; for(const p of pts2){mx+=p[0];my+=p[1];} mx/=pts2.length; my/=pts2.length;
        let sxx=0,syy=0,sxy=0; for(const p of pts2){const a=p[0]-mx,b=p[1]-my; sxx+=a*a; syy+=b*b; sxy+=a*b;}
        const th=0.5*Math.atan2(2*sxy,sxx-syy), vx=Math.cos(th), vy=Math.sin(th); L2=[[mx,my],[mx+vx,my+vy]];
        const res=sp.map(p=>Math.abs((p[0]-mx)*vy-(p[1]-my)*vx)), md=quantA(res,0.5);
        pts2=sp.filter((p,i)=>res[i]<=Math.max(1.2,md*2.5)); if(pts2.length<10) break;
      }
      nl.push(L2||lines[k]);
    }
    const R=[0,1,2,3].map(k=>meet(...nl[(k+3)%4],...nl[k]));
    // keep it only if it is a small correction
    if(R.every(Boolean)&&R.every((p,i)=>Math.hypot(p[0]-C[i][0],p[1]-C[i][1])<short*0.04)){ C=R; for(let k=0;k<4;k++) lines[k]=nl[k]; }
  }
  // light card border outside a coloured centre: find its outer edge (2 spots per side, so it can tilt)
  const Lb=blur1(L,w,h), at=(x,y)=>{x=Math.max(0,Math.min(w-1,Math.round(x)));y=Math.max(0,Math.min(h-1,Math.round(y)));return Lb[y*w+x];};
  const cx=(C[0][0]+C[1][0]+C[2][0]+C[3][0])/4, cy=(C[0][1]+C[1][1]+C[2][1]+C[3][1])/4;
  const sh2=Math.min(Math.hypot(C[1][0]-C[0][0],C[1][1]-C[0][1]),Math.hypot(C[3][0]-C[0][0],C[3][1]-C[0][1]));
  const edgeAt=(P0,P1,nx,ny,f0,f1)=>{
    const maxO=Math.round(sh2*0.1), prof=[];
    for(let o=0;o<=maxO+2;o++){ let s=0,n=0; for(let f=f0;f<=f1;f+=0.01){ s+=at(P0[0]+(P1[0]-P0[0])*f+nx*o,P0[1]+(P1[1]-P0[1])*f+ny*o); n++; } prof.push(s/n); }
    let bo=-1, bd=0; const ds=[];
    for(let o=2;o<=maxO;o++){ const dd=Math.abs(prof[o+1]-prof[o-1]); ds.push(dd); if(o>=Math.max(4,sh2*0.02)&&dd>bd){bd=dd;bo=o;} }
    if(bo<0) return 0;
    const band=prof.slice(2,bo-1); if(band.length<2) return 0;
    const bmin=Math.min(...band), bmax=Math.max(...band), bmean=band.reduce((a,b)=>a+b,0)/band.length;
    return (bd>=4&&bd>2.5*quantA(ds,0.5)&&bmax-bmin<30&&bmean>tL*0.8) ? bo : 0;
  };
  let grew=false; const found=[], sideInfo=[];
  for(let k=0;k<4;k++){
    const P0=C[k], P1=C[(k+1)%4], mx=(P0[0]+P1[0])/2, my=(P0[1]+P1[1])/2;
    let nx=P1[1]-P0[1], ny=-(P1[0]-P0[0]); const nl=Math.hypot(nx,ny); nx/=nl; ny/=nl;
    if((cx-mx)*nx+(cy-my)*ny>0){nx=-nx;ny=-ny;}
    const Q0=C[(k+2)%4], Q1=C[(k+3)%4], D=Math.abs(((Q0[0]+Q1[0])/2-mx)*nx+((Q0[1]+Q1[1])/2-my)*ny);   // card size across this side
    sideInfo.push({P0,P1,nx,ny,D});
    const oa=edgeAt(P0,P1,nx,ny,0.2,0.4), ob=edgeAt(P0,P1,nx,ny,0.6,0.8);
    if(!oa||!ob||Math.abs(oa-ob)>Math.max(4,0.6*Math.max(oa,ob))) continue;
    const pa=[P0[0]+(P1[0]-P0[0])*0.3+nx*oa,P0[1]+(P1[1]-P0[1])*0.3+ny*oa], pb=[P0[0]+(P1[0]-P0[0])*0.7+nx*ob,P0[1]+(P1[1]-P0[1])*0.7+ny*ob];
    lines[k]=[pa,pb]; grew=true; found.push({k,r:(oa+ob)/2/D});
  }
  // a printed border is the same width all round: copy it to sides where glare or shadow hid it
  if(found.length>=2){
    const rs=found.map(f=>f.r).sort((a,b)=>a-b), r=rs[Math.floor(rs.length/2)];
    for(let k=0;k<4;k++){ if(found.some(f=>f.k===k)) continue;
      const {P0,P1,nx,ny,D}=sideInfo[k], o=r*D;
      lines[k]=[[P0[0]+nx*o,P0[1]+ny*o],[P1[0]+nx*o,P1[1]+ny*o]]; }
  }
  if(grew){ const G=[0,1,2,3].map(k=>meet(...lines[(k+3)%4],...lines[k])); if(G.every(Boolean)) C=G; }
  const corners=portrait(orderQuad(C)).map(p=>[p[0]/sc,p[1]/sc]);
  const area=Math.abs(corners.reduce((a,p,i)=>{const r=corners[(i+1)%4];return a+p[0]*r[1]-r[0]*p[1];},0))/2/(src.width*src.height);
  const inFrame=corners.every(p=>p[0]>-2&&p[1]>-2&&p[0]<src.width+2&&p[1]<src.height+2);
  return {corners, area, score:fill, sure: fill>0.88&&area>0.04&&inFrame&&touch<4, region:true};
}

// How far a photo is from straight-on: uneven opposite sides + squashed proportions. ~0 = straight.
export function skewOf(c){
  const d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const t=d(c[0],c[1]), r=d(c[1],c[2]), b=d(c[2],c[3]), l=d(c[3],c[0]);
  return Math.abs(Math.log(l/r))+Math.abs(Math.log(t/b))+Math.abs(Math.log(((t+b)/(l+r))/0.716));
}

// ---------- shine map ----------
// Light that bounces off the card's surface (glare) depends on the viewing angle; the printed colours
// do not. So two straightened shots from different angles, under the same fixed lamp, differ only where
// the surface is shiny. That difference, normalised, is the card's shine map (0 = matte, 1 = very shiny).
export const AW=450, AH=629;     // analysis size
function lumOf(canvas){
  const d=canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,AW,AH).data, L=new Float32Array(AW*AH);
  for(let i=0;i<L.length;i++) L[i]=d[i*4]*0.299+d[i*4+1]*0.587+d[i*4+2]*0.114;
  return L;
}
function chromaOf(canvas){        // colour without brightness: holo foil changes this with the angle, glare doesn't much
  const d=canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,AW,AH).data, R=new Float32Array(AW*AH), G=new Float32Array(AW*AH);
  for(let i=0;i<R.length;i++){ const s=d[i*4]+d[i*4+1]+d[i*4+2]+30; R[i]=d[i*4]/s*300; G[i]=d[i*4+1]/s*300; }
  return [R,G];
}
function quantile(vals,q){ if(!vals.length) return 0; const a=Float32Array.from(vals).sort(); return a[Math.min(a.length-1,Math.floor(q*a.length))]; }
// main: straightened straight-on shot (or null); angled: straightened angled shots. All AW x AH canvases.
function maxFilter(a,W,H,r,step,min){        // 1-D running max (or min) along rows (step 1) or columns (step W)
  const o=new Float32Array(a.length), n=step===1?W:H, lines=step===1?H:W, d=r>8?2:1;
  for(let l=0;l<lines;l++){ const base=step===1?l*W:l;
    for(let i=0;i<n;i++){ let m=min?Infinity:-Infinity; const a0=Math.max(0,i-r), a1=Math.min(n-1,i+r);
      for(let j=a0;j<=a1;j+=d){ const v=a[base+j*step]; if(min?v<m:v>m) m=v; } o[base+i*step]=m; } }
  return o;
}
export function shineMap(main,angled){
  // every pair of photos: glare that shows in any one of them stands out against the others
  const cans=[...(main?[main]:[]),...angled], shots=cans.map(lumOf), pairs=[];
  // holo: where the colour itself changes between photos (rainbow foil), with enough light to see it
  const chs=cans.map(chromaOf), holoRaw=new Float32Array(AW*AH);
  for(let i=0;i<chs.length;i++) for(let j=i+1;j<chs.length;j++){
    const r1=blur(chs[i][0],AW,AH,3), g1=blur(chs[i][1],AW,AH,3), r2=blur(chs[j][0],AW,AH,3), g2=blur(chs[j][1],AW,AH,3);
    const l1=blur(shots[i],AW,AH,3), l2=blur(shots[j],AW,AH,3);
    for(let k=0;k<holoRaw.length;k++){ if(Math.min(l1[k],l2[k])<35) continue; const v=Math.hypot(r1[k]-r2[k],g1[k]-g2[k]); if(v>holoRaw[k]) holoRaw[k]=v; }
  }
  for(let i=0;i<shots.length;i++) for(let j=i+1;j<shots.length;j++) pairs.push([shots[i],shots[j]]);
  if(!pairs.length) return null;
  const N=AW*AH, pad=Math.round(AW*0.03);
  const inside=i=>{const x=i%AW,y=(i/AW)|0;return x>=pad&&y>=pad&&x<AW-pad&&y<AH-pad;};
  const raw=new Float32Array(N), clip=new Uint8Array(N);
  for(const [A0,B0] of pairs){
    const A=blur(A0,AW,AH,3), B=blur(B0,AW,AH,3);
    // match exposure (phones change it between shots) using pixels without glare or clipping
    const rs=[]; for(let i=0;i<N;i+=5){ if(inside(i)&&A[i]>25&&A[i]<235&&B[i]>25&&B[i]<235) rs.push(A[i]/B[i]); }
    const k=quantile(rs,0.5)||1;
    for(let i=0;i<N;i++){ const v=Math.abs(A[i]-k*B[i]); if(v>raw[i]) raw[i]=v;
      // blown out in one shot only (after exposure match): glare too bright to measure
      if((A0[i]>250&&k*B0[i]<A0[i]-20)||(B0[i]>250&&A0[i]<k*B0[i]-20)) clip[i]=1; }
  }
  for(let i=0;i<N;i++) raw[i]=inside(i)?Math.max(0,raw[i]-6):0;
  // upper envelope of the glare: a matte area next to glare counts as "seen" (and reads as matte)
  const E=blur(maxFilter(maxFilter(raw,AW,AH,40,1),AW,AH,40,AW),AW,AH,30); let Emax=0; for(let i=0;i<N;i++) if(E[i]>Emax) Emax=E[i];
  const all=[]; for(let i=0;i<N;i+=3) if(inside(i)) all.push(raw[i]);
  const g=Math.min(1,Math.max(0,(quantile(all,0.99)-12)/58));          // how strong the glare got: matte cards stay near 0
  const sm=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
  const w=new Float32Array(N), rel=new Float32Array(N), cov=[];
  for(let i=0;i<N;i++){ w[i]=Emax>0?sm(0.15,0.4,E[i]/Emax):0; rel[i]=raw[i]/(E[i]+2); if(w[i]>0.5&&i%3===0) cov.push(rel[i]); }
  const norm=quantile(cov,0.9)||1;
  const s=new Float32Array(N), sc=[];
  for(let i=0;i<N;i++){ s[i]=(clip[i]&&w[i]>0.3?1:Math.min(1,rel[i]/norm))*g; if(w[i]>0.5&&i%3===0) sc.push(s[i]); }
  // glare never reached here: assume it is like the seen area around the glare's rim
  const rim=[]; for(let i=0;i<N;i+=3) if(w[i]>0.5&&w[i]<0.95) rim.push(s[i]);
  const fill=rim.length>200?quantile(rim,0.5):quantile(sc,0.5);
  for(let i=0;i<N;i++) s[i]=w[i]*s[i]+(1-w[i])*fill;
  // shine belongs to areas (varnish, foil), not to thin printed lines: close small dark gaps, then soften
  const cl=maxFilter(maxFilter(s,AW,AH,6,1),AW,AH,6,AW);
  const out=blur(maxFilter(maxFilter(cl,AW,AH,6,1,true),AW,AH,6,AW,true),AW,AH,3);
  // holo map: smooth, ignore thin lines (slight misalignment of printed edges), scale to 0..1
  for(let i=0;i<N;i++) holoRaw[i]=inside(i)?Math.max(0,holoRaw[i]-5):0;
  let hm=blur(holoRaw,AW,AH,4); hm=maxFilter(maxFilter(hm,AW,AH,6,1,true),AW,AH,6,AW,true); hm=blur(hm,AW,AH,6);
  const hq=[]; for(let i=0;i<N;i+=3) hq.push(hm[i]);
  const hTop=Math.max(14,quantile(hq,0.97)), holoAmt=Math.min(1,Math.max(0,(quantile(hq,0.9)-4)/16));
  // R = shine, G = holo (rainbow foil), B = shine (so old viewers still read a grey shine map)
  const c=document.createElement('canvas'); c.width=AW; c.height=AH;
  const g2=c.getContext('2d'), od=g2.createImageData(AW,AH);
  for(let i=0;i<N;i++){ const v=Math.round(Math.min(1,Math.max(0,out[i]))*255), h=Math.round((0.45+0.55*Math.min(1,hm[i]/hTop))*holoAmt*255);   // foil cards: some rainbow everywhere, more where seen
    od.data[i*4]=od.data[i*4+2]=v; od.data[i*4+1]=h; od.data[i*4+3]=255; }
  g2.putImageData(od,0,0);
  let covered=0; for(let i=0;i<N;i++) if(w[i]>0.5) covered++;
  return {canvas:c, strength:g, coverage:covered/N, typical:fill, holo:holoAmt};
}

// ---------- view set: the card's real look from each photo's angle ----------
// Which way the camera looked from, read off the perspective: the edge nearer the camera looks longer.
// Returns roughly sin(tilt) toward the camera side: x < 0 = shot from the left, y > 0 = from the top.
export function viewDir(c, w, h){
  const d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  if(!w){   // no photo size: rough guess from which edge looks longer
    const t=d(c[0],c[1]), r=d(c[1],c[2]), b=d(c[2],c[3]), l=d(c[3],c[0]), k=3, cl=v=>Math.max(-0.8,Math.min(0.8,v*k));
    return [cl((r-l)/(r+l)), cl((t-b)/(t+b))];
  }
  // homography from the card (x right, y up, 63 x 88) to the photo, then the camera position seen from the card,
  // assuming a typical phone lens (focal length about 0.8 x the long side)
  const cw=63, ch=88, P=[[-cw/2,ch/2],[cw/2,ch/2],[cw/2,-ch/2],[-cw/2,-ch/2]];
  const A=[], B=[];
  for(let i=0;i<4;i++){ const [X,Y]=P[i], [x,y]=c[i];
    A.push([X,Y,1,0,0,0,-x*X,-x*Y]); B.push(x); A.push([0,0,0,X,Y,1,-y*X,-y*Y]); B.push(y); }
  const Hv=solve(A,B); if(!Hv) return [0,0];
  const H=[[Hv[0],Hv[1],Hv[2]],[Hv[3],Hv[4],Hv[5]],[Hv[6],Hv[7],1]];
  const f=0.8*Math.max(w,h), cx=w/2, cy=h/2;
  const col=k=>[(H[0][k]-cx*H[2][k])/f,(H[1][k]-cy*H[2][k])/f,H[2][k]];       // K^-1 * column k
  let r1=col(0), r2=col(1), t=col(2);
  const n1=Math.hypot(...r1), n2=Math.hypot(...r2), lam=2/(n1+n2)*(t[2]<0?-1:1);
  r1=r1.map(v=>v*lam); r2=r2.map(v=>v*lam); t=t.map(v=>v*lam);
  const r3=[r1[1]*r2[2]-r1[2]*r2[1], r1[2]*r2[0]-r1[0]*r2[2], r1[0]*r2[1]-r1[1]*r2[0]];
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2], C=[-dot(r1,t),-dot(r2,t),-dot(r3,t)], n=Math.hypot(...C)||1;
  const cl=v=>Math.max(-0.9,Math.min(0.9,v));
  return [cl(C[0]/n), cl(C[1]/n)];
}
function solve(A,b){        // small dense linear system, Gaussian elimination with pivoting
  const n=b.length, M=A.map((r,i)=>[...r,b[i]]);
  for(let i=0;i<n;i++){ let p=i; for(let k=i+1;k<n;k++) if(Math.abs(M[k][i])>Math.abs(M[p][i])) p=k;
    if(Math.abs(M[p][i])<1e-12) return null; [M[i],M[p]]=[M[p],M[i]];
    for(let k=i+1;k<n;k++){ const f=M[k][i]/M[i][i]; for(let j=i;j<=n;j++) M[k][j]-=f*M[i][j]; } }
  const x=new Array(n); for(let i=n-1;i>=0;i--){ let s=M[i][n]; for(let j=i+1;j<n;j++) s-=M[i][j]*x[j]; x[i]=s/M[i][i]; }
  return x;
}
// main + angled straightened shots (AW x AH canvases) -> one atlas image, exposure matched to the main shot,
// plus each shot's view direction. The viewer blends them by the angle the card is seen from.
// Line a shot up with the main shot: corner detection is a few pixels off and cards bend a little.
// Find the best small shift for each block (on contrast-normalised brightness, so glare matters less),
// smooth the shifts, then resample the shot.
export function alignTo(main, shot, big=null, ow=0, oh=0){
  const L=c=>{ const d=c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,AW,AH).data, o=new Float32Array(AW*AH);
    for(let i=0;i<o.length;i++) o[i]=d[i*4]*0.299+d[i*4+1]*0.587+d[i*4+2]*0.114; return o; };
  const A=L(main), B=L(shot), BS=48, S=8, gx=Math.ceil(AW/BS), gy=Math.ceil(AH/BS);
  // whole-card shift first, at quarter size (catches offsets of up to ~45 px), then each block around it
  const q=4, qw=Math.floor(AW/q), qh=Math.floor(AH/q), sm=X=>{ const o=new Float32Array(qw*qh);
    for(let y=0;y<qh;y++) for(let x=0;x<qw;x++){ let t=0; for(let j=0;j<q;j++) for(let i=0;i<q;i++) t+=X[(y*q+j)*AW+x*q+i]; o[y*qw+x]=t/16; } return o; };
  const qa=sm(A), qb=sm(B); let G=[0,0], gbest=-2; const R=11;
  for(let dy=-R;dy<=R;dy++) for(let dx=-R;dx<=R;dx++){
    let ma=0,mb=0,n=0; for(let y=R;y<qh-R;y++) for(let x=R;x<qw-R;x++){ ma+=qa[y*qw+x]; mb+=qb[(y+dy)*qw+x+dx]; n++; } ma/=n; mb/=n;
    let sab=0,saa=0,sbb=0; for(let y=R;y<qh-R;y++) for(let x=R;x<qw-R;x++){ const a=qa[y*qw+x]-ma, b=qb[(y+dy)*qw+x+dx]-mb; sab+=a*b; saa+=a*a; sbb+=b*b; }
    const r=sab/Math.sqrt(saa*sbb+1e-6); if(r>gbest){ gbest=r; G=[dx*q,dy*q]; } }
  const fx=new Float32Array(gx*gy), fy=new Float32Array(gx*gy), conf=new Float32Array(gx*gy);
  for(let by=0;by<gy;by++) for(let bx=0;bx<gx;bx++){
    const x0=Math.max(S-G[0],S,bx*BS), y0=Math.max(S-G[1],S,by*BS), x1=Math.min(AW-S-G[0],AW-S,bx*BS+BS), y1=Math.min(AH-S-G[1],AH-S,by*BS+BS);
    if(x1-x0<12||y1-y0<12) continue;
    let ma=0,n=0; for(let y=y0;y<y1;y+=2) for(let x=x0;x<x1;x+=2){ ma+=A[y*AW+x]; n++; } ma/=n;
    let va=0; for(let y=y0;y<y1;y+=2) for(let x=x0;x<x1;x+=2){ const v=A[y*AW+x]-ma; va+=v*v; }
    if(va/n<30) continue;                                        // flat block: nothing to line up
    let best=-2, bdx=0, bdy=0, second=-2;
    for(let dy=G[1]-S;dy<=G[1]+S;dy++) for(let dx=G[0]-S;dx<=G[0]+S;dx++){
      let mb=0; for(let y=y0;y<y1;y+=2) for(let x=x0;x<x1;x+=2) mb+=B[(y+dy)*AW+x+dx]; mb/=n;
      let sab=0,sbb=0; for(let y=y0;y<y1;y+=2) for(let x=x0;x<x1;x+=2){ const a=A[y*AW+x]-ma, b=B[(y+dy)*AW+x+dx]-mb; sab+=a*b; sbb+=b*b; }
      const r=sab/Math.sqrt(va*sbb+1e-6);
      if(r>best){ second=best; best=r; bdx=dx; bdy=dy; } else if(r>second) second=r;
    }
    if(best<0.5) continue;
    const k=by*gx+bx; fx[k]=bdx; fy[k]=bdy; conf[k]=best;
  }
  // smooth the shift field: confidence-weighted average of neighbours (fills flat blocks too)
  const sx=new Float32Array(gx*gy), sy=new Float32Array(gx*gy);
  for(let by=0;by<gy;by++) for(let bx=0;bx<gx;bx++){ let wx=0,wy=0,ws=0;
    for(let j=-2;j<=2;j++) for(let i=-2;i<=2;i++){ const X=bx+i, Y=by+j; if(X<0||Y<0||X>=gx||Y>=gy) continue;
      const w=conf[Y*gx+X]*Math.exp(-(i*i+j*j)/2); wx+=w*fx[Y*gx+X]; wy+=w*fy[Y*gx+X]; ws+=w; }
    sx[by*gx+bx]=ws>0?wx/ws:G[0]; sy[by*gx+bx]=ws>0?wy/ws:G[1]; }
  // apply the shift field: to the analysis-size shot, or (big) to a larger straightened copy of the same shot
  const src=big||shot, SW=src.width, SH=src.height, OW=ow||SW, OH=oh||SH, kx=AW/OW, ky=AH/OH, ux=SW/AW, uy=SH/AH;
  const sd=src.getContext('2d',{willReadFrequently:true}).getImageData(0,0,SW,SH).data;
  const out=document.createElement('canvas'); out.width=OW; out.height=OH;
  const oc=out.getContext('2d'), img=oc.createImageData(OW,OH), od=img.data;
  const field=(F,x,y)=>{ const u=Math.min(gx-1,Math.max(0,x/BS-0.5)), v=Math.min(gy-1,Math.max(0,y/BS-0.5)), i=Math.floor(u), j=Math.floor(v),
    i1=Math.min(gx-1,i+1), j1=Math.min(gy-1,j+1), a=u-i, b=v-j;
    return (F[j*gx+i]*(1-a)+F[j*gx+i1]*a)*(1-b)+(F[j1*gx+i]*(1-a)+F[j1*gx+i1]*a)*b; };
  for(let y=0;y<OH;y++) for(let x=0;x<OW;x++){
    const ax=(x+0.5)*kx-0.5, ay=(y+0.5)*ky-0.5;                // this pixel in analysis coordinates
    const X=Math.min(SW-1.001,Math.max(0,(ax+field(sx,ax,ay)+0.5)*ux-0.5)), Y=Math.min(SH-1.001,Math.max(0,(ay+field(sy,ax,ay)+0.5)*uy-0.5));
    const i=Math.floor(X), j=Math.floor(Y), a=X-i, b=Y-j, o=(y*OW+x)*4;
    for(let ch=0;ch<3;ch++){ const p=(j*SW+i)*4+ch;
      od[o+ch]=(sd[p]*(1-a)+sd[p+4]*a)*(1-b)+(sd[p+SW*4]*(1-a)+sd[p+SW*4+4]*a)*b; }
    od[o+3]=255;
  }
  oc.putImageData(img,0,0); return out;
}
// shots: [{can (AW x AH straightened), dir}] in atlas order; ref: index of the shot the sharp main picture
// matches best in look (the main photo itself, or the straightest video frame). Every shot is lined up
// with the main picture and exposure-matched to the ref shot. The viewer adds (blend - ref) to the main picture.
// soft: keep only broad glare (blur every shot), for shots that can't line up exactly with the picture
const soften=c=>{ const t=document.createElement('canvas'); t.width=Math.round(AW/10); t.height=Math.round(AH/10);
  t.getContext('2d').drawImage(c,0,0,t.width,t.height); const o=document.createElement('canvas'); o.width=AW; o.height=AH;
  const g=o.getContext('2d'); g.imageSmoothingQuality='high'; g.drawImage(t,0,0,AW,AH); return o; };
export function viewSet(main, shots, ref=0, soft=false){
  shots=shots.slice(0,16).map(o=>({...o, can:o.aligned||o.can===main?o.can:alignTo(main,o.can)}));
  if(soft) shots=shots.map(o=>({...o, can:soften(o.can)}));
  const n=shots.length, cells=n+1, cols=Math.min(cells,4), rows=Math.ceil(cells/cols);
  const atlas=document.createElement('canvas'); atlas.width=AW*cols; atlas.height=AH*rows;
  const ctx=atlas.getContext('2d');
  const md=shots[ref].can.getContext('2d',{willReadFrequently:true}).getImageData(0,0,AW,AH).data;
  const imgs=shots.map((s,i)=>{
    const img=s.can.getContext('2d',{willReadFrequently:true}).getImageData(0,0,AW,AH), d=img.data;
    if(i!==ref){   // phones change exposure between shots: match each colour to the ref shot, ignoring glare
      for(let ch=0;ch<3;ch++){ const rs=[];
        for(let p=0;p<d.length;p+=4*7){ const a=md[p+ch], v=d[p+ch]; if(a>20&&a<230&&v>20&&v<230) rs.push(a/v); }
        const k=Math.min(1.6,Math.max(0.6,quantile(rs,0.5)||1));
        for(let p=ch;p<d.length;p+=4) d[p]=Math.min(255,d[p]*k); }
    }
    ctx.putImageData(img,(i%cols)*AW,Math.floor(i/cols)*AH); return d;
  });
  // the card without glare: per pixel, a low value over all angles (glare only ever adds light).
  // The viewer adds (this angle - glare-free) to the main picture, so it gains glare and foil colour, never loses detail.
  const base=new ImageData(AW,AH), bd=base.data, v=new Float32Array(n), q=Math.min(n-1,Math.floor(n*0.3));
  for(let p=0;p<bd.length;p+=4){ for(let ch=0;ch<3;ch++){ for(let i=0;i<n;i++) v[i]=imgs[i][p+ch]; v.sort(); bd[p+ch]=v[q]; } bd[p+3]=255; }
  ctx.putImageData(base,(n%cols)*AW,Math.floor(n/cols)*AH);
  return { canvas:atlas, dirs:shots.map(s=>s.dir), cols, rows, ref:n };
}

// ---------- video: many angles from one clip ----------
// Sharpness of a straightened shot (motion blur in video frames lowers it).
export function sharpness(can){
  const d=can.getContext('2d',{willReadFrequently:true}).getImageData(0,0,AW,AH).data; let s=0,n=0;
  for(let y=2;y<AH-2;y+=2) for(let x=2;x<AW-2;x+=2){ const i=(y*AW+x)*4;
    const v=4*d[i+1]-d[i+1-4]-d[i+1+4]-d[i+1-AW*4]-d[i+1+AW*4]; s+=v*v; n++; }
  return s/n;
}
export function rot180(can){
  const o=document.createElement('canvas'); o.width=can.width; o.height=can.height;
  const c=o.getContext('2d'); c.translate(can.width,can.height); c.rotate(Math.PI); c.drawImage(can,0,0); return o;
}
// is shot b upside down compared with a? (both straightened, portrait)
export function upsideDown(a,b){
  // compare edges, not brightness: glare and foil colours change brightness a lot between angles
  const W=48,H=67, g=c=>{ const t=document.createElement('canvas'); t.width=W; t.height=H; t.getContext('2d').drawImage(c,0,0,W,H);
    const d=t.getContext('2d').getImageData(0,0,W,H).data, L=new Float32Array(W*H); for(let i=0;i<L.length;i++) L[i]=d[i*4]+d[i*4+1]+d[i*4+2];
    const o=new Float32Array(W*H);
    for(let y=0;y<H;y++) for(let x=0;x<W;x++){ let s=0,n=0; for(let j=-3;j<=3;j++) for(let i=-3;i<=3;i++){ const X=x+i,Y=y+j; if(X>=0&&Y>=0&&X<W&&Y<H){ s+=L[Y*W+X]; n++; } }
      o[y*W+x]=Math.abs(L[y*W+x]-s/n); }
    return o; };
  const A=g(a), B=g(b), corr=(X,Y)=>{ const n=X.length; let mx=0,my=0; for(let i=0;i<n;i++){ mx+=X[i]; my+=Y[i]; } mx/=n; my/=n;
    let sxy=0,sxx=0,syy=0; for(let i=0;i<n;i++){ const x=X[i]-mx,y=Y[i]-my; sxy+=x*y; sxx+=x*x; syy+=y*y; } return sxy/Math.sqrt(sxx*syy+1e-6); };
  return corr(A,B.slice().reverse()) > corr(A,B);
}
// Read a video: take n frames spread over the clip, find and straighten the card in each.
// Returns [{can, corners, dir, skew, sharp, knownBack}] for the frames where the card was found.
export async function videoShots(file, n=28, onProgress){
  const v=document.createElement('video'); v.muted=true; v.playsInline=true; v.preload='auto';
  const url=URL.createObjectURL(file); v.src=url;
  try{
    await new Promise((res,rej)=>{ v.onloadeddata=res; v.onerror=()=>rej(new Error("This browser can't play that video. Try an MP4 from your phone's camera, or use photos.")); });
    const dur=isFinite(v.duration)&&v.duration>0?v.duration:0; if(!dur) throw new Error('That video has no length.');
    const fc=document.createElement('canvas'); fc.width=v.videoWidth; fc.height=v.videoHeight;
    const fctx=fc.getContext('2d',{willReadFrequently:true}), out=[];
    for(let i=0;i<n;i++){
      v.currentTime=Math.min(dur-0.05, dur*(i+0.5)/n);
      await new Promise(res=>{ const done=()=>{ v.removeEventListener('seeked',done); res(); }; v.addEventListener('seeked',done); setTimeout(done,3000); });
      fctx.drawImage(v,0,0);
      const r=findCard(fc);
      if(r.corners&&r.sure){ const can=warp(fc,r.corners,AW,AH), sk=skewOf(r.corners);
        const shot={ can, corners:r.corners, dir:viewDir(r.corners,fc.width,fc.height), skew:sk, sharp:sharpness(can), knownBack:!!r.knownBack };
        // the straightest sharp frame, kept at full size, is the picture when there is no photo
        if(!out.best||sk+0.02<out.best.skew||(sk<out.best.skew+0.02&&shot.sharp>out.best.sharp)){ if(out.best) delete out.best.full; out.best=shot; shot.full=warp(fc,r.corners,TW,TH); }
        out.push(shot); }
      onProgress?.(i+1,n,out.length);
      await new Promise(r=>setTimeout(r,0));
    }
    return out;
  } finally { URL.revokeObjectURL(url); }
}
// Pick up to k frames: sharp ones, spread over as many different angles as possible (start from `seed` dirs).
export function pickAngles(shots, k, seed=[[0,0]]){
  if(!shots.length) return [];
  const sh=shots.map(s=>s.sharp).sort((a,b)=>a-b), med=sh[Math.floor(sh.length/2)];
  let pool=shots.filter(s=>s.sharp>=med*0.45); const chosen=[], taken=seed.slice();
  while(chosen.length<k&&pool.length){
    let best=null,bd=-1; for(const s of pool){ let d=Infinity; for(const t of taken) d=Math.min(d,Math.hypot(s.dir[0]-t[0],s.dir[1]-t[1])); if(d>bd){bd=d;best=s;} }
    if(bd<0.04) break;                        // the rest repeat angles we already have
    chosen.push(best); taken.push(best.dir); pool=pool.filter(s=>s!==best);
  }
  return chosen;
}

// ---------- foil from 3 photos: the light each angled shot ADDS to the straight one ----------
// main: straightened straight-on shot. shots: [{can, dir}] straightened angled shots.
// Each shot is lined up with main and exposure-matched per colour; what remains brighter than main is
// the foil / gloss lighting up at that angle. Thin lines (left over from imperfect alignment) are removed.
// The viewer adds these layers on top of the sharp main picture as the card turns toward each shot's angle,
// so the picture itself is never darkened or smeared.
export function foilSet(main, shots, mainDir=[0,0]){
  shots=shots.slice(0,4);
  const N=AW*AH, pad=Math.round(AW*0.025), md=main.getContext('2d',{willReadFrequently:true}).getImageData(0,0,AW,AH).data;
  const atlas=document.createElement('canvas'); atlas.width=AW*Math.max(1,shots.length); atlas.height=AH;
  const ctx=atlas.getContext('2d'); let peak=0;
  const cells=shots.map((s,si)=>{
    const al=alignTo(main,s.can), d=al.getContext('2d',{willReadFrequently:true}).getImageData(0,0,AW,AH).data;
    const out=[0,1,2].map(ch=>{
      const rs=[]; for(let p=ch;p<d.length;p+=4*7){ const a=md[p], v=d[p]; if(a>25&&a<225&&v>25&&v<225) rs.push(a/v); }
      const k=Math.min(1.6,Math.max(0.6,quantile(rs,0.5)||1));
      const raw=new Float32Array(N);
      for(let i=0;i<N;i++){ const x=i%AW, y=(i/AW)|0; if(x<pad||y<pad||x>=AW-pad||y>=AH-pad) continue;
        raw[i]=Math.max(0, d[i*4+ch]*k - md[i*4+ch] - 8); }
      // opening (min then max) removes 1-3 px slivers from edges that didn't line up exactly; then soften
      const op=maxFilter(maxFilter(maxFilter(maxFilter(raw,AW,AH,2,1,true),AW,AH,2,AW,true),AW,AH,2,1),AW,AH,2,AW);
      return blur(op,AW,AH,2);
    });
    for(let i=0;i<N;i+=3) peak=Math.max(peak,out[0][i],out[1][i],out[2][i]);
    return out;
  });
  const scale=peak>0?Math.min(4,250/peak):1;      // stored brighter for precision; the viewer divides it back
  cells.forEach((out,si)=>{ const img=ctx.createImageData(AW,AH);
    for(let i=0;i<N;i++){ for(let ch=0;ch<3;ch++) img.data[i*4+ch]=Math.min(255,out[ch][i]*scale); img.data[i*4+3]=255; }
    ctx.putImageData(img,si*AW,0); });
  return { canvas:atlas, dirs:shots.map(s=>[s.dir[0]-mainDir[0], s.dir[1]-mainDir[1]]), scale };
}

// Standard back: is this straightened photo the right way up? Matches the logo text ("ULTRAMAN / CARD GAME") of the
// clean built-in back, upright and turned, with a small position search. Glare and the swirl change between photos;
// the logo letters don't. Returns true if the photo is upside down.
export function logoUpsideDown(can, backCan){
  const W=150, H=210, wh=c=>{ const t=document.createElement('canvas'); t.width=W; t.height=H; const x=t.getContext('2d',{willReadFrequently:true});
    x.drawImage(c,0,0,W,H); const d=x.getImageData(0,0,W,H).data, L=new Float32Array(W*H);
    for(let i=0;i<L.length;i++) L[i]=Math.min(d[i*4],d[i*4+1],d[i*4+2]);
    const B=blur(L,W,H,4); for(let i=0;i<L.length;i++) L[i]-=B[i]; return L; };
  const T=wh(backCan), P=wh(can), y0=Math.round(H*.40), y1=Math.round(H*.60), x0=Math.round(W*.12), x1=Math.round(W*.88);
  const score=(img,rot)=>{ let best=-2;
    for(let dy=-12;dy<=12;dy+=2) for(let dx=-8;dx<=8;dx+=2){
      let st=0,sp=0,n=0; for(let y=y0;y<y1;y++) for(let x=x0;x<x1;x++){ const X=x+dx,Y=y+dy, j=rot?(H-1-Y)*W+(W-1-X):Y*W+X; st+=T[y*W+x]; sp+=img[j]; n++; }
      st/=n; sp/=n; let ab=0,aa=0,bb=0;
      for(let y=y0;y<y1;y++) for(let x=x0;x<x1;x++){ const X=x+dx,Y=y+dy, j=rot?(H-1-Y)*W+(W-1-X):Y*W+X, a=T[y*W+x]-st, b=img[j]-sp; ab+=a*b; aa+=a*a; bb+=b*b; }
      best=Math.max(best,ab/Math.sqrt(aa*bb+1e-9)); }
    return best; };
  return score(P,true) > score(P,false) + 0.1;
}

// ---------- photo set: the real photos, lined up with the straight one, for the viewer to swap between ----------
// mainSmall: straight shot at analysis size. shots: [{small, big (straightened, any size), dir}].
// Each is lined up with the main picture, exposure-matched (phones change it between shots) and put in a 2-column atlas.
export const SW_=640, SH_=894;
export function photoSet(mainSmall, shots, mainDir=[0,0]){
  shots=shots.slice(0,4);
  const n=shots.length, cols=Math.min(2,n), rows=Math.ceil(n/cols);
  const atlas=document.createElement('canvas'); atlas.width=SW_*cols; atlas.height=SH_*rows;
  const ctx=atlas.getContext('2d'), md=mainSmall.getContext('2d',{willReadFrequently:true}).getImageData(0,0,AW,AH).data;
  shots.forEach((s,k)=>{
    const al=alignTo(mainSmall, s.small, s.big, SW_, SH_), small=alignTo(mainSmall, s.small);
    const sd=small.getContext('2d',{willReadFrequently:true}).getImageData(0,0,AW,AH).data;
    const g=al.getContext('2d',{willReadFrequently:true}), img=g.getImageData(0,0,SW_,SH_), d=img.data;
    for(let ch=0;ch<3;ch++){ const rs=[];
      for(let p=ch;p<sd.length;p+=4*7){ const a=md[p], v=sd[p]; if(a>25&&a<225&&v>25&&v<225) rs.push(a/v); }
      const r=Math.min(1.5,Math.max(0.67,quantile(rs,0.5)||1));
      for(let p=ch;p<d.length;p+=4) d[p]=Math.min(255,d[p]*r); }
    ctx.putImageData(img,(k%cols)*SW_,Math.floor(k/cols)*SH_);
  });
  return { canvas:atlas, cols, rows, dirs:shots.map(s=>[s.dir[0]-mainDir[0], s.dir[1]-mainDir[1]]) };
}

// ---------- which way up, and does it match ----------
// Edge maps (fine lines and text), not brightness: glare and foil change brightness a lot between angles, the print doesn't.
// The outer border is left out (it looks the same either way up).
function edgeMap(c, W, H){
  const t=document.createElement('canvas'); t.width=W; t.height=H; const x=t.getContext('2d',{willReadFrequently:true}); x.drawImage(c,0,0,W,H);
  const d=x.getImageData(0,0,W,H).data, L=new Float32Array(W*H); for(let i=0;i<L.length;i++) L[i]=d[i*4]+d[i*4+1]+d[i*4+2];
  const B=blur(L,W,H,2); for(let i=0;i<L.length;i++) L[i]=Math.abs(L[i]-B[i]); return L;
}
function edgeCorr(A, B, W, H, rot){
  const m=Math.round(W*0.1); let sa=0,sb=0,n=0;
  const at=(x,y)=>rot?B[(H-1-y)*W+(W-1-x)]:B[y*W+x];
  for(let y=m;y<H-m;y++) for(let x=m;x<W-m;x++){ sa+=A[y*W+x]; sb+=at(x,y); n++; } sa/=n; sb/=n;
  let ab=0,aa=0,bb=0; for(let y=m;y<H-m;y++) for(let x=m;x<W-m;x++){ const a=A[y*W+x]-sa, b=at(x,y)-sb; ab+=a*b; aa+=a*a; bb+=b*b; }
  return ab/Math.sqrt(aa*bb+1e-9);
}
// how well cand matches ref the same way up (up) and turned half round (down)
export function matchUpDown(ref, cand){
  const W=96, H=134, A=edgeMap(ref,W,H), B=edgeMap(cand,W,H);
  return { up: edgeCorr(A,B,W,H,false), down: edgeCorr(A,B,W,H,true) };
}

// ---------- trim leftover table ----------
// Cards are shot on a white / off-white surface. If the outline came out a little loose, the warped card has a flat,
// pale, colourless strip along an edge. Walk in from each edge (in two halves, so the cut can tilt) while the line
// still looks like table, and move that edge in. full=false keeps an even white border (a card's printed border
// is the same width on opposite sides; table that leaked in usually isn't).
export function trimTable(src, corners, full=true){
  const c0=corners;
  for(let i=0;i<5;i++){ const n=trimOnce(src,corners,full); if(n===corners) break; corners=n; }
  return corners===c0 ? c0 : refine(src,corners);
}
function trimOnce(src, corners, full){
  const hm=homography([[0,0],[1,0],[1,1],[0,1]],corners);
  const map=(u,v)=>{const z=hm[6]*u+hm[7]*v+1; return [(hm[0]*u+hm[1]*v+hm[2])/z,(hm[3]*u+hm[4]*v+hm[5])/z];};
  const W=200, H=279, M=0.1, EW=Math.round(W*(1+2*M)), EH=Math.round(H*(1+2*M));
  const E=warp(src,[map(-M,-M),map(1+M,-M),map(1+M,1+M),map(-M,1+M)],EW,EH);
  const d=E.getContext('2d').getImageData(0,0,EW,EH).data;
  const ox=Math.round(W*M), oy=Math.round(H*M);
  const px=(x,y)=>{const i=((y+oy)*EW+(x+ox))*4; return [d[i],d[i+1],d[i+2]];};      // card coords (0..W, 0..H)
  // table colour: the band just outside the card, away from the corners
  const bg=[];
  for(let t=0.2;t<=0.8;t+=0.02){ for(const o of [-8,-12,-16]){ bg.push(px(Math.round(t*W),o),px(Math.round(t*W),H-1-o),px(o,Math.round(t*H)),px(W-1-o,Math.round(t*H))); } }
  const lum=p=>(p[0]+p[1]+p[2])/3, ls=bg.map(lum).sort((a,b)=>a-b), bL=ls[ls.length>>1];
  if(bL<150) return corners;                                       // not a light table: leave it
  const tabley=p=>{ const l=lum(p); return Math.max(...p)-Math.min(...p)<32 && l>bL*0.6 && l<Math.min(255,bL*1.12+10); };
  const lineIsTable=(pts)=>{ let n=0; const L=[]; for(const p of pts){ if(tabley(p)) n++; L.push(lum(p)); }
    L.sort((a,b)=>a-b); const spread=L[Math.floor(L.length*0.9)]-L[Math.floor(L.length*0.1)];
    return n>=pts.length*0.9 && spread<40; };
  // how far in the table reaches along one half of one side (in card px along that side's normal)
  const depth=(side,t0,t1)=>{
    const max=side%2===0?Math.round(H*0.08):Math.round(W*0.08); let dd=0;
    for(let k=0;k<max;k++){ const pts=[];
      for(let t=t0;t<=t1;t+=0.01){
        if(side===0) pts.push(px(Math.round(t*W),k)); else if(side===2) pts.push(px(Math.round(t*W),H-1-k));
        else if(side===3) pts.push(px(k,Math.round(t*H))); else pts.push(px(W-1-k,Math.round(t*H))); }
      if(lineIsTable(pts)) dd=k+1; else break; }
    return dd; };
  // sides: 0 top, 1 right, 2 bottom, 3 left; a = first half, b = second half
  const D=[0,1,2,3].map(s=>[depth(s,0.15,0.45),depth(s,0.55,0.85)]);
  if(!full){ for(const [s,o] of [[0,2],[1,3]]){ for(const h of [0,1]){
    const even=Math.min(Math.max(...D[s]),Math.max(...D[o]));         // the part both sides share: printed border, keep it
    D[s][h]=Math.max(0,D[s][h]-even); D[o][h]=Math.max(0,D[o][h]-even); } } }
  if(D.every(x=>!x[0]&&!x[1])) return corners;
  // new edges as lines in card units, then meet them
  const u=v=>v/W, w_=v=>v/H;
  const L=[
    [[0.3,w_(D[0][0])],[0.7,w_(D[0][1])]],
    [[1-u(D[1][0]),0.3],[1-u(D[1][1]),0.7]],
    [[0.7,1-w_(D[2][1])],[0.3,1-w_(D[2][0])]],
    [[u(D[3][1]),0.7],[u(D[3][0]),0.3]],
  ];
  const C=[0,1,2,3].map(k=>meet(...L[(k+3)%4],...L[k]));
  if(C.some(c=>!c)) return corners;
  return C.map(c=>map(c[0],c[1]));
}

// A card front lying upside down: the game's fronts have a strongly coloured type band along the bottom edge and a
// plain dark / silver strip along the top. Only says yes when that is clearly reversed; otherwise leaves it alone.
export function frontUpsideDown(can){
  const W=180, H=251, t=document.createElement('canvas'); t.width=W; t.height=H;
  const x=t.getContext('2d',{willReadFrequently:true}); x.drawImage(can,0,0,W,H); const d=x.getImageData(0,0,W,H).data;
  const sat=(y0,y1)=>{ let s=0,n=0; for(let y=y0;y<y1;y++) for(let xx=20;xx<W-20;xx++){ const i=(y*W+xx)*4; s+=Math.max(d[i],d[i+1],d[i+2])-Math.min(d[i],d[i+1],d[i+2]); n++; } return s/n; };
  const top=sat(3,14), bot=sat(H-14,H-3);
  return top>45 && top>bot*2.5;
}
