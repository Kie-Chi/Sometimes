/* 有时 · Sometimes —— mockup 共享舞台渲染器 v0.3（示意实现，非产品代码）
 * 示意数据、主题、手写字模拟、碎片场（含词云）排布、背景、组件目录、通用样式、自适应字号、Lint、找到你。 */
(function(){
const W=900,H=1500,M=24;
// 字体名不加引号（均为合法标识符序列），以便安全嵌入 style="" 与 SVG 属性
const SERIF='Source Han Serif SC,Noto Serif CJK SC,Songti SC,STSong,serif';
const KAI='LXGW WenKai,Kaiti SC,STKaiti,KaiTi,serif';
const SIZE={xs:20,s:28,m:40,l:64,xl:120,giant:320};
const THEMES={
  paper:{paper:"#f3efe6",ink:"#1b1b1b",accent:"#c8402a",muted:"#6b655c",label:"宣纸"},
  night:{paper:"#1f252d",ink:"#ece6d8",accent:"#e0a33a",muted:"#9aa3ad",label:"夜"},
  kraft:{paper:"#e8dcc4",ink:"#2a2118",accent:"#b3401f",muted:"#76664f",label:"牛皮"},
  celadon:{paper:"#e2eae4",ink:"#1d2b26",accent:"#2f6f62",muted:"#56665f",label:"青瓷"}};
const C={...THEMES.paper};
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));

/* ---------- 随机与噪声 ---------- */
function hashStr(s){let h=2166136261>>>0;for(const c of s){h^=c.codePointAt(0);h=Math.imul(h,16777619)}return h>>>0}
function rng(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function noise2(r){const N=64,g=new Float32Array(N*N);for(let i=0;i<g.length;i++)g[i]=r();const sm=t=>t*t*(3-2*t);
  const v=(x,y)=>g[((y%N)+N)%N*N+((x%N)+N)%N];
  const n=(x,y)=>{const xi=Math.floor(x),yi=Math.floor(y),xf=sm(x-xi),yf=sm(y-yi),a=v(xi,yi),b=v(xi+1,yi),c=v(xi,yi+1),d=v(xi+1,yi+1);return a+(b-a)*xf+(c-a)*yf+(a-b-c+d)*xf*yf};
  return(x,y)=>n(x,y)*.6+n(x*2.1,y*2.1)*.3+n(x*4.3,y*4.3)*.1}

/* ---------- 示意数据 ---------- */
const DATA={
  date:{d:27,m:11,month:"十一月",en:"NOV",weekday:"星期五",wk:"FRI",year:2026,no:331,lunar:"农历十月十九",gz:"丙午马年",jq:"小雪 · 第六日",cn:"十一月二十七日",dcn:"廿七"},
  sun:{rise:"07:13",set:"16:53"},
  stats:{fragments:1284,contributors:611,sites:17,glyphs:214},
  question:"明天想听你说：今年最想撤回的一句话？",
  yi:"早一站下车走回家",ji:"深夜撤回消息",rare:"蘸水笔",
  sentences:[
    {id:"frg_A1",text:"下班路上看见月亮，忽然原谅了今天。"},{id:"frg_B7",text:"风很冷，围巾借给了同事。"},
    {id:"frg_C3",text:"加班到九点，但有人等我回家。"},{id:"frg_D2",text:"今天的咖啡比昨天苦一点。"},
    {id:"frg_E5",text:"猫把我的耳机线咬断了。"},{id:"frg_F8",text:"年终总结写完了，虽然没人会看。"},
    {id:"frg_G1",text:"外婆打电话问我冷不冷。"},{id:"frg_H4",text:"银杏叶全落了，像谁打翻了一盒金子。"},
    {id:"frg_J9",text:"考完试走出教室，天已经黑了。"},{id:"frg_K6",text:"想吃烤红薯，想回家。"}],
  headline:[{text:"下班路上看见月亮",src:"frg_A1"},{text:"风很冷",src:"frg_B7"},{text:"但有人等我回家",src:"frg_C3"}],
  words:[["困",38],["降温",31],["月亮",22],["冷",19],["加班",16],["火锅",15],["周五",14],["想家",12],["围巾",11],["咖啡",10],["快递",9],["晚霞",9],
    ["失眠",8],["猫",8],["考试",7],["发呆",7],["暖气",7],["红薯",6],["地铁",6],["年终总结",6],["小雪",6],["慢慢来",5],["外婆",5],["散步",5],
    ["关机",4],["橘子",4],["银杏",4],["晴",4],["耳机",3],["被窝",3],["退烧",3],["日记",3],["撤回",3],["蘸水笔",1]],
  inks:{"困":37},
  glyphs:[["冷",6],["月",5],["好",4]],
  hours:[2,1,1,0,0,1,3,9,22,30,34,38,41,36,33,35,40,22,0,0,0,0,0,0]
};

/* ---------- 手写字（示意：关键笔画 + 每人不同的抖动/变形） ---------- */
const GK={
 "困":[[[52,40],[52,222]],[[52,40],[206,40],[206,222]],[[84,96],[174,96]],[[128,58],[128,198]],[[124,102],[78,168]],[[132,102],[180,160]],[[52,222],[206,222]]],
 "月":[[[82,36],[80,170],[50,228]],[[82,36],[186,36],[186,206],[160,226]],[[82,98],[186,98]],[[82,152],[186,152]]],
 "冷":[[[42,66],[64,88]],[[38,178],[76,140]],[[152,26],[92,104]],[[152,26],[226,104]],[[144,104],[160,120]],[[100,142],[192,142],[150,182]],[[150,172],[152,236]]],
 "好":[[[75,40],[64,80],[52,118],[75,131],[112,150]],[[102,95],[95,140],[75,180],[42,220]],[[28,138],[75,131],[125,122]],[[142,58],[180,54],[222,50],[205,72],[185,92]],[[184,95],[186,150],[187,210],[177,220],[165,212]],[[132,148],[185,142],[237,136]]]
};
function glyph(ch,pseed){const r=rng(pseed),ang=(r()-.5)*.16,sc=.84+r()*.18,dx=(r()-.5)*20,dy=(r()-.5)*20,sh=(r()-.5)*.14;
  const tf=([x,y])=>{x+=(r()-.5)*12;y+=(r()-.5)*12;let X=(x-128)*sc,Y=(y-128)*sc;X+=Y*sh;const c=Math.cos(ang),s=Math.sin(ang);return[128+X*c-Y*s+dx,128+X*s+Y*c+dy]};
  let t=0;return(GK[ch]||GK["好"]).map(k=>{const kp=k.map(tf),pts=[];
    for(let i=0;i<kp.length-1;i++){const a=kp[i],b=kp[i+1],L=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.max(2,Math.round(L/8));
      for(let j=0;j<n;j++){const u=j/n;t+=12+r()*6;pts.push([a[0]+(b[0]-a[0])*u+(r()-.5)*1.6,a[1]+(b[1]-a[1])*u+(r()-.5)*1.6,Math.round(t),Math.round(90+r()*140)])}}
    const l=kp[kp.length-1];t+=12;pts.push([l[0],l[1],Math.round(t),70]);t+=200+r()*150;return pts})}
function strokesPaths(strokes,w,color,op){let s="";for(const st of strokes){if(st.length<2)continue;
  s+='<path d="M'+st.map(p=>p[0].toFixed(1)+" "+p[1].toFixed(1)).join(" L")+'" fill="none" stroke="'+color+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round" opacity="'+op+'"/>'}return s}
const tr=(x,y,size,rot)=>'translate('+x.toFixed(1)+","+y.toFixed(1)+")"+(rot?" rotate("+rot.toFixed(1)+" "+(size/2).toFixed(1)+" "+(size/2).toFixed(1)+")":"")+" scale("+(size/256).toFixed(4)+")";
function glyphSVG(strokes,x,y,size,o={}){return '<g transform="'+tr(x,y,size,o.rot)+'"'+(o.src?' data-src="'+o.src+'"':"")+">"+strokesPaths(strokes,o.w||15,o.color||"currentColor",o.op??.9)+"</g>"}
function inkSVG(ch,count,x,y,size,o={}){let s='<g transform="'+tr(x,y,size,o.rot)+'" data-src="ink:'+ch+'">';
  const op=o.op??Math.min(.6,Math.max(.06,2.6/count));
  for(let i=0;i<count;i++){const g=glyph(ch,hashStr(ch)+i*7919);
    s+=o.fan?'<g transform="rotate('+((i-count/2)*o.fan).toFixed(2)+' 128 128)">'+strokesPaths(g,o.w||13,o.color||"currentColor",op)+"</g>":strokesPaths(g,o.w||13,o.color||"currentColor",op)}
  return s+"</g>"}

/* ---------- 碎片场：词云是它的一个变体 ----------
 * 可调：variant（预设）、content、mask（规整形 / blob 不规则 / glyph:字 / path 自定义轮廓）、edge（hard/soft/ragged）、
 *       packing、angles、scale、sizeRange、font、weight、palette、inkMode、density、flow、tilt */
const SANS='PingFang SC,Hiragino Sans GB,Microsoft YaHei,sans-serif';
const FONTS={serif:SERIF,kai:KAI,sans:SANS};
const FIELD_PRESETS={
  cloud:  {content:["words"],packing:"tight",angles:[0,0,0,90],scale:"sqrt",maxSize:.24,inkMode:"overlay",weight:"regular"},
  mixed:  {content:["words","glyphs","micro"],packing:"loose",angles:[0,0,0,90],scale:"pow",maxSize:.2,inkMode:"overlay",weight:"regular"},
  scatter:{content:["glyphs"],packing:"loose",angles:[0],scale:"linear",tilt:12,inkMode:"off",weight:"regular"}};
let _meas;function measure(t,size,fam,wt){_meas=_meas||document.createElement("canvas").getContext("2d");_meas.font=(wt||400)+" "+size+"px "+fam;return _meas.measureText(t).width}
function scalePath(d,w,h){let i=0;return d.replace(/-?\d*\.?\d+/g,n=>String(+n*(i++%2?h:w)))}
function maskFn(p,w,h,seed){const m=p.mask||"rect",cx=w/2,cy=h/2;
  if(m==="blob"){const r=rng(seed^0xb10b),amp=(p.irregularity??.4)*.28,hs=[2,3,4,5,7].map(k=>[k,r()*Math.PI*2,(r()*.7+.3)/k*2]);
    const rad=t=>1+amp*hs.reduce((s,[k,ph,a])=>s+a*Math.sin(k*t+ph),0)/1.6;
    return(x,y)=>{const dx=(x-cx)/(w/2*.88),dy=(y-cy)/(h/2*.88);return Math.hypot(dx,dy)<=rad(Math.atan2(dy,dx))}}
  if(m.startsWith("glyph:")){const ch=m.slice(6),q=4,gw=Math.ceil(w/q),gh=Math.ceil(h/q),cv=document.createElement("canvas");cv.width=gw;cv.height=gh;
    const x=cv.getContext("2d"),fs=Math.min(gw,gh)*1.05;x.font="900 "+fs+"px "+KAI;x.textAlign="center";x.textBaseline="middle";x.fillText(ch,gw/2,gh/2+fs*.04);
    const d=x.getImageData(0,0,gw,gh).data;return(px,py)=>{const ix=Math.floor(px/q),iy=Math.floor(py/q);return ix>=0&&iy>=0&&ix<gw&&iy<gh&&d[(iy*gw+ix)*4+3]>60}}
  if(m==="path"&&p.path){const P=new Path2D(scalePath(p.path,w,h)),x=document.createElement("canvas").getContext("2d");return(px,py)=>x.isPointInPath(P,px,py)}
  return{circle:(x,y)=>Math.hypot(x-cx,y-cy)<=Math.min(w,h)/2,
    ellipse:(x,y)=>((x-cx)/(w/2))**2+((y-cy)/(h/2))**2<=1,
    diamond:(x,y)=>Math.abs(x-cx)/(w/2)+Math.abs(y-cy)/(h/2)<=1,
    arch:(x,y)=>x>=0&&x<=w&&y<=h&&(y>=w/2||Math.hypot(x-cx,y-w/2)<=w/2)}[m]||((x,y)=>x>=0&&y>=0&&x<=w&&y<=h)}
function layoutField(w,h,props,seed){
  const p={...FIELD_PRESETS[props.variant||"mixed"],...props},r=rng(seed^0x51ed),nz=noise2(rng(seed^0x77)),cx=w/2,cy=h/2;
  const inside=maskFn(p,w,h,seed),core=(x,y)=>inside(cx+(x-cx)/.8,cy+(y-cy)/.8),edge=p.edge||"hard";
  const fits=(x,y,bw,bh)=>{const c=[inside(x,y),inside(x+bw,y),inside(x,y+bh),inside(x+bw,y+bh)].filter(Boolean).length;
    return inside(x+bw/2,y+bh/2)&&(edge==="ragged"?c>=2:c===4)};
  const has=k=>p.content.includes(k),gap=p.packing==="tight"?1:8,items=[],placed=[];
  if(has("micro"))DATA.sentences.forEach(s=>{let x,y,k=0;do{x=r()*w;y=r()*h}while(!inside(x,y)&&++k<80);const pts=[[x,y]];
    for(let i=0;i<70;i++){const a=nz(x*.005,y*.005)*Math.PI*4+(p.flow||0)*Math.PI/180;x+=Math.cos(a)*9;y+=Math.sin(a)*9;if(!inside(x,y))break;pts.push([x,y])}
    if(pts.length>20)items.push({k:"micro",pts,t:s.text,src:s.id})});
  const maxN=DATA.words[0][1],base=Math.sqrt(w*h)*.75,cap=Math.min(w,h)*.9,dens=p.density??.75,list=[];
  const sc=n=>p.scale==="linear"?n/maxN:p.scale==="log"?Math.log(1+n)/Math.log(1+maxN):p.scale==="sqrt"?Math.sqrt(n/maxN):Math.pow(n/maxN,.9);
  const sizeOf=(n,ink)=>p.sizeRange?p.sizeRange[0]+(p.sizeRange[1]-p.sizeRange[0])*(ink?1:sc(n)):base*(ink?Math.max(.18,p.maxSize*1.2):.03+(p.maxSize-.03)*sc(n));
  const famKeys=Object.keys(FONTS);
  if(has("words"))DATA.words.forEach(([t,n],i)=>{if(t!==DATA.rare&&i>4&&r()>dens+.2)return;
    const ink=p.inkMode!=="off"&&DATA.inks[t]?DATA.inks[t]:0,fk=p.font==="mixed"?famKeys[Math.floor(r()*3)]:(p.font||"serif");
    const wt=p.weight==="bold"?700:p.weight==="contrast"?(i<3?900:300):(n>=30||(p.variant==="cloud"&&i<6)?700:400);
    list.push({k:"word",t,n,ink,rank:i,fam:FONTS[fk],wt,src:t===DATA.rare?"frg_1xZ9":"w:"+t,size:Math.round(Math.min(cap,sizeOf(n,ink)))})});
  if(has("glyphs"))DATA.glyphs.forEach(([ch,c])=>{for(let i=0;i<c;i++)list.push({k:"glyph",ch,src:"frg_g_"+ch+"_"+i,strokes:glyph(ch,hashStr(ch)+i*104729),
    size:Math.round(Math.min(cap,(p.glyphSize||1)*base*(p.variant==="scatter"?.14+r()*.05:.075+r()*.04)))})});
  list.sort((a,b)=>b.size-a.size);
  list.forEach((it,idx)=>{const ang=it.k==="word"&&!it.ink&&idx>0?p.angles[Math.floor(r()*p.angles.length)]:0,vert=ang===90&&it.t.length>1;
    const rot=it.k==="glyph"&&p.tilt?(r()-.5)*2*p.tilt:0,a0=r()*Math.PI*2;
    // 放不下时逐步缩小重试，尽量保证每片碎片都在场（FR-CL-4）
    for(let tries=0;tries<4;tries++,it.size=Math.max(8,Math.round(it.size*.75))){let bw,bh,tw=0,th=0;
      if(it.k==="word"&&!it.ink){tw=measure(it.t,it.size,it.fam,it.wt);th=it.size*1.08;
        if(vert){bw=it.size*1.04;bh=it.size*1.04*it.t.length}else{const rd=Math.abs(ang)*Math.PI/180;bw=tw*Math.cos(rd)+th*Math.sin(rd);bh=tw*Math.sin(rd)+th*Math.cos(rd)}}
      else bw=bh=it.size;
      const ok=(x,y)=>fits(x,y,bw,bh)&&!placed.some(q=>!(x+bw+gap<q.x||q.x+q.w+gap<x||y+bh+gap<q.y||q.y+q.h+gap<y));
      const put=(x,y)=>{placed.push({x,y,w:bw,h:bh});Object.assign(it,{x,y,bw,bh,tw,vert,ang:vert?0:ang,rot,edgeFade:edge==="soft"&&!core(x+bw/2,y+bh/2)});items.push(it)};
      if(p.variant==="scatter"){for(let k=0;k<600;k++){const x=r()*(w-bw),y=r()*(h-bh);if(ok(x,y)){put(x,y);return}}}
      else for(let k=0;k<3600;k++){const a=a0+k*.17,rad=1.5*k*.17,x=cx+rad*Math.cos(a)-bw/2,y=cy+rad*Math.sin(a)*(h/w)-bh/2;if(ok(x,y)){put(x,y);return}}}});
  // 仅 mockup：把遮罩画成浅点阵，便于看清形状
  if(p.showMask){const pts=[];for(let y=4;y<h;y+=9)for(let x=4;x<w;x+=9)if(inside(x,y))pts.push([x,y]);items.unshift({k:"mask",pts})}
  return{items,p}}
function fieldSVG({items,p},w,h,uid){const maxN=DATA.words[0][1];let defs="",body="";
  const pal=p.palette||"mono",fillOf=it=>it.t===DATA.rare?C.accent:pal==="muted"?C.muted:pal==="accent-top"&&it.rank<3?C.accent:"currentColor";
  items.forEach((it,i)=>{const fade=it.edgeFade?.45:1;
    if(it.k==="mask"){body+='<g fill="'+C.accent+'" opacity=".22">'+it.pts.map(q=>'<circle cx="'+q[0]+'" cy="'+q[1]+'" r="1.6"/>').join("")+"</g>";return}
    if(it.k==="micro"){const id=uid+"m"+i;defs+='<path id="'+id+'" d="M'+it.pts.map(q=>q[0].toFixed(1)+" "+q[1].toFixed(1)).join(" L")+'"/>';
      body+='<text font-size="11" fill="'+C.muted+'" opacity=".6" font-family="'+KAI+'" data-src="'+it.src+'"><textPath href="#'+id+'" xlink:href="#'+id+'">'+esc(it.t)+"</textPath></text>"}
    else if(it.k==="glyph")body+=glyphSVG(it.strokes,it.x,it.y,it.size,{src:it.src,op:.82*fade,rot:it.rot});
    else if(it.ink)body+=inkSVG(it.t,it.ink,it.x,it.y,it.size,{color:pal==="accent-top"?C.accent:"currentColor"});
    else{const op=((it.t===DATA.rare?.9:pal==="mono"?.25+.55*it.n/maxN:.85)*fade).toFixed(2),fill=fillOf(it),
      attr=' font-size="'+it.size+'" fill="'+fill+'" opacity="'+op+'" font-family="'+it.fam+'" font-weight="'+it.wt+'"';
      if(it.vert)body+='<g data-src="'+it.src+'">'+[...it.t].map((ch,j)=>'<text x="'+it.x.toFixed(1)+'" y="'+(it.y+it.size*(j*1.04+.9)).toFixed(1)+'"'+attr+">"+esc(ch)+"</text>").join("")+"</g>";
      else{const mx=it.x+it.bw/2,my=it.y+it.bh/2;
        body+='<text data-src="'+it.src+'" x="'+(mx-it.tw/2).toFixed(1)+'" y="'+(my+it.size*.36).toFixed(1)+'"'+attr+(it.ang?' transform="rotate('+it.ang+" "+mx.toFixed(1)+" "+my.toFixed(1)+')"':"")+">"+esc(it.t)+"</text>"}}});
  return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 '+w+" "+h+'" width="'+w+'" height="'+h+'" style="position:absolute;left:0;top:0;overflow:visible">'+(defs?"<defs>"+defs+"</defs>":"")+body+"</svg>"}

/* ---------- 背景生成器（W,H 为当前画布） ---------- */
const hexA=(hex,a)=>{const n=parseInt(hex.slice(1),16);return"rgba("+(n>>16)+","+(n>>8&255)+","+(n&255)+","+a+")"};
const BG={
  plain(x,p,r,W,H){x.fillStyle=C.paper;x.fillRect(0,0,W,H);BG.grain(x,r,W,H)},
  "inkflow@1"(x,p,r,W,H){const nz=noise2(r),tint=p.tint||C.muted;x.fillStyle=C.paper;x.fillRect(0,0,W,H);
    for(let i=0;i<6;i++){const cx=r()*W,cy=r()*H,R=220+r()*320,g=x.createRadialGradient(cx,cy,0,cx,cy,R);g.addColorStop(0,hexA(tint,.06+r()*.06*(p.density||.6)*1.5));g.addColorStop(1,hexA(tint,0));x.fillStyle=g;x.fillRect(0,0,W,H)}
    x.lineWidth=1.1;for(let i=0;i<1400*(p.density||.6)*(W*H)/(900*1500);i++){let a=r()*W,b=r()*H;x.strokeStyle=hexA(tint,.04+r()*.04);x.beginPath();x.moveTo(a,b);
      for(let s=0;s<24;s++){const an=nz(a*.006,b*.006)*Math.PI*4+(p.flow||0)*Math.PI/180;a+=Math.cos(an)*8;b+=Math.sin(an)*8;x.lineTo(a,b)}x.stroke()}
    if(p.inkFrom){x.save();x.translate(W*.12+r()*W*.3,H*.25+r()*H*.3);x.scale(2.6,2.6);x.globalAlpha=.045;x.strokeStyle=tint;x.lineCap="round";x.lineWidth=14;
      for(const st of glyph(p.inkFrom,9)){x.beginPath();st.forEach((q,i)=>i?x.lineTo(q[0],q[1]):x.moveTo(q[0],q[1]));x.stroke()}x.restore()}
    BG.grain(x,r,W,H)},
  "ripple@1"(x,p,r,W,H){const tint=p.tint||C.muted;x.fillStyle=C.paper;x.fillRect(0,0,W,H);const cx=(p.center||[.8,.85])[0]*W,cy=(p.center||[.8,.85])[1]*H;
    DATA.hours.forEach((v,i)=>{const R=60+i*58;x.strokeStyle=hexA(tint,.05+v/41*.16);x.lineWidth=1+v/41*5;x.beginPath();x.arc(cx,cy,R,0,Math.PI*2);x.stroke()});
    const g=x.createRadialGradient(cx,cy,0,cx,cy,500);g.addColorStop(0,hexA(tint,.12));g.addColorStop(1,hexA(tint,0));x.fillStyle=g;x.fillRect(0,0,W,H);BG.grain(x,r,W,H)},
  "grain@1"(x,p,r,W,H){const tint=p.tint||C.muted;x.fillStyle=C.paper;x.fillRect(0,0,W,H);x.strokeStyle=hexA(tint,.12);x.lineWidth=1;
    const g=p.grid||75;for(let gx=36;gx<=W-36;gx+=g){x.beginPath();x.moveTo(gx,36);x.lineTo(gx,H-36);x.stroke()}for(let gy=36;gy<=H-36;gy+=g){x.beginPath();x.moveTo(36,gy);x.lineTo(W-36,gy);x.stroke()}
    BG.grain(x,r,W,H)},
  "stars@1"(x,p,r,W,H){x.fillStyle=C.paper;x.fillRect(0,0,W,H);const g=x.createRadialGradient(W*.7,H*.25,0,W*.7,H*.25,W*.9);g.addColorStop(0,hexA(p.tint||"#3b4a63",.55));g.addColorStop(1,hexA(p.tint||"#3b4a63",0));x.fillStyle=g;x.fillRect(0,0,W,H);
    // 每颗星是一位作者（示意 611 颗）
    for(let i=0;i<DATA.stats.contributors;i++){const s=r()*1.8+.4;x.fillStyle=hexA(C.ink,.15+r()*.5);x.beginPath();x.arc(r()*W,r()*H,s,0,Math.PI*2);x.fill()}BG.grain(x,r,W,H)},
  grain(x,r,W,H){for(let i=0;i<14000*(W*H)/(900*1500);i++){x.fillStyle=r()<.5?"rgba(0,0,0,.03)":"rgba(255,255,255,.06)";x.fillRect(r()*W,r()*H,1.4,1.4)}}
};

/* ---------- 自定义组件（示意：编辑部画的 SVG；真实实现中净化并栅格化后下发） ---------- */
const CUSTOM={
  moon:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160"><path d="M104 22a62 62 0 1 0 34 92A52 52 0 0 1 104 22z" fill="#c8402a" opacity=".85"/><g fill="#1b1b1b" opacity=".5"><circle cx="30" cy="30" r="2"/><circle cx="140" cy="40" r="1.5"/><circle cx="18" cy="120" r="1.5"/><circle cx="150" cy="140" r="2"/></g></svg>',
  moonNight:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160"><circle cx="80" cy="80" r="62" fill="#ece6d8" opacity=".12"/><path d="M104 22a62 62 0 1 0 34 92A52 52 0 0 1 104 22z" fill="#e0a33a" opacity=".9"/></svg>',
  leaves:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160"><g fill="#c8a23a" opacity=".8"><path d="M40 60c20-30 50-20 50 0s-30 30-50 0z"/><path d="M90 110c10-26 44-24 44-4s-30 26-44 4z"/><path d="M30 120c14-18 36-12 34 2s-22 18-34-2z"/></g></svg>'
};

/* ---------- 组件目录（每个组件都有多种 style，字号可用 token / 数字 / fit） ---------- */
const FS="font-size:var(--fs)";
const num=v=>typeof v==="number"?v:(SIZE[v]||null);
const R={
  mark(l){const s=l.props?.style||"rule",d=DATA.date;
    if(s==="seal")return'<div style="width:100%;height:100%;background:'+C.accent+';color:'+C.paper+';border-radius:8px;display:flex;align-items:center;justify-content:center;writing-mode:vertical-rl;font:700 '+Math.round(l.box[2]*.34)+'px '+SERIF+';letter-spacing:.1em">有时</div>';
    if(s==="corner")return'<div style="font:20px '+SERIF+';letter-spacing:.3em;color:'+C.muted+'">有时 · SOMETIMES　No.'+d.no+"</div>";
    if(s==="spine")return'<div style="height:100%;background:currentColor;display:flex;justify-content:center;padding-top:16px"><div style="writing-mode:vertical-rl;color:'+C.paper+';font:22px '+SERIF+';letter-spacing:.4em">有时 · SOMETIMES · No.'+d.no+"</div></div>";
    return'<div style="display:flex;justify-content:space-between;align-items:flex-end;height:100%;border-bottom:2px solid currentColor;font:22px '+SERIF+';letter-spacing:.2em;padding-bottom:6px"><b>有时 · SOMETIMES</b><span>公共刊</span><span>No.'+d.no+"</span></div>"},
  date(l){const p=l.props||{},s=p.style||"giant",d=DATA.date,h=l.box[3],w=l.box[2],day=p.numerals==="cn"?d.dcn:d.d;
    if(s==="stack")return'<div style="font:900 '+Math.round(h*.45)+'px/1.5 '+SERIF+';letter-spacing:-.02em">'+d.m+'<span style="color:'+C.accent+'">·</span>'+d.d+'</div><div style="font:26px '+SERIF+';margin-top:8px;letter-spacing:.15em">'+d.weekday+" · "+d.jq+"</div>";
    if(s==="vertical")return'<div style="writing-mode:vertical-rl;'+FS+';font-family:'+KAI+';line-height:1.3;letter-spacing:.12em;height:100%">'+d.cn+'<span style="font-size:.6em;color:'+C.accent+';margin-top:.6em">'+d.weekday+"</span></div>";
    if(s==="ring"){const D=Math.min(w,h);return'<div style="width:'+D+'px;height:'+D+'px;border:3px solid currentColor;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;margin:auto">'+
      '<div style="font:900 '+Math.round(D*(p.numerals==="cn"?.3:.42))+'px/1.3 '+SERIF+'">'+day+'</div><div style="font:'+Math.max(20,Math.round(D*.075))+'px/1.5 '+SERIF+';letter-spacing:.15em">'+d.month+' · <span style="color:'+C.accent+'">'+d.weekday+"</span></div></div>"}
    return'<div style="display:flex;align-items:flex-end;gap:24px;height:100%"><div style="font:900 '+Math.round(p.numerals==="cn"?Math.min(h*.5,w*.3):Math.min(h*.64,w*.4))+'px/1.5 '+SERIF+';letter-spacing:-.05em">'+day+'</div><div style="font:26px/1.55 '+SERIF+';padding-bottom:8px">'+d.month+" · "+d.en+'<br><b style="color:'+C.accent+'">'+d.weekday+"</b> · "+d.wk+"<br>"+d.year+"</div></div>"},
  almanac(l){const p=l.props||{},d=DATA.date,box=p.style==="boxed"?"border:1.5px solid currentColor;padding:10px;":"";
    if(p.direction==="h")return'<div style="'+box+'font:20px/1.6 '+SERIF+';color:'+C.muted+';letter-spacing:.1em">'+d.lunar+" · "+d.gz+' · <span style="color:'+C.accent+'">'+d.jq+"</span> · 日出 "+DATA.sun.rise+" · 日落 "+DATA.sun.set+"</div>";
    return'<div style="'+box+'writing-mode:vertical-rl;height:100%;font:20px/1.5 '+SERIF+';letter-spacing:.16em;'+(box?"":"border-left:1px solid "+C.muted+"55;padding-top:12px")+'"><div>'+d.lunar+'　'+d.gz+'　<span style="color:'+C.accent+';font-weight:700">'+d.jq+'</span></div><div style="color:'+C.muted+'">日出 '+DATA.sun.rise+'　日落 '+DATA.sun.set+"</div></div>"},
  headline(l){const p=l.props||{},v=p.direction==="v",f=p.font==="serif"?SERIF:KAI,lay=p.layout||"stack",n=DATA.headline.length;
    const dot=p.credit==="dots"?'<sup style="color:'+C.accent+';font-size:.45em;margin:0 .1em">●</sup>':"";
    const em=i=>(p.emphasis==="first"&&i===0)||(p.emphasis==="last"&&i===n-1)?"color:"+C.accent+";":"";
    const cap=p.credit==="count"||!p.credit?'<span style="display:block;font:20px '+SERIF+';color:'+C.muted+';letter-spacing:.15em;'+(v?"margin-top:1.2em":"margin-top:.6em")+'">集自 '+n+" 位读者的句子</span>":"";
    const piece=(x,i,extra)=>'<span data-src="'+x.src+'" style="'+em(i)+extra+'">'+esc(x.text)+(i<n-1?"，":"。")+dot+"</span>";
    if(lay==="scatter")return'<div style="position:relative;width:100%;height:100%;'+FS+';font-family:'+f+';line-height:1.3">'+DATA.headline.map((x,i)=>piece(x,i,"position:absolute;white-space:nowrap;"+(v?"writing-mode:vertical-rl;right:"+(i*100/n).toFixed(0)+"%;top:"+(i*14)+"%":"left:"+(i*14)+"%;top:"+(i*100/(n+.6)).toFixed(0)+"%"))).join("")+"</div>";
    const body=DATA.headline.map((x,i)=>piece(x,i,lay==="stack"?"display:block;":"")).join("");
    return'<div style="'+(v?"writing-mode:vertical-rl;height:100%;":"")+FS+";font-family:"+f+';line-height:1.3;letter-spacing:.06em">'+body+cap+"</div>"},
  field(l,ctx){const[, ,w,h]=l.box;return fieldSVG(layoutField(w,h,l.props||{},ctx.seed^hashStr(l.id)),w,h,ctx.uid+l.id)},
  ink(l){const p=l.props||{},ch=p.char||"困",n=DATA.inks[ch]||1,[, ,w,h]=l.box,capH=p.caption===false?0:60,s=Math.min(w,h-capH),lay=p.layout||"overlay";let svg="";
    if(lay==="grid"){const cols=Math.ceil(Math.sqrt(n*w/(h-capH))),rows=Math.ceil(n/cols),cs=Math.min(w/cols,(h-capH)/rows);
      for(let i=0;i<n;i++)svg+=glyphSVG(glyph(ch,hashStr(ch)+i*7919),(w-cols*cs)/2+(i%cols)*cs,Math.floor(i/cols)*cs,cs*.92,{w:16,op:.85});}
    else svg=inkSVG(ch,n,(w-s)/2,0,s,{w:12,fan:lay==="fan"?1.4:0});
    return'<svg viewBox="0 0 '+w+" "+h+'" width="'+w+'" height="'+h+'" style="position:absolute;inset:0">'+svg+"</svg>"+(capH?'<div style="position:absolute;left:0;right:0;bottom:0;text-align:center;font:28px '+SERIF+';letter-spacing:.2em">今天 <b style="color:'+C.accent+'">'+n+"</b> 个人写了这个字</div>":"")},
  text(l){const p=l.props||{},b=p.badge??((p.role==="yi"||p.role==="ji")?"circle":"none");
    const badge=b==="none"?"":'<span style="display:inline-block;width:1.5em;height:1.5em;line-height:1.5em;text-align:center;border-radius:'+(b==="circle"?"50%":"3px")+';color:'+C.paper+";background:"+(p.role==="ji"?(C[p.color]||C.ink):C.accent)+';font-size:.8em;margin-'+(p.direction==="v"?"bottom":"right")+':.5em;vertical-align:.1em"><span style="color:'+C.paper+'">'+(p.role==="ji"?"忌":"宜")+"</span></span>";
    return'<div style="'+FS+';line-height:1.5;font-family:'+(p.font==="serif"||p.role==="note"?SERIF:KAI)+";"+(p.role==="note"?"color:"+C.muted+";":"")+(p.direction==="v"?"writing-mode:vertical-rl;height:100%;":"")+'">'+badge+esc(p.text)+"</div>"},
  stat(l){const p=l.props||{},n=DATA.stats[p.which||"fragments"],lab=p.label||{fragments:"片碎片在这一页",contributors:"位作者",sites:"个站点",glyphs:"个手写字"}[p.which||"fragments"];
    let v=n.toLocaleString("en-US");
    if(p.style==="tally"){const k=Math.min(n,60);v='<span style="font-family:'+KAI+';font-weight:400;letter-spacing:.05em">'+"正".repeat(Math.floor(k/5))+["","一","丅","下","止"][k%5]+(n>60?"…":"")+"</span>"}
    return'<div style="'+FS+';font-weight:900;line-height:1.5;font-family:'+SERIF+'">'+v+'</div><div style="font:20px '+SERIF+';color:'+C.muted+';letter-spacing:.2em">'+(p.style==="tally"?n+" ":"")+esc(lab)+"</div>"},
  hours(l){const p=l.props||{},[, ,w,h]=l.box,mx=Math.max(...DATA.hours),st=p.style||"bars";let s="";
    if(st==="ring"){const cx=w/2,cy=(h-30)/2,R0=Math.min(w,h-30)*.22,R1=Math.min(w,h-30)*.48;
      DATA.hours.forEach((v,i)=>{const a=(i/24)*Math.PI*2-Math.PI/2,r1=R0+(R1-R0)*v/mx;s+='<line x1="'+(cx+R0*Math.cos(a)).toFixed(1)+'" y1="'+(cy+R0*Math.sin(a)).toFixed(1)+'" x2="'+(cx+r1*Math.cos(a)).toFixed(1)+'" y2="'+(cy+r1*Math.sin(a)).toFixed(1)+'" stroke="'+(i>=7&&i<17?C.accent:"currentColor")+'" stroke-width="'+(Math.PI*2*R0/24*.7).toFixed(1)+'" stroke-linecap="round"/>'});
      s+='<circle cx="'+cx+'" cy="'+cy+'" r="'+(R0*.8)+'" fill="none" stroke="currentColor" stroke-opacity=".3"/>'}
    else if(st==="line"){const pts=DATA.hours.map((v,i)=>(i*(w/23)).toFixed(1)+","+((h-34)-(h-44)*v/mx).toFixed(1)).join(" ");s='<polyline points="'+pts+'" fill="none" stroke="currentColor" stroke-width="3"/><rect x="'+(7*w/23)+'" y="0" width="'+(10*w/23)+'" height="'+(h-34)+'" fill="'+C.accent+'" opacity=".08"/>'}
    else{const bw=w/24;DATA.hours.forEach((v,i)=>{const bh=(h-44)*v/mx;s+='<rect x="'+(i*bw+bw*.15).toFixed(1)+'" y="'+((h-34)-bh).toFixed(1)+'" width="'+(bw*.7).toFixed(1)+'" height="'+bh.toFixed(1)+'" fill="'+(i>=7&&i<17?C.accent:"currentColor")+'" opacity=".85"/>'})}
    return'<svg viewBox="0 0 '+w+" "+h+'" width="'+w+'" height="'+h+'" style="position:absolute;inset:0">'+s+'</svg><div style="position:absolute;left:0;right:0;bottom:0;display:flex;justify-content:space-between;font:20px '+SERIF+';color:'+C.muted+'"><span>0</span><span>'+(st==="ring"?"每小时的投稿":w>=300?"日出 "+DATA.sun.rise+" — 日落 "+DATA.sun.set:"12")+"</span><span>24</span></div>"},
  shape(l){const p=l.props||{},col=C[p.stroke||"ink"],fill=p.fill?C[p.fill]:"none",[, ,w,h]=l.box,sw=p.width||2;let s;
    if(p.kind==="circle")s='<ellipse cx="'+w/2+'" cy="'+h/2+'" rx="'+(w/2-sw)+'" ry="'+(h/2-sw)+'" fill="'+fill+'" stroke="'+col+'" stroke-width="'+sw+'"/>';
    else if(p.kind==="rect")s='<rect x="'+sw/2+'" y="'+sw/2+'" width="'+(w-sw)+'" height="'+(h-sw)+'" fill="'+fill+'" stroke="'+col+'" stroke-width="'+sw+'"/>';
    else if(p.kind==="arc")s='<path d="M'+sw+" "+(h-sw)+" A"+(w/2-sw)+" "+(h-sw*2)+" 0 0 1 "+(w-sw)+" "+(h-sw)+'" fill="none" stroke="'+col+'" stroke-width="'+sw+'"/>';
    else if(p.kind==="dots"){s="";const g=p.gap||24;for(let y=g/2;y<h;y+=g)for(let x=g/2;x<w;x+=g)s+='<circle cx="'+x+'" cy="'+y+'" r="'+sw+'" fill="'+col+'"/>'}
    else s='<line x1="0" y1="'+h/2+'" x2="'+w+'" y2="'+h/2+'" stroke="'+col+'" stroke-width="'+sw+'"'+(p.dash?' stroke-dasharray="'+p.dash+'"':"")+"/>";
    return'<svg viewBox="0 0 '+w+" "+h+'" width="'+w+'" height="'+h+'" style="position:absolute;inset:0;overflow:visible">'+s+"</svg>"},
  custom(l){return'<img alt="" style="width:100%;height:100%" src="data:image/svg+xml,'+encodeURIComponent(CUSTOM[l.src]||"")+'">'},
  question(l){const p=l.props||{},st=p.style||"bar",q=esc(p.text||DATA.question),lab='<div style="font:20px '+SERIF+';color:'+C.muted+';letter-spacing:.3em">明日一问</div>';
    const stats=p.stats===false?"":'<div style="font:20px '+SERIF+';color:'+C.muted+';margin-top:8px">'+DATA.stats.fragments.toLocaleString("en-US")+" 片碎片 · "+DATA.stats.contributors+" 位作者 · "+DATA.stats.sites+" 个站点</div>";
    const body='<div style="'+FS+';line-height:1.4;font-family:'+KAI+';margin-top:6px">'+q+"</div>";
    if(st==="card")return'<div style="height:100%;border:2px solid currentColor;border-radius:4px;padding:14px 20px;background:'+hexA(C.ink,.04)+'">'+lab+body+stats+"</div>";
    if(st==="vertical")return'<div style="writing-mode:vertical-rl;height:100%;border-right:2px solid currentColor;padding-right:10px">'+lab+'<div style="'+FS+';line-height:1.4;font-family:'+KAI+';margin-right:6px">'+q+"</div></div>";
    if(st==="stamp")return'<div style="height:100%;border:3px double '+C.accent+';color:'+C.accent+';padding:10px 18px;display:flex;flex-direction:column;justify-content:center">'+'<div style="font:20px '+SERIF+';letter-spacing:.3em">明日一问</div><div style="'+FS+';line-height:1.4;font-family:'+KAI+'">'+q+"</div></div>";
    return'<div style="border-top:2px solid currentColor;padding-top:10px">'+lab+body+stats+"</div>"}
};
const DEFAULT_SIZE={headline:"l",text:"s",question:"m",stat:"l",date:"m"};

/* ---------- 编排示例 ---------- */
// 编辑部画的轮廓（单位坐标 0–1，按 box 缩放）：一只猫的头 —— 对应今天的「宜 给路过的猫起名」
const CAT="M0.14 0.36 L0.2 0.04 L0.4 0.24 Q0.5 0.2 0.6 0.24 L0.8 0.04 L0.86 0.36 Q0.99 0.62 0.84 0.84 Q0.5 1.04 0.16 0.84 Q0.01 0.62 0.14 0.36 Z";
const COMPOSITIONS={
  A:{name:"月亮 · 竖排",theme:"paper",looks:1,note:"大家在说「冷」和「月亮」：碎片场是一团不规则的墨（blob，边缘渐隐），集句竖排落在右侧，留出大片空白给夜色。",
    background:{generator:"inkflow@1",params:{tint:"#3a4a5c",density:.6,flow:30,inkFrom:"困"}},
    layers:[
      {id:"mark",type:"mark",box:[36,36,828,44],props:{style:"rule"}},
      {id:"date",type:"date",box:[36,110,470,300],props:{style:"giant"}},
      {id:"alm",type:"almanac",box:[800,110,64,620],props:{direction:"v"}},
      {id:"head",type:"headline",box:[490,450,300,640],props:{direction:"v",font:"kai",size:"l",layout:"stack"}},
      {id:"field",type:"field",box:[36,450,440,760],props:{variant:"mixed",mask:"blob",irregularity:.45,edge:"soft",density:.75,flow:30}},
      {id:"yi",type:"text",box:[520,1110,344,46],props:{role:"yi",text:DATA.yi,size:"s"}},
      {id:"ji",type:"text",box:[520,1166,344,46],props:{role:"ji",text:DATA.ji,size:"s"}},
      {id:"rare",type:"text",box:[520,1222,344,64],props:{role:"note",text:"冷词「蘸水笔」，今天只有一个人写下",size:"xs"}},
      {id:"q",type:"question",box:[36,1300,828,170],props:{text:DATA.question}}]},
  A0:{name:"月亮 · 第 1 轮（未通过）",theme:"paper",looks:0,note:"编辑部第 1 轮：集句压到日期上、宜落在碎片场深色区、一条短句越界且字号过小、集句旋转过大。工具返回问题后，第 2 轮修正为「月亮 · 竖排」。",
    background:{generator:"inkflow@1",params:{tint:"#3a4a5c",density:.6,flow:30,inkFrom:"困"}},
    layers:[
      {id:"mark",type:"mark",box:[36,36,828,44],props:{style:"rule"}},
      {id:"date",type:"date",box:[36,110,470,300],props:{style:"giant"}},
      {id:"alm",type:"almanac",box:[808,110,56,620],props:{direction:"v"}},
      {id:"head",type:"headline",box:[420,300,260,640],props:{direction:"v",font:"kai",size:"l",rotate:14}},
      {id:"field",type:"field",box:[36,450,480,760],props:{variant:"mixed",mask:"circle",density:.75,flow:30}},
      {id:"yi",type:"text",box:[140,980,330,46],props:{role:"yi",text:DATA.yi,size:"s"}},
      {id:"ji",type:"text",box:[540,1166,330,46],props:{role:"ji",text:DATA.ji,size:"s"}},
      {id:"rare",type:"text",box:[640,1224,300,40],props:{role:"note",text:"冷词「蘸水笔」",size:14}},
      {id:"q",type:"question",box:[36,1300,828,170],props:{text:DATA.question}}]},
  B:{name:"困 · 叠写",theme:"kraft",looks:2,note:"37 个人写了「困」：把他们的字叠成今天的主角，右侧是 37 份原迹的方阵；碎片场退成底部一条长卷（词、其余手写字和微缩句）；牛皮纸 + 稿纸格。",
    background:{generator:"grain@1",params:{grid:75}},
    layers:[
      {id:"date",type:"date",box:[36,40,560,200],props:{style:"stack"}},
      {id:"mark",type:"mark",box:[780,40,84,84],props:{style:"seal"}},
      {id:"ink",type:"ink",box:[90,250,480,560],props:{char:"困",layout:"overlay"}},
      {id:"grid",type:"ink",box:[610,300,254,460],props:{char:"困",layout:"grid",caption:false,opacity:.75}},
      {id:"head",type:"headline",box:[36,840,828,240],props:{direction:"h",font:"serif",size:"fit",layout:"flow",credit:"dots",emphasis:"last"}},
      {id:"field",type:"field",box:[36,1100,828,180],props:{variant:"cloud",content:["words","glyphs","micro"],mask:"rect",density:.9,angles:[0],palette:"accent-top",inkMode:"off",glyphSize:.8}},
      {id:"alm",type:"almanac",box:[36,1290,828,36],props:{direction:"h"}},
      {id:"q",type:"question",box:[36,1336,828,140],props:{text:DATA.question}}]},
  C:{name:"涟漪 · 横排",theme:"celadon",looks:1,note:"投稿集中在午后：用水纹记录每个小时的热度；碎片场是一只猫头的轮廓（编辑部自己画的 path，边缘参差），字体混排、词微微倾斜；集句散落置顶，右栏是 24 小时热度条和正字计数。",
    background:{generator:"ripple@1",params:{center:[.82,.62]}},
    layers:[
      {id:"head",type:"headline",box:[36,60,720,330],props:{direction:"h",font:"kai",size:"fit",layout:"scatter",credit:"count"}},
      {id:"date",type:"date",box:[800,48,64,560],props:{style:"vertical",size:"m"}},
      {id:"field",type:"field",box:[36,420,560,800],props:{variant:"mixed",mask:"path",path:CAT,edge:"ragged",density:.8,flow:-40,palette:"accent-top",font:"mixed",angles:[-20,0,0,20]}},
      {id:"stat",type:"stat",box:[620,630,250,150],props:{which:"sites",style:"tally",size:"m"}},
      {id:"hours",type:"hours",box:[620,420,170,190],props:{style:"bars"}},
      {id:"yi",type:"text",box:[620,820,250,46],props:{role:"yi",text:"早一站下车",size:"s",badge:"square"}},
      {id:"ji",type:"text",box:[620,876,250,46],props:{role:"ji",text:DATA.ji,size:"s",badge:"square"}},
      {id:"alm",type:"almanac",box:[620,950,250,190],props:{direction:"h",style:"boxed"}},
      {id:"mark",type:"mark",box:[36,1236,600,36],props:{style:"corner"}},
      {id:"q",type:"question",box:[36,1300,828,170],props:{text:DATA.question,style:"card",stats:false}}]},
  D:{name:"夜 · 词云月亮",theme:"night",looks:3,note:"日落后才装订，干脆做一张夜版：经典词云排进「月」字的字形里（粗细反差），手写字像星星一样散落在下方，日期套在圆环里，右侧是书脊和 24 小时环。",
    background:{generator:"stars@1",params:{tint:"#3b4a63"}},
    layers:[
      {id:"mark",type:"mark",box:[804,36,60,520],props:{style:"spine"}},
      {id:"date",type:"date",box:[36,40,250,250],props:{style:"ring",numerals:"cn"}},
      {id:"head",type:"headline",box:[320,60,450,240],props:{direction:"h",font:"kai",size:"fit",layout:"stack",credit:"dots",emphasis:"first"}},
      {id:"cloud",type:"field",box:[60,330,720,720],props:{variant:"cloud",content:["words","micro"],mask:"glyph:月",density:.95,palette:"accent-top",weight:"contrast",sizeRange:[16,150]}},
      {id:"moon",type:"custom",box:[690,600,150,150],src:"moonNight"},
      {id:"stars",type:"field",box:[36,1060,520,230],props:{variant:"scatter",mask:"rect"}},
      {id:"hours",type:"hours",box:[600,1060,264,230],props:{style:"ring"}},
      {id:"q",type:"question",box:[36,1310,828,160],props:{text:DATA.question,style:"bar",size:"m"}}]}
};

/* ---------- Lint ---------- */
const TEXTY=new Set(["mark","date","almanac","headline","text","stat","question","ink","hours"]);
function fingerprint(comp){const cat={date:"d",headline:"h",field:"f",ink:"i",question:"q",custom:"g",shape:"g",hours:"t",stat:"t"};let s="";
  for(let r=0;r<10;r++)for(let c=0;c<6;c++){const x=(c+.5)*W/6,y=(r+.5)*H/10;let hit=".";for(const l of comp.layers){const[a,b,w,h]=l.box;if(x>=a&&x<=a+w&&y>=b&&y<=b+h)hit=cat[l.type]||"t"}s+=hit}return s}
function similarity(a,b){const fa=fingerprint(a),fb=fingerprint(b);let m=0;for(let i=0;i<fa.length;i++)if(fa[i]===fb[i])m++;return m/fa.length}
function lint(comp,recent=[],measured={}){const L=comp.layers,issues=[],mb=l=>measured[l.id]?.box||l.box;
  const types=new Set(L.map(l=>l.type));["mark","date","field","question","headline"].forEach(t=>{if(!types.has(t))issues.push({rule:"L1",layer:"-",detail:"缺少必需组件 "+t})});
  L.forEach(l=>{const m=measured[l.id]?.box;if(!m||!TEXTY.has(l.type))return;const b=l.box,o=Math.max(b[0]-m[0],b[1]-m[1],m[0]+m[2]-b[0]-b[2],m[1]+m[3]-b[1]-b[3]);
    if(o>4)issues.push({rule:"L2",layer:l.id,detail:"内容溢出 box "+Math.round(o)+"px（实测 ["+m.map(Math.round).join(", ")+"]）"})});
  L.forEach(l=>{const[x,y,w,h]=mb(l);if(x<M||y<M||x+w>W-M||y+h>H-M)issues.push({rule:"L2",layer:l.id,detail:"越界：["+l.box.join(", ")+"] 超出安全边距 24"})});
  const T=L.filter(l=>TEXTY.has(l.type));
  for(let i=0;i<T.length;i++)for(let j=i+1;j<T.length;j++){const a=mb(T[i]),b=mb(T[j]),ow=Math.min(a[0]+a[2],b[0]+b[2])-Math.max(a[0],b[0]),oh=Math.min(a[1]+a[3],b[1]+b[3])-Math.max(a[1],b[1]);
    if(ow>2&&oh>2)issues.push({rule:"L3",layer:T[i].id,detail:"与 "+T[j].id+" 重叠 "+Math.round(ow)+"×"+Math.round(oh)})}
  L.forEach(l=>{const fs=measured[l.id]?.fs??num(l.props?.size);if(fs!=null&&fs<20)issues.push({rule:"L4",layer:l.id,detail:"字号 "+Math.round(fs)+" < 20"+(l.props?.size==="fit"?"（fit 已缩到下限仍放不下）":"")});
    const rot=l.props?.rotate||0;if(TEXTY.has(l.type)&&Math.abs(rot)>8)issues.push({rule:"L4",layer:l.id,detail:"文字旋转 "+rot+"° 超过 ±8°"})});
  const F=L.filter(l=>l.type==="field");T.filter(l=>l.type!=="ink"&&l.type!=="hours").forEach(t=>F.forEach(f=>{const a=t.box,b=f.box,ow=Math.min(a[0]+a[2],b[0]+b[2])-Math.max(a[0],b[0]),oh=Math.min(a[1]+a[3],b[1]+b[3])-Math.max(a[1],b[1]);
    if(ow>40&&oh>20)issues.push({rule:"L5",layer:t.id,detail:"落在碎片场 "+f.id+" 上，对比度约 3.1 < 4.5"})}));
  if(L.length>16)issues.push({rule:"L6",layer:"-",detail:"图层 "+L.length+" > 16"});
  if(F.length>3)issues.push({rule:"L6",layer:"-",detail:"field 图层 "+F.length+" > 3"});
  if(L.filter(l=>l.type==="custom").length>2)issues.push({rule:"L6",layer:"-",detail:"custom 超过 2 个"});
  // L8 覆盖：每种碎片都要有图层承载
  const content=new Set();F.forEach(f=>{const p={...FIELD_PRESETS[f.props?.variant||"mixed"],...f.props};p.content.forEach(c=>content.add(c))});
  const inkChars=new Set(L.filter(l=>l.type==="ink").map(l=>l.props?.char));
  const lost=content.has("glyphs")?[]:DATA.glyphs.map(g=>g[0]).filter(ch=>!inkChars.has(ch));
  if(lost.length)issues.push({rule:"L8",layer:"-",detail:"手写的「"+lost.join("」「")+"」没有任何图层承载（ink 只承载它自己的字）"});
  if(!content.has("words"))issues.push({rule:"L8",layer:"-",detail:"没有任何图层承载词"});
  if(!content.has("micro"))issues.push({rule:"L8",layer:"-",detail:"只有集句里的 "+DATA.headline.length+" 句在页上，其余 "+(DATA.sentences.length-DATA.headline.length)+" 句没有位置（需要一个含 micro 的碎片场）"});
  let maxSim=0,simWith="";recent.forEach(([k,c])=>{const s=similarity(comp,c);if(s>maxSim){maxSim=s;simWith=k}});
  if(maxSim>.72)issues.push({rule:"L7",layer:"-",detail:"与「"+simWith+"」版面相似度 "+(maxSim*100).toFixed(0)+"%"});
  const rules=[["L1","必需组件齐全"],["L2","画布内、边距 ≥ 24、不溢出"],["L3","文字组件互不重叠"],["L4","字号 ≥ 20、文字旋转 ≤ 8°"],["L5","文字对比度 ≥ 4.5"],["L6","图层 ≤ 16、field ≤ 3、custom ≤ 2"],["L7","与近 7 期不雷同"],["L8","每种碎片都有位置"]];
  return{ok:!issues.length,issues,maxSim,simWith,checks:rules.map(([r,label])=>({rule:r,label,pass:!issues.some(i=>i.rule===r)}))}}

/* ---------- 舞台 ---------- */
let UID=0;
function render(container,comp,o={}){
  Object.assign(C,THEMES.paper,typeof comp.theme==="string"?THEMES[comp.theme]:comp.theme||{});
  const[cw,ch]=comp.canvas||[W,H],width=o.width||450,sc=width/cw,seed=o.seed??hashStr("public|2026-11-27"),uid="s"+(UID++);
  container.innerHTML="";const wrap=document.createElement("div");wrap.className="sm-wrap";
  wrap.style.cssText="position:relative;overflow:hidden;width:"+width+"px;height:"+(ch*sc)+"px;background:"+C.paper;
  const stage=document.createElement("div");stage.className="sm-stage";
  stage.style.cssText="position:absolute;left:0;top:0;width:"+cw+"px;height:"+ch+"px;transform-origin:0 0;transform:scale("+sc+");transition:transform .7s cubic-bezier(.2,.8,.2,1);color:"+C.ink+";font-family:"+SERIF;
  const cv=document.createElement("canvas"),k=Math.min(2,(window.devicePixelRatio||1)*sc*1.2);cv.width=Math.round(cw*k);cv.height=Math.round(ch*k);cv.style.cssText="position:absolute;inset:0;width:100%;height:100%";
  const x=cv.getContext("2d");x.scale(k,k);const bg=comp.background||{generator:"plain"};(BG[bg.generator]||BG.plain)(x,bg.params||{},rng(seed),cw,ch);stage.appendChild(cv);
  wrap.appendChild(stage);container.appendChild(wrap);
  const fits=[];
  comp.layers.forEach(l=>{const p=l.props||{},el=document.createElement("div");el.className="sm-layer";el.dataset.id=l.id;el.dataset.type=l.type;
    const[a,b,w,h]=l.box;el.style.cssText="position:absolute;left:"+a+"px;top:"+b+"px;width:"+w+"px;height:"+h+"px;color:"+(C[p.color]||C.ink)+
      (p.opacity!=null?";opacity:"+p.opacity:"")+(p.rotate?";transform:rotate("+p.rotate+"deg)":"")+(p.blend?";mix-blend-mode:"+p.blend:"");
    const sz=p.size??DEFAULT_SIZE[l.type];el.style.setProperty("--fs",(num(sz)||40)+"px");if(sz==="fit")fits.push(el);
    el.innerHTML=R[l.type]?R[l.type](l,{seed,uid}):"";stage.appendChild(el)});
  // size:"fit" —— 从大到小试，直到内容放进 box（下限 20 交给 L4 判断）
  fits.forEach(el=>{let s=360;const er=()=>el.getBoundingClientRect();
    const over=()=>{const rg=document.createRange();rg.selectNodeContents(el);const rs=[...rg.getClientRects()],b=er();return rs.some(r=>r.width&&(r.left<b.left-1||r.right>b.right+1||r.top<b.top-1||r.bottom>b.bottom+1))};
    for(;s>12;s=Math.floor(s*.92)){el.style.setProperty("--fs",s+"px");if(!over())break}el.dataset.fs=s});
  const chrome=document.createElement("div");chrome.textContent="举报";chrome.title="举报入口由组件外框提供，不受编排控制";
  chrome.style.cssText="position:absolute;right:6px;bottom:4px;font:10px sans-serif;color:"+C.muted+";opacity:.7;text-decoration:underline;cursor:pointer;z-index:3";wrap.appendChild(chrome);
  let rings=[];
  function clear(){rings.forEach(r=>r.remove());rings=[];stage.style.transform="scale("+sc+")"}
  function locate(src,zoom=1.9){clear();const els=[...stage.querySelectorAll('[data-src="'+src+'"]')];if(!els.length)return false;
    const sr=stage.getBoundingClientRect(),cur=sr.width/cw;let cx=0,cy=0;
    els.forEach(el=>{const r=el.getBoundingClientRect(),bx=(r.left-sr.left)/cur,by=(r.top-sr.top)/cur,bw=r.width/cur,bh=r.height/cur;
      const ring=document.createElement("div");ring.className="sm-ring";ring.style.cssText="position:absolute;left:"+(bx-14)+"px;top:"+(by-14)+"px;width:"+(bw+28)+"px;height:"+(bh+28)+"px;border:5px solid "+C.accent+";border-radius:18px;box-shadow:0 0 0 9999px "+hexA(C.paper,.55)+";pointer-events:none";
      stage.appendChild(ring);rings.push(ring);cx+=bx+bw/2;cy+=by+bh/2});
    cx/=els.length;cy/=els.length;const s=sc*zoom,vw=width,vh=ch*sc;
    let tx=vw/2-cx*s,ty=vh/2-cy*s;tx=Math.min(0,Math.max(vw-cw*s,tx));ty=Math.min(0,Math.max(vh-ch*s,ty));
    stage.style.transform="translate("+tx+"px,"+ty+"px) scale("+s+")";return true}
  function annotate(on){stage.querySelectorAll(".sm-layer").forEach(el=>{el.style.outline=on?"3px dashed "+(TEXTY.has(el.dataset.type)?"#2b5d8a":"#c8402a"):"";el.style.outlineOffset="-2px";
    let tag=el.querySelector(":scope>.sm-tag");if(on&&!tag){tag=document.createElement("div");tag.className="sm-tag";tag.textContent=el.dataset.id+" · "+el.dataset.type+(el.dataset.fs?" · fit "+el.dataset.fs:"");
      tag.style.cssText="position:absolute;left:0;top:0;font:600 22px/1.3 sans-serif;color:#fff;background:"+(TEXTY.has(el.dataset.type)?"#2b5d8a":"#c8402a")+";padding:2px 8px;z-index:5;white-space:nowrap;writing-mode:horizontal-tb";el.appendChild(tag)}
    if(!on&&tag)tag.remove()})}
  function measureAll(){const sr=stage.getBoundingClientRect(),cur=sr.width/cw,out={};
    stage.querySelectorAll(".sm-layer").forEach(el=>{const rg=document.createRange();rg.selectNodeContents(el);
      const rs=[...rg.getClientRects(),...[...el.querySelectorAll("svg,img")].map(e=>e.getBoundingClientRect())].filter(r=>r.width>0&&r.height>0);
      if(!rs.length)return;const x0=Math.min(...rs.map(r=>r.left)),y0=Math.min(...rs.map(r=>r.top)),x1=Math.max(...rs.map(r=>r.right)),y1=Math.max(...rs.map(r=>r.bottom));
      out[el.dataset.id]={box:[(x0-sr.left)/cur,(y0-sr.top)/cur,(x1-x0)/cur,(y1-y0)/cur],fs:el.dataset.fs?+el.dataset.fs:undefined}});return out}
  return{wrap,stage,locate,clear,annotate,measure:measureAll}}

/* 单个组件的小样（用于组件目录） */
function renderLayer(container,layer,o={}){const w=o.w||360,h=o.h||260,pad=o.pad??20;
  return render(container,{canvas:[w,h],theme:o.theme||"paper",background:{generator:o.bg||"plain",params:o.bgParams||{}},
    layers:[{id:"x",...layer,box:layer.box||[pad,pad,w-pad*2,h-pad*2]}]},{width:o.width||180,seed:o.seed})}

window.Sometimes={W,H,SIZE,C,THEMES,DATA,COMPOSITIONS,FIELD_PRESETS,CAT,render,renderLayer,lint,fingerprint,similarity,glyph,glyphSVG,inkSVG,strokesPaths,hashStr,rng};
})();
