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
let lastScore=0;
export function detectCorners(src){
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
  const par=(p,q)=>Math.abs(Math.sin(p.t-q.t))<0.17;
  const cands=[];
  for(let i=0;i<peaks.length;i++)for(let j=i+1;j<peaks.length;j++){ if(!par(peaks[i],peaks[j])) continue;
    for(let k=0;k<peaks.length;k++)for(let l=k+1;l<peaks.length;l++){
      if(k===i||k===j||l===i||l===j||!par(peaks[k],peaks[l])) continue;
      if(Math.abs(Math.cos(peaks[i].t-peaks[k].t))>0.35) continue;
      const P=[inter(peaks[i],peaks[k]),inter(peaks[k],peaks[j]),inter(peaks[j],peaks[l]),inter(peaks[l],peaks[i])];
      if(P.some(p=>!p||p[0]<-w*.05||p[0]>w*1.05||p[1]<-h*.05||p[1]>h*1.05)) continue;
      const sd=m=>Math.hypot(P[(m+1)%4][0]-P[m][0],P[(m+1)%4][1]-P[m][1]);
      const s1=(sd(0)+sd(2))/2, s2=(sd(1)+sd(3))/2; if(Math.min(s1,s2)<Math.min(w,h)*0.15) continue;
      const ratio=Math.min(s1,s2)/Math.max(s1,s2); if(Math.abs(ratio-0.716)>0.14) continue;
      const sup=[0,1,2,3].map(m=>support(P[m],P[(m+1)%4]));
      const mean=(sup[0]+sup[1]+sup[2]+sup[3])/4, mn=Math.min(...sup);
      const area=Math.abs(P.reduce((a,p,m)=>{const q=P[(m+1)%4];return a+p[0]*q[1]-q[0]*p[1];},0))/2/N;
      cands.push({P,area,score:mean+0.5*mn-2.5*Math.abs(ratio-0.716)+0.3*Math.min(area,0.6),mn,lines:[peaks[i],peaks[j],peaks[k],peaks[l]]});
    }}
  if(!cands.length) return null;
  const pick=cands.reduce((a,b)=>b.score>a.score?b:a);
  if(pick.score<1.1) return null;
  lastScore=pick.score;
  // white-border check: if a parallel line sits just outside a side and the strip between is light
  // and neutral (the card's white edge, not table), move that side out to it
  const bL=(()=>{const v=[];const m=Math.max(2,Math.round(Math.min(w,h)*0.03));
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(x<m||y<m||x>=w-m||y>=h-m)v.push(G.L[y*w+x]);v.sort((p,q)=>p-q);return v[v.length>>1];})();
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
      if(off<1.5||off>shortSide*0.09) continue;
      // sample the strip between the two lines along the side
      const EP=[[3,0],[1,2],[0,1],[2,3]][k], A=P0[EP[0]], B=P0[EP[1]]; const nx=Math.cos(ln.t)*(cs>0?-1:1), ny=Math.sin(ln.t)*(cs>0?-1:1);
      let sum=0,n=0,sup=0;
      for(let f=0.1;f<=0.9;f+=0.02){const x=A[0]+(B[0]-A[0])*f+nx*off*0.5, y=A[1]+(B[1]-A[1])*f+ny*off*0.5;
        const xi=Math.round(x),yi=Math.round(y); if(xi<0||yi<0||xi>=w||yi>=h) continue; sum+=G.L[yi*w+xi]; n++;
        const xo=Math.round(x+nx*off*0.5), yo=Math.round(y+ny*off*0.5); if(xo>=0&&yo>=0&&xo<w&&yo<h&&ED[yo*w+xo]) sup++;}
      if(!n) continue;
      if(sum/n>bL+15 && sup/n>0.35 && (!bestO||off>bestO.off)) bestO={t:ln.t,r:ln.r+off*(cs>0?-1:1),off};
    }
    if(bestO) sides[k]={t:bestO.t,r:bestO.r};
  }
  const PP=[inter(sides[0],sides[2]),inter(sides[2],sides[1]),inter(sides[1],sides[3]),inter(sides[3],sides[0])];
  let P=(PP.every(Boolean)?PP:pick.P).map(p=>[p[0]/G.sc,p[1]/G.sc]);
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
export function findCard(src){
  lastScore=0;
  const corners=detectCorners(src);
  if(!corners) return {corners:null,sure:false,area:0,score:0};
  const area=Math.abs(corners.reduce((a,p,i)=>{const q=corners[(i+1)%4];return a+p[0]*q[1]-q[0]*p[1];},0))/2/(src.width*src.height);
  return {corners,area,score:lastScore,sure:area>=0.12&&lastScore>=1.4};
}
