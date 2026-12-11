import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {animateCatalogue} from '../lib/rover-catalogue.js';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const hub=readFileSync(new URL('../lib/rover-hub.js',import.meta.url),'utf8');
assert(!html.includes('back-to-playground'),'the removed playground link stays absent');
assert(!hub.includes('data-to-hero'),'the removed link has no startup listener');
const letters=[...html.matchAll(/class="catalogue-block">.*?<text[^>]*>(.)<\/text>/g)];
assert.equal(letters.map(match=>match[1]).join(''),'CATALOGUE');
let observe, pending;
const lifts=[];
globalThis.window=globalThis;
globalThis.document=Object.assign(new EventTarget(),{hidden:false});
globalThis.IntersectionObserver=class {
  constructor(callback){observe=isIntersecting=>callback([{isIntersecting}]);}
  observe(){}
};
globalThis.setTimeout=(fn,delay)=>{
  assert(delay>=480 && delay<=1100);
  pending=fn;
  return 1;
};
globalThis.clearTimeout=()=>{pending=null;};
const blocks=letters.map((_,index)=>({
  animate(frames,options){
    assert.equal(frames[0].transform,frames.at(-1).transform);
    assert.match(frames[1].transform,/translateY\(-/);
    assert(options.duration>=1050);
    const animation={index,cancel(){this.cancelled=true;}};
    lifts.push(animation);
    return animation;
  }
}));
const reduced=Object.assign(new EventTarget(),{matches:false});
animateCatalogue({querySelectorAll:()=>blocks},reduced);
assert.equal(lifts.length,0);
observe(true);
pending();
assert.notEqual(lifts[0].index,lifts[1].index);
lifts[0].onfinish();
observe(false);
assert(lifts[1].cancelled && !pending);
observe(true);
reduced.matches=true;
reduced.dispatchEvent(new Event('change'));
assert(lifts.at(-1).cancelled && !pending);
reduced.matches=false;
reduced.dispatchEvent(new Event('change'));
assert(pending);
document.hidden=true;
document.dispatchEvent(new Event('visibilitychange'));
assert(lifts.at(-1).cancelled && !pending);
console.log('Catalogue spelling, independent lifts, return, visibility and reduced motion passed.');
