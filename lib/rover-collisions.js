// Expand each letter once by the rover footprint. The driver can then sweep a
// point, even when turbo or a dropped frame would skip over a narrow letter.
const inside = (p, b) => p.x > b.left && p.x < b.right && p.y > b.top && p.y < b.bottom;
const distance = (a, b) => Math.hypot(a.x-b.x, a.y-b.y);

export function createBarriers(letters, height, constrain) {
  const boxes = letters.map(({left, top, width, height:h}, index) => ({
    index, left:left-height*.38, right:left+width+height*.38,
    top:top-height*.46, bottom:top+h+height*.43,
  }));
  const free = p => !boxes.some(b => inside(p,b));

  // Keep edges traversable, including tangents along overlapping letters.
  function sweep(from, to) {
    const dx=to.x-from.x, dy=to.y-from.y;
    let hit=null;
    for (const b of boxes) {
      if ((!dx && (from.x<=b.left || from.x>=b.right)) ||
          (!dy && (from.y<=b.top || from.y>=b.bottom))) continue;
      const nearX=dx>0 ? b.left : b.right, nearY=dy>0 ? b.top : b.bottom;
      const tx=dx ? (nearX-from.x)/dx : -Infinity;
      const ty=dy ? (nearY-from.y)/dy : -Infinity;
      const exitX=dx ? ((dx>0 ? b.right : b.left)-from.x)/dx : Infinity;
      const exitY=dy ? ((dy>0 ? b.bottom : b.top)-from.y)/dy : Infinity;
      const t=Math.max(0,tx,ty);
      if (t>=Math.min(1,exitX,exitY) || (hit && t>=hit.t)) continue;
      const vertical=tx>=ty;
      hit={ t, vertical, index:b.index,
        x:vertical ? nearX : from.x+dx*t,
        y:vertical ? from.y+dy*t : nearY };
    }
    return hit;
  }

  function slide(from,to) {
    const hit=sweep(from,to);
    if (!hit) return to;
    const along=hit.vertical ? {x:hit.x,y:to.y} : {x:to.x,y:hit.y};
    return {...(sweep(hit,along) || along), impact:hit};
  }

  // A resize can move an entire letter onto a stationary rover.
  function recover(p) {
    if (free(p)) return p;
    let best=null;
    const xs=[p.x], ys=[p.y];
    for (const b of boxes) { xs.push(b.left,b.right); ys.push(b.top,b.bottom); }
    for (const x of xs) for (const y of ys) {
      const q=constrain({x,y});
      if (free(q) && (!best || distance(p,q)<distance(p,best))) best=q;
    }
    return best || p;
  }

  // A click on the sign bumps its near face. For a destination beyond it,
  // find a short path via visible corners just once, never in the frame loop.
  function route(from,to) {
    const direct=sweep(from,to);
    if (!direct) return [to];
    const stop={x:direct.x,y:direct.y,impact:direct};
    if (!free(to)) return [stop];
    const nodes=[from,to];
    for (const b of boxes) for (const x of [b.left,b.right]) for (const y of [b.top,b.bottom]) {
      const p=constrain({x,y});
      if (free(p)) nodes.push(p);
    }
    const cost=nodes.map(()=>Infinity), previous=[], visited=new Set();
    cost[0]=0;
    while (true) {
      let a=-1;
      for (let i=0;i<nodes.length;i++) {
        if (!visited.has(i) && cost[i]<(a<0 ? Infinity : cost[a])) a=i;
      }
      if (a<0) return [stop]; // A narrow screen can close both side passages.
      if (a===1) break;
      visited.add(a);
      for (let i=0;i<nodes.length;i++) {
        if (visited.has(i)) continue;
        const next=cost[a]+distance(nodes[a],nodes[i]);
        if (next>=cost[i] || sweep(nodes[a],nodes[i])) continue;
        cost[i]=next;
        previous[i]=a;
      }
    }
    const path=[];
    for (let i=1;i!==0;i=previous[i]) path.unshift(nodes[i]);
    return path;
  }
  return {slide,route,recover};
}
