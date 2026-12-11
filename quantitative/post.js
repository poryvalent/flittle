import * as THREE from 'three';

const vertexShader = `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const makeTarget = (width, height) => new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });

export function createPost(renderer, { coarse = false } = {}) {
  const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); scene.add(plane);
  const from = makeTarget(1, 1), to = makeTarget(1, 1), composite = makeTarget(1, 1);
  from.depthBuffer = to.depthBuffer = true;
  const aspect = { value: 1 }, time = { value: 0 };
  const transition = new THREE.ShaderMaterial({
    uniforms: { uFrom: { value: from.texture }, uTo: { value: to.texture }, uProgress: { value: 0 }, uType: { value: -1 }, uAspect: aspect, uTime: time, uOrigin: { value: new THREE.Vector2(.25, .38) } },
    vertexShader,
    fragmentShader: `
      varying vec2 vUv;uniform sampler2D uFrom,uTo;uniform float uProgress,uType,uAspect,uTime;uniform vec2 uOrigin;
      float ease(float a,float b,float p){float x=clamp((p-a)/(b-a),0.,1.);return x*x*(3.-2.*x);}
      void main(){
        vec2 uv=vUv;vec3 f=texture2D(uFrom,uv).rgb,t=texture2D(uTo,uv).rgb;float p=uProgress;
        if(uType<-.5){gl_FragColor=vec4(f,1.);return;}
        if(uType<.5){
          float distance=length((uv-.5)*vec2(uAspect,1.));float radius=mix(-.4,length(vec2(.5))*max(uAspect,1.)+.4,p);
          float softness=.4-(1.-clamp(dot(f,vec3(.299,.587,.114)),0.,1.))*.3;
          gl_FragColor=vec4(mix(f,t,1.-smoothstep(radius-softness,radius+softness,distance)),1.);
        }else if(uType<1.5){
          float angle=mix(.23,0.,clamp(p/.98,0.,1.));vec2 m=vec2(-(1.-uv.x),uv.y);vec2 coords=mat2(cos(angle),-sin(angle),sin(angle),cos(angle))*m;
          gl_FragColor=vec4(mix(f,t,1.-smoothstep(-.002,.002,coords.y-p)),1.);
        }else{
          vec2 delta=(uv-uOrigin)*vec2(uAspect,1.);float d=length(delta);
          float furthest=max(max(length(uOrigin*vec2(uAspect,1.)),length((vec2(1.,0.)-uOrigin)*vec2(uAspect,1.))),max(length((vec2(0.,1.)-uOrigin)*vec2(uAspect,1.)),length((vec2(1.)-uOrigin)*vec2(uAspect,1.))));
          float radius=mix(-.06,furthest+.06,p);float mask=1.-smoothstep(radius-.03,radius+.03,d);
          vec2 fromUv=uOrigin+(uv-uOrigin)*mix(1.,.5,p);
          float pinch=.6*(1.-ease(.35,1.,p));float noise=sin(delta.x*10.+uTime*1.793)*sin(delta.y*10.-uTime*1.793)*.217;
          float lens=pow(clamp(1.-d/max(radius,.001),0.,1.),2.);vec2 toUv=uv+(uv-uOrigin)*(pinch+noise*pinch)*lens;
          float zoom=mix(mix(.62,1.,p),1.,clamp(d/max(radius*.457,.001),0.,1.));toUv=uOrigin+(toUv-uOrigin)*zoom;
          float amplitude=.01*ease(0.,.2,p)*(1.-ease(.7,1.,p));float ripple=cos(d*20.-uTime*6.+10.*(1.-ease(0.,.5,p)))*amplitude;
          toUv+=normalize(delta+vec2(.00001))*ripple/vec2(uAspect,1.)*(1.-smoothstep(radius-.02,radius+.1,d));
          gl_FragColor=vec4(mix(texture2D(uFrom,fromUv).rgb,texture2D(uTo,toUv).rgb,mask),1.);
        }
      }`,
    depthTest: false, depthWrite: false,
  });

  const field = createFluid(renderer, scene, camera, plane, makeTarget, coarse);
  const final = new THREE.ShaderMaterial({
    uniforms: { uImage: { value: composite.texture }, uVelocity: { value: field.texture() }, uTime: time, uVignette: { value: .2 }, uAspect: aspect },
    vertexShader,
    fragmentShader: `varying vec2 vUv;uniform sampler2D uImage,uVelocity;uniform float uTime,uVignette,uAspect;
      float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031+floor(uTime*60.)*.013);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      void main(){vec2 velocity=texture2D(uVelocity,vUv).xy;float force=min(length(velocity),1.);vec2 uv=vUv-normalize(velocity+vec2(.000001))*force*.02;vec2 d=uv-.5;vec3 col=vec3(0.),weight=vec3(0.);
       for(int k=0;k<5;k++){float t=float(k)/4.;vec2 p=.5+d*(1.+(-.032*1.46)*dot(d,d)*t);vec3 w=vec3(1.-t,1.-abs(t-.5)*2.,t);col+=texture2D(uImage,p).rgb*w;weight+=w;}
       col=col/max(weight,vec3(.001));col+=force*.035;col=pow(max(col,vec3(0.)),vec3(1./2.2));
       float v=1.-smoothstep(.2,.85,length(vUv-.5)*1.15);col=mix(vec3(.055,.051,.059),col,mix(1.,v,uVignette));
       float grain=hash(gl_FragCoord.xy)-.5;col+=grain*.152*col*(1.-col);gl_FragColor=vec4(col,1.);
      }`, depthTest: false, depthWrite: false,
  });
  let disposed = false;
  return {
    resize(width, height, dpr) { const w = Math.floor(width * dpr), h = Math.floor(height * dpr); from.setSize(w, h); to.setSize(w, h); composite.setSize(w, h); aspect.value = width / height; transition.uniforms.uOrigin.value.set(width < 1024 ? .5 : .25, width < 1024 ? .53 : .38); field.resize(width / height); },
    splat(x, y, dx, dy) { field.splat(x, y, dx, dy); },
    render(a, b, type, progress, elapsed, dt) {
      if (disposed) return;
      time.value = elapsed;
      renderer.setRenderTarget(from); renderer.clear(); renderer.render(a.scene, a.camera);
      if (b) { renderer.setRenderTarget(to); renderer.clear(); renderer.render(b.scene, b.camera); }
      transition.uniforms.uProgress.value = progress; transition.uniforms.uType.value = b ? type : -1;
      plane.material = transition; renderer.setRenderTarget(composite); renderer.render(scene, camera);
      field.update(dt); final.uniforms.uVelocity.value = field.texture(); final.uniforms.uVignette.value = a.vignette + ((b?.vignette || a.vignette) - a.vignette) * progress;
      plane.material = final; renderer.setRenderTarget(null); renderer.render(scene, camera);
    },
    destroy() { disposed = true; from.dispose(); to.dispose(); composite.dispose(); transition.dispose(); final.dispose(); field.destroy(); plane.geometry.dispose(); },
  };
}

// A bounded stable-fluids field: advect velocity, solve pressure, subtract its gradient.
// It sleeps when the trail has dissipated and is disabled for touch-only devices.
function createFluid(renderer, scene, camera, plane, target, coarse) {
  let width = 2, height = 2, active = 0, pending = null;
  let velocity = [target(width, height), target(width, height)];
  let pressure = [target(width, height), target(width, height)];
  const divergence = target(width, height);
  const texel = { value: new THREE.Vector2(1 / width, 1 / height) };
  const shader = fragment => new THREE.ShaderMaterial({ vertexShader, fragmentShader: fragment, depthTest: false, depthWrite: false, uniforms: { uVelocity: { value: null }, uPressure: { value: null }, uDivergence: { value: null }, uTexel: texel, uDt: { value: 1 / 60 }, uPoint: { value: new THREE.Vector2() }, uForce: { value: new THREE.Vector2() }, uAspect: { value: 1 } } });
  const advect = shader(`varying vec2 vUv;uniform sampler2D uVelocity;uniform vec2 uTexel;uniform float uDt;void main(){vec2 v=texture2D(uVelocity,vUv).xy;vec2 back=vUv-v*uDt*.3;gl_FragColor=vec4(texture2D(uVelocity,back).xy*.969,0.,1.);}`);
  const splat = shader(`varying vec2 vUv;uniform sampler2D uVelocity;uniform vec2 uPoint,uForce;uniform float uAspect;void main(){vec2 p=(vUv-uPoint)*vec2(uAspect,1.);vec2 force=exp(-dot(p,p)/(.049*.049))*uForce;gl_FragColor=vec4(texture2D(uVelocity,vUv).xy+force,0.,1.);}`);
  const div = shader(`varying vec2 vUv;uniform sampler2D uVelocity;uniform vec2 uTexel;void main(){float l=texture2D(uVelocity,vUv-vec2(uTexel.x,0.)).x,r=texture2D(uVelocity,vUv+vec2(uTexel.x,0.)).x,b=texture2D(uVelocity,vUv-vec2(0.,uTexel.y)).y,t=texture2D(uVelocity,vUv+vec2(0.,uTexel.y)).y;gl_FragColor=vec4(.5*(r-l+t-b),0.,0.,1.);}`);
  const jacobi = shader(`varying vec2 vUv;uniform sampler2D uPressure,uDivergence;uniform vec2 uTexel;void main(){float l=texture2D(uPressure,vUv-vec2(uTexel.x,0.)).r,r=texture2D(uPressure,vUv+vec2(uTexel.x,0.)).r,b=texture2D(uPressure,vUv-vec2(0.,uTexel.y)).r,t=texture2D(uPressure,vUv+vec2(0.,uTexel.y)).r,d=texture2D(uDivergence,vUv).r;gl_FragColor=vec4((l+r+b+t-d)*.25*.991,0.,0.,1.);}`);
  const gradient = shader(`varying vec2 vUv;uniform sampler2D uVelocity,uPressure;uniform vec2 uTexel;void main(){float l=texture2D(uPressure,vUv-vec2(uTexel.x,0.)).r,r=texture2D(uPressure,vUv+vec2(uTexel.x,0.)).r,b=texture2D(uPressure,vUv-vec2(0.,uTexel.y)).r,t=texture2D(uPressure,vUv+vec2(0.,uTexel.y)).r;vec2 v=texture2D(uVelocity,vUv).xy-.5*vec2(r-l,t-b);gl_FragColor=vec4(v,0.,1.);}`);
  function run(material, destination) { plane.material = material; renderer.setRenderTarget(destination); renderer.render(scene, camera); }
  function swap(pair) { [pair[0], pair[1]] = [pair[1], pair[0]]; }
  return {
    texture: () => velocity[0].texture,
    resize(aspect) { if (coarse) return; height = Math.round(aspect >= 1 ? 256 : 256 / aspect); width = Math.round(height * aspect); [...velocity, ...pressure, divergence].forEach(t => { t.setSize(width, height); renderer.setRenderTarget(t); renderer.clear(); }); texel.value.set(1 / width, 1 / height); splat.uniforms.uAspect.value = aspect; renderer.setRenderTarget(null); },
    splat(x, y, dx, dy) { if (coarse) return; pending = { x, y, dx, dy }; active = 3; },
    update(dt) {
      if (coarse || active <= 0) return;
      active -= dt;
      advect.uniforms.uVelocity.value = velocity[0].texture; advect.uniforms.uDt.value = Math.min(dt, .033); run(advect, velocity[1]); swap(velocity);
      if (pending) { splat.uniforms.uVelocity.value = velocity[0].texture; splat.uniforms.uPoint.value.set(pending.x, pending.y); splat.uniforms.uForce.value.set(pending.dx * 500, pending.dy * 500); run(splat, velocity[1]); swap(velocity); pending = null; }
      div.uniforms.uVelocity.value = velocity[0].texture; run(div, divergence);
      for (let i = 0; i < 12; i++) { jacobi.uniforms.uPressure.value = pressure[0].texture; jacobi.uniforms.uDivergence.value = divergence.texture; run(jacobi, pressure[1]); swap(pressure); }
      gradient.uniforms.uVelocity.value = velocity[0].texture; gradient.uniforms.uPressure.value = pressure[0].texture; run(gradient, velocity[1]); swap(velocity);
      if (active <= 0) { velocity.forEach(t => { renderer.setRenderTarget(t); renderer.clear(); }); }
    },
    destroy() { [...velocity, ...pressure, divergence].forEach(t => t.dispose()); [advect, splat, div, jacobi, gradient].forEach(m => m.dispose()); },
  };
}
