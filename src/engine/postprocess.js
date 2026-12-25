import * as THREE from 'three';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function createPostPipeline(renderer, scene, cam, uniforms, { onBeforeMirror, onAfterMirror }) {
  const isGL2 = renderer.capabilities.isWebGL2;
  const makeRT = (opts = {}) =>
    new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType,
      ...opts,
    });

  let curSamples = isGL2 ? 2 : 0;
  let main = makeRT({ samples: curSamples });
  const [b1, b2, b3, b4, b5] = [0, 0, 0, 0, 0].map(() => makeRT({ depthBuffer: false }));
  const rrt = makeRT();
  uniforms.refl.value = rrt.texture;

  const qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const qs = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  qs.add(quad);

  const P = (fs, u) =>
    new THREE.ShaderMaterial({
      uniforms: u,
      depthTest: false,
      depthWrite: false,
      vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: 'varying vec2 v;' + fs,
    });
  const run = (m, rt) => {
    quad.material = m;
    renderer.setRenderTarget(rt);
    renderer.render(qs, qc);
  };
  const u = (value) => ({ value });

  // 1. Tight HDR bright-pass: only genuine sun specular glints, beacons & night lamps bloom (zero Vaseline haze on boat!)
  const bright = P(
    `uniform sampler2D a;
     void main(){
      vec3 c=min(texture2D(a,v).rgb,vec3(20.));
      float l=dot(c,vec3(.299,.587,.114));
      float knee=smoothstep(1.85,2.85,l);
      gl_FragColor=vec4(c*knee,1.);
     }`,
    { a: u(null) }
  );

  // 2. Separable 5-tap Gaussian blur
  const blur = P(
    `uniform sampler2D a;uniform vec2 d;
     void main(){
      vec3 c=texture2D(a,v).rgb*.227;
      c+=(texture2D(a,v+d*1.385).rgb+texture2D(a,v-d*1.385).rgb)*.316;
      c+=(texture2D(a,v+d*3.23).rgb+texture2D(a,v-d*3.23).rgb)*.07;
      gl_FragColor=vec4(c,1.);
     }`,
    { a: u(null), d: u(new THREE.Vector2()) }
  );

  // 3. Interleaved-Gradient-Noise Dithered 16-Tap Crepuscular God Rays
  const rays = P(
    `uniform sampler2D a;uniform vec2 s;
     float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
     void main(){
      vec2 stepD=(s-v)/18.;
      float jit=ign(gl_FragCoord.xy);
      vec2 p=v+stepD*jit;
      vec3 c=vec3(0);float w=1.;
      for(int i=0;i<16;i++){
       c+=min(texture2D(a,clamp(p,vec2(.001),vec2(.999))).rgb,vec3(4.2))*w;
       p+=stepD;w*=.89;
      }
      gl_FragColor=vec4(c/10.5,1.);
     }`,
    { a: u(null), s: u(new THREE.Vector2()) }
  );

  // 4. RAGE / GTA IV Crisp Composite: 5-tap RCAS Sharpening + Controlled Bloom + ACES + Subtle GTA IV Grade
  const comp = P(
    `uniform sampler2D a,b,c,r;
     uniform vec2 texel;
     uniform float k,ex,bm,grade,speedF,splashF,sharp,t;
     vec3 tonemap(vec3 x){
      x=clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);
      return pow(x,vec3(1./2.2));
     }
     void main(){
      vec2 q=v-.5;
      float r2=dot(q,q);
      vec2 uv=v;
      if(splashF>.01){
       vec2 wp=v*vec2(16.,9.)+vec2(0.,t*.9);
       float drop=sin(wp.x*6.28)*sin(wp.y*6.28);
       uv+=q*drop*.007*splashF*smoothstep(.04,.35,r2);
      }
      // 5-tap Robust Contrast-Adaptive Sharpening (RCAS) in linear space — razor sharp edges, zero haloing!
      vec3 cC=texture2D(a,uv).rgb;
      vec3 cN=texture2D(a,uv+vec2(0.,texel.y)).rgb;
      vec3 cS=texture2D(a,uv-vec2(0.,texel.y)).rgb;
      vec3 cE=texture2D(a,uv+vec2(texel.x,0.)).rgb;
      vec3 cW=texture2D(a,uv-vec2(texel.x,0.)).rgb;
      float lC=dot(cC,vec3(.299,.587,.114));
      float lN=dot(cN,vec3(.299,.587,.114));
      float lS=dot(cS,vec3(.299,.587,.114));
      float lE=dot(cE,vec3(.299,.587,.114));
      float lW=dot(cW,vec3(.299,.587,.114));
      float mnL=min(lC,min(min(lN,lS),min(lE,lW)));
      float mxL=max(lC,max(max(lN,lS),max(lE,lW)));
      float amp=clamp(min(mnL,2.-mxL)/max(mxL,.001),0.,1.);
      float wS=-sharp*sqrt(amp)*.22;
      vec3 base=(cC+(cN+cS+cE+cW)*wS)/(1.+4.*wS);
      // Only apply tiny edge chromatic aberration when actually boosting at high speed (never when stationary!)
      if(speedF>.05){
       float ca=.0026*speedF*r2;
       base.r=mix(base.r,texture2D(a,uv+q*ca).r,.8);
       base.b=mix(base.b,texture2D(a,uv-q*ca).b,.8);
      }
      vec3 bloom=texture2D(b,uv).rgb*.13+texture2D(c,uv).rgb*.14;
      vec3 x=tonemap((base+bloom*bm+texture2D(r,uv).rgb*k)*ex);
      if(grade>.5){
       // Crisp GTA IV (RAGE) warm-amber highlight / cool steel shadow cinematic grade
       float lum=dot(x,vec3(.299,.587,.114));
       vec3 desat=mix(vec3(lum),x,.95);
       vec3 shTint=vec3(.91,.95,1.03);
       vec3 hiTint=vec3(1.07,1.01,.93);
       x=desat*mix(shTint,hiTint,smoothstep(.18,.82,lum));
       x=mix(x,x*x*(3.-2.*x),.14);
       x=(x-.5)*1.06+.5;
      }else{
       x=mix(vec3(dot(x,vec3(.3,.6,.1))),x,1.08);
       x=(x-.5)*1.06+.5;
      }
      x*=1.-r2*(.38+.08*grade);
      float dither=(fract(sin(dot(gl_FragCoord.xy+fract(t)*137.,vec2(12.9898,78.233)))*43758.5453)-.5);
      x+=dither*(grade>.5?.006:.003);
      gl_FragColor=vec4(clamp(x,0.,1.),1.);
     }`,
    {
      a: u(main.texture),
      b: u(b1.texture),
      c: u(b4.texture),
      r: u(b5.texture),
      texel: u(new THREE.Vector2(1 / 1280, 1 / 720)),
      k: u(0),
      ex: u(1),
      bm: u(1),
      grade: u(1),
      speedF: u(0),
      splashF: u(0),
      sharp: u(0.85),
      t: u(0),
    }
  );

  const bl = (i, o, x, y) => {
    blur.uniforms.a.value = i.texture;
    blur.uniforms.d.value.set(x, y);
    run(blur, o);
  };

  const tmp = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const mc = new THREE.PerspectiveCamera();
  const clip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e9);
  renderer.clippingPlanes = [clip];
  renderer.setClearColor(0, 0);

  function mirror(waterH) {
    mc.copy(cam);
    mc.position.y = 2 * waterH - cam.position.y;
    cam.getWorldDirection(dir);
    mc.lookAt(mc.position.x + dir.x, mc.position.y - dir.y, mc.position.z + dir.z);
    onBeforeMirror();
    // Skip re-rendering the shadow map for the reflection camera (saves a full shadow pass every frame!)
    const prevAuto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    clip.constant = -waterH;
    renderer.setRenderTarget(rrt);
    renderer.render(scene, mc);
    clip.constant = 1e9;
    renderer.shadowMap.autoUpdate = prevAuto;
    onAfterMirror();
  }

  return {
    comp,
    setSize(s, reflRatio, msaaSamples) {
      const targetSamples = isGL2 ? msaaSamples : 0;
      if (targetSamples !== curSamples) {
        const old = main;
        curSamples = targetSamples;
        main = makeRT({ samples: curSamples });
        comp.uniforms.a.value = main.texture;
        old.dispose();
      }
      main.setSize(s.x, s.y);
      comp.uniforms.texel.value.set(1 / Math.max(1, s.x), 1 / Math.max(1, s.y));
      rrt.setSize(Math.max(1, (s.x * reflRatio) | 0), Math.max(1, (s.y * reflRatio) | 0));
      uniforms.res.value.copy(s);
      for (const [list, d] of [[[b1, b2, b5], 4], [[b3, b4], 8]]) {
        for (const b of list) b.setSize(Math.max(1, (s.x / d) | 0), Math.max(1, (s.y / d) | 0));
      }
    },
    render(qp, { waterH, doMirror, speedF, splashF, sharp, time }) {
      uniforms.useRefl.value = qp.refl > 0 && doMirror !== 'off' ? 1 : 0;
      if (doMirror === true && qp.refl > 0) {
        mirror(waterH);
      }
      renderer.setRenderTarget(main);
      renderer.render(scene, cam);

      if (qp.bloom > 0) {
        bright.uniforms.a.value = main.texture;
        run(bright, b1);
        bl(b1, b2, 1.15 / b1.width, 0);
        bl(b2, b1, 0, 1 / b1.height);
        bl(b1, b3, 1.4 / b3.width, 0);
        bl(b3, b4, 0, 1 / b3.height);
      }

      cam.getWorldDirection(dir);
      const rk = qp.rays
        ? clamp((dir.dot(uniforms.sun.value) - 0.3) * 1.4, 0, 1) * (uniforms.night.value ? 0.14 : 0.38)
        : 0;
      if (rk > 0.005) {
        const s = tmp.copy(uniforms.sun.value).multiplyScalar(1000).add(cam.position).project(cam);
        rays.uniforms.a.value = b1.texture;
        rays.uniforms.s.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5);
        run(rays, b5);
      }

      comp.uniforms.bm.value = qp.bloom;
      comp.uniforms.k.value = rk;
      comp.uniforms.speedF.value = speedF;
      comp.uniforms.splashF.value = splashF;
      comp.uniforms.sharp.value = sharp;
      comp.uniforms.t.value = time;
      run(comp, null);
    },
  };
}
