import {strict as assert} from 'node:assert';
import {createBarriers} from '../lib/rover-collisions.js';
import {createRoverDriver} from '../lib/rover-driver.js';
let seed=7;
const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const rects=[{left:280,top:170,width:220,height:200},{left:480,top:150,width:250,height:200}];
const clamp=({x,y})=>({x:Math.max(45,Math.min(955,x)),y:Math.max(60,Math.min(1740,y))});
const b=createBarriers(rects,100,clamp);
const start={x:500,y:630},end={x:500,y:60};
const route=b.route(start,end);
assert(route.length>1);assert.deepEqual(route.at(-1),end);
assert.equal(b.slide(start,end).y,413);
assert.equal(b.route(start,{x:500,y:200})[0].impact.index,0);
// The shared corner is slightly nearer than the top edge of both boxes.
assert.deepEqual(b.recover({x:500,y:200}),{x:442,y:124});
assert.equal(b.slide(start,{x:590,y:50}).x,590);
for(let i=0;i<2000;i++){
 const p=b.recover(clamp({x:random()*1000,y:random()*900}));
 const q=b.recover(clamp({x:random()*1000,y:random()*900}));
 let prev=p;
 for(const next of b.route(p,q)){
  for(let n=1;n<=10;n++){
   const x=prev.x+(next.x-prev.x)*n/10,y=prev.y+(next.y-prev.y)*n/10;
   assert(!rects.some(r=>x>r.left-38+1e-7&&x<r.left+r.width+38-1e-7&&y>r.top-46+1e-7&&y<r.top+r.height+43-1e-7));
  }
  prev=next;
 }
 assert.equal(prev.x,q.x);assert.equal(prev.y,q.y);
}
let frame=null,time=10;
globalThis.requestAnimationFrame=fn=>{frame=fn;return 1};
globalThis.cancelAnimationFrame=()=>frame=null;
globalThis.Element=class {};
globalThis.window=Object.assign(new EventTarget(),{innerHeight:900,scrollX:0,scrollY:0,scrollTo({top}){this.scrollY=top}});
globalThis.document=Object.assign(new EventTarget(),{hidden:false,querySelectorAll:()=>[]});
const robot={style:{setProperty(){}},dataset:{},classList:{add(){},remove(){},toggle(){}},getBoundingClientRect:()=>({height:100})};
const stage={clientWidth:1000,clientHeight:1800,scrollTop:0,scrollLeft:0,clientTop:0,clientLeft:0,getBoundingClientRect:()=>({top:-window.scrollY,left:0}),querySelector:s=>s==='#hero'?{offsetHeight:900}:null};
const bumps=[];
const obstacles={bounds:rects,bump(i){bumps.push(i)}};
const driver=createRoverDriver({stage,robot,folders:[],obstacles});
const tick=(n=150)=>{while(n--&&frame){const fn=frame;frame=null;fn(time+=34)}};
const key=(type,key)=>window.dispatchEvent(Object.assign(new Event(type),{key}));
driver.start();driver.setSpeedMultiplier(2);
key('keydown','w');tick();key('keyup','w');tick();
assert.equal(driver.getPosition().y,413);assert.deepEqual(bumps,[0]);
key('keydown','d');tick();key('keyup','d');tick();
assert(driver.getPosition().x>850);
driver.moveTo(end);tick();assert.equal(driver.getPosition().y,60);
let arrived=false;
driver.moveTo({...start,onArrive(){arrived=true}});tick();
assert(arrived);assert.equal(driver.getPosition().y,630);
driver.moveTo({x:500,y:200});tick();assert.equal(driver.getPosition().y,413);
assert.deepEqual(bumps,[0,0]);
driver.reset();assert.equal(driver.getPosition().y,630);driver.destroy();
console.log('Passed 2,000 random routes, continuous sweeps, sliding, resize recovery, turbo keyboard blocking, contact debounce, click impact, detours, callback and reset.');
