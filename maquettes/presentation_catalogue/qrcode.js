/* =========================================================
   QR code (mode octet, correction M, versions 1 à 10) – sans dépendance
   ========================================================= */
const QR = (() => {
  const ECC = [-1,10,16,26,18,24,16,18,22,22,26], BLK = [-1,1,1,1,2,2,4,4,4,5,5];
  const raw = v => { let r=(16*v+128)*v+64; if (v>=2){ const n=Math.floor(v/7)+2; r-=(25*n-10)*n-55; if (v>=7) r-=36; } return r; };
  const dataCw = v => Math.floor(raw(v)/8) - ECC[v]*BLK[v];
  const mul = (x,y) => { let z=0; for (let i=7;i>=0;i--){ z=(z<<1)^((z>>>7)*0x11D); z^=((y>>>i)&1)*x; } return z; };
  const divisor = d => { const r=new Array(d).fill(0); r[d-1]=1; let root=1;
    for (let i=0;i<d;i++){ for (let j=0;j<d;j++){ r[j]=mul(r[j],root); if (j+1<d) r[j]^=r[j+1]; } root=mul(root,2); } return r; };
  const remainder = (data, div) => { const r=div.map(()=>0);
    for (const b of data){ const f=b^r.shift(); r.push(0); div.forEach((c,i)=>{ r[i]^=mul(c,f); }); } return r; };
  return function encode(text){
    const bytes = [...new TextEncoder().encode(text)];
    let v=1; while (v<=10 && 4+(v<10?8:16)+bytes.length*8 > dataCw(v)*8) v++;
    if (v>10) throw new Error('URL trop longue pour le QR code');
    const bits=[]; const put=(val,n)=>{ for(let i=n-1;i>=0;i--) bits.push((val>>>i)&1); };
    put(4,4); put(bytes.length, v<10?8:16); bytes.forEach(b=>put(b,8));
    const cap=dataCw(v)*8; put(0, Math.min(4, cap-bits.length)); put(0, (8-bits.length%8)%8);
    for (let p=0xEC; bits.length<cap; p^=0xEC^0x11) put(p,8);
    const data=[]; for (let i=0;i<bits.length;i+=8) data.push(parseInt(bits.slice(i,i+8).join(''),2));
    // blocs + correction d'erreurs, entrelacés
    const nb=BLK[v], el=ECC[v], rawCw=Math.floor(raw(v)/8), nShort=nb-rawCw%nb, shortLen=Math.floor(rawCw/nb), div=divisor(el);
    const blocks=[]; for (let i=0,k=0;i<nb;i++){ const dat=data.slice(k,k+shortLen-el+(i<nShort?0:1)); k+=dat.length;
      const ecc=remainder(dat,div); if (i<nShort) dat.push(0); blocks.push(dat.concat(ecc)); }
    const cw=[]; for (let i=0;i<blocks[0].length;i++) blocks.forEach((b,j)=>{ if (i!==shortLen-el || j>=nShort) cw.push(b[i]); });
    // matrice
    const size=v*4+17, M=[...Array(size)].map(()=>Array(size).fill(false)), F=[...Array(size)].map(()=>Array(size).fill(false));
    const setF=(x,y,d)=>{ M[y][x]=d; F[y][x]=true; };
    for (let i=0;i<size;i++){ setF(6,i,i%2===0); setF(i,6,i%2===0); }
    const finder=(x,y)=>{ for(let dy=-4;dy<=4;dy++) for(let dx=-4;dx<=4;dx++){ const d=Math.max(Math.abs(dx),Math.abs(dy)), xx=x+dx, yy=y+dy;
      if (xx>=0&&xx<size&&yy>=0&&yy<size) setF(xx,yy,d!==2&&d!==4); } };
    finder(3,3); finder(size-4,3); finder(3,size-4);
    if (v>1){ const n=Math.floor(v/7)+2, step=Math.ceil((v*4+4)/(n*2-2))*2, pos=[6];
      for (let p=size-7; pos.length<n; p-=step) pos.splice(1,0,p);
      pos.forEach((a,i)=>pos.forEach((b,j)=>{ if ((i===0&&j===0)||(i===0&&j===n-1)||(i===n-1&&j===0)) return;
        for(let dy=-2;dy<=2;dy++) for(let dx=-2;dx<=2;dx++) setF(a+dx,b+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1); })); }
    const format=mask=>{ const d=(0<<3)|mask; let r=d; for(let i=0;i<10;i++) r=(r<<1)^((r>>>9)*0x537);
      const b=((d<<10)|r)^0x5412, g=i=>((b>>>i)&1)===1;
      for(let i=0;i<=5;i++) setF(8,i,g(i)); setF(8,7,g(6)); setF(8,8,g(7)); setF(7,8,g(8));
      for(let i=9;i<15;i++) setF(14-i,8,g(i)); for(let i=0;i<8;i++) setF(size-1-i,8,g(i));
      for(let i=8;i<15;i++) setF(8,size-15+i,g(i)); setF(8,size-8,true); };
    format(0);
    if (v>=7){ let r=v; for(let i=0;i<12;i++) r=(r<<1)^((r>>>11)*0x1F25); const b=(v<<12)|r;
      for(let i=0;i<18;i++){ const bit=((b>>>i)&1)===1, a=size-11+i%3, c=Math.floor(i/3); setF(a,c,bit); setF(c,a,bit); } }
    // placement des données en zigzag
    let i=0; for (let right=size-1; right>=1; right-=2){ if (right===6) right=5;
      for (let vert=0; vert<size; vert++) for (let j=0;j<2;j++){ const x=right-j, up=((right+1)&2)===0, y=up?size-1-vert:vert;
        if (!F[y][x] && i<cw.length*8){ M[y][x]=((cw[i>>>3]>>>(7-(i&7)))&1)===1; i++; } } }
    // masque : choix par pénalité simplifiée
    const cond=[(x,y)=>(x+y)%2===0,(x,y)=>y%2===0,(x,y)=>x%3===0,(x,y)=>(x+y)%3===0,(x,y)=>(Math.floor(x/3)+Math.floor(y/2))%2===0,
      (x,y)=>x*y%2+x*y%3===0,(x,y)=>(x*y%2+x*y%3)%2===0,(x,y)=>((x+y)%2+x*y%3)%2===0];
    const apply=m=>{ for(let y=0;y<size;y++) for(let x=0;x<size;x++) if(!F[y][x]&&cond[m](x,y)) M[y][x]=!M[y][x]; };
    const penalty=()=>{ let p=0, dark=0;
      for (let a=0;a<2;a++) for (let y=0;y<size;y++){ let run=1; for (let x=1;x<=size;x++){
        const c=x<size&&(a?M[x][y]===M[x-1][y]:M[y][x]===M[y][x-1]); if (c) run++; else { if (run>=5) p+=run-2; run=1; } } }
      for (let y=0;y<size-1;y++) for (let x=0;x<size-1;x++){ const c=M[y][x]; if (c===M[y][x+1]&&c===M[y+1][x]&&c===M[y+1][x+1]) p+=3; }
      M.forEach(r=>r.forEach(c=>{ if(c) dark++; })); p+=Math.floor(Math.abs(dark*20-size*size*10)/(size*size))*10; return p; };
    let best=0, bestP=Infinity;
    for (let m=0;m<8;m++){ apply(m); format(m); const p=penalty(); if (p<bestP){ bestP=p; best=m; } apply(m); }
    apply(best); format(best);
    return M;
  };
})();
function qrSVG(text, px){
  const M = QR(text), n = M.length, q = 4; let d = '';
  M.forEach((row,y)=>row.forEach((c,x)=>{ if (c) d += `M${x+q} ${y+q}h1v1h-1z`; }));
  // taille arrondie à un nombre entier de pixels par module : sinon les bords sont flous et la lecture échoue
  const w = (n+2*q) * Math.max(3, Math.round(px/(n+2*q)));
  return `<svg class="qr" viewBox="0 0 ${n+2*q} ${n+2*q}" width="${w}" height="${w}" role="img" aria-label="QR code vers ${esc(text)}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
