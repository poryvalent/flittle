// Orthographic letter solids. Each outline is swept along the depth axis,
// then capped with an ivory face. The two wings meet at the original mascot.
const forms = {
  f: 'M12 100V51H0V30H12V26Q12 0 42 0H56V21H48Q40 21 40 29V30H55V51H40V100Z',
  l: 'M2 0H25Q27 0 27 2V98Q27 100 25 100H2Q0 100 0 98V2Q0 0 2 0Z',
  i: 'M2 38H25Q27 38 27 40V98Q27 100 25 100H2Q0 100 0 98V40Q0 38 2 38Z M27 -8A13.5 13.5 0 1 1 0 -8A13.5 13.5 0 1 1 27 -8Z',
  e: 'M76 71H27Q28 84 41 84Q50 84 53 77L75 81Q69 102 40 102Q0 102 0 65Q0 28 39 28Q76 28 76 66Z M27 57H51Q50 46 39 46Q29 46 27 57Z',
};
// Face origin, width, wall direction and visible bounds for rover proximity.
const layout = [
  [15,76,56,-1,-17,80],    // f
  [94,52,27,-1,-8,84],     // l
  [144,37,27,-1,-23,84],   // i, including the dot
  [178,23,107,0,0,109],    // mascot
  [293,36,27,1,0,92],      // l
  [344,52,76,1,33,100],    // e
];
const ink='#152647';
const depth=21, rise=18;

// Upper edges facing the light. Sweeping these open contours produces the
// pale top planes, leaving the vertical walls in engraved periwinkle.
const tops={
  f:'M0 30H12 M12 26Q12 0 42 0H56 M40 30H55',
  l:'M0 2Q0 0 2 0H25Q27 0 27 2',
  i:'M0 40Q0 38 2 38H25Q27 38 27 40 M0 -8A13.5 13.5 0 0 1 27 -8',
  e:'M0 65Q0 28 39 28Q76 28 76 66',
};

function hatch(ctx, unit) {
  const swatch=document.createElement('canvas');
  swatch.width=swatch.height=Math.max(4,Math.round(unit*3.1));
  const pen=swatch.getContext('2d');
  pen.strokeStyle='#263c6955';
  pen.lineWidth=Math.max(.65,unit*.3);
  const n=swatch.width;
  pen.beginPath();
  for(let x=-n;x<=n;x+=n) {
    pen.moveTo(x,0);
    pen.lineTo(x+n,n);
  }
  pen.stroke();
  return ctx.createPattern(swatch,'repeat');
}

export function createLetterSolids(element, glyphs, onReady) {
  const mascot=element?.querySelector('img');
  if(!mascot || glyphs.length!==layout.length || typeof Path2D==='undefined') return null;
  const pieces=glyphs.map((glyph,index)=>{
    const {node}=glyph;
    const [x,y,width,side,high,low]=layout[index];
    const canvas=document.createElement('canvas');
    const letter=node.textContent.trim();
    const outline=side ? new Path2D(forms[letter]) : null;
    const topEdges=side ? new Path2D(tops[letter]) : null;
    const left=x-29, top=y-44, height=169, span=width+58;
    return {glyph,node,canvas,outline,topEdges,side,width,left,top,height,span,high,low};
  });
  let previousPose=null;
  let ready=false, disposed=false, last='', targetX=0, targetY=0, yaw=0, pitch=0, density=2, weight=1;
  const controller=new AbortController();
  const {signal}=controller;

  function render() {
    if(!ready) return;
    // Rasterise the extrusion once per size. Pointer motion reuses the six
    // surfaces instead of stroking hundreds of paths on every animation frame.
    const key=[density,weight].join('/');
    if(key===last) return;
    last=key;
    let engraving;
    for(const {canvas,outline,topEdges,side,width,height,span} of pieces) {
      const px=Math.ceil(span*density), py=Math.ceil(height*density);
      if(canvas.width!==px || canvas.height!==py) {
        canvas.width=px;
        canvas.height=py;
      }
      const ctx=canvas.getContext('2d');
      ctx.resetTransform();
      ctx.clearRect(0,0,px,py);
      const dx=side*depth, dy=-rise;
      const slope=side*.31;
      const plane=(t)=>ctx.setTransform(density,slope*density,0,(side ? .84 : 1)*density,
        (29+dx*t)*density,(44+dy*t)*density);
      ctx.lineJoin='round';
      ctx.strokeStyle=ink;
      ctx.lineWidth=weight*1.8;
      if(outline) {
        // Small steps keep curved silhouettes continuous at high pixel ratios.
        const steps=Math.ceil(Math.hypot(dx,dy)*1.6);
        ctx.resetTransform();
        const wall=ctx.createLinearGradient(0,py*.17,0,py*.85);
        wall.addColorStop(0,'#aecaff');
        wall.addColorStop(1,'#718bd5');
        ctx.fillStyle=wall;
        for(let n=steps;n>=0;n--) {
          plane(n/steps);
          ctx.fill(outline,'evenodd');
        }
        ctx.resetTransform();
        ctx.globalCompositeOperation='source-atop';
        engraving ??= hatch(ctx,density);
        ctx.fillStyle=engraving;
        ctx.fillRect(0,0,px,py);
        ctx.strokeStyle='#d6e6ff';
        ctx.lineWidth=1.05;
        for(let n=steps;n>=0;n--) {
          plane(n/steps);
          ctx.stroke(topEdges);
        }
        // Outline the whole silhouette from behind so the top planes cannot
        // erase the rim or leave a seam across the curved dot and e.
        ctx.globalCompositeOperation='destination-over';
        ctx.strokeStyle=ink;
        ctx.lineWidth=weight*1.5;
        for(let n=steps;n>=0;n--) {
          plane(n/steps);
          ctx.stroke(outline);
        }
        ctx.globalCompositeOperation='source-over';
        ctx.lineWidth=weight*1.25;
        plane(0);
        const face=ctx.createLinearGradient(0,0,0,100);
        face.addColorStop(0,'#ffffff');
        face.addColorStop(1,'#fff7e6');
        ctx.fillStyle=face;
        ctx.fill(outline,'evenodd');
        // A narrow inner bevel catches light along the upper edges.
        ctx.save();
        ctx.clip(outline,'evenodd');
        ctx.lineWidth=4;
        ctx.strokeStyle='#182d551a';
        ctx.stroke(outline);
        ctx.translate(0,1.35);
        ctx.lineWidth=1.6;
        ctx.strokeStyle='#ffffffb3';
        ctx.stroke(outline);
        ctx.restore();
        ctx.stroke(outline);
      } else {
        // Use the actual mascot alpha so its cutouts and curved ears stay intact.
        for(let n=18;n>=0;n--) {
          plane(n/18);
          ctx.drawImage(mascot,0,0,width,width*361/354);
        }
        ctx.resetTransform();
        ctx.globalCompositeOperation='source-in';
        ctx.fillStyle='#789bdf';
        ctx.fillRect(0,0,px,py);
        ctx.globalCompositeOperation='source-over';
        plane(0);
        ctx.drawImage(mascot,0,0,width,width*361/354);
      }
    }
  }
  function resize() {
    const scale=Math.max(.5,element.clientWidth/440);
    density=Math.min(5,Math.max(2,scale*(devicePixelRatio||1)));
    weight=Math.max(.85,1/scale);
    render();
  }
  mascot.decode().then(()=>{
    if(disposed) return;
    for(const {glyph,node,canvas,left,top,height,span,side,width,high,low} of pieces) {
      // Ignore transparent canvas padding when making room for the rover.
      glyph.inkBox={
        x:(29+Math.min(0,side*depth))/span, y:(44+high-rise)/height,
        width:(width+Math.abs(side)*depth)/span, height:(low-high+rise)/height,
      };
      Object.assign(node.style,{
        left:left/440*100+'%',top:top/170*100+'%',
        width:span/440*100+'%',height:height/170*100+'%',
        zIndex:String(Math.round(Math.abs(left+span/2-220))),
      });
      node.append(canvas);
    }
    element.classList.add('is-dimensional');
    ready=true;
    resize();
    onReady();
  },()=>{}); // Keep the readable HTML wordmark if the image is unavailable.

  return {
    resize,
    listen(wake) {
      const move=event=>{
        if(event.pointerType==='touch' || window.scrollY>innerHeight) return;
        targetX=event.clientX/innerWidth*2-1;
        targetY=event.clientY/innerHeight*2-1;
        wake();
      };
      const reset=()=>{targetX=targetY=0;wake();};
      window.addEventListener('pointermove',move,{passive:true,signal});
      document.documentElement.addEventListener('pointerleave',reset,{signal});
      window.addEventListener('blur',reset,{signal});
    },
    step(dt,reduced) {
      const x=reduced?0:targetX, y=reduced?0:targetY;
      const mix=reduced?1:1-Math.exp(-11*dt);
      yaw+=(x-yaw)*mix;
      pitch+=(y-pitch)*mix;
      if (ready) {
        const pose = reduced ? '' : 'perspective(900px) rotateY('+(yaw*5).toFixed(2)+'deg) rotateX('+(-pitch*4).toFixed(2)+'deg) skewY('+(yaw*1.3).toFixed(2)+'deg)';
        if (pose !== previousPose) {
          for (const {canvas} of pieces) canvas.style.transform=pose;
          previousPose=pose;
        }
      }
      return ready && Math.hypot(x-yaw,y-pitch)>.01;
    },
    destroy() {
      disposed=true;
      controller.abort();
      element.classList.remove('is-dimensional');
      for(const {node,canvas} of pieces) {
        canvas.remove();
        for(const name of ['left','top','width','height','z-index']) node.style.removeProperty(name);
      }
    },
  };
}
