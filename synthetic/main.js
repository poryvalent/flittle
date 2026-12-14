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

// Reveal each block as it crosses the viewport. Only a complete exit rearms it.
// Keep the sheet itself in normal flow so anchor and history positions stay exact.
const entrances=new Map()
function entrySide(rect){
 return rect.bottom<=0?-1:rect.top>=innerHeight?1:0
}
const incoming=new IntersectionObserver(entries=>{
 for(const {target:el,isIntersecting,boundingClientRect:r} of entries){
  const part=entrances.get(el)
  // The entrance transform can move its own target back over the threshold.
  // Measure its resting position once the animation releases the element.
  if(!part||part.animation)continue
  if(!isIntersecting){
   part.direction=entrySide(r)
   continue
  }
  const dir=part.direction
  part.direction=0
  if(!dir||!motion()||el.matches(':focus-within'))continue
  const k=small.matches ? .6 : 1
  const x=part.dx*dir*k,y=part.dy*dir*k
  // Shorten the stagger for navigation clicks.
  const fast=!!travel
  part.animation=el.animate([
    {opacity:.04,translate:x+'px '+y+'px'},
    {opacity:1,translate:'0px 0px'}
  ],{duration:fast?620:820,delay:part.delay*(fast ? .45 : 1),
     easing:'cubic-bezier(.19,.86,.25,1)',fill:'backwards'})
  part.animation.onfinish=part.animation.oncancel=()=>{
   part.animation=null
   if(el.isConnected)part.direction=entrySide(el.getBoundingClientRect())
  }
 }
})
function reveal(selector,dx,dy,delay=0){
 for(const el of list(selector)){
  if(entrances.has(el))continue
  entrances.set(el,{dx,dy,delay,direction:0,animation:null})
  incoming.observe(el)
 }
}
function revealCards(){
 for(const [el,part] of entrances){
  if(el.isConnected)continue
  part.animation?.cancel()
  incoming.unobserve(el)
  entrances.delete(el)
 }
 reveal('.card:first-child',0,56)
 reveal('.card:nth-child(even)',-44,38)
 reveal('.card:nth-child(odd):not(:first-child)',44,38,65)
}
function setupEntrances(){
 const vectors={approach:[0,64],panels:[-68,52],graph:[90,0],publications:[0,58]}
 for(const [id,[x,y]] of Object.entries(vectors)){
  reveal('#'+id+' .wrap > .label',x*.35,-24)
  reveal('#'+id+' .opening h2',x,y,25)
  reveal('#'+id+' .opening p',x*.8,y*.8,85)
 }
 reveal('#sketch',0,74)
 reveal('.steps',56,30,65)
 reveal('.demo > .copy',-56,48)
 reveal('.demo > .example',64,55,60)
 reveal('#pops',72,0)
 reveal('.atlas',96,0,35)
 reveal('#filters',0,40)
 reveal('#contact h2',-50,34)
 reveal('#contact p',0,36,40)
 reveal('#contact .primary',0,28,85)
}
function settleEntrances(){
 for(const part of entrances.values())part.animation?.cancel()
}
// Keyboard focus should never wait behind a delayed reveal.
document.addEventListener('focusin',e=>{
 for(let el=e.target;el;el=el.parentElement)entrances.get(el)?.animation?.cancel()
})

function scene(id){
 if(active===id)return
 active=id
 for(const b of nav.querySelectorAll('button')){if(b.dataset.go===id)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')}
 mark(nav)
}
function scrollState(){
 $('header').classList.toggle('small',scrollY>80)
 paintScenes()
 if(!travel)scene(stops.slice(0,-1).filter(s=>s.getBoundingClientRect().top<innerHeight*.35).at(-1)?.id||'overview')
}
function save(){
 if(!$('dialog[open]'))history.replaceState({y:scrollY,mode,pop,item,filter},'')
}
function interrupt(){
 cancelAnimationFrame(travel)
 travel=0
 stopWheel()
 if(playing)stopIntro()
 scrollState()
}
function move(y,instant=false,after){
 cancelAnimationFrame(travel)
 stopWheel()
 const from=scrollY,dist=clamp(y,0,document.documentElement.scrollHeight-innerHeight)-from
 const travelDistance=Math.abs(dist)
 const duration=!motion()||instant||travelDistance<4?0:Math.min(1480,430+Math.sqrt(travelDistance)*15)
 const start=performance.now()
 function frame(now){
  const t=duration?clamp((now-start)/duration):1
  // Cosine easing gives a gentle departure and a soft landing even on long trips.
  scrollTo(0,from+dist*(.5-.5*Math.cos(Math.PI*t)))
  if(t<1)travel=requestAnimationFrame(frame)
  else{travel=0;scrollState();save();after?.()}
 }
 if(duration)travel=requestAnimationFrame(frame)
 else frame(start)
}
function go(id,push=true,after){
 interrupt();menu(false)
 if(push){save();history.pushState({y:$('#'+id).offsetTop,pop,item,mode,filter},'','#'+id)}
 scene(id);move($('#'+id).offsetTop,false,after)
}
list('[data-go]').forEach(b=>b.onclick=()=>go(b.dataset.go))
addEventListener('scroll',scrollState,{passive:true})
// A critically damped spring smooths stepped mouse wheels. Trackpad gestures,
// touch, zoom, nested readers and keyboard scrolling retain native momentum.
let wheelFrame=0,goal=0,positionY=0,velocity=0,previousTime=0,nativeUntil=0
function stopWheel(){
 cancelAnimationFrame(wheelFrame)
 wheelFrame=0
 velocity=0
}
function coast(now){
 const dt=clamp((now-previousTime)/1000,0,.08)
 previousTime=now
 const w=17,err=positionY-goal,rate=velocity+w*err,decay=Math.exp(-w*dt)
 positionY=goal+(err+rate*dt)*decay
 velocity=(velocity-rate*w*dt)*decay
 if(Math.abs(goal-positionY)<.45&&Math.abs(velocity)<10){
  scrollTo(0,goal)
  stopWheel()
  return
 }
 scrollTo(0,positionY)
 wheelFrame=requestAnimationFrame(coast)
}
function wheel(e){
 if(e.ctrlKey||e.metaKey||e.shiftKey||e.defaultPrevented||!e.deltaY)return
 if(playing||travel)interrupt()
 if(!motion()||!e.cancelable||$('dialog[open]')||e.target.closest?.('input,textarea,select,[contenteditable]')){
  stopWheel()
  return
 }
 const now=performance.now(),mode=e.deltaMode
 if(e.deltaX||(!mode&&(Math.abs(e.deltaY)<48||!Number.isInteger(e.deltaY))))nativeUntil=now+190
 if(now<nativeUntil){stopWheel();return}
 const delta=e.deltaY*(mode===1?36:mode===2?innerHeight:1)
 const max=document.documentElement.scrollHeight-innerHeight
 if(!wheelFrame||Math.abs(scrollY-positionY)>2||delta*(goal-positionY)<0){
  // Discard residual travel on reversal, starting at the frame actually on screen.
  stopWheel()
  goal=positionY=scrollY
  previousTime=now-8
 }
 goal=clamp(goal+delta,0,max)
 if(!wheelFrame&&goal===scrollY)return
 e.preventDefault()
 if(!wheelFrame)wheelFrame=requestAnimationFrame(coast)
}
addEventListener('wheel',wheel,{passive:false})
for(const ev of ['pointerdown','touchstart'])addEventListener(ev,()=>{if(wheelFrame||travel||playing)interrupt()},{passive:true})
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&menuOpen){menu(false);$('#mobileMenu').focus()}
 if(playing||travel||wheelFrame)interrupt()
 const g=e.target.closest('.seg')
 if(g&&['ArrowLeft','ArrowRight'].includes(e.key)){
  e.preventDefault()
  const buttons=Array.from(g.querySelectorAll('button')),b=buttons[(buttons.indexOf(e.target)+(e.key==='ArrowLeft'?-1:1)+buttons.length)%buttons.length]
  b.focus({preventScroll:true});b.click()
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
 run($('header'),[{opacity:0,transform:'translateY(-12px) scale(.965)'},{opacity:1,transform:'none'}],965,680,'cubic-bezier(.21,.95,.3,1.1)')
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
 const yaw=tick*.04+turn // 0.04 radians per second plus manual drag.
 const c=Math.cos(yaw),s=Math.sin(yaw),u=Math.sin(tick*.079)*.12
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
  const ax=X+Math.cos(a+yaw)*radius*r,ay=Y+Math.sin(a+yaw)*radius*r
  const bx=X+Math.cos(b+yaw)*radius*r,by=Y+Math.sin(b+yaw)*radius*r
  const cx=X+Math.cos((a+b)*.5+yaw)*radius*(1+off),cy=Y+Math.sin((a+b)*.5+yaw)*radius*(1+off)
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
reduce.addEventListener('change',()=>{interrupt();settleEntrances();configureScenes();refresh();wake()})
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){stopWheel();if(playing)stopIntro();settleEntrances()}
 else wake()
})

// Keep the document scrollable. Each surface pins only after its last row
// is visible, while the following surface travels over it.
const passage=$('.passage'),field=$('#audienceField'),buyers=$('#buyers'),ink=buyers.getContext('2d')
const layers=list('main > *').map(track=>({
 track,face:track.querySelector(':scope > .wrap, :scope > .hero')||track,
 last:null
}))
const smooth=(a,b,x)=>{
 const t=clamp((x-a)/(b-a))
 return t*t*(3-2*t)
}
const heights=new ResizeObserver(entries=>{
 for(const {target,borderBoxSize} of entries){
  if(target===field){
   layers.find(layer=>layer.track===passage).last=null
   continue
  }
  const height=borderBoxSize?.[0]?.blockSize??target.offsetHeight
  target.style.setProperty('--surface-height',height+'px')
 }
 paintScenes()
})
function configureScenes(){
 heights.disconnect()
 document.documentElement.classList.toggle('scroll-scenes',motion())
 for(const layer of layers){
  const {face,track}=layer
  layer.last=null
  face.style.removeProperty('transform')
  face.style.removeProperty('opacity')
  face.style.removeProperty('pointer-events')
  face.style.removeProperty('--surface-height')
  if(motion()&&face!==track)heights.observe(face)
 }
 if(motion())heights.observe(field)
}
function paintScenes(){
 if(!motion())return
 const height=field.clientHeight
 if(!height)return
 // Read all landmarks before the first paint write. The tracks never transform.
 const progress=layers.map(({track})=>1+(scrollY-track.offsetTop)/height)
 layers.forEach((layer,i)=>{
  const {track,face}=layer
  const arrive=progress[i],leave=clamp(progress[i+1]||0)
  if(track===passage){
   if(arrive>0&&leave<1&&layer.last!==arrive){
    drawAudience(arrive)
    layer.last=arrive
   }
   return
  }
  const key=leave>0?1+leave:clamp(arrive)
  if(layer.last===key)return
  layer.last=key
  const enter=1-smooth(.04,.92,arrive)
  const exit=smooth(.06,.97,leave)
  const id=track.id
  // A quiet lateral shift on the graph and papers. All text stays level.
  const drift=id==='graph'?3:id==='publications'?-2:0
  const zoom=id==='panels'?0:id==='contact' ? .09 : .21
  const size=1-zoom*enter
  face.style.transform=enter&&zoom?'translate3d('+drift*enter+'%,0,0) scale('+size+')':''
  const arrival=id==='panels'?smooth(0,.38,arrive):1
  const fade=id==='approach'?smooth(.05,.84,leave):exit
  const alpha=arrival*(1-fade)
  face.style.opacity=alpha===1?'':String(alpha)
  face.style.pointerEvents=alpha<.15?'none':''
 })
}

// Tab can land in a pinned section that the next card has already covered.
// Reveal the control in its normal reading position without another animation.
document.querySelector('main').addEventListener('focusin',({target})=>{
 if(!motion()||!target.matches(':focus-visible'))return
 const face=target.closest('.wrap,.hero')
 if(!face)return
 const r=target.getBoundingClientRect()
 const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)
 if(r.top>84&&r.bottom<innerHeight&&target.contains(hit)&&+getComputedStyle(face).opacity>.6)return
 const bounds=face.getBoundingClientRect()
 const localY=(r.top-bounds.top)*face.offsetWidth/bounds.width
 const at=clamp(localY-innerHeight*.4,0,face.offsetHeight-field.clientHeight)
 scrollTo(0,face.parentElement.offsetTop+at)
})

// One marker per simulated buyer. The 25/25 split shows assignment to
// offers, never an estimate of how many people would buy either one.
const bag=$('.sample-bag'),study=$('.experiment'),groups=list('.cohort')
function drawAudience(t){
 const width=field.clientWidth,height=field.clientHeight
 if(!width||!height)return
 const dpr=Math.min(devicePixelRatio,2)
 const xres=Math.round(width*dpr),yres=Math.round(height*dpr)
 if(buyers.width!==xres||buyers.height!==yres){buyers.width=xres;buyers.height=yres}
 const expand=smooth(.46,1.07,t),release=smooth(1.46,2.17,t)
 const inset=(13-7.5*expand)*(1-release)
 const top=5.5*expand*(1-release),bottom=(54-48.5*expand)*(1-release)
 const corner=Math.min(34,width*.052)*(1-release)
 field.style.clipPath='inset('+top+'% '+inset+'% '+bottom+'% round '+corner+'px)'
 field.style.opacity=String(1-smooth(1.65,2.35,t))
 ink.setTransform(dpr,0,0,dpr,0,0)
 ink.clearRect(0,0,width,height)

 const portrait=width<=height,short=!portrait&&height<=560
 const pitch=portrait?Math.min(width*.049,height*.025):Math.min(width*.023,height*.042)
 const heading=smooth(short?.87:.76,1.04,t),offer=smooth(.96,1.18,t)
 const exit=smooth(1.57,1.96,t)
 const mid=width/2,spread=width*(portrait ? .23 : .27)
 const rowY=height*(portrait ? .685 : short ? .584 : .523)
 const centerY=height*(portrait ? .44 : short ? .63 : .61)
 const rise=height*.085*exit
 study.style.opacity=String(smooth(.29,.62,t)*(1-exit))
 study.style.transform='translateY('+(-rise*.6)+'px)'
 for(const line of study.querySelectorAll('.panel-question,p')){
  line.style.opacity=String(heading)
  line.style.transform='translateY('+(1-heading)*16+'px)'
 }
 bag.style.opacity=String(offer*(1-exit))
 bag.style.transform='translateY('+((1-offer)*32-rise)+'px) scale('+(.8+.2*offer)+')'
 groups.forEach((el,i)=>{
  const show=smooth(1+i*.045,1.21+i*.045,t)
  el.style.opacity=String(show*(1-exit))
  el.style.transform='translate('+((i?1:-1)*(1-show)*28)+'px,'+((1-show)*15-rise)+'px)'
 })

 // The wider population falls away as the example panel takes shape.
 const gather=smooth(.3,.82,t)
 ink.fillStyle='#fff'
 const gap=clamp(width/55,16,32)
 for(let i=0;i<height/gap+2;i++){
  for(let j=-2;j<width/gap+2;j++){
   const u=j*gap/width,v=i*gap/height
   const wave=Math.sin(5.6*u+v*2.8-2.3*t)
   const x=(j+.5*(i&1))*gap+Math.sin(4*v+t*1.8)*gap*1.6
   const y=gap*i+height*.055*wave
   const edge=smooth(.23,.5,Math.abs(u-.5))
   ink.globalAlpha=(.22+.07*wave)*((1-gather)*(1-smooth(.2,.55,t)*(1-edge))+.34*gather*edge)
   if(ink.globalAlpha<.005)continue
   ink.beginPath();ink.arc(x,y,gap*(.08+.021*wave-.023*(u-.5)),0,TAU);ink.fill()
  }
 }

 const startY=height*(.31+.13*expand)
 // All five rows share the vertical motion so they stay distinct on phones.
 const groupY=startY+(rowY-startY)*smooth(.67,1.06,t)
 ink.save()
 ink.translate(0,-rise)
 for(const side of [-1,1]){
  const target=mid+side*spread
  // Fine branches link the same pack to both groups.
  if(t>1.08){
   ink.lineWidth=.8
   ink.strokeStyle='#fff'
   ink.globalAlpha=.19*smooth(1.08,1.24,t)*(1-exit)
   for(let j=0;j<25;j++){
    const f=(j-12)/12
    const x0=mid+side*(portrait?pitch*.85:Math.min(height*.088,width*.06))
    const y0=centerY+(portrait?height*.048:f*pitch*.46)
    const x1=target+(portrait?f*pitch*2.2:-side*pitch*2.85)
    const y1=rowY+(portrait?-pitch*2.85:f*pitch*2.25)
    const x=(x0+x1)/2,y=(y0+y1)/2
    ink.beginPath();ink.moveTo(x0,y0)
    if(portrait)ink.bezierCurveTo(x0,y,x1,y,x1,y1)
    else ink.bezierCurveTo(x,y0,x,y1,x1,y1)
    ink.stroke()
   }
  }
  for(let j=0;j<25;j++){
   const row=Math.floor(j/5)-2,col=j%5-2
   const split=smooth(.71+(row+2)*.018,1.1+(row+2)*.018,t)
   const spacing=pitch*(.65+.35*gather)
   const x=mid+side*((2.5+col)*spacing+(spread-2.5*spacing)*split)
   const y=groupY+row*spacing
   const s=spacing
   ink.globalAlpha=gather*(1-exit)
   ink.beginPath();ink.arc(x,y-s*.152,s*.147,0,TAU);ink.fill()
   ink.beginPath()
   ink.moveTo(x-s*.285,y+s*.22)
   ink.bezierCurveTo(x-s*.285,y-s*.036,x+s*.285,y-s*.036,x+s*.285,y+s*.22)
   ink.quadraticCurveTo(x+s*.285,y+s*.29,x+s*.217,y+s*.29)
   ink.lineTo(x-s*.217,y+s*.29)
   ink.quadraticCurveTo(x-s*.285,y+s*.29,x-s*.285,y+s*.22)
   ink.fill()
  }
 }
 ink.restore()
}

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
 const [question,description]=[
  ['Would buyers pay ₹50 more?','Each group sees one price for the same 250 g bag. Buyers can say no.'],
  ['Ground or whole beans?','Both groups see a 250 g bag for ₹399. Only the grind changes.'],
  ['Which message matters more?','Each group sees one claim on the same ₹399 bag of coffee.']
 ][i]
 field.dataset.mode=i
 study.querySelector('.panel-question').textContent=question
 study.querySelector('p').textContent=description
 list('.pack').forEach((pack,j)=>{
  const [title,sub,face]=options[j]
  groups[j].querySelector('b').textContent=title
  pack.querySelector('b').textContent=title;pack.querySelector('span').textContent=sub
  pack.querySelector('svg > text').textContent=face
 })
 if(animated){animate($('.questions'),7);animate($('.packs'),8)}
}
function connect(){
 const svg=$('#ties'),frame=svg.getBoundingClientRect(),vertical=small.matches
 // The SVG paths use local coordinates even while the sheet is scaling.
 const factor=frame.width/svg.clientWidth||1
 const rect=el=>{const r=el.getBoundingClientRect();return {x:(r.x-frame.x)/factor,y:(r.y-frame.y)/factor,w:r.width/factor,h:r.height/factor}}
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
 revealCards()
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
 if(motion())sheet.animate([
  {opacity:0,transform:'translateY(18px) scale(.946)'},
  {opacity:1,offset:.55},
  {opacity:1,transform:'none'}
 ],{duration:440,easing:'cubic-bezier(.22,.9,.29,1.09)'})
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
list('dialog,dialog textarea').forEach(el=>{
 let hideThumb
 el.addEventListener('scroll',()=>{
  el.classList.add('scrolling')
  clearTimeout(hideThumb)
  hideThumb=setTimeout(()=>el.classList.remove('scrolling'),720)
 },{passive:true})
})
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
addEventListener('pagehide',()=>{save();interrupt();settleEntrances()})
function refresh(){
 list('.seg').forEach(mark);connect();scrollState()
}
addEventListener('resize',()=>{if(!compact.matches)menu(false);refresh()})
configureScenes()
drawStep(0)
restore(history.state,true)
refresh();fitNetwork();wake()
setupEntrances()
if(!scrollY&&!$('dialog[open]')&&performance.getEntriesByType('navigation')[0]?.type!=='back_forward')playIntro()
else stopIntro()
document.fonts.ready.then(()=>{refresh();requestAnimationFrame(()=>document.documentElement.classList.remove('boot'))})
