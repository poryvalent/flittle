import { createTiles } from './rover-tiles.js';
import { arrangeMachines } from './rover-machines.js';

// Match the three rows of floor-words.svg in its 1026 by 545 viewBox.
// Allow for the 19-unit side walls without flattening the empty corners.
function wordFootprints(rect,bounds) {
  const scale=rect.width/1026;
  const left=rect.left-bounds.left, top=rect.top-bounds.top;
  return [[54,408,620],[146,464,687],[238,520,792]].map(([x,y,width])=>
    [[-16,-49],[width,-49],[width,16],[-16,16]].map(([u,v])=>[
      left+(x+u+v)*scale, top+(y+(v-u)*.61)*scale,
    ]));
}

// Test the entire swept tile (including its elevated rim and cast shadow)
// against each inscription. The edge normals also cover rotated SVG groups.
function intersects(quad,left,top,right,bottom) {
  const axes=[[1,0],[0,1]];
  for(let k=0;k<2;k++) axes.push([quad[k][1]-quad[k+1][1],quad[k+1][0]-quad[k][0]]);
  return axes.every(([a,b])=>{
    const values=quad.map(([x,y])=>x*a+y*b);
    const lo=Math.min(left*a,right*a)+Math.min(top*b,bottom*b);
    const hi=Math.max(left*a,right*a)+Math.max(top*b,bottom*b);
    return hi>=Math.min(...values) && lo<=Math.max(...values);
  });
}

export function inscriptionAreas(stage,bounds,margin) {
  const words=stage.querySelector('.floor-words').getBoundingClientRect();
  const quads=wordFootprints(words,bounds);
  const sign=stage.querySelector('.catalogue-title .floor-direction');
  if(sign) {
    // Match the link's T-shaped footprint so the tiles beside the arrow still lift.
    const rect=sign.getBoundingClientRect();
    const left=rect.left-bounds.left,top=rect.top-bounds.top;
    const right=left+rect.width,bottom=top+rect.height;
    const split=top+(bottom-top)*.54, inset=(right-left)*.40;
    quads.push([[left,top],[right,top],[right,split],[left,split]],
      [[left+inset,split],[right-inset,split],[right-inset,bottom],[left+inset,bottom]]);
  }
  const reserved=(left,top,right,bottom)=>quads.some(quad=>
    intersects(quad,left-margin,top-margin,right+margin,bottom+margin));
  return {words,reserved};
}

// The static architecture and moving tiles use one projection across both floors.
export function drawPlayground(canvas) {
  const ctx = canvas?.getContext('2d');
  if (!ctx) return;
  const stage=canvas.closest('.hub');
  const hero=stage.querySelector('.hero');
  const reduced=matchMedia('(prefers-reduced-motion:reduce)');
  const tiles=createTiles({stage,canvas:stage.querySelector('.playground-tiles'),reduced});
  const light=stage.querySelector('.room-light');
  let lastPointer=null, lightFrame=0, touchTimer=0;
  function positionLight() {
    lightFrame=0;
    if (!lastPointer || reduced.matches) return;
    const rect=stage.getBoundingClientRect();
    const x=lastPointer.clientX-rect.left,y=lastPointer.clientY-rect.top;
    light.style.transform='translate('+x+'px,'+y+'px) translate(-50%,-50%)';
    light.classList.add('is-lit');
  }
  function queueLight() {
    if (!lightFrame && lastPointer) lightFrame=requestAnimationFrame(positionLight);
  }
  function clearLight() {
    clearTimeout(touchTimer);
    lastPointer=null;
    light.classList.remove('is-lit');
  }
  stage.addEventListener('pointermove',event=>{
    if(event.pointerType==='touch') return;
    clearTimeout(touchTimer);
    lastPointer=event;
    queueLight();
  },{passive:true});
  stage.addEventListener('pointerdown',event=>{
    if(event.pointerType!=='touch') return;
    clearTimeout(touchTimer);
    lastPointer=event;
    queueLight();
    touchTimer=setTimeout(clearLight,650);
  },{passive:true});
  stage.addEventListener('pointerleave',event=>{if(event.pointerType!=='touch') clearLight();});
  addEventListener('scroll',queueLight,{passive:true});

  function paint() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const compact = w < 860;
    const scale = Math.min(devicePixelRatio || 1, 2, Math.sqrt(8000000 / (w*h)));
    canvas.width = Math.round(w*scale);
    canvas.height = Math.round(h*scale);
    ctx.setTransform(canvas.width/w, 0, 0, canvas.height/h, 0, 0);
    ctx.lineJoin = 'round';
    const dx = compact ? Math.min(34,w/16) : Math.min(68,Math.max(36,w/29));
    const dy = dx*.61, rise = dx*.96;
    const seam=hero.offsetHeight;
    const origin = (compact ? .26 : .48)*seam - w*.305;
    const point = (i,j,z=0) => [w/2+(i-j)*dx,origin+(i+j)*dy-z*rise];
    const ink = '#293953';
    function face(points,fill,stroke=ink,weight=.95) {
      ctx.beginPath();
      for (const [x,y] of points) ctx.lineTo(x,y);
      ctx.closePath();
      ctx.fillStyle=fill;
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle=stroke;
        ctx.lineWidth=weight;
        ctx.stroke();
      }
    }
    const tile = (i,j,z=0,size=1) => [point(i,j,z),point(i+size,j,z),point(i+size,j+size,z),point(i,j+size,z)];
    const coral=['#fff0e5','#ff9486','#ffc5b3'];
    const blue=['#eaf6ff','#83b9ed','#b8dcff'];
    const violet=['#f1efff','#9e9be2','#cacafa'];
    const gold=['#fff2ae','#ffa555','#ffcf66'];
    const ivory=['#fffdf6','#f9b3b2','#ffe6dc'];
    function block(i,j,base,height,palette,size=1) {
      const top=tile(i,j,base+height,size), bottom=tile(i,j,base,size);
      face([top[1],bottom[1],bottom[2],top[2]],palette[1]);
      face([top[2],bottom[2],bottom[3],top[3]],palette[2]);
      face(top,palette[0]);
    }
    const bounds=canvas.getBoundingClientRect();
    const field=hero.querySelector('[data-playfield]').getBoundingClientRect();
    const margin=Math.max(10,dy*.55);
    const {words:copy,reserved}=inscriptionAreas(stage,bounds,margin);
    // Keep raised ledges clear of the lettering and playfield.
    const ledgeLimit=x=>{
      if(compact) return field.bottom-bounds.top-8;
      const left=x<w/2;
      const margin=left ? copy.left-bounds.left-x : x-(field.right-bounds.left);
      const limit=left ? copy.bottom+dy : field.bottom-field.height*.08;
      return limit-bounds.top-Math.max(0,margin-dx)*1.4;
    };
    ctx.fillStyle='#dcefff';
    ctx.fillRect(0,0,w,h);
    const span=Math.ceil(w/(2*dx))+3;
    const end=Math.ceil((h-origin+5*rise)/dy);
    const cells=[];
    for(let row=Math.floor(-origin/dy)-3;row<=end;row++) {
      for(let col=-span;col<=span;col++) {
        if ((row+col)%2) continue;
        const i=(row+col)/2,j=(row-col)/2;
        const [x,y]=point(i+.5,j+.5);
        const seed=Math.abs(Math.sin(i*17.31+j*71.13)*43758.5453)%1;
        face(tile(i,j),seed<.09?'#d2e8ff':'#dcefff','#92adc7',.7);
        if(seed>.975) {
          face(tile(i+.43,j+.43,0,.14),'#91afd1',null);
        }
        const depth=-Math.min(i,j);
        // A low parapet, a narrow cap rail and a stepped skyline behind it.
        if(depth>0) {
          const levels=depth===1?2:2+Math.floor(seed*3)+(depth>3?1:0);
          cells.push({i,j,levels,seed,rail:depth===1,palette:depth>2 && seed>.6?violet:i<j?coral:blue});
        } else {
          const edge=Math.min(x,w-x)/w;
          const front=(y-h)/dx;
          // Islands flank the transition, leaving a central passage to the folders.
          const distance=Math.abs(y-seam-dx*.9)/dx;
          const island=distance+Math.max(0,edge)*(compact?14:21)+seed*1.4 < (compact?4.1:6.3);
          const bottom=front>edge*(compact?10:18)-3.3+seed*1.5 && edge<.29;
          if(island || bottom) {
            let levels=1+Math.floor(seed*(edge<.11?2.7:1.7));
            if(island) {
              const room=(y-dy-ledgeLimit(x))/rise-(seed > .82 ? .7 : 0);
              levels=Math.min(levels,Math.floor(room));
            }
            const cap=seed>.82 ? .7 : 0;
            while(levels>0 && reserved(x-dx,y-dy-rise*(levels+cap),x+dx,y+dy)) levels--;
            if(levels<1) continue;
            cells.push({i,j,levels,seed,island,palette:seed<.26?violet:x<w/2?blue:coral});
          }
        }
      }
    }
    const wash=ctx.createRadialGradient(0,0,.22,0,0,1);
    wash.addColorStop(0,'#dcefff');
    wash.addColorStop(.48,'#dcefffef');
    wash.addColorStop(1,'#dcefff00');

    // Soften seams under the folder captions without obscuring the path between them.
    for(const label of stage.querySelectorAll('.folder-label')) {
      const r=label.getBoundingClientRect();
      ctx.save();
      ctx.translate(r.left-bounds.left+r.width/2,r.top-bounds.top+r.height*.72);
      ctx.scale(Math.min(r.width*.85,w*.4),Math.max(58,r.height));
      ctx.fillStyle=wash;
      ctx.fillRect(-1,-1,2,2);
      ctx.restore();
    }

    for(const {i,j} of cells) {
      face(tile(i+.42,j+.14),'#38658127',null);
    }
    const towers=[];
    const blocked=new Set();
    // Back to front, so the vertical faces occlude the tiles behind them.
    for(const {i,j,levels,seed,rail,palette,island} of cells) {
      blocked.add(i+','+j);
      for(let z=0;z<levels;z++) block(i,j,z,1,palette);
      const [x,y]=point(i+.5,j+.5,levels);
      const edge=Math.min(x,w-x);
      if(island && edge>dx && edge<w*.17 && Math.abs(y-seam)<dx*2.4 && y-1.7*dx>ledgeLimit(x) &&
         !reserved(x-dx,y-2.2*dx,x+dx,y+dy) &&
         !towers.some(([tx,ty])=>Math.hypot(x-tx,y-ty)<dx*5)) {
        towers.push([x,y,dx*1.55]);
        continue;
      }
      if(rail) {
        block(i,j,levels,.1,ivory);
        const railPoint=(across,along)=>i<j
          ? point(i+across,j+along,levels+.1)
          : point(i+along,j+across,levels+.1);
        face([railPoint(.33,0),railPoint(.33,1),railPoint(.67,1),railPoint(.67,0)],palette[1]);
      } else if(seed>.82) {
        block(i+.19,j+.19,levels,.34,ivory,.62);
        block(i+.31,j+.31,levels+.34,.35,gold,.38);
      } else if(seed<.19) {
        for(let k=.2;k<.85;k+=.15) {
          face([point(i+k,j+.23,levels),point(i+k+.055,j+.23,levels),
            point(i+k+.055,j+.77,levels),point(i+k,j+.77,levels)],ink,null);
        }
      }
    }
    arrangeMachines(stage.querySelector('.room-machines'),towers,stage);
    tiles.layout({dx,dy,rise,origin,blocked,reserved});
  }
  const observer=new ResizeObserver(paint);
  observer.observe(canvas);
  observer.observe(hero);
  observer.observe(hero.querySelector('.floor-words'));
  for(const element of stage.querySelectorAll('.catalogue-title,.catalogue-title .floor-direction'))
    observer.observe(element);
  observer.observe(stage.querySelector('[data-playfield]'));
  document.fonts.ready.then(paint);
  return {step:tiles.step,reset(){clearLight();tiles.reset();}};
}
