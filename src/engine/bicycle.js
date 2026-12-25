import * as THREE from 'three';

const { sin, cos, atan2, hypot, min, max, abs, PI } = Math;
const clamp = (v, a, b) => min(b, max(a, v));

export const BIKE_DEFS = [
  {
    id: 'cruiser',
    n: 'Harbor Beach Cruiser',
    d: 'Relaxed swept bars, sprung leather saddle & wicker basket · great for coastal strolls',
    c: 120,
    sw: '#1e8a8a',
    frameCol: '#1e8a8a',
    accentCol: '#f2ead8',
    saddleCol: '#7a4826',
    tireW: 0.038,
    knobby: false,
    basket: true,
    fenders: true,
    maxSpd: 8.6,
    accel: 6.2,
    sandDrag: 0.80,
    leanStyle: 0.16, // upright relaxed torso
  },
  {
    id: 'dune',
    n: 'Dune Fat-Tire 4.0',
    d: '4-inch knobby sand tires · carves effortlessly through deep dry beach sand!',
    c: 260,
    sw: '#e85a24',
    frameCol: '#e85a24',
    accentCol: '#1d2228',
    saddleCol: '#242220',
    tireW: 0.062,
    knobby: true,
    basket: false,
    fenders: false,
    maxSpd: 9.8,
    accel: 7.4,
    sandDrag: 0.96, // almost zero sand slowdown!
    leanStyle: 0.25,
  },
  {
    id: 'roadster',
    n: 'Riviera Vintage Roadster',
    d: 'Pearl-cream steel diamond frame, chrome fenders, brass bell & honey leather trim',
    c: 420,
    sw: '#efe7d6',
    frameCol: '#efe7d6',
    accentCol: '#c44028',
    saddleCol: '#8a5228',
    tireW: 0.032,
    knobby: false,
    basket: true,
    fenders: true,
    maxSpd: 10.6,
    accel: 7.8,
    sandDrag: 0.78,
    leanStyle: 0.22,
  },
  {
    id: 'gravel',
    n: 'Carbon Coastal Gravel',
    d: 'Ultralight matte-slate sport geometry · fastest sprint speed & sharpest carving',
    c: 680,
    sw: '#2b323c',
    frameCol: '#2b323c',
    accentCol: '#ff4d1c',
    saddleCol: '#181a1d',
    tireW: 0.040,
    knobby: true,
    basket: false,
    fenders: false,
    maxSpd: 12.2,
    accel: 9.2,
    sandDrag: 0.88,
    leanStyle: 0.34, // athletic forward sport lean
  },
];

// Shared adult 26"/700c geometry constants (meters)
export const BIKE_GEO = {
  WHEEL_R: 0.34,
  WB: 1.08,         // wheelbase (rear z=-0.54, front z=+0.54)
  REAR_Z: -0.54,
  FRONT_Z: 0.54,
  BB_Y: 0.31,       // bottom bracket height
  BB_Z: -0.09,      // bottom bracket longitudinal pos
  CRANK_R: 0.172,   // crank arm length
  PEDAL_X: 0.152,   // lateral pedal offset
  SADDLE_Y: 0.94,   // saddle top height
  SADDLE_Z: -0.25,  // saddle longitudinal pos
  HEAD_Z: 0.39,
  HEAD_Y: 0.72,
  HEAD_ANGLE: 0.31, // ~18 deg head-tube rake
};

export function createBicycleKit({ T, M, PM, glow, lin, V3, U, oakDarkM, teakPropM, brassM, chrome, darkMetal, black }) {
  const tireRubberM = M('#1b1d20', 0.88, 0.04);
  const rimM = M('#cfd6dc', 0.22, 0.88);
  const spokeM = M('#dce2e6', 0.26, 0.85);
  const wickerM = M('#b89154', 0.88, 0.0);
  const chainM = M('#2d3136', 0.42, 0.76);
  const lensGlowM = glow('#fff3cc', 2.6);
  const tailRedM = glow('#ff2e1c', 2.4);

  function tubeBetween(p1, p2, r, mat, par, segs = 8) {
    const dir = p2.clone().sub(p1);
    const len = dir.length();
    if (len < 1e-4) return null;
    const g = new T.CylinderGeometry(r, r, len, segs);
    const m = new T.Mesh(g, mat);
    m.position.copy(p1).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(V3(0, 1, 0), dir.normalize());
    m.castShadow = m.receiveShadow = true;
    m.userData.keepSeparate = true;
    par.add(m);
    return m;
  }

  function buildWheel(tireW, knobby, rimMat = rimM) {
    const wg = new T.Group();
    const R = BIKE_GEO.WHEEL_R;
    // Rubber tire torus (oriented in YZ plane so rotation around X rolls forward!)
    const tireR = R - tireW * 0.5;
    const tireG = new T.TorusGeometry(tireR, tireW, 10, 28);
    tireG.rotateY(PI / 2);
    const tire = new T.Mesh(tireG, tireRubberM);
    tire.castShadow = tire.receiveShadow = true;
    wg.add(tire);

    // Metallic rim band
    const rimG = new T.TorusGeometry(tireR - tireW * 0.82, 0.014, 7, 24);
    rimG.rotateY(PI / 2);
    wg.add(new T.Mesh(rimG, rimMat));

    // Hub axle
    const hubG = new T.CylinderGeometry(0.022, 0.022, 0.11, 10);
    hubG.rotateZ(PI / 2);
    wg.add(new T.Mesh(hubG, chrome));

    // 10 crisp radial spokes (5 diametrical rods -> super fast & clearly visibly spinning!)
    const spLen = (tireR - tireW * 0.85) * 2;
    const spG = new T.CylinderGeometry(0.0038, 0.0038, spLen, 4);
    for (let i = 0; i < 5; i++) {
      const sp = new T.Mesh(spG, spokeM);
      sp.rotation.x = (i / 5) * PI;
      wg.add(sp);
    }

    // Knobby tread lugs on Fat-Tire / Gravel wheels so tire spin is unmistakable!
    if (knobby) {
      const lugG = new T.BoxGeometry(tireW * 1.45, 0.014, 0.030);
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * PI * 2;
        const lug = new T.Mesh(lugG, tireRubberM);
        lug.position.set(0, cos(a) * R, sin(a) * R);
        lug.rotation.x = a;
        wg.add(lug);
      }
    }
    wg.traverse((o) => { if (o.isMesh) o.userData.keepSeparate = true; });
    return wg;
  }

  /**
   * Builds a complete, articulated, anatomically-proportioned 3D adult bicycle rig!
   */
  function createBicycleRig(def = BIKE_DEFS[0], isDisplay = false) {
    const root = new T.Group();
    root.rotation.order = 'YXZ';

    const frameM = PM(def.frameCol, 0.24, 0.35);
    const accentM = PM(def.accentCol, 0.30, 0.25);
    const saddleM = M(def.saddleCol, 0.72, 0.04);
    const R = BIKE_GEO.WHEEL_R;

    // 1. Frame geometry landmarks (in bike local space: +Z forward, +Y up, +X left)
    const pRear = V3(0, R, BIKE_GEO.REAR_Z);
    const pBB = V3(0, BIKE_GEO.BB_Y, BIKE_GEO.BB_Z);
    const pSeatCl = V3(0, 0.78, -0.22);
    const pSaddle = V3(0, BIKE_GEO.SADDLE_Y, BIKE_GEO.SADDLE_Z);
    const pHeadTop = V3(0, 0.80, 0.36);
    const pHeadBot = V3(0, 0.65, 0.41);

    // Main diamond/cruiser frame tubes
    tubeBetween(pBB, pSeatCl, 0.020, frameM, root);     // seat tube
    tubeBetween(pBB, pHeadBot, 0.022, frameM, root);    // down tube
    tubeBetween(pSeatCl, pHeadTop, 0.018, frameM, root); // top tube
    tubeBetween(pHeadBot, pHeadTop, 0.024, accentM, root); // head tube
    // Seatpost
    tubeBetween(pSeatCl, V3(0, BIKE_GEO.SADDLE_Y - 0.04, BIKE_GEO.SADDLE_Z), 0.014, chrome, root);

    // Twin rear chainstays & seatstays straddling the rear wheel
    for (const s of [-1, 1]) {
      const rAx = V3(s * 0.068, R, BIKE_GEO.REAR_Z);
      tubeBetween(V3(s * 0.032, BIKE_GEO.BB_Y, BIKE_GEO.BB_Z), rAx, 0.011, frameM, root, 6);
      tubeBetween(V3(s * 0.024, 0.76, -0.21), rAx, 0.010, frameM, root, 6);
    }

    // Sculpted ergonomic bicycle saddle (wide cushioned nose + rear bolster + chrome springs)
    const saddleGrp = new T.Group();
    saddleGrp.position.copy(pSaddle);
    const sadRear = new T.Mesh(new T.BoxGeometry(0.19, 0.055, 0.16), saddleM);
    sadRear.position.set(0, -0.01, -0.04);
    const sadNose = new T.Mesh(new T.CylinderGeometry(0.034, 0.065, 0.17, 10), saddleM);
    sadNose.rotation.x = PI / 2;
    sadNose.scale.set(1, 1, 0.55);
    sadNose.position.set(0, -0.008, 0.07);
    saddleGrp.add(sadRear, sadNose);
    for (const sx of [-0.055, 0.055]) {
      const spr = new T.Mesh(new T.CylinderGeometry(0.016, 0.016, 0.055, 8), chrome);
      spr.position.set(sx, -0.055, -0.06);
      saddleGrp.add(spr);
    }
    root.add(saddleGrp);

    // Rear fender & vintage chrome rear taillight
    if (def.fenders) {
      const fG = new T.TorusGeometry(R + 0.032, def.tireW * 0.72, 6, 18, PI * 0.85);
      fG.rotateY(PI / 2);
      const rf = new T.Mesh(fG, accentM);
      rf.position.set(0, R, BIKE_GEO.REAR_Z);
      rf.rotation.x = -PI * 0.62;
      root.add(rf);
    }
    const tailL = new T.Mesh(new T.SphereGeometry(0.022, 8, 6), tailRedM);
    tailL.position.set(0, 0.73, -0.27);
    root.add(tailL);

    // Rear wheel
    const rearWheel = buildWheel(def.tireW, def.knobby);
    rearWheel.position.copy(pRear);
    root.add(rearWheel);

    // Chainring sprocket & drive chain lines (starboard/right side = -X!)
    const sprock = new T.Mesh(new T.CylinderGeometry(0.088, 0.088, 0.014, 16), chrome);
    sprock.rotation.z = PI / 2;
    sprock.position.set(-0.058, BIKE_GEO.BB_Y, BIKE_GEO.BB_Z);
    root.add(sprock);
    tubeBetween(V3(-0.058, BIKE_GEO.BB_Y + 0.072, BIKE_GEO.BB_Z), V3(-0.058, R + 0.035, BIKE_GEO.REAR_Z), 0.007, chainM, root, 5);
    tubeBetween(V3(-0.058, BIKE_GEO.BB_Y - 0.072, BIKE_GEO.BB_Z), V3(-0.058, R - 0.035, BIKE_GEO.REAR_Z), 0.007, chainM, root, 5);

    // 2. Articulated Crankset + Counter-Rotating Horizontal Pedals!
    const crankGrp = new T.Group();
    crankGrp.position.copy(pBB);
    root.add(crankGrp);

    const pedalG = new T.BoxGeometry(0.095, 0.024, 0.082);
    const armG = new T.BoxGeometry(0.016, BIKE_GEO.CRANK_R, 0.026);

    // Left crank (starts pointing DOWN at crankAng = 0 -> angle +PI, right crank pointing UP at angle 0)
    const armL = new T.Mesh(armG, chrome);
    armL.position.set(0.078, -BIKE_GEO.CRANK_R * 0.5, 0);
    crankGrp.add(armL);
    const pedalL = new T.Group();
    pedalL.position.set(BIKE_GEO.PEDAL_X, -BIKE_GEO.CRANK_R, 0);
    pedalL.add(new T.Mesh(pedalG, darkMetal));
    crankGrp.add(pedalL);

    // Right crank (180 deg opposite!)
    const armR = new T.Mesh(armG, chrome);
    armR.position.set(-0.078, BIKE_GEO.CRANK_R * 0.5, 0);
    crankGrp.add(armR);
    const pedalR = new T.Group();
    pedalR.position.set(-BIKE_GEO.PEDAL_X, BIKE_GEO.CRANK_R, 0);
    pedalR.add(new T.Mesh(pedalG, darkMetal));
    crankGrp.add(pedalR);

    // 3. Foldable Kickstand (attached under chainstay near bottom bracket)
    const kickstand = new T.Group();
    kickstand.position.set(0.06, BIKE_GEO.BB_Y - 0.03, BIKE_GEO.BB_Z - 0.14);
    const ksLeg = new T.Mesh(new T.CylinderGeometry(0.009, 0.008, 0.32, 6), darkMetal);
    ksLeg.position.set(0.05, -0.15, -0.02);
    ksLeg.rotation.z = 0.28;
    kickstand.add(ksLeg);
    kickstand.rotation.x = isDisplay ? 0 : -1.35; // folded back when riding, down when parked!
    root.add(kickstand);

    // 4. Steerer / Front Fork / Handlebar Pivot Group (pivots cleanly around raked head tube!)
    const steerPivot = new T.Group();
    steerPivot.position.set(0, BIKE_GEO.HEAD_Y, BIKE_GEO.HEAD_Z);
    steerPivot.rotation.x = -BIKE_GEO.HEAD_ANGLE; // tilts steerer axis backward by 18 deg
    root.add(steerPivot);

    const steerGrp = new T.Group(); // rotates around local Y for steering!
    steerPivot.add(steerGrp);

    // Convert world-like front axle offset into steerPivot local space
    const invHead = new T.Quaternion().setFromEuler(new T.Euler(BIKE_GEO.HEAD_ANGLE, 0, 0));
    const fAxLocal = V3(0, R - BIKE_GEO.HEAD_Y, BIKE_GEO.FRONT_Z - BIKE_GEO.HEAD_Z).applyQuaternion(invHead);

    // Twin front fork blades
    for (const s of [-1, 1]) {
      tubeBetween(V3(s * 0.035, -0.06, 0), V3(s * 0.062, fAxLocal.y, fAxLocal.z), 0.013, frameM, steerGrp, 6);
    }

    // Front wheel (aligned upright in steerGrp)
    const frontWheelHolder = new T.Group();
    frontWheelHolder.position.copy(fAxLocal);
    frontWheelHolder.rotation.x = BIKE_GEO.HEAD_ANGLE;
    const frontWheel = buildWheel(def.tireW, def.knobby);
    frontWheelHolder.add(frontWheel);
    if (def.fenders) {
      const fG2 = new T.TorusGeometry(R + 0.032, def.tireW * 0.72, 6, 16, PI * 0.65);
      fG2.rotateY(PI / 2);
      const ff = new T.Mesh(fG2, accentM);
      ff.rotation.x = -PI * 0.42;
      frontWheelHolder.add(ff);
    }
    steerGrp.add(frontWheelHolder);

    // Quill stem & curved coastal handlebars
    const stemTop = V3(0, 0.25, 0.02);
    tubeBetween(V3(0, 0.06, 0), stemTop, 0.015, chrome, steerGrp, 8);
    const barSweep = def.id === 'cruiser' ? -0.14 : def.id === 'roadster' ? -0.10 : -0.04;
    const barRise = def.id === 'cruiser' ? 0.06 : def.id === 'gravel' ? -0.02 : 0.02;
    const barHalfW = def.id === 'dune' ? 0.34 : def.id === 'gravel' ? 0.31 : 0.32;

    const gripLPos = V3(barHalfW, stemTop.y + barRise, stemTop.z + barSweep);
    const gripRPos = V3(-barHalfW, stemTop.y + barRise, stemTop.z + barSweep);
    const midL = V3(barHalfW * 0.52, stemTop.y + barRise * 0.6, stemTop.z + 0.02);
    const midR = V3(-barHalfW * 0.52, stemTop.y + barRise * 0.6, stemTop.z + 0.02);

    tubeBetween(stemTop, midL, 0.012, chrome, steerGrp, 7);
    tubeBetween(midL, gripLPos, 0.012, chrome, steerGrp, 7);
    tubeBetween(stemTop, midR, 0.012, chrome, steerGrp, 7);
    tubeBetween(midR, gripRPos, 0.012, chrome, steerGrp, 7);

    // Rubber/leather handlebar grips + brake levers
    tubeBetween(midL.clone().lerp(gripLPos, 0.35), gripLPos, 0.018, saddleM, steerGrp, 8);
    tubeBetween(midR.clone().lerp(gripRPos, 0.35), gripRPos, 0.018, saddleM, steerGrp, 8);

    // Exact world-space Hand Grip anchors for Rider IK!
    const gripL = new T.Object3D();
    gripL.position.copy(midL.clone().lerp(gripLPos, 0.72));
    const gripR = new T.Object3D();
    gripR.position.copy(midR.clone().lerp(gripRPos, 0.72));
    steerGrp.add(gripL, gripR);

    // Vintage chrome headlight + glowing lens (lights up warmly at dusk/night!)
    const hlGrp = new T.Group();
    hlGrp.position.set(0, 0.08, 0.11);
    hlGrp.rotation.x = BIKE_GEO.HEAD_ANGLE;
    const hlBody = new T.Mesh(new T.CylinderGeometry(0.036, 0.028, 0.08, 12), chrome);
    hlBody.rotation.x = PI / 2;
    const hlLens = new T.Mesh(new T.CircleGeometry(0.033, 12), lensGlowM);
    hlLens.position.z = 0.042;
    hlGrp.add(hlBody, hlLens);
    steerGrp.add(hlGrp);

    // Classic brass bicycle bell on right bar!
    const bell = new T.Mesh(new T.SphereGeometry(0.022, 10, 6, 0, PI * 2, 0, PI * 0.6), brassM);
    bell.position.set(-0.14, stemTop.y + 0.026, stemTop.z + 0.01);
    steerGrp.add(bell);

    // Optional woven wicker front beach basket on Cruiser & Roadster!
    if (def.basket) {
      const bsk = new T.Group();
      bsk.position.set(0, 0.14, 0.22);
      bsk.rotation.x = BIKE_GEO.HEAD_ANGLE;
      const bBody = new T.Mesh(new T.CylinderGeometry(0.16, 0.125, 0.21, 10, 1, true), wickerM);
      bBody.material.side = T.DoubleSide;
      const bBot = new T.Mesh(new T.CylinderGeometry(0.124, 0.124, 0.018, 10), wickerM);
      bBot.position.y = -0.10;
      const bRim = new T.Mesh(new T.TorusGeometry(0.16, 0.015, 6, 14), oakDarkM);
      bRim.rotation.x = PI / 2;
      bRim.position.y = 0.105;
      bsk.add(bBody, bBot, bRim);
      steerGrp.add(bsk);
    }

    const saddleAnchor = new T.Object3D();
    saddleAnchor.position.set(0, BIKE_GEO.SADDLE_Y, BIKE_GEO.SADDLE_Z);
    root.add(saddleAnchor);

    root.traverse((o) => { if (o.isMesh) o.userData.keepSeparate = true; });
    return {
      root,
      def,
      rearWheel,
      frontWheel,
      steerGrp,
      crankGrp,
      pedalL,
      pedalR,
      kickstand,
      gripL,
      gripR,
      saddleAnchor,
      hlLens,
    };
  }

  /**
   * High-Detail Instanced Sand Tire-Tread Decal System (1 draw call, zero GC!)
   * Renders crisp chevron/ribbed rubber tread tracks pressed into dry & wet beach sand,
   * shaded by live sun/sky/night uniforms and naturally eroded by ocean swash!
   */
  function createTireTrackSystem(scene) {
    const MAX_TRACKS = 440;
    const tGeo = new T.PlaneGeometry(1, 1);
    tGeo.rotateX(-PI / 2);

    const aFade = new Float32Array(MAX_TRACKS);
    const aWet = new Float32Array(MAX_TRACKS);
    const aStyle = new Float32Array(MAX_TRACKS); // 0=ribbed cruiser, 1=knobby fat-tire, 2=skid drag
    tGeo.setAttribute('aFade', new T.InstancedBufferAttribute(aFade, 1));
    tGeo.setAttribute('aWet', new T.InstancedBufferAttribute(aWet, 1));
    tGeo.setAttribute('aStyle', new T.InstancedBufferAttribute(aStyle, 1));

    const tMat = new T.ShaderMaterial({
      uniforms: {
        uSun: { value: U.sun.value.clone() },
        uSunC: { value: U.sunC.value.clone() },
        uHor: { value: U.hor.value.clone() },
        uZen: { value: U.zen.value.clone() },
        uNt: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      vertexShader: `attribute float aFade,aWet,aStyle;
        varying vec2 vUv,vWP;varying vec3 vT,vB,vN;varying float vFade,vWet,vStyle;
        void main(){
          vUv=uv;vFade=aFade;vWet=aWet;vStyle=aStyle;
          mat3 m3=mat3(instanceMatrix);
          vT=normalize(m3*vec3(1.,0.,0.));
          vB=normalize(m3*vec3(0.,0.,1.));
          vN=normalize(m3*vec3(0.,1.,0.));
          vec4 wp=instanceMatrix*vec4(position,1.);
          vWP=wp.xz;
          gl_Position=projectionMatrix*viewMatrix*wp;
        }`,
      fragmentShader: `uniform vec3 uSun,uSunC,uHor,uZen;uniform float uNt;
        varying vec2 vUv,vWP;varying vec3 vT,vB,vN;varying float vFade,vWet,vStyle;
        void main(){
          if(vFade<=.01)discard;
          float ax=abs(vUv.x-.5)*2.;
          vec3 L=normalize(uSun);
          float flatNdL=max(dot(normalize(vN),L),0.);
          vec3 amb=mix(uHor,uZen,.35)*.45;

          if(vStyle>2.5){
            // Full-beam deep-V fiberglass boat hull drag trough (zero tire ribs, cross-bars, or NaN pow!)
            // Smears flat & obliterates beach wind-ripples across the hull bottom with heaped outer sand berms.
            float endFade=smoothstep(0.,.18,vUv.y)*smoothstep(1.,.82,vUv.y);
            float hullBed=1.-smoothstep(.58,.80,ax);
            float tK=ax/.15;
            float keel=exp(-tK*tK);
            float tS1=(ax-.34)/.042,tS2=(ax-.58)/.048;
            float strakes=exp(-tS1*tS1)*.24+exp(-tS2*tS2)*.30;
            float tB=(ax-.81)/.10;
            float berm=exp(-tB*tB);
            float edgeMask=1.-smoothstep(.86,1.,ax);
            float aMask=max(hullBed*.97,berm*.86)*edgeMask*endFade*vFade;
            if(aMask<.02)discard;

            // Analytic cross-section slope (-dh/dx) so one bank catches warm sunlight & the other shadows!
            float sgn=vUv.x>=.5?1.:-1.;
            float dKeel=keel*(ax/.0225)*.048;
            float dBed=smoothstep(.56,.78,ax)*(1.-smoothstep(.78,.86,ax))*.42;
            float dBerm=-berm*((ax-.81)/.010)*.026;
            float dStr=-(exp(-tS1*tS1)*(ax-.34)/.0018*.0006+exp(-tS2*tS2)*(ax-.58)/.0023*.0008);
            float nx=-sgn*(dKeel+dBed+dBerm+dStr);
            vec3 N=normalize(vT*clamp(nx,-1.2,1.2)+vN);
            float NdL=max(dot(N,L),0.);
            float relief=clamp((NdL+.08)/(flatNdL+.16),.48,1.40);

            float grain=fract(sin(dot(floor(vWP*48.),vec2(12.9898,78.233)))*43758.5453)-.5;
            float scrape=sin(ax*26.)*.022*hullBed;
            vec3 baseDry=vec3(.80,.64,.34);
            vec3 baseWet=vec3(.29,.20,.10);
            vec3 sandCol=mix(baseDry,baseWet,vWet)*(1.+grain*.055+scrape);
            vec3 col=sandCol*(amb+uSunC*(.30+.70*flatNdL))*relief;
            // Damp packed darkening strongest along the deep V-keel & chine glides; sunlit highlight on berms
            col*=1.-keel*.25-hullBed*.08-strakes*.12;
            col+=berm*uSunC*(.10+.15*NdL)*(1.-uNt*.72)*(1.-vWet*.45);
            vec3 V=normalize(vec3(0.,1.,.3));
            col+=uSunC*pow(max(dot(N,normalize(L+V)),0.),24.)*(vWet*.36+keel*.12*vWet)*(1.-uNt*.8);

            gl_FragColor=vec4(col,clamp(aMask,0.,.97));
            return;
          }

          // Bicycle tire tracks: depressed central tire groove + softly heaped outer sand lips!
          float endFade=smoothstep(0.,.14,vUv.y)*smoothstep(1.,.86,vUv.y);
          float groove=1.-smoothstep(.35,.78,ax);
          float rim=exp(-pow((ax-.80)/.14,2.));
          float edgeMask=1.-smoothstep(.76,1.,ax);
          if(edgeMask*endFade<.02)discard;

          // Authentic tire tread micro-pattern (chevron knobby vs coastal ribbed vs smooth skid drag!)
          float tread=0.;
          if(vStyle>1.5){
            // Rear-wheel skid furrow: smooth continuous dragged trough with subtle longitudinal striations
            tread=.78+.22*sin(vUv.x*32.);
          }else if(vStyle>.5){
            // Knobby 4" fat-tire chevron tread pattern
            float chv=sin((vUv.y*16.-ax*3.2)*3.14159);
            tread=.52+.48*smoothstep(-.2,.55,chv);
          }else{
            // Classic beach cruiser diamond/herringbone tread
            float rib=sin((vUv.y*22.-ax*2.0)*3.14159);
            tread=.48+.52*smoothstep(-.15,.6,rib);
          }

          float depth=groove*(.45+.55*tread)*(vStyle>1.5?1.22:1.0);
          // Compute procedural tangent-space normal (zero cross-stripes on continuous skid drags!)
          float nx=(vUv.x-.5)*2.*(groove*1.4-rim*1.1);
          float ny=vStyle>1.5?0.:cos(vUv.y*28.)*.35*groove;
          vec3 N=normalize(vT*nx+vB*ny+vN);
          float NdL=max(dot(N,L),0.);
          float relief=clamp((NdL+.06)/(flatNdL+.16),.28,1.58);

          vec3 baseDry=vec3(.76,.58,.35);
          vec3 baseWet=vec3(.32,.23,.14);
          vec3 sandCol=mix(baseDry,baseWet,vWet);
          vec3 col=sandCol*(amb+uSunC*(.34+.68*flatNdL))*relief;
          col*=1.-depth*.46;
          col+=rim*uSunC*(.14+.16*NdL)*(1.-uNt*.7)*(1.-vWet*.45);
          // Glossy damp sheen in wet-sand tracks
          float wetPool=vWet*depth;
          vec3 V=normalize(vec3(0.,1.,.3));
          col+=uSunC*pow(max(dot(N,normalize(L+V)),0.),26.)*wetPool*.42*(1.-uNt*.8);

          float al=clamp((depth*.88+rim*.42)*edgeMask*endFade*vFade,0.,.92);
          if(al<.02)discard;
          gl_FragColor=vec4(col,al);
        }`,
    });

    const mesh = new T.InstancedMesh(tGeo, tMat, MAX_TRACKS);
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    scene.add(mesh);

    const data = Array.from({ length: MAX_TRACKS }, () => ({ age: 0, life: Infinity, wet: 0 }));
    let ptr = 0;
    const dum = new T.Object3D();
    const up = V3(0, 1, 0), nrm = V3(0, 1, 0), q1 = new T.Quaternion(), q2 = new T.Quaternion();
    dum.scale.set(0, 0, 0); dum.updateMatrix();
    for (let i = 0; i < MAX_TRACKS; i++) mesh.setMatrixAt(i, dum.matrix);

    return {
      mesh,
      stamp(x, y, z, yaw, width, length, isWet, style, nx, ny, nz) {
        const i = ptr;
        ptr = (ptr + 1) % MAX_TRACKS;
        nrm.set(nx, ny, nz).normalize();
        q1.setFromUnitVectors(up, nrm);
        q2.setFromAxisAngle(up, yaw);
        dum.position.set(x, y + 0.016, z);
        dum.quaternion.copy(q1).multiply(q2);
        dum.scale.set(width, 1, length);
        dum.updateMatrix();
        mesh.setMatrixAt(i, dum.matrix);
        mesh.instanceMatrix.needsUpdate = true;

        aFade[i] = 1.0;
        aWet[i] = isWet ? 1.0 : 0.0;
        aStyle[i] = style;
        tGeo.attributes.aFade.needsUpdate = true;
        tGeo.attributes.aWet.needsUpdate = true;
        tGeo.attributes.aStyle.needsUpdate = true;

        data[i].age = 0;
        data[i].wet = isWet ? 1 : 0;
        data[i].life = isWet ? 20 : 120;
      },
      update(dt) {
        tMat.uniforms.uSun.value.copy(U.sun.value);
        tMat.uniforms.uSunC.value.copy(U.sunC.value);
        tMat.uniforms.uHor.value.copy(U.hor.value);
        tMat.uniforms.uZen.value.copy(U.zen.value);
        tMat.uniforms.uNt.value = U.night.value;
        let dirty = false;
        for (let i = 0; i < MAX_TRACKS; i++) {
          const d = data[i];
          if (d.life === Infinity || aFade[i] <= 0) continue;
          d.age += dt;
          const f = clamp(1 - max(0, d.age - d.life * 0.5) / (d.life * 0.5), 0, 1);
          if (abs(f - aFade[i]) > 0.005) {
            aFade[i] = f;
            dirty = true;
          }
        }
        if (dirty) tGeo.attributes.aFade.needsUpdate = true;
      },
      clear() {
        dum.scale.set(0, 0, 0); dum.updateMatrix();
        for (let i = 0; i < MAX_TRACKS; i++) {
          mesh.setMatrixAt(i, dum.matrix);
          aFade[i] = 0;
          data[i].life = Infinity;
        }
        mesh.instanceMatrix.needsUpdate = true;
        tGeo.attributes.aFade.needsUpdate = true;
      },
    };
  }

  /**
   * Decorative Shore Cycles Workshop Props: Wooden Bike Display Rack + 2 Real 3D Display Bicycles + Floor Pump + Wall Wheel!
   */
  function addBikeShopProps(par, w, d, h) {
    // Front wooden slotted bike rack holding 2 display bicycles (Harbor Cruiser + Dune Fat-Tire!)
    const rack = new T.Group();
    rack.position.set(0, 0.08, d / 2 + 1.05);
    const bar1 = new T.Mesh(new T.BoxGeometry(2.6, 0.06, 0.08), oakDarkM);
    bar1.position.set(0, 0.03, -0.22);
    const bar2 = bar1.clone(); bar2.position.z = 0.22;
    rack.add(bar1, bar2);
    for (let i = -2; i <= 2; i++) {
      const hoop = new T.Mesh(new T.TorusGeometry(0.18, 0.015, 6, 12, PI), darkMetal);
      hoop.rotation.y = PI / 2;
      hoop.position.set(i * 0.52, 0.06, 0);
      rack.add(hoop);
    }
    rack.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.userData.own = true; } });
    par.add(rack);

    // 2 detailed 3D display bicycles parked cleanly in the rack!
    const b1 = createBicycleRig(BIKE_DEFS[0], true);
    b1.root.position.set(-0.68, 0.09, d / 2 + 1.05);
    b1.root.rotation.y = 0.16;
    b1.root.rotation.z = 0.08;
    par.add(b1.root);

    const b2 = createBicycleRig(BIKE_DEFS[1], true);
    b2.root.position.set(0.68, 0.09, d / 2 + 1.05);
    b2.root.rotation.y = -0.18;
    b2.root.rotation.z = 0.08;
    par.add(b2.root);

    // Spare spoked wheel mounted on back workshop wall
    const wallWheel = buildWheel(0.034, false);
    wallWheel.rotation.y = PI / 2;
    wallWheel.position.set(-1.15, 1.88, -d / 2 + 0.42);
    par.add(wallWheel);

    // Red vertical workshop floor air pump beside counter
    const pumpG = new T.Group();
    pumpG.position.set(1.42, 0.09, 0.18);
    const pBase = new T.Mesh(new T.BoxGeometry(0.22, 0.035, 0.16), darkMetal);
    const pCyl = new T.Mesh(new T.CylinderGeometry(0.022, 0.024, 0.56, 10), PM('#d43624', 0.3, 0.25));
    pCyl.position.y = 0.30;
    const pRod = new T.Mesh(new T.CylinderGeometry(0.009, 0.009, 0.24, 6), chrome);
    pRod.position.y = 0.62;
    const pHdl = new T.Mesh(new T.CylinderGeometry(0.015, 0.015, 0.24, 8), oakDarkM);
    pHdl.rotation.z = PI / 2;
    pHdl.position.y = 0.72;
    pumpG.add(pBase, pCyl, pRod, pHdl);
    pumpG.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.userData.own = true; } });
    par.add(pumpG);
  }

  return {
    createBicycleRig,
    createTireTrackSystem,
    addBikeShopProps,
  };
}
