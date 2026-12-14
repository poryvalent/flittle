'use strict'
const $=s=>document.querySelector(s),list=s=>Array.from(document.querySelectorAll(s))
const reduce=matchMedia('(prefers-reduced-motion:reduce)'),small=matchMedia('(max-width:760px)'),compact=matchMedia('(max-width:940px)')
const motion=()=>!reduce.matches,ease='cubic-bezier(.21,.81,.22,1)'
const {graph,papers,files}=JSON.parse($('#datasets').textContent)
const nav=$('#chapters'),stops=list('main > section'),names=stops.map(s=>s.id)
let playing=false,intro=[],menuOpen=false,travel=0,active='',mode=0,pop=0,item=0,filter=0,edited=false,opener=null
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v))
const label=(id,txt)=>$('#'+id).textContent=txt
const seed=n=>()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296)
const svg=(x,y,r,fill='white',opacity=1)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+fill+'" opacity="'+opacity+'"/>'
function animate(el,px=12){
 if(!motion())return
 el.getAnimations().forEach(a=>a.cancel())
 el.animate([{opacity:0,transform:'translateY('+px+'px)'},{opacity:1,transform:'none'}],{duration:490,easing:ease})
}
function mark(g){
 const b=g.querySelector('button[aria-current],button[aria-pressed=true]'),i=g.querySelector('i')
 if(!b)return
 i.style.width=b.offsetWidth+'px';i.style.transform='translateX('+b.offsetLeft+'px)'
}
function pick(g,n){
 Array.from(g.querySelectorAll('button')).forEach((b,i)=>b.setAttribute('aria-pressed',String(i===n)))
 mark(g)
}
function menu(open){
 menuOpen=open
 nav.classList.toggle('open',open)
 $('#mobileMenu').setAttribute('aria-expanded',String(open))
 $('#mobileMenu use').setAttribute('href',open?'#close':'#menu')
}
$('#mobileMenu').onclick=()=>{menu(!menuOpen);if(menuOpen)nav.querySelector('[aria-current]').focus({preventScroll:true})}
document.addEventListener('click',e=>{if(!e.target.closest('header'))menu(false)})
history.scrollRestoration='manual'
function scene(id){
 if(active===id)return
 active=id
 for(const b of nav.querySelectorAll('button')){if(b.dataset.go===id)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')}
 mark(nav)
}
function scrollState(){
 $('header').classList.toggle('small',scrollY>80)
 if(!travel)scene(stops.slice(0,-1).filter(s=>s.getBoundingClientRect().top<innerHeight*.35).at(-1)?.id||'overview')
}
function save(){
 if(!$('dialog[open]'))history.replaceState({y:scrollY,mode,pop,item,filter},'')
}
function interrupt(){cancelAnimationFrame(travel);travel=0;if(playing)stopIntro();scrollState()}
function move(y,instant=false,after){
 cancelAnimationFrame(travel)
 const from=scrollY,dist=clamp(y,0,document.documentElement.scrollHeight-innerHeight)-from
 const duration=!motion()||instant||Math.abs(dist)<4?0:Math.min(1070,510+Math.abs(dist)*.148),start=performance.now()
 function frame(now){
  const t=duration?clamp((now-start)/duration):1
  scrollTo(0,from+dist*(t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2))
  if(t<1)travel=requestAnimationFrame(frame)
  else{travel=0;scrollState();save();after?.()}
 }
 frame(start)
}
function go(id,push=true,after){
 interrupt();menu(false)
 if(push){save();history.pushState({y:$('#'+id).offsetTop,pop,item,mode,filter},'','#'+id)}
 scene(id);move($('#'+id).offsetTop,false,after)
}
list('[data-go]').forEach(b=>b.onclick=()=>go(b.dataset.go))
addEventListener('scroll',scrollState,{passive:true})
for(const ev of ['wheel','pointerdown','touchstart'])addEventListener(ev,()=>{if(travel||playing)interrupt()},{passive:true})
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&menuOpen){menu(false);$('#mobileMenu').focus()}
 if(playing||travel)interrupt()
 const g=e.target.closest('.seg')
 if(g&&['ArrowLeft','ArrowRight'].includes(e.key)){
  e.preventDefault()
  const buttons=Array.from(g.querySelectorAll('button')),b=buttons[(buttons.indexOf(e.target)+(e.key==='ArrowLeft'?-1:1)+buttons.length)%buttons.length]
  b.focus({preventScroll:true});if(g!==nav)b.click()
 }
})
function stopIntro(){
 playing=false
 intro.forEach(a=>a.cancel());intro.length=0
 $('#pointers').replaceChildren()
 $('#entrance').hidden=true
}
function playIntro(){
 stopIntro()
 if(!motion()||scrollY>8)return
 const overlay=$('#entrance')
 playing=true;overlay.hidden=false
 function run(el,frames,delay,duration,easing=ease){
   const a=el.animate(frames,{duration,delay,easing,fill:'both'})
   intro.push(a);return a
 }
 run($('.flap'),[{transform:'skewX(0) scaleY(1)'},{transform:'skewX(-5deg) scaleY(.66)'}],0,525)
 run($('.paper'),[{transform:'none'},{transform:'translateY(-19px)'}],0,480)
 run($('.folder'),[{transform:'translate(-50%,-50%) scale(.96)'},{transform:'translate(-50%,-50%) scale(1.36)'}],40,880,'cubic-bezier(.55,0,.24,1)')
 run($('.floor'),[{transform:'scale(1)'},{transform:'scale(1.14)'}],0,950)
 run($('.portal'),[{clipPath:'inset(51% 50% 49% 50% round 32px)'},{clipPath:'inset(41% 40% 35% 40% round 42px)',offset:.3},{clipPath:'inset(0% 0% 0% 0% round 0px)'}],280,775,'cubic-bezier(.6,0,.14,1)')
 run(overlay,[{opacity:1},{opacity:0}],790,550)
 run($('header'),[{opacity:0,transform:'translateY(-10px)'},{opacity:1,transform:'none'}],995,625)
 run($('.universe'),[{opacity:0,transform:'scale(.92)'},{opacity:1,transform:'none'}],890,1140)
 const targets=list('.hero .copy > *')
 targets.forEach((el,i)=>{
   const delay=920+i*110
   const mask={maskImage:'linear-gradient(90deg,black 32%,transparent 50%)',maskSize:'320% 100%',maskRepeat:'no-repeat'}
   run(el,[{...mask,opacity:0,transform:'translateY(16px)',maskPosition:'78% 0'},{...mask,opacity:1,transform:'none',maskPosition:'0% 0'}],delay,730)
   const r=el.getBoundingClientRect()
   const dot=document.createElementNS('http://www.w3.org/2000/svg','svg')
   dot.setAttribute('viewBox','0 0 24 28')
   dot.innerHTML='<use href="#cursor" fill="'+['#fff','#bbb','#fff','#ddd'][i]+'" stroke="#191820" stroke-width="1.4" stroke-linejoin="round"/>'
   $('#pointers').append(dot)
   const x=r.left,y=r.top+r.height*.45,end=Math.min(r.right+3,innerWidth-22)
   const at=(x,y)=>'translate3d('+x+'px,'+y+'px,0) scale('+(small.matches?.61:.84)+')'
   run(dot,[{opacity:0,transform:at(x-14,y+5)},{opacity:.85,transform:at(x+22,y),offset:.15},{opacity:.88,transform:at(end-12,y-8),offset:.77},{opacity:0,transform:at(end+16,y-18)}],delay-25,690)
 })
 run($('.hero-base'),[{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}],1410,710).onfinish=stopIntro
}

$('#replay').onclick=()=>go('overview',false,playIntro)
const canvas=$('#network'),ctx=canvas.getContext('2d'),space=$('.universe'),dots=list('.sat')
let w=0,h=0,scale=1,tick=0,raf=0,lastTime=0,pause=false,inFrame=true,drag=false,mouseX=0,rot=0,turn=0,hover=-1
const rnd=seed(8421),norm=()=>rnd()+rnd()+rnd()-1.5,TAU=Math.PI*2
// A decorative network serves as a map of the four samples. Only the evidence explorer encodes data.
const hubs=[[-.46,-.43,.22],[.48,-.26,-.1],[-.32,.41,-.21],[.45,.36,.21]]
const points=[],links=[],orbits=[]
for(let i=0;i<1420;i++){
 const a=TAU*rnd(),z=rnd()*2-1,r=Math.sqrt(1-z*z),s=.87+.045*Math.cos(6*a+z*3)+.095*norm()
 const x=r*Math.cos(a)*s,y=r*Math.sin(a)*s
 points.push([x,y,z*s,rnd()**4*1.7+.28])
}
for(let j=0;j<4;j++){
 const [x,y,z]=hubs[j]
 for(let k=0;k<118;k++)points.push([x+norm()*.29,y+norm()*.29,z+norm()*.35,.35+rnd()**3*1.45])
}
for(let j=0;j<points.length;j++){
 const a=points[j]
 for(let k=0;k<j;k++){
  const b=points[k],dx=a[0]-b[0],dy=a[1]-b[1],dz=a[2]-b[2],d=dx*dx+dy*dy+dz*dz
  if(d<.021&&(j<1420||rnd()<.22))links.push([j,k])
 }
}
for(let i=0;i<92;i++){
 const a=rnd()*TAU,b=a+.9+rnd()*2.4,off=.72+rnd()*.27
 orbits.push([a,b,off*(.6+rnd()*.44),rnd()-.5])
}
const projected=points.map(()=>[0,0,0])
function render(){
 if(!w||!h)return
 ctx.clearRect(0,0,w,h)
 const c=Math.cos(tick*.035+turn),s=Math.sin(tick*.035+turn),u=Math.sin(tick*.079)*.12
 const radius=Math.min(w*.456,h*.477),X=w*.508,Y=h*.51
 const shadow=ctx.createRadialGradient(X,Y,radius*.02,X,Y,radius*1.08)
 shadow.addColorStop(0,'#ffffff04');shadow.addColorStop(.72,'#ffffff0a');shadow.addColorStop(1,'#ffffff00')
 ctx.fillStyle=shadow;ctx.fillRect(0,0,w,h)
 for(let i=0;i<points.length;i++){
  const [x,y,z]=points[i],o=projected[i],p=z*c-x*s,k=(1+.16*p)*radius
  o[0]=X+(x*c+z*s)*k;o[1]=Y+(y+p*u)*k;o[2]=p
 }
 ctx.lineWidth=.62
 for(let band=0;band<3;band++){
  ctx.strokeStyle=['#ffffff15','#ffffff30','#ffffff54'][band]
  ctx.beginPath()
  for(const [i,j] of links){
   const a=projected[i],b=projected[j]
   if((a[2]<-.15?0:a[2]<.5?1:2)!==band)continue
   ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1])
  }
  ctx.stroke()
 }
 ctx.lineWidth=.65
 for(const [a,b,r,off] of orbits){
  const ph=tick*.035+turn,ax=X+Math.cos(a+ph)*radius*r,ay=Y+Math.sin(a+ph)*radius*r
  const bx=X+Math.cos(b+ph)*radius*r,by=Y+Math.sin(b+ph)*radius*r
  const cx=X+Math.cos((a+b)*.5+ph)*radius*(1+off),cy=Y+Math.sin((a+b)*.5+ph)*radius*(1+off)
  ctx.strokeStyle='#ffffff20';ctx.beginPath();ctx.moveTo(ax,ay);ctx.quadraticCurveTo(cx,cy,bx,by);ctx.stroke()
 }
 for(let i=0;i<points.length;i++){
  const [x,y,z]=projected[i],sz=points[i][3]*(.87+.4*z)*clamp(radius/290,.64,1.3)
  ctx.globalAlpha=clamp(.69+z*.4)
  ctx.beginPath();ctx.arc(x,y,sz,0,TAU);ctx.fillStyle='#fff';ctx.fill()
  if(sz>1.7){ctx.globalAlpha=.1;ctx.beginPath();ctx.arc(x,y,sz*2.8,0,TAU);ctx.fill()}
 }
 ctx.globalAlpha=1
 if(hover>=0){
  const button=dots[hover],x=button.offsetLeft,y=button.offsetTop
  ctx.strokeStyle='#ffffffa0';ctx.beginPath()
  for(let j=1420+hover*118;j<1420+(hover+1)*118;j+=7){ctx.moveTo(x,y);ctx.lineTo(projected[j][0],projected[j][1])}
  ctx.stroke()
 }
}
function loop(now){
 raf=0
 if(!inFrame||document.hidden||pause||!motion()||$('dialog[open]'))return
 if(now-lastTime>=31){if(!drag)tick+=Math.min((now-lastTime)*.001,.05);lastTime=now;render()}
 raf=requestAnimationFrame(loop)
}
function wake(){if(!raf)raf=requestAnimationFrame(loop)}
function fitNetwork(){
 w=canvas.clientWidth;h=canvas.clientHeight;scale=Math.min(devicePixelRatio||1,1.7)
 canvas.width=w*scale;canvas.height=h*scale;ctx.setTransform(scale,0,0,scale,0,0);render()
}
new ResizeObserver(fitNetwork).observe(space)
new IntersectionObserver(([v])=>{inFrame=v.isIntersecting;wake()}).observe(space)
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=true;mouseX=e.clientX;space.classList.add('dragging')}
canvas.onpointermove=e=>{if(!drag)return;turn+=(e.clientX-mouseX)*.007;mouseX=e.clientX;render()}
canvas.onlostpointercapture=()=>{drag=false;space.classList.remove('dragging')}
dots.forEach((btn,i)=>{
 btn.onmouseenter=()=>{hover=i;render()};btn.onmouseleave=()=>{hover=-1;render()}
 btn.onclick=()=>{save();choosePop(i);go('graph')}
})
$('#pause').onclick=()=>{
 pause=!pause
 const title=pause?'Play network':'Pause network'
 $('#pause').title=title;$('#pause').setAttribute('aria-label',title)
 $('#pause path').setAttribute('d',pause?'M7 5l11 7-11 7Z':'M8 5v14M16 5v14')
 wake()
}
reduce.addEventListener('change',()=>{interrupt();wake()})
document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing)stopIntro();else wake()})

// Four procedural illustrations accompany the research steps.
function drawStep(n){
 const random=seed(100),d=$('#diagram')
 let temp=''
 if(n===0){
  for(let j=0;j<25;j++)temp+='<circle cx="185" cy="150" r="'+(35+j*3.1)+'" stroke="white" opacity="'+(.1+j*.025)+'" fill="none" stroke-width=".7"/><circle cx="295" cy="150" r="'+(110-j*3.1)+'" stroke="white" opacity="'+(.75-j*.024)+'" fill="none" stroke-width=".7"/>'
  temp+=svg(185,150,4)+svg(295,150,4)
 }else if(n===1){
  for(let j=0;j<950;j++){
   const z=Math.sqrt(random()),a=random()*TAU
   temp+=svg(240+z*Math.cos(a)*150,150+z*Math.sin(a)*101,.45+random()**2*2,'white',.2+.8*random())
  }
 }else if(n===2){
  for(let j=0;j<52;j++){
   const y=j*3.4
   temp+='<path fill="none" stroke="white" opacity=".6" stroke-width=".7" d="M44 '+(72+y)+'Q205 '+(112+y/2)+' 241 152 T438 '+(54+y*1.12)+'"/>'
  }
 }else for(let j=0;j<12;j++)for(let i=0;i<20;i++)temp+=svg(i*17+78,j*17+57,4.8,'white',j*20+i<215?.9:.19)
 d.innerHTML=temp
 $('#sketch span').textContent=['01  /  The alternatives','02  /  The audience','03  /  The comparison','04  /  The field check'][n]
 animate(d)
}
const details=list('.steps details')
details.forEach((el,i)=>el.querySelector('summary').onclick=e=>{
 e.preventDefault()
 if(el.open)return
 details.forEach((row,n)=>row.open=i===n)
 drawStep(i);animate(el.querySelector('p'),5)
})
function changeMode(i,animated=true){
 mode=i;pick($('#modes'),i)
 $('.example').dataset.mode=i
 list('.questions p').forEach((p,j)=>{p.classList.toggle('chosen',i===j);p.setAttribute('aria-hidden',String(i!==j))})
 const options=[
 [['₹399','250 g · Ground','GROUND'],['₹449','250 g · Ground','GROUND']],
 [['Ground','250 g · ₹399','GROUND'],['Whole beans','250 g · ₹399','WHOLE BEANS']],
 [['Grown in Coorg','250 g · ₹399','COORG'],['Roasted today','250 g · ₹399','FRESH ROAST']]
 ][i]
 list('.pack').forEach((pack,j)=>{
  const [title,sub,face]=options[j]
  pack.querySelector('b').textContent=title;pack.querySelector('span').textContent=sub
  pack.querySelector('svg > text').textContent=face
 })
 if(animated){animate($('.questions'),7);animate($('.packs'),8)}
}
function connect(){
 const svg=$('#ties'),frame=svg.getBoundingClientRect(),vertical=small.matches
 const rect=el=>{const r=el.getBoundingClientRect();return {x:r.x-frame.x,y:r.y-frame.y,w:r.width,h:r.height}}
 const path=(first,last,on)=>{
  const a=rect(first),b=rect(last)
  const x1=a.x+a.w*(vertical?.5:1),y1=a.y+a.h*(vertical?1:.5),x2=b.x+b.w*(vertical?.5:0),y2=b.y+b.h*(vertical?0:.5)
  const mid=(x1+x2)*.5,my=y1+16
  const curve=vertical?'C'+x1+' '+my+' '+x2+' '+my+' '+x2+' '+y2:'C'+mid+' '+y1+' '+mid+' '+y2+' '+x2+' '+y2
  return '<path d="M'+x1+' '+y1+curve+'" fill="none" stroke="'+(on?'#f8f8f8':'#555')+'" stroke-width="'+(on?1.6:.9)+'"/>'
 }
 svg.innerHTML=path($('#source'),$('#sample'),true)+list('#topics button').map((b,i)=>path($('#sample'),b,i===item)).join('')
}
function chooseField(i,fx=true){
 item=i
 const p=graph[pop],v=p.fields[i]
 list('#topics button').forEach((b,n)=>b.setAttribute('aria-pressed',String(i===n)))
 label('fieldLabel',v.label)
 label('share',v.observed.toFixed(2)+'%')
 const group=v.n.toLocaleString('en-IN')+' '+p.unit
 label('meaning',pop<2?'Share of '+group+'.':'Weighted share with a recorded entry among '+group+'.')
 label('limit',[i>=2?'Developers could select several languages.':'This measures answers from volunteers in India.','Account status does not reveal who paid.','One household can record several beverages.','One household can record several beverages.'][pop])
 $('#related').onclick=()=>openSheet(v.paper)
 connect()
 if(fx)animate($('.insight'),7)
}
function choosePop(n,idx=0,fx=true){
 pop=n;pick($('#pops'),n)
 const p=graph[n]
 label('source',p.source+' ↗');$('#source').href=p.url
 label('sample',p.area)
 $('#topics').replaceChildren(...p.fields.map((v,i)=>{
  const b=document.createElement('button');b.type='button';b.textContent=v.label
  b.onclick=()=>{chooseField(i);save()};return b
 }))
 chooseField(idx,fx)
 if(fx)animate($('#branches'),6)
}
new ResizeObserver(connect).observe($('#branches'))
function cover(i){
 let drawing=''
 const r=seed(113)
 if(i===0){
  for(let n=0;n<120;n++){
   const y=n*2.65
   drawing+='<path d="M-5 '+(180+y)+' C190 '+(560-y*1.4)+',275 '+(37+y*.95)+',620 '+(-120+y*.87)+'" fill="none" stroke="white" stroke-opacity="'+(.95-.006*n)+'" stroke-width=".92"/>'
  }
 }else if(i===1){
  for(let j=0;j<3;j++)for(let k=0;k<48;k++)drawing+='<ellipse cx="'+(145+168*j)+'" cy="'+(186+Math.sin(j*2)*36)+'" rx="'+(12+k*2.4)+'" ry="'+(13+k*2.6)+'" stroke="white" fill="none" opacity="'+(.23+.64*k/48)+'" stroke-width=".82"/>'
 }else if(i===2){
  for(let n=0;n<1500;n++){const a=r()*TAU,rad=Math.sqrt(r())*138;drawing+=svg(290+1.25*Math.cos(a)*rad,178+Math.sin(a)*rad,.6+r()**2*2.4,'white',a<1.24?1:r()*.4+.1)}
 }else if(i===3){
  for(let n=0;n<58;n++){const x=n*10.6;drawing+='<path d="M'+x+' 340V'+(174+Math.sin(n*.19)*50+Math.cos(n*.061)*50+r()*30)+'" stroke="white" stroke-width="6" opacity="'+(.3+r()*.66)+'"/>'}
 }else for(let n=0;n<90;n++){drawing+='<path d="M0 '+(80+n*3)+' Q240 '+(n*3)+' 300 180 T600 '+(70+n*3)+'" fill="none" stroke="white" opacity=".55" stroke-width=".7"/>'}
 return '<svg aria-hidden="true" viewBox="0 0 600 360" preserveAspectRatio="xMidYMid slice">'+drawing+'</svg>'
}
const covers=papers.map((_,i)=>cover(i))
function library(n,fx=true){
 filter=n;pick($('#filters'),n)
 const out=$('#library')
 out.replaceChildren()
 papers.forEach((paper,i)=>{
  if(n&&paper.kind!==['','Study','Method'][n])return
  const el=document.createElement('button');el.className='card'
  el.innerHTML='<span class="cover">'+covers[i]+'</span><span class="meta">'+paper.type+' &nbsp; / &nbsp; India</span><strong>'+paper.title+'</strong><span class="deck">'+paper.deck+'</span><span class="arrow" aria-hidden="true">↗</span>'
  el.onclick=()=>openSheet(paper.slug)
  out.append(el)
 })
 if(fx)animate(out)
}
for(const [g,fn] of [['modes',changeMode],['pops',choosePop],['filters',library]]){
 list('#'+g+' button').forEach((b,i)=>b.onclick=()=>{fn(i);save()})
}
function article(id){
 const info=papers.find(p=>p.slug===id)
 label('byline','Flittle Research    /    '+info.type+'    /    India')
 label('title',info.title)
 const raw=$('#articles').content.querySelector('article[slug="'+id+'"]')
 $('#contents').innerHTML=raw.innerHTML
 const download=$('#download')
 download.hidden=!files[id]
 if(files[id]){download.href=files[id];download.download='Flittle-'+id+'-India.csv'}
 $('#trace').onclick=()=>{
   leaveFor=()=>{choosePop(+info.pop,+info.field);go('graph')}
   dismiss()
 }
 $('#print').onclick=()=>window.print()
}
function prepare(){
 if(edited)return
 const demo=opener?.closest('#panels')
 $('#topic').selectedIndex=mode
 $('#audience').value=demo?'Regular coffee buyers in India':''
 $('#question').value=demo?$('.questions .chosen').textContent:''
}
let leaveFor=null
function openSheet(id,push=true){
 interrupt();menu(false)
 const sheet=id==='brief'?$('#brief'):$('#reader')
 opener=document.activeElement
 if(id==='brief')prepare();else article(id)
 if(push){save();history.pushState({...history.state,detail:id},'','#'+id)}
 sheet.getAnimations().forEach(a=>a.cancel())
 sheet.showModal();sheet.scrollTop=0
 if(motion())sheet.animate([{opacity:0,transform:'translateY(28px) scale(.982)'},{opacity:1,transform:'none'}],{duration:420,easing:ease})
}
function dismiss(){if(history.state?.detail)history.back();else closeSheet()}
function closeSheet(immediate=false){
 const sheet=$('dialog[open]')
 if(!sheet)return
 sheet.getAnimations().forEach(a=>a.cancel())
 function done(){
   sheet.close()
   if(opener?.isConnected)opener.focus({preventScroll:true})
   const f=leaveFor;leaveFor=null;f?.();wake()
 }
 if(immediate||!motion()){done();return}
 sheet.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translateY(12px) scale(.986)'}],{duration:215,easing:ease}).onfinish=done
}
list('[data-sheet]').forEach(b=>b.onclick=()=>openSheet('brief'))
list('dialog').forEach(d=>{
 d.oncancel=e=>{e.preventDefault();dismiss()}
 d.querySelector('.close').onclick=dismiss
 d.onclick=e=>{const r=d.getBoundingClientRect();if(e.target===d&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))dismiss()}
})
$('.exit').onclick=()=>{if(active!=='publications')leaveFor=()=>go('publications');dismiss()}
$('#planner').oninput=()=>{edited=true;$('#planner small').textContent='Private preview. Nothing is submitted.'}
$('#planner').onsubmit=e=>{
 e.preventDefault()
 const brief=['Flittle | Synthetic Consumer Research','Study brief','','Comparison: '+$('#topic').value,'Audience: '+$('#audience').value.trim(),'Question: '+$('#question').value.trim(),'','Before launch','- Which alternatives should buyers see?','- What will stay the same between options?','- Which real customer data can we compare the result with?'].join('\r\n')
 const file=URL.createObjectURL(new Blob([brief],{type:'text/plain;charset=utf-8'}))
 const a=document.createElement('a');a.href=file;a.download='Flittle-study-brief.txt';a.click();setTimeout(()=>URL.revokeObjectURL(file),5000)
 $('#planner small').textContent='Brief prepared for download. Nothing was sent.'
}
function restore(s,first=false){
 const slug=location.hash.slice(1),id=names.includes(slug)?slug:papers.some(p=>p.slug===slug)?'publications':'overview'
 const dialog=s?.detail||(papers.some(p=>p.slug===slug)||slug==='brief'?slug:null)
 const was=!!$('dialog[open]')
 if(was)closeSheet(!!dialog)
 if(first||mode!==s?.mode)changeMode(s?.mode||0,false)
 if(first||pop!==s?.pop||item!==s?.item)choosePop(s?.pop||0,s?.item||0,false)
 if(first||filter!==s?.filter)library(s?.filter||0,false)
 const y=s?.y??$('#'+id).offsetTop
 if(dialog){scrollTo(0,y);scrollState()}
 else if(!was)move(y,first)
 if(dialog){
  if(first&&!s){history.replaceState({y,pop,item,mode,filter},'','#'+id);openSheet(dialog,true)}
  else openSheet(dialog,false)
 }
}
addEventListener('popstate',e=>{interrupt();restore(e.state)})
addEventListener('pagehide',()=>{save();stopIntro()})
function refresh(){
 list('.seg').forEach(mark);connect();scrollState()
}
addEventListener('resize',()=>{if(!compact.matches)menu(false);refresh()})
drawStep(0)
restore(history.state,true)
refresh();fitNetwork();wake()
if(!scrollY&&!$('dialog[open]')&&performance.getEntriesByType('navigation')[0]?.type!=='back_forward')playIntro()
else stopIntro()
document.fonts.ready.then(()=>{refresh();requestAnimationFrame(()=>document.documentElement.classList.remove('boot'))})
