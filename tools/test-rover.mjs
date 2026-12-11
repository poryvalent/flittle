import {strict as assert} from 'node:assert';
import {createWordmarkPhysics} from '../lib/rover-wordmark.js';
import {createRoverDriver} from '../lib/rover-driver.js';
const start={x:500,y:630},end={x:500,y:60};
let frame=null,time=10;
globalThis.requestAnimationFrame=fn=>{frame=fn;return 1};
globalThis.cancelAnimationFrame=()=>frame=null;
globalThis.Element=class {};
globalThis.window=Object.assign(new EventTarget(),{innerHeight:900,scrollX:0,scrollY:0,scrollTo({top}){this.scrollY=top}});
globalThis.document=Object.assign(new EventTarget(),{hidden:false,querySelectorAll:()=>[]});
const classes=new Set();
const robot={style:{setProperty(){}},dataset:{},classList:{
  add(...names){names.forEach(n=>classes.add(n))},
  remove(...names){names.forEach(n=>classes.delete(n))},
  toggle(n,on){if(on)classes.add(n);else classes.delete(n)}
},getBoundingClientRect:()=>({height:100})};
const sprint=Object.assign(new EventTarget(),{setAttribute(k,v){this[k]=v}});
const stage={clientWidth:1000,clientHeight:1800,scrollTop:0,scrollLeft:0,clientTop:0,clientLeft:0,
  getBoundingClientRect:()=>({top:-window.scrollY,left:0}),
  querySelector:s=>s==='#hero'?{offsetHeight:900}:s==='[data-sprint]'?sprint:null};
const frames=[],reduced={matches:false};
const letters=[300,440,580].map(left=>{
  const values={};
  return {
    querySelector:()=>null,
    style:{setProperty:(k,v)=>values[k]=v,removeProperty:k=>delete values[k]},
    getBoundingClientRect:()=>({left,top:180-window.scrollY,width:120,height:180}),
    offset:axis=>parseFloat(values['--bump-'+axis]),
  };
});
const wordmark=createWordmarkPhysics({stage,parts:letters,reducedMotion:reduced});
const driver=createRoverDriver({stage,robot,folders:[],reducedMotion:reduced,onTick:f=>{
  frames.push(f);
  return wordmark.step(f);
}});
const tick=(n=150)=>{while(n--&&frame){const fn=frame;frame=null;fn(time+=34)}};
const key=(type,key,code)=>window.dispatchEvent(Object.assign(new Event(type),{key,code}));
const down=(k,c)=>key('keydown',k,c), up=(k,c)=>key('keyup',k,c);
driver.start();
down('w');
for(let i=0;i<30 && driver.getPosition().y>415;i++) tick(1);
assert(driver.getPosition().y>360,'rover is still approaching the letter');
assert(letters[1].offset('x')>0,'letter opens before the rover reaches its face');
tick();up('w');tick();
assert.equal(driver.getPosition().y,60,'keyboard passes through the wordmark');
assert(letters.every(l=>l.offset('x')===0 && l.offset('y')===0),'letters settle after passage');
let arrived=false;
driver.moveTo({x:500,y:260,onArrive(){arrived=true}});tick();
assert(arrived);assert.equal(driver.getPosition().y,260);
assert(letters[1].offset('x')>100,'parked rover has a clear gap');
assert(letters[2].offset('x')>0,'neighbour makes space');
assert(!frame,'parked rover and displaced letters sleep');
const parked=letters[1].offset('x');
wordmark.resize();driver.requestFrame();tick();
assert.equal(letters[1].offset('x'),parked,'resize keeps the resting position stable');
driver.moveTo(start);tick();
assert(letters.every(l=>l.offset('x')===0 && l.offset('y')===0));
driver.teleport({x:100,y:260});tick();
driver.moveTo({x:360,y:260});tick();
assert(Math.abs(letters[0].offset('y'))>130,'horizontal travel opens a vertical gap');
driver.reset();wordmark.reset();tick();
assert.equal(driver.getPosition().y,630);
assert(letters.every(l=>l.offset('x')===0 && l.offset('y')===0));
down('d');tick(2);
const normal=frames.at(-1).vx;
down('Shift','ShiftLeft');tick(2);
assert(Math.abs(frames.at(-1).vx/normal-1.8)<.001);
assert(classes.has('is-sprinting'));
down('Shift','ShiftRight');up('Shift','ShiftLeft');tick(2);assert(classes.has('is-sprinting'));
up('Shift','ShiftRight');up('d');tick();
assert(!classes.has('is-sprinting'));
driver.reset();
sprint.dispatchEvent(new Event('click'));
driver.moveTo({x:800,y:630});tick(2);
assert(classes.has('is-sprinting'));
window.dispatchEvent(new Event('blur'));
assert.equal(sprint['aria-pressed'],'false');
window.dispatchEvent(new Event('focus'));
driver.reset();
assert.equal(sprint['aria-pressed'],'false');
down('Shift','ShiftLeft');down('w');tick();up('w');up('Shift','ShiftLeft');tick();
assert.equal(driver.getPosition().y,60,'sprinting passes through letters');
assert(!frame,'parked rover sleeps');
driver.reset();
reduced.matches=true;
driver.moveTo({x:500,y:260});tick();
assert(Math.abs(letters[1].offset('x'))>100,'reduced motion clears the way without spring animation');
assert.equal(letters[1].offset('angle'),0);
assert(!frame);
driver.moveTo(end);tick();
assert.equal(driver.getPosition().y,60,'reduced motion still reaches the destination');
driver.reset();tick();
assert.equal(driver.getPosition().y,630);
assert(!classes.has('is-sprinting'));

const pans=[];
window.scrollTo=({top})=>{pans.push(top);window.scrollY=top};
reduced.matches=false;
window.scrollY=0;
driver.teleport({x:500,y:725});tick();
down('d');tick(5);up('d');tick();
driver.moveTo({x:620,y:815});tick();
assert.deepEqual(pans,[],'visible driving leaves the fitting hero framed');
window.scrollY=280;
driver.requestFrame();tick();
assert.equal(window.scrollY,280,'idle frames preserve free scrolling');
window.scrollY=0;
const catalogue={x:500,y:1161,section:'catalogue'};
const back={...start,section:'hero'};
function trip(target,expected,direction) {
  pans.length=0;
  let aligned=false;
  driver.moveTo({...target,speed:900,onArrive(){aligned=window.scrollY===expected}});
  tick();
  assert(aligned,'camera is aligned before the arrival callback');
  assert(pans.length>5,'guided pan spans multiple frames');
  assert(pans.slice(1).every((v,i)=>(v-pans[i])*direction>=0),'single continuous pan');
  assert(!frame,'camera sleeps on arrival');
}
trip(catalogue,900,1);
trip(back,0,-1);
window.scrollY=900;
trip(back,0,-1); // Manual scroll with the rover already at home.
driver.moveTo(catalogue);tick(5);
down('a');tick(2);up('a');tick();
assert(window.scrollY<900,'manual input cancels the guided camera');
driver.moveTo(catalogue);tick(4);
window.dispatchEvent(new Event('wheel'));
window.scrollY=330;
tick();
assert.equal(window.scrollY,330,'scrolling takes control back from a guided pan');
reduced.matches=true;
pans.length=0;
driver.moveTo(catalogue);tick(1);
assert.deepEqual(pans,[900],'reduced motion aligns immediately');
driver.moveTo(back);tick();
window.innerHeight=500;
driver.resize();
driver.moveTo({x:580,y:630});tick();
assert(window.scrollY>=180,'short screens reveal an offscreen rover');
assert(window.scrollY<=580);
driver.destroy();
wordmark.destroy();
console.log('Passed letter clearance, parking, return, resize, sprint, blur, reduced motion, idle, reset and camera checks.');
