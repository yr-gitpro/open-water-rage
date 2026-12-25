import * as THREE from 'three';

const { sin, cos, PI } = Math;

export function createBonfireAssets(assets, U) {
  // 1. Gnarled split firewood log geometry (tapered, organically irregular cylinder)
  const logGeo = new THREE.CylinderGeometry(0.085, 0.125, 1.38, 10, 6);
  const lp = logGeo.attributes.position;
  for (let i = 0; i < lp.count; i++) {
    const x = lp.getX(i), y = lp.getY(i), z = lp.getZ(i);
    const ang = Math.atan2(z, x);
    const gnarl = 1.0 + 0.14 * sin(ang * 3.0 + y * 5.0) + 0.08 * cos(ang * 5.0 - y * 7.0);
    lp.setXYZ(i, x * gnarl + sin(y * 2.4) * 0.03, y, z * gnarl);
  }
  logGeo.computeVertexNormals();

  const logMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffffff').convertSRGBToLinear(),
    map: assets.charredWoodTex,
    normalMap: assets.charredWoodNormal,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughness: 0.92,
    metalness: 0.02,
    emissive: new THREE.Color('#ff3e08').convertSRGBToLinear(),
    emissiveMap: assets.charredWoodTex,
    emissiveIntensity: 0.35,
  });

  // 2. Pulsating glowing ash & red-hot coal bed mound
  const coalGeo = new THREE.CylinderGeometry(0.45, 0.68, 0.22, 18, 2);
  const cp = coalGeo.attributes.position;
  for (let i = 0; i < cp.count; i++) {
    const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i);
    if (y > 0) {
      const r = Math.hypot(x, z);
      cp.setY(i, y + Math.max(0, 0.14 - r * 0.24) + sin(x * 16) * cos(z * 16) * 0.028);
    }
  }
  coalGeo.computeVertexNormals();

  const coalMat = new THREE.ShaderMaterial({
    uniforms: {
      uT: U.t,
      uNoise: { value: assets.fireNoiseTex },
    },
    vertexShader: `varying vec2 vUv;varying vec3 vPos;
      void main(){vUv=uv;vPos=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform float uT;uniform sampler2D uNoise;varying vec2 vUv;varying vec3 vPos;
      void main(){
        float r=length(vPos.xz)/.62;
        vec2 q=vPos.xz*2.6;
        float n1=texture2D(uNoise,q+vec2(uT*.04,-uT*.03)).r;
        float n2=texture2D(uNoise,q*2.3-vec2(uT*.05,uT*.06)).g;
        float pulse=.72+.28*sin(uT*3.8+n1*7.);
        float hot=smoothstep(.28,.82,n1*.6+n2*.4)*(1.-smoothstep(.45,1.02,r))*pulse;
        vec3 ash=vec3(.06,.055,.055)+vec3(.12)*smoothstep(.55,.85,n2);
        vec3 glowCol=mix(vec3(.75,.08,.01),vec3(2.8,.85,.12),pow(hot,1.6));
        vec3 col=mix(ash,glowCol,smoothstep(.15,.72,hot));
        gl_FragColor=vec4(col,1.);
      }`,
  });

  // 3. Multi-layered Volumetric Curved Flame Ribbons (4 intersecting organic flame sheets)
  const fPos = [], fUv = [], fIdx = [];
  let vb = 0;
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * PI + 0.18;
    const ca = cos(a), sa = sin(a);
    const hw = 0.68 - (k % 2) * 0.08;
    const h = 1.95 + (k % 2) * 0.28;
    const segY = 8;
    for (let j = 0; j <= segY; j++) {
      const vt = j / segY;
      const w = hw * (1.0 - vt * 0.22);
      for (const [s, ux] of [[-1, 0], [1, 1]]) {
        fPos.push(ca * s * w, vt * h, sa * s * w);
        fUv.push(ux, vt);
      }
    }
    for (let j = 0; j < segY; j++) {
      const q = vb + j * 2;
      fIdx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
    }
    vb += (segY + 1) * 2;
  }
  const fireGeo = new THREE.BufferGeometry();
  fireGeo.setAttribute('position', new THREE.Float32BufferAttribute(fPos, 3));
  fireGeo.setAttribute('uv', new THREE.Float32BufferAttribute(fUv, 2));
  fireGeo.setIndex(fIdx);

  // Turbulent blackbody-temperature volumetric fire shader (reactive to live wind!)
  const fireMat = new THREE.ShaderMaterial({
    uniforms: {
      uT: U.t,
      uW: U.windStr,
      uNoise: { value: assets.fireNoiseTex },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
    vertexShader: `uniform float uT,uW;varying vec2 vUv;
      void main(){
        vUv=uv;
        vec3 p=position;
        float h=clamp(uv.y,0.,1.);
        // Bend upper flames organically in wind direction (.8, .6) + flicker sway
        float sway=sin(uT*8.5+h*5.5+p.x*4.)*.09*h;
        p.x+=(.8*uW*.58+sway)*h*h;
        p.z+=(.6*uW*.58+cos(uT*7.2+h*4.8)*.08*h)*h*h;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `uniform float uT;uniform sampler2D uNoise;varying vec2 vUv;
      void main(){
        float x=abs(vUv.x-.5)*2.;
        float y=vUv.y;
        // Multi-octave upward-advecting turbulent flame noise
        vec2 uv1=vec2(vUv.x*1.6,y*1.25-uT*1.65);
        vec2 uv2=vec2(vUv.x*3.1+0.37,y*2.4-uT*2.85);
        float n1=texture2D(uNoise,uv1).r;
        float n2=texture2D(uNoise,uv2).g;
        float turb=n1*.62+n2*.38;
        // Organic tapering teardrop silhouette with jagged licking tongues
        float taper=mix(.92,.06,pow(y,.78));
        float dist=x/(taper+.001)+(turb-.52)*(.75+y*.65);
        float shape=(1.-smoothstep(.28,1.02,dist))*smoothstep(0.,.14,y)*(1.-smoothstep(.76,1.,y));
        float core=(1.-smoothstep(0.,.65,dist+.12))*(1.-smoothstep(.12,.68,y));
        float heat=clamp(shape*1.15+core*.85,0.,1.);
        if(heat<.02)discard;
        // Realistic blackbody temperature gradient: deep red -> rich orange -> golden yellow -> white-hot base
        vec3 cRed=vec3(.95,.14,.01);
        vec3 cOrg=vec3(1.85,.58,.06);
        vec3 cYel=vec3(3.1,1.85,.42);
        vec3 cWht=vec3(4.2,3.4,2.0);
        vec3 col=mix(cRed,cOrg,smoothstep(.15,.48,heat));
        col=mix(col,cYel,smoothstep(.45,.78,heat));
        col=mix(col,cWht,smoothstep(.76,1.,core*1.15));
        gl_FragColor=vec4(col*shape,shape*.92);
      }`,
  });

  return { logGeo, logMat, coalGeo, coalMat, fireGeo, fireMat };
}

export function buildBonfireGroup(bf, cx, cy, cz, rockG, rockM, trunkM, bMesh) {
  const cf = new THREE.Group();
  cf.position.set(cx, cy, cz);

  // 10 sculpted coastal hearth boulders forming a sturdy stone fire ring
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * PI * 2 + (k % 2) * 0.08;
    const rad = 0.78 + (k % 3) * 0.04;
    const rk = bMesh(rockG, rockM, cos(a) * rad, 0.11, sin(a) * rad, cf, false);
    rk.scale.set(0.24 + (k % 3) * 0.03, 0.18 + (k % 2) * 0.04, 0.22 + ((k + 1) % 3) * 0.03);
    rk.rotation.y = a + k * 0.7;
  }

  // Glowing ash & pulsating coal mound in the hearth center
  const coal = new THREE.Mesh(bf.coalGeo, bf.coalMat);
  coal.position.y = 0.06;
  coal.userData.keepSeparate = true;
  cf.add(coal);

  // 7 gnarled charred driftwood logs arranged in a realistic teepee / hearth lay
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * PI * 2 + 0.3;
    const lg = bMesh(bf.logGeo, bf.logMat, cos(a) * 0.26, 0.32 + (k % 2) * 0.05, sin(a) * 0.26, cf, false);
    lg.rotation.order = 'YXZ';
    lg.rotation.y = -a + PI * 0.5;
    lg.rotation.z = 0.62 + (k % 3) * 0.08;
    lg.scale.set(0.88 + (k % 3) * 0.12, 0.82 + (k % 2) * 0.2, 0.88 + (k % 3) * 0.12);
  }

  // 2 weathered driftwood seating benches flanking the bonfire
  for (const sa of [0.15, PI + 0.15]) {
    const bn = bMesh(new THREE.CylinderGeometry(0.21, 0.25, 2.35, 10), trunkM, cos(sa) * 2.25, 0.22, sin(sa) * 2.25, cf);
    bn.rotation.z = PI / 2;
    bn.rotation.y = sa + PI / 2;
  }

  // Multi-layered volumetric animated shader fire
  const fl = new THREE.Mesh(bf.fireGeo, bf.fireMat);
  fl.position.y = 0.16;
  fl.userData.keepSeparate = true;
  fl.renderOrder = 4;
  cf.add(fl);

  return { cf, fl };
}
