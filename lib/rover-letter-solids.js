// Orthographic letter solids. Each outline is swept along the depth axis,
// then capped with an ivory face. The two wings meet at the original mascot.
const forms = {
  f: 'M12 100V51H0V30H12V26Q12 0 42 0H56V21H48Q40 21 40 29V30H55V51H40V100Z',
  l: 'M0 0H27V100H0Z',
  i: 'M0 30H27V100H0Z M27 1A13.5 13.5 0 1 1 0 1A13.5 13.5 0 1 1 27 1Z',
  e: 'M76 71H27Q28 84 41 84Q50 84 53 77L75 81Q69 102 40 102Q0 102 0 65Q0 28 39 28Q76 28 76 66Z M27 57H51Q50 46 39 46Q29 46 27 57Z',
};
// Face origin, width, wall direction. Place the outer letters nearest the viewer.
const layout = [
  [30,73,56,-1], [98,52,27,-1], [141,39,27,-1],
  [178,18,107,0], [300,32,27,1], [341,45,76,1],
];
const ink='#152647';

// Upper edges facing the light. Sweeping these open contours produces the
// pale top planes, leaving the vertical walls in engraved periwinkle.
const tops={
  f:'M0 30H12 M12 26Q12 0 42 0H56 M40 30H55',
  l:'M0 0H27',
  i:'M0 30H27 M0 1A13.5 13.5 0 0 1 27 1',
  e:'M0 65Q0 28 39 28Q76 28 76 66',
};

function hatch(ctx, unit) {
  const swatch=document.createElement('canvas');
  swatch.width=swatch.height=Math.max(4,Math.round(unit*3.1));
  const pen=swatch.getContext('2d');
  pen.strokeStyle='#263c69aa';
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
    const [x,y,width,side]=layout[index];
    const canvas=document.createElement('canvas');
    const letter=node.textContent.trim();
    const outline=side ? new Path2D(forms[letter]) : null;
    const topEdges=side ? new Path2D(tops[letter]) : null;
    const left=x-29, top=y-44, height=169, span=width+58;
    return {glyph,node,canvas,outline,topEdges,side,width,left,top,height,span};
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
    for(const {canvas,outline,topEdges,side,width,height,span} of pieces) {
      const px=Math.ceil(span*density), py=Math.ceil(height*density);
      if(canvas.width!==px || canvas.height!==py) {
        canvas.width=px;
        canvas.height=py;
      }
      const ctx=canvas.getContext('2d');
      ctx.resetTransform();
      ctx.clearRect(0,0,px,py);
      const dx=side*17, dy=-14;
      const slope=side*.31;
      const plane=(t)=>ctx.setTransform(density,slope*density,0,(side ? .84 : 1)*density,
        (29+dx*t)*density,(44+dy*t)*density);
      ctx.lineJoin='round';
      ctx.strokeStyle=ink;
      ctx.lineWidth=weight*1.8;
      if(outline) {
        // Small steps keep curved silhouettes continuous at high pixel ratios.
        const steps=Math.ceil(Math.hypot(dx,dy)*1.6);
        for(let n=steps;n>=0;n--) {
          plane(n/steps);
          ctx.stroke(outline);
        }
        ctx.fillStyle='#a4baf1';
        for(let n=steps;n>=0;n--) {
          plane(n/steps);
          ctx.fill(outline,'evenodd');
        }
        ctx.resetTransform();
        ctx.globalCompositeOperation='source-atop';
        ctx.fillStyle=hatch(ctx,density);
        ctx.fillRect(0,0,px,py);
        ctx.globalCompositeOperation='source-over';
        ctx.strokeStyle='#e7f3ff';
        ctx.lineWidth=1.05;
        for(let n=steps;n>=0;n--) {
          plane(n/steps);
          ctx.stroke(topEdges);
        }
        ctx.strokeStyle=ink;
        ctx.lineWidth=weight;
        plane(1);
        ctx.stroke(topEdges);
        plane(0);
        ctx.fillStyle='#fffdf4';
        ctx.fill(outline,'evenodd');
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
    for(const {glyph,node,canvas,left,top,height,span,side,width} of pieces) {
      // Ignore transparent canvas padding when testing contact with the rover.
      glyph.inkBox={
        x:(side<0?12:29)/span, y:(side<0?18:30)/height,
        width:(width+(side?17:0))/span, height:(side?118:124)/height,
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
