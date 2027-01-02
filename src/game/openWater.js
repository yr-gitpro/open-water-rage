import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { loadPrebakedAssets, createCanvasTex } from '../engine/assets.js';
import { createDRS } from '../engine/drs.js';
import { mergeStaticIslandMeshes } from '../engine/merge.js';
import { createPostPipeline } from '../engine/postprocess.js';
import { createTerrainWorkerClient } from '../engine/terrainClient.js';
import {
  createPalmTrunkGeo, createPalmFrondGeo, createCoconutGeo,
  createBushGeo, createHardwoodTrunkGeo, createHardwoodCanopyGeo,
  createGrassTuftGeo, createCoastalRockGeo,
} from '../engine/foliage.js';
import { createBonfireAssets, buildBonfireGroup } from '../engine/bonfire.js';
import { createNPCManager } from '../engine/npcs.js';
import { createPropKit } from '../engine/props.js';
import { createWildlifeManager } from '../engine/wildlife.js';
import { createBirdManager } from '../engine/birds.js';
import { createLoungeKit, CAFE_DRINKS } from '../engine/lounge.js';
import { createLoungeAmbience } from '../engine/ambience.js';
import { BIKE_DEFS, BIKE_GEO, createBicycleKit } from '../engine/bicycle.js';
import {
  BOAT_DEFS, SKIN_DEFS, getBoatDef, getSkinDef,
  applySkinToMaterialSet, buildBoatVariant,
} from '../engine/boats.js';
import {
  createMultiplayerManager,
  makeRoomCode,
  PEER_COLORS,
  FLAG_ON_FOOT,
  FLAG_BIKE,
  FLAG_SPRINT,
  FLAG_SWIM,
  FLAG_AIR,
  FLAG_RACE_DONE,
  FLAG_IN_WATER,
  FLAG_REST,
} from '../engine/multiplayer.js';
import { streamPolyHavenTextures } from '../engine/polyhaven.js';
import { W, TOD, SKY, WAVE, VS, FS, createSkyMaterial } from '../shaders/ocean.js';
import {
  ensureHumanRigState,
  resetHumanMotionState,
  querySupportSurface,
  detectClimbableLedge,
  startClimbLedge,
  stepClimbMotion,
  applyBiomechanicalJumpPose,
  solveBipedFootIK,
  applyHumanEnvAwareness,
} from '../engine/humanCharacter.js';

export function bootOpenWater(){
/* Keep linear color pipeline 100% consistent with lin() + ACES post-process in Three.js r170 */
THREE.ColorManagement.enabled=false;

const T=THREE,$=i=>document.getElementById(i),mob=matchMedia('(pointer:coarse)').matches;
const {sin,cos,atan,atan2,hypot,min,max,abs,exp,floor,PI,random,pow,round}=Math;
const clamp=(v,a,b)=>min(b,max(a,v)),lin=h=>new T.Color(h).convertSRGBToLinear(),V3=(x,y,z)=>new T.Vector3(x,y,z);
const R=new T.WebGLRenderer({powerPreference:'high-performance',antialias:false});document.body.prepend(R.domElement);
R.shadowMap.enabled=true;R.shadowMap.type=T.PCFSoftShadowMap;
const scene=new T.Scene(),cam=new T.PerspectiveCamera(60,1,.3,6000);scene.fog=new T.Fog(0,260,1550);
const hemi=new T.HemisphereLight(lin('#90b8df'),lin('#223847'),.82);scene.add(hemi);
const U={refl:{value:null},res:{value:new T.Vector2()},t:{value:0},night:{value:0},sun:{value:V3(0,1,0)},moon:{value:V3(-0.3,0.38,0.87)},moonVis:{value:1},sunC:{value:new T.Color()},zen:{value:new T.Color()},hor:{value:new T.Color()},deep:{value:lin('#04283c')},shal:{value:lin('#169e94')},
isl:{value:Array.from({length:6},()=>new T.Vector4(1e6,1e6,1,0))},wk:{value:Array.from({length:32},()=>new T.Vector4())},boatInv:{value:new T.Matrix4()},uHullDim:{value:new T.Vector4(1.12,-2.86,3.1,-0.45)},detail:{value:5},bspeed:{value:0},boostF:{value:0},waveStr:{value:1},windStr:{value:.35},imp:{value:new T.Vector4(0,0,99,0)},wr:{value:Array.from({length:16},()=>new T.Vector4(1e6,1e6,99,0))},wf:{value:Array.from({length:4},()=>new T.Vector4(1e6,1e6,0,0))},uTsunami:{value:new T.Vector4(0,1,1e6,0)},useRefl:{value:1},wkCount:{value:0},wrCount:{value:0}};

/* Pre-baked WebP PBR texture bundle (zero startup procedural canvas baking!) */
const ASSETS=loadPrebakedAssets();
const tex=createCanvasTex;
const {teak,teakNormal,stitch,stitchNormal,dashT,badgeT,flagT,skinTex,skinNormal,hairTex,fabricNormal,vestTex,sandTex,sandNormal,sandHeight,plasterTex,plasterNormal,terraTex,terraNormal,pierTex,pierNormal,woodIntTex,thatchTex,thatchNormal,awningTex,stoneTex,stoneNormal,barkTex,barkNormal,terrazzoTex,grassD,rockD,ropeTex,ropeNormal,rockTex,rockNormal,palmFrondTex,palmFrondNormal,bushTex,bushNormal,canopyTex,canopyNormal,grassTuftTex,fpMaps}=ASSETS;

/* Off-thread Web Worker for island terrain & foliage scatter */
const terrainWorker=createTerrainWorkerClient();
const buildingIsles=new Set(),failedIsles=new Map();let _firstIsleCb=null;

/* sky dome and water */
const skyMat=()=>createSkyMaterial(U);
const dome=new T.Mesh(new T.SphereGeometry(4000,48,24),skyMat());dome.renderOrder=-1;dome.frustumCulled=false;scene.add(dome);
function makeWaterGeo(nw){const g=new T.PlaneGeometry(2,2,nw,nw);g.rotateX(-PI/2);const p=g.attributes.position,f=a=>Math.sign(a)*(90*abs(a)+2900*abs(a)**3);for(let i=0;i<p.count;i++)p.setXYZ(i,f(p.getX(i)),0,f(p.getZ(i)));return g;}
const water=new T.Mesh(makeWaterGeo(mob?150:200),new T.ShaderMaterial({uniforms:U,vertexShader:SKY+WAVE+VS,fragmentShader:SKY+WAVE+FS,transparent:true,depthWrite:true}));water.renderOrder=2;water.frustumCulled=false;scene.add(water);

/* materials with pre-baked WebP albedo & real tangent-space normal maps */
const M=(c,r=.4,m=0,o)=>new T.MeshStandardMaterial({color:lin(c),roughness:r,metalness:m,...o});
const D={side:T.DoubleSide};
const PM=(c,r,m,o)=>new T.MeshPhysicalMaterial({color:lin(c),roughness:r,metalness:m,clearcoat:1,clearcoatRoughness:.035,side:T.DoubleSide,...o});
const white=PM('#F4F1EA',.18,.05),navy=PM('#121821',.2,.48),red=PM('#6e1916',.3,.2),accentPaint=PM('#FF4D1C',.18,.2),chrome=M('#e8edf0',.10,1),darkMetal=M('#1d2228',.3,.78),black=M('#121417',.38,.3),leather=M('#ffffff',.54,0,{map:stitch,normalMap:stitchNormal,normalScale:new T.Vector2(.7,.7)}),vest=M('#ff4d1c',.72),skin=M('#b97e5a',.7),cloth=M('#1d2838',.9),wood=M('#ffffff',.38,0,{map:teak,normalMap:teakNormal,normalScale:new T.Vector2(.85,.85),side:T.DoubleSide});
/* Dynamic live hull waterline wetness & caustic wave-bounce sheen (matching ref photo 4!) */
const hullWetU={y:{value:0},sp:{value:0},t:{value:0}};
function attachHullWetness(mat,key){
 if(!mat||mat.userData._hullWet)return;
 mat.userData._hullWet=true;
 mat.onBeforeCompile=sh=>{
  sh.uniforms.uHWY=hullWetU.y;
  sh.uniforms.uHWSp=hullWetU.sp;
  sh.uniforms.uHWT=hullWetU.t;
  sh.uniforms.uSunCH=U.sunC;
  sh.uniforms.uNtH=U.night;
  sh.vertexShader='varying vec3 vHullWP;\n'+sh.vertexShader.replace(
   '#include <worldpos_vertex>',
   '#include <worldpos_vertex>\nvHullWP=(modelMatrix*vec4(transformed,1.)).xyz;'
  );
  sh.fragmentShader='uniform float uHWY,uHWSp,uHWT,uNtH;uniform vec3 uSunCH;varying vec3 vHullWP;\n'+sh.fragmentShader.replace(
   '#include <color_fragment>',
   `#include <color_fragment>
    float hWaveOff=sin(vHullWP.x*2.4+uHWT*3.1)*.05+cos(vHullWP.z*1.9-uHWT*2.8)*.045;
    float hDH=vHullWP.y-(uHWY+hWaveOff);
    float hWetBand=.14+uHWSp*.58;
    float hWet=1.-smoothstep(hWetBand-.10,hWetBand+.10,hDH);
    float hMen=exp(-pow((hDH-hWetBand*.92)/.055,2.))*(.28+.48*uHWSp);
    diffuseColor.rgb*=1.-hWet*.26-hMen*.16;`
  ).replace(
   '#include <roughnessmap_fragment>',
   `#include <roughnessmap_fragment>
    roughnessFactor=mix(roughnessFactor,.07,clamp(hWet+hMen*.6,0.,1.));`
  ).replace(
   '#include <emissivemap_fragment>',
   `#include <emissivemap_fragment>
    float hCaust=pow(max(0.,sin(vHullWP.z*4.8+uHWT*5.2+sin(vHullWP.y*9.0))*cos(vHullWP.x*5.2-uHWT*4.1)),3.);
    totalEmissiveRadiance+=mix(vec3(.09,.36,.38),uSunCH*.42,.35)*hWet*hCaust*(1.-uNtH*.8)*.36;`
  );
 };
 mat.customProgramCacheKey=()=>`ow_hull_wet_${key}`;
 mat.needsUpdate=true;}
attachHullWetness(white,'w');attachHullWetness(navy,'n');attachHullWetness(red,'r');attachHullWetness(accentPaint,'a');

/* boat — luxury sport cruiser */
const boat=new T.Group();boat.rotation.order='YXZ';scene.add(boat);
function add(g,m,x=0,y=0,z=0,par=boat){const o=new T.Mesh(g,m);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;par.add(o);return o;}
const glow=(c,k)=>new T.MeshBasicMaterial({color:lin(c).multiplyScalar(k),fog:false});
const Z=u=>-2.9+6.2*u,
wd=u=>1.22*(u<.5?.94+.12*u:pow(max(0,1-pow((u-.5)/.5,2.4)),.8)),
ky=u=>-.45+pow(max(0,u-.6)/.4,2.5)*.95,
cy=u=>-.1+pow(max(0,u-.55)/.45,2)*.6,
gy=u=>.55+.2*u*u;
function loft(a,b,mat,u0=0,u1=1,rows=1,bulge=0,uvs=.45,hullUv=false){
 const p=[],uv=[],ix=[],n=88;
 for(const s of[1,-1]){const o=p.length/3;
  for(let i=0;i<=n;i++){const u=u0+(u1-u0)*i/n,A=a(u),B=b(u);
   for(let j=0;j<=rows;j++){const k=j/rows,x=s*max(0,A[0]+(B[0]-A[0])*k+sin(PI*k)*bulge*min(1,wd(u))),y=A[1]+(B[1]-A[1])*k,z=Z(u);
    p.push(x,y,z);uv.push(hullUv?z*uvs:x*uvs,hullUv?y*uvs+k*.45:z*uvs);}}
  for(let i=0;i<n;i++)for(let j=0;j<rows;j++){const q=o+i*(rows+1)+j,r=q+rows+1;ix.push(q,q+1,r,r,q+1,r+1);}}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(ix);g.computeVertexNormals();return add(g,mat);}
/* hull shells + midnight navy band + crisp vermilion racing pinstripe */
loft(u=>[0,ky(u)],u=>[wd(u)*.87,cy(u)],red,0,1,4);
loft(u=>[wd(u)*.87,cy(u)],u=>[wd(u),gy(u)],white,0,1,10,.052,.36,true);
loft(u=>[wd(u)*.918+.054*min(1,wd(u)),cy(u)+(gy(u)-cy(u))*.36],u=>[wd(u)*.96+.051*min(1,wd(u)),cy(u)+(gy(u)-cy(u))*.68],navy);
loft(u=>[wd(u)*.91+.054*min(1,wd(u)),cy(u)+(gy(u)-cy(u))*.28],u=>[wd(u)*.92+.054*min(1,wd(u)),cy(u)+(gy(u)-cy(u))*.35],accentPaint);
/* bow deck + inset teak walkway + anchor hatch + sunpad */
loft(u=>[wd(u),gy(u)],u=>[0,gy(u)+.14],white,.62,1,8,0,.36,true);
loft(u=>[wd(u)*.26,gy(u)+.145],u=>[0,gy(u)+.152],wood,.66,.95,2,0,.7);
loft(u=>[wd(u),gy(u)],u=>[wd(u)-.2,gy(u)+.025],white,0,.62,2);
loft(u=>[wd(u)-.2,gy(u)+.025],u=>[wd(u)-.25,0],white,0,.62,2);
loft(u=>[wd(u)-.25,0],u=>[0,0],wood,0,.62,2,0,.55);
/* transom + sculpted upper cap + OW.01 side badges */
{const w=wd(0);add(new T.ShapeGeometry(new T.Shape([[0,-.45],[w*.87,-.1],[w,.55],[-w,.55],[-w*.87,-.1]].map(a=>new T.Vector2(...a)))),white,0,0,-2.9);
 add(new T.BoxGeometry(w*1.92,.06,.24),white,0,.56,-2.82);}
const badgeM=new T.MeshStandardMaterial({map:badgeT,roughness:.3,metalness:.2,transparent:false});
for(const s of[1,-1]){const bp=add(new T.PlaneGeometry(.76,.19),badgeM,s*1.23,.4,-1.35);bp.rotation.y=s*PI/2;bp.rotation.x=-.03;}
const gp=(u,s,dy,i)=>V3(s*max(0,wd(u)-i),gy(u)+dy,Z(u));
const tube=(pts,r,m,par,seg=60)=>add(new T.TubeGeometry(new T.CatmullRomCurve3(pts),seg,r,10),m,0,0,0,par);
/* gunwale rub rail, stainless bow rail, cleats, fuel caps, speakers */
const rail=[.46,.58,.7,.82,.92,.985];
for(const s of[1,-1]){tube([0,.16,.34,.5,.64,.76,.86,.94,1].map(u=>gp(u,s,0,0)),.042,black);
 tube([0,.16,.34,.5,.64,.76,.86,.94,1].map(u=>gp(u,s,.004,-.025)),.012,chrome);}
tube([...rail.map(u=>gp(u,1,.36,.07)),...rail.slice().reverse().map(u=>gp(u,-1,.36,.07))],.024,chrome);
for(const u of rail)for(const s of[1,-1]){add(new T.CylinderGeometry(.016,.016,.36,8),chrome,...gp(u,s,.18,.07).toArray());add(new T.CylinderGeometry(.032,.036,.02,10),chrome,...gp(u,s,.02,.07).toArray());}
/* bow anchor roller & stainless plow anchor */
add(new T.BoxGeometry(.16,.045,.34),chrome,0,gy(.98)+.13,Z(.99)+.04);
add(new T.ConeGeometry(.075,.22,4),chrome,0,gy(.98)+.12,Z(1)+.14).rotation.x=PI*.58;
add(new T.BoxGeometry(.025,.14,.18),chrome,0,gy(.98)+.06,Z(1)+.06).rotation.x=-.35;
/* cockpit bulkhead + tinted wraparound windshield + wiper */
add(new T.BoxGeometry(2.02,.74,.08),navy,0,.37,.96);
const glass=M('#5e92ad',.02,.88,{transparent:true,opacity:.42,side:T.DoubleSide,depthWrite:false});
const wsM=add(new T.CylinderGeometry(.82,1.02,.47,36,1,true,-1.18,2.36),glass,0,.99,.05);wsM.castShadow=false;wsM.renderOrder=3;
for(const[r,y]of[[.82,1.225],[1.02,.755]])tube([-1.18,-.78,-.4,0,.4,.78,1.18].map(a=>V3(sin(a)*r,y,cos(a)*r+.05)),.024,chrome);
for(const a of[-1.18,-.42,.42,1.18]){const p1=V3(sin(a)*1.02,.755,cos(a)*1.02+.05),p2=V3(sin(a)*.82,1.225,cos(a)*.82+.05);tube([p1,p2],.014,darkMetal,boat,6);}
const wiper=add(new T.BoxGeometry(.014,.32,.014),black,-.36,.97,1.01);wiper.rotation.z=-.35;wiper.rotation.x=-.38;
/* diamond-quilted cushions & sculpted bolster sport chairs */
function cush(a,b,c,m,x,y,z,par){const s=new T.Shape(),r=min(a,b)*.3,h=a/2,v=b/2;
 s.moveTo(r-h,-v);s.lineTo(h-r,-v);s.quadraticCurveTo(h,-v,h,r-v);s.lineTo(h,v-r);s.quadraticCurveTo(h,v,h-r,v);s.lineTo(r-h,v);s.quadraticCurveTo(-h,v,-h,v-r);s.lineTo(-h,r-v);s.quadraticCurveTo(-h,-v,r-h,-v);
 const e=min(.05,c*.32),g=new T.ExtrudeGeometry(s,{depth:c-2*e,bevelThickness:e,bevelSize:e,bevelOffset:-e,bevelSegments:4,curveSegments:10});g.center();return add(g,m,x,y,z,par);}
/* foredeck sunpad cushion + anchor hatch */
cush(1.16,.09,.95,leather,0,gy(.74)+.14,Z(.75)).rotation.x=.04;
cush(1.2,.03,.06,accentPaint,0,gy(.68)+.14,Z(.675));
add(new T.BoxGeometry(.44,.03,.38),white,0,gy(.89)+.14,Z(.89));
add(new T.CylinderGeometry(.03,.03,.038,12),chrome,0,gy(.89)+.145,Z(.865));
/* dual-bolster captain chairs */
for(const x of[-.46,.46]){
 cush(.58,.15,.56,leather,x,.35,-.04);
 cush(.56,.64,.13,leather,x,.68,-.38).rotation.x=-.18;
 cush(.38,.16,.11,leather,x,1.03,-.44).rotation.x=-.12;
 for(const s of[-1,1]){cush(.09,.48,.16,leather,x+s*.27,.62,-.28).rotation.x=-.18;cush(.08,.07,.38,darkMetal,x+s*.29,.49,-.08);}
 add(new T.BoxGeometry(.58,.03,.04),accentPaint,x,.35,-.32);
 add(new T.CylinderGeometry(.075,.11,.26,18),chrome,x,.15,-.04);
 add(new T.CylinderGeometry(.17,.19,.04,20),darkMetal,x,.02,-.04);}
/* aft lounge bench + vermilion piping + stainless grab handle */
cush(1.8,.22,.62,leather,0,.25,-2.42);
cush(1.82,.04,.04,accentPaint,0,.35,-2.13);
cush(1.8,.48,.16,leather,0,.56,-2.72).rotation.x=-.16;
cush(1.82,.04,.04,accentPaint,0,.78,-2.75);
tube([V3(-.72,.6,-2.79),V3(-.72,.68,-2.84),V3(.72,.68,-2.84),V3(.72,.6,-2.79)],.016,chrome,boat,24);
/* console dash, OLED instrument screen, cupholders, rotating wheel, throttle */
cush(.76,.22,.26,black,-.45,.72,.86);
add(new T.BoxGeometry(.58,.19,.02),new T.MeshBasicMaterial({map:dashT}),-.45,.76,.722).rotation.y=PI;
for(const x of[-.14,.14])add(new T.CylinderGeometry(.044,.038,.05,16,1,true),chrome,x,.78,.88);
const wheel=new T.Group();wheel.position.set(-.45,.76,.64);wheel.rotation.x=-.45;boat.add(wheel);
add(new T.TorusGeometry(.17,.022,12,32),black,0,0,0,wheel);
add(new T.CylinderGeometry(.042,.042,.05,16),chrome,0,0,0,wheel).rotation.x=PI/2;
for(let i=0;i<3;i++){const sp=add(new T.BoxGeometry(.024,.155,.014),chrome,0,0,0,wheel);const ang=i*2*PI/3+PI/2;sp.position.set(cos(ang)*.082,sin(ang)*.082,0);sp.rotation.z=ang-PI/2;}
const throt=new T.Group();throt.position.set(-.84,.62,.58);boat.add(throt);
add(new T.BoxGeometry(.08,.07,.16),darkMetal,0,0,0,throt);
const tArm=add(new T.CylinderGeometry(.014,.017,.22,10),chrome,0,.11,0,throt);
const tKnob=add(new T.CylinderGeometry(.024,.024,.08,12),accentPaint,0,.22,0,throt);tKnob.rotation.z=PI/2;
/* crew — anatomically sculpted lifelike sailors with pre-baked PBR normal maps */
const skinM=new T.MeshPhysicalMaterial({color:lin('#f6dfd0'),map:skinTex,normalMap:skinNormal,normalScale:new T.Vector2(.3,.3),roughness:.58,metalness:0,clearcoat:.08,clearcoatRoughness:.55});
const skinM2=new T.MeshPhysicalMaterial({color:lin('#edd2bf'),map:skinTex,normalMap:skinNormal,normalScale:new T.Vector2(.3,.3),roughness:.60,metalness:0,clearcoat:.08,clearcoatRoughness:.55});
const hairM=M('#ffffff',.44,.08,{map:hairTex,bumpMap:hairTex,bumpScale:.012});
const browM=M('#1a120d',.75),lipsM=M('#945247',.48),vestM=M('#ffffff',.62,.02,{map:vestTex,normalMap:fabricNormal,normalScale:new T.Vector2(.45,.45),side:T.DoubleSide});
const strapM=M('#181b20',.72),reflM=M('#e8edf0',.2,.7),polo=M('#f3efe6',.86,0,{normalMap:fabricNormal,normalScale:new T.Vector2(.35,.35)}),navyC=M('#162338',.84,0,{normalMap:fabricNormal,normalScale:new T.Vector2(.35,.35)});
const khaki=M('#937d57',.9,0,{normalMap:fabricNormal,normalScale:new T.Vector2(.35,.35)}),chinosD=M('#222e40',.9,0,{normalMap:fabricNormal,normalScale:new T.Vector2(.35,.35)}),shoeSole=M('#edeae2',.72),sockM=M('#ebe8e0',.9);
const lensM=PM('#0e1c28',.03,.92,{transparent:true,opacity:.88});
const lathe=(pts,m,par,a,b)=>add(new T.LatheGeometry(pts.map(q=>new T.Vector2(...q)),28,a,b),m,0,.45,-.1,par);
function limb(a,b,r1,r2,m,par){const d=b.clone().sub(a),o=add(new T.CylinderGeometry(r2,r1,d.length(),18),m,0,0,0,par);o.position.copy(a).addScaledVector(d,.5);o.quaternion.setFromUnitVectors(V3(0,1,0),d.normalize());add(new T.SphereGeometry(r2,16,12),m,b.x,b.y,b.z,par);}
function smoothArm(pts,r0,r1,m,par,seg=20){
 const curve=new T.CatmullRomCurve3(pts),frames=curve.computeFrenetFrames(seg,false),radSeg=14,p=[],ix=[],uv=[];
 for(let i=0;i<=seg;i++){const t=i/seg,c=curve.getPointAt(t),r=r0+(r1-r0)*t+(t>.28&&t<.62?sin((t-.28)/.34*PI)*.008:0),N=frames.normals[i],B=frames.binormals[i];
  for(let j=0;j<=radSeg;j++){const a=j/radSeg*PI*2,ca=cos(a),sa=sin(a);p.push(c.x+(N.x*ca+B.x*sa)*r,c.y+(N.y*ca+B.y*sa)*r,c.z+(N.z*ca+B.z*sa)*r);uv.push(j/radSeg,t);}}
 for(let i=0;i<seg;i++)for(let j=0;j<radSeg;j++){const q=i*(radSeg+1)+j,w=q+radSeg+1;ix.push(q,q+1,w,w,q+1,w+1);}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(ix);g.computeVertexNormals();return add(g,m,0,0,0,par);}
const ball=(r,m,x,y,z,par)=>add(new T.SphereGeometry(r,20,14),m,x,y,z,par);
function buildHeadGeo(){
 const g=new T.SphereGeometry(.108,36,28),p=g.attributes.position;
 for(let i=0;i<p.count;i++){let x=p.getX(i),y=p.getY(i),z=p.getZ(i);
  const ny=y/.108,nz=z/.108;
  /* natural skull proportions: taller cranium, tapered jawline, cheekbones, brow & occiput */
  x*=.91;y*=1.16;z*=.99;
  if(ny<-.15){const t=clamp((-ny-.15)/.85,0,1);x*=1-.26*t*t;if(nz>0){z+=.008*(1-t)*t;if(ny<-.72)z-=.008*(t-.67);}}
  if(ny>.1&&nz<-.1)z-=.012*sin(ny*PI*.8);
  if(nz>.45&&abs(ny-.02)<.24)x*=1.045;
  if(nz>.65&&ny>.16&&ny<.42)z+=.007;
  if(nz>.68&&abs(ny-.11)<.1&&abs(x)>.02)z-=.006;
  p.setXYZ(i,x,y,z);}
 g.computeVertexNormals();return g;}
const headGeo=buildHeadGeo();
function makeHand(m,par,pos,rot,curl=.5){
 const h=new T.Group();h.position.copy(pos);h.rotation.set(...rot);par.add(h);
 add(new T.BoxGeometry(.056,.024,.064),m,0,0,.028,h);
 add(new T.SphereGeometry(.028,12,10),m,0,0,.008,h).scale.set(1,.44,.8);
 for(let i=0;i<4;i++){const fx=-.021+i*.014,fl=.044-(i===0||i===3?.007:0);
  const fg2=new T.Group();fg2.position.set(fx,0,.056);fg2.rotation.x=curl*.65;h.add(fg2);
  add(new T.CylinderGeometry(.0062,.007,fl,8),m,0,0,fl/2,fg2).rotation.x=PI/2;
  const tp=add(new T.CylinderGeometry(.0052,.006,.028,8),m,0,-sin(curl*.5)*.008,fl+.01,fg2);tp.rotation.x=PI/2+curl*.55;}
 const th=new T.Group();th.position.set(.03,-.004,.024);th.rotation.set(.25,.55,0);h.add(th);
 add(new T.CylinderGeometry(.0065,.008,.038,8),m,0,0,.019,th).rotation.x=PI/2;
 return h;}
function makeSneaker(par,x,z,yaw=0){
 const s=new T.Group();s.position.set(x,.03,z);s.rotation.y=yaw;par.add(s);
 const sh=new T.Shape();sh.moveTo(-.046,-.085);sh.quadraticCurveTo(-.052,0,-.042,.085);sh.quadraticCurveTo(0,.128,.042,.085);sh.quadraticCurveTo(.052,0,.046,-.085);sh.quadraticCurveTo(0,-.108,-.046,-.085);
 const soleG=new T.ExtrudeGeometry(sh,{depth:.022,bevelEnabled:true,bevelThickness:.004,bevelSize:.004,bevelSegments:2,curveSegments:10});soleG.rotateX(PI/2);add(soleG,shoeSole,0,.014,0,s);
 const upG=new T.ExtrudeGeometry(sh,{depth:.048,bevelEnabled:true,bevelThickness:.01,bevelSize:.003,bevelSegments:3,curveSegments:10});upG.rotateX(PI/2);add(upG,navyC,0,.06,0,s).scale.set(.92,1,.88);
 add(new T.SphereGeometry(.04,14,10),shoeSole,0,.032,.072,s).scale.set(.98,.52,1.15);
 for(let i=0;i<3;i++)add(new T.BoxGeometry(.052,.006,.009),shoeSole,0,.066,.008+i*.02,s).rotation.x=.22;
 add(new T.CylinderGeometry(.032,.036,.042,12),sockM,0,.072,-.048,s);}
function person(x,shirt,pants,drive,sm){
 const g=new T.Group();g.position.x=x;boat.add(g);
 /* sculpted torso with subtle chest/back contour + folded polo collar */
 lathe([[0,0],[.152,.01],[.156,.13],[.184,.26],[.212,.4],[.195,.485],[.125,.535],[.056,.56],[0,.56]],shirt,g).scale.z=.68;
 add(new T.TorusGeometry(.068,.018,10,22),shirt,0,.995,-.1,g).rotation.x=PI/2+.16;
 add(new T.BoxGeometry(.036,.12,.018),black,0,.92,.022,g);
 /* multi-panel offshore life-vest (PFD) with shoulder harness, waist belts & buckles */
 lathe([[.174,.11],[.205,.21],[.232,.36],[.22,.445],[.165,.51]],vestM,g,.36,2*PI-.72).scale.z=.76;
 for(const s of[-1,1]){
  tube([V3(s*.085,.95,-.005),V3(s*.1,.99,-.09),V3(s*.09,.94,-.2),V3(s*.085,.7,-.26)],.02,vestM,g,14);
  add(new T.BoxGeometry(.046,.016,.01),reflM,s*.096,.996,-.095,g);
  add(new T.BoxGeometry(.046,.016,.01),reflM,s*.085,.76,-.262,g).rotation.x=-.12;}
 for(const y of[.62,.75]){
  tube([V3(-.18,y,-.1),V3(-.13,y,.02),V3(0,y,.052),V3(.13,y,.02),V3(.18,y,-.1)],.013,strapM,g,16);
  add(new T.BoxGeometry(.054,.032,.024),darkMetal,0,y,.054,g);
  add(new T.BoxGeometry(.018,.026,.028),chrome,0,y,.055,g);}
 add(new T.CylinderGeometry(.005,.005,.11,6),accentPaint,-.09,.82,.048,g).rotation.z=.2;
 /* neck + sternocleidomastoid contour */
 smoothArm([V3(0,.95,-.1),V3(0,1.02,-.095),V3(0,1.09,-.088)],.054,.048,sm,g,10);
 /* sculpted head */
 const hd=new T.Group();hd.position.set(0,1.06,-.088);g.add(hd);
 add(headGeo,sm,0,.135,0,hd);
 /* contoured nose bridge, tip & alae */
 smoothArm([V3(0,.158,.094),V3(0,.122,.116),V3(0,.11,.108)],.011,.015,sm,hd,8);
 for(const s of[-1,1])ball(.0095,sm,s*.012,.112,.108,hd).scale.set(1.1,.8,.9);
 /* soft sculpted lips & chin line */
 tube([V3(-.024,.076,.086),V3(0,.074,.097),V3(.024,.076,.086)],.007,lipsM,hd,10);
 /* eyebrows */
 for(const s of[-1,1])tube([V3(s*.018,.168,.094),V3(s*.042,.174,.09),V3(s*.062,.166,.076)],.0048,browM,hd,8);
 /* outer helix ears */
 for(const s of[-1,1]){const e=add(new T.TorusGeometry(.021,.0085,8,16,PI*1.35),sm,s*.098,.13,-.004,hd);e.rotation.set(0,s*PI/2,-PI*.35);e.scale.set(1,1.35,.68);}
 /* aviator / wayfarer polarized sunglasses with chrome rims & temple arms */
 tube([V3(-.016,.155,.104),V3(0,.16,.106),V3(.016,.155,.104)],.0038,chrome,hd,8);
 tube([V3(-.018,.143,.104),V3(0,.145,.106),V3(.018,.143,.104)],.0032,chrome,hd,8);
 for(const s of[-1,1]){
  const l=add(new T.CylinderGeometry(.026,.022,.008,16),lensM,s*.041,.146,.102,hd);l.rotation.x=PI/2;l.scale.set(1.18,.88,1);
  const rim=add(new T.TorusGeometry(.025,.0034,6,18),darkMetal,s*.041,.146,.104,hd);rim.scale.set(1.18,.88,1);
  tube([V3(s*.069,.151,.095),V3(s*.096,.152,.045),V3(s*.102,.146,-.015)],.0034,darkMetal,hd,8);}
 if(drive){
  /* sculpted baseball cap with curved arched brim + short nape hair peeking underneath */
  add(new T.SphereGeometry(.109,28,16,0,2*PI,PI*.38,PI*.24),hairM,0,.135,-.018,hd);
  const cap=add(new T.SphereGeometry(.116,32,18,0,2*PI,0,PI*.54),navyC,0,.156,-.008,hd);cap.rotation.x=-.34;cap.scale.set(.96,1.02,1.04);
  ball(.012,accentPaint,0,.268,-.042,hd).scale.set(1,.55,1);
  const brimG=new T.CylinderGeometry(.145,.155,.011,24,1,false,-PI*.31,PI*.62);
  const brim=add(brimG,navyC,0,.19,.042,hd);brim.scale.set(.78,1,1.12);brim.rotation.x=.09;
  const trim=add(new T.TorusGeometry(.146,.0045,6,20,PI*.58),accentPaint,0,.19,.042,hd);trim.rotation.set(PI/2+.09,0,PI*.21);trim.scale.set(.78,1.12,1);
 }else{
  /* layered swept hair crown, sleek tapered locks & sideburns */
  add(new T.SphereGeometry(.117,32,18,0,2*PI,0,PI*.56),hairM,0,.152,-.014,hd).rotation.x=-.4;
  for(const[ox,py,r]of[[0,.248,.025],[-.036,.242,.022],[.036,.242,.022],[-.066,.225,.018],[.066,.225,.018]]){
   tube([V3(ox,.21,.07),V3(ox*.95,py,.01),V3(ox*.92,py-.018,-.065),V3(ox*.85,.175,-.108)],r,hairM,hd,12);}
  for(const s of[-1,1])tube([V3(s*.093,.158,.024),V3(s*.1,.128,.01),V3(s*.092,.105,-.018)],.012,hairM,hd,8);}
 /* articulated arms with sleeve cuffs, watch, sculpted hands & legs with sneakers */
 for(const s of[1,-1]){
  const sh=V3(s*.2,.9,-.1);
  const el=drive?V3(s*.27,.72,.17):s>0?V3(.31,.74,-.03):V3(-.25,.69,.1);
  const hn=drive?V3(s*.155+.01,.775,.61):s>0?V3(.34,.57,.16):V3(-.14,.53,.28);
  const mid=sh.clone().lerp(el,.56);
  ball(.074,shirt,sh.x,sh.y,sh.z,g);
  smoothArm([sh,sh.clone().lerp(el,.35),mid],.068,.058,shirt,g,12);
  add(new T.TorusGeometry(.059,.009,8,18),shirt,mid.x,mid.y,mid.z,g).quaternion.setFromUnitVectors(V3(0,0,1),el.clone().sub(sh).normalize());
  smoothArm([mid.clone().lerp(el,.2),el,hn],.052,.031,sm,g,18);
  if(drive&&s>0){const wg=add(new T.CylinderGeometry(.036,.036,.018,16),strapM,hn.x+.012,hn.y-.005,hn.z-.06,g);wg.rotation.x=PI/2;add(new T.CylinderGeometry(.016,.016,.022,14),chrome,hn.x+.028,hn.y+.014,hn.z-.06,g).rotation.z=PI/2;}
  const hRot=drive?[PI*.45,s*-.25,s*-.2]:s>0?[PI*.15,.15,-.3]:[.12,-.1,.25];
  makeHand(sm,g,hn,hRot,drive?.75:.35);
  /* smooth contoured legs + cuff + low-top deck sneakers */
  const hip=V3(s*.105,.46,-.08),kn=V3(s*.132,.515,.36),ft=V3(s*.15,.11,.5);
  smoothArm([hip,V3(s*.12,.5,.14),kn],.096,.07,pants,g,16);
  smoothArm([kn,V3(s*.142,.31,.43),ft],.069,.042,pants,g,16);
  makeSneaker(g,ft.x,ft.z+.02,s*-.08);}
 return{g,hd};}
const procMen=[person(-.46,navyC,khaki,true,skinM),person(.46,polo,chinosD,false,skinM2)];
procMen.forEach(p=>{p.g.userData._isProcCrew=true;});
const men=procMen.map(p=>({g:p.g,hd:p.hd,sp:null,baseHdQ:p.hd.quaternion.clone(),baseSpQ:null,mixer:null,isGLB:false,by:0}));
let drv=men[0].g,glbPickIdx=0;
/* optional realistic rigged .glb crew loader (Mixamo / Ready Player Me / Blender / VRM) */
const _pq=new T.Quaternion(),_dq=new T.Quaternion(),_ax=V3(0,0,0),_bx=new T.Box3(),_bs=V3(0,0,0),_bc=V3(0,0,0);
function _bn(n){return(n||'').toLowerCase().replace(/^.*[:|]/,'').replace(/^mixamorig\d*_?/,'').replace(/[^a-z0-9]/g,'');}
function _findBone(root,aliases){let hit=null;root.traverse(o=>{if(hit||!(o.isBone||o.type==='Bone'||o.type==='Object3D'))return;if(aliases.includes(_bn(o.name)))hit=o;});if(!hit)root.traverse(o=>{if(hit||!o.isBone)return;const k=_bn(o.name);if(aliases.some(a=>k.endsWith(a)))hit=o;});return hit;}
function _rotWorld(bone,wx,wy,wz,ang){
 if(!bone||!bone.parent)return;bone.parent.updateWorldMatrix(true,false);bone.parent.getWorldQuaternion(_pq);
 _dq.setFromAxisAngle(_ax.set(wx,wy,wz).normalize(),ang);
 bone.quaternion.premultiply(_pq.clone().invert().multiply(_dq).multiply(_pq));bone.updateMatrixWorld(true);}
function _aimBone(bone,child,dir){
 if(!bone||!child||!bone.parent)return;bone.updateWorldMatrix(true,true);
 const a=V3(0,0,0),b=V3(0,0,0),cur=V3(0,0,0);bone.getWorldPosition(a);child.getWorldPosition(b);
 cur.subVectors(b,a);if(cur.lengthSq()<1e-6)return;cur.normalize();
 const tgt=dir.clone().normalize();if(tgt.lengthSq()<1e-6)return;
 _dq.setFromUnitVectors(cur,tgt);bone.parent.getWorldQuaternion(_pq);
 bone.quaternion.premultiply(_pq.clone().invert().multiply(_dq).multiply(_pq));bone.updateMatrixWorld(true);}
function _ikArm(arm,fore,hand,target,poleHint){
 if(!arm||!fore||!hand)return;arm.updateWorldMatrix(true,true);
 const S=V3(0,0,0),E=V3(0,0,0),H=V3(0,0,0);arm.getWorldPosition(S);fore.getWorldPosition(E);hand.getWorldPosition(H);
 const L1=S.distanceTo(E),L2=E.distanceTo(H);if(L1<1e-4||L2<1e-4)return;
 const toT=target.clone().sub(S),rawD=toT.length(),d=clamp(rawD,Math.abs(L1-L2)+.02,L1+L2-.004);
 const dir=rawD>1e-5?toT.divideScalar(rawD):V3(0,0,1);
 const a=(L1*L1-L2*L2+d*d)/(2*d),h=Math.sqrt(max(0,L1*L1-a*a));
 const pole=poleHint.clone().addScaledVector(dir,-poleHint.dot(dir));if(pole.lengthSq()<1e-6)pole.set(0,-1,0);pole.normalize();
 const elbow=S.clone().addScaledVector(dir,a).addScaledVector(pole,h);
 _aimBone(arm,fore,elbow.clone().sub(S));_aimBone(fore,hand,target.clone().sub(elbow));}
function _curlFingers(root,sidePrefix,amt=.42){
 root.traverse(o=>{if(!o.isBone)return;const k=_bn(o.name);
  if(k.startsWith(sidePrefix)&&/hand(index|middle|ring|pinky)[123]$/.test(k)){
   const q=new T.Quaternion().setFromAxisAngle(V3(1,0,0),amt*(k.endsWith('3')?.6:1));o.quaternion.multiply(q);}});}
/* Live world-height shoe & lower-trouser wetness uniforms (darkens & adds glossy wet sheen when waves wash over feet!) */
const crewWet=[
 {uWetY:{value:-99},uWetAmt:{value:0},wetH:0,uSandDust:{value:0},uBaseY:{value:0}},
 {uWetY:{value:-99},uWetAmt:{value:0},wetH:0,uSandDust:{value:0},uBaseY:{value:0}}
];
let remoteCapTpl=null,remoteCapClips=null;
const crewFabricNorm=fabricNormal.clone();crewFabricNorm.repeat.set(9,9);crewFabricNorm.needsUpdate=true;
function enhanceCrewMaterial(m,idx){
 if(!m||m.userData._crewEnh)return;
 m.userData._crewEnh=true;
 const nm=(m.name||'').toLowerCase();
 const isSkin=/skin|head|face|hand|arm|body/.test(nm)&&!/shoe|boot|pant|shirt|suit|coat|hat|hair|eye/.test(nm);
 const isEye=/eye|teeth|tongue|lash/.test(nm);
 if(m.map)m.map.anisotropy=8;
 if(m.normalMap)m.normalMap.anisotropy=8;
 if(!isEye&&!isSkin&&!m.normalMap&&m.isMeshStandardMaterial){
  m.normalMap=crewFabricNorm;m.normalScale=new T.Vector2(.30,.30);
 }
 if(isSkin){
  m.roughness=clamp(m.roughness||.56,.48,.62);
  m.envMapIntensity=.88;
 }else if(!isEye){
  m.envMapIntensity=1.18;
 }
 if(!m.isMeshStandardMaterial||isEye)return;
 const cw=crewWet[idx];
 m.onBeforeCompile=sh=>{
  sh.uniforms.uWetY=cw.uWetY;
  sh.uniforms.uWetAmt=cw.uWetAmt;
  sh.uniforms.uSandDust=cw.uSandDust;
  sh.uniforms.uBaseY=cw.uBaseY;
  sh.uniforms.uSunDirC=U.sun;
  sh.uniforms.uSunColC=U.sunC;
  sh.uniforms.uNtC=U.night;
  sh.vertexShader='varying float vCrewWY;varying vec3 vCrewWP;\n'+sh.vertexShader.replace(
   '#include <skinning_vertex>',
   '#include <skinning_vertex>\nvCrewWP=(modelMatrix*vec4(transformed,1.)).xyz;\nvCrewWY=vCrewWP.y;'
  );
  sh.fragmentShader='uniform float uWetY,uWetAmt,uSandDust,uBaseY,uNtC;uniform vec3 uSunDirC,uSunColC;varying float vCrewWY;varying vec3 vCrewWP;\n'+sh.fragmentShader.replace(
   '#include <color_fragment>',
   `#include <color_fragment>
    float cWet=(1.-smoothstep(uWetY-.05,uWetY+.04,vCrewWY))*uWetAmt;
    float cWick=exp(-pow((vCrewWY-(uWetY+.025))/.035,2.))*uWetAmt*.25;
    diffuseColor.rgb*=1.-cWet*.48-cWick*.26;
    float cDust=(1.-smoothstep(.04,.38,vCrewWY-uBaseY))*uSandDust*(1.-cWet*.85);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.58,.46,.30),cDust*.34);`
  ).replace(
   '#include <roughnessmap_fragment>',
   `#include <roughnessmap_fragment>
    roughnessFactor=mix(roughnessFactor,.10,cWet);`
  );
  if(isSkin){
   sh.fragmentShader=sh.fragmentShader.replace(
    '#include <emissivemap_fragment>',
    `#include <emissivemap_fragment>
     vec3 cV=normalize(cameraPosition-vCrewWP);
     float cSSS=pow(max(dot(cV,-uSunDirC),0.),2.6)*(1.-uNtC*.85);
     totalEmissiveRadiance+=diffuseColor.rgb*(vec3(.075,.026,.016)+uSunColC*vec3(.34,.15,.08)*cSSS);`
   );
  }else{
   sh.fragmentShader=sh.fragmentShader.replace(
    '#include <emissivemap_fragment>',
    `#include <emissivemap_fragment>
     float cRim=pow(1.-clamp(dot(normalize(vNormal),normalize(vViewPosition)),0.,1.),3.8);
     totalEmissiveRadiance+=diffuseColor.rgb*uSunColC*cRim*(.085*(1.-uNtC*.78));`
   );
  }
 };
 m.customProgramCacheKey=()=>`crew_pbr_wet_p3_${idx}_${isSkin?1:0}`;
 m.needsUpdate=true;}
function installGLBCrew(gltf,idx,label,quiet){
 try{
 const seatX=idx?.46:-.46,seatY=idx?.53:.52,seatZ=idx?0:.05,raw=gltf.scene||gltf.scenes[0];if(!raw)return;
 const holder=new T.Group();holder.position.set(seatX,0,0);
 holder.add(raw);raw.updateMatrixWorld(true);
 _bx.setFromObject(raw);_bx.getSize(_bs);
 const upL=_findBone(raw,['leftupleg','thighl','lthigh','leftthigh','uplegl']);
 const upR=_findBone(raw,['rightupleg','thighr','rthigh','rightthigh','uplegr']);
 const loL=_findBone(raw,['leftleg','calfl','lcalf','leftcalf','shinl']);
 const loR=_findBone(raw,['rightleg','calfr','rcalf','rightcalf','shinr']);
 const ftL=_findBone(raw,['leftfoot','footl','lfoot']);
 const ftR=_findBone(raw,['rightfoot','footr','rfoot']);
 const toeL=_findBone(raw,['lefttoebase','toel','ltoe','lefttoe','lefttoeend']);
 const toeR=_findBone(raw,['righttoebase','toer','rtoe','righttoe','righttoeend']);
 const armL=_findBone(raw,['leftarm','upperarml','lupperarm','leftupperarm']);
 const armR=_findBone(raw,['rightarm','upperarmr','rupperarm','rightupperarm']);
 const foreL=_findBone(raw,['leftforearm','lowerarml','llowerarm','leftlowerarm']);
 const foreR=_findBone(raw,['rightforearm','lowerarmr','rlowerarm','rightlowerarm']);
 const handL=_findBone(raw,['lefthand','handl','lhand']);
 const handR=_findBone(raw,['righthand','handr','rhand']);
 const hips=_findBone(raw,['hips','pelvis','hip']);
 const sp0=_findBone(raw,['spine','lowerback','waist']);
 const sp1=_findBone(raw,['spine1','midspine']);
 const sp2=_findBone(raw,['spine2','chest','upperchest']);
 const sp=sp1||sp2||sp0;
 const neck=_findBone(raw,['neck']);
 const shL=_findBone(raw,['leftshoulder','shoulderl','lshoulder','claviclel']);
 const shR=_findBone(raw,['rightshoulder','shoulderr','rshoulder','clavicler']);
 const hd=_findBone(raw,['head','neck'])||new T.Object3D();
 const hdTop=_findBone(raw,['headtopend','headend']);
 const isStandingRig=!!(upL&&upR);
 /* measure true rendered height from bones (immune to Mixamo scale=0.01 SkinnedMesh Box3 bug) */
 let srcH=_bs.y;
 if(isStandingRig&&(ftL||ftR)&&(hdTop||hd.parent)){
  const pT=V3(0,0,0),pL=V3(0,0,0),pR=V3(0,0,0);
  (hdTop||hd).getWorldPosition(pT);
  const fy=ftL&&ftR?(ftL.getWorldPosition(pL).y+ftR.getWorldPosition(pR).y)*.5:(ftL||ftR).getWorldPosition(pL).y;
  const boneH=Math.abs(pT.y-fy)/(hdTop?.91:.82);
  if(Number.isFinite(boneH)&&boneH>.05)srcH=boneH;}
 if(!Number.isFinite(srcH)||srcH<.01){if(!quiet)toast('Invalid .glb scale');return;}
 const targetH=isStandingRig?(idx?1.76:1.82):1.08;
 raw.scale.setScalar(targetH/srcH);raw.updateMatrixWorld(true);
 /* apply PBR polish + crisp shadows */
 raw.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true;o.frustumCulled=false;const ms=Array.isArray(o.material)?o.material:[o.material];ms.forEach(m=>enhanceCrewMaterial(m,idx));}});
 /* play only sit/drive/idle/breath clips (never dance/walk/run) */
 let mixer=null,hasSitClip=false;
 if(gltf.animations&&gltf.animations.length){
  const clip=gltf.animations.find(c=>/sit|drive|helm/i.test(c.name))||gltf.animations.find(c=>/idle|breath/i.test(c.name))||gltf.animations.find(c=>/tpose/i.test(c.name));
  if(clip){mixer=new T.AnimationMixer(raw);hasSitClip=/sit|drive|helm/i.test(clip.name);mixer.clipAction(clip).play();mixer.update(0);if(/tpose/i.test(clip.name)){mixer.stopAllAction();mixer=null;}}}
 /* snapshot standing rest pose + exact foot-to-ground offset + bone parent-space inverse quats for true world-axis gait */
 holder.updateMatrixWorld(true);
 const bones={upL,upR,loL,loR,ftL,ftR,toeL,toeR,armL,armR,foreL,foreR,handL,handR,hips,sp,sp0,sp1,sp2,neck,shL,shR,hd,raw};
 let standBones=null,standRawPos=null,standQuats=null,standParentInv=null,soleH=.105,toeSoleH=.03,fingerIdx=[];
 if(isStandingRig){
  standBones=[];raw.traverse(o=>{if(o.isBone)standBones.push(o);});
  standBones.forEach((b,i)=>{const k=_bn(b.name);if(/^(left|right)hand(index|middle|ring|pinky)[123]$/.test(k))fingerIdx.push([i,k.endsWith('3')?.65:1]);});
  const tmpRaw=raw.position.clone();
  if(upL&&loL)_aimBone(upL,loL,V3(0,-1,0));
  if(loL&&ftL)_aimBone(loL,ftL,V3(0,-1,0));
  if(upR&&loR)_aimBone(upR,loR,V3(0,-1,0));
  if(loR&&ftR)_aimBone(loR,ftR,V3(0,-1,0));
  _aimBone(armL,foreL,V3(.16,-.98,.06));_aimBone(armR,foreR,V3(-.16,-.98,.06));
  _aimBone(foreL,handL,V3(.06,-.96,.24));_aimBone(foreR,handR,V3(-.06,-.96,.24));
  holder.updateMatrixWorld(true);
  const f1=V3(0,0,0),f2=V3(0,0,0),t1=V3(0,0,0),t2=V3(0,0,0),hipW=V3(0,0,0);
  const fy=ftL&&ftR?(ftL.getWorldPosition(f1).y+ftR.getWorldPosition(f2).y)*.5:(ftL||ftR||hips).getWorldPosition(f1).y;
  const ty=toeL&&toeR?(toeL.getWorldPosition(t1).y+toeR.getWorldPosition(t2).y)*.5:(toeL||toeR)?(toeL||toeR).getWorldPosition(t1).y:NaN;
  (hips||upL).getWorldPosition(hipW);
  /* measure exact outsole bottom from mesh bounds when valid (safe fallback for 0.01 Mixamo rigs) */
  _bx.setFromObject(raw);const minY=Number.isFinite(_bx.min.y)?_bx.min.y:NaN;
  soleH=(Number.isFinite(minY)&&fy-minY>.06&&fy-minY<.16)?(fy-minY):(.105*(targetH/1.82));
  toeSoleH=(Number.isFinite(ty)&&Number.isFinite(minY)&&ty-minY>.012&&ty-minY<.065)?(ty-minY):(.03*(targetH/1.82));
  standRawPos=V3(seatX-hipW.x,-fy+soleH,0-hipW.z);
  standQuats=standBones.map(b=>b.quaternion.clone());
  standParentInv=standBones.map(b=>{const q=new T.Quaternion();if(b.parent)b.parent.getWorldQuaternion(q);return q.invert();});
  if(idx===0){
   const tpl=skeletonClone(raw);
   tpl.position.copy(standRawPos);
   remoteCapTpl={raw:tpl,soleH,basePos:standRawPos.clone()};
  }
  raw.position.copy(tmpRaw);
  _aimBone(armL,foreL,V3(.5,-.86,0));_aimBone(armR,foreR,V3(-.5,-.86,0));
  holder.updateMatrixWorld(true);}
 /* seat hip-joint (UpLeg midpoint) squarely onto the helm chair cushion before IK */
 holder.updateMatrixWorld(true);
 if(upL&&upR){const p1=V3(0,0,0),p2=V3(0,0,0);upL.getWorldPosition(p1);upR.getWorldPosition(p2);p1.add(p2).multiplyScalar(.5);raw.position.x+=seatX-p1.x;raw.position.y+=seatY-p1.y;raw.position.z+=seatZ-p1.z;}
 else if(hips){const hp=V3(0,0,0);hips.getWorldPosition(hp);raw.position.x+=seatX-hp.x;raw.position.y+=seatY-hp.y;raw.position.z+=seatZ-hp.z;}
 else{_bx.setFromObject(raw);_bx.getCenter(_bc);raw.position.x+=seatX-_bc.x;raw.position.y+=seatY-_bx.min.y;raw.position.z+=seatZ-_bc.z;}
 holder.updateMatrixWorld(true);
 /* pose standing rigs using direction-aiming & 2-bone IK (works for both A-pose and T-pose) */
 if(isStandingRig&&!hasSitClip){
  _aimBone(upL,loL,V3(.08,.05,1));_aimBone(upR,loR,V3(-.08,.05,1));
  _aimBone(loL,ftL,V3(.04,-.92,.4));_aimBone(loR,ftR,V3(-.04,-.92,.4));
  if(idx===0){
   _rotWorld(sp,1,0,0,.24);_rotWorld(hd,1,0,0,-.24);holder.updateMatrixWorld(true);
   _ikArm(armL,foreL,handL,V3(-.45+.165,.79,.62),V3(.85,-.45,-.2));
   _ikArm(armR,foreR,handR,V3(-.45-.165,.79,.62),V3(-.85,-.45,-.2));
   _curlFingers(raw,'left',.48);_curlFingers(raw,'right',.48);
  }else{
   _rotWorld(sp,1,0,0,-.1);_rotWorld(hd,1,0,0,.08);holder.updateMatrixWorld(true);
   _aimBone(armL,foreL,V3(.24,-.86,.45));_aimBone(foreL,handL,V3(-.16,-.28,.95));
   _aimBone(armR,foreR,V3(-.22,-.86,.47));_aimBone(foreR,handR,V3(.14,-.26,.95));
   _curlFingers(raw,'left',.24);_curlFingers(raw,'right',.24);}}
 const seatedRawPos=raw.position.clone(),seatedQuats=standBones?standBones.map(b=>b.quaternion.clone()):null;
 /* remove previous GLB if any, hide procedural fallback, install new crew slot */
 if(typeof onFoot!=='undefined'&&onFoot&&idx===0)exitFoot(true);
 if(typeof helper!=='undefined'&&helper.active&&idx===1)returnHelperToBoat(true);
 if(men[idx].isGLB&&men[idx].g.parent)men[idx].g.parent.remove(men[idx].g);
 if(men[idx].mixer)men[idx].mixer.stopAllAction();
 procMen[idx].g.visible=false;boat.add(holder);
 men[idx]={g:holder,hd,sp,baseHdQ:hd.quaternion.clone(),baseSpQ:sp?sp.quaternion.clone():null,mixer,isGLB:true,by:holder.position.y,hy:0,hx:0,bones,standBones,standQuats,standParentInv,standRawPos,seatedQuats,seatedRawPos,seatX,seatZ:0,soleH,toeSoleH,fingerIdx,pullStrain:0,haulBlend:0,jumpW:0,footLift:0};
 if(typeof applyCrewSeatOffsets==='function')applyCrewSeatOffsets();
 if(idx===0){drv=men[0].g;ensureHumanRigState(men[0]);}
 /* Shopkeepers & pier fishermen intentionally keep unique character builds & personalities! */
 if($('p_glb_rst'))$('p_glb_rst').hidden=false;
 if(!quiet)toast(`${idx?'Passenger':'Captain'} loaded: ${label||'3D model'}`);
 }catch(e){console.warn('GLB install failed:',label,e);if(!quiet)toast('Could not install .glb model');}}
function resetCrewToProcedural(){
 if(typeof helper!=='undefined'&&helper.active)returnHelperToBoat(true);
 if(typeof onFoot!=='undefined'&&onFoot)exitFoot(true);
 [0,1].forEach(i=>{if(men[i].isGLB){if(men[i].g.parent)men[i].g.parent.remove(men[i].g);if(men[i].mixer)men[i].mixer.stopAllAction();procMen[i].g.visible=true;
  men[i]={g:procMen[i].g,hd:procMen[i].hd,sp:null,baseHdQ:procMen[i].hd.quaternion.clone(),baseSpQ:null,mixer:null,isGLB:false,by:0,hy:0,hx:0};}});
 drv=men[0].g;if($('p_glb_rst'))$('p_glb_rst').hidden=true;toast('Restored default crew');}
function loadGLBFile(file,idx){
 if(!GLTFLoader){toast('GLTFLoader unavailable (offline)');return;}
 const fr=new FileReader();
 fr.onload=()=>{try{new GLTFLoader().parse(fr.result,'',g=>installGLBCrew(g,idx,file.name),()=>toast('Could not parse .glb file'));}catch(e){toast('Could not parse .glb file');}};
 fr.readAsArrayBuffer(file);}
/* ---- Unarmed Human Mixamo MoCap Retargeter (Xbot.glb -> Ready Player Me crew) ---- */
let mocapGLTF=null,mocapRestBones=null,mocapRestQ=null,mocapRestP=null;
function restoreXbotRest(sRoot){
 if(!mocapRestBones){
  mocapRestBones=[];mocapRestQ=[];mocapRestP=[];
  sRoot.traverse(o=>{if(o.isBone){mocapRestBones.push(o);mocapRestQ.push(o.quaternion.clone());mocapRestP.push(o.position.clone());}});
 }else{
  for(let i=0;i<mocapRestBones.length;i++){mocapRestBones[i].quaternion.copy(mocapRestQ[i]);mocapRestBones[i].position.copy(mocapRestP[i]);}}}
function tryAttachMoCap(idx=0){
 const m=men[idx];if(!m||!m.isGLB||!m.standBones||!mocapGLTF||m.walkMixer)return;
 try{
  const sRoot=mocapGLTF.scene||mocapGLTF.scenes[0];if(!sRoot)return;
  /* ALWAYS restore Xbot.glb to its pristine T-pose before snapshotting xRestW (fixes passenger retarget!) */
  restoreXbotRest(sRoot);
  const xWrap=new T.Group();sRoot.rotation.y=0;xWrap.add(sRoot);xWrap.updateMatrixWorld(true);
  const xMap={};sRoot.traverse(o=>{if(o.isBone)xMap[_bn(o.name)]=o;});
  const xRestW={},xHips=xMap['hips'];if(!xHips)return;
  const xHipsRestP=V3(0,0,0);xHips.getWorldPosition(xHipsRestP);
  Object.keys(xMap).forEach(k=>{const q=new T.Quaternion();xMap[k].getWorldQuaternion(q);xRestW[k]=q;});
  const xFootL=xMap['leftfoot'],xFootR=xMap['rightfoot'],xf1=V3(0,0,0),xf2=V3(0,0,0);
  const xFootY=xFootL&&xFootR?(xFootL.getWorldPosition(xf1).y+xFootR.getWorldPosition(xf2).y)*.5:0;
  const xHipH=max(.3,xHipsRestP.y-xFootY);
  /* align target to clean vertical narrow-stance T-pose matching Xbot */
  const bList=m.standBones,savedQ=bList.map(b=>b.quaternion.clone()),savedRawP=m.bones.raw.position.clone();
  const savedHP=m.g.position.clone(),savedHR=m.g.rotation.clone(),savedPar=m.g.parent;
  const tmpHolder=new T.Group();tmpHolder.add(m.g);m.g.position.set(0,0,0);m.g.rotation.set(0,0,0);
  m.bones.raw.position.set(0,0,0);
  bList.forEach((b,i)=>b.quaternion.copy(m.standQuats[i]));
  const {armL,armR,foreL,foreR,handL,handR,upL:tUpL,upR:tUpR,loL:tLoL,loR:tLoR,hips:tHips,ftL:tFtL,ftR:tFtR}=m.bones;
  if(armL&&foreL)_aimBone(armL,foreL,V3(1,0,0));
  if(foreL&&handL)_aimBone(foreL,handL,V3(1,0,0));
  if(armR&&foreR)_aimBone(armR,foreR,V3(-1,0,0));
  if(foreR&&handR)_aimBone(foreR,handR,V3(-1,0,0));
  if(tUpL&&tLoL)_aimBone(tUpL,tLoL,V3(0,-1,0));
  if(tLoL&&tFtL)_aimBone(tLoL,tFtL,V3(0,-1,0));
  if(tUpR&&tLoR)_aimBone(tUpR,tLoR,V3(0,-1,0));
  if(tLoR&&tFtR)_aimBone(tLoR,tFtR,V3(0,-1,0));
  tmpHolder.updateMatrixWorld(true);
  const tRestW=bList.map(b=>{const q=new T.Quaternion();b.getWorldQuaternion(q);return q;});
  const tParentIdx=bList.map(b=>bList.indexOf(b.parent));
  /* inverse world quat of non-bone parents (e.g. Mixamo Armature with +90deg X rotation!) */
  const tRootParInv=bList.map(b=>{const q=new T.Quaternion();if(b.parent)b.parent.getWorldQuaternion(q);return q.invert();});
  const tHipsRestLocal=tHips?tHips.position.clone():V3(0,0,0);
  const tHipsW=V3(0,0,0),tf1=V3(0,0,0),tf2=V3(0,0,0);
  if(tHips)tHips.getWorldPosition(tHipsW);
  const tFootY=tFtL&&tFtR?(tFtL.getWorldPosition(tf1).y+tFtR.getWorldPosition(tf2).y)*.5:0;
  const tHipH=max(.3,tHipsW.y-tFootY),hipScale=tHipH/xHipH;
  /* exact parent-inverse matrix maps world hip delta cleanly even for Mixamo Armatures (scale 0.01 + rotX 90deg) */
  const tHipsParInv=tHips&&tHips.parent?tHips.parent.matrixWorld.clone().invert():new T.Matrix4();
  const hDel=V3(0,0,0);
  /* bake natural relaxed standing Idle + anatomically aligned Walk & Run clips */
  const xMix=new T.AnimationMixer(sRoot),clips={};
  /* 1) Clean relaxed standing Idle (natural hip-width straight legs, relaxed bent elbows, subtle breathing!) */
  {const dur=4.2,fps=24,nF=Math.ceil(dur*fps)+1,times=[],qBufs=bList.map(()=>[]),pBuf=[];
   const curTW=bList.map(()=>new T.Quaternion()),qD=new T.Quaternion(),qL=new T.Quaternion(),euD=new T.Euler(0,0,0,'YXZ');
   /* compute natural arms-down rest world quats from m.standQuats */
   bList.forEach((b,i)=>b.quaternion.copy(m.standQuats[i]));
   tmpHolder.updateMatrixWorld(true);
   const sRestW=bList.map(b=>{const q=new T.Quaternion();b.getWorldQuaternion(q);return q;});
   for(let f=0;f<nF;f++){
    const t=min(dur,f/(nF-1)*dur),ph=t/dur*PI*2;times.push(t);
    const br=sin(ph),sw=sin(ph*.5+.4),lk=sin(ph-.8);
    for(let i=0;i<bList.length;i++){
     const b=bList[i],xk=_bn(b.name),pi=tParentIdx[i];
     let rx=0,ry=0,rz=0;
     if(xk==='hips'){rx=.015;ry=.03*sw;rz=.014*sw;}
     else if(xk==='spine'||xk==='lowerback'||xk==='waist'){rx=-.012+.008*br;ry=-.012*sw;rz=-.008*sw;}
     else if(xk==='spine1'||xk==='midspine'){rx=-.01+.012*br;ry=-.01*sw;rz=-.006*sw;}
     else if(xk==='spine2'||xk==='chest'||xk==='upperchest'){rx=-.01+.014*br;}
     else if(xk==='neck'){rx=.01-.008*br;ry=.025*lk;}
     else if(xk==='head'){rx=.01-.012*br;ry=.045*lk;rz=.012*sw;}
     else if(xk==='leftupleg'){rx=-.035+.01*sw;ry=.035;rz=.012;}
     else if(xk==='rightupleg'){rx=-.015-.01*sw;ry=-.045;rz=-.012;}
     else if(xk==='leftleg'){rx=.065-.01*sw;}
     else if(xk==='rightleg'){rx=.035+.01*sw;}
     else if(xk==='leftfoot'){rx=-.03;}
     else if(xk==='rightfoot'){rx=-.02;}
     else if(xk==='leftshoulder'){rz=-.02-.01*br;}
     else if(xk==='rightshoulder'){rz=.02+.01*br;}
     else if(xk==='leftarm'){rx=.04+.015*br;rz=-.025+.012*br;}
     else if(xk==='rightarm'){rx=.04+.015*br;rz=.025-.012*br;}
     else if(xk==='leftforearm'){rx=-.16-.02*br;}
     else if(xk==='rightforearm'){rx=-.16-.02*br;}
     if(rx||ry||rz){qD.setFromEuler(euD.set(rx,ry,rz,'YXZ'));curTW[i].copy(qD).multiply(sRestW[i]);}
     else if(pi>=0){curTW[i].copy(curTW[pi]).multiply(sRestW[pi].clone().invert()).multiply(sRestW[i]);}
     else curTW[i].copy(sRestW[i]);
     if(pi>=0)qL.copy(curTW[pi]).invert().multiply(curTW[i]);else qL.copy(tRootParInv[i]).multiply(curTW[i]);
     qBufs[i].push(qL.x,qL.y,qL.z,qL.w);}
    if(tHips){
     hDel.set(.008*sw,.004*br,0);
     const e=tHipsParInv.elements;
     pBuf.push(tHipsRestLocal.x+e[0]*hDel.x+e[4]*hDel.y+e[8]*hDel.z,tHipsRestLocal.y+e[1]*hDel.x+e[5]*hDel.y+e[9]*hDel.z,tHipsRestLocal.z+e[2]*hDel.x+e[6]*hDel.y+e[10]*hDel.z);}}
   const tracks=bList.map((b,i)=>new T.QuaternionKeyframeTrack(b.name+'.quaternion',times,qBufs[i]));
   if(tHips)tracks.push(new T.VectorKeyframeTrack(tHips.name+'.position',times,pBuf));
   clips['idle']=new T.AnimationClip('mc_idle',dur,tracks);}
  /* 2) Retarget Walk & Run from Xbot with matched thigh+shin+foot Z/Y alignment (zero knock-knees!) */
  for(const want of['walk','run']){
   const srcClip=mocapGLTF.animations.find(c=>c.name.toLowerCase()===want)||mocapGLTF.animations.find(c=>c.name.toLowerCase().includes(want));
   if(!srcClip)continue;
   xMix.stopAllAction();const act=xMix.clipAction(srcClip);act.reset().play();
   const fps=30,dur=srcClip.duration,nF=max(2,Math.ceil(dur*fps)+1),times=[];
   const qBufs=bList.map(()=>[]),pBuf=[];
   const curTW=bList.map(()=>new T.Quaternion()),qS=new T.Quaternion(),qD=new T.Quaternion(),qL=new T.Quaternion(),xp=V3(0,0,0),euD=new T.Euler(0,0,0,'YXZ');
   let zMean=0,xMean=0;
   for(let f=0;f<nF;f++){xMix.setTime(min(dur,f/(nF-1)*dur));xWrap.updateMatrixWorld(true);xHips.getWorldPosition(xp);xMean+=xp.x;zMean+=xp.z;}
   xMean/=nF;zMean/=nF;
   for(let f=0;f<nF;f++){
    const t=min(dur,f/(nF-1)*dur);times.push(t);
    xMix.setTime(t);xWrap.updateMatrixWorld(true);
    for(let i=0;i<bList.length;i++){
     const b=bList[i],xk=_bn(b.name),xb=xMap[xk],pi=tParentIdx[i];
     if(xb){xb.getWorldQuaternion(qS);qD.copy(qS).multiply(xRestW[xk].clone().invert());
      if(xk==='hips'){euD.setFromQuaternion(qD,'YXZ');euD.z*=.48;qD.setFromEuler(euD);}
      if(xk==='leftupleg'||xk==='rightupleg'||xk==='leftleg'||xk==='rightleg'||xk==='leftfoot'||xk==='rightfoot'){euD.setFromQuaternion(qD,'YXZ');euD.z*=.42;euD.y*=.5;qD.setFromEuler(euD);}
      curTW[i].copy(qD).multiply(tRestW[i]);}
     else if(pi>=0){curTW[i].copy(curTW[pi]).multiply(tRestW[pi].clone().invert()).multiply(tRestW[i]);}
     else curTW[i].copy(tRestW[i]);
     if(pi>=0)qL.copy(curTW[pi]).invert().multiply(curTW[i]);else qL.copy(tRootParInv[i]).multiply(curTW[i]);
     qBufs[i].push(qL.x,qL.y,qL.z,qL.w);}
    if(tHips){xHips.getWorldPosition(xp);
     hDel.set((xp.x-xMean)*hipScale*.45,(xp.y-xHipsRestP.y)*hipScale,0);
     const e=tHipsParInv.elements;
     const lx=e[0]*hDel.x+e[4]*hDel.y+e[8]*hDel.z,ly=e[1]*hDel.x+e[5]*hDel.y+e[9]*hDel.z,lz=e[2]*hDel.x+e[6]*hDel.y+e[10]*hDel.z;
     pBuf.push(tHipsRestLocal.x+lx,tHipsRestLocal.y+ly,tHipsRestLocal.z+lz);}}
   const tracks=bList.map((b,i)=>new T.QuaternionKeyframeTrack(b.name+'.quaternion',times,qBufs[i]));
   if(tHips)tracks.push(new T.VectorKeyframeTrack(tHips.name+'.position',times,pBuf));
   clips[want]=new T.AnimationClip('mc_'+want,dur,tracks);}
  xMix.stopAllAction();restoreXbotRest(sRoot);
  bList.forEach((b,i)=>b.quaternion.copy(savedQ[i]));
  m.bones.raw.position.copy(savedRawP);m.g.position.copy(savedHP);m.g.rotation.copy(savedHR);
  if(savedPar)savedPar.add(m.g);
  const wm=new T.AnimationMixer(m.bones.raw),acts={};
  for(const k of['idle','walk','run'])if(clips[k]){const a=wm.clipAction(clips[k]);a.play();a.setEffectiveWeight(k==='idle'?1:0);acts[k]=a;}
  m.walkMixer=wm;m.mcActs=acts;m.tHipsRestLocal=tHipsRestLocal;
  m.mcIdleW=1;m.mcWalkW=0;m.mcRunW=0;
  if(idx===0)remoteCapClips=clips;
  console.log('MoCap retargeted (Xbot) idx='+idx+':',Object.keys(clips));
 }catch(e){console.warn('MoCap retarget failed:',e);}}
const DEFAULT_GLB=[
 ['captain.glb','https://cdn.jsdelivr.net/gh/mrdoob/three.js@dev/examples/models/gltf/readyplayer.me.glb','Ready Player Me'],
 ['passenger.glb','https://cdn.jsdelivr.net/gh/mrdoob/three.js@dev/examples/models/gltf/Michelle.glb','Michelle']
];
function tryAutoGLB(){
 if(!GLTFLoader)return Promise.resolve();
 const ld=new GLTFLoader();
 const jobs=[];
 jobs.push(new Promise(res=>{
  ld.load('https://cdn.jsdelivr.net/gh/mrdoob/three.js@dev/examples/models/gltf/Xbot.glb',g=>{mocapGLTF=g;tryAttachMoCap(0);tryAttachMoCap(1);res();},undefined,e=>{console.warn('MoCap Xbot load failed:',e);res();});
 }));
 DEFAULT_GLB.forEach(([localF,cdnUrl,label],i)=>{
  jobs.push(new Promise(res=>{
   const done=()=>res();
   const loadCDN=()=>ld.load(cdnUrl,g=>{installGLBCrew(g,i,label,true);tryAttachMoCap(i);done();},undefined,e=>{console.warn('GLB load failed:',label,e);done();});
   if(location.protocol==='file:'){loadCDN();return;}
   fetch(localF,{method:'HEAD'}).then(r=>r.ok?ld.load(localF,g=>{installGLBCrew(g,i,localF,true);tryAttachMoCap(i);done();},undefined,loadCDN):loadCDN()).catch(loadCDN);
  }));
 });
 return Promise.all(jobs);}
/* TWIN sculpted V8 outboard motors + hydraulic trim rams + 4-blade stainless props */
const mot=new T.Group();mot.position.set(0,.4,-3.05);boat.add(mot);
const motUnits=[],props=[];
for(const mx of[-.36,.36]){
 const u=new T.Group();u.position.x=mx;mot.add(u);motUnits.push(u);
 cush(.38,.44,.58,black,0,.29,-.2,u);
 cush(.33,.13,.5,darkMetal,0,.49,-.22,u);
 add(new T.BoxGeometry(.39,.042,.5),chrome,0,.24,-.2,u);
 add(new T.BoxGeometry(.395,.032,.48),accentPaint,0,.31,-.2,u);
 for(const s of[-1,1])add(new T.CylinderGeometry(.016,.016,.24,8),chrome,s*.1,.02,.04,u).rotation.x=.45;
 add(new T.BoxGeometry(.1,.84,.24),darkMetal,0,-.34,-.18,u);
 add(new T.BoxGeometry(.24,.025,.34),darkMetal,0,-.46,-.22,u);
 add(new T.CylinderGeometry(.088,.062,.44,18),darkMetal,0,-.72,-.2,u).rotation.x=PI/2;
 add(new T.BoxGeometry(.024,.18,.18),darkMetal,0,-.86,-.26,u).rotation.x=.22;
 const pr=new T.Group();pr.position.set(0,-.72,-.45);u.add(pr);props.push(pr);
 add(new T.CylinderGeometry(.032,.024,.08,12),chrome,0,0,-.02,pr).rotation.x=PI/2;
 for(let i=0;i<4;i++){const h=new T.Group();h.rotation.z=i*PI/2;pr.add(h);add(new T.BoxGeometry(.072,.17,.014),chrome,0,.095,0,h).rotation.y=.52;}}
const prop=props[0];
/* swept sport radar arch (clears chase-cam sightline cleanly above y=2.18) */
const arch=new T.Group();boat.add(arch);
for(const s of[1,-1]){
 tube([V3(s*1.12,.58,-1.05),V3(s*1.04,1.38,-.58),V3(s*.82,2.14,-.18),V3(s*.45,2.24,-.06)],.046,white,arch,28);
 tube([V3(s*1.08,.58,-.68),V3(s*.94,1.42,-.38),V3(s*.74,2.08,-.12)],.028,darkMetal,arch,20);
 add(new T.BoxGeometry(.08,.06,.5),chrome,s*1.1,.59,-.86,arch);
 tube([V3(s*.68,2.2,-.1),V3(s*.92,2.85,-.75),V3(s*1.08,3.35,-1.3)],.009,chrome,arch,14);}
tube([V3(-.82,2.14,-.18),V3(-.45,2.24,-.06),V3(0,2.27,-.02),V3(.45,2.24,-.06),V3(.82,2.14,-.18)],.052,white,arch,28);
const radome=new T.Group();radome.position.set(0,2.39,-.06);arch.add(radome);
add(new T.CylinderGeometry(.32,.34,.14,24),white,0,0,0,radome).scale.set(1,1,.78);
const rRing=add(new T.TorusGeometry(.33,.014,8,32),accentPaint,0,.005,0,radome);rRing.rotation.x=PI/2;rRing.scale.set(1,.78,1);
add(new T.CylinderGeometry(.11,.13,.022,16),darkMetal,0,.08,0,radome);
/* masthead 360 white light & spreader LEDs */
add(new T.CylinderGeometry(.012,.014,.3,8),chrome,0,2.62,-.06,arch);
const mastGlowM=glow('#fff8e8',3.2);add(new T.SphereGeometry(.04,12,10),mastGlowM,0,2.78,-.06,arch);
const deckLedM=glow('#ffd9b0',1.8),underGlowM=glow('#7fd8ff',1.4),headLedM=glow('#fff6e0',2.8);
for(const s of[-1,1]){
 add(new T.SphereGeometry(.028,10,8),deckLedM,s*.55,2.19,-.14,arch);
 add(new T.CircleGeometry(.09,16),underGlowM,s*.58,-.08,-2.92).rotation.y=PI;
 add(new T.BoxGeometry(.12,.042,.04),headLedM,s*.32,gy(.92)+.11,Z(.92)+.02);}
/* stern flagstaff + custom burgee flag */
add(new T.CylinderGeometry(.016,.024,1.24,10),chrome,.96,1.16,-2.75);
add(new T.SphereGeometry(.028,10,8),chrome,.96,1.79,-2.75);
const fg=new T.PlaneGeometry(.74,.44,16,4);fg.translate(.37,0,0);fg.rotateY(PI/2);
add(fg,new T.MeshStandardMaterial({map:flagT,side:T.DoubleSide,roughness:.75}),.96,1.54,-2.75);
/* shrouded port/starboard nav lights */
for(const[s,col]of[[1,'#ff2820'],[-1,'#20ff68']]){
 add(new T.BoxGeometry(.09,.065,.13),darkMetal,s*.84,.74,Z(.82));
 add(new T.SphereGeometry(.034,10,8),glow(col,4.2),s*.84,.74,Z(.82)+.05);}
/* hull rub-lines, twin teak swim platforms, folding boarding ladder, cleats, fuel caps, speakers */
for(const s of[1,-1]){
 const line=(fn,r,m)=>tube([0,.15,.3,.45,.6,.72,.83,.92,.98,1].map(u=>V3(s*fn(u)[0],fn(u)[1],Z(u))),r,m);
 line(u=>[wd(u)+.028,gy(u)-.015],.014,chrome);line(u=>[wd(u)*.875,cy(u)],.024,black);line(u=>[wd(u)*.48,(ky(u)+cy(u))*.5-.012],.018,white);
 add(new T.BoxGeometry(.76,.06,.46),wood,s*.72,.04,-3.12);
 add(new T.BoxGeometry(.78,.025,.025),chrome,s*.72,.04,-3.35);
 for(const u of[.1,.52,.88]){const c=gp(u,s,.045,.11);add(new T.BoxGeometry(.032,.03,.19),chrome,c.x,c.y,c.z);add(new T.CylinderGeometry(.014,.014,.04,8),chrome,c.x,c.y-.025,c.z);}
 add(new T.CylinderGeometry(.045,.045,.018,16),chrome,s*1.06,.64,-1.85);
 /* marine subwoofer speaker on inner cockpit wall */
 const spkX=s*(wd(.35)-.225);add(new T.CylinderGeometry(.11,.11,.02,20),darkMetal,spkX,.28,-.95).rotation.z=PI/2;
 add(new T.TorusGeometry(.105,.012,8,20),chrome,spkX-s*.008,.28,-.95).rotation.y=PI/2;
 /* courtesy cockpit floor LEDs */
 for(const lz of[-.8,-1.8])add(new T.SphereGeometry(.016,8,8),deckLedM,s*(wd(.35)-.23),.14,lz);}
/* starboard folding boarding ladder */
for(const lx of[-.9,-.54]){add(new T.CylinderGeometry(.016,.016,.44,10),chrome,lx,-.16,-3.34);}
for(const ly of[-.06,-.2,-.34]){add(new T.CylinderGeometry(.014,.014,.38,8),darkMetal,-.72,ly,-3.34).rotation.z=PI/2;}
/* bow hatch trim & cockpit skylight frame */
add(new T.BoxGeometry(.64,.025,.7),chrome,0,.805,Z(.8)).rotation.x=-.05;
add(new T.BoxGeometry(.56,.03,.62),PM('#0a1520',.04,.85),0,.815,Z(.8)).rotation.x=-.05;
/* single shared warm cockpit light for night voyages (no extra shader per rival boat) */
const boatLight=new T.PointLight(lin('#ffdfb0'),0,7,2);scene.add(boatLight);
/* Volumetric 3D translucent bow spray wing sheets (matching ref photo 1!) — 280 tris total! */
const bowSprayMat=new T.ShaderMaterial({
 uniforms:{uT:{value:0},uAmt:{value:0},uSunC:{value:new T.Color(1,1,1)},uHor:{value:new T.Color(.8,.9,1)},uNt:{value:0}},
 transparent:true,depthWrite:false,side:T.DoubleSide,
 vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`uniform float uT,uAmt,uNt;uniform vec3 uSunC,uHor;varying vec2 vUv;
  float sh(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
  float sn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(sh(i),sh(i+vec2(1,0)),f.x),mix(sh(i+vec2(0,1)),sh(i+1.),f.x),f.y);}
  void main(){
   if(uAmt<.02)discard;
   float u=vUv.x,v=vUv.y;
   vec2 flow=vec2(u*6.5-uT*7.2,v*4.8-uT*11.5);
   float s1=sn(flow),s2=sn(flow*2.3+vec2(4.1,-uT*4.0)),s3=sn(flow*5.1+vec2(9.2,uT*2.2));
   float streak=s1*.48+s2*.34+s3*.18;
   float fan=sin(u*3.14159)*(1.-smoothstep(.34,.96,v));
   float torn=smoothstep(.34+v*.38,.84+v*.12,streak);
   float alpha=fan*torn*uAmt*(.68+.38*s3)*smoothstep(0.,.14,v);
   if(alpha<.02)discard;
   vec3 mist=mix(mix(uHor,vec3(.88,.96,1.),.58),vec3(1.)+uSunC*.38*(1.-uNt*.78),smoothstep(.18,.74,streak+v*.22));
   gl_FragColor=vec4(mist,clamp(alpha*.74,0.,1.));
  }`
});
function buildBowSprayWings(){
 const g=new T.Group();
 const segU=14,segV=5;
 for(const s of[1,-1]){
  const p=[],uv=[],ix=[];
  for(let i=0;i<=segU;i++){
   const u=i/segU; // 0 = bow stem, 1 = aft mid-shoulder
   const z=1.18-u*1.72;
   const x0=.28+u*.72;
   for(let j=0;j<=segV;j++){
    const v=j/segV; // 0 = hull chine waterline, 1 = curling outer mist crest
    const outX=v*(.42+u*1.65);
    const outY=-.16+sin(v*PI*.82)*(.78+.55*u)-v*v*.30;
    const sweepZ=-v*(.38+u*1.35);
    p.push(s*(x0+outX),outY,z+sweepZ);
    uv.push(u,v);
   }
  }
  for(let i=0;i<segU;i++)for(let j=0;j<segV;j++){
   const q=i*(segV+1)+j,r=q+segV+1;ix.push(q,q+1,r,r,q+1,r+1);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(ix);geo.computeVertexNormals();
  const m=new T.Mesh(geo,bowSprayMat);m.renderOrder=4;g.add(m);
 }
 return g;}
const bowSprayGroup=buildBowSprayWings();boat.add(bowSprayGroup);
let bowSprayAmt=0,hullWetMem=0;
/* Wrap original OW·01 hull, arch, engines & trim in ow01Hull so fleet hulls swap cleanly while preserving crew GLBs! */
const ow01Hull=new T.Group();ow01Hull.name='boat_ow01';
for(const ch of [...boat.children]){if(ch!==bowSprayGroup&&(!ch.userData||!ch.userData._isProcCrew))ow01Hull.add(ch);}
boat.add(ow01Hull);
const boatVariants=new Map();
let activeBoatId='ow01',curBoat=BOAT_DEFS[0],boatsOwned=new Set(['ow01']),shopTab='fleet';
let activeMot=mot,activeMotUnits=motUnits,activeProps=props,activeWheel=wheel,activeThrot=throt,activeRadome=radome;
let activeDeckLedM=deckLedM,activeUnderGlowM=underGlowM,activeHeadLedM=headLedM,activeMastGlowM=mastGlowM,activeFlagMesh=null;
const sl=new T.DirectionalLight();sl.castShadow=true;sl.shadow.mapSize.set(1024,1024);Object.assign(sl.shadow.camera,{left:-5,right:5,top:5,bottom:-5,near:1,far:40});sl.shadow.bias=-.0004;sl.shadow.normalBias=.03;sl.target=boat;scene.add(sl);

/* big realistic islands & interactive harbor villages */
const CELL=780,isles=new Map(),found=new Set();let near=[];
const INAMES=['Solis Atoll','Port Vermeer','Cinder Cay','Coral Reach','Banyan Point','Azure Bight','Saffron Isle','Tidewatch','Mariner Key','Lago Verde','Amber Cove','Pelican Bay'];
const hsh=(a,b)=>{const s=sin(a*127.1+b*311.7)*43758.5453;return s-floor(s);};
const noise=(x,z)=>{const i=floor(x),j=floor(z),f=x-i,h=z-j,u=f*f*(3-2*f),v=h*h*(3-2*h);return(hsh(i,j)*(1-u)+hsh(i+1,j)*u)*(1-v)+(hsh(i,j+1)*(1-u)+hsh(i+1,j+1)*u)*v;};
const edge=(o,a)=>o.r*(1+.16*sin(3*a+o.s)+.09*sin(5*a+o.s*2.3));
function spec(i,j){
 let o;
 if(!i&&!j)o={x:115,z:310,r:96,s:1.3,peak:20,theme:0,name:'Solis Atoll',da:atan2(-310,-115)};
 else{if(hsh(i,j)>.48)return null;const r=76+hsh(i+7,j)*52,x=(i+.24+.52*hsh(i,j+3))*CELL,z=(j+.24+.52*hsh(i+5,j+9))*CELL;
  o={x,z,r,s:hsh(i+1,j+2)*6.28,peak:r*(.16+.14*hsh(i+4,j+4)),theme:floor(hsh(i+11,j+17)*3),name:INAMES[floor(hsh(i+19,j+23)*INAMES.length)],da:hsh(i+29,j+31)*6.283};}
 const er=edge(o,o.da),ux=cos(o.da),uz=sin(o.da);
 o.ux=ux;o.uz=uz;o.tx=-uz;o.tz=ux;o.er=er;
 o.vx=o.x+ux*er*.7;o.vz=o.z+uz*er*.7;
 const la=o.da+2.35,lr=edge(o,la)*.32;o.lx=o.x+cos(la)*lr;o.lz=o.z+sin(la)*lr;
 o.pierEnd=er+19;o.dockX=o.x+ux*(er+14)+o.tx*3.55;o.dockZ=o.z+uz*(er+14)+o.tz*3.55;
 return o;}
function rawGround(o,x,z){const dx=x-o.x,dz=z-o.z,k=hypot(dx,dz)/edge(o,atan2(dz,dx));if(k>1)return-(k-1)*16;if(k>.76)return(1-k)/.24*1.85;const q=1-k/.76;return 1.85+o.peak*q*q*(3-2*q)*(.5+noise(x*.045,z*.045))+noise(x*.18,z*.18)*1.7*min(1,q*2.6);}
function ground(o,x,z){
 let y=rawGround(o,x,z);
 const dx=x-o.x,dz=z-o.z,k=hypot(dx,dz)/edge(o,atan2(dz,dx));
 if(k<.94){
  const dv=hypot(x-o.vx,z-o.vz);
  if(dv<30){const t=1-clamp((dv-21)/9,0,1),sm=t*t*(3-2*t)*clamp((.94-k)/.12,0,1);y=y+(2.06-y)*sm;}
  if(o.lx!==undefined){const dl=hypot(x-o.lx,z-o.lz);if(dl<13){if(o.ly===undefined)o.ly=max(6.5,rawGround(o,o.lx,o.lz));const t=1-clamp((dl-6.5)/6.5,0,1);y=y+(o.ly-y)*t*t*(3-2*t);}}}
 return y;}
/* pre-baked WebP PBR materials for islands & harbor architecture */
const shopLight=new T.PointLight(lin('#ffd492'),0,26,1.45);scene.add(shopLight);
const cafeLight=new T.PointLight(lin('#ffbe72'),0,24,1.45);scene.add(cafeLight);
const woodIntM=M('#ffffff',.58,0,{map:woodIntTex,normalMap:pierNormal,normalScale:new T.Vector2(.75,.75)});
terrazzoTex.repeat.set(3,1);terrazzoTex.needsUpdate=true;
const terrazzoM=M('#ffffff',.25,.06,{map:terrazzoTex});
const signCache={};
function signTex(title,sub,ac='#FF4D1C'){const k=title+'|'+sub+'|'+ac;if(signCache[k])return signCache[k];return signCache[k]=tex((g,w,h)=>{g.fillStyle='#161615';g.fillRect(0,0,w,h);g.strokeStyle='rgba(244,241,234,.22)';g.lineWidth=6;g.strokeRect(10,10,w-20,h-20);g.fillStyle=ac;g.fillRect(24,26,14,h-52);g.fillStyle='#F4F1EA';g.font='600 44px monospace';g.textBaseline='middle';g.fillText(title,56,h*.4);g.fillStyle='#B5B1A8';g.font='500 22px monospace';g.fillText(sub,56,h*.72);},512,128,true);}
const sand=lin('#e8d29d'),wet=lin('#917a55'),grass=lin('#4f782e'),jungle=lin('#1b451a'),stone=lin('#756f66'),cliff=lin('#5c5750');
const uSandH={value:sandHeight};
/* One-time seamless 256×256 procedural fine coastal quartz sand (replaces corrugated wavy sand_albedo/normal.webp!) */
const {fineSandTex,fineSandNormal}=(()=>{
 const S=256,cv=document.createElement('canvas');cv.width=cv.height=S;
 const cx=cv.getContext('2d'),img=cx.createImageData(S,S),d=img.data;
 const hBuf=new Float32Array(S*S);
 const hh=(x,y)=>{const xx=((x%S)+S)%S,yy=((y%S)+S)%S;const v=sin(xx*12.9898+yy*78.233)*43758.5453;return v-floor(v);};
 const sn=(x,y,p)=>{const fx=x/p,fy=y/p,ix=floor(fx),iy=floor(fy),ux=fx-ix,uy=fy-iy;
  const sx=ux*ux*(3-2*ux),sy=uy*uy*(3-2*uy),n=S/p|0;
  const a=hh(ix%n,iy%n),b=hh((ix+1)%n,iy%n),c=hh(ix%n,(iy+1)%n),e=hh((ix+1)%n,(iy+1)%n);
  return (a+(b-a)*sx)*(1-sy)+(c+(e-c)*sx)*sy;};
 for(let y=0;y<S;y++)for(let x=0;x<S;x++){
  const i=y*S+x,p=i*4;
  const g1=hh(x,y),g2=sn(x,y,4),g3=sn(x,y,16),g4=sn(x,y,64);
  /* Individual fine quartz, feldspar, pale shell & rare dark mica grains — ZERO wavy stripes! */
  const speck=g1>.955?-.24:g1<.065?.10:0;
  const lum=clamp(.90+(g1-.5)*.18+(g2-.5)*.10+(g3-.5)*.08+(g4-.5)*.06+speck,.60,1.08);
  hBuf[i]=clamp(.5+(g1-.5)*.58+(g2-.5)*.28+(g3-.5)*.14,0,1);
  d[p]=round(clamp(250*lum,0,255));
  d[p+1]=round(clamp(242*lum,0,255));
  d[p+2]=round(clamp(224*lum,0,255));
  d[p+3]=255;
 }
 cx.putImageData(img,0,0);
 const aT=new T.CanvasTexture(cv);aT.wrapS=aT.wrapT=T.RepeatWrapping;aT.repeat.set(3,3);aT.anisotropy=8;
 const nCv=document.createElement('canvas');nCv.width=nCv.height=S;
 const nCx=nCv.getContext('2d'),nImg=nCx.createImageData(S,S),nd=nImg.data;
 for(let y=0;y<S;y++)for(let x=0;x<S;x++){
  const l=hBuf[y*S+((x-1+S)%S)],r=hBuf[y*S+((x+1)%S)];
  const u=hBuf[((y-1+S)%S)*S+x],dn=hBuf[((y+1)%S)*S+x];
  const nx=(l-r)*2.1,ny=(u-dn)*2.1,nz=1,il=1/hypot(nx,ny,nz),p=(y*S+x)*4;
  nd[p]=round((nx*il*.5+.5)*255);nd[p+1]=round((ny*il*.5+.5)*255);nd[p+2]=round((nz*il*.5+.5)*255);nd[p+3]=255;
 }
 nCx.putImageData(nImg,0,0);
 const nT=new T.CanvasTexture(nCv);nT.wrapS=nT.wrapT=T.RepeatWrapping;nT.repeat.set(3,3);nT.anisotropy=8;
 return{fineSandTex:aT,fineSandNormal:nT};
})();
const isleMat=new T.MeshStandardMaterial({vertexColors:true,map:fineSandTex,normalMap:fineSandNormal,normalScale:new T.Vector2(.46,.46),roughness:.94});
const plasterM=M('#ffffff',.86,0,{map:plasterTex,normalMap:plasterNormal,normalScale:new T.Vector2(.75,.75)});
const terraM=M('#ffffff',.74,0,{map:terraTex,normalMap:terraNormal,normalScale:new T.Vector2(1.0,1.0),side:T.DoubleSide});
const pierWoodM=M('#ffffff',.78,0,{map:pierTex,normalMap:pierNormal,normalScale:new T.Vector2(.9,.9)});
const thatchM=M('#ffffff',.94,0,{map:thatchTex,normalMap:thatchNormal,normalScale:new T.Vector2(.95,.95),side:T.DoubleSide});
const awningM=M('#ffffff',.76,0,{map:awningTex,side:T.DoubleSide});
const stoneM=M('#ffffff',.90,0,{map:stoneTex,normalMap:stoneNormal,normalScale:new T.Vector2(.85,.85)});
/* world-space beach sand: fine grain, tonal patches, mineral specks, shell flecks, wind ripples */
const noiseT=(()=>{const d=new Uint8Array(262144);for(let i=0;i<d.length;i++)d[i]=random()*256;const t=new T.DataTexture(d,256,256,T.RGBAFormat);t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=8;t.needsUpdate=true;return t;})();
function sandShade(sh,P,flatExpr='0.'){
 sh.uniforms.nT={value:noiseT};
 sh.uniforms.uSunDir=U.sun;
 sh.uniforms.uSunCol=U.sunC;
 sh.uniforms.uNt=U.night;
 const fn='uniform sampler2D nT;uniform vec3 uSunDir,uSunCol;uniform float uNt;float sN(vec2 p){return texture2D(nT,p/256.).r;}\n';
 sh.fragmentShader=fn+sh.fragmentShader
 .replace('#include <color_fragment>',`#include <color_fragment>
 vec2 sp=${P}.xz;float sd=length(vViewPosition),sUltra=1.-smoothstep(1.2,11.,sd),sf=1.-smoothstep(4.5,24.,sd),sm=1.-smoothstep(16.,56.,sd);
 float sw=(1.-smoothstep(0.,.05,vColor.g-vColor.r))*smoothstep(.07,.13,vColor.r-vColor.b);
 float dryZone=smoothstep(.32,.76,${P}.y);
 float flt=clamp(${flatExpr},0.,1.);
 /* Pure fine isotropic coastal sand grain (zero corrugated zebra wave stripes!) */
 vec3 sc=vColor.rgb*vec3(.96,.92,.85)*mix(.64,1.,dryZone);
 /* Soft broad natural tonal variation (meters wide, never interferes with tracks or footprints) */
 sc*=.90+.12*sN(sp*.38)+.09*sN(sp*1.65)+.06*sN(sp*5.8);
 /* Compacted subsurface sand inside carved hull troughs & footprints reads slightly denser & damp */
 sc*=1.-flt*.22;
 float gUltra=sN(sp*480.),gFine=sN(sp*205.),gMed=sN(sp*72.);
 sc*=1.+(gUltra-.5)*.32*sUltra+(gFine-.5)*.26*sf+(gMed-.5)*.14*sm;
 float sk=sN(sp*260.);
 /* Fine dark mica specks + pale crushed shell flecks */
 sc*=1.-.34*step(.945,sk)*sUltra;
 sc=mix(sc,vec3(.96,.93,.86),.54*step(sk,.042)*sUltra);
 diffuseColor.rgb=mix(diffuseColor.rgb,diffuse*sc,sw);`)
 .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
 /* Fine granular micro-grain normals — crisp quartz texture at close range, smooth inside compacted hull beds! */
 vec2 microG=(vec2(sN(sp*360.),sN(sp*360.+41.7))-.5)*(.82*(1.-flt*.42))*sUltra
  +(vec2(sN(sp*155.),sN(sp*155.+19.3))-.5)*(.44*(1.-flt*.52))*sf
  +(vec2(sN(sp*52.),sN(sp*52.+7.1))-.5)*(.16*(1.-flt*.65))*sm;
 normal=normalize(normal-(viewMatrix*vec4(microG.x*sw,0.,microG.y*sw,0.)).xyz);`)
 .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
 roughnessFactor=mix(roughnessFactor,.11,sw*(1.-dryZone));
 roughnessFactor=mix(roughnessFactor,.74,sw*flt*.52);`)
 .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
 if(sw>.1&&sf>.04&&uNt<.5){
  vec3 vW2=normalize(cameraPosition-${P});
  /* Ultra-fine sunlit quartz micro-sparkles on dry sand */
  float sparkSeed=fract(sin(dot(floor(sp*190.),vec2(127.1,311.7)))*43758.5453);
  float viewGlint=fract(sin(dot(floor(sp*190.)+floor(vW2.xz*14.),vec2(269.5,183.3)))*43758.5453);
  float glt=step(.983,sparkSeed)*step(.82,viewGlint)*sUltra*dryZone*(1.-uNt*2.);
  /* Warm golden-hour raking sun sheen across smooth wet/damp shoreline sand */
  vec3 hVec=normalize(vW2+uSunDir);
  float lowSun=clamp(1.-uSunDir.y*1.75,0.,1.);
  float wetSheen=pow(max(dot(vec3(0.,1.,0.),hVec),0.),26.)*(1.-dryZone)*.48*(.35+.65*lowSun)*(1.-uNt*2.);
  totalEmissiveRadiance+=uSunCol*(glt*.68+wetSheen);
 }`);}
isleMat.onBeforeCompile=sh=>{isleShaderRef=sh;sh.uniforms.gD={value:grassD};sh.uniforms.uT=U.t;sh.uniforms.uW=U.windStr;sh.uniforms.rD={value:rockD};
 sh.vertexShader='varying vec3 vWP,vWN;\n'+sh.vertexShader.replace('#include <fog_vertex>','#include <fog_vertex>\nvWP=(modelMatrix*vec4(transformed,1.)).xyz;vWN=normalize(mat3(modelMatrix)*objectNormal);');
 sh.fragmentShader='uniform sampler2D gD,rD;uniform float uT,uW;varying vec3 vWP,vWN;\n'+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
 float gw=smoothstep(0.,.05,vColor.g-vColor.r);
 float rw=max((1.-gw)*(1.-smoothstep(.07,.13,vColor.r-vColor.b)),smoothstep(.22,.45,1.-vWN.y)*step(3.,vWP.y));
 vec3 gt=texture2D(gD,vWP.xz*.45).rgb*texture2D(gD,vWP.xz*.071).rgb*4.;
 vec3 bw=pow(abs(vWN),vec3(4.));bw/=bw.x+bw.y+bw.z;
 vec3 rt=(texture2D(rD,vWP.zy*.16).rgb*bw.x+texture2D(rD,vWP.xz*.16).rgb*bw.y+texture2D(rD,vWP.xy*.16).rgb*bw.z)*2.;
 diffuseColor.rgb=mix(diffuseColor.rgb,diffuse*vColor*gt*(1.+.3*uW*sin(dot(vWP.xz,vec2(.8,.6))*.9-uT*5.+texture2D(gD,vWP.xz*.03).g*9.)),gw);
 diffuseColor.rgb=mix(diffuseColor.rgb,diffuse*mix(vColor,vec3(.19,.17,.145),.6)*rt,rw);`);sandShade(sh,'vWP');};
const winGlowM=glow('#ffcf87',2.2),winDarkM=PM('#1e3140',.08,.45);
const brassM=M('#d8a83e',.24,.9),crateM=M('#946c40',.86),timberDarkM=M('#423020',.9),coralM=M('#e8643a',.65),creamM=M('#efe8d8',.75);
const dockRingM=new T.MeshBasicMaterial({color:lin('#FF4D1C'),transparent:true,opacity:.55,side:T.DoubleSide,depthWrite:false});
/* Photorealistic high-detail foliage, 2nd coastal hardwood tree species, 3D swaying grass & stratified basalt boulders */
const trunkG=createPalmTrunkGeo(),cocoG=createCoconutGeo(),cocoM=M('#4e3820',.88,0,{map:barkTex,normalMap:barkNormal,normalScale:new T.Vector2(.6,.6)});
const leafG=createPalmFrondGeo();
let bushG=createBushGeo(),rockG=createCoastalRockGeo();
const hardTrunkG=createHardwoodTrunkGeo(),hardCanopyG=createHardwoodCanopyGeo(),grassTuftG=createGrassTuftGeo();
const trunkM=M('#ffffff',.92,0,{map:barkTex,normalMap:barkNormal,normalScale:new T.Vector2(1.1,1.1),vertexColors:true});
const leafM=M('#ffffff',.56,0,{map:palmFrondTex,normalMap:palmFrondNormal,normalScale:new T.Vector2(.85,.85),alphaTest:.34,vertexColors:true,side:T.DoubleSide});
/* Fallback 3D fern bush uses palmFrondTex cleanly (upgrades to Poly Haven 3D-scanned fern_02 once loaded!) */
let bushM=M('#ffffff',.68,0,{map:palmFrondTex,normalMap:palmFrondNormal,normalScale:new T.Vector2(.85,.85),alphaTest:.32,vertexColors:true,side:T.DoubleSide});
const hardCanopyM=M('#ffffff',.70,0,{map:canopyTex,normalMap:canopyNormal,normalScale:new T.Vector2(.8,.8),alphaTest:.34,vertexColors:true,side:T.DoubleSide});
/* True 3D individual grass blades — pure smooth PBR geometry with vertex colors, zero cardboard alpha-card seams! */
const grassTuftM=M('#ffffff',.78,0,{vertexColors:true,side:T.DoubleSide});
/* Seamless speckled coastal granite albedo + micro-bump normal (replaces wavy wood-bark rock_albedo.webp!) */
const _grSize=256,_grH=new Float32Array(_grSize*_grSize);
const graniteTex=tex((g,w,h)=>{
 const img=g.createImageData(w,h),d=img.data;
 const h2=(x,y)=>{const s=sin(((x%w)+w)%w*127.1+((y%h)+h)%h*311.7)*43758.5453;return s-floor(s);};
 const vN=(x,y,sc)=>{const X=x/sc,Y=y/sc,ix=floor(X),iy=floor(Y),fx=X-ix,fy=Y-iy,u=fx*fx*(3-2*fx),v=fy*fy*(3-2*fy),p=max(1,round(w/sc));const q=(a,b)=>h2(((a%p)+p)%p,((b%p)+p)%p);return(q(ix,iy)*(1-u)+q(ix+1,iy)*u)*(1-v)+(q(ix,iy+1)*(1-u)+q(ix+1,iy+1)*u)*v;};
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const m1=vN(x,y,32),m2=vN(x,y,16),m3=vN(x,y,6),gr=h2(x,y);
  const speck=gr>.90?.22:(gr<.11?-.20:(gr-.5)*.08);
  const lic=m1>.68&&m2>.52?.06:0;
  const val=clamp(.58+(m1-.5)*.22+(m2-.5)*.16+(m3-.5)*.10+speck,.22,.90);
  _grH[y*w+x]=val;
  const k=(y*w+x)*4;
  d[k]=round(clamp(val*255*(.99+lic*.3),0,255));
  d[k+1]=round(clamp(val*255*(.98+lic*.8),0,255));
  d[k+2]=round(clamp(val*255*(.95-lic*.2),0,255));
  d[k+3]=255;
 }
 g.putImageData(img,0,0);
},_grSize,_grSize,true);
graniteTex.repeat.set(1.5,1.5);
const graniteNormal=tex((g,w,h)=>{
 const img=g.createImageData(w,h),d=img.data;
 const at=(x,y)=>_grH[(((y%h)+h)%h)*w+(((x%w)+w)%w)];
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const dx=(at(x+1,y)-at(x-1,y))*3.2,dy=(at(x,y+1)-at(x,y-1))*3.2;
  const l=Math.hypot(dx,dy,1)||1,k=(y*w+x)*4;
  d[k]=round((-dx/l*.5+.5)*255);d[k+1]=round((-dy/l*.5+.5)*255);d[k+2]=round((1/l*.5+.5)*255);d[k+3]=255;
 }
 g.putImageData(img,0,0);
},_grSize,_grSize,false);
graniteNormal.repeat.set(1.5,1.5);
let rockM=M('#e6e4de',.86,0,{map:graniteTex,normalMap:graniteNormal,normalScale:new T.Vector2(.85,.85),vertexColors:true});
rockM.onBeforeCompile=sh=>{
 sh.vertexShader='varying float vRkY;\n'+sh.vertexShader.replace(
  '#include <project_vertex>',
  '#include <project_vertex>\n#ifdef USE_INSTANCING\nvRkY=(modelMatrix*instanceMatrix*vec4(transformed,1.)).y;\n#else\nvRkY=(modelMatrix*vec4(transformed,1.)).y;\n#endif'
 );
 sh.fragmentShader='varying float vRkY;\n'+sh.fragmentShader
  .replace('#include <color_fragment>','#include <color_fragment>\nfloat rkWet=1.-smoothstep(-0.08,.38,vRkY);float rkAlgae=smoothstep(.02,.18,vRkY)*(1.-smoothstep(.20,.42,vRkY));diffuseColor.rgb*=mix(vec3(1.),vec3(.56,.60,.56),rkWet*.44+rkAlgae*.14);')
  .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.22,rkWet);');
};
rockM.customProgramCacheKey=()=>'shale_granite_v5';

let isleShaderRef=null;
const bonfireAssets=createBonfireAssets(ASSETS,U);
const npcMgr=createNPCManager({headGeo,smoothArm,makeHand,makeSneaker,tube,ball,skinTex,skinNormal,fabricNormal,lipsM,lensM,chrome,darkMetal,lin,emitFx:(...a)=>{if(typeof emitFx==='function')emitFx(...a);}});
const loungeKit=createLoungeKit({T,M,PM,lin,pierWoodM,woodIntM,timberDarkM,stoneM,brassM,creamM,fabricNormal,fireNoiseTex:ASSETS.fireNoiseTex,U});
const tikiTorches=[];
const loungeAmb=createLoungeAmbience();
let radioPausedForChill=false;
/* landmarks: shared geometries & materials */
const lighthouses=[],campfires=[],ramps=[],buoys=[],dockRings=[],chestGlints=[];
const fireLight=new T.PointLight(lin('#ff8d3a'),0,34,2);scene.add(fireLight);
const villageLight=new T.PointLight(lin('#ffd492'),0,56,1.8);scene.add(villageLight);
const lhBaseG=new T.CylinderGeometry(1.4,2.8,14,20),lhStripeG=new T.CylinderGeometry(1.85,2.3,4.2,20),lhCapG=new T.CylinderGeometry(2.1,2.1,.7,20),lhGlassG=new T.CylinderGeometry(1.35,1.35,2.2,18),lhRoofG=new T.ConeGeometry(2.1,2.2,20);
const lhBeamG=new T.CylinderGeometry(.6,6.8,64,24,1,true);lhBeamG.translate(0,-32,0);lhBeamG.rotateX(PI/2);
const lhWhiteM=M('#f3f1eb',.58,0,{map:plasterTex}),lhRedM=M('#c92d25',.52),lhDarkM=M('#1d242a',.4,.68),lhGlowM=glow('#fff0b8',5.5);
const lhBeamM=new T.ShaderMaterial({uniforms:{uCol:{value:lin('#ffe9ad')},uOp:{value:0}},transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,fog:false,
 vertexShader:'varying vec2 vUv;varying vec3 vN,vV;void main(){vUv=uv;vec4 wp=modelMatrix*vec4(position,1.);vN=normalize(mat3(modelMatrix)*normal);vV=normalize(cameraPosition-wp.xyz);gl_Position=projectionMatrix*viewMatrix*wp;}',
 fragmentShader:'uniform vec3 uCol;uniform float uOp;varying vec2 vUv;varying vec3 vN,vV;void main(){float edge=pow(abs(dot(normalize(vN),normalize(vV))),1.65);float len=(1.-smoothstep(.88,1.,vUv.y))*pow(clamp(vUv.y,0.,1.),1.85);gl_FragColor=vec4(uCol,edge*len*uOp*1.35);}'});
const dockPostG=new T.CylinderGeometry(.16,.18,4.6,8),dockLampG=new T.SphereGeometry(.17,10,8),dockLampM=glow('#ffd27d',3.8);
const propKit=createPropKit({T,M,PM,glow,lin,V3,tex,pierWoodM,woodIntM,timberDarkM,plasterM,stoneM,terraM,thatchM,awningM,terrazzoM,brassM,chrome,darkMetal,black,coralM,creamM,white,crateM,winGlowM,dockLampM,ropeTex,ropeNormal});
const bikeKit=createBicycleKit({T,M,PM,glow,lin,V3,U,oakDarkM:propKit.oakDarkM,teakPropM:propKit.teakPropM,brassM,chrome,darkMetal,black});
const tireTracks=bikeKit.createTireTrackSystem(scene);
/* Bonfire assets (volumetric shader fire, glowing coal bed, charred split logs) provided by bonfireAssets */
const rampDeckM=M('#c9953c',.68,0,{map:teak,side:T.DoubleSide}),rampRailM=M('#e85d1a',.5,.2),rampFloatM=M('#2d3740',.55,.4),rampStripM=glow('#ffd44d',3.2);
const buoyBodyG=new T.CylinderGeometry(.35,.85,1.1,12),buoyMastG=new T.CylinderGeometry(.07,.1,1.6,8),buoyBulbG=new T.SphereGeometry(.17,10,8);
const buoyRedM=M('#cf2626',.45,.2),buoyGreenM=M('#1e9c4f',.45,.2),buoyLightR=glow('#ff3030',4),buoyLightG=glow('#30ff80',4);
function makeRampGeo(len,w,h){
 const seg=14,p=[],uv=[],ix=[];
 for(let i=0;i<=seg;i++){const u=i/seg,z=(u-.5)*len,y=-.7+(h+.7)*u*u;
  p.push(-w/2,y,z,w/2,y,z);uv.push(0,u*4,1,u*4);
  if(i<seg){const q=i*2;ix.push(q,q+2,q+1,q+1,q+2,q+3);}}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(ix);g.computeVertexNormals();return g;}
function addRamp(x,z,ang,len=18,w=6.4,h=4.6){
 const g=new T.Group();g.position.set(x,0,z);g.rotation.y=ang;
 const deck=new T.Mesh(makeRampGeo(len,w,h),rampDeckM);deck.castShadow=deck.receiveShadow=true;deck.userData.own=true;g.add(deck);
 for(const s of[-1,1]){
  const pts=[];for(let i=0;i<=8;i++){const u=i/8;pts.push(V3(s*w/2,-.6+(h+.7)*u*u+.28,(u-.5)*len));}
  const rail=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts),20,.14,7),rampRailM);rail.castShadow=true;rail.userData.own=true;g.add(rail);
  const fl=new T.Mesh(new T.CylinderGeometry(.56,.56,len*.88,12),rampFloatM);fl.rotation.x=PI/2;fl.position.set(s*(w*.38),-.38,0);fl.userData.own=true;g.add(fl);
  for(const bz of[-len*.32,0,len*.32]){const bd=new T.Mesh(new T.TorusGeometry(.57,.045,6,14),rampRailM);bd.position.set(s*(w*.38),-.38,bz);bd.userData.own=true;g.add(bd);}
  const lp=new T.Mesh(buoyBulbG,rampStripM);lp.position.set(s*(w*.42),h+.35,len*.5-.15);g.add(lp);}
 const lip=new T.Mesh(new T.BoxGeometry(w*.92,.14,.32),rampStripM);lip.position.set(0,h+.08,len*.5-.1);lip.userData.own=true;g.add(lip);
 scene.add(g);const o={x,z,ang,len,w,h,g,y:0};ramps.push(o);return o;}
function addBuoy(x,z,redSide,phase=0){
 const {g,bulb,lm}=propKit.buildChannelBuoy(redSide,buoyRedM,buoyGreenM,buoyLightR,buoyLightG);
 g.position.set(x,0,z);scene.add(g);const o={x,z,g,bulb,lm,redSide,phase,cool:0};buoys.push(o);return o;}
/* helper to construct detailed coastal buildings & props */
function bMesh(g,m,x,y,z,par,own=true){const o=new T.Mesh(g,m);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;if(own)o.userData.own=true;par.add(o);return o;}
function makeSign(title,sub,ac,w=3.2,h=.76,par,x,y,z,ry=0){
 return propKit.addFramedSign(title,sub,ac,w,h,par,x,y,z,ry,signTex);}
function makeStringLights(p1,p2,par,n=6){
 const pts=[];for(let i=0;i<=n;i++){const t=i/n,sag=sin(t*PI)*.55;const q=p1.clone().lerp(p2,t);q.y-=sag;pts.push(q);
  if(i>0&&i<n){const b=new T.Mesh(dockLampG,dockLampM);b.scale.setScalar(.5);b.position.copy(q);par.add(b);}}
 const w=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts),12,.018,4),timberDarkM);w.userData.own=true;par.add(w);}
function makeUmbrella(par,x,y,z){
 return propKit.addPatioUmbrellaSet(par,x,y,z);}
/* collision helpers: oriented box (walls/counters) + circle (rocks/trees/props) */
function addOBB(o,cx,cz,yaw,lx,lz,hw,hd,topY=Infinity,surf='stone',climbable=false){
 const s=sin(yaw),c=cos(yaw),wx=cx+c*lx+s*lz,wz=cz-s*lx+c*lz;
 o.cols.push({t:'obb',x:wx,z:wz,ux:s,uz:c,hw,hd,topY});
 if(Number.isFinite(topY)&&o.surfaces)o.surfaces.push({t:'obb',x:wx,z:wz,ux:s,uz:c,hw,hd,topY,surf,climbable});}
function addCylSurf(o,x,z,r,topY,surf='stone',climbable=true,blockCol=true,stepUp=false){
 if(blockCol)o.cols.push({t:'c',x,z,r,topY,stepUp});
 if(o.surfaces)o.surfaces.push({t:'c',x,z,r,topY,surf,climbable});}
function addOBBSurf(o,cx,cz,yaw,lx,lz,hw,hd,topY,surf='wood',climbable=true,blockCol=true,stepUp=false,dome=false,baseY=0){
 const s=sin(yaw),c=cos(yaw),wx=cx+c*lx+s*lz,wz=cz-s*lx+c*lz;
 if(blockCol)o.cols.push({t:'obb',x:wx,z:wz,ux:s,uz:c,hw,hd,topY,stepUp});
 if(o.surfaces)o.surfaces.push({t:'obb',x:wx,z:wz,ux:s,uz:c,hw,hd,topY,surf,climbable,dome,baseY});}
function addRoofZone(o,cx,cz,yaw,lx,lz,hw,hd,ceilY){
 const s=sin(yaw),c=cos(yaw);
 if(o.roofs)o.roofs.push({x:cx+c*lx+s*lz,z:cz-s*lx+c*lz,ux:s,uz:c,hw,hd,ceilY});}
function makeClerk(o,par,x,y,z,role='boatyard',ry=0){
 const npc=npcMgr.spawn(par,x,y,z,role,ry);
 if(o&&o.npcs)o.npcs.push(npc);
 return npc.holder;}
function makeBuilding(o,G,f,s,w,d,h,kind,faceYaw){
 const wx=o.vx+o.ux*f+o.tx*s,wz=o.vz+o.uz*f+o.tz*s,wy=2.54;
 const g=new T.Group();g.position.set(wx-o.x,wy,wz-o.z);g.rotation.y=faceYaw;
 const wt=.28,doorW=2.8;
 /* stone plinth reaching cleanly down into terrain (no gap or sand poking through!) */
 bMesh(new T.BoxGeometry(w+.5,.72,d+.5),stoneM,0,-.28,0,g);
 if(kind==='boatyard'){
  /* WALK-IN SHOP INTERIOR: separate thick walls with open 2.8m front doorway! */
  const fh=.08;
  bMesh(new T.BoxGeometry(w-.1,fh,d-.1),woodIntM,0,fh/2+.02,0,g);
  /* entry threshold step down to stone plaza */
  bMesh(new T.BoxGeometry(doorW+.6,.09,.9),stoneM,0,.04,d/2+.38,g);
  /* back, left, right walls (stucco exterior + cedar trim) */
  bMesh(new T.BoxGeometry(w,h,wt),plasterM,0,h/2,-d/2+wt/2,g);
  bMesh(new T.BoxGeometry(wt,h,d),plasterM,-w/2+wt/2,h/2,0,g);
  bMesh(new T.BoxGeometry(wt,h,d),plasterM,w/2-wt/2,h/2,0,g);
  /* interior warm wood wainscot lining */
  bMesh(new T.BoxGeometry(w-wt*2,1.15,.05),woodIntM,0,.62,-d/2+wt+.03,g);
  bMesh(new T.BoxGeometry(.05,1.15,d-wt*2),woodIntM,-w/2+wt+.03,.62,0,g);
  bMesh(new T.BoxGeometry(.05,1.15,d-wt*2),woodIntM,w/2-wt-.03,.62,0,g);
  /* split front wall around wide open doorway + lintel header */
  const sideW=(w-doorW)/2;
  for(const sx of[-1,1]){
   const px=sx*(doorW/2+sideW/2);
   bMesh(new T.BoxGeometry(sideW,h,wt),plasterM,px,h/2,d/2-wt/2,g);
   /* framed multi-pane coastal display window with sill & mullions */
   propKit.addCoastalWindow(g,px,1.72,d/2+.02,min(1.42,sideW-.45),1.02,false);}
  bMesh(new T.BoxGeometry(doorW,h-2.55,wt),plasterM,0,2.55+(h-2.55)/2,d/2-wt/2,g);
  /* timber corner posts & doorway jambs */
  for(const sx of[-1,1])for(const sz of[-1,1])bMesh(new T.BoxGeometry(.26,h+.1,.26),timberDarkM,sx*(w/2-.04),h/2,sz*(d/2-.04),g);
  for(const sx of[-1,1])bMesh(new T.BoxGeometry(.16,2.58,.34),timberDarkM,sx*doorW/2,1.29,d/2-wt/2,g);
  bMesh(new T.BoxGeometry(doorW+.32,.18,.34),timberDarkM,0,2.58,d/2-wt/2,g);
  /* high hipped terracotta roof with open soffit ceiling */
  const rf=bMesh(new T.ConeGeometry(max(w,d)*.82,2.2,4),terraM,0,h+1.05,0,g);rf.rotation.y=PI/4;rf.scale.set(w/max(w,d)*1.12,1,d/max(w,d)*1.12);
  /* striped awning + front wooden porch */
  bMesh(new T.BoxGeometry(w+.4,.16,1.8),pierWoodM,0,.02,d/2+.9,g);
  const aw=bMesh(new T.BoxGeometry(w+.2,.1,1.9),awningM,0,h*.74+.1,d/2+.98,g);aw.rotation.x=.28;aw.userData.keepSeparate=true;
  for(const sx of[-1,1])bMesh(new T.CylinderGeometry(.08,.09,h*.74,8),timberDarkM,sx*(w/2-.1),h*.37,d/2+1.75,g);
  /* INTERIOR: bracketed teak shelving with detailed wire-bail paint cans + marine oil jugs */
  for(const sy of[1.25,1.95])bMesh(new T.BoxGeometry(w-1.8,.08,.48),timberDarkM,0,sy,-d/2+.55,g);
  const pCols=['#F4F1EA','#FF4D1C','#20242B','#186A6E','#D8A13E'];
  pCols.forEach((pc,i)=>{propKit.addPaintCan(g,-1.4+i*.7,1.29,-d/2+.55,pc);});
  for(let i=0;i<4;i++)propKit.addOilJug(g,-1.2+i*.8,1.99,-d/2+.55,i%2?coralM:creamM);
  /* INTERIOR: sales counter + terrazzo top + POS terminal + 3-blade brass prop trophy + clerk NPC */
  bMesh(new T.BoxGeometry(3.8,1.02,.76),timberDarkM,0,.59,-d/2+2.05,g);
  bMesh(new T.BoxGeometry(3.96,.1,.92),terrazzoM,0,1.15,-d/2+2.05,g);
  propKit.addPOSTerminal(g,.95,1.20,-d/2+2.05);
  propKit.addPropTrophy(g,-1.05,1.20,-d/2+2.05);
  makeClerk(o,g,0,.08,-d/2+1.25,'boatyard',0);
  /* twin hanging copper pendant lamps inside the shop */
  for(const lx of[-1.3,1.3])propKit.addPendantLamp(g,lx,h,-d/2+2.1,.72);
  /* exterior maritime props: SOLAS lifering, slatted cargo crate & coopered oak barrel */
  propKit.addLifering(g,-w*.32,1.22,d/2+.12);
  propKit.addWoodenCrate(g,w*.38,.08,d/2+.82,.74);
  propKit.addOakBarrel(g,-w*.38,.08,d/2+.85);
  makeSign('BOATYARD','WALK IN · UPGRADES & PAINT','#FF4D1C',4.1,.86,g,0,h*.74+.52,d/2+2.02,0);
  /* EXACT OBB COLLIDERS for each wall & counter (doorway wide open!) */
  addOBB(o,wx,wz,faceYaw,0,-d/2+wt/2,w/2+.1,wt/2+.15);
  addOBB(o,wx,wz,faceYaw,-w/2+wt/2,0,wt/2+.15,d/2+.1);
  addOBB(o,wx,wz,faceYaw,w/2-wt/2,0,wt/2+.15,d/2+.1);
  for(const sx of[-1,1])addOBB(o,wx,wz,faceYaw,sx*(doorW/2+sideW/2),d/2-wt/2,sideW/2+.05,wt/2+.15);
  addOBB(o,wx,wz,faceYaw,0,-d/2+2.05,1.98,.48,wy+1.20,'stone',true);
  addOBBSurf(o,wx,wz,faceYaw,0,d/2+.38,doorW*.5+.3,.45,wy+.09,'stone',false,false,true);
  addCylSurf(o,wx+cos(faceYaw)*(w*.38)+sin(faceYaw)*(d/2+.82),wz-sin(faceYaw)*(w*.38)+cos(faceYaw)*(d/2+.82),.46,wy+.82,'wood',true,true);
  addCylSurf(o,wx+cos(faceYaw)*(-w*.38)+sin(faceYaw)*(d/2+.85),wz-sin(faceYaw)*(-w*.38)+cos(faceYaw)*(d/2+.85),.40,wy+.88,'wood',true,true);
  addRoofZone(o,wx,wz,faceYaw,0,.45,w*.56,d*.65,wy+h-.38);
  o.spots.push({type:'shop',id:'shop',name:'Marina Outfitters',sub:`${o.name} · Upgrades & Paint`,x:wx+sin(faceYaw)*-.2,z:wz+cos(faceYaw)*-.2,r:4.2,inX:wx+sin(faceYaw)*-.6,inZ:wz+cos(faceYaw)*-.6,wy,yaw:faceYaw,d});
 }else if(kind==='fuel'){
  /* open-front marine fuel & nitro service kiosk */
  bMesh(new T.BoxGeometry(w,h,d*.55),plasterM,0,h/2,-d*.22,g);
  bMesh(new T.BoxGeometry(w+1.5,.28,d+2.4),stoneM,0,h+.18,.55,g);
  bMesh(new T.BoxGeometry(w+1.55,.12,d+2.45),coralM,0,h+.34,.55,g);
  for(const px of[-w*.34,w*.34]){
   propKit.addFuelPump(g,px,0,d/2+.55);
   bMesh(new T.CylinderGeometry(.1,.1,h+.2,8),timberDarkM,px*1.5,h/2+.05,d/2+1.45,g);}
  propKit.addCoastalWindow(g,0,1.68,.08,1.12,.92,false);
  makeSign('FUEL & NITRO','BOOST & RADAR PING','#FF4D1C',3.3,.76,g,0,h+.2,d/2+1.78,0);
  addOBB(o,wx,wz,faceYaw,0,-d*.22,w/2+.12,d*.3+.15);
  for(const px of[-w*.34,w*.34])addOBB(o,wx,wz,faceYaw,px,d/2+.55,.45,.42);
  addRoofZone(o,wx,wz,faceYaw,0,.55,w*.58+.85,d*.55+1.3,wy+h-.20);
  o.spots.push({type:'fuel',id:'fuel',name:'Nitro & Fuel Dock',sub:`${o.name} · Refuel & Pings`,x:wx+sin(faceYaw)*(d/2+2.1),z:wz+cos(faceYaw)*(d/2+2.1),r:4.5,wy,yaw:faceYaw,d});
 }else if(kind==='cafe'){
  /* upgraded spacious open-air beach café / tiki lounge */
  bMesh(new T.BoxGeometry(w+.9,.18,d+.9),woodIntM,0,.09,0,g);
  for(const sx of[-1,1])for(const sz of[-1,1])bMesh(new T.CylinderGeometry(.13,.15,h,8),timberDarkM,sx*(w/2-.2),h/2+.08,sz*(d/2-.2),g);
  /* exposed overhead rafters */
  for(let k=-2;k<=2;k++)bMesh(new T.BoxGeometry(.12,.14,d+.2),timberDarkM,k*(w*.21),h-.08,0,g);
  const rf=bMesh(new T.ConeGeometry(max(w,d)*.82,2.25,4),o.theme===2?thatchM:terraM,0,h+1.06,0,g);rf.rotation.y=PI/4;rf.scale.set(w/max(w,d)*1.14,1,d/max(w,d)*1.14);
  /* terrazzo bar counter + Italian 2-group espresso machine + floating back-bar teak shelves with real glass bottles */
  bMesh(new T.BoxGeometry(w*.74,1.04,.78),timberDarkM,0,.64,-.4,g);
  bMesh(new T.BoxGeometry(w*.78,.1,.94),terrazzoM,0,1.2,-.4,g);
  propKit.addEspressoMachine(g,-1.28,1.25,-.42);
  bMesh(new T.BoxGeometry(w*.66,2.15,.26),plasterM,0,1.18,-d/2+.28,g);
  propKit.addBackBarShelves(g,0,.18,-d/2+.42,w*.60);
  makeClerk(o,g,-.58,.18,-d/2+1.28,'cafe',0);
  /* 5 sculpted coastal bar stools with splayed legs, steel footrest rings & tufted seats */
  for(let k=-2;k<=2;k++)propKit.addBarStool(g,k*.94,.18,.68);
  /* 3 hanging copper Edison pendant lamps under rafters */
  for(const lx of[-1.9,0,1.9])propKit.addPendantLamp(g,lx,h-.06,.42,.42);
  makeSign(o.theme===2?'TIKI LOUNGE':'COASTAL CAFÉ','ESPRESSO & CHILL','#18A957',3.6,.8,g,0,h-.32,d/2+.58,0);
  /* sculpted cedar surfboard rack + 3 curved shortboards with stringers & fins */
  propKit.addSurfboardRack(g,w/2+.75,.08,-.25);
  addOBB(o,wx,wz,faceYaw,w/2+.75,-.25,.42,.95);
  /* 5 jumpable bar stools along the café counter */
  for(let k=-2;k<=2;k++){const sx2=k*.94,sz2=.68;addCylSurf(o,wx+cos(faceYaw)*sx2+sin(faceYaw)*sz2,wz-sin(faceYaw)*sx2+cos(faceYaw)*sz2,.24,wy+.965,'wood',true,true);}
  /* outdoor bistro tables, chairs & high-clearance ribbed parasols flanking the café courtyard (clear camera sightline!) */
  for(const[ux2,uz2]of[[-3.2,d/2+2.8],[3.3,d/2+2.9]]){
   makeUmbrella(g,ux2,0,uz2);
   const twx=wx+cos(faceYaw)*ux2+sin(faceYaw)*uz2,twz=wz-sin(faceYaw)*ux2+cos(faceYaw)*uz2;
   addCylSurf(o,twx,twz,.56,wy+.79,'wood',true,true);
   for(const ca of[-.65,PI-.65]){
    const clx=ux2+cos(ca)*.78,clz=uz2+sin(ca)*.78;
    addCylSurf(o,wx+cos(faceYaw)*clx+sin(faceYaw)*clz,wz-sin(faceYaw)*clx+cos(faceYaw)*clz,.26,wy+.50,'wood',true,true);
   }
  }
  addOBB(o,wx,wz,faceYaw,0,-.4,w*.4,.56,wy+1.25,'stone',true);
  addOBB(o,wx,wz,faceYaw,0,-d/2+.3,w*.33,.32);
  addRoofZone(o,wx,wz,faceYaw,0,0,w*.60,d*.62,wy+h-.35);
  o.spots.push({type:'cafe',id:'cafe',name:o.theme===2?'Tiki Lounge':'Coastal Café',sub:`${o.name} · Drinks & Horizon`,x:wx+sin(faceYaw)*1.6,z:wz+cos(faceYaw)*1.6,r:4.8,wy,yaw:faceYaw,d});
 }else if(kind==='bike'){
  /* Open-front coastal bicycle workshop ("SHORE CYCLES") with 3D display rack, wall wheels & bike mechanic! */
  bMesh(new T.BoxGeometry(w+.6,.16,d+.6),woodIntM,0,.08,0,g);
  bMesh(new T.BoxGeometry(w,h,wt),plasterM,0,h/2,-d/2+wt/2,g);
  for(const sx of[-1,1])bMesh(new T.CylinderGeometry(.12,.14,h,8),timberDarkM,sx*(w/2-.18),h/2+.08,d/2-.18,g);
  for(const sx of[-1,1])bMesh(new T.CylinderGeometry(.12,.14,h,8),timberDarkM,sx*(w/2-.18),h/2+.08,-d/2+.18,g);
  const rf=bMesh(new T.ConeGeometry(max(w,d)*.84,1.85,4),terraM,0,h+.88,0,g);rf.rotation.y=PI/4;rf.scale.set(w/max(w,d)*1.16,1,d/max(w,d)*1.16);
  const aw=bMesh(new T.BoxGeometry(w+.4,.08,1.55),awningM,0,h-.12,d/2+.68,g);aw.rotation.x=.26;aw.userData.keepSeparate=true;
  bMesh(new T.BoxGeometry(w*.68,.98,.64),timberDarkM,0,.58,-.12,g);
  bMesh(new T.BoxGeometry(w*.72,.08,.76),propKit.teakPropM,0,1.10,-.12,g);
  makeClerk(o,g,0,.16,-d/2+1.02,'bike',0);
  for(const lx of[-1.1,1.1])propKit.addPendantLamp(g,lx,h-.05,.35,.48);
  bikeKit.addBikeShopProps(g,w,d,h);
  makeSign('SHORE CYCLES','BUY & RIDE BEACH BIKES','#18A957',3.5,.76,g,0,h+.16,d/2+1.32,0);
  addOBB(o,wx,wz,faceYaw,0,-d/2+wt/2,w/2+.12,wt/2+.15);
  addOBB(o,wx,wz,faceYaw,0,-.12,w*.38,.42,wy+1.14,'wood',true);
  addOBB(o,wx,wz,faceYaw,0,d/2+1.05,1.45,.45);
  const spX=wx+sin(faceYaw)*(d/2+2.35),spZ=wz+cos(faceYaw)*(d/2+2.35);
  addRoofZone(o,wx,wz,faceYaw,0,.35,w*.58,d*.66,wy+h-.35);
  o.spots.push({type:'bike',id:'bike',name:'Shore Cycles',sub:`${o.name} · Beach Bicycles & Rentals`,x:spX,z:spZ,spawnX:wx+sin(faceYaw)*(d/2+3.1),spawnZ:wz+cos(faceYaw)*(d/2+3.1),spawnYaw:faceYaw,r:4.6,wy,yaw:faceYaw,d});
 }else if(kind==='villa'){
  bMesh(new T.BoxGeometry(w,h,d),plasterM,0,h/2,0,g);
  const rf=bMesh(new T.ConeGeometry(max(w,d)*.82,1.95,4),terraM,0,h+.92,0,g);rf.rotation.y=PI/4;rf.scale.set(w/max(w,d)*1.12,1,d/max(w,d)*1.12);
  /* Paneled wooden entry door, stone doorstep, dual-shuttered mullion windows & roof chimney */
  bMesh(new T.BoxGeometry(1.55,.16,.75),stoneM,0,.08,d/2+.36,g);
  bMesh(new T.BoxGeometry(1.36,2.18,.12),timberDarkM,0,1.12,d/2+.02,g);
  bMesh(new T.BoxGeometry(1.12,1.98,.08),propKit.oakDarkM,0,1.08,d/2+.06,g);
  bMesh(new T.SphereGeometry(.045,8,6),brassM,.38,1.05,d/2+.12,g);
  for(const sx of[-1,1])propKit.addCoastalWindow(g,sx*w*.30,1.78,d/2+.03,1.14,1.02,true);
  bMesh(new T.BoxGeometry(.65,1.25,.65),plasterM,w*.26,h+1.35,-d*.15,g);
  bMesh(new T.BoxGeometry(.78,.14,.78),terraM,w*.26,h+2.0,-d*.15,g);
  addOBB(o,wx,wz,faceYaw,0,0,w/2+.16,d/2+.16);
  addOBBSurf(o,wx,wz,faceYaw,0,d/2+.36,.78,.38,wy+.16,'stone',false,false,true);
 }
 G.add(g);
 return{wx,wz,wy,g};}
function finishBuild(k,o,data){
 buildingIsles.delete(k);
 if(isles.has(k))return;
 const refX=onFoot?footPos.x:S.x,refZ=onFoot?footPos.z:S.z;
 if(hypot(o.x-refX,o.z-refZ)>1720)return;
 const G=new T.Group();
 o.g=G;o.cols=[];o.surfaces=[];o.spots=[];o.deckRects=[];o.npcs=[];o.torches=[];o.roofs=[];
 o.gridY=data.gridY;if(data.ly!==undefined)o.ly=data.ly;
 /* Zero-copy terrain geometry built off-thread in terrain.worker.js */
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.BufferAttribute(data.positions,3));
 g.setAttribute('normal',new T.BufferAttribute(data.normals,3));
 g.setAttribute('color',new T.BufferAttribute(data.colors,3));
 g.setAttribute('uv',new T.BufferAttribute(data.uvs,2));
 g.setIndex(new T.BufferAttribute(data.indices,1));
 const terr=new T.Mesh(g,isleMat);terr.receiveShadow=true;terr.userData.own=true;terr.userData.keepSeparate=true;G.add(terr);
 /* Foliage & boulders instanced from worker typed arrays */
 const isleBound=new T.Sphere(V3(0,10,0),o.r*1.45);
 const instArr=(geo,m,arr,sh=false)=>{const count=(arr.length/6)|0;if(!count)return null;const I=new T.InstancedMesh(geo,m,count),d=new T.Object3D();for(let i=0;i<count;i++){const q=i*6;d.position.set(arr[q],arr[q+1],arr[q+2]);d.scale.set(arr[q+3],arr[q+4],arr[q+3]);d.rotation.y=arr[q+5];d.updateMatrix();I.setMatrixAt(i,d.matrix);}I.castShadow=sh;I.receiveShadow=true;I.boundingSphere=isleBound;I.frustumCulled=true;G.add(I);return I;};
 o.palmTrunkMesh=instArr(trunkG,trunkM,data.palms,false);
 o.palmLeafMesh=instArr(leafG,leafM,data.palms,false);
 const cocos=[];
 for(let i=0;i<data.palms.length;i+=6){
  const x=data.palms[i],y=data.palms[i+1],z=data.palms[i+2],s=data.palms[i+3],sy=data.palms[i+4],ry=data.palms[i+5];
  o.cols.push({t:'c',x:o.x+x,z:o.z+z,r:.32*s});
  for(let k2=0;k2<3;k2++){const a=ry+k2*2.1;cocos.push(x+cos(ry)*1.72*s+cos(a)*.24*s,y+5.92*sy,z-sin(ry)*1.72*s+sin(a)*.24*s,s,s,0);}}
 o.cocoMesh=instArr(cocoG,cocoM,new Float32Array(cocos),false);
 if(data.hardwoods&&data.hardwoods.length){
  o.hardTrunkMesh=instArr(hardTrunkG,trunkM,data.hardwoods,false);
  o.hardCanopyMesh=instArr(hardCanopyG,hardCanopyM,data.hardwoods,false);
  for(let i=0;i<data.hardwoods.length;i+=6)o.cols.push({t:'c',x:o.x+data.hardwoods[i],z:o.z+data.hardwoods[i+2],r:.42*data.hardwoods[i+3]});
 }
 o.bushMesh=instArr(bushG,bushM,data.bushes,false);
 if(data.grassTufts&&data.grassTufts.length)o.grassMesh=instArr(grassTuftG,grassTuftM,data.grassTufts,false);
 o.rockMesh=instArr(rockG,rockM,data.rocks,false);
 if(!rockG.boundingBox)rockG.computeBoundingBox();
 const _rkB=rockG.boundingBox;
 const _rkCX=(_rkB.min.x+_rkB.max.x)*.5,_rkCZ=(_rkB.min.z+_rkB.max.z)*.5;
 const _rkHW=(_rkB.max.x-_rkB.min.x)*.5,_rkHD=(_rkB.max.z-_rkB.min.z)*.5;
 for(let i=0;i<data.rocks.length;i+=6){
  const rxR=o.x+data.rocks[i],ryR=data.rocks[i+1],rzR=o.z+data.rocks[i+2],rsR=data.rocks[i+3],rsyR=data.rocks[i+4],ryaw=data.rocks[i+5];
  const rTop=ryR+_rkB.max.y*rsyR*.92,rBase=ground(o,rxR,rzR);
  addOBBSurf(o,rxR,rzR,ryaw,_rkCX*rsR,_rkCZ*rsR,_rkHW*rsR,_rkHD*rsR,rTop,'stone',true,true,rTop-rBase<.42,true,rBase);
 }
 /* timber boardwalk plaza + stone curb inset + extended harbor pier */
 const ux=o.ux,uz=o.uz,tx=o.tx,tz=o.tz,faceSea=atan2(ux,uz);
 const plazaG=new T.Group();plazaG.position.set(o.vx-o.x,0,o.vz-o.z);plazaG.rotation.y=faceSea;
 bMesh(new T.BoxGeometry(26,.54,14),pierWoodM,0,2.21,-.5,plazaG);
 bMesh(new T.BoxGeometry(11.4,.32,14.4),stoneM,0,2.38,-4.2,plazaG);
 const pierLen=o.er*.3+19;
 bMesh(new T.BoxGeometry(4.2,.28,pierLen),pierWoodM,0,1.48,9+pierLen/2-4,plazaG);
 const gw=bMesh(new T.BoxGeometry(4.2,.22,4.6),pierWoodM,0,1.94,8.6,plazaG);gw.rotation.x=atan2(.86,4.2);
 for(let pz=10;pz<=5+pierLen;pz+=5){for(const sx of[-1.9,1.9]){
  bMesh(dockPostG,timberDarkM,sx,-.45,pz,plazaG);
  if(pz===15||pz===25||pz>=pierLen+2)propKit.addPierLantern(plazaG,sx,1.60,pz);
  propKit.addPierBollard(plazaG,sx*.90,1.62,pz);}}
 propKit.addCoiledRope(plazaG,-1.35,1.62,13.2);
 propKit.addCoiledRope(plazaG,1.32,1.62,pierLen-6.5);
 propKit.addOakBarrel(plazaG,-1.45,1.62,18.2);
 propKit.addWoodenCrate(plazaG,1.42,1.62,18.5,.68);
 addCylSurf(o,o.vx+tx*-1.45+ux*18.2,o.vz+tz*-1.45+uz*18.2,.38,1.62+.80,'wood',true,true);
 addCylSurf(o,o.vx+tx*1.42+ux*18.5,o.vz+tz*1.42+uz*18.5,.42,1.62+.68,'wood',true,true);
 /* Sculpted coastal stone plaza benches/chairs (jumpable & climbable!) */
 for(const[bsx,bsz,byaw]of[[-4.4,-0.8,PI*.5],[4.4,-0.8,-PI*.5]]){
  const sb=new T.Group();sb.position.set(bsx,2.54,bsz);sb.rotation.y=byaw;
  bMesh(new T.BoxGeometry(1.72,.12,.58),stoneM,0,.44,0,sb);
  for(const lx of[-.66,.66])bMesh(new T.BoxGeometry(.22,.40,.48),stoneM,lx,.20,0,sb);
  bMesh(new T.BoxGeometry(1.72,.38,.12),stoneM,0,.68,-.24,sb);
  plazaG.add(sb);
  addOBBSurf(o,o.vx,o.vz,faceSea,bsx,bsz,.32,.88,2.54+.50,'stone',true,true);
 }
 /* Anchor pier string lights strictly onto actual placed pier lantern posts (zero floating poles!) */
 let lastLPz=25;
 for(let pz=10;pz<=5+pierLen;pz+=5){if(pz===15||pz===25||pz>=pierLen+2)lastLPz=pz;}
 for(const sx of[-1.9,1.9]){
  makeStringLights(V3(sx,3.50,15),V3(sx,3.50,25),plazaG,5);
  if(lastLPz>25)makeStringLights(V3(sx,3.50,25),V3(sx,3.50,lastLPz),plazaG,6);
 }
 makeStringLights(V3(-1.9,3.50,lastLPz),V3(1.9,3.50,lastLPz),plazaG,4);
 const dr=new T.Mesh(new T.RingGeometry(2.6,3.2,32),dockRingM);dr.rotation.x=-PI/2;dr.position.set(-3.55,.12,pierLen-5);dr.renderOrder=3;dr.userData.keepSeparate=true;plazaG.add(dr);dockRings.push(dr);o.dr=dr;
 /* Coastal fisherman casting off the starboard pier edge! */
 makeClerk(o,plazaG,1.38,1.62,pierLen-2.2,'pier',PI*.48);
 G.add(plazaG);
 o.deckRects.push({ox:o.vx,oz:o.vz,ux,uz,tx,tz,f0:-11.5,f1:6.5,s0:-13.2,s1:13.2,y:2.48,surf:'wood'});
 o.deckRects.push({ox:o.vx,oz:o.vz,ux,uz,tx,tz,f0:-11.4,f1:3.0,s0:-5.7,s1:5.7,y:2.54,surf:'stone'});
 o.deckRects.push({ox:o.vx,oz:o.vz,ux,uz,tx,tz,f0:6.5,f1:10.7,s0:-2.3,s1:2.3,y:2.48,ramp:true,rf0:6.5,rf1:10.7,y2:1.62,surf:'wood'});
 o.deckRects.push({ox:o.vx,oz:o.vz,ux,uz,tx,tz,f0:10.7,f1:5+pierLen,s0:-2.3,s1:2.3,y:1.62,surf:'wood'});
 /* hero coastal village buildings (walk-in Boatyard shop, Fuel dock, Café & Villas!) */
 const b1=makeBuilding(o,G,-7.0,-7.4,7.8,5.8,3.8,'boatyard',faceSea+.08);
 const b2=makeBuilding(o,G,4.4,-7.8,4.2,3.4,2.8,'fuel',faceSea+PI/2);
 const b3=makeBuilding(o,G,-5.6,7.6,7.4,5.2,3.3,'cafe',faceSea-.16);
 const b4=makeBuilding(o,G,4.4,8.4,4.6,3.6,3.0,'bike',faceSea-PI/2);
 o.deckRects.push({ox:b4.wx,oz:b4.wz,ux:sin(faceSea-PI/2),uz:cos(faceSea-PI/2),tx:cos(faceSea-PI/2),tz:-sin(faceSea-PI/2),f0:-2.1,f1:2.1,s0:-2.6,s1:2.6,y:2.62,surf:'wood'});
 makeBuilding(o,G,-14.0,1.0,5.8,4.6,3.4,'villa',faceSea);
 if(o.theme===1)makeBuilding(o,G,-13.8,10.6,4.8,4,2.9,'villa',faceSea-.2);
 o.deckRects.push({ox:b1.wx,oz:b1.wz,ux:sin(faceSea+.08),uz:cos(faceSea+.08),tx:cos(faceSea+.08),tz:-sin(faceSea+.08),f0:-2.9,f1:4.2,s0:-3.9,s1:3.9,y:2.64,surf:'wood'});
 o.deckRects.push({ox:b3.wx,oz:b3.wz,ux:sin(faceSea-.16),uz:cos(faceSea-.16),tx:cos(faceSea-.16),tz:-sin(faceSea-.16),f0:-3.05,f1:3.05,s0:-4.15,s1:4.15,y:2.72,surf:'wood'});
 /* photorealistic beach bonfire: stone ring, glowing coal bed, charred driftwood logs & volumetric fire */
 const cfa=o.da+.52,cfr=edge(o,cfa)*.82,cx=cos(cfa)*cfr,cz=sin(cfa)*cfr,cy=ground(o,o.x+cx,o.z+cz);
 const {cf,fl}=buildBonfireGroup(bonfireAssets,cx,cy,cz,rockG,rockM,trunkM,bMesh);
 G.add(cf);
 o.cf={x:o.x+cx,y:cy+1.15,z:o.z+cz,fl,ph:o.s};campfires.push(o.cf);
 o.cols.push({t:'c',x:o.x+cx,z:o.z+cz,r:1.05});
 /* Bonfire driftwood seating benches (jumpable!) */
 for(const sa of[.15,PI+.15]){
  const bx=o.x+cx+cos(sa)*2.25,bz=o.z+cz+sin(sa)*2.25;
  addOBBSurf(o,bx,bz,sa+PI/2,0,0,1.18,.26,cy+.44,'wood',true,true);
 }
 /* grand maritime lighthouse + lookout terrace (door, portholes, gallery railing, mullions, copper dome) */
 const ly=ground(o,o.lx,o.lz)-.3;
 const {pivot}=propKit.buildLighthouse({par:G,x:o.lx-o.x,y:ly,z:o.lz-o.z,lhWhiteM,lhRedM,lhDarkM,lhGlowM,lhBeamG,lhBeamM});
 o.lh=pivot;lighthouses.push(pivot);
 o.cols.push({t:'c',x:o.lx,z:o.lz,r:2.9});
 addCylSurf(o,o.lx,o.lz,5.6,ly+.525,'stone',true,false,true);
 addCylSurf(o,o.lx,o.lz,3.45,ly+1.105,'stone',true,false,false);
 o.spots.push({type:'lookout',id:'lh:'+ikey(o),name:'Lighthouse Overlook',sub:`${o.name} · Claim $120 Bonus`,x:o.lx+ux*4.8,z:o.lz+uz*4.8,r:6});
 /* detailed pirate/maritime treasure chest with arched hinged lid, brass straps, lockplate & gold hoard */
 const ca=o.da+3.1+(o.s%.5-.25),cr=edge(o,ca)*.66,chx=o.x+cos(ca)*cr,chz=o.z+sin(ca)*cr,chy=ground(o,chx,chz);
 const isLoot=typeof looted!=='undefined'&&looted.has(ikey(o));
 const {ch,lid,chGlow}=propKit.buildTreasureChest(G,chx-o.x,chy,chz-o.z,-ca,isLoot);
 addOBBSurf(o,chx,chz,-ca,0,0,.58,.38,chy+.58,'wood',true,true);
 o.chest={g:ch,lid,glow:chGlow,x:chx,z:chz,key:ikey(o)};chestGlints.push(chGlow);
 o.spots.push({type:'chest',id:o.chest.key,name:'Treasure Chest',sub:`Open for $350`,x:chx,z:chz,r:4.5});
 /* channel buoys + occasional offshore ramp */
 o.buoys=[];
 const ba1=o.da+.14,ba2=o.da-.14,br=o.pierEnd+10;
 o.buoys.push(addBuoy(o.x+cos(ba1)*br,o.z+sin(ba1)*br,true,o.s));
 o.buoys.push(addBuoy(o.x+cos(ba2)*br,o.z+sin(ba2)*br,false,o.s+1.5));
 if(o.x!==115&&hsh(o.x*.02+3,o.z*.02+7)<.55){
  const ra=o.da+1.8,rr=edge(o,ra)+48;
  o.ramp=addRamp(o.x+cos(ra)*rr,o.z+sin(ra)*rr,ra+PI/2,18,6.4,4.6);}
 /* Resort beach lounge rows: 4 parasol pairs (8 loungers) on the main sunset beach + 2 pairs (4 loungers) at the cove (12 separate seats/island!) */
 for(let ri=0;ri<2;ri++){
  const raBase=o.da+(ri===0?-.44:1.05);
  const pairOffsets=ri===0?[-1.5,-.5,.5,1.5]:[-.5,.5];
  const rApprox=max(20,edge(o,raBase)*.83);
  const dAngStep=3.55/rApprox;
  const placed=[];
  for(let pi=0;pi<pairOffsets.length;pi++){
   const ra=raBase+pairOffsets[pi]*dAngStep;
   const daDiff=atan2(sin(ra-o.da),cos(ra-o.da));
   if(abs(daDiff)<.20)continue;
   const rr=edge(o,ra)*.83,rx=cos(ra)*rr,rz=sin(ra)*rr;
   const wx=o.x+rx,wz=o.z+rz,ry=ground(o,wx,wz);
   if(ry<=.42||ry>=3.0)continue;
   if(o.spots.some(s=>s.type!=='rest'&&hypot(s.x-wx,s.z-wz)<5.6))continue;
   placed.push({ra,rx,rz,ry,pi});
  }
  for(let k=0;k<placed.length;k++){
   const {ra,rx,rz,ry,pi}=placed[k];
   const faceOcean=atan2(cos(ra),sin(ra));
   const sxL=rx-cos(faceOcean)*.92,szL=rz+sin(faceOcean)*.92;
   const sxR=rx+cos(faceOcean)*.92,szR=rz-sin(faceOcean)*.92;
   const y1=ground(o,o.x+sxL,o.z+szL),y2=ground(o,o.x+sxR,o.z+szR);
   const isFirst=k===0,isLast=k===placed.length-1;
   const torchSides=(isFirst&&isLast)?'both':isFirst?'left':isLast?'right':'none';
   const lRes=loungeKit.addLoungeRestSet(G,rx,ry-.03,rz,faceOcean,ri*4+pi,{dy1:y1-ry,dy2:y2-ry,torchSides});
   const swx=o.x+lRes.seatLocalX,swz=o.z+lRes.seatLocalZ;
   const swx2=o.x+lRes.seat2LocalX,swz2=o.z+lRes.seat2LocalZ;
   addCylSurf(o,o.x+rx,o.z+rz,.36,ry+.45,'wood',true,true);
   addOBBSurf(o,swx,swz,lRes.yaw,0,0,.38,.96,y1+.44,'wood',true,false);
   addOBBSurf(o,swx2,swz2,lRes.yaw2,0,0,.38,.96,y2+.44,'wood',true,false);
   const spotTorches=(lRes.torches||[]).map(tr=>{const item={fl:tr.fl,core:tr.core,x:o.x+tr.lx,y:tr.ly,z:o.z+tr.lz,ph:tr.ph};tikiTorches.push(item);o.torches.push(item);return item;});
   const gid=`${ikey(o)}:${ri}:${pi}`;
   const midX=o.x+lRes.midLocalX,midZ=o.z+lRes.midLocalZ;
   o.spots.push({type:'rest',id:'rest:'+gid+':L',groupId:gid,side:-1,name:'Beach Lounger',sub:`${o.name} · Relax overlooking the sea`,x:swx,z:swz,y:y1,yaw:lRes.yaw,midX,midZ,seaYaw:faceOcean,torches:spotTorches,r:2.6});
   o.spots.push({type:'rest',id:'rest:'+gid+':R',groupId:gid,side:1,name:'Beach Lounger',sub:`${o.name} · Relax overlooking the sea`,x:swx2,z:swz2,y:y2,yaw:lRes.yaw2,midX,midZ,seaYaw:faceOcean,torches:spotTorches,r:2.6});
  }
 }
 /* Batch ~100 static harbor building/pier meshes down to ~10 draw calls! */
 mergeStaticIslandMeshes(G);
 /* Populate dynamic coastal wildlife AFTER merging static geometry so skiffs, pelicans, crabs & fish stay intact! */
 wildlifeMgr.populateIsland(o,plazaG,pierLen);
 birdMgr.populateIsland(o,plazaG,pierLen);
 G.position.set(o.x,0,o.z);scene.add(G);
 isles.set(k,o);
 if(_firstIsleCb){const cb=_firstIsleCb;_firstIsleCb=null;cb();}}
function cleanupPartialIsle(o){
 if(o.g&&o.g.parent)o.g.parent.remove(o.g);
 if(o.lh){const i=lighthouses.indexOf(o.lh);if(i>=0)lighthouses.splice(i,1);}
 if(o.cf){const i=campfires.indexOf(o.cf);if(i>=0)campfires.splice(i,1);}
 if(o.torches)for(const tr of o.torches){const i=tikiTorches.indexOf(tr);if(i>=0)tikiTorches.splice(i,1);}
 if(o.npcs)npcMgr.removeList(o.npcs);
 if(o.wildlife)wildlifeMgr.removeIsland(o);
 if(o.birds)birdMgr.removeIsland(o);
 if(o.dr){const i=dockRings.indexOf(o.dr);if(i>=0)dockRings.splice(i,1);}
 if(o.chest){const i=chestGlints.indexOf(o.chest.glow);if(i>=0)chestGlints.splice(i,1);}
 if(o.buoys)for(const b of o.buoys){scene.remove(b.g);b.lm.dispose();const i=buoys.indexOf(b);if(i>=0)buoys.splice(i,1);}
 if(o.ramp){scene.remove(o.ramp.g);o.ramp.g.traverse(disposeIsleObj);const i=ramps.indexOf(o.ramp);if(i>=0)ramps.splice(i,1);}}
function buildAsync(k,o){
 if(isles.has(k)||buildingIsles.has(k)||failedIsles.has(k))return;
 buildingIsles.add(k);
 terrainWorker.buildIsland(o).then(data=>{
  try{finishBuild(k,o,data);}
  catch(err){
   console.error('[IslandBuild] Failed to finish island',k,err);
   cleanupPartialIsle(o);
   buildingIsles.delete(k);
   failedIsles.set(k,time+15);
  }
 }).catch(err=>{
  console.error('[TerrainWorker] Failed for island',k,err);
  buildingIsles.delete(k);
  failedIsles.set(k,time+15);
 });}
function disposeIsleObj(node){if(node.userData&&node.userData.own&&node.geometry)node.geometry.dispose();if(node.userData&&node.userData.ownMat)node.userData.ownMat.dispose();}
function stream(){
 const ci=floor(S.x/CELL),cj=floor(S.z/CELL);
 for(const[k,o]of isles)if(hypot(o.x-S.x,o.z-S.z)>1680){
  scene.remove(o.g);o.g.traverse(m=>{if(m.isInstancedMesh&&m.dispose)m.dispose();else disposeIsleObj(m);});
  if(o.lh){const i=lighthouses.indexOf(o.lh);if(i>=0)lighthouses.splice(i,1);}
  if(o.cf){const i=campfires.indexOf(o.cf);if(i>=0)campfires.splice(i,1);}
  if(o.torches)for(const tr of o.torches){const i=tikiTorches.indexOf(tr);if(i>=0)tikiTorches.splice(i,1);}
  if(o.npcs)npcMgr.removeList(o.npcs);
  if(o.wildlife)wildlifeMgr.removeIsland(o);
  if(o.birds)birdMgr.removeIsland(o);
  if(o.dr){const i=dockRings.indexOf(o.dr);if(i>=0)dockRings.splice(i,1);}
  if(o.chest){const i=chestGlints.indexOf(o.chest.glow);if(i>=0)chestGlints.splice(i,1);}
  if(o.buoys)for(const b of o.buoys){scene.remove(b.g);b.lm.dispose();const i=buoys.indexOf(b);if(i>=0)buoys.splice(i,1);}
  if(o.ramp){scene.remove(o.ramp.g);o.ramp.g.traverse(disposeIsleObj);const i=ramps.indexOf(o.ramp);if(i>=0)ramps.splice(i,1);}
  isles.delete(k);}
 if(buildingIsles.size>=(time<3?1:2))return;
 for(const[fk,ft]of failedIsles)if(time>ft)failedIsles.delete(fk);
 for(let i=ci-2;i<=ci+2;i++)for(let j=cj-2;j<=cj+2;j++){const k=i+','+j;if(isles.has(k)||buildingIsles.has(k)||failedIsles.has(k))continue;const o=spec(i,j);if(o&&hypot(o.x-S.x,o.z-S.z)<1380){buildAsync(k,o);return;}}}
/* starter channel buoys and guaranteed jump ramp */
addBuoy(-22,30,true,0);addBuoy(22,30,false,1.4);addRamp(-14,56,-.18,18,6.6,4.8);
const shore=(x,z)=>{let m=1e5;for(const o of near){const dx=x-o.x,dz=z-o.z;m=min(m,hypot(dx,dz)-edge(o,atan2(dz,dx)));}return m;};

/* physics-side water height, matching the vertex shader */
let time=0,waveStr=1,windStr=.35,windG=1,windHeel=0,blown=0;
function wave(x,z){const tw=U.uTsunami.value;if(waveStr<=.001&&tw.w<=.05)return 0;const sh=shore(x,z),s=clamp(sh/45,0,1),m=(.2+.8*s*s*(3-2*s))*waveStr;let px=x,pz=z,y=0;
 if(waveStr>.001)for(let n=0;n<4;n++){let dx=0,dz=0;y=0;for(const[a,b,k,A,om]of W){if(k>.75)continue;const f=k*(a*px+b*pz)-om*time,c=cos(f)*A*m;dx+=a*c;dz+=b*c;y+=sin(f)*A*m;}px=x-dx;pz=z-dz;}
 if(tw.w>.05){const ds=x*tw.x+z*tw.y-tw.z;y+=tw.w*(ds>0?exp(-(ds*ds)/175):exp(-(ds*ds)/1750))*clamp((sh+2)/20,0,1);}
 return y;}

const sandSurfaceY=(o,x,z)=>{
 const gy=ground(o,x,z);
 if(typeof ox!=='undefined'&&typeof DC!=='undefined'&&typeof DN!=='undefined'){
  const gi=Math.round((x-ox)/DC),gj=Math.round((z-oz)/DC);
  if(gi>=0&&gj>=0&&gi<DN&&gj<DN){
   const k=gj*DN+gi;
   if(dA[k]>.08)return max(gy,defB[k]+.12+defD[k]);
  }
 }
 return gy;};
const wildlifeMgr=createWildlifeManager({T,M,PM,lin,V3,pierWoodM,oakDarkM:propKit.oakDarkM,teakPropM:propKit.teakPropM,stoneM,ropeTex,ropeNormal,wave,edge,ground,sandSurfaceY,U,sandGrain:(...a)=>{if(typeof sandGrain==='function')sandGrain(...a);}});
/* beacon and gulls */
const bea=new T.Group();scene.add(bea);bea.position.set(-60,0,230);
const coreM=glow('#ff4d1c',5.2),ringM=glow('#ff4d1c',2.8),beamM=new T.MeshBasicMaterial({color:lin('#ff4d1c'),transparent:true,opacity:.28,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,fog:false});
const core=new T.Mesh(new T.IcosahedronGeometry(.8,2),coreM),ring=new T.Mesh(new T.TorusGeometry(2.4,.12,8,48),ringM),
beam=new T.Mesh(new T.CylinderGeometry(.5,1.4,90,20,1,true),beamM);
ring.rotation.x=PI/2;beam.position.y=45;beam.renderOrder=3;bea.add(core,ring,beam);
let goldBeacon=false;
function setBeaconGold(on){goldBeacon=!!on;const c=on?'#ffc830':'#ff4d1c';coreM.color.copy(lin(c)).multiplyScalar(on?6.2:5.2);ringM.color.copy(lin(c)).multiplyScalar(on?3.8:2.8);beamM.color.copy(lin(c));beamM.opacity=on?.38:.28;}
function newBeacon(){for(let i=0;i<30;i++){const a=random()*6.283,d=240+random()*300;bea.position.set(S.x+sin(a)*d,0,S.z+cos(a)*d);if(shore(bea.position.x,bea.position.z)>35)break;}setBeaconGold(false);}
const birdMgr=createBirdManager({T,M,lin,V3,scene,edge,sandSurfaceY,gullCry:()=>{if(typeof gullCry==='function')gullCry();},sandGrain:(...a)=>{if(typeof sandGrain==='function')sandGrain(...a);}});

/* spray particles */
const NP=2400,pp=new Float32Array(NP*3),pa=new Float32Array(NP),ps=new Float32Array(NP),pd=Array.from({length:NP},()=>({v:V3(0,0,0),l:0,m:1})),sg=new T.BufferGeometry();
for(const[n,a,s]of[['position',pp,3],['a',pa,1],['s',ps,1]])sg.setAttribute(n,new T.BufferAttribute(a,s));
const SM=new T.ShaderMaterial({uniforms:{c:{value:new T.Color()},H:{value:600}},transparent:true,depthWrite:false,
vertexShader:'attribute float a,s;uniform float H;varying float A;void main(){A=a;vec4 m=modelViewMatrix*vec4(position,1.);gl_PointSize=min(48.,s*H/-m.z);gl_Position=projectionMatrix*m;}',
fragmentShader:'uniform vec3 c;varying float A;void main(){float r=length(gl_PointCoord-.5);if(r>.5)discard;vec2 p=gl_PointCoord*5.+A*9.;float n=fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);float soft=(1.-smoothstep(.04,.5,r));gl_FragColor=vec4(c,A*soft*soft*(.78+.22*n));}'});
const pts=new T.Points(sg,SM);pts.renderOrder=4;pts.frustumCulled=false;scene.add(pts);
let pi=0;
function spray(x,y,z,vx,vy,vz,life,size){const i=pi++%NP,d=pd[i];pp[i*3]=x;pp[i*3+1]=y;pp[i*3+2]=z;d.v.set(vx,vy,vz);d.l=d.m=life;ps[i]=size;}
function splashCurtain(hit,noseDown,sternFirst,scale=1){
 const fx=sin(S.h),fz=cos(S.h),rx=fz,rz=-fx,hL=curBoat.halfLen||2.4,hB=curBoat.halfBeam||1.1;
 const k=clamp(hit/8,.45,1.7)*scale,nW=min(480,round(190*k));
 /* twin lateral chine wing sheets scaled to vessel size */
 for(let i=0;i<nW;i++){const s=i%2?1:-1,u=(random()*hL*2-hL*.92),spLat=(5.5+random()*9.5)*k,spUp=(3.2+random()*6.8)*k;
  const px=S.x+fx*u+rx*s*(hB+random()*.35),pz=S.z+fz*u+rz*s*(hB+random()*.35);
  spray(px,S.pw+.08,pz,S.vx*.55+rx*s*spLat+fx*(random()*2-1),spUp,S.vz*.55+rz*s*spLat+fz*(random()*2-1),.5+random()*.55,.1+random()*.19);}
 /* sunlit translucent droplet bead bursts (matching ref photo 5!) */
 const nD=min(140,round(75*k));
 if(typeof waterDrop==='function')for(let i=0;i<nD;i++){const s=i%2?1:-1,u=(random()*hL*1.7-hL*.45),spLat=(4+random()*9.5)*k;
  const px=S.x+fx*u+rx*s*(hB+random()*.28),pz=S.z+fz*u+rz*s*(hB+random()*.28);
  waterDrop(px,S.pw+.14,pz,S.vx*.5+rx*s*spLat+fx*(random()*2-1),(3.6+random()*7.5)*k,S.vz*.5+rz*s*spLat+fz*(random()*2-1),.55+random()*.45,.036+random()*.048,i%4===0?1:0,i%6===0);}
 /* bow-stuff wall or stern rooster-tail plume */
 const nP=min(190,round((noseDown||sternFirst?120:65)*k));
 for(let i=0;i<nP;i++){const s=random()*2-1;
  if(noseDown){const fwd=(4.5+random()*7)*k;spray(S.x+fx*(hL+random()*.6)+rx*s*(hB*.8),S.pw+.12,S.z+fz*(hL+random()*.6)+rz*s*(hB*.8),S.vx*.45+fx*fwd+rx*s*4.5,(4.5+random()*6.5)*k,S.vz*.45+fz*fwd+rz*s*4.5,.55+random()*.5,.12+random()*.2);}
  else{const bck=-(2.5+random()*5.5)*k;spray(S.x-fx*(hL+random()*.7)+rx*s*hB,S.pw+.1,S.z-fz*(hL+random()*.7)+rz*s*hB,S.vx*.45+fx*bck+rx*s*3.5,(3.5+random()*6)*k,S.vz*.45+fz*bck+rz*s*3.5,.5+random()*.55,.11+random()*.18);}}
 /* fine lingering mist cloud */
 const nM=min(160,round(75*k));
 for(let i=0;i<nM;i++){const a=random()*6.283,rr=1+random()*3.2;spray(S.x+cos(a)*rr,S.pw+.4+random()*.8,S.z+sin(a)*rr,S.vx*.35+cos(a)*2.2,1.2+random()*2.6,S.vz*.35+sin(a)*2.2,1.1+random()*.85,.2+random()*.28);}}
function burst(n){splashCurtain(max(4,n/12),false,false,.75);}

/* audio */
let AC,MG,o1,o2,ef,eg,wf,wg,wnf,wng,bf,bg,nb,muted=false,gullT=12,scrapeCool=0;
function audio(){
 if(AC){AC.resume();return;}const C=window.AudioContext||window.webkitAudioContext;if(!C)return;AC=new C();
 MG=AC.createGain();MG.gain.value=muted?0:.6;MG.connect(AC.destination);
 nb=AC.createBuffer(1,AC.sampleRate*2,AC.sampleRate);const d=nb.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=random()*2-1;
 const n=AC.createBufferSource();n.buffer=nb;n.loop=true;wf=AC.createBiquadFilter();wg=AC.createGain();wg.gain.value=0;n.connect(wf);wf.connect(wg);wg.connect(MG);n.start();
 const wn=AC.createBufferSource();wn.buffer=nb;wn.loop=true;wnf=AC.createBiquadFilter();wnf.type='bandpass';wnf.frequency.value=320;wnf.Q.value=1.2;wng=AC.createGain();wng.gain.value=0;wn.connect(wnf);wnf.connect(wng);wng.connect(MG);wn.start();
 const bn=AC.createBufferSource();bn.buffer=nb;bn.loop=true;bf=AC.createBiquadFilter();bf.type='bandpass';bf.frequency.value=900;bf.Q.value=1.6;bg=AC.createGain();bg.gain.value=0;bn.connect(bf);bf.connect(bg);bg.connect(MG);bn.start();
 ef=AC.createBiquadFilter();eg=AC.createGain();eg.gain.value=0;ef.connect(eg);eg.connect(MG);
 o1=AC.createOscillator();o1.type='sawtooth';o2=AC.createOscillator();o2.type='square';for(const o of[o1,o2]){o.connect(ef);o.start();}}
function tone(f,t0,d,g,f2){const o=AC.createOscillator(),a=AC.createGain(),n=AC.currentTime+t0;o.frequency.setValueAtTime(f,n);if(f2)o.frequency.exponentialRampToValueAtTime(f2,n+d);a.gain.setValueAtTime(g,n);a.gain.exponentialRampToValueAtTime(.001,n+d);o.connect(a);a.connect(MG);o.start(n);o.stop(n+d);}
function chime(cm=1){if(AC){const shift=min(7,max(0,cm-1));[0,4,7,12].forEach((s,i)=>tone(660*2**((s+shift)/12),i*.09,.7,.18));}}
function gullCry(){if(!AC||muted)return;const n=AC.currentTime,o=AC.createOscillator(),a=AC.createGain();o.type='triangle';o.frequency.setValueAtTime(1650+random()*350,n);o.frequency.exponentialRampToValueAtTime(1080+random()*180,n+.42);a.gain.setValueAtTime(.001,n);a.gain.linearRampToValueAtTime(.035,n+.08);a.gain.exponentialRampToValueAtTime(.001,n+.46);o.connect(a);a.connect(MG);o.start(n);o.stop(n+.5);}
function scrape(){if(!AC||muted||scrapeCool>0)return;scrapeCool=.6;const s=AC.createBufferSource(),f=AC.createBiquadFilter(),a=AC.createGain(),n=AC.currentTime;s.buffer=nb;f.type='lowpass';f.frequency.value=520;a.gain.setValueAtTime(.14,n);a.gain.exponentialRampToValueAtTime(.001,n+.28);s.connect(f);f.connect(a);a.connect(MG);s.start(n,random());s.stop(n+.32);}
function thud(k){if(!AC)return;k=clamp(k,.15,1);tone(110,0,.35,.6*k,35);const s=AC.createBufferSource(),f=AC.createBiquadFilter(),a=AC.createGain(),n=AC.currentTime;s.buffer=nb;f.frequency.value=1400;a.gain.setValueAtTime(.7*k,n);a.gain.exponentialRampToValueAtTime(.001,n+.5);s.connect(f);f.connect(a);a.connect(MG);s.start(n,random());s.stop(n+.55);}
function splashSound(hit,flat){
 if(!AC||muted)return;const k=clamp(hit/10,.2,1.2),n=AC.currentTime;
 /* deep fiberglass hull boom */
 tone(92+flat*30,0,.38+k*.18,.52*k,26);
 /* crisp surface slap crack (louder when flat) */
 const c=AC.createBufferSource(),cf=AC.createBiquadFilter(),ca=AC.createGain();
 c.buffer=nb;cf.type='bandpass';cf.frequency.value=1650;cf.Q.value=.9;
 ca.gain.setValueAtTime((.28+.48*flat)*k,n);ca.gain.exponentialRampToValueAtTime(.001,n+.18+.12*flat);
 c.connect(cf);cf.connect(ca);ca.connect(MG);c.start(n,random());c.stop(n+.35);
 /* sustained cascading whitewater wash */
 const w=AC.createBufferSource(),wf2=AC.createBiquadFilter(),wa2=AC.createGain(),wd=.85+k*.65;
 w.buffer=nb;wf2.type='lowpass';wf2.frequency.setValueAtTime(1350+k*700,n);wf2.frequency.exponentialRampToValueAtTime(340,n+wd);
 wa2.gain.setValueAtTime(.01,n);wa2.gain.linearRampToValueAtTime(.36*k,n+.08);wa2.gain.exponentialRampToValueAtTime(.001,n+wd);
 w.connect(wf2);wf2.connect(wa2);wa2.connect(MG);w.start(n,random());w.stop(n+wd+.05);}
function bikeBellSound(){
 if(!AC||muted)return;
 for(const t0 of[0,.16]){
  tone(2380,t0,.38,.11,2360);
  tone(4790,t0,.26,.055,4750);
  tone(7120,t0,.14,.025,7080);}}
function bikeFreewheelClick(){
 if(!AC||muted)return;
 const t=AC.currentTime,o=AC.createOscillator(),a=AC.createGain();
 o.type='triangle';o.frequency.setValueAtTime(1950+random()*300,t);o.frequency.exponentialRampToValueAtTime(680,t+.016);
 a.gain.setValueAtTime(.026,t);a.gain.exponentialRampToValueAtTime(.0005,t+.018);
 o.connect(a);a.connect(MG);o.start(t);o.stop(t+.022);}
function removeActiveBike(){
 if(bike.rig&&bike.rig.root&&bike.rig.root.parent)bike.rig.root.parent.remove(bike.rig.root);
 bike.active=false;bike.riding=false;bike.rig=null;bike.isle=null;bike.speed=0;bike.steer=0;bike.vy=0;bike.air=false;bike.airT=0;bike.landDip=0;bike.mountState='none';bike.mountT=0;}
function spawnAndRideBike(bikeId,spot){
 if(!onFoot||!footIsle)return;
 const def=BIKE_DEFS.find(b=>b.id===bikeId)||BIKE_DEFS[0];
 removeActiveBike();
 const rig=bikeKit.createBicycleRig(def,false);
 scene.add(rig.root);
 const o=footIsle;
 const sx=spot&&spot.spawnX!==undefined?spot.spawnX:footPos.x+sin(footYaw)*1.2;
 const sz=spot&&spot.spawnZ!==undefined?spot.spawnZ:footPos.z+cos(footYaw)*1.2;
 const syaw=spot&&spot.spawnYaw!==undefined?spot.spawnYaw:footYaw;
 const sy=footGround(o,sx,sz);
 Object.assign(bike,{
  active:true,riding:true,isle:o,rig,def,
  x:sx,z:sz,y:sy,yaw:syaw,pitch:0,roll:.18,steer:0,speed:0,
  vy:0,air:false,airT:0,landDip:0,lastDryX:sx,lastDryY:sy,lastDryZ:sz,
  crankAng:.58,wheelAng:0,stopBlend:1,standClimb:0,brakeAmt:0,skidAmt:0,pedalEff:0,
  rTrkX:sx,rTrkZ:sz,fTrkX:sx,fTrkZ:sz,trkInit:false,coastTick:0,footPlanted:false,
  mountState:'none',mountT:0
 });
 rig.kickstand.rotation.x=-1.35;
 rig.root.position.set(sx,sy,sz);rig.root.rotation.set(0,syaw,.18,'YXZ');
 footPos.set(sx,sy,sz);footYaw=syaw;footCamYaw=syaw;footVx=footVz=footVy=0;footAir=false;jump.state='none';
 if(rest.state!=='none'){rest.state='none';rest.spot=null;}
 closeShop();bikeBellSound();
 toast(`Riding ${def.n}! [WASD] Pedal/Steer · [Shift] Sprint · [Space] Skid Brake · [B] Bell · [E] Park`);}
function mountParkedBike(){
 if(!onFoot||!bike.active||bike.riding||!bike.rig)return;
 closeShop();ropeTied=false;ropeMesh.visible=false;bowKnot.visible=false;
 bike.riding=true;bike.speed=0;bike.steer=0;bike.vy=0;bike.air=false;bike.airT=0;bike.landDip=0;
 bike.stopBlend=1;bike.standClimb=0;bike.brakeAmt=0;bike.skidAmt=0;bike.footPlanted=false;
 bike.lastDryX=bike.x;bike.lastDryY=bike.y;bike.lastDryZ=bike.z;
 bike.mountState='mounting';bike.mountT=0;
 bike.mStartX=footPos.x;bike.mStartY=footPos.y;bike.mStartZ=footPos.z;bike.mStartYaw=footYaw;
 footPos.set(bike.x,bike.y,bike.z);footYaw=bike.yaw;footVx=footVz=footVy=0;footAir=false;jump.state='none';}
function finishBikeDismount(quiet=false){
 bike.riding=false;bike.mountState='none';bike.mountT=0;
 bike.speed=0;bike.steer*=.35;bike.roll=.11;bike.vy=0;bike.air=false;bike.airT=0;bike.landDip=0;
 if(bike.rig){
  bike.rig.kickstand.rotation.x=0;
  bike.rig.root.position.set(bike.x,bike.y,bike.z);
  bike.rig.root.rotation.set(bike.pitch,bike.yaw,bike.roll,'YXZ');
 }
 const lfX=cos(bike.yaw),lfZ=-sin(bike.yaw);
 const dx=bike.x+lfX*.58,dz=bike.z+lfZ*.58;
 footPos.set(dx,footIsle?footGround(footIsle,dx,dz):bike.y,dz);
 if(footIsle)resolveCols(footIsle,footPos,.35);
 footYaw=bike.yaw;footVx=footVz=footVy=0;
 walker.position.copy(footPos);walker.rotation.set(0,footYaw,0);
 if(men[0]&&men[0].isGLB&&men[0].g)men[0].g.position.set(0,0,0);
 if(footCamMode===1)setCapFirstPersonHidden(true);
 if(!quiet){footstepSound('sand',.85,false);toast(`${bike.def.n} parked · Walk up & press [E] to ride again`);}}
function dismountBike(quiet=false){
 if(!bike.riding)return;
 if(!quiet&&!bike.air&&bike.mountState==='none'&&abs(bike.speed)<3.5){
  bike.mountState='dismounting';bike.mountT=0;
  bike.speed=0;bike.steer*=.35;bike.stopBlend=1;bike.standClimb=0;bike.brakeAmt=0;bike.skidAmt=0;
  return;}
 finishBikeDismount(quiet);}
function sipSound(){
 if(!AC||muted||!nb)return;
 const t=AC.currentTime;
 tone(2420,0,.09,.045,2180);tone(3120,.05,.08,.032,2940);
 const s=AC.createBufferSource(),f=AC.createBiquadFilter(),a=AC.createGain();
 s.buffer=nb;f.type='bandpass';f.frequency.setValueAtTime(1100,t+.08);f.frequency.exponentialRampToValueAtTime(1950,t+.42);f.Q.value=2.4;
 a.gain.setValueAtTime(.001,t+.08);a.gain.linearRampToValueAtTime(.055,t+.16);a.gain.exponentialRampToValueAtTime(.001,t+.48);
 s.connect(f);f.connect(a);a.connect(MG);s.start(t,random());s.stop(t+.52);}
function equipDrink(def){
 if(heldDrink&&heldDrink.mesh&&heldDrink.mesh.parent)heldDrink.mesh.parent.remove(heldDrink.mesh);
 const mesh=loungeKit.createDrinkMesh(def.id);
 drinkAnchor.clear();drinkAnchor.add(mesh);drinkAnchor.visible=true;
 heldDrink={id:def.id,name:def.n,sips:def.sips,maxSips:def.sips,mesh};
 drinkT=def.dur;drinkBoostMul=def.spdMul;drinkJumpAdd=def.id==='mango'?.45:0;
 if(def.boostAdd)boost=min(100,boost+def.boostAdd);
 sipCooldown=0.4;}
function equipPartnerDrink(def){
 if(partnerDrink&&partnerDrink.mesh&&partnerDrink.mesh.parent)partnerDrink.mesh.parent.remove(partnerDrink.mesh);
 const mesh=loungeKit.createDrinkMesh(def.id);
 partnerDrinkAnchor.clear();partnerDrinkAnchor.add(mesh);partnerDrinkAnchor.visible=true;
 partnerDrink={id:def.id,name:def.n,mesh};}
function clearPartnerDrink(){
 partnerDrink=null;partnerSipT=0;partnerDrinkAnchor.clear();partnerDrinkAnchor.visible=false;}
function triggerSip(){
 const withHer=rest.state==='lounging'&&helper.active&&helper.state==='lounging';
 if(!heldDrink&&withHer&&partnerDrink){equipDrink(CAFE_DRINKS[0]);}
 if(!heldDrink||sipT>0||sipCooldown>0||capBoard.state!=='none'||ropeTied||crashFallT>0)return false;
 sipT=1.95;sipCooldown=2.4;heldDrink.sips--;
 boost=min(100,boost+18);
 if(withHer&&partnerDrink){
  partnerSipT=2.05;cheersT=2.1;partnerAutoSipT=9.5;
  sipSound();if(AC&&!muted){tone(2680,.14,.11,.055,2460);tone(3360,.19,.1,.042,3120);}
  toast(heldDrink.sips>0?`Cheers! Enjoying ${heldDrink.name} together (${heldDrink.sips} left)`:`Cheers! Finished ${heldDrink.name} by the sea`);
 }else{
  sipSound();
  if(heldDrink.sips>0)toast(`Sipping ${heldDrink.name} (${heldDrink.sips} left)`);
  else toast(`Finished ${heldDrink.name}! Feeling refreshed`);}
 return true;}
function toggleChillMusic(force){
 audio();
 const next=force!==undefined?!!force:!loungeAmb.musicEnabled;
 loungeAmb.setMusicEnabled(next,AC,MG);
 if(next){
  if(radIdx>0&&rState!=='off'){radioPausedForChill=true;stopStream();rState='off';syncRadio();}
  toast('Acoustic Chill Music: ON · Gentle sunset guitar');
 }else{
  if(radioPausedForChill){radioPausedForChill=false;if(radIdx>0&&started&&!paused&&!document.hidden)connectStream(false);}
  toast('Acoustic Chill Music: OFF');
 }
 return next;}
function setCapFirstPersonHidden(hide){
 const m=men[0];
 if(m&&m.isGLB&&m.g){
  let matchedHead=false;
  m.g.traverse(o=>{
   if(!o.isMesh)return;
   const nm=(o.name||'')+' '+((o.material&&o.material.name)||'');
   if(/head|hair|hat|cap|eye|teeth|glasses|beard|mustache|face|brow|lash|helmet/i.test(nm)){
    if(hide){if(o.userData._fpPre===undefined)o.userData._fpPre=o.visible;o.visible=false;matchedHead=true;}
    else if(o.userData._fpPre!==undefined){o.visible=o.userData._fpPre;delete o.userData._fpPre;}
   }
  });
  /* If single-mesh custom GLB had no separate head mesh, toggle whole model cleanly only when hide requested */
  if(!matchedHead){
   if(hide){if(m.g.userData._fpPre===undefined)m.g.userData._fpPre=m.g.visible;m.g.visible=false;}
   else if(m.g.userData._fpPre!==undefined){m.g.visible=m.g.userData._fpPre;delete m.g.userData._fpPre;}
  }
 }else if(procWalker){
  if(hide){if(procWalker.userData._fpPre===undefined)procWalker.userData._fpPre=procWalker.visible;procWalker.visible=false;}
  else if(procWalker.userData._fpPre!==undefined){procWalker.visible=procWalker.userData._fpPre;delete procWalker.userData._fpPre;}
 }
 if(cam){cam.near=hide?.08:.3;cam.updateProjectionMatrix();}}
function toggleRestCamMode(){
 if(rest.state==='none')return;
 rest.camMode=rest.camMode==='eye'?'orbit':'eye';
 if(rest.camMode==='eye'){rest.eyeYaw=0;rest.eyePitch=.13;setCapFirstPersonHidden(true);toast('Camera: First-Person Eye View · Drag to look around');}
 else{setCapFirstPersonHidden(false);camLagInit=false;toast('Camera: Center-Orbit View · Drag to rotate around chair');}}
function toggleFootCamMode(){
 if(!onFoot)return;
 if(rest.state!=='none'){toggleRestCamMode();return;}
 footCamMode=(footCamMode+1)%3;
 if(footCamMode===1){
  footCamYaw=footYaw;footEyePitch=.04;
  setCapFirstPersonHidden(true);
  toast('Camera: First-Person Eye View (Walking / Running)');
 }else{
  setCapFirstPersonHidden(false);camLagInit=false;
  toast(footCamMode===2?'Camera: Wide Follow View':'Camera: Third-Person Follow');
 }}
function isSeatTaken(sp,ignoreWho=''){
 if(!sp)return false;
 if(ignoreWho!=='player'&&rest.state!=='none'&&rest.spot===sp)return true;
 if(ignoreWho!=='helper'&&helper.active&&(helper.state==='walkToLounge'||helper.state==='loungeEnter'||helper.state==='lounging')&&helper.loungeTarget===sp)return true;
 if(mpNet.isActive()){
  for(const p of mpNet.getPeers().values()){
   if(!p.validOut)continue;
   const q=p.out;
   if((q.flags&FLAG_REST)!==0&&hypot(q.px-sp.x,q.pz-sp.z)<.88)return true;
  }
 }
 return false;}
function findNearestFreeSeat(o,x,z,maxR=16,preferGroup=null,ignoreWho=''){
 if(!o||!o.spots)return null;
 let best=null,bestScore=1e9;
 for(const sp of o.spots){
  if(sp.type!=='rest'||isSeatTaken(sp,ignoreWho))continue;
  const d=hypot(sp.x-x,sp.z-z);
  if(d>maxR)continue;
  const sc=d-(preferGroup&&sp.groupId===preferGroup?4.5:0);
  if(sc<bestScore){bestScore=sc;best=sp;}
 }
 return best;}
function startRest(spot){
 if(!onFoot||!spot||rest.state!=='none'||ropeTied||capBoard.state!=='none'||crashFallT>0)return;
 let targetSeat=spot;
 if(isSeatTaken(targetSeat,'player')){
  targetSeat=findNearestFreeSeat(footIsle,spot.x,spot.z,14,spot.groupId,'player');
  if(!targetSeat){toast('All nearby beach loungers are occupied!');return;}
 }
 closeShop();if(boatAuto){boatAuto=null;resetPassengerSeat();}
 rest.state='enter';rest.spot=targetSeat;rest.t=0;rest.stepFlag=0;rest.autoSipT=6.5;rest.camMode=(footCamMode===1?'eye':'orbit');rest.camOrbit=.42;rest.camPitch=.10;rest.eyeYaw=0;rest.eyePitch=.13;setCapFirstPersonHidden(rest.camMode==='eye');
 rest.startX=footPos.x;rest.startZ=footPos.z;rest.startY=footPos.y;rest.startYaw=footYaw;
 footVx=footVz=footVy=0;footAir=false;jump.state='none';
 if(AC)tone(392,0,.18,.08,523);
 const partnerHere=helper.active&&(helper.state==='walkToLounge'||helper.state==='loungeEnter'||helper.state==='lounging');
 toast(partnerHere?'Relaxing together by the sea · [E/F] Cheers & Sip · [T] Sun / Moon':heldDrink?`Relaxing · [H] Call Partner · [E/F] Sip ${heldDrink.name} · [T] Sun/Moon`:'Relaxing by the sea · [H] Call Partner · [T] Sun / Moon · [WASD] Stand');}
function exitRest(){
 if(rest.state==='none'||rest.state==='exit')return;
 rest.state='exit';rest.t=0;rest.stepFlag=0;cheersT=0;rest.camMode='orbit';setCapFirstPersonHidden(footCamMode===1);
 if(helper.active&&(helper.state==='lounging'||helper.state==='loungeEnter')){
  helper.state='loungeExit';helper.loungeT=0;clearPartnerDrink();
 }else if(helper.active&&helper.state==='walkToLounge'){
  helper.loungeTarget=null;helper.state='return';
 }
 if(AC)tone(440,0,.12,.06,520);}
function _beginPartnerDisembark(o,tgtX,tgtZ,nextGoal){
 if(boatAuto){boatAuto=null;resetPassengerSeat();}
 helper.summonPending=false;helper.isPushing=false;helper.nextGoal=nextGoal;
 const bfx=sin(S.h),bfz=cos(S.h),brx=bfz,brz=-bfx;
 const pPortX=S.x+brx*1.76-bfx*1.55,pPortZ=S.z+brz*1.76-bfz*1.55;
 const pStbdX=S.x-brx*1.76-bfx*1.55,pStbdZ=S.z-brz*1.76-bfz*1.55;
 const gPort=footGround(o,pPortX,pPortZ),gStbd=footGround(o,pStbdX,pStbdZ);
 const scorePort=gPort-hypot(pPortX-tgtX,pPortZ-tgtZ)*.05;
 const scoreStbd=gStbd-hypot(pStbdX-tgtX,pStbdZ-tgtZ)*.05;
 helper.exitSide=scoreStbd>scorePort?-1:1;
 helper.exitT=0;helper.exitStep=0;
 helper.vx=helper.vz=0;helper.walkPh=0;helper.walkW=0;helper.pushW=0;helper.footLift=0;helper.stepDist=0;helper.lastRoleToast='';
 helper.stuckT=0;helper.detourT=0;helper.detourSign=1;helper.lastProgX=S.x;helper.lastProgZ=S.z;
 const m=men[1];
 if(m.isGLB&&m.standBones&&m.seatedQuats&&m.seatedRawPos){
  if(m.mcActs)for(const k in m.mcActs)m.mcActs[k].setEffectiveWeight(0);
  if(m.tHipsRestLocal&&m.bones.hips)m.bones.hips.position.copy(m.tHipsRestLocal);
  m.standBones.forEach((b,i)=>b.quaternion.copy(m.seatedQuats[i]));
  m.bones.raw.position.copy(m.seatedRawPos);
  m.g.position.set(0,0,0);m.g.rotation.set(0,0,0);
  helperWalker.add(m.g);procHelper.visible=false;helperWalker.visible=true;
 }else{procMen[1].g.visible=false;procHelper.visible=true;helperWalker.visible=true;}
 boat.updateMatrixWorld();
 poseHelperDisembark(0,o);
 helper.active=true;helper.state='exit';}
function sendPartnerToShop(quiet=false){
 if(!onFoot||!footIsle||crashFallT>0||capBoard.state!=='none')return;
 const o=footIsle;
 const cafe=o.spots&&(o.spots.find(s=>s.type==='cafe')||o.spots.find(s=>s.type==='shop'));
 if(!cafe)return;
 const hx=cafe.x+sin(cafe.yaw)*2.15-cos(cafe.yaw)*1.35;
 const hz=cafe.z+cos(cafe.yaw)*2.15+sin(cafe.yaw)*1.35;
 helper.shopTarget={x:hx,z:hz,yaw:cafe.yaw+PI-.25,name:cafe.name};
 helper.loungeTarget=null;
 if(!helper.active){
  _beginPartnerDisembark(o,hx,hz,'walkToShop');
 }else if(helper.state==='exit'){
  helper.nextGoal='walkToShop';
 }else if(helper.state==='lounging'||helper.state==='loungeEnter'){
  helper.nextGoal='walkToShop';helper.state='loungeExit';helper.loungeT=0;helper.lStep=0;
 }else if(helper.state==='board'){
  helper.nextGoal='walkToShop';helper.exitT=max(0,1-helper.exitT);helper.state='exit';
 }else{
  helper.nextGoal='walkToShop';helper.state='walkToShop';helper.stuckT=0;helper.detourT=0;
 }
 if(!quiet)toast(`Michelle is heading to ${cafe.name} to chill with a drink`);}
function callPartnerToRest(){
 /* CALL PARTNER ANYTIME: relaxes with you at a beach chair, OR follows & explores with you anywhere on the island! */
 if(!onFoot||!footIsle||crashFallT>0||capBoard.state!=='none')return;
 const o=footIsle;partnerAutoT=-1;
 const refRest=rest.spot||findNearestFreeSeat(o,footPos.x,footPos.z,10.5,null,'helper');
 if(refRest){
  if(helper.active&&helper.state==='lounging'){
   if(!triggerSip())toast('Michelle is relaxing right beside you! [T] Sun / Sunset / Moon');
   return;}
  if(helper.active&&(helper.state==='walkToLounge'||helper.state==='loungeEnter')){
   toast('Michelle is already on her way to a free chair!');return;}
  const freeSeat=findNearestFreeSeat(o,refRest.x,refRest.z,16,refRest.groupId,'helper');
  if(!freeSeat){toast('No empty loungers nearby right now!');return;}
  helper.loungeTarget=freeSeat;helper.loungeT=0;helper.lStep=0;helper.shopTarget=null;
  if(!helper.active)_beginPartnerDisembark(o,freeSeat.x,freeSeat.z,'walkToLounge');
  else if(helper.state==='exit'){helper.nextGoal='walkToLounge';}
  else if(helper.state==='board'){helper.nextGoal='walkToLounge';helper.exitT=max(0,1-helper.exitT);helper.state='exit';}
  else{helper.nextGoal='walkToLounge';helper.state='walkToLounge';helper.stuckT=0;helper.detourT=0;}
  whistleSound();
  toast('♪ Called Michelle over — she’s heading to a free chair with drinks!');
  return;
 }
 if(helper.active&&helper.state==='follow'){
  sendPartnerToShop(false);
  return;}
 helper.loungeTarget=null;helper.shopTarget=null;
 if(!helper.active){
  _beginPartnerDisembark(o,footPos.x,footPos.z,'follow');
 }else if(helper.state==='exit'){
  helper.nextGoal='follow';
 }else if(helper.state==='lounging'||helper.state==='loungeEnter'){
  helper.nextGoal='follow';helper.state='loungeExit';helper.loungeT=0;helper.lStep=0;clearPartnerDrink();
 }else if(helper.state==='board'){
  helper.nextGoal='follow';helper.exitT=max(0,1-helper.exitT);helper.state='exit';
 }else{
  helper.nextGoal='follow';helper.state='follow';helper.stuckT=0;helper.detourT=0;
 }
 whistleSound();
 toast('♪ Called Michelle! She’s coming to walk with you');}
/* IK one arm from its rest pose, then turn the hand so fingers follow F and the palm faces N */
function _reach(m,side,target,pole,F,N,curl,rootObj=walker){
 const L=side==='left',b=m.bones,arm=L?b.armL:b.armR,fore=L?b.foreL:b.foreR,hand=L?b.handL:b.handR;
 if(!arm||!fore||!hand||!m.standBones)return;
 for(const o of[arm,fore,hand]){const i=m.standBones.indexOf(o);if(i>=0)o.quaternion.copy(m.standQuats[i]);}
 rootObj.updateMatrixWorld(true);_ikArm(arm,fore,hand,target,pole);
 let md,ix,pk;hand.traverse(o=>{const k=_bn(o.name);if(/middle1$/.test(k))md=o;else if(/index1$/.test(k))ix=o;else if(/pinky1$/.test(k))pk=o;});
 if(md&&ix&&pk){
  _aimBone(hand,md,F);
  const along=md.getWorldPosition(V3(0,0,0)).sub(hand.getWorldPosition(V3(0,0,0))).normalize();
  const n=along.cross(pk.getWorldPosition(V3(0,0,0)).sub(ix.getWorldPosition(V3(0,0,0))));
  if(L)n.negate();
  n.addScaledVector(F,-n.dot(F)).normalize();
  const want=N.clone().addScaledVector(F,-N.dot(F)).normalize();
  const twist=new T.Quaternion().setFromAxisAngle(F,Math.atan2(F.dot(n.clone().cross(want)),n.dot(want)));
  const pq=hand.parent.getWorldQuaternion(new T.Quaternion());
  hand.quaternion.premultiply(pq.clone().invert().multiply(twist).multiply(pq));}
 for(const[fi,fw]of m.fingerIdx||[]){const o=m.standBones[fi];
  if(_bn(o.name).startsWith(side))o.quaternion.copy(m.standQuats[fi]).multiply(new T.Quaternion().setFromAxisAngle(V3(1,0,0),curl*fw));}
 rootObj.updateMatrixWorld(true);}
/* relaxed hand on the lounger armrest, blended in as character sits */
function _armRest(m,side,sit,rootObj=walker,yaw=footYaw){
 const k=side==='left'?1:-1,hand=k>0?m.bones.handL:m.bones.handR;
 if(!hand||sit<=0)return;
 const fw=V3(sin(yaw),0,cos(yaw)),lf=V3(cos(yaw),0,-sin(yaw));
 const target=hand.getWorldPosition(V3(0,0,0)).lerp(rootObj.localToWorld(V3(.34*k,.6,-.1)),sit);
 _reach(m,side,target,lf.multiplyScalar(.7*k).addScaledVector(fw,-.5).add(V3(0,-.5,0)),fw,V3(0,-1,0),.22,rootObj);}
function _drinkSipPose(m,drink,anchor,rootObj,yaw,sit,s,mouthLocal){
 const b=m.bones,id=drink.id,coco=id==='coconut',hasStraw=id!=='coldbrew';
 const up=V3(0,1,0),fw=V3(sin(yaw),0,cos(yaw)),lf=V3(cos(yaw),0,-sin(yaw));
 const F=fw.clone().addScaledVector(lf,.16).normalize();
 const N=lf.clone().multiplyScalar(.74).addScaledVector(up,.68).normalize();
 const grip=F.clone().multiplyScalar(.068).addScaledVector(N,coco?.102:.052);
 /* Keep straw drinks (coconut, mango, espresso) naturally UPRIGHT (~8-16 deg tilt) so straw meets LIPS, NEVER throat! */
 const tilt=hasStraw?-(.13+.14*sit)*s:-(.44+.20*sit)*s;
 anchor.rotation.set(tilt,yaw,0,'YXZ');
 const q=anchor.quaternion,mid=V3(0,.02,0).applyQuaternion(q);
 rootObj.updateMatrixWorld(true);
 /* Natural carry: relaxed beside hip standing, held comfortably forward/right over lap while lounging */
 const target=b.armR.getWorldPosition(V3(0,0,0))
  .addScaledVector(fw,.22+.12*sit)
  .addScaledVector(up,-.30+.17*sit)
  .addScaledVector(lf,-.05*sit);
 const hi=m.standBones.indexOf(b.hd);
 if(hi>=0&&s>0){
  const stand=m.standParentInv[hi].clone().invert().multiply(m.standQuats[hi]);
  const hq=b.hd.getWorldQuaternion(new T.Quaternion()).multiply(stand.invert());
  /* Accurate mouth/lips position in head-bone space (well above throat/collarbone!) */
  const mouth=b.hd.getWorldPosition(V3(0,0,0)).add(mouthLocal.clone().applyQuaternion(hq));
  const tipLocal=coco?V3(0,.286,-.038):hasStraw?V3(0,.224,-.030):V3(0,.080,-.044);
  const tip=tipLocal.applyQuaternion(q);
  target.lerp(mouth.sub(tip).add(mid).sub(grip),s);
 }
 _reach(m,'right',target,lf.clone().multiplyScalar(-.62).addScaledVector(up,-.75).addScaledVector(fw,-.18),F,N,.34,rootObj);
 b.handR.getWorldPosition(anchor.position).add(grip).sub(mid);}
/* 2-bone analytical leg IK + realistic flat/ankling foot alignment for bicycle pedaling & one-foot ground resting! */
function _ikLeg(m,side,target,kneePole,footFwd,footPitch=0,rootObj=walker){
 const L=side==='left',b=m.bones,up=L?b.upL:b.upR,lo=L?b.loL:b.loR,ft=L?b.ftL:b.ftR,toe=L?b.toeL:b.toeR;
 if(!up||!lo||!ft||!m.standBones)return;
 for(const o of[up,lo,ft]){const i=m.standBones.indexOf(o);if(i>=0)o.quaternion.copy(m.standQuats[i]);}
 rootObj.updateMatrixWorld(true);
 _ikArm(up,lo,ft,target,kneePole);
 if(toe){
  const upV=V3(0,1,0);
  const fAim=footFwd.clone().normalize().addScaledVector(upV,sin(footPitch)).normalize();
  _aimBone(ft,toe,fAim);
 }
 rootObj.updateMatrixWorld(true);}
/* Scratch vectors for zero-GC bicycle IK & ballistic physics */
const _bkTmp=V3(0,0,0),_bkArcW=V3(0,0,0),_bkStandR=V3(0,0,0),_bkRightTgt=V3(0,0,0),_bkHandL=V3(0,0,0),_bkHandR=V3(0,0,0);
/* Complete real-life cyclist biomechanics (saddle seating, pedaling, standing climb, coasting, braking, 1-foot rest & leg-swing mount/dismount!) */
function poseRiderOnBike(dt){
 const m=men[0],rig=bike.rig;
 if(!rig)return;
 const sb=bike.stopBlend, sc=bike.standClimb, brk=bike.brakeAmt;
 const isMnt=bike.mountState==='mounting', isDsm=bike.mountState==='dismounting';
 const mU=isMnt?clamp(bike.mountT,0,1):isDsm?(1-clamp(bike.mountT,0,1)):1;
 const seatU=_sm(.28,.92,mU), legSwingU=_sm(.18,.88,mU), handU=_sm(.06,.72,mU), ksU=_sm(0,.50,mU);
 const ca=bike.crankAng, spdF=clamp(bike.speed/8,0,1);
 const rigQ=rig.root.quaternion;
 const bFwd=V3(0,0,1).applyQuaternion(rigQ).normalize();
 const bUp=V3(0,1,0).applyQuaternion(rigQ).normalize();
 const bLeft=V3(1,0,0).applyQuaternion(rigQ).normalize();

 rig.kickstand.rotation.x=-1.35*ksU;
 walker.position.set(bike.x,bike.y-bike.landDip*.45,bike.z);
 walker.rotation.set(bike.pitch,bike.yaw,bike.roll,'YXZ');
 walker.updateMatrixWorld(true);
 rig.root.updateMatrixWorld(true);

 if(m.isGLB&&m.standBones&&m.standParentInv){
  if(m.mcActs)for(const k in m.mcActs)m.mcActs[k].setEffectiveWeight(0);
  if(m.tHipsRestLocal&&m.bones.hips)m.bones.hips.position.copy(m.tHipsRestLocal);
  m.bones.raw.position.copy(m.standRawPos);
  m.standBones.forEach((bn,i)=>bn.quaternion.copy(m.standQuats[i]));
  const b=m.bones;

  const baseLean=(bike.def.leanStyle||.22)+sc*.16-brk*.06;
  const airLean=bike.air?clamp(-bike.vy*.03,-.12,.14):0;
  const torsoFwd=(baseLean*(1-sb*.76)+.06*sb+airLean)*(.22+.78*seatU);
  const hipRock=sin(ca)*(.032*spdF+.045*sc)*(1-sb)*seatU;
  const hipYaw=sin(ca)*.035*spdF*(1-sb)*seatU + bike.steer*.08*(1-sb)*seatU;
  const breath=sin(time*1.85)*.015;
  const restLook=sb*sin(time*.42)*.38;
  const steerLook=bike.steer*.48*(1-sb)+restLook;

  _wbRot(m,b.hips,torsoFwd*.45,hipYaw,hipRock-sb*.06*seatU);
  if(b.sp0&&b.sp1&&b.sp2){
   _wbRot(m,b.sp0,torsoFwd*.28+breath*.4,0,-hipRock*.4);
   _wbRot(m,b.sp1,torsoFwd*.34+breath*.5,0,-hipRock*.4);
   _wbRot(m,b.sp2,torsoFwd*.38+breath*.6,0,-hipRock*.3);
  }else if(b.sp)_wbRot(m,b.sp,torsoFwd+breath,0,-hipRock*.7);
  if(b.neck)_wbRot(m,b.neck,-torsoFwd*.55,steerLook*.42,0);
  if(b.hd)_wbRot(m,b.hd,-torsoFwd*.45,steerLook*.58,0);

  m.g.position.set(0,0,0);walker.updateMatrixWorld(true);
  if(b.upL&&b.upR){
   const hipMid=b.upL.getWorldPosition(V3(0,0,0)).add(b.upR.getWorldPosition(V3(0,0,0))).multiplyScalar(.5);
   walker.worldToLocal(hipMid);
   /* Sit-bones anchored squarely on padded rear leather saddle (SADDLE_Z=-0.25, rear pad center -0.29) */
   const seatHipY=BIKE_GEO.SADDLE_Y+.038 + sc*.075 - sb*.035 - bike.landDip*.55;
   const seatHipZ=BIKE_GEO.SADDLE_Z-.025 + sc*.045 - brk*.03 + sb*.04;
   const seatHipX=sb*.045;
   const standHipX=.52, standHipY=.88, standHipZ=BIKE_GEO.SADDLE_Z-.04;
   const targetHipX=standHipX+(seatHipX-standHipX)*seatU;
   const targetHipY=standHipY+(seatHipY-standHipY)*seatU + (mU<1?sin(seatU*PI)*.065:0);
   const targetHipZ=standHipZ+(seatHipZ-standHipZ)*seatU;
   m.g.position.set(targetHipX-hipMid.x,targetHipY-hipMid.y,targetHipZ-hipMid.z);
   walker.updateMatrixWorld(true);
  }

  const pedRW=rig.pedalR.getWorldPosition(V3(0,0,0)).addScaledVector(bUp,(m.soleH||.105)-.025);
  const pedLW=rig.pedalL.getWorldPosition(V3(0,0,0)).addScaledVector(bUp,(m.soleH||.105)-.025);

  const lfX=cos(bike.yaw),lfZ=-sin(bike.yaw);
  const gndOff=mU<1?(.52-.16*seatU):.36;
  const gndFootX=bike.x+lfX*gndOff+sin(bike.yaw)*.04;
  const gndFootZ=bike.z+lfZ*gndOff+cos(bike.yaw)*.04;
  const gndY=footIsle?max(footGround(footIsle,gndFootX,gndFootZ),wave(gndFootX,gndFootZ)-.35):bike.y;
  const gndTarget=V3(gndFootX,gndY+(m.soleH||.105),gndFootZ);
  const leftBlend=bike.air?0:max(sb,1-seatU);
  const stepArc=sin(leftBlend*PI)*.09*(mU<1?.45:1);
  const leftTarget=pedLW.clone().lerp(gndTarget,leftBlend);
  leftTarget.y+=stepArc;

  /* Right leg swings in a clean high arc over the rear saddle when mounting/dismounting! */
  if(mU<1){
   const rFootX=bike.x+lfX*.34-sin(bike.yaw)*.08;
   const rFootZ=bike.z+lfZ*.34-cos(bike.yaw)*.08;
   const rGndY=footIsle?max(footGround(footIsle,rFootX,rFootZ),wave(rFootX,rFootZ)-.35):bike.y;
   _bkStandR.set(rFootX,rGndY+(m.soleH||.105),rFootZ);
   _bkArcW.set(.04,BIKE_GEO.SADDLE_Y+.30,BIKE_GEO.SADDLE_Z-.24);
   rig.root.localToWorld(_bkArcW);
   const t=legSwingU,it=1-t;
   _bkRightTgt.set(
    it*it*_bkStandR.x+2*it*t*_bkArcW.x+t*t*pedRW.x,
    it*it*_bkStandR.y+2*it*t*_bkArcW.y+t*t*pedRW.y,
    it*it*_bkStandR.z+2*it*t*_bkArcW.z+t*t*pedRW.z
   );
  }else{_bkRightTgt.copy(pedRW);}

  const ankleR=sin(ca)*.14*(1-sb)*seatU;
  const ankleL=(sin(ca+PI)*.14)*(1-sb)*seatU;
  const kneePoleR=bFwd.clone().addScaledVector(bLeft,-.14+(1-legSwingU)*.32).addScaledVector(bUp,.15+.20*(1-legSwingU)).normalize();
  const kneePoleL=bFwd.clone().addScaledVector(bLeft,.18+.22*leftBlend).addScaledVector(bUp,.15).normalize();

  _ikLeg(m,'right',_bkRightTgt,kneePoleR,bFwd,ankleR);
  _ikLeg(m,'left',leftTarget,kneePoleL,bFwd,ankleL);

  const gLW=rig.gripL.getWorldPosition(V3(0,0,0));
  const gRW=rig.gripR.getWorldPosition(V3(0,0,0));
  if(mU<1){
   _bkHandL.set(.62,.92,.02);rig.root.localToWorld(_bkHandL);_bkHandL.lerp(gLW,handU);
   _bkHandR.set(.26,.94,.06);rig.root.localToWorld(_bkHandR);_bkHandR.lerp(gRW,handU);
  }else{_bkHandL.copy(gLW);_bkHandR.copy(gRW);}
  const palmDown=bUp.clone().negate().addScaledVector(bFwd,.22).normalize();
  const elbowL=bLeft.clone().multiplyScalar(.45).addScaledVector(bUp,-.75).addScaledVector(bFwd,-.45);
  const elbowR=bLeft.clone().multiplyScalar(-.45).addScaledVector(bUp,-.75).addScaledVector(bFwd,-.45);
  _reach(m,'left',_bkHandL,elbowL,bFwd,palmDown,.65,walker);
  _reach(m,'right',_bkHandR,elbowR,bFwd,palmDown,.65,walker);
 }else if(procWalker.visible){
  const u=procWalker.userData;
  procWalker.position.set((1-seatU)*.52+sb*.04,.16-sb*.06-bike.landDip*.5,-.27+sb*.04);
  procWalker.rotation.x=.26*(1-sb*.7)*seatU;
  u.legR.rotation.x=(-.65+sin(ca)*.42*(1-sb))*seatU-sin(legSwingU*PI)*.55;
  u.legL.rotation.x=(-.65+sin(ca+PI)*.42)*(1-sb)*seatU-.15*sb;
  u.armL.rotation.x=-.85*handU;u.armR.rotation.x=-.85*handU;
 }}
/* Complete real-life bicycle dynamics + ballistic gravity/airtime + sand tire-track interaction! */
function stepBike(dt,o){
 if(!bike.active||!bike.rig)return;
 const rig=bike.rig,def=bike.def;
 if(bike.bellCd>0)bike.bellCd=max(0,bike.bellCd-dt);
 if(rig.hlLens){const nt=U.night.value,dsk=max(0,.35-U.sun.value.y);rig.hlLens.visible=(nt>.2||dsk>.08);}
 if(!bike.riding){
  rig.root.position.set(bike.x,bike.y,bike.z);
  rig.root.rotation.set(bike.pitch,bike.yaw,bike.roll,'YXZ');
  return;}

 /* Smooth leg-swing mount / dismount choreography (kickstand fold + bike tilt + right leg over saddle) */
 if(bike.mountState==='mounting'||bike.mountState==='dismounting'){
  const dur=bike.mountState==='mounting'?.52:.48;
  bike.mountT=min(1,bike.mountT+dt/dur);
  const mU=bike.mountState==='mounting'?bike.mountT:(1-bike.mountT);
  bike.stopBlend=1;bike.standClimb=0;bike.brakeAmt=0;bike.skidAmt=0;bike.speed=0;
  bike.roll=.11+.085*sin(mU*PI*.5);
  rig.root.position.set(bike.x,bike.y,bike.z);
  rig.root.rotation.set(bike.pitch,bike.yaw,bike.roll,'YXZ');
  rig.root.updateMatrixWorld(true);
  footPos.set(bike.x,bike.y,bike.z);footYaw=bike.yaw;walkSpd=0;
  if(AC&&!muted){eg.gain.setTargetAtTime(0,AC.currentTime,.12);wg.gain.setTargetAtTime(.015,AC.currentTime,.18);}
  poseRiderOnBike(dt);
  stepHelper(dt,o,0,0,0,0,false);
  if(bike.mountT>=1){
   if(bike.mountState==='mounting'){
    bike.mountState='none';bike.mountT=0;rig.kickstand.rotation.x=-1.35;
    bikeBellSound();toast(`Mounted ${def.n} · [W] Pedal · [B] Bell · [E] Park`);
   }else{
    finishBikeDismount(false);
   }
  }
  return;}

 const pedalIn=(K.up?1:0), brakeIn=(K.dn?1:0), skidIn=!!K.sp, sprintIn=!!K.sh;
 const steerIn=(K.lf?1:0)-(K.rt?1:0);
 const wYNow=wave(bike.x,bike.z), gYNow=footGround(o,bike.x,bike.z);
 const wdNow=max(0,wYNow-gYNow);
 const surf=footSurfType(o,bike.x,bike.z,wdNow);
 const onSand=(surf==='sand'||surf==='wetSand');

 const fx0=sin(bike.yaw),fz0=cos(bike.yaw);
 const hF=footGround(o,bike.x+fx0*BIKE_GEO.FRONT_Z,bike.z+fz0*BIKE_GEO.FRONT_Z);
 const hR=footGround(o,bike.x+fx0*BIKE_GEO.REAR_Z,bike.z+fz0*BIKE_GEO.REAR_Z);
 const wheelCliff=abs(hF-hR)>.60;
 const slope=wheelCliff?clamp(-bike.pitch,-.45,.45):clamp((hF-hR)/BIKE_GEO.WB,-.45,.45);
 const surfMul=surf==='wood'||surf==='stone'?1.06:surf==='wetSand'?.95:onSand?def.sandDrag:surf==='water'?.68:.90;
 const topSpd=def.maxSpd*(sprintIn?1.24:1.0)*surfMul*(drinkT>0?drinkBoostMul:1);
 const gravForce=-9.8*sin(slope)*0.95;

 bike.brakeAmt=(!bike.air&&(brakeIn||skidIn)&&bike.speed>.3)?1:0;
 bike.skidAmt=(!bike.air&&skidIn&&bike.speed>2.2)?1:0;
 if(!bike.air){
  if(pedalIn&&!skidIn){
   const drive=def.accel*(sprintIn?1.32:1.0)*surfMul*clamp(1-bike.speed/(topSpd+.5),.18,1);
   bike.speed=min(topSpd+2.2,bike.speed+(drive+gravForce)*dt);
  }else if(brakeIn||skidIn){
   const decel=skidIn?10.5:7.8;
   bike.speed=max(0,bike.speed-(decel-gravForce*.4)*dt);
   if(!skidIn&&brakeIn&&bike.speed<.05){bike.speed=-1.2;}
  }else{
   const rollDrag=(onSand?1.35:surf==='water'?2.8:.48)+bike.speed*.045;
   bike.speed+=gravForce*dt;
   if(bike.speed>0)bike.speed=max(0,bike.speed-rollDrag*dt);
   else bike.speed=min(0,bike.speed+3.8*dt);
  }
  if(abs(bike.speed)<.03&&!pedalIn&&!brakeIn)bike.speed=0;
 }else{
  bike.speed*=max(0,1-.14*dt);
 }

 const maxSteer=clamp(.52-abs(bike.speed)*.024,.18,.52);
 const tgtSteer=steerIn*maxSteer*(bike.air?.25:1);
 bike.steer+=(tgtSteer-bike.steer)*min(1,dt*(steerIn?7.5:9.5));
 const yawRate=bike.air?0:(bike.speed/BIKE_GEO.WB)*Math.tan(bike.steer);
 bike.yaw+=yawRate*dt;

 const fx=sin(bike.yaw),fz=cos(bike.yaw);
 const nx=bike.x+fx*bike.speed*dt,nz=bike.z+fz*bike.speed*dt;
 const nextG=footGround(o,nx,nz),nextWD=max(0,wave(nx,nz)-nextG);
 if(bike.air||nextWD<.45||bike.y>wave(nx,nz)+.15||abs(bike.speed)>1.8){
  bike.x=nx;bike.z=nz;
 }else{bike.speed*=.25;}
 _bkTmp.set(bike.x,bike.y,bike.z);
 resolveCols(o,_bkTmp,.56);resolveBoatCol(_bkTmp,.60);wildlifeMgr.resolveSkiffCols(_bkTmp,.58);
 if(hypot(_bkTmp.x-bike.x,_bkTmp.z-bike.z)>.06){bike.speed*=.45;bike.x=_bkTmp.x;bike.z=_bkTmp.z;}

 const hF2=footGround(o,bike.x+fx*BIKE_GEO.FRONT_Z,bike.z+fz*BIKE_GEO.FRONT_Z);
 const hR2=footGround(o,bike.x+fx*BIKE_GEO.REAR_Z,bike.z+fz*BIKE_GEO.REAR_Z);
 const hMid=footGround(o,bike.x,bike.z);
 const wY2=wave(bike.x,bike.z),wd2=max(0,wY2-hMid);
 const onEdge=abs(hF2-hR2)>.60;
 const supY=onEdge?hMid:(hF2+hR2)*.5;

 /* Ballistic gravity, pier/cliff drop-off launch, landing suspension dip & deep-water splash recovery! */
 if(!bike.air&&bike.y-supY>.22){
  bike.air=true;bike.airT=0;
  bike.vy=clamp(-sin(bike.pitch)*bike.speed,-.8,4.2);
 }
 if(bike.air){
  bike.airT+=dt;
  bike.vy-=14.2*dt;
  bike.y+=bike.vy*dt;
  const airPitch=clamp(-bike.vy*.075,-.34,.36);
  bike.pitch+=(airPitch-bike.pitch)*min(1,dt*5.5);
  if(wd2>.38&&bike.y<=wY2-.16){
   const spX=bike.x,spZ=bike.z,spYaw=bike.yaw,spVel=hypot(bike.speed,bike.vy),spSpd=bike.speed,spVy=bike.vy;
   spawnWaterEntrySplash(spX,wY2,spZ,spYaw,max(3.0,spVel),false);
   addWaterRipple(spX,spZ,1.55);
   splashSound(min(12,max(4,spVel*1.4)),.45);
   bike.x=bike.lastDryX;bike.z=bike.lastDryZ;bike.y=footGround(o,bike.lastDryX,bike.lastDryZ);
   bike.pitch=0;bike.roll=.11;bike.vy=0;bike.air=false;bike.airT=0;bike.landDip=0;bike.trkInit=false;
   finishBikeDismount(true);
   footPos.set(spX,max(footGround(o,spX,spZ),wY2-1.08),spZ);
   footYaw=spYaw;
   footVx=sin(spYaw)*clamp(spSpd*.45,.4,3.0);footVz=cos(spYaw)*clamp(spSpd*.45,.4,3.0);
   footVy=min(0,spVy*.25);footAir=false;jump.state='none';
   walker.position.copy(footPos);walker.rotation.set(0,footYaw,0);
   toast('Splash! Bike recovered to shore — swim back up!');
   return;
  }
  const landSup=onEdge?hMid:(hF2+hR2)*.5;
  if(bike.airT>.06&&bike.y<=landSup&&bike.vy<=0&&wd2<=.38){
   const impact=clamp(-bike.vy/8.5,.15,1);
   bike.y=landSup;bike.air=false;bike.airT=0;bike.vy=0;
   bike.landDip=.10*impact;bike.trkInit=false;
   bike.speed*=1-.08*impact;
   thud(impact*.65);
   if(onSand&&typeof sandGrain==='function'){
    const syL=sandSurfaceY(o,bike.x,bike.z);
    for(let k=0;k<round(8*impact);k++)sandGrain(bike.x+(random()-.5)*.35,syL+.04,bike.z+(random()-.5)*.35,(random()-.5)*1.8,.6+random()*1.1,(random()-.5)*1.8,syL-.02,.028+random()*.022);
   }
  }
 }else{
  bike.y=max(supY,wY2-.28);
  const tgtPitch=onEdge?(hF2<hR2?.18:-.18):clamp(-atan2(hF2-hR2,BIKE_GEO.WB),-.52,.52);
  bike.pitch+=(tgtPitch-bike.pitch)*min(1,dt*10);
  if(wd2<.08&&!onEdge&&hMid>wY2+.05){
   bike.lastDryX=bike.x;bike.lastDryY=bike.y;bike.lastDryZ=bike.z;
  }
 }
 bike.landDip+=(0-bike.landDip)*min(1,dt*11);

 const isStopped=!bike.air&&abs(bike.speed)<.65&&!pedalIn;
 const prevSB=bike.stopBlend;
 bike.stopBlend+=((isStopped?1:0)-bike.stopBlend)*min(1,dt*(isStopped?5.5:9.0));
 if(prevSB<.65&&bike.stopBlend>=.65&&onSand&&typeof stampFootprint==='function'){
  stampFootprint(o,bike.x+cos(bike.yaw)*.36,bike.z-sin(bike.yaw)*.36,bike.yaw,-1,1.1,1);
 }

 const wantClimb=(!bike.air&&pedalIn&&bike.speed>1.8&&(sprintIn||slope>.12))?1:0;
 bike.standClimb+=(wantClimb-bike.standClimb)*min(1,dt*4.5);

 const turnRoll=clamp(-bike.speed*yawRate*.11,-.42,.42);
 const climbRock=sin(bike.crankAng)*.065*bike.standClimb;
 const restLean=.195*bike.stopBlend;
 const skidWobble=(bike.skidAmt&&onSand)?sin(time*17)*.055*bike.skidAmt:0;
 const tgtRoll=bike.air?0:(turnRoll*(1-bike.stopBlend)+climbRock*(1-bike.stopBlend)+restLean+skidWobble);
 bike.roll+=(tgtRoll-bike.roll)*min(1,dt*(bike.air?3.5:8.5));

 const dWheel=(bike.speed/BIKE_GEO.WHEEL_R)*dt;
 bike.wheelAng+=dWheel*(bike.air?.25:1);
 rig.frontWheel.rotation.x=bike.wheelAng;
 if(!bike.skidAmt)rig.rearWheel.rotation.x=bike.wheelAng;
 rig.steerGrp.rotation.y=bike.steer;

 if(!bike.air&&pedalIn&&bike.speed>.1){
  const cadence=max(2.6,bike.speed*1.32);
  bike.crankAng=(bike.crankAng+cadence*dt)%(PI*2);
 }else if(bike.stopBlend>.35){
  const tgtCA=.58;
  const diff=atan2(sin(tgtCA-bike.crankAng),cos(tgtCA-bike.crankAng));
  bike.crankAng=(bike.crankAng+diff*min(1,dt*5.5)+PI*2)%(PI*2);
 }else if(bike.speed>.6){
  const lvl=PI*.5;
  const diff=atan2(sin(lvl-bike.crankAng),cos(lvl-bike.crankAng));
  bike.crankAng=(bike.crankAng+diff*min(1,dt*3.2)+PI*2)%(PI*2);
  if(!bike.air){
   bike.coastTick-=dt*clamp(bike.speed*1.6,4,16);
   if(bike.coastTick<=0){bike.coastTick=1;bikeFreewheelClick();}
  }
 }
 rig.crankGrp.rotation.x=bike.crankAng;
 rig.pedalL.rotation.x=-bike.crankAng;
 rig.pedalR.rotation.x=-bike.crankAng;

 rig.root.position.set(bike.x,bike.y-bike.landDip*.45,bike.z);
 rig.root.rotation.set(bike.pitch,bike.yaw,bike.roll,'YXZ');
 rig.root.updateMatrixWorld(true);

 footPos.set(bike.x,bike.y,bike.z);
 footYaw=bike.yaw;walkSpd=abs(bike.speed);
 if(!drag&&abs(bike.speed)>.4&&(performance.now()-camDragAt>5500)){
  footCamYaw+=atan2(sin(bike.yaw-footCamYaw),cos(bike.yaw-footCamYaw))*min(1,dt*3.8);
 }

 /* Real curved front & rear tire tracks + 3D deformable sand furrows + kicked sand grains (grounded only!) */
 if(!bike.air){
  const rX=bike.x+fx*BIKE_GEO.REAR_Z, rZ=bike.z+fz*BIKE_GEO.REAR_Z;
  const fX=bike.x+fx*BIKE_GEO.FRONT_Z, fZ=bike.z+fz*BIKE_GEO.FRONT_Z;
  if(!bike.trkInit){bike.rTrkX=rX;bike.rTrkZ=rZ;bike.fTrkX=fX;bike.fTrkZ=fZ;bike.trkInit=true;}
  const stampWheel=(wx,wz,prevX,prevZ,isRear)=>{
   const dist=hypot(wx-prevX,wz-prevZ);
   if(dist>3.5)return[wx,wz];
   if(dist<.20)return[prevX,prevZ];
   const wyW=wave(wx,wz), gyW=footGround(o,wx,wz), wdW=max(0,wyW-gyW);
   const stW=footSurfType(o,wx,wz,wdW);
   if(stW==='sand'||stW==='wetSand'){
    const segYaw=atan2(wx-prevX,wz-prevZ);
    const isWet=stW==='wetSand';
    const tW=def.tireW*(isRear&&bike.skidAmt?4.2:3.0);
    const style=(isRear&&bike.skidAmt)?2:(def.knobby?1:0);
    const eps=.25,gX=(footGround(o,wx+eps,wz)-footGround(o,wx-eps,wz))/(2*eps),gZ=(footGround(o,wx,wz+eps)-footGround(o,wx,wz-eps))/(2*eps);
    const syW=sandSurfaceY(o,wx,wz);
    tireTracks.stamp((wx+prevX)*.5,syW,(wz+prevZ)*.5,segYaw,tW,dist*1.32,isWet,style,-gX,1,-gZ);
    const furrowD=(isWet?.024:.038)*(isRear&&bike.skidAmt?1.75:1.0)*(def.knobby?1.25:1.0);
    press(wx,wz,segYaw,def.knobby?.14:.09,.18,furrowD,false);
    if(isRear&&abs(bike.speed)>1.4&&typeof sandGrain==='function'){
     const cnt=bike.skidAmt?9:min(5,round(abs(bike.speed)*.55));
     for(let k=0;k<cnt;k++){
      const spraySpd=abs(bike.speed)*(.28+random()*.28);
      sandGrain(wx+(random()-.5)*.08,syW+.04,wz+(random()-.5)*.08,-fx*spraySpd+(random()-.5)*.8,.55+random()*(.65+bike.skidAmt*.8),-fz*spraySpd+(random()-.5)*.8,syW-.02,.024+random()*.020);
     }
    }
   }else if(stW==='water'&&wdW>.03&&abs(bike.speed)>1.0){
    if(typeof addWaterRipple==='function')addWaterRipple(wx,wz,.65+min(.6,abs(bike.speed)*.08));
    if(isRear&&typeof spawnWaterEntrySplash==='function'&&random()<.45)spawnWaterEntrySplash(wx,wyW,wz,bike.yaw,min(2.8,abs(bike.speed)*.35),false);
   }
   return[wx,wz];
  };
  [bike.rTrkX,bike.rTrkZ]=stampWheel(rX,rZ,bike.rTrkX,bike.rTrkZ,true);
  [bike.fTrkX,bike.fTrkZ]=stampWheel(fX,fZ,bike.fTrkX,bike.fTrkZ,false);
 }

 if(AC&&!muted){
  const rollG=bike.air?0:clamp(abs(bike.speed)/9,0,1)*(bike.skidAmt?.18:(onSand?.075:.032));
  eg.gain.setTargetAtTime(0,AC.currentTime,.12);
  wg.gain.setTargetAtTime(.02+rollG,AC.currentTime,.08);
  wng.gain.setTargetAtTime(.025+clamp(abs(bike.speed)/14,0,.09),AC.currentTime,.12);
 }

 poseRiderOnBike(dt);
 stepHelper(dt,o,0,0,0,0,false);
}
function syncPartnerDrinkTransform(){
 if(!partnerDrink||!onFoot||!helper.active){partnerDrinkAnchor.visible=false;return;}
 const m=men[1],hy=helper.yaw;
 partnerDrinkAnchor.visible=true;
 if(m.isGLB&&m.bones&&m.bones.handR&&m.bones.armR&&m.bones.foreR&&m.standBones){
  const sit=helper.state==='lounging'?1:helper.state==='loungeEnter'?_sm(0,1,helper.loungeT):helper.state==='loungeExit'?1-_sm(0,1,helper.loungeT):0;
  const s=partnerSipT>0?_sm(0,1,min(1,sin(clamp((2.05-partnerSipT)/2.05,0,1)*PI)*1.5)):0;
  _drinkSipPose(m,partnerDrink,partnerDrinkAnchor,helperWalker,hy,sit,s,V3(0,.095,.134));
 }else{
  const fwX=sin(hy),fwZ=cos(hy),lfX=cos(hy),lfZ=-sin(hy);
  const s=partnerSipT>0?sin(clamp((2.05-partnerSipT)/2.05,0,1)*PI):0;
  partnerDrinkAnchor.position.set(helper.pos.x-lfX*(.20-s*.14)+fwX*.24,helper.pos.y+.72+s*.28,helper.pos.z-lfZ*(.20-s*.14)+fwZ*.24);
  partnerDrinkAnchor.rotation.set(-s*.18,hy,0);}}
function syncHeldDrinkTransform(){
 if(!heldDrink||!onFoot){drinkAnchor.visible=false;return;}
 const m=men[0];
 drinkAnchor.visible=true;
 if(m.isGLB&&m.bones&&m.bones.handR&&m.bones.armR&&m.bones.foreR&&m.standBones){
  if(ropeTied){drinkAnchor.visible=false;return;}
  const sit=rest.state==='none'?0:rest.state==='enter'?_sm(0,1,rest.t):rest.state==='exit'?1-_sm(0,1,rest.t):1;
  const s=sipT>0?_sm(0,1,min(1,sin(clamp((1.95-sipT)/1.95,0,1)*PI)*1.5)):0;
  _drinkSipPose(m,heldDrink,drinkAnchor,walker,footYaw,sit,s,V3(0,.104,.144));
 }else{
  const fwX=sin(footYaw),fwZ=cos(footYaw),lfX=cos(footYaw),lfZ=-sin(footYaw);
  const sipRaise=sipT>0?sin(clamp((1.95-sipT)/1.95,0,1)*PI):0;
  drinkAnchor.position.set(
   footPos.x-lfX*(.24-sipRaise*.18)+fwX*(.28+sipRaise*.04),
   footPos.y+1.06+sipRaise*.42,
   footPos.z-lfZ*(.24-sipRaise*.18)+fwZ*(.28+sipRaise*.04)
  );
  drinkAnchor.rotation.set(-sipRaise*.18,footYaw,0);
 }}
function footstepSound(surf,intensity=1,isLand=false){
 if(!AC||muted||!nb)return;
 const t=AC.currentTime,v=clamp(intensity,.45,1.45)*(isLand?1.35:1),jit=.9+random()*.22;
 if(surf==='water'){
  /* shallow wading slosh + airy splash */
  const s=AC.createBufferSource(),f=AC.createBiquadFilter(),a=AC.createGain(),d=.15+random()*.07+(isLand?.08:0);
  s.buffer=nb;f.type='bandpass';f.frequency.setValueAtTime(1450*jit,t);f.frequency.exponentialRampToValueAtTime(520*jit,t+d);f.Q.value=.9;
  a.gain.setValueAtTime(.001,t);a.gain.linearRampToValueAtTime(.16*v,t+.016);a.gain.exponentialRampToValueAtTime(.001,t+d);
  s.connect(f);f.connect(a);a.connect(MG);s.start(t,random());s.stop(t+d+.02);
  tone(260*jit,0,.09,.045*v,120*jit);
 }else if(surf==='wood'){
  /* hollow boardwalk / pier plank thump + dry sole click */
  const o=AC.createOscillator(),og=AC.createGain();o.type='triangle';
  o.frequency.setValueAtTime((132+random()*26)*jit,t);o.frequency.exponentialRampToValueAtTime(54,t+.085);
  og.gain.setValueAtTime(.15*v,t);og.gain.exponentialRampToValueAtTime(.001,t+.095);
  o.connect(og);og.connect(MG);o.start(t);o.stop(t+.1);
  const s=AC.createBufferSource(),f=AC.createBiquadFilter(),a=AC.createGain();
  s.buffer=nb;f.type='bandpass';f.frequency.value=1080*jit;f.Q.value=1.8;
  a.gain.setValueAtTime(.085*v,t);a.gain.exponentialRampToValueAtTime(.001,t+.055);
  s.connect(f);f.connect(a);a.connect(MG);s.start(t,random());s.stop(t+.07);
 }else if(surf==='stone'){
  /* solid stone plaza / terrace sole tap */
  const s=AC.createBufferSource(),f=AC.createBiquadFilter(),a=AC.createGain();
  s.buffer=nb;f.type='bandpass';f.frequency.value=1680*jit;f.Q.value=1.5;
  a.gain.setValueAtTime(.11*v,t);a.gain.exponentialRampToValueAtTime(.001,t+.048);
  s.connect(f);f.connect(a);a.connect(MG);s.start(t,random());s.stop(t+.06);
  tone(175*jit,0,.045,.06*v,72);
 }else if(surf==='wetSand'){
  /* firm damp shore sand crunch + subtle heel thump */
  const s=AC.createBufferSource(),f=AC.createBiquadFilter(),a=AC.createGain(),d=.095+(isLand?.04:0);
  s.buffer=nb;f.type='bandpass';f.frequency.setValueAtTime(1250*jit,t);f.frequency.exponentialRampToValueAtTime(680*jit,t+d);f.Q.value=1.1;
  a.gain.setValueAtTime(.001,t);a.gain.linearRampToValueAtTime(.11*v,t+.012);a.gain.exponentialRampToValueAtTime(.001,t+d);
  s.connect(f);f.connect(a);a.connect(MG);s.start(t,random());s.stop(t+d+.02);
  tone(105*jit,0,.06,.05*v,52);
 }else if(surf==='grass'){
  /* soft inland turf / brush step */
  const s=AC.createBufferSource(),f=AC.createBiquadFilter(),a=AC.createGain(),d=.11+(isLand?.04:0);
  s.buffer=nb;f.type='lowpass';f.frequency.value=950*jit;
  a.gain.setValueAtTime(.001,t);a.gain.linearRampToValueAtTime(.095*v,t+.014);a.gain.exponentialRampToValueAtTime(.001,t+d);
  s.connect(f);f.connect(a);a.connect(MG);s.start(t,random());s.stop(t+d+.02);
  tone(92*jit,0,.055,.045*v,48);
 }else{
  /* dry soft beach sand granular shush */
  const s=AC.createBufferSource(),f=AC.createBiquadFilter(),a=AC.createGain(),d=.125+random()*.03+(isLand?.05:0);
  s.buffer=nb;f.type='bandpass';f.frequency.setValueAtTime(2150*jit,t);f.frequency.exponentialRampToValueAtTime(1150*jit,t+d);f.Q.value=.85;
  a.gain.setValueAtTime(.001,t);a.gain.linearRampToValueAtTime(.1*v,t+.02);a.gain.exponentialRampToValueAtTime(.001,t+d);
  s.connect(f);f.connect(a);a.connect(MG);s.start(t,random());s.stop(t+d+.02);
  tone(86*jit,0,.05,.035*v,44);}}

/* live Chennai FM + English radio streams (HTML5 Audio — no CORS required) */
const STATIONS=[
 {f:'OFF',c:'Off',n:'Radio Off',s:'Sea & wind only',u:[],g:''},
 {f:'98.3',c:'98.3',n:'Radio Mirchi',s:'Chennai · Tamil Hits',u:['https://listen.openstream.co/4543/audio'],g:'ch'},
 {f:'93.5',c:'93.5',n:'Suryan FM',s:'Chennai · Mass Tamil',u:['https://listen.openstream.co/6714/audio','http://radios.crabdance.com:8002/3'],g:'ch'},
 {f:'106.4',c:'106.4',n:'Hello FM',s:'Chennai · Super Hits',u:['https://listen.openstream.co/4428/audio'],g:'ch'},
 {f:'92.7',c:'92.7',n:'Big FM',s:'Chennai · Tamil Mix',u:['https://stream.zeno.fm/r2gn1pgm4qruv','http://radios.crabdance.com:8002/4'],g:'ch'},
 {f:'91.1',c:'91.1',n:'Radio City',s:'Chennai · Kollywood',u:['https://listen.openstream.co/4426/audio','http://radios.crabdance.com:8002/5'],g:'ch'},
 {f:'104.8',c:'104.8',n:'Chennai Live',s:'Chennai · Talk & Music',u:['http://c2.radioboss.fm:8332/stream'],g:'ch'},
 {f:'90s',c:'90s',n:'90s Tamil Hits',s:'Chennai · Retro Melodies',u:['https://stream.zeno.fm/tqnws2eafwzuv.aac','https://stream.zeno.fm/k9e5pmbktp8uv'],g:'ch'},
 {f:'CAP',c:'Cap',n:'Capital FM',s:'UK · #1 Hit Music',u:['https://media-ssl.musicradio.com/CapitalUK'],g:'en'},
 {f:'DNC',c:'Dance',n:'Capital Dance',s:'UK · Dance & EDM',u:['https://icecast.thisisdax.com/CapitalDanceMP3'],g:'en'},
 {f:'H80s',c:'80s',n:'Heart 80s',s:'UK · 80s Classics',u:['https://media-ssl.musicradio.com/Heart80sMP3'],g:'en'},
 {f:'H90s',c:'90s',n:'Heart 90s',s:'UK · 90s Throwbacks',u:['https://media-ssl.musicradio.com/Heart90sMP3'],g:'en'},
 {f:'SMTH',c:'Smooth',n:'Smooth Radio',s:'UK · Relaxing Pop',u:['https://media-ssl.musicradio.com/SmoothUKMP3'],g:'en'},
 {f:'KEXP',c:'KEXP',n:'KEXP 90.3',s:'Seattle · Indie & Alt',u:['https://kexp.streamguys1.com/kexp160.aac'],g:'en'},
 {f:'SOMA',c:'Soma',n:'SomaFM Groove',s:'SF · Chill Ocean Beats',u:['https://ice4.somafm.com/groovesalad-128-mp3'],g:'en'},
 {f:'BBC',c:'BBC',n:'BBC World',s:'UK · World Service',u:['https://stream.live.vc.bbcmedia.co.uk/bbc_world_service'],g:'en'}
];
let radIdx=1,radVol=.55,radTab='ch',rOpen=false,rUrlIdx=0,rState='off',rTimer=0,rSeq=0;
const rAudio=new Audio();rAudio.preload='none';rAudio.playsInline=true;
function radioStatic(){
 if(!AC||muted)return;const t=AC.currentTime,s=AC.createBufferSource(),f=AC.createBiquadFilter(),a=AC.createGain();
 s.buffer=nb;f.type='bandpass';f.Q.value=2.4;f.frequency.setValueAtTime(800,t);f.frequency.exponentialRampToValueAtTime(2800,t+.1);f.frequency.exponentialRampToValueAtTime(1000,t+.22);
 a.gain.setValueAtTime(.001,t);a.gain.linearRampToValueAtTime(.16*max(.25,radVol),t+.04);a.gain.exponentialRampToValueAtTime(.0001,t+.24);
 s.connect(f);f.connect(a);a.connect(MG);s.start(t,random());s.stop(t+.25);}
function stopStream(){clearTimeout(rTimer);rSeq++;rAudio.pause();rAudio.removeAttribute('src');try{rAudio.load();}catch(e){}}
function tryFallback(seq){
 if(seq!==rSeq||radIdx<=0||paused||document.hidden)return;
 const urls=STATIONS[radIdx].u;
 if(rUrlIdx+1<urls.length){rUrlIdx++;connectStream(true);}
 else{clearTimeout(rTimer);rState='err';syncRadio();toast(`${STATIONS[radIdx].f} stream unavailable · tap ↻`);}}
function connectStream(keepIdx){
 if(radIdx<=0){stopStream();rState='off';syncRadio();return;}
 if(!keepIdx)rUrlIdx=0;
 clearTimeout(rTimer);const seq=++rSeq,url=STATIONS[radIdx].u[rUrlIdx];
 if(!url){rState='err';syncRadio();return;}
 rState='wait';syncRadio();
 rAudio.muted=muted;rAudio.volume=radVol;rAudio.src=url;
 const p=rAudio.play();if(p&&p.catch)p.catch(()=>{if(seq===rSeq&&started&&!paused)tryFallback(seq);});
 rTimer=setTimeout(()=>{if(seq===rSeq&&rState!=='live')tryFallback(seq);},10000);}
rAudio.addEventListener('playing',()=>{clearTimeout(rTimer);if(radIdx>0){rState='live';syncRadio();}});
rAudio.addEventListener('waiting',()=>{if(radIdx>0&&rState==='live'){rState='wait';syncRadio();}});
rAudio.addEventListener('error',()=>{if(radIdx>0&&started&&!paused&&!document.hidden)tryFallback(rSeq);});
function renderRadioBtns(){
 const box=$('rp_btns');if(!box)return;box.innerHTML='';
 STATIONS.forEach((s,i)=>{if(s.g!==radTab)return;const b=document.createElement('button');b.textContent=s.c;b.title=s.n+' · '+s.s;b.classList.toggle('act',i===radIdx);b.onclick=()=>{start();setRadio(i);};box.appendChild(b);});}
function setRadioTab(tab){radTab=tab;syncRadio();}
function setRadio(i,quiet){
 radIdx=(i+STATIONS.length)%STATIONS.length;rUrlIdx=0;if(STATIONS[radIdx].g)radTab=STATIONS[radIdx].g;
 if(radIdx>0&&!quiet&&loungeAmb.musicEnabled){radioPausedForChill=false;loungeAmb.setMusicEnabled(false,AC,MG);}
 if(!quiet){radioStatic();save();const s=STATIONS[radIdx];toast(radIdx?`📻 ${s.f} ${s.n} · ${s.s}`:'Radio off');}
 if(radIdx===0){stopStream();rState='off';}
 else if(started&&!paused&&!document.hidden){connectStream(false);}
 else{rState='wait';}
 syncRadio();}
let wOpen=false;
const WAVE_PRES=[{l:'Calm',v:.25,d:'Gentle glassy ripples'},{l:'Mild',v:.60,d:'Easy coastal chop'},{l:'Normal',v:1.00,d:'Balanced ocean swells'},{l:'Rough',v:1.55,d:'Big choppy rollers'},{l:'Storm',v:2.20,d:'Heavy storm swells'}];
function waveLabel(v){return v<.08?'Glassy':v<.42?'Calm':v<.80?'Mild':v<1.25?'Normal':v<1.85?'Rough':'Storm';}
let _raceSeaOverride=false;
function setWaveStr(v,quiet){
 if(typeof MP!=='undefined'&&MP.on&&!_raceSeaOverride){syncWaveUI();if(!quiet)toast('Waves locked during race!');return;}
 waveStr=clamp(round(v*20)/20,0,2.4);U.waveStr.value=waveStr;
 syncWaveUI();
 if(!quiet){save();if(typeof syncMpWorld==='function')syncMpWorld();toast(`Waves: ${waveLabel(waveStr)} (${round(waveStr*100)}%)`);}}
function cycleWavePreset(){
 if(typeof MP!=='undefined'&&MP.on){toast('Waves locked during race!');return;}
 const idx=WAVE_PRES.findIndex(p=>waveStr<p.v-.06);
 setWaveStr(WAVE_PRES[idx>=0?idx:0].v);}
function toggleWaveUI(force){
 if(typeof MP!=='undefined'&&MP.on&&force!==false){toast('Waves locked during race!');return;}
 wOpen=force!==undefined?force:!wOpen;if($('wdpop'))$('wdpop').hidden=true;
 if(wOpen&&rOpen){rOpen=false;if($('rpop'))$('rpop').hidden=true;syncRadio();}
 if($('wpop'))$('wpop').hidden=!wOpen;
 syncWaveUI();}
function syncWaveUI(){
 const pct=round(waveStr*100),lbl=waveLabel(waveStr);
 if($('wp_pct'))$('wp_pct').textContent=pct+'%';
 if($('wp_nm'))$('wp_nm').textContent=lbl+' Sea';
 if($('wp_sb')){const p=WAVE_PRES.reduce((a,b)=>abs(b.v-waveStr)<abs(a.v-waveStr)?b:a);$('wp_sb').textContent=waveStr<.08?'Flat mirror ocean':p.d;}
 if($('wp_sl'))$('wp_sl').value=pct;
 if($('p_wave'))$('p_wave').value=pct;
 if($('p_wave_v'))$('p_wave_v').textContent=`${lbl} ${pct}%`;
 if($('bt_w'))$('bt_w').classList.toggle('on',wOpen||abs(waveStr-1)>.06);
 const box=$('wp_btns');
 if(box){box.innerHTML='';WAVE_PRES.forEach(p=>{const b=document.createElement('button');b.textContent=p.l;b.classList.toggle('act',abs(waveStr-p.v)<.08);b.onclick=()=>{start();setWaveStr(p.v);};box.appendChild(b);});}}
function toggleRadioUI(force){if($('wdpop'))$('wdpop').hidden=true;rOpen=force!==undefined?force:!rOpen;if(rOpen&&wOpen){wOpen=false;if($('wpop'))$('wpop').hidden=true;syncWaveUI();}if($('rpop'))$('rpop').hidden=!rOpen;syncRadio();}
function syncRadio(){
 const s=STATIONS[radIdx],playing=radIdx>0&&rState==='live'&&!muted&&!paused;
 if($('rp_fq')){$('rp_fq').textContent=s.f;$('rp_nm').textContent=s.n;$('rp_sb').textContent=s.s||'Press ▶ or R to tune';$('rp_vol').value=round(radVol*100);}
 if($('rp_st')){const el=$('rp_st');el.className='rst'+(rState==='live'?' live':rState==='wait'?' wait':'');el.textContent=radIdx===0?'OFF':rState==='live'?'LIVE':rState==='wait'?'TUNING':'RETRY';}
 if($('rt_ch')){$('rt_ch').classList.toggle('act',radTab==='ch');$('rt_en').classList.toggle('act',radTab==='en');$('rt_off').classList.toggle('act',radIdx===0);}
 renderRadioBtns();
 const rlbl=s.n.toUpperCase().startsWith(s.f.toUpperCase())?s.n:`${s.f} ${s.n}`;
 if($('rn_tx'))$('rn_tx').textContent=rState==='wait'?`${s.f} Tuning…`:rState==='err'?`${s.f} Offline`:rlbl;
 if($('rnow'))$('rnow').hidden=radIdx===0||rOpen;
 if($('bt_r'))$('bt_r').classList.toggle('on',radIdx>0);
 for(const id of['rn_eq','rp_eq'])if($(id))$(id).classList.toggle('on',playing);}

/* boat physics + cash economy, upgrades & paint liveries */
const K={},S={x:0,z:0,y:0,h:0,vx:0,vz:0,vy:0,p:0,pv:0,r:0,rv:0,air:0,pw:0,peakY:0};
let shake=0,splashLens=0,spd=0,best=0,bestH=0,score=0,beacons=0,combo=0,comboT=0,bestCombo=0,rampsJumped=0,boost=100,boostOn=false,boostF=0,rampCool=0,onRamp=false,flying=false,tmsg,camDip=0,camDipV=0,cavT=0,bowArm=0,bowSlapT=0,landDelay=0;
let cash=0,upg={eng:0,bst:0,trim:0},paint='white',paintsOwned=new Set(['white']),bikesOwned=new Set(),activeBike='cruiser',looted=new Set(),lookouts=new Set(),drinkT=0;
const PAINTS=SKIN_DEFS;
const UPG_DEFS=[
 {k:'eng',n:'Twin-Turbo Outboards',d:'+16% speed & +22% thrust per tier',costs:[300,650,1100]},
 {k:'bst',n:'Hydro-Boost Tank',d:'+28% recharge & longer burn per tier',costs:[250,550,950]},
 {k:'trim',n:'Airfoil Trim Fins',d:'Sharper carving & softer splashdowns',costs:[400,850]}
];
const fmtCash=n=>'$'+round(n).toLocaleString('en-US');
function applyPaint(id){
 const p=getSkinDef(id);paint=p.id;
 applySkinToMaterialSet(p,{primary:white,secondary:navy,accent:accentPaint},lin);
 if(typeof mpNet!=='undefined'&&mpNet)mpNet.setLoadout(activeBoatId,paint);}
function applyCrewSeatOffsets(){
 const seats=curBoat.crew||[{x:-.46,y:0,z:0},{x:.46,y:0,z:0}];
 for(let i=0;i<2;i++){
  const m=men[i];if(!m)continue;
  const st=seats[i]||seats[0];
  m.seatX=st.x;m.by=st.y;m.seatZ=st.z;
  const busy=(i===0&&onFoot)||(i===1&&typeof helper!=='undefined'&&helper.active);
  if(!busy&&m.g.parent===boat){m.g.position.set(st.x,st.y,st.z);m.g.rotation.set(0,0,0);}
 }}
function getBoatVariantEntry(def,matSet){
 const m=matSet||{white,navy,accentPaint};
 return buildBoatVariant(def,{
  T,lin,V3,white:m.white,navy:m.navy,red,accentPaint:m.accentPaint,
  chrome,darkMetal,black,leather,wood,glass,winGlowM:typeof winGlowM!=='undefined'?winGlowM:mastGlowM,flagT,glow
 });}
function switchBoat(id,quiet){
 const def=getBoatDef(id);
 activeBoatId=def.id;curBoat=def;
 ow01Hull.visible=def.id==='ow01';
 for(const [vid,ent] of boatVariants)ent.group.visible=vid===def.id;
 if(def.id==='ow01'){
  activeMot=mot;activeMotUnits=motUnits;activeProps=props;activeWheel=wheel;activeThrot=throt;activeRadome=radome;
  activeDeckLedM=deckLedM;activeUnderGlowM=underGlowM;activeHeadLedM=headLedM;activeMastGlowM=mastGlowM;activeFlagMesh=null;
 }else{
  let ent=boatVariants.get(def.id);
  if(!ent){
   ent=getBoatVariantEntry(def);
   if(ent.flagMesh)ent.flagMesh.userData.r0=ent.flagMesh.rotation.y;
   boat.add(ent.group);boatVariants.set(def.id,ent);
  }
  ent.group.visible=true;
  activeMot=ent.mot;activeMotUnits=ent.motUnits;activeProps=ent.props;activeWheel=ent.wheel;activeThrot=ent.throt;activeRadome=ent.radome;
  activeDeckLedM=ent.deckLedM;activeUnderGlowM=ent.underGlowM;activeHeadLedM=ent.headLedM;activeMastGlowM=ent.mastGlowM;activeFlagMesh=ent.flagMesh||null;
 }
 U.uHullDim.value.set(...def.cutout);
 if(typeof bowSprayGroup!=='undefined'&&bowSprayGroup){
  bowSprayGroup.scale.set(max(.58,def.halfBeam/1.1),max(.55,min(1.45,def.halfBeam/1.05)),max(.62,def.halfLen/2.4));
  bowSprayGroup.position.set(0,-.08,def.halfLen*.44);
 }
 if(typeof bowKnot!=='undefined'&&bowKnot)bowKnot.position.set(...def.bowAnchor);
 if(typeof setHullScuff==='function')setHullScuff(def.scuff&&hullHp<70);
 applyCrewSeatOffsets();
 applyPaint(paint);
 if(!quiet)toast(`Launched ${def.n} (${def.cls})!`);}
/* save / load progress & preferences */
const SAVE_KEY='ow-save',ikey=o=>Math.round(o.x)+','+Math.round(o.z);
function save(){try{localStorage.setItem(SAVE_KEY,JSON.stringify({best,bestH,score,beacons,bestCombo,rampsJumped,cash,upg,paint,paintsOwned:[...paintsOwned],activeBoatId,boatsOwned:[...boatsOwned],bikesOwned:[...bikesOwned],activeBike,looted:[...looted],lookouts:[...lookouts],found:[...found],todMode,mode,qIdx,qv:3,rageGrade,muted,radIdx,radVol,waveStr,windStr}));localStorage.setItem('ow-air',best);}catch(e){}}
function loadSave(){
 try{const raw=localStorage.getItem(SAVE_KEY);if(raw){const d=JSON.parse(raw);
  if(Number.isFinite(d.best))best=d.best;if(Number.isFinite(d.bestH))bestH=d.bestH;
  if(Number.isFinite(d.score))score=d.score;if(Number.isFinite(d.beacons))beacons=d.beacons;
  if(Number.isFinite(d.bestCombo))bestCombo=d.bestCombo;if(Number.isFinite(d.rampsJumped))rampsJumped=d.rampsJumped;
  if(Number.isFinite(d.cash))cash=d.cash;
  if(d.upg&&typeof d.upg==='object'){upg.eng=clamp(d.upg.eng|0,0,3);upg.bst=clamp(d.upg.bst|0,0,3);upg.trim=clamp(d.upg.trim|0,0,2);}
  if(Array.isArray(d.paintsOwned)){paintsOwned=new Set(d.paintsOwned.map(String));paintsOwned.add('white');}
  if(typeof d.paint==='string'&&paintsOwned.has(d.paint))paint=d.paint;
  if(Array.isArray(d.boatsOwned)){boatsOwned=new Set(d.boatsOwned.map(String));boatsOwned.add('ow01');}
  if(typeof d.activeBoatId==='string'&&boatsOwned.has(d.activeBoatId)&&BOAT_DEFS.some(b=>b.id===d.activeBoatId))activeBoatId=d.activeBoatId;
  if(Array.isArray(d.bikesOwned))d.bikesOwned.forEach(k=>bikesOwned.add(String(k)));
  if(typeof d.activeBike==='string'&&BIKE_DEFS.some(b=>b.id===d.activeBike))activeBike=d.activeBike;
  if(Array.isArray(d.looted))d.looted.forEach(k=>looted.add(String(k)));
  if(Array.isArray(d.lookouts))d.lookouts.forEach(k=>lookouts.add(String(k)));
  if(Array.isArray(d.found))d.found.forEach(k=>found.add(String(k)));
  if(d.todMode>=0&&d.todMode<=3)todMode=d.todMode|0;
  if(d.mode>=0&&d.mode<=3)mode=d.mode|0;
  if(d.qv===3&&d.qIdx>=0&&d.qIdx<=3)qIdx=d.qIdx|0;
  if(typeof d.rageGrade==='number')rageGrade=d.rageGrade?1:0;
  if(typeof d.muted==='boolean')muted=d.muted;
  if(d.radIdx>=0&&d.radIdx<STATIONS.length)radIdx=d.radIdx|0;
  if(Number.isFinite(d.radVol))radVol=clamp(d.radVol,0,1);
  if(Number.isFinite(d.windStr))windStr=clamp(d.windStr,0,1);
  if(Number.isFinite(d.waveStr))waveStr=clamp(d.waveStr,0,2.4);}}catch(e){}
 applyPaint(paint);}
try{best=+localStorage.getItem('ow-air')||0;}catch(e){}
/* island exploration, exact collision, human gait, land-anywhere & boat whistle */
 let onFoot=false,footIsle=null,footYaw=0,footYawV=0,turnLean=0,slopeLean=0,footVy=0,footVx=0,footVz=0,stepDist=0,footAir=false,footCamYaw=0,footCamPitch=.28,footCamMode=0,footEyePitch=.05,walkPh=0,walkSpd=0,walkW=0,sprintW=0,landCrouch=0,shopOpen=null,activePrompt=null,boatAuto=null,partnerAutoT=-1;
 const camLag=V3(0,0,0);let camLagInit=false,footLookY=0,footLookInit=false;
 let idleLookYaw=0,idleLookTgt=0,idleLookTimer=2.5,idleSwayPh=0;
 /* Drink carrying & sipping + shoreline beach chair resting state */
 let heldDrink=null,sipT=0,sipCooldown=0,drinkBoostMul=1.18,drinkJumpAdd=0;
 const rest={state:'none',spot:null,t:0,stepFlag:0,autoSipT:6.5,camMode:'orbit',camOrbit:.40,camPitch:.12,eyeYaw:0,eyePitch:.12,startX:0,startZ:0,startY:0,startYaw:0};
 const drinkAnchor=new T.Group();drinkAnchor.visible=false;scene.add(drinkAnchor);
 /* Live Island Bicycle State (real pedaling, coasting, braking, skidding, 1-foot resting, sand tire marks!) */
 const bike={
  active:false,riding:false,isle:null,rig:null,def:BIKE_DEFS[0],
  x:0,z:0,y:0,yaw:0,pitch:0,roll:0,steer:0,speed:0,
  vy:0,air:false,airT:0,landDip:0,lastDryX:0,lastDryY:0,lastDryZ:0,
  crankAng:.58,wheelAng:0,stopBlend:1,standClimb:0,brakeAmt:0,skidAmt:0,pedalEff:0,
  rTrkX:0,rTrkZ:0,fTrkX:0,fTrkZ:0,trkInit:false,coastTick:0,bellCd:0,footPlanted:false,
  mountT:0,mountState:'none',mStartX:0,mStartZ:0,mStartY:0,mStartYaw:0
 };
 const partnerDrinkAnchor=new T.Group();partnerDrinkAnchor.visible=false;scene.add(partnerDrinkAnchor);
 let partnerDrink=null,partnerSipT=0,partnerAutoSipT=8.5,cheersT=0;
 const jump={state:'none',t:0,airT:0,landT:0,landAmt:0,runAmt:0,leadSign:1,peakVy:5.6};
 let beached=false,beachIsle=null,beachToastCool=0,ropeTied=false,pullHeave=0,pullYawV=0,pullRock=0,pullRockV=0,pullStatic=0,pullShake=0,ropeCreakT=0,breathT=0,ropeSandTick=0,crashFallT=0,crashVx=0,crashVz=0,crashVy=0,crashYaw=0,crashAir=false,prevShMap=new Map();
 let boatDamaged=false,hullHp=100,crashFx=0,ropeTens=0,repairCd=0,hitCool=0;
 /* high-resolution pre-baked 3-strand braided marine hemp/nylon rope + bow cleat bowline wrap */
 const ROPE_LEN=5.6,ROPE_N=18,ROPE_SEG=ROPE_LEN/(ROPE_N-1),TAIL_N=6,TAIL_SEG=.12;
 const ROPE_SEGS=64,ROPE_RAD=12,ROPE_R=.026;
 const ropeMat=M('#ffffff',.86,0,{map:ropeTex,normalMap:ropeNormal,normalScale:new T.Vector2(.95,.95)});
 const ropeNodes=Array.from({length:ROPE_N},()=>({p:V3(0,0,0),op:V3(0,0,0),gnd:false}));
 const tailNodes=Array.from({length:TAIL_N},()=>({p:V3(0,0,0),op:V3(0,0,0)}));
 /* pre-allocated high-poly tube mesh updated in-place via minimal-twist frames (zero per-frame GC!) */
 const ropePosArr=new Float32Array((ROPE_SEGS+1)*ROPE_RAD*3),ropeNrmArr=new Float32Array((ROPE_SEGS+1)*ROPE_RAD*3),ropeUvArr=new Float32Array((ROPE_SEGS+1)*ROPE_RAD*2);
 const ropeGeo=new T.BufferGeometry();
 {const ix=[];for(let i=0;i<=ROPE_SEGS;i++)for(let j=0;j<ROPE_RAD;j++){
  const vi=i*ROPE_RAD+j;ropeUvArr[vi*2]=j/ROPE_RAD;ropeUvArr[vi*2+1]=i/ROPE_SEGS;
  if(i<ROPE_SEGS){const jn=(j+1)%ROPE_RAD,a=i*ROPE_RAD+j,b=i*ROPE_RAD+jn,c=(i+1)*ROPE_RAD+j,d=(i+1)*ROPE_RAD+jn;ix.push(a,c,b,b,c,d);}}
  ropeGeo.setAttribute('position',new T.BufferAttribute(ropePosArr,3));
  ropeGeo.setAttribute('normal',new T.BufferAttribute(ropeNrmArr,3));
  ropeGeo.setAttribute('uv',new T.BufferAttribute(ropeUvArr,2));
  ropeGeo.setIndex(ix);}
 const ropeMesh=new T.Mesh(ropeGeo,ropeMat);ropeMesh.visible=false;ropeMesh.castShadow=ropeMesh.receiveShadow=true;ropeMesh.frustumCulled=false;scene.add(ropeMesh);
 /* 3D braided bowline wrap & collar knot physically secured around OW·01's bow roller */
 const bowKnot=(()=>{const g=new T.Group();g.position.set(0,gy(.98)+.13,Z(.99)+.07);
  for(const[dz,rx]of[[-.035,.18],[.005,-.12],[.045,.22]]){
   const t=new T.Mesh(new T.TorusGeometry(.088,.025,10,20),ropeMat);t.position.set(0,0,dz);t.rotation.set(rx,0,0);t.castShadow=true;g.add(t);}
  const col=new T.Mesh(new T.TorusGeometry(.044,.024,10,16),ropeMat);col.position.set(0,.02,.1);col.rotation.x=PI/2;col.castShadow=true;g.add(col);
  g.visible=false;boat.add(g);return g;})();
 const _shW=V3(0,0,0),_gripRW=V3(0,0,0),_gripLW=V3(0,0,0),_rAncW=V3(0,0,0),_rLoc=V3(0,0,0);
 const _rPts=Array.from({length:ROPE_N+TAIL_N+1},()=>V3(0,0,0)),_rT=V3(0,0,0),_rN=V3(0,1,0),_rB=V3(1,0,0),_rPrevT=V3(0,0,1),_rAxis=V3(0,0,0),_rQ=new T.Quaternion(),_rC=V3(0,0,0);
 /* dedicated engine smoke & welding spark particle pool + 3D tumbling crash debris */
 const SMKP=280,skP=new Float32Array(SMKP*3),skA=new Float32Array(SMKP),skS=new Float32Array(SMKP),skC=new Float32Array(SMKP*3);
 const skD=Array.from({length:SMKP},()=>({v:V3(0,0,0),l:0,m:1,g:0})),skGeo=new T.BufferGeometry();
 for(const[n,a,s]of[['position',skP,3],['a',skA,1],['s',skS,1],['c',skC,3]])skGeo.setAttribute(n,new T.BufferAttribute(a,s));
 const skMat=new T.ShaderMaterial({uniforms:{H:{value:600}},transparent:true,depthWrite:false,
  vertexShader:'attribute float a,s;attribute vec3 c;uniform float H;varying float A;varying vec3 C;void main(){A=a;C=c;vec4 m=modelViewMatrix*vec4(position,1.);gl_PointSize=min(84.,s*H/-m.z);gl_Position=projectionMatrix*m;}',
  fragmentShader:'varying float A;varying vec3 C;void main(){float r=length(gl_PointCoord-.5);if(r>.5)discard;float sf=1.-smoothstep(.08,.5,r);gl_FragColor=vec4(C,A*sf*sf);}'});
 const skPts=new T.Points(skGeo,skMat);skPts.renderOrder=4;skPts.frustumCulled=false;scene.add(skPts);
 let skIdx=0;
 function emitFx(x,y,z,vx,vy,vz,life,size,r,g,b,grav=0){const i=skIdx++%SMKP,d=skD[i];skP[i*3]=x;skP[i*3+1]=y;skP[i*3+2]=z;d.v.set(vx,vy,vz);d.l=d.m=life;d.g=grav;skS[i]=size;skC[i*3]=r;skC[i*3+1]=g;skC[i*3+2]=b;}
 /* realistic fiberglass crash visuals: curved plowed sand berm furrow + lofted bow gelcoat scuffs (NO flying bricks!) */
 const sandBermG=(()=>{const g=new T.TorusGeometry(1.68,.38,12,28,PI*1.12);g.rotateX(PI/2);g.rotateY(PI*.06);const p=g.attributes.position;for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i),a=Math.atan2(z,x),ef=clamp(sin(clamp((a+.18)/(PI+.36),0,1)*PI)*1.2,0,1);p.setXYZ(i,x*.86,max(-.1,y*.68*ef+sin(x*4.2)*.045*ef),z*1.12);}g.computeVertexNormals();return g;})();
 const sandBerm=new T.Mesh(sandBermG,M('#d2bc8e',.95,0,{map:fineSandTex,normalMap:fineSandNormal,normalScale:new T.Vector2(.45,.45)}));sandBerm.visible=false;sandBerm.receiveShadow=true;scene.add(sandBerm);
 const scuffTex=tex((g,w,h)=>{g.clearRect(0,0,w,h);for(let i=0;i<75;i++){const y=h*(.12+random()*.78),x0=random()*w*.25,x1=w*(.35+random()*.65);g.strokeStyle=i%3?`rgba(46,36,24,${.24+random()*.42})`:`rgba(128,108,78,${.2+random()*.32})`;g.lineWidth=1.5+random()*5;g.beginPath();g.moveTo(x0,y);g.bezierCurveTo(w*.35,y+random()*22-11,w*.65,y+random()*20-10,x1,y+random()*14-7);g.stroke();}const gr=g.createLinearGradient(0,0,w,0);gr.addColorStop(0,'rgba(0,0,0,0)');gr.addColorStop(.2,'rgba(0,0,0,1)');gr.addColorStop(.92,'rgba(0,0,0,1)');gr.addColorStop(1,'rgba(0,0,0,0)');g.globalCompositeOperation='destination-in';g.fillStyle=gr;g.fillRect(0,0,w,h);},256,128,true);
 scuffTex.wrapS=scuffTex.wrapT=T.ClampToEdgeWrapping;
 const scuffMat=new T.MeshBasicMaterial({map:scuffTex,transparent:true,opacity:.9,depthWrite:false,side:T.DoubleSide});
 const hullScuffs=(()=>{const p=[],uv=[],ix=[],n=28,rows=4,u0=.54,u1=.985;
  for(const s of[1,-1]){const o=p.length/3;
   for(let i=0;i<=n;i++){const u=u0+(u1-u0)*i/n,y0=cy(u),y1=gy(u),w0=wd(u)*.87,w1=wd(u);
    for(let j=0;j<=rows;j++){const k=j/rows,kH=k*.72,bul=sin(PI*kH)*.052*min(1,wd(u)),x=s*(w0+(w1-w0)*kH+bul+.056);
     p.push(x,y0+(y1-y0)*kH,Z(u));uv.push((u-u0)/(u1-u0),k);}}
   for(let i=0;i<n;i++)for(let j=0;j<rows;j++){const q=o+i*(rows+1)+j,r=q+rows+1;ix.push(q,q+1,r,r,q+1,r+1);}}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(ix);g.computeVertexNormals();
  const m=new T.Mesh(g,scuffMat);m.visible=false;m.renderOrder=3;boat.add(m);return[m];})();
 const setHullScuff=on=>hullScuffs.forEach(m=>m.visible=!!on);
 function sputterSound(){
  if(!AC||muted)return;const t=AC.currentTime;
  for(let k=0;k<4;k++){const o=AC.createOscillator(),a=AC.createGain();o.type='sawtooth';const fl=AC.createBiquadFilter();fl.type='lowpass';fl.frequency.value=260;
   o.frequency.setValueAtTime(95-k*10,t+k*.11);a.gain.setValueAtTime(.001,t+k*.11);a.gain.linearRampToValueAtTime(.11,t+k*.11+.02);a.gain.exponentialRampToValueAtTime(.001,t+k*.11+.09);
   o.connect(fl);fl.connect(a);a.connect(MG);o.start(t+k*.11);o.stop(t+k*.11+.1);}}
 function repairSound(){
  if(!AC||muted)return;const t=AC.currentTime;
  for(let k=0;k<3;k++)tone(780+k*220,k*.14,.09,.12,420+k*90);}
 function getBowAnchorW(out){const a=curBoat.bowAnchor;return out.set(a[0],a[1],a[2]).applyMatrix4(boat.matrixWorld);}
 function getRopeAnchors(){
  const m=men[0],hb=m.haulBlend||0,fwX=sin(footYaw),fwZ=cos(footYaw),lfX=cos(footYaw),lfZ=-sin(footYaw);
  if(m.isGLB&&m.bones&&m.bones.handL&&m.bones.handR){
   m.bones.handR.getWorldPosition(_gripRW);m.bones.handL.getWorldPosition(_gripLW);
   if(m.bones.armR){m.bones.armR.getWorldPosition(_shW);_shW.y+=.085;_shW.x-=lfX*.045+fwX*.02;_shW.z-=lfZ*.045+fwZ*.02;}
   else _shW.copy(_gripRW);
  }else{
   _gripRW.set(-.12,1.18,.26).applyMatrix4(walker.matrixWorld);
   _gripLW.set(.04,1.06,.34).applyMatrix4(walker.matrixWorld);
   _shW.set(-.22,1.38,.02).applyMatrix4(walker.matrixWorld);}
  /* blend rope entry anchor smoothly from hands (slack) to right shoulder drape (bent-back haul) */
  _rAncW.lerpVectors(_gripRW,_shW,clamp(hb*1.1,0,1));}
 function seedRopeNodes(){
  const bowW=getBowAnchorW(V3(0,0,0));
  walker.updateMatrixWorld(true);getRopeAnchors();
  for(let i=0;i<ROPE_N;i++){const t=i/(ROPE_N-1);ropeNodes[i].p.lerpVectors(bowW,_rAncW,t);ropeNodes[i].op.copy(ropeNodes[i].p);ropeNodes[i].gnd=false;}
  for(let i=0;i<TAIL_N;i++){tailNodes[i].p.copy(_gripLW);tailNodes[i].p.y-=i*TAIL_SEG;tailNodes[i].op.copy(tailNodes[i].p);}
  bowKnot.visible=true;}
 function resolveRopeHull(p){
  _rLoc.copy(p).applyMatrix4(U.boatInv.value);
  if(_rLoc.z<-3.0||_rLoc.z>3.12)return;
  const u=clamp((_rLoc.z+2.9)/6.2,0,1),hw=wd(u)+.07,gTop=gy(u)+.16;
  if(_rLoc.y<gTop&&abs(_rLoc.x)<hw){
   const dSide=hw-abs(_rLoc.x),dTop=gTop-_rLoc.y;
   if(dTop<dSide&&_rLoc.y>.15)_rLoc.y=gTop;
   else _rLoc.x=(_rLoc.x>=0?1:-1)*hw;
   p.copy(_rLoc).applyMatrix4(boat.matrixWorld);}}
 function stepRopeVerlet(dt){
  if(!ropeTied||!onFoot){ropeMesh.visible=false;bowKnot.visible=false;ropeTens=0;return;}
  bowKnot.visible=true;
  const bowW=getBowAnchorW(V3(0,0,0));
  getRopeAnchors();
  const spanD=bowW.distanceTo(_rAncW),hb=men[0].haulBlend||0;
  /* tension ONLY rises when the rope is genuinely near full length — never while 3/4 is slack on sand! */
  const lineTens=clamp((spanD-(ROPE_LEN-.42))/.34,0,1);
  ropeTens=clamp(max(lineTens,hb*clamp((spanD-(ROPE_LEN-.72))/.42,0,1)),0,1);
  const dt2=dt*dt,o=footIsle,doFurrow=(ropeSandTick=(ropeSandTick+1)%3)===0;
  const effG=19.5*(1-ropeTens*.86),kTaut=ropeTens*ropeTens*.78;
  let wetCount=0;
  for(let i=1;i<ROPE_N-1;i++){
   const n=ropeNodes[i],damp=n.gnd?.62:.94;
   const vx=(n.p.x-n.op.x)*damp,vy=(n.p.y-n.op.y)*damp,vz=(n.p.z-n.op.z)*damp;
   n.op.copy(n.p);n.p.x+=vx;n.p.y+=vy-effG*dt2;n.p.z+=vz;}
  /* 28 alternating forward/backward Gauss-Seidel passes eliminate numerical Verlet droop */
  for(let it=0;it<28;it++){
   ropeNodes[0].p.copy(bowW);ropeNodes[ROPE_N-1].p.copy(_rAncW);
   const fwd=(it&1)===0;
   for(let stepI=0;stepI<ROPE_N-1;stepI++){
    const i=fwd?stepI:(ROPE_N-2-stepI);
    const a=ropeNodes[i].p,b=ropeNodes[i+1].p,dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,d=hypot(dx,dy,dz);
    if(d>ROPE_SEG&&d>1e-5){const diff=(d-ROPE_SEG)/d;
     if(i===0){b.x-=dx*diff;b.y-=dy*diff;b.z-=dz*diff;}
     else if(i===ROPE_N-2){a.x+=dx*diff;a.y+=dy*diff;a.z+=dz*diff;}
     else{a.x+=dx*diff*.5;a.y+=dy*diff*.5;a.z+=dz*diff*.5;b.x-=dx*diff*.5;b.y-=dy*diff*.5;b.z-=dz*diff*.5;}}}
   if(it===13||it===27)for(let i=2;i<ROPE_N-2;i++)resolveRopeHull(ropeNodes[i].p);}
  /* physical taut-catenary lift: under pulling tension, the entire rope lifts cleanly off the sand */
  if(kTaut>.02){
   const maxSag=((1-ropeTens)*.22+.035);
   for(let i=1;i<ROPE_N-1;i++){
    const n=ropeNodes[i],t=i/(ROPE_N-1),sag=sin(t*PI)*maxSag;
    const cx=bowW.x+(_rAncW.x-bowW.x)*t,cy=bowW.y+(_rAncW.y-bowW.y)*t-sag,cz=bowW.z+(_rAncW.z-bowW.z)*t;
    n.p.x+=(cx-n.p.x)*kTaut;n.p.y+=(cy-n.p.y)*kTaut;n.p.z+=(cz-n.p.z)*kTaut;
    n.op.x+=(n.p.x-n.op.x)*kTaut*.5;n.op.y+=(n.p.y-n.op.y)*kTaut*.5;n.op.z+=(n.p.z-n.op.z)*kTaut*.5;
    if(i>=2&&i<=ROPE_N-3)resolveRopeHull(n.p);}}
  /* sand / surf contact, drag grooves & taut snap-off sand whip! */
  for(let i=1;i<ROPE_N-1;i++){
   const n=ropeNodes[i],gS=o?footGround(o,n.p.x,n.p.z):-2,wS=wave(n.p.x,n.p.z),surf=max(gS+ROPE_R,wS+.016);
   const wasGnd=n.gnd;
   if(n.p.y<=surf+.012){
    n.p.y=surf;n.gnd=true;
    const isWet=wS>=gS-.08;if(isWet)wetCount++;
    const dragM=hypot(n.p.x-n.op.x,n.p.z-n.op.z);
    if(dragM>.005){
     if(doFurrow&&!isWet&&typeof press==='function'&&gS>.06&&gS<2.3){press(n.p.x,n.p.z,0,.095,.095,.022,false);}
     if(random()<min(.55,dragM*18)){
      if(isWet)spray(n.p.x,wS+.03,n.p.z,random()-.5,.5+random()*1.1,random()-.5,.3,.07);
      else if(typeof sandGrain==='function')sandGrain(n.p.x,gS+.03,n.p.z,random()*1.2-.6,.4+random()*1.1,random()*1.2-.6,gS);}}
    n.op.x+=(n.p.x-n.op.x)*.42;n.op.z+=(n.p.z-n.op.z)*.42;
   }else{
    n.gnd=false;
    if(wasGnd&&n.p.y-n.op.y>.014){
     if(wS>=gS-.08)spray(n.p.x,wS+.04,n.p.z,random()*1.4-.7,1.1+random()*1.7,random()*1.4-.7,.38,.085);
     else if(typeof sandGrain==='function')sandGrain(n.p.x,gS+.04,n.p.z,random()*1.4-.7,1.0+random()*1.6,random()*1.4-.7,gS);}}}
  /* simulate loose trailing rope tail dangling below lower gripping hand */
  for(let i=1;i<TAIL_N;i++){
   const t=tailNodes[i],vx=(t.p.x-t.op.x)*.9,vy=(t.p.y-t.op.y)*.9,vz=(t.p.z-t.op.z)*.9;
   t.op.copy(t.p);t.p.x+=vx;t.p.y+=vy-18*dt2;t.p.z+=vz;
   const sf=max(wave(t.p.x,t.p.z)+.02,(o?footGround(o,t.p.x,t.p.z):0)+ROPE_R);
   if(t.p.y<sf)t.p.y=sf;}
  for(let it=0;it<6;it++){
   tailNodes[0].p.copy(_gripLW);
   for(let i=0;i<TAIL_N-1;i++){
    const a=tailNodes[i].p,b=tailNodes[i+1].p,dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,d=hypot(dx,dy,dz);
    if(d>TAIL_SEG&&d>1e-5){const diff=(d-TAIL_SEG)/d;
     if(i===0){b.x-=dx*diff;b.y-=dy*diff;b.z-=dz*diff;}
     else{a.x+=dx*diff*.5;a.y+=dy*diff*.5;a.z+=dz*diff*.5;b.x-=dx*diff*.5;b.y-=dy*diff*.5;b.z-=dz*diff*.5;}}}}
  /* natural wet hemp darkening */
  const wetF=clamp(wetCount/(ROPE_N*.5),0,1);
  ropeMat.color.setRGB(1-wetF*.24,1-wetF*.25,1-wetF*.28);}
 function resolveBoatCol(pos,rad=.48){
  const fx=sin(S.h),fz=cos(S.h),rx=fz,rz=-fx;
  for(let pass=0;pass<2;pass++){
   const dx=pos.x-S.x,dz=pos.z-S.z,lx=dx*rx+dz*rz,lz=dx*fx+dz*fz;
   /* 1) Exact lofted curved hull perimeter using wd(u) (no giant oversized rectangle!) */
   const zH=clamp(lz,-2.90,3.26),uH=clamp((zH+2.9)/6.2,0,1),hwH=wd(uH)+.04;
   const xH=clamp(lx,-hwH,hwH);
   let px=lx-xH,pz=lz-zH,d2=px*px+pz*pz;
   if(d2<rad*rad){
    if(d2>1e-6){const d=Math.sqrt(d2),push=rad-d;px=px/d*push;pz=pz/d*push;}
    else{const ox=hwH+rad-abs(lx),ozA=(lz+2.90)+rad,ozF=(3.26-lz)+rad;
     if(ox<=ozA&&ox<=ozF){px=(lx>=0?1:-1)*ox;pz=0;}
     else if(ozA<=ozF){px=0;pz=-ozA;}else{px=0;pz=ozF;}}
    pos.x+=px*rx+pz*fx;pos.z+=px*rz+pz*fz;}
   /* 2) Twin teak swim platforms & V8 outboards aft of transom */
   const dx2=pos.x-S.x,dz2=pos.z-S.z,lx2=dx2*rx+dz2*rz,lz2=dx2*fx+dz2*fz;
   for(const[hwB,z0,z1]of[[1.10,-3.36,-2.88],[.62,-3.56,-2.90]]){
    const cx=clamp(lx2,-hwB,hwB),cz=clamp(lz2,z0,z1),qx=lx2-cx,qz=lz2-cz,q2=qx*qx+qz*qz;
    if(q2<rad*rad){
     let mx=qx,mz=qz;
     if(q2>1e-6){const d=Math.sqrt(q2),push=rad-d;mx=qx/d*push;mz=qz/d*push;}
     else{const ox=hwB+rad-abs(lx2),oz=min(lz2-z0,z1-lz2)+rad;if(ox<oz){mx=(lx2>=0?1:-1)*ox;mz=0;}else{mx=0;mz=(lz2<(z0+z1)*.5?-1:1)*oz;}}
     pos.x+=mx*rx+mz*fx;pos.z+=mx*rz+mz*fz;}}}}
 const shoreOf=(o,x,z)=>hypot(x-o.x,z-o.z)-edge(o,atan2(z-o.z,x-o.x));
 function updateRopeMesh(){
  if(!ropeTied||!onFoot){ropeMesh.visible=false;bowKnot.visible=false;return;}
  /* assemble seamless continuous path: bow knot -> Verlet span -> shoulder -> right hand -> left hand -> dangling tail */
  let k=0;
  for(let i=0;i<ROPE_N;i++)_rPts[k++].copy(ropeNodes[i].p);
  const hb=men[0].haulBlend||0;
  if(hb>.15)_rPts[k++].copy(_gripRW);
  else _rPts[k++].lerpVectors(_rAncW,_gripLW,.35);
  _rPts[k++].copy(_gripLW);
  for(let i=1;i<TAIL_N;i++)_rPts[k++].copy(tailNodes[i].p);
  const curve=new T.CatmullRomCurve3(_rPts.slice(0,k),false,'centripetal',.5);
  /* minimal-twist parallel transport frame along 64 smooth segments */
  curve.getTangent(0,_rPrevT).normalize();
  if(abs(_rPrevT.y)<.92)_rN.set(0,1,0);else _rN.set(1,0,0);
  _rB.crossVectors(_rPrevT,_rN).normalize();_rN.crossVectors(_rB,_rPrevT).normalize();
  const vib=ropeTens>.72?sin(time*54)*.0038*(ropeTens-.72)*3.5:0;
  for(let i=0;i<=ROPE_SEGS;i++){
   const u=i/ROPE_SEGS;
   curve.getPoint(u,_rC);
   curve.getTangent(u,_rT).normalize();
   if(i>0){
    const dot=clamp(_rPrevT.dot(_rT),-1,1);
    if(dot<.9999){_rAxis.crossVectors(_rPrevT,_rT);if(_rAxis.lengthSq()>1e-8){_rAxis.normalize();_rQ.setFromAxisAngle(_rAxis,Math.acos(dot));_rN.applyQuaternion(_rQ);}}
    _rB.crossVectors(_rT,_rN).normalize();_rN.crossVectors(_rB,_rT).normalize();
    _rPrevT.copy(_rT);}
   /* slight vibration on taut middle span + gentle taper at tail tip */
   if(vib&&u>.06&&u<.72){const w=sin((u-.06)/.66*PI);_rC.addScaledVector(_rN,vib*w);}
   const rad=ROPE_R*(u>.92?1-(u-.92)/.08*.28:1-ropeTens*.08);
   for(let j=0;j<ROPE_RAD;j++){
    const a=j/ROPE_RAD*PI*2,ca=cos(a),sa=sin(a);
    const nx=_rN.x*ca+_rB.x*sa,ny=_rN.y*ca+_rB.y*sa,nz=_rN.z*ca+_rB.z*sa;
    const idx=(i*ROPE_RAD+j)*3;
    ropePosArr[idx]=_rC.x+nx*rad;ropePosArr[idx+1]=_rC.y+ny*rad;ropePosArr[idx+2]=_rC.z+nz*rad;
    ropeNrmArr[idx]=nx;ropeNrmArr[idx+1]=ny;ropeNrmArr[idx+2]=nz;}}
  ropeGeo.attributes.position.needsUpdate=true;
  ropeGeo.attributes.normal.needsUpdate=true;
  ropeMesh.visible=true;}
 function ropeCreakSound(k){
  if(!AC||muted||!nb)return;const t=AC.currentTime,v=clamp(k,.2,1);
  /* taut hemp fiber stretch creak */
  const s=AC.createBufferSource(),f=AC.createBiquadFilter(),a=AC.createGain(),d=.22+random()*.14;
  s.buffer=nb;f.type='bandpass';f.frequency.setValueAtTime(340+random()*120,t);f.frequency.exponentialRampToValueAtTime(620+random()*180,t+d*.6);f.frequency.exponentialRampToValueAtTime(290,t+d);f.Q.value=4.2;
  a.gain.setValueAtTime(.001,t);a.gain.linearRampToValueAtTime(.11*v,t+.05);a.gain.exponentialRampToValueAtTime(.001,t+d);
  s.connect(f);f.connect(a);a.connect(MG);s.start(t,random());s.stop(t+d+.03);
  /* low fiberglass/cleat tension groan */
  const o=AC.createOscillator(),og=AC.createGain();o.type='triangle';
  o.frequency.setValueAtTime(98+random()*18,t);o.frequency.exponentialRampToValueAtTime(64,t+d);
  og.gain.setValueAtTime(.001,t);og.gain.linearRampToValueAtTime(.055*v,t+.04);og.gain.exponentialRampToValueAtTime(.001,t+d);
  o.connect(og);og.connect(MG);o.start(t);o.stop(t+d+.03);}
 function heaveBreathSound(k){
  if(!AC||muted||!nb)return;const t=AC.currentTime,v=clamp(k,.25,1);
  const s=AC.createBufferSource(),f=AC.createBiquadFilter(),a=AC.createGain(),d=.24;
  s.buffer=nb;f.type='bandpass';f.frequency.setValueAtTime(760,t);f.frequency.exponentialRampToValueAtTime(420,t+d);f.Q.value=2.0;
  a.gain.setValueAtTime(.001,t);a.gain.linearRampToValueAtTime(.045*v,t+.04);a.gain.exponentialRampToValueAtTime(.001,t+d);
  s.connect(f);f.connect(a);a.connect(MG);s.start(t,random());s.stop(t+d+.02);}
 function repairBoat(free){
  if(!boatDamaged&&hullHp>=100){toast(`${curBoat.n} hull is already healthy`);return;}
  if(!free&&cash<120){free=true;}
  if(!free){cash-=120;hullHp=100;save();}else hullHp=max(hullHp,65);
  boatDamaged=false;S.r=0;setHullScuff(false);repairSound();
  for(let i=0;i<36;i++){const wp=V3(random()*.6-.3,.8,-3.1).applyMatrix4(boat.matrixWorld);emitFx(wp.x,wp.y,wp.z,random()*4-2,1.5+random()*3.5,random()*4-2,.35+random()*.25,.08,1,.78,.28,14);}
  setTimeout(()=>boatHorn(),280);
  toast(free?'Emergency hull patch done! Engine ready':`${curBoat.n} fully repaired! (-$120)`);}
 function ropeSound(){if(!AC||muted)return;const t=AC.currentTime,s=AC.createBufferSource(),f=AC.createBiquadFilter(),a=AC.createGain();s.buffer=nb;f.type='bandpass';f.frequency.value=920;a.gain.setValueAtTime(.14,t);a.gain.exponentialRampToValueAtTime(.001,t+.16);s.connect(f);f.connect(a);a.connect(MG);s.start(t,random());s.stop(t+.18);}
const footPos=V3(0,0,0),walker=new T.Group();walker.visible=false;scene.add(walker);
const _gxAx=V3(1,0,0),_gyAx=V3(0,1,0),_gzAx=V3(0,0,1),_gq1=new T.Quaternion(),_gq2=new T.Quaternion(),_gqP=new T.Quaternion();
/* true character-space axis rotation helper (immune to RPM/Mixamo bone local-axis twists!) */
function _wbRot(m,bone,ex,ey,ez){
 if(!bone||!m.standBones||!m.standParentInv)return;
 const idx=m.standBones.indexOf(bone);if(idx<0)return;
 _gq1.setFromEuler(_eu.set(ex,ey,ez,'YXZ'));
 _gqP.copy(m.standParentInv[idx]);
 bone.quaternion.copy(_gqP).multiply(_gq1).multiply(_gqP.clone().invert()).multiply(m.standQuats[idx]);}
function resolveCols(o,pos,rad=.46){
 const hasY=pos.y!==undefined;
 for(let iter=0;iter<3;iter++)for(const c of o.cols){
  if(hasY&&c.topY!==undefined&&Number.isFinite(c.topY)&&pos.y>=c.topY-(c.stepUp?.46:.24))continue;
  if(c.t==='obb'){
   const dx=pos.x-c.x,dz=pos.z-c.z,rx=c.uz,rz=-c.ux;
   const lx=dx*rx+dz*rz,lz=dx*c.ux+dz*c.uz;
   const cx=clamp(lx,-c.hw,c.hw),cz=clamp(lz,-c.hd,c.hd);
   let px=lx-cx,pz=lz-cz,d2=px*px+pz*pz;
   if(d2>=rad*rad)continue;
   if(d2>1e-6){const d=Math.sqrt(d2),push=rad-d;px=px/d*push;pz=pz/d*push;}
   else{const ox=c.hw+rad-abs(lx),oz=c.hd+rad-abs(lz);if(ox<oz){px=(lx>=0?1:-1)*ox;pz=0;}else{px=0;pz=(lz>=0?1:-1)*oz;}}
   pos.x+=px*rx+pz*c.ux;pos.z+=px*rz+pz*c.uz;
  }else{
   const dx=pos.x-c.x,dz=pos.z-c.z,minR=(c.r||.5)+rad,d=hypot(dx,dz);
   if(d<minR&&d>1e-4){pos.x=c.x+dx/d*minR;pos.z=c.z+dz/d*minR;}}}}
function whistleSound(){
 if(!AC||muted)return;const t=AC.currentTime;
 /* bright two-note boatswain / human whistle */
 for(const[t0,d,f0,f1]of[[0,.19,1780,2240],[.24,.28,2160,2480]]){
  const o=AC.createOscillator(),a=AC.createGain();o.type='sine';
  o.frequency.setValueAtTime(f0,t+t0);o.frequency.exponentialRampToValueAtTime(f1,t+t0+d);
  a.gain.setValueAtTime(.001,t+t0);a.gain.linearRampToValueAtTime(.14,t+t0+.03);a.gain.exponentialRampToValueAtTime(.001,t+t0+d);
  o.connect(a);a.connect(MG);o.start(t+t0);o.stop(t+t0+d+.02);}}
function boatHorn(){
 if(!AC||muted)return;const t=AC.currentTime;
 for(const f of[220,277]){const o=AC.createOscillator(),a=AC.createGain();o.type='sawtooth';const fl=AC.createBiquadFilter();fl.type='lowpass';fl.frequency.value=650;
  o.frequency.setValueAtTime(f,t);a.gain.setValueAtTime(.001,t);a.gain.linearRampToValueAtTime(.09,t+.04);a.gain.exponentialRampToValueAtTime(.001,t+.36);
  o.connect(fl);fl.connect(a);a.connect(MG);o.start(t);o.stop(t+.38);}}
function resetPassengerSeat(){
 const m=men[1];if(!m)return;
 if(m.isGLB&&m.standBones&&m.seatedQuats&&m.seatedRawPos){
  if(m.mcActs)for(const k in m.mcActs)m.mcActs[k].setEffectiveWeight(0);
  if(m.tHipsRestLocal&&m.bones.hips)m.bones.hips.position.copy(m.tHipsRestLocal);
  m.standBones.forEach((b,i)=>b.quaternion.copy(m.seatedQuats[i]));
  m.bones.raw.position.copy(m.seatedRawPos);
  m.g.position.set(m.seatX,m.by,m.seatZ||0);m.g.rotation.set(0,0,0);
  if(m.g.parent!==boat)boat.add(m.g);
 }else{
  const st=(curBoat.crew&&curBoat.crew[1])||{x:.46,y:0,z:0};
  m.g.position.set(st.x,st.y,st.z);m.g.rotation.set(0,0,0);procMen[1].g.visible=true;}}
/* === OBSTACLE & SHORELINE CLEARANCE PROBE FOR AUTONOMOUS VALET DRIVING === */
function valetHazard(o,x,z,rad=2.35,minSh=2.1){
 const sh=shoreOf(o,x,z);
 let blocked=sh<minSh,clear=sh-minSh;
 if(o.cols)for(const c of o.cols){
  let gap;
  if(c.t==='obb'){
   const dx=x-c.x,dz=z-c.z,rx=c.uz,rz=-c.ux;
   const lx=dx*rx+dz*rz,lz=dx*c.ux+dz*c.uz;
   const cx=clamp(lx,-c.hw,c.hw),cz=clamp(lz,-c.hd,c.hd);
   gap=hypot(lx-cx,lz-cz)-rad;
  }else{
   gap=hypot(x-c.x,z-c.z)-(c.r||.5)-rad;}
  if(gap<clear)clear=gap;
  if(gap<0)blocked=true;}
 /* also avoid clipping into the wooden harbor pier over water */
 if(o.deckRects)for(const r of o.deckRects){
  if(r.f0<9)continue;
  const dx=x-r.ox,dz=z-r.oz,f=dx*r.ux+dz*r.uz,s=dx*r.tx+dz*r.tz;
  const cf=clamp(f,r.f0,r.f1),cs=clamp(s,r.s0,r.s1);
  const gap=hypot(f-cf,s-cs)-rad*.72;
  if(gap<clear)clear=gap;
  if(gap<0)blocked=true;}
 return{blocked,clear,sh};}
function findSafeBerth(o,capX,capZ){
 const dp=hypot(capX-o.vx,capZ-o.vz);
 if(dp<20){
  return{tgtX:o.dockX,tgtZ:o.dockZ,tgtAng:o.da,parkYaw:atan2(o.ux,o.uz)};}
 const baseAng=atan2(capZ-o.z,capX-o.x);
 let best=null,bestScore=1e9;
 const dAngs=[0,.06,-.06,.13,-.13,.21,-.21,.30,-.30,.42,-.42];
 const offs=[4.2,5.4,6.8,8.4,10.5];
 for(const off of offs){
  for(const da of dAngs){
   const a=baseAng+da,rr=edge(o,a)+off;
   const cx=o.x+cos(a)*rr,cz=o.z+sin(a)*rr;
   const toX=capX-cx,toZ=capZ-cz,toL=max(1e-4,hypot(toX,toZ));
   const py=atan2(toZ/toL,-toX/toL)-.28;
   const pfx=sin(py),pfz=cos(py);
   const hC=valetHazard(o,cx,cz,2.35,2.5);
   const hB=valetHazard(o,cx+pfx*2.5,cz+pfz*2.5,1.85,2.0);
   const hS=valetHazard(o,cx-pfx*2.5,cz-pfz*2.5,1.85,2.0);
   if(!hC.blocked&&!hB.blocked&&!hS.blocked){
    const sc=toL+off*.35+abs(da)*14;
    if(sc<bestScore){bestScore=sc;best={tgtX:cx,tgtZ:cz,tgtAng:a,parkYaw:py};}}}
  if(best&&off<=5.4)break;}
 if(best)return best;
 const rr=edge(o,baseAng)+9.5,cx=o.x+cos(baseAng)*rr,cz=o.z+sin(baseAng)*rr;
 const toX=capX-cx,toZ=capZ-cz,toL=max(1e-4,hypot(toX,toZ));
 return{tgtX:cx,tgtZ:cz,tgtAng:baseAng,parkYaw:atan2(toZ/toL,-toX/toL)-.28};}
function summonBoat(){
 if(!onFoot||!footIsle||capBoard.state!=='none')return;
 const o=footIsle;
 if(boatDamaged){sputterSound();toast('OW·01 engine damaged! Drag to water & repair [E] first');return;}
 if(beached||shoreOf(o,S.x,S.z)<.8){if(AC)tone(190,0,.2,.14,150);toast('OW·01 is grounded! Tie rope [E] at bow & pull into water');return;}
 /* if crew is currently outside on the beach, call her back aboard first so she can take the helm! */
 if(helper.active){
  helper.summonPending=true;returnHelperToBoat(false);
  whistleSound();toast('♪ Crew heading back aboard to drive OW·01 to you!');return;}
 /* find an obstacle-free berth right next to the captain's shoreline! */
 const {tgtX,tgtZ,tgtAng,parkYaw}=findSafeBerth(o,footPos.x,footPos.z);
 const curAng=atan2(S.z-o.z,S.x-o.x);
 if(boatAuto&&boatAuto.phase==='drive'){
  Object.assign(boatAuto,{o,tgtAng,tgtX,tgtZ,parkYaw,revT:0,stuckT:0});
  whistleSound();toast('♪ Crew steering OW·01 right over to you!');return;}
 boatAuto={o,ang:curAng,tgtAng,tgtX,tgtZ,parkYaw,phase:'ack',t:0,seatU:0,seatRoll:0,steer:0,waveT:0,throttle:0,revT:0,revTurn:1,revCool:0,stuckT:0,revNotified:false};
 ropeTied=false;beached=false;
 whistleSound();toast('♪ Crew heard your whistle — stepping over to the helm!');}
function stepBoatAuto(dt){
 if(!boatAuto)return;const b=boatAuto,o=b.o;
 b.t+=dt;
 if(b.phase==='ack'){
  /* hears whistle, turns head toward captain & nods */
  b.seatU=0;b.seatRoll=0;b.steer=0;b.throttle=0;
  if(b.t>=.55){b.phase='toHelm';b.t=0;}
  return;}
 if(b.phase==='toHelm'){
  /* REAL 3-stage physical seat switch: stand up -> walk across cockpit aisle -> sit at helm! */
  b.seatU=clamp(b.t/1.85,0,1);b.steer=0;b.throttle=0;
  if(b.t>=1.85){
   b.seatU=1;b.phase='drive';b.t=0;b.revT=0;b.revCool=0;b.stuckT=0;b.revNotified=false;
   if(AC)tone(165,0,.22,.11,260);
   toast('Crew at the helm — bringing OW·01 close to shore!');}
  return;}
 if(b.phase==='drive'){
  b.seatU=1;b.seatRoll*=exp(-5*dt);
  if(b.revCool>0)b.revCool=max(0,b.revCool-dt);
  const fx=sin(S.h),fz=cos(S.h),rx=fz,rz=-fx;
  const actualAng=atan2(S.z-o.z,S.x-o.x);
  const diff=atan2(sin(b.tgtAng-actualAng),cos(b.tgtAng-actualAng));
  const dist=hypot(b.tgtX-S.x,b.tgtZ-S.z);
  const parkErr=atan2(sin(b.parkYaw-S.h),cos(b.parkYaw-S.h));
  if(b.revT<=0&&abs(diff)<.14&&dist<2.6&&abs(parkErr)<.38){
   S.vx*=.25;S.vz*=.25;spd=0;b.steer=0;b.throttle=0;
   b.phase='wave';b.t=0;b.waveT=0;
   boatHorn();toast('Crew pulled right up! 👋 [E] Board');return;}
  /* === FORWARD HAZARD SENSING (ROCKS, PIER, SHALLOW SHORELINE) === */
  const minShAhead=dist<5.5?1.55:2.25;
  const hBow1=valetHazard(o,S.x+fx*3.4,S.z+fz*3.4,1.95,minShAhead);
  const hBow2=valetHazard(o,S.x+fx*6.2,S.z+fz*6.2,2.10,minShAhead);
  const hBowL=valetHazard(o,S.x+fx*3.6+rx*1.3,S.z+fz*3.6+rz*1.3,1.45,minShAhead-.2);
  const hBowR=valetHazard(o,S.x+fx*3.6-rx*1.3,S.z+fz*3.6-rz*1.3,1.45,minShAhead-.2);
  const blockedAhead=hBow1.blocked||hBowL.blocked||hBowR.blocked||(dist>4.5&&hBow2.blocked);
  /* check if heading straight into shore/rock at close range */
  const seaX=S.x-o.x,seaZ=S.z-o.z,seaL=max(1e-4,hypot(seaX,seaZ));
  const bowIntoShore=(fx*(seaX/seaL)+fz*(seaZ/seaL))<-.38&&shoreOf(o,S.x,S.z)<4.8;
  if(b.revT<=0&&b.revCool<=0&&(blockedAhead||bowIntoShore||b.stuckT>.65)){
   /* pick the clearer / seaward side to swing the bow toward while reversing slowly */
   const aL=S.h+.85,aR=S.h-.85;
   const cL=valetHazard(o,S.x+sin(aL)*6.5,S.z+cos(aL)*6.5,2.2,2.5).clear+(sin(aL)*seaX+cos(aL)*seaZ)/seaL*2.5;
   const cR=valetHazard(o,S.x+sin(aR)*6.5,S.z+cos(aR)*6.5,2.2,2.5).clear+(sin(aR)*seaX+cos(aR)*seaZ)/seaL*2.5;
   b.revTurn=cL>=cR?1:-1;
   b.revT=2.35;b.stuckT=0;
   if(!b.revNotified){b.revNotified=true;toast('Obstacle ahead — reversing & turning slowly…');}}
  const prevX=S.x,prevZ=S.z;
  if(b.revT>0){
   /* === CONTROLLED REVERSE & SLOW TURN AWAY FROM OBSTACLES === */
   b.revT=max(0,b.revT-dt);
   const hStern=valetHazard(o,S.x-fx*3.6,S.z-fz*3.6,1.85,1.0);
   const revSpd=hStern.blocked?-.95:-3.2;
   /* turn bow slowly toward open water while backing out cleanly */
   const turnRate=b.revTurn*.74;
   S.h+=turnRate*dt;
   b.steer+=(b.revTurn*.85-b.steer)*min(1,dt*6);
   b.throttle+=(-0.44-b.throttle)*min(1,dt*6);
   const nfx=sin(S.h),nfz=cos(S.h);
   S.vx=nfx*revSpd;S.vz=nfz*revSpd;
   S.x+=S.vx*dt;S.z+=S.vz*dt;spd=revSpd;
   /* gentle stern prop-wash bubbles while reversing */
   if(random()<.65)spray(S.x-nfx*3.3+random()*.6-.3,wave(S.x,S.z)+.08,S.z-nfz*3.3+random()*.6-.3,nfx*1.4+random()-.5,.45+random()*.7,nfz*1.4+random()-.5,.35,.10);
   /* once backed clear for at least 0.85s and forward path is wide open, shift back into forward! */
   if(b.revT<1.50){
    const clr1=valetHazard(o,S.x+nfx*4.2,S.z+nfz*4.2,2.1,2.4);
    const clr2=valetHazard(o,S.x+nfx*7.8,S.z+nfz*7.8,2.2,2.6);
    if(!clr1.blocked&&!clr2.blocked){b.revT=0;b.revCool=.65;b.revNotified=false;}}
   if(b.revT<=0){b.revCool=.55;b.revNotified=false;}
  }else{
   /* === SMOOTH FORWARD APPROACH WITH PROACTIVE WHISKER OBSTACLE STEERING === */
   const stepAng=Math.sign(diff)*min(abs(diff),dt*(.30+min(.24,abs(diff)*.35)));
   const leadAng=actualAng+Math.sign(diff)*min(abs(diff),max(.16,abs(stepAng)*10));
   b.ang=actualAng;
   const offShore=abs(diff)>.26?15.5:abs(diff)>.12?9.5:0;
   const rr=edge(o,leadAng)+offShore;
   const tx=abs(diff)<.14?b.tgtX:o.x+cos(leadAng)*rr,tz=abs(diff)<.14?b.tgtZ:o.z+sin(leadAng)*rr;
   const dx=tx-S.x,dz=tz-S.z,d=hypot(dx,dz);
   const navH=d>.4?atan2(dx,dz):b.parkYaw;
   const dockBlend=abs(diff)<.14?clamp(1-(dist-2.0)/8.0,0,1):0;
   let targetH=navH+atan2(sin(b.parkYaw-navH),cos(b.parkYaw-navH))*dockBlend;
   /* proactive left/right whiskers gently curve around shoreline rocks before getting close */
   const wL=valetHazard(o,S.x+sin(S.h+.48)*7.5,S.z+cos(S.h+.48)*7.5,2.2,2.4);
   const wR=valetHazard(o,S.x+sin(S.h-.48)*7.5,S.z+cos(S.h-.48)*7.5,2.2,2.4);
   if(wL.blocked&&!wR.blocked)targetH-=.55;
   else if(wR.blocked&&!wL.blocked)targetH+=.55;
   const hErr=atan2(sin(targetH-S.h),cos(targetH-S.h));
   const maxTurn=(1.35+dockBlend*.55)*dt;
   S.h+=clamp(hErr*2.4*dt,-maxTurn,maxTurn);
   b.steer+=(clamp(hErr*1.7,-1,1)-b.steer)*min(1,dt*6.5);
   /* slow down smoothly for tight turns and final close-in glide next to the player */
   const turnSlow=clamp(1-max(0,abs(hErr)-.55)*.65,.22,1);
   let mv=(abs(diff)<.14?clamp(dist*1.15,1.4,11.5):min(15.5,max(4.5,d*1.6)))*turnSlow;
   b.throttle+=(clamp(mv/15,0,1)-b.throttle)*min(1,dt*6);
   const nfx=sin(S.h),nfz=cos(S.h);
   const moveDir=abs(diff)<.14&&dist<4.2&&abs(hErr)<.45?atan2(b.tgtX-S.x,b.tgtZ-S.z):S.h;
   S.vx=sin(moveDir)*mv;S.vz=cos(moveDir)*mv;S.x+=S.vx*dt;S.z+=S.vz*dt;spd=mv;
   if(mv>2.2&&random()<.72)spray(S.x-nfx*3.4,wave(S.x,S.z)+.1,S.z-nfz*3.4,S.vx*.3+random()-.5,.8+random()*1.2,S.vz*.3+random()-.5,.42,.11);}
  /* hard safety guard so autonomous boat never clips onto a rock or climbs dry beach! */
  hitSolid(o);
  const shNow=shoreOf(o,S.x,S.z);
  if(shNow<1.45){const outX=(S.x-o.x)/seaL,outZ=(S.z-o.z)/seaL;const push=1.45-shNow;S.x+=outX*push;S.z+=outZ*push;}
  const moved=hypot(S.x-prevX,S.z-prevZ)/max(dt,1e-4);
  if(b.revT<=0&&dist>3.0&&moved<.65)b.stuckT+=dt;else b.stuckT=max(0,b.stuckT-dt*2);
  /* animate steering wheel, outboards, throttle & wake while she pilots! */
  const steerT=-b.steer*.42;motUnits.forEach(u=>u.rotation.y+=(steerT-u.rotation.y)*min(1,dt*8));
  wheel.rotation.z+=(b.steer*1.15-wheel.rotation.z)*min(1,dt*8);
  throt.rotation.x+=(b.throttle*.44-throt.rotation.x)*min(1,dt*8);
  return;}
 if(b.phase==='wave'){
  /* gently settle broadside at shore while she turns & waves warmly from the helm! */
  S.vx*=exp(-5*dt);S.vz*=exp(-5*dt);S.x+=S.vx*dt;S.z+=S.vz*dt;spd=hypot(S.vx,S.vz);
  const parkErr=atan2(sin(b.parkYaw-S.h),cos(b.parkYaw-S.h));
  S.h+=parkErr*min(1,dt*2.4);
  b.seatU=1;b.waveT+=dt;b.steer*=exp(-5*dt);b.throttle=0;
  wheel.rotation.z*=exp(-6*dt);throt.rotation.x*=exp(-6*dt);motUnits.forEach(u=>u.rotation.y*=exp(-6*dt));
  if(b.t>=2.65){b.phase='toPass';b.t=0;}
  return;}
 if(b.phase==='toPass'){
  /* REAL 3-stage physical seat switch back to passenger seat: stand up -> step across -> sit down! */
  S.vx*=exp(-6*dt);S.vz*=exp(-6*dt);spd=0;
  b.seatU=clamp(b.t/1.75,0,1);
  if(b.t>=1.75){boatAuto=null;resetPassengerSeat();}}}
const _vWL=V3(0,0,0),_vWR=V3(0,0,0),_vPL=V3(0,0,0),_vPR=V3(0,0,0),_vWv=V3(0,0,0),_vDir=V3(0,0,0),_vShL=V3(0,0,0),_vShW=V3(0,0,0),_vShH=V3(0,0,0),_vShQ=new T.Quaternion(),_vShM=new T.Matrix4(),_vShE=new T.Euler();
function poseSeatSwitch(m,fromX,toX,u,isToHelm){
 /* === REAL 3-STAGE PHYSICAL SEAT SWITCH (STAND UP -> WALK ACROSS AISLE -> SIT DOWN!) === */
 const dir=toX<fromX?-1:1; /* -1: port -> helm, +1: helm -> port */
 const u1=_sm(0,.30,u),u2=_sm(.30,.72,u),u3=_sm(.72,1,u);
 const b1=_bell(0,.30,u),b3=_bell(.72,1,u);
 let cx=fromX,cy=m.by,cz=0,cyaw=0;
 if(u<.30){
  /* Stage 1: stand up in front of seat cushion (clears armrests & backrest!) */
  cx=fromX;cy=m.by+.02*u1;cz=(isToHelm?0:.04)*(1-u1)+.26*u1;
  cyaw=dir*.22*u1;
 }else if(u<.72){
  /* Stage 2: walk upright across the open front cockpit aisle (x: fromX -> toX) */
  cx=fromX+(toX-fromX)*u2;cy=m.by+.02;cz=.26+.05*sin(u2*PI);
  const turnEnv=sin(u2*PI);
  cyaw=dir*(.22+(.46*PI-.22)*pow(turnEnv,.65));
 }else{
  /* Stage 3: turn forward & sit cleanly down onto destination leather bolster cushion */
  cx=toX;cy=m.by+.02*(1-u3);cz=.26*(1-u3)+(isToHelm?.04:0)*u3;
  cyaw=dir*.22*(1-u3);}
 m.g.position.set(cx,cy,cz);
 m.g.rotation.set(0,cyaw,0);
 if(boatAuto)boatAuto.seatRoll=-cx*.036;
 if(m.isGLB&&m.standBones&&m.seatedQuats&&m.standQuats&&m.seatedRawPos&&m.standRawPos){
  if(m.tHipsRestLocal&&m.bones.hips)m.bones.hips.position.copy(m.tHipsRestLocal);
  const bn=m.bones;
  if(u<.30){
   m.bones.raw.position.lerpVectors(m.seatedRawPos,m.standRawPos,u1);
   for(let i=0;i<m.standBones.length;i++)m.standBones[i].quaternion.copy(m.seatedQuats[i]).slerp(m.standQuats[i],u1);
   _applyWbAdditive(m,bn.sp,.30*b1,0,0);
   if(bn.hd)_applyWbAdditive(m,bn.hd,-.20*b1,0,0);
   _applyWbAdditive(m,bn.armL,.18*b1,0,.15*b1);
   _applyWbAdditive(m,bn.armR,.18*b1,0,-.15*b1);
  }else if(u<.72){
   m.bones.raw.position.copy(m.standRawPos);
   for(let i=0;i<m.standBones.length;i++)m.standBones[i].quaternion.copy(m.standQuats[i]);
   /* real 2-step cockpit crossing gait (hips sway, knees lift, arms counterbalance!) */
   const wp=u2*PI*2.2,wA=sin(u2*PI);
   _wbRot(m,bn.hips,.04*wA,sin(wp)*.07*wA,cos(wp)*.035*wA);
   _wbRot(m,bn.sp,.08*wA,-sin(wp)*.08*wA,0);
   if(bn.hd)_wbRot(m,bn.hd,-.05*wA,0,0);
   _wbRot(m,bn.upL,-.38*sin(wp)*wA,0,.02);_wbRot(m,bn.upR,-.38*sin(wp+PI)*wA,0,-.02);
   _wbRot(m,bn.loL,pow(max(0,sin(wp-2.1)),1.25)*.72*wA,0,0);
   _wbRot(m,bn.loR,pow(max(0,sin(wp+PI-2.1)),1.25)*.72*wA,0,0);
   _wbRot(m,bn.armL,.22*sin(wp)*wA,0,.10*wA);_wbRot(m,bn.armR,.22*sin(wp+PI)*wA,0,-.10*wA);
   _wbRot(m,bn.foreL,-.26*wA,0,0);_wbRot(m,bn.foreR,-.26*wA,0,0);
  }else{
   m.bones.raw.position.lerpVectors(m.standRawPos,m.seatedRawPos,u3);
   for(let i=0;i<m.standBones.length;i++)m.standBones[i].quaternion.copy(m.standQuats[i]).slerp(m.seatedQuats[i],u3);
   _applyWbAdditive(m,bn.sp,.28*b3,0,0);
   if(bn.hd)_applyWbAdditive(m,bn.hd,-.18*b3,0,0);
   if(isToHelm&&u3>.72){
    /* reach smoothly onto steering wheel as she settles into the captain's chair! */
    boat.updateMatrixWorld(true);
    _vWL.set(.165,0,0).applyMatrix4(wheel.matrixWorld);
    _vWR.set(-.165,0,0).applyMatrix4(wheel.matrixWorld);
    const lfX=cos(S.h),lfZ=-sin(S.h),fwX=sin(S.h),fwZ=cos(S.h);
    _vPL.set(lfX*.8-fwX*.2,-.5,lfZ*.8-fwZ*.2);
    _vPR.set(-lfX*.8-fwX*.2,-.5,-lfZ*.8-fwZ*.2);
    _ikArm(bn.armL,bn.foreL,bn.handL,_vWL,_vPL);
    _ikArm(bn.armR,bn.foreR,bn.handR,_vWR,_vPR);}}
  boat.updateMatrixWorld(true);}}
function animateCrewValet(dt){
 if(!boatAuto||helper.active)return;
 const b=boatAuto,m=men[1];if(!m)return;
 if(b.phase==='toHelm'){poseSeatSwitch(m,.46,-.46,b.seatU,true);return;}
 if(b.phase==='toPass'){poseSeatSwitch(m,-.46,.46,b.seatU,false);return;}
 const curX=b.phase==='ack'?.46:-.46,curZ=b.phase==='ack'?0:.04;
 m.g.position.set(curX,m.by,curZ);m.g.rotation.set(0,0,0);
 /* compute local look yaw toward captain standing on shore */
 _vDir.copy(footPos).applyMatrix4(U.boatInv.value);
 const lookCapYaw=clamp(atan2(_vDir.x-curX,_vDir.z-curZ),-1.15,1.15);
 if(m.isGLB&&m.standBones&&m.seatedQuats&&m.seatedRawPos&&m.standParentInv){
  if(m.tHipsRestLocal&&m.bones.hips)m.bones.hips.position.copy(m.tHipsRestLocal);
  m.bones.raw.position.copy(m.seatedRawPos);
  m.standBones.forEach((bn,i)=>bn.quaternion.copy(m.seatedQuats[i]));
  const bn=m.bones;
  if(b.phase==='ack'){
   const nod=sin(clamp(b.t/.55,0,1)*PI*2)*.14;
   _applyWbAdditive(m,bn.hd,nod,lookCapYaw*.82,0);
   if(bn.sp)_applyWbAdditive(m,bn.sp,0,lookCapYaw*.22,0);
  }else if(b.phase==='drive'){
   const isRev=b.revT>0;
   _applyWbAdditive(m,bn.sp,isRev?.12:.20,isRev?-b.revTurn*.26:0,-b.steer*.10);
   if(bn.hd)_applyWbAdditive(m,bn.hd,isRev?-.08:-.16,isRev?-b.revTurn*.86:clamp(b.steer*.45+lookCapYaw*.22,-.7,.7),0);
   boat.updateMatrixWorld(true);
   _vWL.set(.165,0,0).applyMatrix4(wheel.matrixWorld);
   _vWR.set(-.165,0,0).applyMatrix4(wheel.matrixWorld);
   const lfX=cos(S.h),lfZ=-sin(S.h),fwX=sin(S.h),fwZ=cos(S.h);
   _vPL.set(lfX*.8-fwX*.2,-.5,lfZ*.8-fwZ*.2);
   _vPR.set(-lfX*.8-fwX*.2,-.5,-lfZ*.8-fwZ*.2);
   _ikArm(bn.armL,bn.foreL,bn.handL,_vWL,_vPL);
   _ikArm(bn.armR,bn.foreR,bn.handR,_vWR,_vPR);
   if(m.fingerIdx)for(const[fi,fw]of m.fingerIdx){
    _dq.setFromAxisAngle(_gxAx,.46*fw);
    m.standBones[fi].quaternion.copy(m.standQuats[fi]).multiply(_dq);}
  }else if(b.phase==='wave'){
   /* === CLEAN ARRIVAL WAVE: left hand rests casually on steering wheel while right hand waves warmly! === */
   const wt=b.t;
   const lookEnv=_sm(0,.32,wt)*(1-_sm(2.30,2.65,wt));
   const waveEnv=_sm(.24,.58,wt)*(1-_sm(2.05,2.42,wt));
   const wag=sin(b.waveT*10.2)*waveEnv;
   _applyWbAdditive(m,bn.sp,.10,lookCapYaw*.34*lookEnv,-.05*waveEnv);
   if(bn.hd)_applyWbAdditive(m,bn.hd,-.06*lookEnv,lookCapYaw*.68*lookEnv,.08*wag);
   boat.updateMatrixWorld(true);
   const lfX=cos(S.h),lfZ=-sin(S.h),fwX=sin(S.h),fwZ=cos(S.h);
   _vWL.set(.16,.04,0).applyMatrix4(wheel.matrixWorld);
   _vPL.set(lfX*.82-fwX*.18,-.52,lfZ*.82-fwZ*.18);
   _ikArm(bn.armL,bn.foreL,bn.handL,_vWL,_vPL);
   _vWR.set(-.16,.04,0).applyMatrix4(wheel.matrixWorld);
   const wavePos=_vWv.set(-.46-.36+wag*.16,1.45+waveEnv*.11+.035*abs(wag),.24).applyMatrix4(boat.matrixWorld);
   const rhTgt=_vShW.lerpVectors(_vWR,wavePos,waveEnv);
   _vPR.set(-lfX*.85+fwX*.12,-.62,-lfZ*.85+fwZ*.12);
   _ikArm(bn.armR,bn.foreR,bn.handR,rhTgt,_vPR);
   if(m.fingerIdx)for(const[fi,fw]of m.fingerIdx){
    const isL=_bn(m.standBones[fi].name).startsWith('left');
    const fc=isL?.44:(waveEnv>.2?-.06:.42);
    _dq.setFromAxisAngle(_gxAx,fc*fw);
    m.standBones[fi].quaternion.copy(m.standQuats[fi]).multiply(_dq);}}
  boat.updateMatrixWorld(true);
 }else{
  m.hd.rotation.y=lookCapYaw*.65;
  m.g.rotation.z=b.phase==='wave'?sin(b.waveT*9)*.08:b.phase==='drive'?-b.steer*.1:0;}}
/* === CO-OP PASSENGER HELPER (PRESS SHIFT TO CALL HER OFF THE BOAT — WAITS FOR YOUR ROPE PULL!) === */
const helperWalker=new T.Group();helperWalker.visible=false;scene.add(helperWalker);
const procHelper=(()=>{const g=new T.Group();
 const legL=new T.Group(),legR=new T.Group(),armL=new T.Group(),armR=new T.Group();
 legL.position.set(.10,.82,0);legR.position.set(-.10,.82,0);armL.position.set(.21,1.38,0);armR.position.set(-.21,1.38,0);
 add(new T.BoxGeometry(.35,.55,.22),polo,0,1.12,0,g);
 add(new T.BoxGeometry(.39,.40,.26),vestM,0,1.14,0,g);
 add(new T.CylinderGeometry(.048,.054,.15,10),skinM2,0,1.47,0,g);
 add(headGeo,skinM2,0,1.66,0,g);
 add(new T.SphereGeometry(.116,24,14,0,2*PI,0,PI*.58),hairM,0,1.68,-.01,g).rotation.x=-.36;
 for(const[lg]of[[legL],[legR]]){add(new T.CylinderGeometry(.074,.058,.74,12),chinosD,0,-.37,0,lg);add(new T.BoxGeometry(.10,.075,.21),shoeSole,0,-.77,.05,lg);g.add(lg);}
 for(const[am]of[[armL],[armR]]){add(new T.CylinderGeometry(.05,.038,.54,10),skinM2,0,-.27,0,am);g.add(am);}
 g.userData={legL,legR,armL,armR};helperWalker.add(g);g.visible=false;return g;})();
const helper={
 active:false,state:'seated', /* 'seated' | 'exit' | 'approach' | 'push' | 'return' | 'board' */
 pos:V3(0,0,0),yaw:0,vx:0,vz:0,
 walkPh:0,walkW:0,pushW:0,heave:0,
 exitT:0,exitSide:1,exitStep:0,
 role:'stern_push',action:'push',gripKind:'cap', /* gripKind: 'pipe' | 'bar' | 'cap' */
 roleCool:0,footLift:0,stepDist:0,lastRoleToast:'',summonPending:false,
 contactMid:V3(0,0,0),contactL:V3(0,0,0),contactR:V3(0,0,0),
 pushDirX:0,pushDirZ:0,isPushing:false,
 loungeTarget:null,loungeT:0,lStep:0,lStartX:0,lStartZ:0,lStartY:0,lStartYaw:0,
 shopTarget:null,nextGoal:null,
 stuckT:0,detourT:0,detourSign:1,lastProgX:0,lastProgZ:0
};
const _hTmp=V3(0,0,0),_hPl=V3(0,0,0),_hPr=V3(0,0,0),_hRail=V3(0,0,0),_hW=V3(0,0,0),_hCL=V3(0,0,0),_hCR=V3(0,0,0);
const _sm=(a,b,t)=>{const u=clamp((t-a)/(b-a),0,1);return u*u*(3-2*u);};
const _bell=(a,b,t)=>sin(clamp((t-a)/(b-a),0,1)*PI);
function groundHelperFeet(m,dt){
 if(!m||!m.isGLB||!m.bones)return;
 const b=m.bones;
 m.g.position.y=0;helperWalker.updateMatrixWorld(true);
 let maxPen=-1e9;
 for(const[bn,off]of[[b.ftL,m.soleH||.105],[b.ftR,m.soleH||.105],[b.toeL,m.toeSoleH||.03],[b.toeR,m.toeSoleH||.03]]){
  if(!bn)continue;bn.getWorldPosition(_hTmp);
  const surfY=footIsle?max(footGround(footIsle,_hTmp.x,_hTmp.z),wave(_hTmp.x,_hTmp.z)-1.02):helper.pos.y;
  const pen=surfY-(_hTmp.y-off);if(pen>maxPen)maxPen=pen;}
 if(maxPen>-1e8){
  const tgt=clamp(maxPen+.008,-.22,.38),prev=helper.footLift||0;
  helper.footLift=tgt>prev?tgt:prev+(tgt-prev)*min(1,(dt||.016)*20);
  m.g.position.y=helper.footLift;helperWalker.updateMatrixWorld(true);}}
function _applyWbAdditive(m,bone,ex,ey,ez){
 if(!bone||!m.standBones||!m.standParentInv)return;
 const idx=m.standBones.indexOf(bone);if(idx<0)return;
 _gq1.setFromEuler(_eu.set(ex,ey,ez,'YXZ'));
 _gqP.copy(m.standParentInv[idx]);
 bone.quaternion.premultiply(_gqP.clone().multiply(_gq1).multiply(_gqP.clone().invert()));}
function poseHelperDisembark(t,o){
 /* === PHYSICALLY ACCURATE 5-STAGE BOAT CLIMB-OUT (ZERO CLIPPING THROUGH SEATS OR HULL!) === */
 const m=men[1],s=helper.exitSide,bfx=sin(S.h),bfz=cos(S.h),brx=bfz,brz=-bfx;
 const u1=_sm(0,.18,t),u2a=_sm(.18,.28,t),u2b=_sm(.28,.40,t),u2c=_sm(.40,.48,t);
 const u3=_sm(.48,.64,t),u4=_sm(.64,.84,t),u5=_sm(.84,1,t);
 const b1=_bell(0,.18,t),b3=_bell(.48,.64,t),b4=_bell(.64,.84,t),b5=_bell(.84,1,t);
 const gunY=gy(.22),gapZ=-1.55;
 const outWX=S.x+brx*(s*1.74)+bfx*gapZ,outWZ=S.z+brz*(s*1.74)+bfz*gapZ;
 const beachY=o?max(footGround(o,outWX,outWZ),wave(outWX,outWZ)-1.02):S.y;
 const exitYaw=s>0?PI*.5:PI*1.5;
 let lx=m.seatX,ly=0,lz=0,localYaw=0;
 if(t<.18){
  lx=m.seatX;lz=.08*u1;ly=.02*u1;localYaw=-s*.18*u1;
 }else if(t<.28){
  lx=m.seatX*(1-u2a);lz=.08-.14*u2a;ly=.02;localYaw=-s*.18+(PI+s*.18)*u2a;
 }else if(t<.40){
  lx=(s*.52)*u2b*u2b;lz=-.06+(gapZ+.06)*u2b;ly=.02;localYaw=PI+(exitYaw-PI)*_sm(.32,.40,t);
 }else if(t<.48){
  lx=s*(.52+.24*u2c);lz=gapZ;ly=.02;localYaw=exitYaw;
 }else if(t<.64){
  lx=s*(.76+.34*u3);lz=gapZ;ly=.02+(gunY-.02)*u3+.08*b3;localYaw=exitYaw;
 }else if(t<.84){
  lx=s*(1.10+.46*u4);lz=gapZ;ly=gunY;localYaw=exitYaw;
 }else{
  lx=s*(1.56+.22*u5);lz=gapZ;ly=gunY;localYaw=exitYaw;}
 _hW.set(lx,ly,lz).applyMatrix4(boat.matrixWorld);
 const overRailDrop=_sm(.68,.94,t);
 const wy=_hW.y+(beachY-_hW.y)*overRailDrop+.05*b4;
 helper.pos.set(_hW.x,wy,_hW.z);
 helper.yaw=S.h+localYaw;
 helperWalker.position.copy(helper.pos);
 helperWalker.rotation.y=helper.yaw;
 if(m.isGLB&&m.standBones&&m.seatedQuats&&m.standQuats&&m.seatedRawPos&&m.standRawPos){
  if(m.tHipsRestLocal&&m.bones.hips)m.bones.hips.position.copy(m.tHipsRestLocal);
  m.g.position.set(0,0,0);m.g.rotation.set(0,0,0);
  if(t<.18){
   m.bones.raw.position.lerpVectors(m.seatedRawPos,m.standRawPos,u1);
   for(let i=0;i<m.standBones.length;i++)m.standBones[i].quaternion.copy(m.seatedQuats[i]).slerp(m.standQuats[i],u1);
   const b=m.bones;
   _applyWbAdditive(m,b.sp,.32*b1,0,0);
   if(b.hd)_applyWbAdditive(m,b.hd,-.22*b1,0,0);
   _applyWbAdditive(m,b.armL,.20*b1,0,.16*b1);
   _applyWbAdditive(m,b.armR,.20*b1,0,-.16*b1);
  }else{
   m.bones.raw.position.copy(m.standRawPos);
   for(let i=0;i<m.standBones.length;i++)m.standBones[i].quaternion.copy(m.standQuats[i]);
   const b=m.bones;
   if(t<.48){
    const wp=((t-.18)/.30)*PI*4.5,wAmp=sin(clamp((t-.18)/.06,0,1)*PI*.5)*sin(clamp((.48-t)/.06,0,1)*PI*.5);
    _wbRot(m,b.hips,0,sin(wp)*.07*wAmp,cos(wp)*.035*wAmp);
    _wbRot(m,b.sp,.06*wAmp,-sin(wp)*.08*wAmp,0);
    _wbRot(m,b.upL,-.36*sin(wp)*wAmp,0,.02);_wbRot(m,b.upR,-.36*sin(wp+PI)*wAmp,0,-.02);
    _wbRot(m,b.loL,pow(max(0,sin(wp-2.2)),1.3)*.70*wAmp,0,0);
    _wbRot(m,b.loR,pow(max(0,sin(wp+PI-2.2)),1.3)*.70*wAmp,0,0);
    _wbRot(m,b.armL,.28*sin(wp)*wAmp,0,.04);_wbRot(m,b.armR,.28*sin(wp+PI)*wAmp,0,-.04);
   }else{
    const leadUp=s>0?b.upL:b.upR,leadLo=s>0?b.loL:b.loR,leadFt=s>0?b.ftL:b.ftR;
    const trlUp=s>0?b.upR:b.upL,trlLo=s>0?b.loR:b.loL,trlFt=s>0?b.ftR:b.ftL;
    const landCush=_bell(.88,1,t);
    const hipDrop=-.07*landCush;
    const trunkLean=.20*b3+.24*b4+.18*b5+.10*landCush;
    const hipTilt=(s>0?1:-1)*(.09*b3+.08*b4-.10*b5);
    _wbRot(m,b.hips,.06*(b3+b4+b5)+.05*landCush,0,hipTilt);
    if(b.sp0&&b.sp1&&b.sp2){
     _wbRot(m,b.sp0,trunkLean*.35,0,-hipTilt*.4);
     _wbRot(m,b.sp1,trunkLean*.35,0,-hipTilt*.4);
     _wbRot(m,b.sp2,trunkLean*.30,0,0);
    }else{
     const sList=[b.sp0,b.sp1,b.sp2].filter(Boolean);
     const spUse=sList.length?sList:[b.sp].filter(Boolean);
     spUse.forEach(sb=>_wbRot(m,sb,trunkLean/spUse.length,0,-hipTilt*.5));}
    const headPitch=.22*(b3+b4)-trunkLean*.45;
    if(b.neck)_wbRot(m,b.neck,headPitch*.45,0,0);
    _wbRot(m,b.hd,headPitch*.55,0,0);
    const lHip=-1.05*b3 - .58*b4 - .16*landCush;
    const lKnee=1.38*b3 + .72*b4 + .28*landCush;
    const lAbd=(s>0?1:-1)*(.10*b3+.14*b4);
    const tHip=.14*b3 + .18*b4 - 1.15*b5 - .16*landCush;
    const tKnee=.22*b3 + .28*b4 + 1.52*b5 + .28*landCush;
    const tAbd=(s>0?-1:1)*(.15*b5);
    _wbRot(m,leadUp,lHip,0,lAbd);_wbRot(m,leadLo,lKnee,0,0);
    _wbRot(m,leadFt,clamp(-(lHip+lKnee)*.55,-.45,.45),0,0);
    _wbRot(m,trlUp,tHip,0,tAbd);_wbRot(m,trlLo,tKnee,0,0);
    _wbRot(m,trlFt,clamp(-(tHip+tKnee)*.55,-.45,.45),0,0);
    const freeArm=s>0?b.armR:b.armL,freeFore=s>0?b.foreR:b.foreL;
    _wbRot(m,freeArm,-.22*(b3+b4+b5),0,(s>0?-1:1)*(.26*(b3+b4+b5)+.05));
    _wbRot(m,freeFore,-.32*(b3+b4+b5),0,0);
    m.g.position.y=hipDrop;
    helperWalker.updateMatrixWorld(true);
    const holdW=_sm(.44,.52,t)*(1-_sm(.88,.96,t));
    if(holdW>.05){
     const railBlend=_sm(.62,.74,t);
     const rxL=s*(1.06+.10*railBlend),ryL=1.08+(gunY+.06-1.08)*railBlend,rzL=-.96+(-1.32+.96)*railBlend;
     _hRail.set(rxL,ryL,rzL).applyMatrix4(boat.matrixWorld);
     const lfX=cos(helper.yaw),lfZ=-sin(helper.yaw);
     if(s>0){_hPl.set(lfX*.5,-.75,lfZ*.5);_ikArm(b.armL,b.foreL,b.handL,_hRail,_hPl);}
     else{_hPr.set(-lfX*.5,-.75,-lfZ*.5);_ikArm(b.armR,b.foreR,b.handR,_hRail,_hPr);}}
    if(t>.88){
     const gw=_sm(.88,.98,t);
     groundHelperFeet(m,.016);
     m.g.position.y=hipDrop*(1-gw)+helper.footLift*gw;}}}
  helperWalker.updateMatrixWorld(true);
 }else if(procHelper.visible){
  const u=procHelper.userData;
  procHelper.position.set(0,(1-u1)*-.26,0);
  procHelper.rotation.x=.18*(b1+b3+b4);
  u.legL.rotation.x=-.92*b3-.2*b5;u.legR.rotation.x=-.92*b5-.2*b4;
  u.armL.rotation.x=-.4*(b3+b4);u.armR.rotation.x=-.65*(b3+b4);}}
function poseHelperBoard(t,o){
 /* === FORWARD-FACING 5-STAGE CLIMB ABOARD (ZERO BACKWARDS MOONWALKING!) ===
    0.00-0.18: Face INWARD toward boat (-s*PI/2), grip radar arch & step up onto gunwale
    0.18-0.38: Pull trailing leg up onto gunwale cap (boat heels slightly!)
    0.38-0.54: Step down onto open aft teak floor facing inward/forward
    0.54-0.82: Turn FORWARD (yaw=0, facing bow!) & walk forward up center aisle past backrests!
    0.82-1.00: Step in front of passenger seat (+0.46, z=+0.12) & sit smoothly into cushion! */
 const m=men[1],s=helper.exitSide,bfx=sin(S.h),bfz=cos(S.h),brx=bfz,brz=-bfx;
 const u1=_sm(0,.18,t),u2=_sm(.18,.38,t),u3=_sm(.38,.54,t),u4=_sm(.54,.82,t),u5=_sm(.82,1,t);
 const b1=_bell(0,.18,t),b2=_bell(.18,.38,t),b3=_bell(.38,.54,t),b5=_bell(.82,1,t);
 const gunY=gy(.22),gapZ=-1.55;
 const outWX=S.x+brx*(s*1.76)+bfx*gapZ,outWZ=S.z+brz*(s*1.76)+bfz*gapZ;
 const beachY=o?max(footGround(o,outWX,outWZ),wave(outWX,outWZ)-1.02):S.y;
 const inYaw=-s*PI*.5; /* faces INWARD toward the boat centerline! */
 let lx=s*1.76,ly=gunY,lz=gapZ,localYaw=inYaw;
 if(t<.18){
  /* approach rail & step 1st leg up toward gunwale */
  lx=s*(1.76-.40*u1);lz=gapZ;ly=gunY;localYaw=inYaw;
 }else if(t<.38){
  /* climb up onto gunwale cap & swing 2nd leg over */
  lx=s*(1.36-.34*u2);lz=gapZ;ly=gunY+.08*b2;localYaw=inYaw;
 }else if(t<.54){
  /* step down onto open aft teak floor */
  lx=s*(1.02-.52*u3);lz=gapZ;ly=gunY+(0.02-gunY)*u3;localYaw=inYaw*(1-u3*.65);
 }else if(t<.82){
  /* walk FORWARD up center aisle past seat backrests to in front of passenger seat! */
  const wx1=s*.50*(1-_sm(0,.42,u4));
  const wx2=m.seatX*_sm(.68,1,u4);
  lx=wx1+wx2;
  lz=gapZ+(.14-gapZ)*u4;
  ly=.02;
  localYaw=inYaw*.35*(1-_sm(0,.28,u4));
 }else{
  /* settle cleanly into passenger seat facing forward! */
  lx=m.seatX;lz=.14*(1-u5);ly=.02*(1-u5);localYaw=0;}
 _hW.set(lx,ly,lz).applyMatrix4(boat.matrixWorld);
 const climbUp=_sm(.05,.32,t);
 const wy=t<.38?(beachY+(_hW.y-beachY)*climbUp+.06*b1):_hW.y;
 helper.pos.set(_hW.x,wy,_hW.z);
 helper.yaw=S.h+localYaw;
 helperWalker.position.copy(helper.pos);
 helperWalker.rotation.y=helper.yaw;
 if(m.isGLB&&m.standBones&&m.seatedQuats&&m.standQuats&&m.seatedRawPos&&m.standRawPos){
  if(m.tHipsRestLocal&&m.bones.hips)m.bones.hips.position.copy(m.tHipsRestLocal);
  m.g.position.set(0,0,0);m.g.rotation.set(0,0,0);
  const b=m.bones;
  if(t<.54){
   m.bones.raw.position.copy(m.standRawPos);
   for(let i=0;i<m.standBones.length;i++)m.standBones[i].quaternion.copy(m.standQuats[i]);
   const leadUp=s>0?b.upR:b.upL,leadLo=s>0?b.loR:b.loL,leadFt=s>0?b.ftR:b.ftL;
   const trlUp=s>0?b.upL:b.upR,trlLo=s>0?b.loL:b.loR,trlFt=s>0?b.ftL:b.ftR;
   const trunkLean=.24*b1+.22*b2+.16*b3;
   const hipTilt=(s>0?-1:1)*(.09*b1-.09*b2+.06*b3);
   _wbRot(m,b.hips,.07*(b1+b2+b3),0,hipTilt);
   if(b.sp0&&b.sp1&&b.sp2){
    _wbRot(m,b.sp0,trunkLean*.35,0,-hipTilt*.4);
    _wbRot(m,b.sp1,trunkLean*.35,0,-hipTilt*.4);
    _wbRot(m,b.sp2,trunkLean*.30,0,0);
   }else{
    const spUse=[b.sp0,b.sp1,b.sp2].filter(Boolean);
    (spUse.length?spUse:[b.sp].filter(Boolean)).forEach(sb=>_wbRot(m,sb,trunkLean/max(1,spUse.length),0,-hipTilt*.5));}
   const headPitch=.18*(b1+b2)-trunkLean*.45;
   if(b.neck)_wbRot(m,b.neck,headPitch*.45,0,0);_wbRot(m,b.hd,headPitch*.55,0,0);
   const lHip=-1.12*b1-.24*b2-.42*b3,lKnee=1.48*b1+.38*b2+.56*b3;
   const tHip=.16*b1-1.14*b2-.18*b3,tKnee=.24*b1+1.50*b2+.32*b3;
   _wbRot(m,leadUp,lHip,0,(s>0?-1:1)*.12*b1);_wbRot(m,leadLo,lKnee,0,0);_wbRot(m,leadFt,clamp(-(lHip+lKnee)*.55,-.45,.45),0,0);
   _wbRot(m,trlUp,tHip,0,(s>0?1:-1)*.14*b2);_wbRot(m,trlLo,tKnee,0,0);_wbRot(m,trlFt,clamp(-(tHip+tKnee)*.55,-.45,.45),0,0);
   const freeArm=s>0?b.armL:b.armR,freeFore=s>0?b.foreL:b.foreR;
   _wbRot(m,freeArm,-.20*(b1+b2+b3),0,(s>0?1:-1)*(.24*(b1+b2+b3)+.04));_wbRot(m,freeFore,-.30*(b1+b2+b3),0,0);
   helperWalker.updateMatrixWorld(true);
   /* steady hand grips radar arch upright while climbing up & down into cockpit! */
   const holdW=_sm(.04,.12,t)*(1-_sm(.46,.54,t));
   if(holdW>.05){
    const archB=_sm(.18,.34,t);
    _hRail.set(s*(1.15-.09*archB),(gunY+.06)+(1.08-(gunY+.06))*archB,-1.32+(-.96+1.32)*archB).applyMatrix4(boat.matrixWorld);
    const lfX=cos(helper.yaw),lfZ=-sin(helper.yaw);
    if(s>0){_hPr.set(-lfX*.5,-.75,-lfZ*.5);_ikArm(b.armR,b.foreR,b.handR,_hRail,_hPr);}
    else{_hPl.set(lfX*.5,-.75,lfZ*.5);_ikArm(b.armL,b.foreL,b.handL,_hRail,_hPl);}}
  }else if(t<.82){
   /* walking FORWARD up center aisle! */
   m.bones.raw.position.copy(m.standRawPos);
   for(let i=0;i<m.standBones.length;i++)m.standBones[i].quaternion.copy(m.standQuats[i]);
   const wp=((t-.54)/.28)*PI*4.5,wAmp=sin(clamp((t-.54)/.05,0,1)*PI*.5)*sin(clamp((.82-t)/.05,0,1)*PI*.5);
   _wbRot(m,b.hips,0,sin(wp)*.07*wAmp,cos(wp)*.035*wAmp);
   _wbRot(m,b.sp,.06*wAmp,-sin(wp)*.08*wAmp,0);
   _wbRot(m,b.upL,-.36*sin(wp)*wAmp,0,.02);_wbRot(m,b.upR,-.36*sin(wp+PI)*wAmp,0,-.02);
   _wbRot(m,b.loL,pow(max(0,sin(wp-2.2)),1.3)*.70*wAmp,0,0);
   _wbRot(m,b.loR,pow(max(0,sin(wp+PI-2.2)),1.3)*.70*wAmp,0,0);
   _wbRot(m,b.armL,.28*sin(wp)*wAmp,0,.04);_wbRot(m,b.armR,.28*sin(wp+PI)*wAmp,0,-.04);
  }else{
   /* sitting smoothly down into passenger chair facing forward! */
   m.bones.raw.position.lerpVectors(m.standRawPos,m.seatedRawPos,u5);
   for(let i=0;i<m.standBones.length;i++)m.standBones[i].quaternion.copy(m.standQuats[i]).slerp(m.seatedQuats[i],u5);
   _applyWbAdditive(m,b.sp,.30*b5,0,0);
   if(b.hd)_applyWbAdditive(m,b.hd,-.20*b5,0,0);
   _applyWbAdditive(m,b.armL,.18*b5,0,.14*b5);_applyWbAdditive(m,b.armR,.18*b5,0,-.14*b5);}
  helperWalker.updateMatrixWorld(true);
 }else if(procHelper.visible){
  const u=procHelper.userData;
  procHelper.position.set(0,u5*-.26,0);
  procHelper.rotation.x=.18*(b1+b2+b5);
  u.legL.rotation.x=-.9*b1-.2*b3;u.legR.rotation.x=-.9*b2-.2*b3;
  u.armL.rotation.x=-.4*(b1+b2);u.armR.rotation.x=-.65*(b1+b2);}}
function deployHelper(){
 if(!onFoot||!footIsle||crashFallT>0||capBoard.state!=='none')return;
 const o=footIsle;
 if(boatAuto){boatAuto=null;resetPassengerSeat();}
 helper.summonPending=false;helper.nextGoal=null;helper.loungeTarget=null;helper.shopTarget=null;
 if(helper.active&&helper.state!=='return'&&helper.state!=='board'&&helper.state!=='follow'&&helper.state!=='shopChill'&&helper.state!=='walkToShop')return;
 const bfx=sin(S.h),bfz=cos(S.h),brx=bfz,brz=-bfx;
 if(!helper.active){
  const gPort=footGround(o,S.x+brx*1.76-bfx*1.55,S.z+brz*1.76-bfz*1.55);
  const gStbd=footGround(o,S.x-brx*1.76-bfx*1.55,S.z-brz*1.76-bfz*1.55);
  helper.exitSide=(gPort<-.85&&gStbd>gPort+.25)?-1:1;
  helper.exitT=0;helper.exitStep=0;
  helper.vx=helper.vz=0;helper.walkPh=0;helper.walkW=0;helper.pushW=0;helper.footLift=0;helper.stepDist=0;helper.lastRoleToast='';
  const m=men[1];
  if(m.isGLB&&m.standBones&&m.seatedQuats&&m.seatedRawPos){
   if(m.mcActs)for(const k in m.mcActs)m.mcActs[k].setEffectiveWeight(0);
   if(m.tHipsRestLocal&&m.bones.hips)m.bones.hips.position.copy(m.tHipsRestLocal);
   m.standBones.forEach((b,i)=>b.quaternion.copy(m.seatedQuats[i]));
   m.bones.raw.position.copy(m.seatedRawPos);
   m.g.position.set(0,0,0);m.g.rotation.set(0,0,0);
   helperWalker.add(m.g);procHelper.visible=false;helperWalker.visible=true;
  }else{procMen[1].g.visible=false;procHelper.visible=true;helperWalker.visible=true;}
  boat.updateMatrixWorld();
  poseHelperDisembark(0,o);
  helper.active=true;helper.state='exit';
 }else if(helper.state==='board'){
  helper.exitT=max(0,1-helper.exitT);helper.state='exit';
 }else{
  helper.state='approach';}
 helper.roleCool=0;helper.isPushing=false;
 if(AC)tone(620,0,.14,.1,780);
 toast('Crew climbing out of OW·01 to get ready!');}
function returnHelperToBoat(immediate){
 if(!helper.active)return;
 if(!immediate){clearPartnerDrink();helper.isPushing=false;if(helper.state==='lounging'||helper.state==='loungeEnter'){helper.nextGoal='return';helper.state='loungeExit';helper.loungeT=0;helper.lStep=0;}else if(helper.state==='exit'){helper.nextGoal='return';}else if(helper.state!=='board'){helper.state='return';helper.stuckT=0;helper.detourT=0;}return;}
 const doSummon=helper.summonPending;
 helper.active=false;helper.state='seated';helper.isPushing=false;helper.pushW=0;helper.walkW=0;helper.footLift=0;helper.exitT=0;helper.summonPending=false;helper.loungeTarget=null;helper.loungeT=0;helper.lStep=0;helper.shopTarget=null;helper.nextGoal=null;clearPartnerDrink();
 resetPassengerSeat();
 procHelper.visible=false;helperWalker.visible=false;
 if(doSummon&&onFoot&&footIsle&&!boatDamaged&&shoreOf(footIsle,S.x,S.z)>=.8)summonBoat();}
function animateHelper(dt,actSpd,pushActive,isExerting){
 const m=men[1];
 helper.pushW+=((pushActive?1:0)-helper.pushW)*min(1,dt*8.5);
 const pw=helper.pushW;
 if(pw>.15){
  /* === ADAPTIVE PUSH / PULL POSTURE: waits upright ready until captain pulls, then heaves with full force! === */
  const exert=isExerting?1:0,isPull=helper.action==='pull';
  const moving=exert&&(actSpd>.08||hypot(S.vx,S.vz)>.10);
  helper.walkW+=((moving?1:0)-helper.walkW)*min(1,dt*7);
  const w=helper.walkW,shBoost=K.sh?1.15:1;
  helper.walkPh=(helper.walkPh+dt*(exert?(moving?max(1.9,actSpd*2.5+hypot(S.vx,S.vz)*2.1):2.3):0)*shBoost)%(PI*2);
  helper.heave=exert?sin(helper.walkPh*2-.3)*(.55+.45*w)*pw:0;
  if(m.isGLB&&m.standBones&&m.standParentInv){
   if(m.mcActs)for(const k in m.mcActs)m.mcActs[k].setEffectiveWeight(0);
   if(m.tHipsRestLocal&&m.bones.hips)m.bones.hips.position.copy(m.tHipsRestLocal);
   m.bones.raw.position.copy(m.standRawPos);
   m.g.rotation.set(0,0,0);
   m.standBones.forEach((b,i)=>b.quaternion.copy(m.standQuats[i]));
   const b=m.bones,pL=helper.walkPh,pR=helper.walkPh+PI;
   const surge=max(0,helper.heave)*.05;
   const lean=isPull?(-(exert?.20:.04)*pw-surge):((exert?(.24+.05*w):.05)*pw+surge);
   const hipP=isPull?(-(exert?.07:.015)*pw-surge*.25):((exert?.07:.015)*pw+surge*.25);
   _wbRot(m,b.hips,hipP,sin(pL)*.06*w,cos(pL)*.03*w);
   if(b.sp0&&b.sp1&&b.sp2){
    _wbRot(m,b.sp0,lean*.34,-sin(pL)*.025*w,0);
    _wbRot(m,b.sp1,lean*.36,-sin(pL)*.025*w,0);
    _wbRot(m,b.sp2,lean*.30,0,0);
   }else{
    const sList=[b.sp0,b.sp1,b.sp2].filter(Boolean);
    const spUse=sList.length?sList:[b.sp].filter(Boolean);
    spUse.forEach(sb=>_wbRot(m,sb,lean/spUse.length,0,0));}
   if(b.shL)_wbRot(m,b.shL,(isPull?-.08:.10)*pw*exert,0,0);
   if(b.shR)_wbRot(m,b.shR,(isPull?-.08:.10)*pw*exert,0,0);
   /* when waiting ready, glance toward captain so she looks attentive! */
   let headY=0;
   if(!exert){
    const toCap=atan2(footPos.x-helper.pos.x,footPos.z-helper.pos.z);
    headY=clamp(atan2(sin(toCap-helper.yaw),cos(toCap-helper.yaw)),-.75,.75)*.7;}
   const hLift=-(hipP+lean)*.75;
   if(b.neck)_wbRot(m,b.neck,hLift*.45,headY*.4,0);_wbRot(m,b.hd,hLift*.55,headY*.6,0);
   /* whole body tips from the ankles so its weight loads the rope */
   const hb=pw*exert,st=exert;
   const hLean=hb*(.2+.42*st+.05*pullHeave);
   m.g.rotation.x=hLean;
   /* foot stays planted for 65% of the cycle, then swings through quickly */
   const gait=p=>{const c=(p/(PI*2))%1,k=c<.65?c/.65:(c-.65)/.35,e=k*k*(3-2*k);
    return c<.65?[-.55+1.15*k,.9*(1-e)+.06]:[.6-1.15*e,.06+.84*e+sin(PI*k)*.9];};
   const leg=(p,brace,knee)=>{const g=gait(p),a=brace*(1-w)+g[0]*w,bend=knee*(1-w)+g[1]*w;
    return[(a-hLean)*hb-.36*sin(p)*w*(1-hb),bend*hb+max(.06,sin(p-2.15)*.7)*w*(1-hb)];};
   const[uL,lL]=leg(pL,-.45,.8),[uR,lR]=leg(pR,.6,.12);
   _wbRot(m,b.upL,uL,0,.04);_wbRot(m,b.upR,uR,0,-.04);
   _wbRot(m,b.loL,lL,0,0);_wbRot(m,b.loR,lR,0,0);
   _wbRot(m,b.ftL,clamp(-(hipP+uL+lL)*.75,-.42,.42),0,0);
   _wbRot(m,b.ftR,clamp(-(hipP+uR+lR)*.75,-.42,.42),0,0);
   groundHelperFeet(m,dt);
   const lfX=cos(helper.yaw),lfZ=-sin(helper.yaw);
   const dDot=(helper.contactL.x-helper.contactR.x)*lfX+(helper.contactL.z-helper.contactR.z)*lfZ;
   const tL=dDot>=0?helper.contactL:helper.contactR;
   const tR=dDot>=0?helper.contactR:helper.contactL;
   _hPl.set(lfX*(isPull?.38:.55),-.82,lfZ*(isPull?.38:.55));
   _hPr.set(-lfX*(isPull?.38:.55),-.82,-lfZ*(isPull?.38:.55));
   _ikArm(b.armL,b.foreL,b.handL,tL,_hPl);
   _ikArm(b.armR,b.foreR,b.handR,tR,_hPr);
   const fCurl=helper.gripKind==='pipe'||helper.gripKind==='bar'?.78:-.12;
   if(m.fingerIdx)for(const[fi,fw]of m.fingerIdx){
    _dq.setFromAxisAngle(_gxAx,fCurl*fw);
    m.standBones[fi].quaternion.copy(m.standQuats[fi]).multiply(_dq);}
   helperWalker.updateMatrixWorld(true);
  }else if(procHelper.visible){
   const u=procHelper.userData;
   procHelper.rotation.x=(isPull?-.22:.28)*pw*(exert?1:.2);
   u.legL.rotation.x=-.30*pw*exert-.28*sin(helper.walkPh)*helper.walkW;u.legR.rotation.x=.24*pw*exert+.28*sin(helper.walkPh)*helper.walkW;
   u.armL.rotation.x=-1.35;u.armR.rotation.x=-1.35;procHelper.position.set(0,-.04*pw*exert,0);}
  return;}
 /* walking/jogging around the boat using fixed upright Xbot MoCap */
 if(m.isGLB&&m.walkMixer&&m.mcActs){
  m.bones.raw.position.copy(m.standRawPos);
  m.g.rotation.set(0,0,0);
  const wT=actSpd>.2?clamp(actSpd/2.9,.3,1):0,iT=max(0,1-wT);
  m.mcIdleW=(m.mcIdleW||0)+(iT-(m.mcIdleW||0))*min(1,dt*9);
  m.mcWalkW=(m.mcWalkW||0)+(wT-(m.mcWalkW||0))*min(1,dt*9);
  const s=max(1e-4,m.mcIdleW+m.mcWalkW);
  if(m.mcActs.idle)m.mcActs.idle.setEffectiveWeight(m.mcIdleW/s);
  if(m.mcActs.walk){m.mcActs.walk.setEffectiveWeight(m.mcWalkW/s);m.mcActs.walk.timeScale=clamp(actSpd/2.2,.75,1.5);}
  if(m.mcActs.run)m.mcActs.run.setEffectiveWeight(0);
  m.walkMixer.update(dt);
  groundHelperFeet(m,dt);
  return;}
 const mv=actSpd>.2;helper.walkW+=((mv?1:0)-helper.walkW)*min(1,dt*8);
 helper.walkPh=(helper.walkPh+dt*5.8*max(.2,helper.walkW))%(PI*2);
 const pL=helper.walkPh,pR=helper.walkPh+PI,w=helper.walkW;
 if(m.isGLB&&m.standBones&&m.standParentInv){
  const b=m.bones;
  _wbRot(m,b.hips,0,sin(pL)*.06*w,cos(pL)*.03*w);_wbRot(m,b.sp,.05*w,-sin(pL)*.08*w,0);
  _wbRot(m,b.upL,-.36*sin(pL)*w,0,.02);_wbRot(m,b.upR,-.36*sin(pR)*w,0,-.02);
  _wbRot(m,b.loL,pow(max(0,sin(pL-2.3)),1.3)*.75*w,0,0);_wbRot(m,b.loR,pow(max(0,sin(pR-2.3)),1.3)*.75*w,0,0);
  _wbRot(m,b.armL,.32*sin(pL)*w,0,.04);_wbRot(m,b.armR,.32*sin(pR)*w,0,-.04);
  groundHelperFeet(m,dt);
 }else if(procHelper.visible){
  const u=procHelper.userData;procHelper.rotation.x=0;procHelper.position.set(0,0,0);
  u.legL.rotation.x=-.38*sin(pL)*w;u.legR.rotation.x=-.38*sin(pR)*w;u.armL.rotation.x=.32*sin(pL)*w;u.armR.rotation.x=.32*sin(pR)*w;}}
/* Realistic 4-stage biomechanical beach chair sit-down & stand-up physics (zero stiff sliding!) */
function poseLoungeMotion(m,rootObj,yaw,phase,t,outerSign,hasDrink,isPartner,procNode){
 const sipUp=isPartner?(partnerSipT>0?Math.pow(sin(clamp((2.05-partnerSipT)/2.05,0,1)*PI),.7):0):(sipT>0?Math.pow(sin(clamp((1.95-sipT)/1.95,0,1)*PI),.7):0);
 const br=sin(time*(isPartner?1.65:1.55)+(isPartner?1.1:0))*.017;
 let glance=0,lookSide=0;
 if(phase==='lounging'){
  const withPair=helper.active&&helper.state==='lounging'&&rest.state==='lounging';
  glance=withPair?(cheersT>0?.65:pow(max(0,sin(time*.38+(isPartner?1.2:.6))),6)*.55):0;
  lookSide=isPartner?(sin(time*.31+.8)*.18*(1-glance)-.46*glance):(sin(time*.36)*.22*(1-glance)+.44*glance+rest.camOrbit*.06*(1-glance));
 }
 const u=phase==='lounging'?0:phase==='exit'?clamp(t,0,1):clamp(1-t,0,1);
 const s1=_sm(0,.28,u), s2=_sm(.26,.58,u), s3=_sm(.56,.86,u), s4=_sm(.84,1,u);
 const standAmt=_sm(.58,.90,u);
 const recline=1-s1;
 const sidePivot=s2*(1-s4*.15)*outerSign*1.36;
 const fwdLean=sin(clamp((u-.50)/.46,0,1)*PI)*.34 + s1*(1-s3)*.12;
 const hipPitch=-.74*recline + fwdLean;
 const spFlex=-.18*recline + fwdLean*.45 + br*(1-standAmt*.4);
 const thighBend=-(isPartner?1.02:1.04)*recline - 1.32*(s1*(1-s3)) - .25*(s3*(1-s4));
 const kneeBendL=(isPartner?.72:.21)*recline + 1.48*(s2*(1-s3)) + .18*(s3*(1-s4));
 const kneeBendR=(isPartner?.19:.75)*recline + 1.48*(s2*(1-s3)) + .18*(s3*(1-s4));
 const footTilt=.45*recline - .12*(s2*(1-s3));
 const hipY=0.52*(1-standAmt);
 const seatZ=-0.14*(1-s2);

 if(m.isGLB&&m.standBones&&m.standParentInv){
  if(m.mcActs)for(const k in m.mcActs)m.mcActs[k].setEffectiveWeight(0);
  if(m.tHipsRestLocal&&m.bones.hips)m.bones.hips.position.copy(m.tHipsRestLocal);
  m.bones.raw.position.copy(m.standRawPos);
  m.standBones.forEach((bn,i)=>bn.quaternion.copy(m.standQuats[i]));
  const b=m.bones;
  _wbRot(m,b.hips,hipPitch,sidePivot,0);
  if(b.sp0&&b.sp1&&b.sp2){
   _wbRot(m,b.sp0,spFlex*.28,0,0);
   _wbRot(m,b.sp1,spFlex*.34,0,0);
   _wbRot(m,b.sp2,spFlex*.38,0,0);
  }else if(b.sp)_wbRot(m,b.sp,spFlex,0,0);
  const headCounter=.35*recline - fwdLean*.45;
  if(b.neck)_wbRot(m,b.neck,headCounter,lookSide*.4*(1-sipUp),0);
  if(b.hd)_wbRot(m,b.hd,headCounter+sipUp*.18*(1-s1),lookSide*.6*(1-sipUp),0);
  _wbRot(m,b.upL,thighBend-(isPartner?.12:-.08)*recline,0,.05*recline);
  _wbRot(m,b.upR,thighBend-(isPartner?-.12:.12)*recline,0,-.05*recline);
  _wbRot(m,b.loL,kneeBendL,0,0);
  _wbRot(m,b.loR,kneeBendR,0,0);
  _wbRot(m,b.ftL,footTilt,0,0);
  _wbRot(m,b.ftR,footTilt,0,0);
  const brace=sin(clamp((u-.05)/.75,0,1)*PI);
  if(brace>.08){
   _wbRot(m,b.armL,-.35*brace,0,.18*brace);_wbRot(m,b.foreL,-.65*brace,0,0);
   if(!hasDrink){_wbRot(m,b.armR,-.35*brace,0,-.18*brace);_wbRot(m,b.foreR,-.65*brace,0,0);}
  }
  m.g.position.set(0,0,0);rootObj.updateMatrixWorld(true);
  if(b.upL&&b.upR){
   const h=b.upL.getWorldPosition(V3(0,0,0)).add(b.upR.getWorldPosition(V3(0,0,0))).multiplyScalar(.5);
   rootObj.worldToLocal(h);
   const cushionBlend=1-standAmt;
   m.g.position.set(-h.x*cushionBlend,(hipY-h.y)*cushionBlend,(seatZ-h.z)*cushionBlend);
   rootObj.updateMatrixWorld(true);}
  if(recline>.45){
   _armRest(m,'left',recline,rootObj,yaw);
   if(!hasDrink)_armRest(m,'right',recline,rootObj,yaw);
  }
 }else if(procNode&&procNode.visible){
  const u0=procNode.userData;
  procNode.rotation.set(hipPitch*.85,sidePivot*.7,0);
  procNode.position.set(0,-.48*(1-standAmt),0);
  u0.legL.rotation.x=thighBend*.85;u0.legR.rotation.x=thighBend*.85;
  u0.armL.rotation.x=-.35*(1-standAmt);u0.armR.rotation.x=(-.38-sipUp*1.1)*(1-standAmt);
 }}
function poseHelperLounge(dt,sitBlend,phase='lounging',rawT=1){
 poseLoungeMotion(men[1],helperWalker,helper.yaw,phase,phase==='lounging'?1:rawT,helper.loungeTarget?(helper.loungeTarget.side||1):1,!!partnerDrink,true,procHelper);}
function stepHelper(dt,o,mx,mz,ml,groundFrac,capPulling){
 if(!helper.active||!o)return;
 /* === PHASE A: CLIMBING OUT OF THE BOAT === */
 if(helper.state==='exit'){
  helper.isPushing=false;
  helper.exitT=min(1,helper.exitT+dt/3.1);
  poseHelperDisembark(helper.exitT,o);
  const wdD=max(0,wave(helper.pos.x,helper.pos.z)-footGround(o,helper.pos.x,helper.pos.z));
  const sType=footSurfType(o,helper.pos.x,helper.pos.z,wdD);
  if(helper.exitStep===0&&helper.exitT>=.18){helper.exitStep=1;footstepSound('wood',.72,false);}
  if(helper.exitStep===1&&helper.exitT>=.34){helper.exitStep=2;footstepSound('wood',.74,false);}
  if(helper.exitStep===2&&helper.exitT>=.54){helper.exitStep=3;footstepSound('wood',.95,true);pullRockV+=helper.exitSide*.52;}
  if(helper.exitStep===3&&helper.exitT>=.80){
   helper.exitStep=4;footstepSound(sType,.95,true);
   if(wdD<.12&&typeof sandGrain==='function')for(let k=0;k<6;k++)sandGrain(helper.pos.x,helper.pos.y+.04,helper.pos.z,random()*1.4-.7,.6+random()*1.1,random()*1.4-.7,helper.pos.y-.04);}
  if(helper.exitStep===4&&helper.exitT>=.95){
   helper.exitStep=5;footstepSound(sType,1.05,true);pullRockV-=helper.exitSide*.38;
   if(wdD<.12&&sType!=='wood'&&typeof stampFootprint==='function'){stampFootprint(o,helper.pos.x-cos(helper.yaw)*.12,helper.pos.z+sin(helper.yaw)*.12,helper.yaw,-1,1.05,.92);stampFootprint(o,helper.pos.x+cos(helper.yaw)*.12,helper.pos.z-sin(helper.yaw)*.12,helper.yaw,1,1.05,.92);}else if(wdD>.04&&typeof spawnWaterEntrySplash==='function'){spawnWaterEntrySplash(helper.pos.x,wave(helper.pos.x,helper.pos.z),helper.pos.z,helper.yaw,2.0,false);}
   if(wdD<.12&&typeof sandGrain==='function')for(let k=0;k<8;k++)sandGrain(helper.pos.x,helper.pos.y+.04,helper.pos.z,random()*1.6-.8,.7+random()*1.2,random()*1.6-.8,helper.pos.y-.04);}
  if(helper.exitT>=1){helper.state=helper.nextGoal||(helper.loungeTarget?'walkToLounge':helper.shopTarget?'walkToShop':'approach');helper.vx=helper.vz=0;helper.walkW=0;helper.stuckT=0;helper.detourT=0;helper.lastProgX=helper.pos.x;helper.lastProgZ=helper.pos.z;}
  return;}
 /* === PHASE B: FORWARD-FACING CLIMB BACK INTO THE BOAT (ZERO MOONWALKING!) === */
 if(helper.state==='board'){
  helper.isPushing=false;
  helper.exitT=min(1,helper.exitT+dt/2.9);
  poseHelperBoard(helper.exitT,o);
  if(helper.exitStep===0&&helper.exitT>=.22){helper.exitStep=1;footstepSound('wood',.9,true);pullRockV+=helper.exitSide*.42;}
  if(helper.exitStep===1&&helper.exitT>=.48){helper.exitStep=2;footstepSound('wood',.8,false);pullRockV-=helper.exitSide*.30;}
  if(helper.exitStep===2&&helper.exitT>=.68){helper.exitStep=3;footstepSound('wood',.72,false);}
  if(helper.exitT>=1){const pend=helper.summonPending;returnHelperToBoat(true);if(!pend)toast('Crew back aboard OW·01');}
  return;}
 /* === PHASE C: PARTNER WALKING TO BEACH LOUNGER & RELAXING WITH DRINKS === */
 if(partnerSipT>0)partnerSipT=max(0,partnerSipT-dt);
 if(cheersT>0)cheersT=max(0,cheersT-dt);
 const _walkPartnerTo=(tgtX,tgtZ,stopDist,maxSpd=4.8,shoreRing=true)=>{
  const dx0=tgtX-helper.pos.x,dz0=tgtZ-helper.pos.z,d=hypot(dx0,dz0);
  if(d<stopDist)return{arrived:true,d,hSpd:0};
  const prevX=helper.pos.x,prevZ=helper.pos.z;
  let navX=tgtX,navZ=tgtZ;
  if(shoreRing&&d>18){
   const aCur=atan2(helper.pos.z-o.z,helper.pos.x-o.x),aTgt=atan2(tgtZ-o.z,tgtX-o.x);
   const aDiff=atan2(sin(aTgt-aCur),cos(aTgt-aCur));
   const midG=footGround(o,(helper.pos.x+tgtX)*.5,(helper.pos.z+tgtZ)*.5);
   if(abs(aDiff)>.40||midG>3.2){
    const stepA=aCur+clamp(aDiff,-.24,.24);
    const ringR=edge(o,stepA)*.86;
    navX=o.x+cos(stepA)*ringR;navZ=o.z+sin(stepA)*ringR;
   }
  }
  const ndx=navX-helper.pos.x,ndz=navZ-helper.pos.z,nd=max(1e-4,hypot(ndx,ndz));
  let dirX=ndx/nd,dirZ=ndz/nd;
  const lookAhead=min(3.8,d);
  let avX=0,avZ=0;
  for(const c of o.cols){
   const cr=c.t==='obb'?hypot(c.hw,c.hd):(c.r||.5);
   const ox=c.x-helper.pos.x,oz=c.z-helper.pos.z,od=hypot(ox,oz);
   const clearR=cr+.98;
   if(od>clearR+lookAhead||od<1e-4)continue;
   const proj=ox*dirX+oz*dirZ;
   if(proj<-.4||proj>lookAhead+cr)continue;
   const lat=ox*(-dirZ)+oz*dirX;
   if(abs(lat)<clearR){
    const side=lat>=0?-1:1;
    const wt=clamp(1-(od-cr)/(lookAhead+.8),.25,1.3)*(1-abs(lat)/clearR+.45);
    avX+=(-dirZ*side*1.38-(ox/od)*.55)*wt;
    avZ+=(dirX*side*1.38-(oz/od)*.55)*wt;
   }
  }
  {const ox=S.x-helper.pos.x,oz=S.z-helper.pos.z,od=hypot(ox,oz);
   if(od<5.8&&od>1e-4&&(ox*dirX+oz*dirZ)>0){
    const side=(ox*(-dirZ)+oz*dirX)>=0?-1:1,wt=clamp((5.8-od)/3.2,0,1.4);
    avX+=(-dirZ*side*1.4-(ox/od)*.6)*wt;avZ+=(dirX*side*1.4-(oz/od)*.6)*wt;}}
  if(helper.detourT>0){
   helper.detourT=max(0,helper.detourT-dt);
   avX+=-dirZ*helper.detourSign*1.85;avZ+=dirX*helper.detourSign*1.85;
  }
  dirX+=avX;dirZ+=avZ;
  const dl=max(1e-4,hypot(dirX,dirZ));dirX/=dl;dirZ/=dl;
  const spdH=min(maxSpd,d>10?maxSpd:d>4?3.5:max(1.5,d*2.0));
  helper.vx+=(dirX*spdH-helper.vx)*min(1,dt*9.5);
  helper.vz+=(dirZ*spdH-helper.vz)*min(1,dt*9.5);
  helper.pos.x+=helper.vx*dt;helper.pos.z+=helper.vz*dt;
  resolveCols(o,helper.pos,.42);resolveBoatCol(helper.pos,.50);
  helper.pos.y=max(footGround(o,helper.pos.x,helper.pos.z),wave(helper.pos.x,helper.pos.z)-1.02);
  const hMove=hypot(helper.pos.x-prevX,helper.pos.z-prevZ),hSpd=hMove/max(dt,1e-4);
  if(hSpd>.18){
   const ty=atan2(helper.pos.x-prevX,helper.pos.z-prevZ);
   helper.yaw+=atan2(sin(ty-helper.yaw),cos(ty-helper.yaw))*min(1,dt*9);}
  helper.stuckT=(helper.stuckT||0)+dt;
  if(helper.stuckT>=.55){
   const prog=hypot(helper.pos.x-(helper.lastProgX||0),helper.pos.z-(helper.lastProgZ||0));
   helper.lastProgX=helper.pos.x;helper.lastProgZ=helper.pos.z;helper.stuckT=0;
   if(prog<.40){helper.detourSign=-(helper.detourSign||1);helper.detourT=1.25;}
  }
  helperWalker.position.copy(helper.pos);helperWalker.rotation.y=helper.yaw;
  helper.stepDist+=hMove;
  if(helper.stepDist>=.74){helper.stepDist-=.74;const wdH=max(0,wave(helper.pos.x,helper.pos.z)-footGround(o,helper.pos.x,helper.pos.z));footstepSound(footSurfType(o,helper.pos.x,helper.pos.z,wdH),.65,false);}
  animateHelper(dt,hSpd,false,false);
  return{arrived:false,d,hSpd};
 };
 if(helper.state==='walkToShop'){
  const st=helper.shopTarget;if(!st){helper.state='return';return;}
  const res=_walkPartnerTo(st.x,st.z,.72,3.7,false);
  if(res.arrived){
   helper.state='shopChill';helper.vx=helper.vz=0;partnerAutoSipT=4.5;
   if(!partnerDrink)equipPartnerDrink(CAFE_DRINKS[1]);
  }
  syncPartnerDrinkTransform();
  return;}
 if(helper.state==='shopChill'){
  const st=helper.shopTarget;
  const dCap=hypot(footPos.x-helper.pos.x,footPos.z-helper.pos.z);
  const tgtYaw=dCap<7?atan2(footPos.x-helper.pos.x,footPos.z-helper.pos.z):(st?st.yaw:helper.yaw);
  helper.yaw+=atan2(sin(tgtYaw-helper.yaw),cos(tgtYaw-helper.yaw))*min(1,dt*3.5);
  helperWalker.position.copy(helper.pos);helperWalker.rotation.y=helper.yaw;
  animateHelper(dt,0,false,false);
  if(partnerDrink&&partnerSipT<=0){
   partnerAutoSipT-=dt;
   if(partnerAutoSipT<=0){partnerAutoSipT=8.5+random()*5;partnerSipT=2.05;}}
  syncPartnerDrinkTransform();
  return;}
 if(helper.state==='follow'){
  if(rest.state!=='none'&&rest.spot){
   const freeSeat=findNearestFreeSeat(o,rest.spot.x,rest.spot.z,16,rest.spot.groupId,'helper');
   if(freeSeat){helper.loungeTarget=freeSeat;helper.state='walkToLounge';return;}
  }
  const compX=footPos.x-sin(footYaw)*1.65+cos(footYaw)*1.35;
  const compZ=footPos.z-cos(footYaw)*1.65-sin(footYaw)*1.35;
  const dCap=hypot(footPos.x-helper.pos.x,footPos.z-helper.pos.z);
  if(dCap>2.55){
   _walkPartnerTo(compX,compZ,1.4,dCap>7?6.2:4.2,false);
  }else{
   helper.vx*=exp(-8*dt);helper.vz*=exp(-8*dt);
   const faceCap=atan2(footPos.x-helper.pos.x,footPos.z-helper.pos.z);
   helper.yaw+=atan2(sin(faceCap-helper.yaw),cos(faceCap-helper.yaw))*min(1,dt*4);
   helperWalker.position.copy(helper.pos);helperWalker.rotation.y=helper.yaw;
   animateHelper(dt,0,false,false);
  }
  if(partnerDrink)syncPartnerDrinkTransform();
  return;}
 if(helper.state==='walkToLounge'){
  let sp=helper.loungeTarget;
  if(!sp||isSeatTaken(sp,'helper')){
   sp=sp?findNearestFreeSeat(o,sp.x,sp.z,16,sp.groupId,'helper'):null;
   helper.loungeTarget=sp;
   if(!sp){helper.state='follow';return;}
  }
  const sSide=sp.side||1;
  const outX=sSide*cos(sp.yaw),outZ=-sSide*sin(sp.yaw);
  const apprX=sp.x+outX*.86+sin(sp.yaw)*.14,apprZ=sp.z+outZ*.86+cos(sp.yaw)*.14;
  const dChair=hypot(sp.x-helper.pos.x,sp.z-helper.pos.z);
  const res=_walkPartnerTo(apprX,apprZ,.95,5.0,true);
  if(res.arrived||dChair<1.15){
   helper.state='loungeEnter';helper.loungeT=0;helper.lStep=0;helper.vx=helper.vz=0;helper.stuckT=0;helper.detourT=0;
   helper.lStartX=helper.pos.x;helper.lStartZ=helper.pos.z;helper.lStartY=helper.pos.y;helper.lStartYaw=helper.yaw;
  }
  return;}
 if(helper.state==='loungeEnter'){
  const sp=helper.loungeTarget;if(!sp){helper.state='return';return;}
  if(isSeatTaken(sp,'helper')){
   const alt=findNearestFreeSeat(o,sp.x,sp.z,16,sp.groupId,'helper');
   if(alt){helper.loungeTarget=alt;helper.state='walkToLounge';helper.loungeT=0;return;}
   helper.loungeTarget=null;helper.state='follow';return;
  }
  helper.loungeT=min(1,helper.loungeT+dt/1.35);
  const moveU=_sm(0,.42,helper.loungeT);
  helper.pos.set(helper.lStartX+(sp.x-helper.lStartX)*moveU,helper.lStartY+(sp.y-helper.lStartY)*moveU,helper.lStartZ+(sp.z-helper.lStartZ)*moveU);
  helper.yaw=helper.lStartYaw+atan2(sin(sp.yaw-helper.lStartYaw),cos(sp.yaw-helper.lStartYaw))*_sm(0,.35,helper.loungeT);
  helperWalker.position.copy(helper.pos);helperWalker.rotation.y=helper.yaw;
  poseHelperLounge(dt,1,'enter',helper.loungeT);
  if(helper.loungeT>=1){
   helper.state='lounging';helper.loungeT=0;partnerAutoSipT=5.5;
   const pDrink=(heldDrink&&heldDrink.id==='mango')?CAFE_DRINKS[0]:CAFE_DRINKS[1];
   equipPartnerDrink(pDrink);
   if(!heldDrink){
    equipDrink(CAFE_DRINKS[0]);
    chime(2);toast(`Michelle brought ${CAFE_DRINKS[0].n} & ${pDrink.n}! [E/F] Cheers & Sip · [T] Sun/Moon`);
   }else{
    chime(2);toast(`Michelle joined you with ${pDrink.n}! [E/F] Cheers & Sip together · [T] Sun/Moon`);}
  }
  syncPartnerDrinkTransform();
  return;}
 if(helper.state==='lounging'){
  const sp=helper.loungeTarget;if(!sp){helper.state='loungeExit';helper.loungeT=0;helper.lStep=0;return;}
  helper.pos.set(sp.x,sp.y,sp.z);helper.yaw=sp.yaw;
  helperWalker.position.copy(helper.pos);helperWalker.rotation.y=helper.yaw;
  poseHelperLounge(dt,1,'lounging',1);
  if(partnerDrink&&partnerSipT<=0){
   partnerAutoSipT-=dt;
   if(partnerAutoSipT<=0){partnerAutoSipT=8.5+random()*4.5;partnerSipT=2.05;}}
  syncPartnerDrinkTransform();
  return;}
 if(helper.state==='loungeExit'){
  const sp=helper.loungeTarget;
  helper.loungeT=min(1,helper.loungeT+dt/1.55);
  if(sp){
   const sSide=sp.side||1;
   const sideX=sSide*cos(sp.yaw),sideZ=-sSide*sin(sp.yaw);
   const stepOut=_sm(.54,.96,helper.loungeT);
   const outX=sp.x+sideX*(.84*stepOut)+sin(sp.yaw)*(.16*stepOut);
   const outZ=sp.z+sideZ*(.84*stepOut)+cos(sp.yaw)*(.16*stepOut);
   helper.pos.set(outX,max(sp.y,footGround(o,outX,outZ)),outZ);
   helperWalker.position.copy(helper.pos);helperWalker.rotation.y=sp.yaw;}
  poseHelperLounge(dt,1,'exit',helper.loungeT);
  if(helper.lStep===0&&helper.loungeT>=.54){helper.lStep=1;footstepSound('sand',.7,false);}
  if(helper.loungeT>=1){
   const nxt=helper.nextGoal;helper.nextGoal=null;helper.loungeTarget=null;helper.loungeT=0;helper.lStep=0;
   helper.state=(nxt==='follow'||nxt==='walkToShop'||nxt==='return')?nxt:'follow';}
  return;}
 const bfx=sin(S.h),bfz=cos(S.h),brx=bfz,brz=-bfx;
 if(helper.state!=='return'&&(shoreOf(o,S.x,S.z)>=1.9||(!ropeTied&&hypot(footPos.x-S.x,footPos.z-S.z)>26))){
  helper.state='return';helper.isPushing=false;}
 let tgtLX=helper.exitSide*1.76,tgtLZ=-1.55,pushLX=0,pushLZ=1;
 _hCL.set(1.18,.62,-1.72);_hCR.set(1.18,.62,-1.38);
 if(helper.state==='return'){
  tgtLX=helper.exitSide*1.76;tgtLZ=-1.55;
  const retWX=S.x+brx*tgtLX+bfx*tgtLZ,retWZ=S.z+brz*tgtLX+bfz*tgtLZ;
  if(hypot(retWX-helper.pos.x,retWZ-helper.pos.z)>5.2){
   _walkPartnerTo(retWX,retWZ,4.8,4.6,true);
   return;
  }
 }else{
  /* === SMART DIRECTION AI: cooperates with captain's rope pull direction! === */
  let seaX=S.x-o.x,seaZ=S.z-o.z;const seaL=max(1e-4,hypot(seaX,seaZ));seaX/=seaL;seaZ/=seaL;
  let desX=seaX,desZ=seaZ;
  if(ropeTied){
   const bowX=S.x+bfx*3.40,bowZ=S.z+bfz*3.40,dx=footPos.x-bowX,dz=footPos.z-bowZ,dl=max(1e-4,hypot(dx,dz));
   const rnx=dx/dl,rnz=dz/dl;
   if(ml>.01){desX=rnx*.55+(mx/ml)*.45;desZ=rnz*.55+(mz/ml)*.45;}
   else if(ropeTens>.15){desX=rnx;desZ=rnz;}
   else{desX=rnx*.62+seaX*.38;desZ=rnz*.62+seaZ*.38;}
   const dl2=max(1e-4,hypot(desX,desZ));desX/=dl2;desZ/=dl2;}
  const wantFwd=desX*bfx+desZ*bfz,wantSide=desX*brx+desZ*brz;
  const curDX0=helper.pos.x-S.x,curDZ0=helper.pos.z-S.z,curLZ0=curDX0*bfx+curDZ0*bfz;
  if(helper.roleCool>0)helper.roleCool-=dt;
  if(helper.roleCool<=0){
   let wantRole=helper.role;
   if(wantFwd>.32&&abs(wantSide)<.82)wantRole='stern_push';
   else if(wantFwd<-.32&&abs(wantSide)<.82)wantRole=curLZ0>1.35?'bow_rail_push':'stern_pull';
   else wantRole=wantSide>=0?'stbd_rail':'port_rail';
   if(wantRole!==helper.role){
    helper.role=wantRole;helper.roleCool=1.2;
    if(ropeTied&&capPulling){
     const msg=wantRole==='stern_push'?'Crew pushing stern forward with you!':
               wantRole==='stern_pull'?'Crew grabbing stern bar & pulling with you!':
               wantRole==='bow_rail_push'?'Crew gripping bow rail pipe & pushing!':
               wantRole==='stbd_rail'?'Crew gripping starboard rail pipe & pushing!':
                                      'Crew gripping port rail pipe & pushing!';
     if(msg!==helper.lastRoleToast){helper.lastRoleToast=msg;toast(msg);}}}}
  if(helper.role==='stern_push'){
   const qSign=wantSide>.08?-1:1;
   helper.action='push';helper.gripKind='cap';
   tgtLX=qSign*1.16;tgtLZ=-3.28;
   _hCL.set(qSign*.86,gy(.01)+.08,-2.86);
   _hCR.set(qSign*1.08,gy(.01)+.08,-2.88);
   pushLX=clamp(wantSide*.45,-.45,.45);pushLZ=1;
  }else if(helper.role==='stern_pull'){
   const qSign=wantSide>.08?-1:1;
   helper.action='pull';helper.gripKind='bar';
   tgtLX=qSign*1.16;tgtLZ=-3.18;
   _hCL.set(qSign*.86,gy(.01)+.12,-2.84);
   _hCR.set(qSign*1.08,gy(.01)+.10,-2.86);
   pushLX=clamp(wantSide*.45,-.45,.45);pushLZ=-1;
  }else if(helper.role==='bow_rail_push'){
   const sSign=wantSide>=0?-1:1;
   helper.action='push';helper.gripKind='pipe';
   const uB=.72,u1=uB-.034,u2=uB+.034,hwB=wd(uB),zB=Z(uB);
   const dxU=(wd(uB+.01)-wd(uB-.01))/.02,dzU=6.2,lU=hypot(dxU,dzU);
   const nX=sSign*(dzU/lU),nZ=-dxU/lU;
   tgtLX=sSign*hwB+nX*.40;tgtLZ=zB+nZ*.40+.10;
   _hCL.set(sSign*(wd(u1)-.07),gy(u1)+.36,Z(u1));
   _hCR.set(sSign*(wd(u2)-.07),gy(u2)+.36,Z(u2));
   pushLX=clamp(wantSide*.4,-.4,.4);pushLZ=-1;
  }else{
   const sSign=helper.role==='stbd_rail'?-1:1;
   helper.action='push';helper.gripKind='pipe';
   const uC=clamp(wantFwd<-.15?.66:.58,.50,.72),u1=uC-.034,u2=uC+.034,hwC=wd(uC),zC=Z(uC);
   const dxU=(wd(uC+.01)-wd(uC-.01))/.02,dzU=6.2,lU=hypot(dxU,dzU);
   const nX=sSign*(dzU/lU),nZ=-dxU/lU;
   tgtLX=sSign*hwC+nX*.40;tgtLZ=zC+nZ*.40;
   _hCL.set(sSign*(wd(u1)-.07),gy(u1)+.36,Z(u1));
   _hCR.set(sSign*(wd(u2)-.07),gy(u2)+.36,Z(u2));
   pushLX=-sSign;pushLZ=clamp(wantFwd*.55,-.55,.55);}}
 const plLen=max(1e-4,hypot(pushLX,pushLZ));pushLX/=plLen;pushLZ/=plLen;
 helper.pushDirX=brx*pushLX+bfx*pushLZ;helper.pushDirZ=brz*pushLX+bfz*pushLZ;
 const tgtWX=S.x+brx*tgtLX+bfx*tgtLZ,tgtWZ=S.z+brz*tgtLX+bfz*tgtLZ;
 helper.contactL.copy(_hCL).applyMatrix4(boat.matrixWorld);
 helper.contactR.copy(_hCR).applyMatrix4(boat.matrixWorld);
 helper.contactMid.addVectors(helper.contactL,helper.contactR).multiplyScalar(.5);
 /* === CLEAN OUTSIDE-HULL PERIMETER NAVIGATION (NEVER CUTS THROUGH THE BOAT!) === */
 const curDX=helper.pos.x-S.x,curDZ=helper.pos.z-S.z,curLX=curDX*brx+curDZ*brz,curLZ=curDX*bfx+curDZ*bfz;
 let navX=tgtWX,navZ=tgtWZ;
 const crossSides=curLX*tgtLX<-.15&&abs(curLZ)<3.75&&abs(tgtLZ)<3.75;
 if(crossSides){
  const viaZ=ropeTied?-3.95:((curLZ+tgtLZ)>1.8?3.95:-3.95);
  const sideS=Math.sign(curLX||1);
  if(abs(curLZ)<3.55){navX=S.x+brx*(sideS*1.88)+bfx*viaZ;navZ=S.z+brz*(sideS*1.88)+bfz*viaZ;}
  else{navX=S.x+brx*(Math.sign(tgtLX||-sideS)*1.88)+bfx*viaZ;navZ=S.z+brz*(Math.sign(tgtLX||-sideS)*1.88)+bfz*viaZ;}
 }else if(abs(curLX)<1.52&&abs(curLZ)<3.45&&helper.state!=='push'){
  const sideS=Math.sign(curLX||tgtLX||1);
  navX=S.x+brx*(sideS*1.82)+bfx*tgtLZ;navZ=S.z+brz*(sideS*1.82)+bfz*tgtLZ;}
 const prevHX=helper.pos.x,prevHZ=helper.pos.z;
 const dTgt=hypot(tgtWX-helper.pos.x,tgtWZ-helper.pos.z);
 if(helper.state==='return'&&dTgt<1.05){helper.state='board';helper.exitT=0;helper.exitStep=0;helper.isPushing=false;return;}
 const nearPush=helper.state!=='return'&&(helper.state==='push'?dTgt<1.25:dTgt<.82);
 helper.state=helper.state==='return'?'return':(nearPush?'push':'approach');
 const ndx=navX-helper.pos.x,ndz=navZ-helper.pos.z,nd=hypot(ndx,ndz);
 const moveSpd=helper.state==='push'?min(5.8,dTgt*11.5):(helper.state==='return'?3.9:min(4.0,max(1.3,nd*2.6)));
 const tvx=nd>.02?(ndx/nd)*moveSpd:0,tvz=nd>.02?(ndz/nd)*moveSpd:0;
 helper.vx+=(tvx-helper.vx)*min(1,dt*13);helper.vz+=(tvz-helper.vz)*min(1,dt*13);
 helper.pos.x+=helper.vx*dt;helper.pos.z+=helper.vz*dt;
 resolveCols(o,helper.pos,.42);resolveBoatCol(helper.pos,helper.state==='push'?.22:.50);
 const hRawY=footGround(o,helper.pos.x,helper.pos.z),hWY=wave(helper.pos.x,helper.pos.z);
 helper.pos.y=max(hRawY,hWY-1.02);
 if(helper.state==='push'){
  const faceHull=atan2(helper.contactMid.x-helper.pos.x,helper.contactMid.z-helper.pos.z);
  helper.yaw+=atan2(sin(faceHull-helper.yaw),cos(faceHull-helper.yaw))*min(1,dt*14);
 }else if(hypot(helper.vx,helper.vz)>.15){
  const walkY=atan2(helper.vx,helper.vz);
  helper.yaw+=atan2(sin(walkY-helper.yaw),cos(walkY-helper.yaw))*min(1,dt*10);}
 helperWalker.position.copy(helper.pos);helperWalker.rotation.y=helper.yaw;
 const hMove=hypot(helper.pos.x-prevHX,helper.pos.z-prevHZ),hSpd=hMove/max(dt,1e-4);
 if(hMove>.01){
  helper.stepDist+=hMove;
  if(helper.stepDist>=.66){helper.stepDist=0;}}
 /* === WAITS READY UNTIL CAPTAIN TIES ROPE & STARTS PULLING — THEN HEAVES TOGETHER AT 2.4x POWER! === */
 if(helper.state==='push'&&!ropeTied&&helper.lastRoleToast!=='ready_wait'){
  helper.lastRoleToast='ready_wait';toast('Crew ready at rail! Tie rope [E] at bow & pull — she will heave with you!');}
 const shouldPush=helper.state==='push'&&ropeTied&&capPulling&&shoreOf(o,S.x,S.z)<1.95;
 helper.isPushing=shouldPush;
 if(shouldPush){
  const syncWave=.68+.32*max(0,sin(helper.walkPh*2-.3));
  const shBoost=K.sh?1.22:1.0;
  pullStatic=min(1,pullStatic+dt*3.4);
  const hForce=(10.5+5.5*syncWave)*shBoost*1.55*max(.42,pullStatic);
  const fA=helper.pushDirX*bfx+helper.pushDirZ*bfz,fS=helper.pushDirX*brx+helper.pushDirZ*brz;
  const dragCut=.65;
  const massA=(1.0+1.75*groundFrac)*dragCut,massS=(2.2+4.4*groundFrac)*dragCut;
  S.vx+=(bfx*fA*hForce/massA+brx*fS*hForce/massS)*dt;
  S.vz+=(bfz*fA*hForce/massA+brz*fS*hForce/massS)*dt;
  const leverZ=helper.role==='stern_push'||helper.role==='stern_pull'?-1.05:1.15;
  const rotI=(1.5+3.8*groundFrac)*dragCut;
  pullYawV+=(fS*leverZ*hForce*.36/rotI)*dt;
  pullRockV+=(fS*hForce*.05+sin(helper.walkPh*2)*.18)*dt;
  if(syncWave>.82&&hRawY>.05&&random()<.55&&typeof sandGrain==='function'){
   const kickS=helper.action==='pull'?1:-1;
   sandGrain(helper.pos.x+sin(helper.yaw)*.26*kickS,helper.pos.y+.04,helper.pos.z+cos(helper.yaw)*.26*kickS,sin(helper.yaw)*kickS*(1.1+random()*1.3)+random()-.4,.6+random()*1.1,cos(helper.yaw)*kickS*(1.1+random()*1.3)+random()-.4,helper.pos.y-.03,.032+random()*.022);}
  if(AC&&scrapeCool<=0&&hypot(S.vx,S.vz)>.18)scrape();}
 animateHelper(dt,hSpd,helper.state==='push',shouldPush);}
/* procedural standing explorer fallback (shown if offline without GLB captain) */
const procWalker=(()=>{const g=new T.Group();
 const legL=new T.Group(),legR=new T.Group(),armL=new T.Group(),armR=new T.Group();
 legL.position.set(.11,.84,0);legR.position.set(-.11,.84,0);armL.position.set(.23,1.42,0);armR.position.set(-.23,1.42,0);
 add(new T.BoxGeometry(.38,.58,.24),navyC,0,1.16,0,g);
 add(new T.BoxGeometry(.42,.42,.28),vestM,0,1.18,0,g);
 add(new T.CylinderGeometry(.055,.06,.16,10),skinM,0,1.52,0,g);
 add(headGeo,skinM,0,1.72,0,g);
 add(new T.SphereGeometry(.116,24,14,0,2*PI,0,PI*.54),navyC,0,1.74,0,g).rotation.x=-.32;
 add(new T.CylinderGeometry(.14,.15,.012,18,1,false,-PI*.3,PI*.6),navyC,0,1.77,.05,g).scale.set(.78,1,1.1);
 for(const[lg]of[[legL],[legR]]){add(new T.CylinderGeometry(.08,.062,.76,12),khaki,0,-.38,0,lg);add(new T.BoxGeometry(.11,.08,.22),shoeSole,0,-.79,.05,lg);g.add(lg);}
 for(const[am]of[[armL],[armR]]){add(new T.CylinderGeometry(.056,.042,.56,10),skinM,0,-.28,0,am);g.add(am);}
 g.userData={legL,legR,armL,armR};walker.add(g);g.visible=false;return g;})();
const _sandRes={y:0,a:0};
function sandSurfaceAt(x,z){
 if(typeof ox==='undefined'||ox>1e8)return null;
 const gx=(x-ox)/DC,gz=(z-oz)/DC;
 if(gx<1||gz<1||gx>=DN-2||gz>=DN-2)return null;
 const i=gx|0,j=gz|0,fx=gx-i,fz=gz-j,q=j*DN+i;
 const al=(dA[q]*(1-fx)+dA[q+1]*fx)*(1-fz)+(dA[q+DN]*(1-fx)+dA[q+DN+1]*fx)*fz;
 if(al<.02)return null;
 const y00=defB[q]+.12+defD[q],y10=defB[q+1]+.12+defD[q+1],y01=defB[q+DN]+.12+defD[q+DN],y11=defB[q+DN+1]+.12+defD[q+DN+1];
 _sandRes.y=(y00*(1-fx)+y10*fx)*(1-fz)+(y01*(1-fx)+y11*fx)*fz;_sandRes.a=al;
 return _sandRes;}
function footGround(o,x,z){
 let y=typeof meshY==='function'?meshY(o,x,z):ground(o,x,z);
 const sd=sandSurfaceAt(x,z);
 if(sd)y=y+(sd.y-y)*clamp(sd.a*1.35,0,1);
 if(o.lx!==undefined&&hypot(x-o.lx,z-o.lz)<5.8)y=max(y,ground(o,o.lx,o.lz)+.15);
 if(o.deckRects)for(const r of o.deckRects){const dx=x-r.ox,dz=z-r.oz,f=dx*r.ux+dz*r.uz,s=dx*r.tx+dz*r.tz;if(f>=r.f0&&f<=r.f1&&s>=r.s0&&s<=r.s1){
  let ry=r.y;if(r.ramp&&f>r.rf0&&f<r.rf1)ry=r.y+(r.y2-r.y)*((f-r.rf0)/(r.rf1-r.rf0));
  y=max(y,ry);}}
 return y;}
function footSupport(o,x,z,refY,maxStepUp=.44,wd=0){
 return querySupportSurface(o,x,z,refY,maxStepUp,footGround,footSurfType,wd);}
function footSurfType(o,x,z,waterDepth){
 if(waterDepth>.06)return'water';
 let y=typeof meshY==='function'?meshY(o,x,z):ground(o,x,z);
 const sd=sandSurfaceAt(x,z);
 if(sd)y=y+(sd.y-y)*clamp(sd.a*1.35,0,1);
 let surf=y<.55?'wetSand':y<2.25?'sand':y>o.peak*.55?'stone':'grass';
 if(o.lx!==undefined&&hypot(x-o.lx,z-o.lz)<5.8){const ty=ground(o,o.lx,o.lz)+.15;if(ty>=y-.04){y=max(y,ty);surf='stone';}}
 if(o.deckRects)for(const r of o.deckRects){const dx=x-r.ox,dz=z-r.oz,f=dx*r.ux+dz*r.uz,s=dx*r.tx+dz*r.tz;if(f>=r.f0&&f<=r.f1&&s>=r.s0&&s<=r.s1){
  let ry=r.y;if(r.ramp&&f>r.rf0&&f<r.rf1)ry=r.y+(r.y2-r.y)*((f-r.rf0)/(r.rf1-r.rf0));
  if(ry>=y-.04){y=max(y,ry);surf=r.surf||'wood';}}}
 return surf;}
/* partial hull damage; returns true once the hull is destroyed */
function damageHull(dmg,msg){
 if(typeof MP!=='undefined'&&MP.on)return false;
 const scaled=dmg/max(.4,curBoat.hullArmor||1);
 hullHp=max(0,Math.round(hullHp-scaled));
 if(hullHp<70&&curBoat.scuff)setHullScuff(true);
 if(hullHp>0)toast(`${msg} · Hull ${hullHp}%`);
 return hullHp<=0;}
/* rocks & walls: cancel only the speed going INTO them, so glancing hits slide past */
function hitSolid(o){
 const fx=sin(S.h),fz=cos(S.h);let worst=0;
 const offs=curBoat.colOffs||[[2.8,.9],[0,1.5]];
 for(const[off,rad]of offs){
  const p={x:S.x+fx*off,z:S.z+fz*off},ox=p.x,oz=p.z;
  resolveCols(o,p,rad);
  const px=p.x-ox,pz=p.z-oz,L=hypot(px,pz);
  if(L<1e-3)continue;
  const nx=px/L,nz=pz/L,into=-(S.vx*nx+S.vz*nz);
  S.x+=px;S.z+=pz;
  if(into<=0)continue;
  S.vx=(S.vx+nx*into*1.15)*.94;S.vz=(S.vz+nz*into*1.15)*.94;
  if(off)S.h+=(nx*fz-nz*fx)*min(.35,into*.025);
  worst=max(worst,into);}
 return worst;}
function crashEject(o,fx,fz,impactSpd){
 if(onFoot||!o)return;
 closeShop();boatAuto=null;ropeTied=false;returnHelperToBoat(true);capBoard.state='none';capBoard.t=0;capBoard.step=0;capBoard.approachT=0;
 onFoot=true;footIsle=o;beached=true;beachIsle=o;
 boatDamaged=true;hullHp=0;crashFx=1;
 /* throw captain forward out of helm onto the sand while unmanned boat slides deeper inland! */
 const launch=min(12.2,max(6.2,impactSpd*.48));
 crashVx=fx*launch;crashVz=fz*launch;crashVy=5.0;crashAir=true;crashFallT=1.85;crashYaw=S.h;
 if(typeof sandCentre==='function'){sandCentre(S.x+fx*2.9,S.z+fz*2.9);sandRefresh(0);}
 footPos.set(S.x+fx*2.9,max(S.y+1.2,footGround(o,S.x+fx*2.9,S.z+fz*2.9)+.9),S.z+fz*2.9);
 footYaw=S.h;footCamYaw=S.h;footCamPitch=.28;footVx=0;footVz=0;stepDist=0;walkPh=0;walkW=0;sprintW=0;landCrouch=0;jump.state='none';jump.t=0;jump.airT=0;jump.landT=0;
 walker.position.copy(footPos);walker.rotation.y=footYaw;walker.visible=true;
 const m=men[0];m.g.visible=true;
 if(m.isGLB&&m.standBones&&m.standQuats&&m.standRawPos){
  m.standBones.forEach((b,i)=>b.quaternion.copy(m.standQuats[i]));
  m.bones.raw.position.copy(m.standRawPos);
  m.g.position.set(0,0,0);m.g.rotation.set(0,0,0);
  walker.add(m.g);procWalker.visible=false;
 }else{procMen[0].g.visible=false;procWalker.visible=true;}
 const _shR=qIdx>=3?16:12;
 Object.assign(sl.shadow.camera,{left:-_shR,right:_shR,top:_shR,bottom:-_shR,far:72});sl.shadow.camera.updateProjectionMatrix();sl.target=walker;
 if(!found.has(ikey(o))){found.add(ikey(o));cash+=250;save();}
 shake=1.35;thud(1);setTimeout(()=>sputterSound(),240);
 const cy=max(0,ground(o,S.x,S.z));
 setHullScuff(true);
 /* realistic wet-sand & seafoam bow spray plume + coolant steam cloud (no flying bricks!) */
 const rx=fz,rz=-fx;
 for(let i=0;i<110;i++){const s=i%2?1:-1;emitFx(S.x+fx*2.3+rx*s*(.7+random()*.7),cy+.15,S.z+fz*2.3+rz*s*(.7+random()*.7),fx*(2+random()*4)+rx*s*(3+random()*6.5),1.8+random()*5.2,fz*(2+random()*4)+rz*s*(3+random()*6.5),.65+random()*.6,.3+random()*.28,.82,.72,.52,14);}
 for(let i=0;i<90;i++){const s=i%2?1:-1;spray(S.x+fx*1.9+rx*s*(1+random()*.9),cy+.22,S.z+fz*1.9+rz*s*(1+random()*.9),fx*2+rx*s*(3.5+random()*6),2.2+random()*4.8,fz*2+rz*s*(3.5+random()*6),.65+random()*.55,.16+random()*.22);}
 for(let i=0;i<24;i++)emitFx(S.x-fx*2.8+random()-.5,cy+.8,S.z-fz*2.8+random()-.5,random()*1.4-.7,1.4+random()*2.2,random()*1.4-.7,1.5+random()*1.2,.48+random()*.4,.82,.82,.82,-.45);
 toast('GROUNDED HARD! Outboards kicked up — drag to water & repair [E]!');}
/* === CAPTAIN PHYSICAL BOAT CLIMB-OUT & CLIMB-ABOARD (EXACT SAME 5-STAGE RULE AS CREW!) === */
const capBoard={state:'none',t:0,side:-1,step:0,approachT:0};
const _cW=V3(0,0,0),_cRail=V3(0,0,0),_cPl=V3(0,0,0),_cPr=V3(0,0,0);
function poseCapDisembark(t,o){
 const m=men[0],s=capBoard.side,bfx=sin(S.h),bfz=cos(S.h),brx=bfz,brz=-bfx;
 const u1=_sm(0,.18,t),u2a=_sm(.18,.28,t),u2b=_sm(.28,.40,t),u2c=_sm(.40,.48,t);
 const u3=_sm(.48,.64,t),u4=_sm(.64,.84,t),u5=_sm(.84,1,t);
 const b1=_bell(0,.18,t),b3=_bell(.48,.64,t),b4=_bell(.64,.84,t),b5=_bell(.84,1,t);
 const gunY=gy(.22),gapZ=-1.55;
 const outWX=S.x+brx*(s*1.76)+bfx*gapZ,outWZ=S.z+brz*(s*1.76)+bfz*gapZ;
 const beachY=o?max(footGround(o,outWX,outWZ),wave(outWX,outWZ)-1.08):S.y;
 const exitYaw=s>0?PI*.5:PI*1.5;
 const sx0=m.isGLB?m.seatX:-.46;
 let lx=sx0,ly=0,lz=0,localYaw=0;
 if(t<.18){
  /* Stage 1: stand up cleanly in front of helm chair */
  lx=sx0;lz=.08*u1;ly=.02*u1;localYaw=.22*u1;
 }else if(t<.28){
  /* Stage 2a: step inward into open center aisle & turn toward stern */
  lx=sx0*(1-u2a);lz=.08-.14*u2a;ly=.02;localYaw=.22+(PI-.22)*u2a;
 }else if(t<.40){
  /* Stage 2b: walk aft down center aisle past seat backrests to aft boarding gap */
  lx=(s*.52)*u2b*u2b;lz=-.06+(gapZ+.06)*u2b;ly=.02;localYaw=PI+(exitYaw-PI)*_sm(.32,.40,t);
 }else if(t<.48){
  /* Stage 2c: face exit gunwale */
  lx=s*(.52+.24*u2c);lz=gapZ;ly=.02;localYaw=exitYaw;
 }else if(t<.64){
  /* Stage 3: grip radar arch upright & step lead leg up onto gunwale cap */
  lx=s*(.76+.34*u3);lz=gapZ;ly=.02+(gunY-.02)*u3+.08*b3;localYaw=exitYaw;
 }else if(t<.84){
  /* Stage 4: step over rail toward sand / pier / shallow surf */
  lx=s*(1.10+.46*u4);lz=gapZ;ly=gunY;localYaw=exitYaw;
 }else{
  /* Stage 5: swing trailing leg over rail & plant both feet cleanly on surface */
  lx=s*(1.56+.22*u5);lz=gapZ;ly=gunY;localYaw=exitYaw;}
 _cW.set(lx,ly,lz).applyMatrix4(boat.matrixWorld);
 const overRailDrop=_sm(.68,.94,t);
 const wy=_cW.y+(beachY-_cW.y)*overRailDrop+.05*b4;
 footPos.set(_cW.x,wy,_cW.z);
 footYaw=S.h+localYaw;
 walker.position.copy(footPos);
 walker.rotation.y=footYaw;
 if(m.isGLB&&m.standBones&&m.seatedQuats&&m.standQuats&&m.seatedRawPos&&m.standRawPos){
  if(m.mcActs)for(const k in m.mcActs)m.mcActs[k].setEffectiveWeight(0);
  if(m.tHipsRestLocal&&m.bones.hips)m.bones.hips.position.copy(m.tHipsRestLocal);
  m.g.position.set(0,0,0);m.g.rotation.set(0,0,0);
  if(t<.18){
   m.bones.raw.position.lerpVectors(m.seatedRawPos,m.standRawPos,u1);
   for(let i=0;i<m.standBones.length;i++)m.standBones[i].quaternion.copy(m.seatedQuats[i]).slerp(m.standQuats[i],u1);
   const b=m.bones;
   _applyWbAdditive(m,b.sp,.32*b1,0,0);
   if(b.hd)_applyWbAdditive(m,b.hd,-.22*b1,0,0);
   _applyWbAdditive(m,b.armL,.20*b1,0,.16*b1);
   _applyWbAdditive(m,b.armR,.20*b1,0,-.16*b1);
  }else{
   m.bones.raw.position.copy(m.standRawPos);
   for(let i=0;i<m.standBones.length;i++)m.standBones[i].quaternion.copy(m.standQuats[i]);
   const b=m.bones;
   if(t<.48){
    const wp=((t-.18)/.30)*PI*4.5,wAmp=sin(clamp((t-.18)/.06,0,1)*PI*.5)*sin(clamp((.48-t)/.06,0,1)*PI*.5);
    _wbRot(m,b.hips,0,sin(wp)*.07*wAmp,cos(wp)*.035*wAmp);
    _wbRot(m,b.sp,.06*wAmp,-sin(wp)*.08*wAmp,0);
    _wbRot(m,b.upL,-.36*sin(wp)*wAmp,0,.02);_wbRot(m,b.upR,-.36*sin(wp+PI)*wAmp,0,-.02);
    _wbRot(m,b.loL,pow(max(0,sin(wp-2.2)),1.3)*.70*wAmp,0,0);
    _wbRot(m,b.loR,pow(max(0,sin(wp+PI-2.2)),1.3)*.70*wAmp,0,0);
    _wbRot(m,b.armL,.28*sin(wp)*wAmp,0,.04);_wbRot(m,b.armR,.28*sin(wp+PI)*wAmp,0,-.04);
   }else{
    const leadUp=s>0?b.upL:b.upR,leadLo=s>0?b.loL:b.loR,leadFt=s>0?b.ftL:b.ftR;
    const trlUp=s>0?b.upR:b.upL,trlLo=s>0?b.loR:b.loL,trlFt=s>0?b.ftR:b.ftL;
    const landCush=_bell(.88,1,t);
    const hipDrop=-.07*landCush;
    const trunkLean=.20*b3+.24*b4+.18*b5+.10*landCush;
    const hipTilt=(s>0?1:-1)*(.09*b3+.08*b4-.10*b5);
    _wbRot(m,b.hips,.06*(b3+b4+b5)+.05*landCush,0,hipTilt);
    if(b.sp0&&b.sp1&&b.sp2){
     _wbRot(m,b.sp0,trunkLean*.35,0,-hipTilt*.4);
     _wbRot(m,b.sp1,trunkLean*.35,0,-hipTilt*.4);
     _wbRot(m,b.sp2,trunkLean*.30,0,0);
    }else{
     const sList=[b.sp0,b.sp1,b.sp2].filter(Boolean);
     const spUse=sList.length?sList:[b.sp].filter(Boolean);
     spUse.forEach(sb=>_wbRot(m,sb,trunkLean/spUse.length,0,-hipTilt*.5));}
    const headPitch=.22*(b3+b4)-trunkLean*.45;
    if(b.neck)_wbRot(m,b.neck,headPitch*.45,0,0);
    _wbRot(m,b.hd,headPitch*.55,0,0);
    const lHip=-1.05*b3-.58*b4-.16*landCush;
    const lKnee=1.38*b3+.72*b4+.28*landCush;
    const lAbd=(s>0?1:-1)*(.10*b3+.14*b4);
    const tHip=.14*b3+.18*b4-1.15*b5-.16*landCush;
    const tKnee=.22*b3+.28*b4+1.52*b5+.28*landCush;
    const tAbd=(s>0?-1:1)*(.15*b5);
    _wbRot(m,leadUp,lHip,0,lAbd);_wbRot(m,leadLo,lKnee,0,0);
    _wbRot(m,leadFt,clamp(-(lHip+lKnee)*.55,-.45,.45),0,0);
    _wbRot(m,trlUp,tHip,0,tAbd);_wbRot(m,trlLo,tKnee,0,0);
    _wbRot(m,trlFt,clamp(-(tHip+tKnee)*.55,-.45,.45),0,0);
    const freeArm=s>0?b.armR:b.armL,freeFore=s>0?b.foreR:b.foreL;
    _wbRot(m,freeArm,-.22*(b3+b4+b5),0,(s>0?-1:1)*(.26*(b3+b4+b5)+.05));
    _wbRot(m,freeFore,-.32*(b3+b4+b5),0,0);
    m.g.position.y=hipDrop;
    walker.updateMatrixWorld(true);
    const holdW=_sm(.44,.52,t)*(1-_sm(.88,.96,t));
    if(holdW>.05){
     const railBlend=_sm(.62,.74,t);
     const rxL=s*(1.06+.10*railBlend),ryL=1.08+(gunY+.06-1.08)*railBlend,rzL=-.96+(-1.32+.96)*railBlend;
     _cRail.set(rxL,ryL,rzL).applyMatrix4(boat.matrixWorld);
     const lfX=cos(footYaw),lfZ=-sin(footYaw);
     if(s>0){_cPl.set(lfX*.5,-.75,lfZ*.5);_ikArm(b.armL,b.foreL,b.handL,_cRail,_cPl);}
     else{_cPr.set(-lfX*.5,-.75,-lfZ*.5);_ikArm(b.armR,b.foreR,b.handR,_cRail,_cPr);}}
    if(t>.88){
     const gw=_sm(.88,.98,t);
     groundCharacterFeet(m,.016);
     m.g.position.y=hipDrop*(1-gw)+(m.footLift||0)*gw;}}}
  walker.updateMatrixWorld(true);
 }else if(procWalker.visible){
  const u=procWalker.userData;
  procWalker.position.set(0,(1-u1)*-.26,0);
  procWalker.rotation.x=.18*(b1+b3+b4);
  u.legL.rotation.x=-.92*b3-.2*b5;u.legR.rotation.x=-.92*b5-.2*b4;
  u.armL.rotation.x=-.4*(b3+b4);u.armR.rotation.x=-.65*(b3+b4);}}
function poseCapBoard(t,o){
 /* === FORWARD-FACING 5-STAGE CAPTAIN CLIMB ABOARD (EXACT SAME RULE AS CREW!) === */
 const m=men[0],s=capBoard.side,bfx=sin(S.h),bfz=cos(S.h),brx=bfz,brz=-bfx;
 const u1=_sm(0,.18,t),u2=_sm(.18,.38,t),u3=_sm(.38,.54,t),u4=_sm(.54,.82,t),u5=_sm(.82,1,t);
 const b1=_bell(0,.18,t),b2=_bell(.18,.38,t),b3=_bell(.38,.54,t),b5=_bell(.82,1,t);
 const gunY=gy(.22),gapZ=-1.55;
 const outWX=S.x+brx*(s*1.76)+bfx*gapZ,outWZ=S.z+brz*(s*1.76)+bfz*gapZ;
 const beachY=o?max(footGround(o,outWX,outWZ),wave(outWX,outWZ)-1.08):S.y;
 const inYaw=-s*PI*.5;
 const sx0=m.isGLB?m.seatX:-.46;
 let lx=s*1.76,ly=gunY,lz=gapZ,localYaw=inYaw;
 if(t<.18){
  lx=s*(1.76-.40*u1);lz=gapZ;ly=gunY;localYaw=inYaw;
 }else if(t<.38){
  lx=s*(1.36-.34*u2);lz=gapZ;ly=gunY+.08*b2;localYaw=inYaw;
 }else if(t<.54){
  lx=s*(1.02-.52*u3);lz=gapZ;ly=gunY+(.02-gunY)*u3;localYaw=inYaw*(1-u3*.65);
 }else if(t<.82){
  const wx1=s*.50*(1-_sm(0,.42,u4));
  const wx2=sx0*_sm(.68,1,u4);
  lx=wx1+wx2;
  lz=gapZ+(.14-gapZ)*u4;
  ly=.02;
  localYaw=inYaw*.35*(1-_sm(0,.28,u4));
 }else{
  lx=sx0;lz=.14*(1-u5);ly=.02*(1-u5);localYaw=0;}
 _cW.set(lx,ly,lz).applyMatrix4(boat.matrixWorld);
 const climbUp=_sm(.05,.32,t);
 const wy=t<.38?(beachY+(_cW.y-beachY)*climbUp+.06*b1):_cW.y;
 footPos.set(_cW.x,wy,_cW.z);
 footYaw=S.h+localYaw;
 walker.position.copy(footPos);
 walker.rotation.y=footYaw;
 if(m.isGLB&&m.standBones&&m.seatedQuats&&m.standQuats&&m.seatedRawPos&&m.standRawPos){
  if(m.mcActs)for(const k in m.mcActs)m.mcActs[k].setEffectiveWeight(0);
  if(m.tHipsRestLocal&&m.bones.hips)m.bones.hips.position.copy(m.tHipsRestLocal);
  m.g.position.set(0,0,0);m.g.rotation.set(0,0,0);
  const b=m.bones;
  if(t<.54){
   m.bones.raw.position.copy(m.standRawPos);
   for(let i=0;i<m.standBones.length;i++)m.standBones[i].quaternion.copy(m.standQuats[i]);
   const leadUp=s>0?b.upR:b.upL,leadLo=s>0?b.loR:b.loL,leadFt=s>0?b.ftR:b.ftL;
   const trlUp=s>0?b.upL:b.upR,trlLo=s>0?b.loL:b.loR,trlFt=s>0?b.ftL:b.ftR;
   const trunkLean=.24*b1+.22*b2+.16*b3;
   const hipTilt=(s>0?-1:1)*(.09*b1-.09*b2+.06*b3);
   _wbRot(m,b.hips,.07*(b1+b2+b3),0,hipTilt);
   if(b.sp0&&b.sp1&&b.sp2){
    _wbRot(m,b.sp0,trunkLean*.35,0,-hipTilt*.4);
    _wbRot(m,b.sp1,trunkLean*.35,0,-hipTilt*.4);
    _wbRot(m,b.sp2,trunkLean*.30,0,0);
   }else{
    const spUse=[b.sp0,b.sp1,b.sp2].filter(Boolean);
    (spUse.length?spUse:[b.sp].filter(Boolean)).forEach(sb=>_wbRot(m,sb,trunkLean/max(1,spUse.length),0,-hipTilt*.5));}
   const headPitch=.18*(b1+b2)-trunkLean*.45;
   if(b.neck)_wbRot(m,b.neck,headPitch*.45,0,0);_wbRot(m,b.hd,headPitch*.55,0,0);
   const lHip=-1.12*b1-.24*b2-.42*b3,lKnee=1.48*b1+.38*b2+.56*b3;
   const tHip=.16*b1-1.14*b2-.18*b3,tKnee=.24*b1+1.50*b2+.32*b3;
   _wbRot(m,leadUp,lHip,0,(s>0?-1:1)*.12*b1);_wbRot(m,leadLo,lKnee,0,0);_wbRot(m,leadFt,clamp(-(lHip+lKnee)*.55,-.45,.45),0,0);
   _wbRot(m,trlUp,tHip,0,(s>0?1:-1)*.14*b2);_wbRot(m,trlLo,tKnee,0,0);_wbRot(m,trlFt,clamp(-(tHip+tKnee)*.55,-.45,.45),0,0);
   const freeArm=s>0?b.armL:b.armR,freeFore=s>0?b.foreL:b.foreR;
   _wbRot(m,freeArm,-.20*(b1+b2+b3),0,(s>0?1:-1)*(.24*(b1+b2+b3)+.04));_wbRot(m,freeFore,-.30*(b1+b2+b3),0,0);
   walker.updateMatrixWorld(true);
   const holdW=_sm(.04,.12,t)*(1-_sm(.46,.54,t));
   if(holdW>.05){
    const archB=_sm(.18,.34,t);
    _cRail.set(s*(1.15-.09*archB),(gunY+.06)+(1.08-(gunY+.06))*archB,-1.32+(-.96+1.32)*archB).applyMatrix4(boat.matrixWorld);
    const lfX=cos(footYaw),lfZ=-sin(footYaw);
    if(s>0){_cPr.set(-lfX*.5,-.75,-lfZ*.5);_ikArm(b.armR,b.foreR,b.handR,_cRail,_cPr);}
    else{_cPl.set(lfX*.5,-.75,lfZ*.5);_ikArm(b.armL,b.foreL,b.handL,_cRail,_cPl);}}
  }else if(t<.82){
   m.bones.raw.position.copy(m.standRawPos);
   for(let i=0;i<m.standBones.length;i++)m.standBones[i].quaternion.copy(m.standQuats[i]);
   const wp=((t-.54)/.28)*PI*4.5,wAmp=sin(clamp((t-.54)/.05,0,1)*PI*.5)*sin(clamp((.82-t)/.05,0,1)*PI*.5);
   _wbRot(m,b.hips,0,sin(wp)*.07*wAmp,cos(wp)*.035*wAmp);
   _wbRot(m,b.sp,.06*wAmp,-sin(wp)*.08*wAmp,0);
   _wbRot(m,b.upL,-.36*sin(wp)*wAmp,0,.02);_wbRot(m,b.upR,-.36*sin(wp+PI)*wAmp,0,-.02);
   _wbRot(m,b.loL,pow(max(0,sin(wp-2.2)),1.3)*.70*wAmp,0,0);
   _wbRot(m,b.loR,pow(max(0,sin(wp+PI-2.2)),1.3)*.70*wAmp,0,0);
   _wbRot(m,b.armL,.28*sin(wp)*wAmp,0,.04);_wbRot(m,b.armR,.28*sin(wp+PI)*wAmp,0,-.04);
  }else{
   m.bones.raw.position.lerpVectors(m.standRawPos,m.seatedRawPos,u5);
   for(let i=0;i<m.standBones.length;i++)m.standBones[i].quaternion.copy(m.standQuats[i]).slerp(m.seatedQuats[i],u5);
   _applyWbAdditive(m,b.sp,.30*b5,0,0);
   if(b.hd)_applyWbAdditive(m,b.hd,-.20*b5,0,0);
   _applyWbAdditive(m,b.armL,.18*b5,0,.14*b5);_applyWbAdditive(m,b.armR,.18*b5,0,-.14*b5);
   if(u5>.65){
    walker.updateMatrixWorld(true);
    _vWL.set(.165,0,0).applyMatrix4(wheel.matrixWorld);
    _vWR.set(-.165,0,0).applyMatrix4(wheel.matrixWorld);
    const lfX=cos(S.h),lfZ=-sin(S.h),fwX=sin(S.h),fwZ=cos(S.h);
    _vPL.set(lfX*.8-fwX*.2,-.5,lfZ*.8-fwZ*.2);
    _vPR.set(-lfX*.8-fwX*.2,-.5,-lfZ*.8-fwZ*.2);
    _ikArm(b.armL,b.foreL,b.handL,_vWL,_vPL);
    _ikArm(b.armR,b.foreR,b.handR,_vWR,_vPR);}}
  walker.updateMatrixWorld(true);
 }else if(procWalker.visible){
  const u=procWalker.userData;
  procWalker.position.set(0,u5*-.26,0);
  procWalker.rotation.x=.18*(b1+b2+b5);
  u.legL.rotation.x=-.9*b1-.2*b3;u.legR.rotation.x=-.9*b2-.2*b3;
  u.armL.rotation.x=-.4*(b1+b2);u.armR.rotation.x=-.65*(b1+b2);}}
function startCapBoard(){
 if(!onFoot||!footIsle||capBoard.state!=='none'||crashFallT>0)return;
 const o=footIsle;
 closeShop();ropeTied=false;ropeMesh.visible=false;bowKnot.visible=false;pullStatic=0;
 if(boatAuto){
  if(boatAuto.phase==='wave'){boatAuto.phase='toPass';boatAuto.t=0;}
  else if(boatAuto.phase!=='toPass'){boatAuto=null;resetPassengerSeat();}}
 if(helper.active)returnHelperToBoat(false);
 const bfx=sin(S.h),bfz=cos(S.h),brx=bfz,brz=-bfx;
 const curLX=(footPos.x-S.x)*brx+(footPos.z-S.z)*brz;
 const gPort=footGround(o,S.x+brx*1.76-bfx*1.55,S.z+brz*1.76-bfz*1.55);
 const gStbd=footGround(o,S.x-brx*1.76-bfx*1.55,S.z-brz*1.76-bfz*1.55);
 let side=curLX>=0?1:-1;
 if(side===1&&gPort<-.85&&gStbd>gPort+.35)side=-1;
 if(side===-1&&gStbd<-.85&&gPort>gStbd+.35)side=1;
 capBoard.state='approach';capBoard.side=side;capBoard.t=0;capBoard.step=0;capBoard.approachT=0;
 footVx=0;footVz=0;footVy=0;footAir=false;jump.state='none';jump.t=0;jump.airT=0;jump.landT=0;
 if(AC)tone(480,0,.14,.12,620);
 toast('Climbing back aboard OW·01…');}
function enterFoot(o,keepBoat){if(typeof MP!=='undefined'&&MP.on){toast('Cannot land during a race!');return;}if(typeof resetEnvFoot==='function'){resetEnvFoot(0);resetEnvFoot(1);}
 if(!o||onFoot)return;
 closeShop();if(boatAuto){boatAuto=null;resetPassengerSeat();}ropeTied=false;returnHelperToBoat(true);crashFallT=0;crashAir=false;
 onFoot=true;footIsle=o;
 const dp=hypot(S.x-o.dockX,S.z-o.dockZ),curSh=shoreOf(o,S.x,S.z);
 let boatFace;
 if(keepBoat||curSh<2.5){
  /* boat stays RIGHT where you beached it! Captain physically climbs out onto the sand beside the hull */
  boatFace=S.h;
 }else if(dp<20){
  /* moor snugly beside the pier so captain climbs straight off the gunwale onto the wooden pier planks! */
  boatFace=atan2(o.ux,o.uz);S.x=o.dockX;S.z=o.dockZ;
 }else{
  /* pull broadside right next to the beach waterline so captain climbs straight out into shallow surf! */
  const ang=atan2(S.z-o.z,S.x-o.x),er=edge(o,ang),ux=cos(ang),uz=sin(ang);
  S.x=o.x+ux*(er+2.8);S.z=o.z+uz*(er+2.8);boatFace=atan2(-uz,ux);}
 S.vx=S.vz=S.vy=S.pv=S.rv=S.p=S.r=0;S.air=0;S.h=boatFace;
 if(curSh>=.8)S.y=S.pw=wave(S.x,S.z);
 boostOn=false;boostF=0;
 boat.position.set(S.x,S.y+.22,S.z);boat.rotation.set(-S.p,S.h,S.r+sandList+windHeel);boat.updateMatrixWorld();U.boatInv.value.copy(boat.matrixWorld).invert();
 const bfx=sin(S.h),bfz=cos(S.h),brx=bfz,brz=-bfx;
 const gPort=footGround(o,S.x+brx*1.76-bfx*1.55,S.z+brz*1.76-bfz*1.55);
 const gStbd=footGround(o,S.x-brx*1.76-bfx*1.55,S.z-brz*1.76-bfz*1.55);
 capBoard.side=(gPort>gStbd+.08)?1:-1;
 capBoard.state='exit';capBoard.t=0;capBoard.step=0;capBoard.approachT=0;
 const outWX=S.x+brx*(capBoard.side*1.76)-bfx*1.55,outWZ=S.z+brz*(capBoard.side*1.76)-bfz*1.55;
 if(typeof sandCentre==='function'){sandCentre(outWX,outWZ);sandRefresh(0);}
 footCamYaw=S.h+capBoard.side*(PI*.34);footCamPitch=.26;footVy=0;footVx=0;footVz=0;stepDist=0;footAir=false;walkPh=0;walkW=0;sprintW=0;landCrouch=0;jump.state='none';jump.t=0;jump.airT=0;jump.landT=0;
 const m=men[0];m.footLift=0;m.pullStrain=0;m.haulBlend=0;m.jumpW=0;pullYawV=0;pullRock=0;pullRockV=0;pullStatic=0;bowKnot.visible=false;
 resetHumanMotionState(m);
 m.g.visible=true;
 if(m.isGLB&&m.standBones&&m.seatedQuats&&m.seatedRawPos){
  if(m.mcActs)for(const k in m.mcActs)m.mcActs[k].setEffectiveWeight(0);
  if(m.tHipsRestLocal&&m.bones.hips)m.bones.hips.position.copy(m.tHipsRestLocal);
  m.standBones.forEach((b,i)=>b.quaternion.copy(m.seatedQuats[i]));
  m.bones.raw.position.copy(m.seatedRawPos);
  m.g.position.set(0,0,0);m.g.rotation.set(0,0,0);
  walker.add(m.g);procWalker.visible=false;walker.visible=true;
 }else{procMen[0].g.visible=false;procWalker.visible=true;walker.visible=true;}
 poseCapDisembark(0,o);
 const _shR=qIdx>=3?16:12;
 Object.assign(sl.shadow.camera,{left:-_shR,right:_shR,top:_shR,bottom:-_shR,far:72});sl.shadow.camera.updateProjectionMatrix();sl.target=walker;
 if(!found.has(ikey(o))){found.add(ikey(o));cash+=250;save();chime(2);}
 toast(curSh<-1?`Beached on ${o.name}! Climbing out — tie rope [E] at bow`:dp<20?`Docked at ${o.name} · Stepping onto pier!`:`Landed on ${o.name} · Climbing ashore`);if(AC)tone(520,0,.22,.16,740);}
function exitFoot(quiet){if(typeof resetEnvFoot==='function'){resetEnvFoot(0);resetEnvFoot(1);}
 if(!onFoot)return;
 closeShop();if(boatAuto){boatAuto=null;resetPassengerSeat();}ropeTied=false;returnHelperToBoat(true);crashFallT=0;crashAir=false;
 capBoard.state='none';capBoard.t=0;capBoard.step=0;capBoard.approachT=0;jump.state='none';jump.t=0;jump.airT=0;jump.landT=0;rest.state='none';rest.spot=null;rest.camMode='orbit';footCamMode=0;partnerAutoT=-1;setCapFirstPersonHidden(false);sipT=0;drinkAnchor.visible=false;camLagInit=false;footLookInit=false;
 removeActiveBike();
 onFoot=false;footVx=0;footVz=0;footYawV=0;turnLean=0;slopeLean=0;stepDist=0;
 if(loungeAmb.musicEnabled){loungeAmb.setMusicEnabled(false,AC,MG);if(radioPausedForChill){radioPausedForChill=false;if(radIdx>0&&started&&!paused&&!document.hidden)connectStream(false);}}
 const m=men[0];m.footLift=0;m.pullStrain=0;m.haulBlend=0;m.jumpW=0;pullYawV=0;pullRock=0;pullRockV=0;pullStatic=0;bowKnot.visible=false;
 resetHumanMotionState(m);
 if(m.isGLB&&m.standBones&&m.seatedQuats&&m.seatedRawPos){
  if(m.mcActs)for(const k in m.mcActs)m.mcActs[k].setEffectiveWeight(0);
  if(m.tHipsRestLocal&&m.bones.hips)m.bones.hips.position.copy(m.tHipsRestLocal);
  m.standBones.forEach((b,i)=>b.quaternion.copy(m.seatedQuats[i]));
  m.bones.raw.position.copy(m.seatedRawPos);
  m.g.position.set(m.seatX,m.by,m.seatZ||0);m.g.rotation.set(0,0,0);
  boat.add(m.g);
 }else{procMen[0].g.visible=true;applyCrewSeatOffsets();}
 ropeMesh.visible=false;procWalker.visible=false;walker.visible=false;
 Object.assign(sl.shadow.camera,{left:-5,right:5,top:5,bottom:-5,far:40});sl.shadow.camera.updateProjectionMatrix();sl.target=boat;
 footIsle=null;camH=S.h;
 if(!quiet){toast('Back at the helm');if(AC)tone(440,0,.2,.14,620);}}
/* real Mixamo MoCap AnimationMixer blending + live foot-sole grounding + 2-bone IK rope pulling */
const _fpTmp=V3(0,0,0),_chW=V3(0,0,0),_bowW=V3(0,0,0),_toBow=V3(0,0,0),_gL=V3(0,0,0),_gR=V3(0,0,0),_pL=V3(0,0,0),_pR=V3(0,0,0);
function groundCharacterFeet(m,dt){
 if(!m||!m.isGLB||!m.bones)return;
 const b=m.bones;
 m.g.position.y=0;
 walker.updateMatrixWorld(true);
 let maxPen=-1e9;
 for(const[bn,off]of[[b.ftL,m.soleH||.105],[b.ftR,m.soleH||.105],[b.toeL,m.toeSoleH||.03],[b.toeR,m.toeSoleH||.03]]){
  if(!bn)continue;
  bn.getWorldPosition(_fpTmp);
  let surfY=footIsle?max(footGround(footIsle,_fpTmp.x,_fpTmp.z),wave(_fpTmp.x,_fpTmp.z)-1.08):footPos.y;
  if(surfY>footPos.y+.2)surfY=footPos.y;
  const pen=surfY-(_fpTmp.y-off);
  if(pen>maxPen)maxPen=pen;}
 if(maxPen>-1e8){
  const onDrySand=footIsle&&footSurfType(footIsle,footPos.x,footPos.z,0)==='sand';
  const sandSink=onDrySand?-.022:.006;
  const tgt=clamp(maxPen+sandSink,-.22,.38);
  const prev=m.footLift||0;
  /* snap upward immediately so shoes never clip into sand/slopes, ease downward smoothly */
  m.footLift=tgt>prev?tgt:prev+(tgt-prev)*min(1,(dt||.016)*20);
  m.g.position.y=m.footLift;
  walker.updateMatrixWorld(true);}}

/* === BIOMECHANICAL 5-PHASE HUMAN JUMP SOLVER ===
   Phase 1 (windup): Countermovement crouch — pelvis drops, ankles dorsiflex, knees/hips flex, arms swing BACK
   Phase 2 (takeoff): Triple extension — hips/knees/ankles snap straight (toes plantarflexed), arms whip UP; stride-split if running
   Phase 3 (apex): Natural mid-air knee tuck, level torso, arms float out for balance, eyes spot landing
   Phase 4 (descent): Legs extend downward & slightly forward, ankles ready for forefoot-heel touchdown
   Phase 5 (land): Elastic impact absorption squat -> springy recovery into idle/walk/run */
const _jqBuf=[];
function applyHumanJumpPose(m,dt){
 return applyBiomechanicalJumpPose(m,dt,jump,footAir,footVy,procWalker,_wbRot,()=>solveBipedFootIK(m,dt,walker,footIsle,footPos,footYaw,footSupport,wave,_aimBone));}
function _legacyApplyHumanJumpPoseUnused(m,dt){
 if(jump.state==='none'&&!footAir)return 0;
 let blend=0,pelvisY=0,hipP=0,hipY=0,hipR=0,spP=0,spY=0,hdP=0;
 let upLP=0,upLZ=.02,loLP=0,ftLP=0,upRP=0,upRZ=-.02,loRP=0,ftRP=0;
 let armLP=0,armLZ=.06,foreLP=0,armRP=0,armRZ=-.06,foreRP=0,shLP=0,shRP=0;
 const ra=jump.runAmt,ls=jump.leadSign;
 if(jump.state==='windup'){
  /* Phase 1: Rapid countermovement dip (0.00-0.11s) storing stretch-shortening energy */
  const u=clamp(jump.t/.11,0,1),w=sin(u*PI*.72);
  blend=clamp(u*2.8,0,1);
  pelvisY=-.125*w;hipP=.16*w;spP=.28*w;hdP=-.24*w;
  const stag=.16*ra*ls*w;
  upLP=-.54*w-stag;loLP=.82*w+max(0,stag);ftLP=-.28*w;
  upRP=-.54*w+stag;loRP=.82*w+max(0,-stag);ftRP=-.28*w;
  upLZ=.05*w;upRZ=-.05*w;
  /* arms whip BACK behind hips ready to drive upward */
  armLP=(.66-.16*ra*ls)*w;armRP=(.66+.16*ra*ls)*w;
  armLZ=.14*w;armRZ=-.14*w;
  foreLP=-.48*w;foreRP=-.48*w;
  shLP=.12*w;shRP=.12*w;
 }else if(jump.state==='air'||footAir){
  /* Phases 2, 3, 4: Continuous velocity-driven flight arc */
  blend=1;
  const vn=clamp(footVy/max(3.6,jump.peakVy),-1.15,1.15);
  const takeW=_sm(.18,.82,vn);
  const descW=_sm(-.12,-.78,vn);
  const apexW=clamp(1-takeW-descW,0,1);
  /* Takeoff: explosive triple extension (standing symmetrical vs athletic running split-leap!) */
  const tHipP=-.04*(1-ra)+.06*ra,tSpP=-.08*(1-ra)+.12*ra,tHdP=.04;
  const tUpL=(1-ra)*(-.06)+ra*(ls>0?-.80:.36);
  const tLoL=(1-ra)*(.10)+ra*(ls>0?1.02:.20);
  const tFtL=(1-ra)*(.42)+ra*(ls>0?-.10:.46);
  const tUpR=(1-ra)*(-.06)+ra*(ls>0?.36:-.80);
  const tLoR=(1-ra)*(.10)+ra*(ls>0?.20:1.02);
  const tFtR=(1-ra)*(.42)+ra*(ls>0?.46:-.10);
  const tArmL=(1-ra)*(-1.18)+ra*(ls>0?.40:-1.14);
  const tArmR=(1-ra)*(-1.18)+ra*(ls>0?-1.14:.40);
  const tForeL=(1-ra)*(-.42)+ra*(ls>0?-.56:-.78);
  const tForeR=(1-ra)*(-.42)+ra*(ls>0?-.78:-.56);
  const tHipY=ra*ls*-.18,tSpY=ra*ls*.26;
  /* Apex: natural athletic tuck + arms floating out for balance + spotting landing */
  const aHipP=.06,aSpP=.10,aHdP=.14;
  const aUpL=-.48-ra*ls*.14,aLoL=.92+ra*ls*.10,aFtL=.16;
  const aUpR=-.44+ra*ls*.14,aLoR=.84-ra*ls*.10,aFtR=.16;
  const aArmL=-.36,aArmR=-.36,aForeL=-.52,aForeR=-.52;
  /* Descent: legs extend downward ahead of hips, ankles prep for forefoot touchdown, arms balance out */
  const dHipP=.04,dSpP=.14,dHdP=.18;
  const dUpL=-.28-ra*ls*.08,dLoL=.30,dFtL=.22;
  const dUpR=-.20+ra*ls*.08,dLoR=.26,dFtR=.22;
  const dArmL=.10,dArmR=.10,dForeL=-.34,dForeR=-.34;
  hipP=tHipP*takeW+aHipP*apexW+dHipP*descW;
  hipY=tHipY*takeW;
  spP=tSpP*takeW+aSpP*apexW+dSpP*descW;
  spY=tSpY*takeW;
  hdP=tHdP*takeW+aHdP*apexW+dHdP*descW;
  upLP=tUpL*takeW+aUpL*apexW+dUpL*descW;loLP=tLoL*takeW+aLoL*apexW+dLoL*descW;ftLP=tFtL*takeW+aFtL*apexW+dFtL*descW;
  upRP=tUpR*takeW+aUpR*apexW+dUpR*descW;loRP=tLoR*takeW+aLoR*apexW+dLoR*descW;ftRP=tFtR*takeW+aFtR*apexW+dFtR*descW;
  upLZ=.04+.04*apexW;upRZ=-(.04+.04*apexW);
  armLP=tArmL*takeW+aArmL*apexW+dArmL*descW;armRP=tArmR*takeW+aArmR*apexW+dArmR*descW;
  armLZ=.14*takeW+.34*apexW+.46*descW;armRZ=-(.14*takeW+.34*apexW+.46*descW);
  foreLP=tForeL*takeW+aForeL*apexW+dForeL*descW;foreRP=tForeR*takeW+aForeR*apexW+dForeR*descW;
  shLP=-.18*takeW;shRP=-.18*takeW;
 }else if(jump.state==='land'){
  /* Phase 5: Elastic impact absorption squat -> springy recovery (0.00-0.24s) */
  const u=clamp(jump.landT/.24,0,1);
  const cush=sin(min(1,u/.26)*PI*.5)*(1-_sm(.22,1,u))*jump.landAmt;
  blend=clamp(1-_sm(.35,1,u),0,1);
  pelvisY=-.14*cush;hipP=.16*cush;spP=.28*cush;hdP=-.20*cush;
  const stag=.10*ra*ls*cush;
  upLP=-.60*cush-stag;loLP=.92*cush;ftLP=-.30*cush;
  upRP=-.60*cush+stag;loRP=.92*cush;ftRP=-.30*cush;
  upLZ=.06*cush;upRZ=-.06*cush;
  armLP=-.48*cush;armRP=-.48*cush;armLZ=.32*cush;armRZ=-.32*cush;
  foreLP=-.50*cush;foreRP=-.50*cush;}
 if(blend<=.005)return 0;
 if(m.isGLB&&m.standBones&&m.standParentInv){
  const b=m.bones,N=m.standBones.length;
  while(_jqBuf.length<N)_jqBuf.push(new T.Quaternion());
  for(let i=0;i<N;i++)_jqBuf[i].copy(m.standBones[i].quaternion);
  if(m.tHipsRestLocal&&b.hips)b.hips.position.copy(m.tHipsRestLocal);
  for(let i=0;i<N;i++)m.standBones[i].quaternion.copy(m.standQuats[i]);
  _wbRot(m,b.hips,hipP,hipY,hipR);
  if(b.sp0&&b.sp1&&b.sp2){
   _wbRot(m,b.sp0,spP*.34,spY*.34,0);
   _wbRot(m,b.sp1,spP*.36,spY*.36,0);
   _wbRot(m,b.sp2,spP*.30,spY*.30,0);
  }else if(b.sp)_wbRot(m,b.sp,spP,spY,0);
  if(b.neck)_wbRot(m,b.neck,hdP*.42,0,0);
  if(b.hd)_wbRot(m,b.hd,hdP*.58,0,0);
  if(b.shL)_wbRot(m,b.shL,shLP,0,0);
  if(b.shR)_wbRot(m,b.shR,shRP,0,0);
  _wbRot(m,b.upL,upLP,0,upLZ);_wbRot(m,b.upR,upRP,0,upRZ);
  _wbRot(m,b.loL,loLP,0,0);_wbRot(m,b.loR,loRP,0,0);
  _wbRot(m,b.ftL,ftLP,0,0);_wbRot(m,b.ftR,ftRP,0,0);
  _wbRot(m,b.armL,armLP,0,armLZ);_wbRot(m,b.armR,armRP,0,armRZ);
  _wbRot(m,b.foreL,foreLP,0,0);_wbRot(m,b.foreR,foreRP,0,0);
  if(blend<.995){
   for(let i=0;i<N;i++){_gq2.copy(m.standBones[i].quaternion);m.standBones[i].quaternion.copy(_jqBuf[i]).slerp(_gq2,blend);}}
  if(!footAir){groundCharacterFeet(m,dt);}
  else{m.footLift=0;m.g.position.y=0;}
 }else if(procWalker.visible){
  const u=procWalker.userData;
  procWalker.position.set(0,pelvisY,0);
  procWalker.rotation.x=spP*.75;
  u.legL.rotation.x=upLP;u.legR.rotation.x=upRP;
  u.armL.rotation.x=armLP;u.armR.rotation.x=armRP;}
 return blend;}
function animateWalker(dt,actSpd,sprinting,ropeActive,relFwd=1){
 const m=men[0];
 if(landCrouch>0)landCrouch=max(0,landCrouch-dt*4.2);
 /* crash tumble / recovery (reset bones cleanly first so MoCap residue never twists limbs) */
 if(crashFallT>0){
  m.footLift=0;
  if(m.isGLB&&m.standBones){
   if(m.tHipsRestLocal&&m.bones.hips)m.bones.hips.position.copy(m.tHipsRestLocal);
   m.standBones.forEach((b,i)=>b.quaternion.copy(m.standQuats[i]));}
  const t=crashFallT,fallRot=crashAir?-(1.75-t)*3.2:t>.7?-PI*.48:-PI*.48*(t/.7);
  m.g.rotation.set(fallRot,0,crashAir?sin(time*8)*.45:0);
  m.g.position.set(0,crashAir?0:(t>.7?.24:.24*(t/.7)),0);
  if(m.isGLB&&m.standBones&&m.standParentInv){
   const b=m.bones;
   _wbRot(m,b.armL,crashAir?-1.8:-.5,0,.6);_wbRot(m,b.armR,crashAir?-1.4:-.5,0,-.6);
   _wbRot(m,b.upL,crashAir?-.7:0,0,.1);_wbRot(m,b.upR,crashAir?.3:0,0,-.1);
   _wbRot(m,b.loL,crashAir?.9:.2,0,0);_wbRot(m,b.loR,crashAir?.5:.2,0,0);}
  return;}
 m.g.rotation.set(0,0,0);
 /* ---- SHORELINE BEACH CHAIR RELAXATION & 4-STAGE REALISTIC GET-UP / SIT-DOWN POSE ---- */
 if(rest.state!=='none'){
  poseLoungeMotion(m,walker,footYaw,rest.state,rest.t,rest.spot?(rest.spot.side||-1):-1,!!heldDrink,false,procWalker);
  return;}
 /* ---- ROPE HANDLING & REALISTIC BENT-BACK HEAVY-HAUL POSTURE ---- */
 if(ropeActive){
  const moving=actSpd>.18;
  walkW+=((moving?1:0)-walkW)*min(1,dt*7.5);
  const tgtStrain=clamp(ropeTens*1.15+(moving&&(m.haulBlend||0)>.35?.55:0),0,1);
  m.pullStrain=(m.pullStrain||0)+(tgtStrain-(m.pullStrain||0))*min(1,dt*6.5);
  const st=m.pullStrain,hb=m.haulBlend||0;
  /* heavy driving stride cadence when hauling, normal walking cadence when slack */
  const phRate=moving?(hb>.35?actSpd*PI*2/1.25:max(.8,actSpd)*2.75):0;
  walkPh=(walkPh+dt*phRate)%(PI*2);
  /* two rhythmic driving heave pulses per stride cycle (one per leg push-off) */
  pullHeave=sin(walkPh*2-.4)*walkW*st*hb;
  if(m.isGLB&&m.standBones&&m.standParentInv){
   if(m.tHipsRestLocal&&m.bones.hips)m.bones.hips.position.copy(m.tHipsRestLocal);
   m.standBones.forEach((b,i)=>b.quaternion.copy(m.standQuats[i]));
   const b=m.bones,w=walkW,pL=walkPh,pR=walkPh+PI;
   /* === DISTRIBUTED FORWARD SPINAL CURVE (bent back throwing bodyweight into the rope!) === */
   const totalFwd=(.14*st)*hb + .05*(1-hb)*w;
   const heaveDip=max(0,pullHeave)*.11;
   const twist=-.26*st*hb; /* slight open twist toward right rope-bearing shoulder */
   const hipPitch=.15*st*hb+heaveDip*.35;
   const hipYaw=twist*.45+sin(pL)*(.12+.05*hb)*w;
   const hipRoll=cos(pL)*(.052+.02*hb)*w;
   _wbRot(m,b.hips,hipPitch,hipYaw,hipRoll);
   /* distribute forward bend organically across lower, mid, and upper spine (never a stiff plank!) */
   const hasAllSp=!!(b.sp0&&b.sp1&&b.sp2);
   if(hasAllSp){
    _wbRot(m,b.sp0,totalFwd*.34+heaveDip*.35,twist*.3-hipYaw*.35,-hipRoll*.25);
    _wbRot(m,b.sp1,totalFwd*.38+heaveDip*.45,twist*.35-hipYaw*.35,-hipRoll*.25);
    _wbRot(m,b.sp2,totalFwd*.28+heaveDip*.35,twist*.3-hipYaw*.25,-hipRoll*.2);
   }else{
    const sList=[b.sp0,b.sp1,b.sp2].filter(Boolean);
    const spUse=sList.length?sList:[b.sp].filter(Boolean);
    spUse.forEach(sb=>_wbRot(m,sb,(totalFwd+heaveDip)/spUse.length,twist/spUse.length-hipYaw*.6,-hipRoll*.5));}
   /* shoulders hunch forward/inward under the heavy rope across right clavicle */
   if(b.shR)_wbRot(m,b.shR,.18*st*hb,-.12*st*hb,.08*st*hb);
   if(b.shL)_wbRot(m,b.shL,.14*st*hb,.16*st*hb,-.05*st*hb);
   /* counter-extend neck & head so captain looks forward/down at footing with strained focus */
   const headLift=-(hipPitch+totalFwd+heaveDip+hb*(.2+.42*st))*.72;
   if(b.neck)_wbRot(m,b.neck,headLift*.42,-twist*.35,0);
   _wbRot(m,b.hd,headLift*.58,-twist*.65,0);
   /* === HEAVY POWER-STRIDE LEGS (deep knee load, strong backward push-off digging into sand) === */
   /* stationary braced hold: left leg forward bent, right leg braced far back */
   const brUpL=-.44*st*hb,brLoL=.56*st*hb,brUpR=.34*st*hb,brLoR=.32*st*hb;
   /* driving haul stride: deep front knee plant + full rear leg extension pushing against sand */
   const driveThigh=p=>{
    const s=sin(p);
    return hb>.25?(-(.44+.14*st)*s - .16*st*hb + max(0,-s)*.14*st*hb):(-.36*s);};
   const driveKnee=p=>{
    const sw=pow(max(0,sin(p-2.15)),1.25)*(.68+.22*st*hb);
    const stanceLoad=(.28+.24*st*hb)*max(0,sin(p+.35));
    return hb>.25?max(.18*st*hb,sw+stanceLoad):max(.06,sw+.12);};
   const uL=brUpL*(1-w)+driveThigh(pL)*w,uR=brUpR*(1-w)+driveThigh(pR)*w;
   const lL=brLoL*(1-w)+driveKnee(pL)*w,lR=brLoR*(1-w)+driveKnee(pR)*w;
   _wbRot(m,b.upL,uL,0,.06*hb+.02);_wbRot(m,b.upR,uR,0,-(.06*hb+.02));
   _wbRot(m,b.loL,lL,0,0);_wbRot(m,b.loR,lR,0,0);
   /* ankle dorsiflexion/plantarflexion keeps shoes flat & pushing off sand */
   const hLean=hb*(.2+.42*st+.05*pullHeave);
   _wbRot(m,b.ftL,clamp(-(hLean+hipPitch+uL+lL)*.9,-.85,.85),0,0);
   _wbRot(m,b.ftR,clamp(-(hLean+hipPitch+uR+lR)*.9,-.85,.85),0,0);
   /* ground shoes cleanly on sand/seabed BEFORE solving arm IK */
   groundCharacterFeet(m,dt);
   /* === 2-BONE ARM IK LOCKED ONTO OVER-THE-SHOULDER ROPE (ZERO TORSO CLIPPING) === */
   const fwX=sin(footYaw),fwZ=cos(footYaw),lfX=cos(footYaw),lfZ=-sin(footYaw);
   (b.sp2||b.sp1||b.sp||b.hips).getWorldPosition(_chW);
   if(b.armR)b.armR.getWorldPosition(_shW);else _shW.copy(_chW);
   /* right-shoulder haul grip: right hand high near right shoulder/collarbone, left hand stacked below on chest */
   const pullTug=pullHeave*.035;
   const hRx=_shW.x+fwX*(.19+pullTug)+lfX*.04,hRy=_shW.y-.07-pullTug*.4,hRz=_shW.z+fwZ*(.19+pullTug)+lfZ*.04;
   const hLx=_shW.x+fwX*(.31+pullTug)+lfX*.16,hLy=_shW.y-.19-pullTug*.5,hLz=_shW.z+fwZ*(.31+pullTug)+lfZ*.16;
   /* slack casual hold: both hands relaxed in front of waist holding loose rope */
   const sRx=_chW.x+fwX*.28-lfX*.08,sRy=_chW.y-.26,sRz=_chW.z+fwZ*.28-lfZ*.08;
   const sLx=_chW.x+fwX*.34+lfX*.08,sLy=_chW.y-.28,sLz=_chW.z+fwZ*.34+lfZ*.08;
   _gR.set(sRx+(hRx-sRx)*hb,sRy+(hRy-sRy)*hb,sRz+(hRz-sRz)*hb);
   _gL.set(sLx+(hLx-sLx)*hb,sLy+(hLy-sLy)*hb,sLz+(hLz-sLz)*hb);
   /* elbows tucked forward & down under tension */
   _pR.set(-lfX*.55+fwX*.35,-.85,-lfZ*.55+fwZ*.35);
   _pL.set(lfX*.55+fwX*.35,-.85,lfZ*.55+fwZ*.35);
   _ikArm(b.armR,b.foreR,b.handR,_gR,_pR);
   _ikArm(b.armL,b.foreL,b.handL,_gL,_pL);
   /* curl fingers tightly around the braided rope */
   if(m.fingerIdx)for(const[fi,fw]of m.fingerIdx){
    _dq.setFromAxisAngle(_gxAx,(.38+.48*st)*fw);
    m.standBones[fi].quaternion.copy(m.standQuats[fi]).multiply(_dq);}
   walker.updateMatrixWorld(true);
  }else if(procWalker.visible){
   const u=procWalker.userData;
   procWalker.rotation.x=.48*st*hb;
   u.legL.rotation.x=-.4*st*hb-.42*sin(walkPh)*walkW;u.legR.rotation.x=.32*st*hb+.42*sin(walkPh)*walkW;
   u.armL.rotation.x=-1.35;u.armR.rotation.x=-1.55;procWalker.position.set(0,-.08*st*hb,0);}
  return;}
 /* ---- UNARMED HUMAN IDLE / STROLL / WALK / RUN MOCAP + GTA IV/RDR2 IK, STEP-UP & WATER-EXIT ---- */
 if(m.isGLB&&m.walkMixer&&m.mcActs){
  const wTarget=!footAir&&jump.state!=='windup'&&actSpd>.16?(sprinting?0:clamp(actSpd/2.75,.20,1)):0;
  const rTarget=!footAir&&jump.state!=='windup'&&actSpd>.16&&sprinting?clamp(actSpd/5.85,.32,1):0;
  const iTarget=max(0,1-wTarget-rTarget);
  m.mcIdleW+=(iTarget-m.mcIdleW)*min(1,dt*8.5);
  m.mcWalkW+=(wTarget-m.mcWalkW)*min(1,dt*8.5);
  m.mcRunW+=(rTarget-m.mcRunW)*min(1,dt*8.5);
  const s=max(1e-4,m.mcIdleW+m.mcWalkW+m.mcRunW);
  if(m.mcActs.idle)m.mcActs.idle.setEffectiveWeight(m.mcIdleW/s);
  if(m.mcActs.walk){m.mcActs.walk.setEffectiveWeight(m.mcWalkW/s);m.mcActs.walk.timeScale=clamp(actSpd/1.92,.52,1.48);}
  if(m.mcActs.run){m.mcActs.run.setEffectiveWeight(m.mcRunW/s);m.mcActs.run.timeScale=clamp(actSpd/3.95,.72,1.58);}
  if(!footAir&&actSpd>.15)walkPh=(walkPh+dt*(sprinting?9.2:5.2)*clamp(actSpd/(sprinting?5.8:2.8),.35,1.35))%(PI*2);
  m.walkMixer.update(dt);
  if(jump.state!=='none'||footAir){applyHumanJumpPose(m,dt);return;}
  const b=m.bones;
  const curSup=footIsle?footSupport(footIsle,footPos.x,footPos.z,footPos.y,.44):{y:footPos.y};
  const curWD=footIsle?max(0,wave(footPos.x,footPos.z)-curSup.y):0;
  const slpNow=footIsle?(footGround(footIsle,footPos.x+sin(footYaw)*.65,footPos.z+cos(footYaw)*.65)-footGround(footIsle,footPos.x,footPos.z))/.65:0;
  applyHumanEnvAwareness({
   m,dt,time,walker,footIsle,footPos,footYaw,footCamYaw,
   actSpd,sprinting,turnLean,slopeLean,slpAhead:slpNow,waterDepth:curWD,
   windStr,windG,WX,WZ,
   helper,heldDrink,crewWetAmt:crewWet[0].uWetAmt.value,
   supportFn:footSupport,_applyWbAdditive,_ikArm,
  });
  solveBipedFootIK(m,dt,walker,footIsle,footPos,footYaw,footSupport,wave,_aimBone);
  /* Hold or sip 3D Café Drink smoothly with right-arm 2-bone IK! */
  if(heldDrink&&b.armR&&b.foreR&&b.handR){
   walker.updateMatrixWorld(true);
   const fwX=sin(footYaw),fwZ=cos(footYaw),lfX=cos(footYaw),lfZ=-sin(footYaw);
   const sipEnv=sipT>0?sin(clamp((1.9-sipT)/1.9,0,1)*PI):0;
   const sipUp=Math.pow(sipEnv,.72);
   (b.sp2||b.sp1||b.sp||b.hips).getWorldPosition(_chW);
   const tgtX=_chW.x-lfX*(.24-sipUp*.20)+fwX*(.26-sipUp*.04);
   const tgtY=_chW.y-.16+sipUp*.50+sin(walkPh*2)*.01*(actSpd>.3?1:0);
   const tgtZ=_chW.z-lfZ*(.24-sipUp*.20)+fwZ*(.26-sipUp*.04);
   _gR.set(tgtX,tgtY,tgtZ);
   _pR.set(-lfX*.68+fwX*.18,-.72,-lfZ*.68+fwZ*.18);
   _ikArm(b.armR,b.foreR,b.handR,_gR,_pR);
   if(sipUp>.35&&b.hd)_applyWbAdditive(m,b.hd,-.18*sipUp,0,0);
   walker.updateMatrixWorld(true);
  }
  return;}
 /* ---- PROCEDURAL HUMAN GAIT FALLBACK (while loading / offline) ---- */
 const moving=!footAir&&actSpd>.25;
 walkW+=((moving?1:0)-walkW)*min(1,dt*8.5);
 sprintW+=((moving&&sprinting?1:0)-sprintW)*min(1,dt*6.5);
 const w=walkW,sp=sprintW,spdFreq=5.4+4.2*sp;
 walkPh=(walkPh+dt*spdFreq*max(.18,w))%(PI*2);
 const pL=walkPh,pR=(walkPh+PI)%(PI*2);
 const thigh=p=>-(.38+sp*.24)*sin(p)*w;
 const knee=p=>{const sw=pow(max(0,sin(p-2.32)),1.35)*(.82+sp*.45);const ld=exp(-pow((((p%(PI*2))-.38)/.34),2))*.14;return(sw+ld)*w;};
 const ankle=p=>(.22*sin(p-.82)+.12*max(0,-sin(p+.45)))*w;
 const armP=p=>(.34+sp*.26)*sin(p)*w;
 const elbow=p=>-(.18+sp*.42+max(0,-sin(p))*(.25+sp*.24))*w-.08*(1-w);
 const hipYaw=sin(pL)*(.075+sp*.04)*w,hipRoll=cos(pL)*.038*w,spLean=(.045+sp*.14)*w+landCrouch*.18;
 if(m.isGLB&&m.standBones&&m.standParentInv){
  const b=m.bones;
  _wbRot(m,b.hips,0,hipYaw,hipRoll);_wbRot(m,b.sp,spLean,-hipYaw*1.4,-hipRoll*.7);
  _wbRot(m,b.hd,-spLean*.45,0,0);
  _wbRot(m,b.upL,thigh(pL),0,.02);_wbRot(m,b.upR,thigh(pR),0,-.02);
  _wbRot(m,b.loL,knee(pL),0,0);_wbRot(m,b.loR,knee(pR),0,0);
  _wbRot(m,b.ftL,ankle(pL),0,0);_wbRot(m,b.ftR,ankle(pR),0,0);
  _wbRot(m,b.armL,armP(pL),0,.04*w+.02);_wbRot(m,b.armR,armP(pR),0,-.04*w-.02);
  _wbRot(m,b.foreL,elbow(pL),0,0);_wbRot(m,b.foreR,elbow(pR),0,0);
  if(jump.state!=='none'||footAir){applyHumanJumpPose(m,dt);return;}
  groundCharacterFeet(m,dt);
 }else if(procWalker.visible){
  if(jump.state!=='none'||footAir){applyHumanJumpPose(m,dt);return;}
  const u=procWalker.userData;procWalker.rotation.x=0;u.legL.rotation.x=thigh(pL);u.legR.rotation.x=thigh(pR);u.armL.rotation.x=armP(pL);u.armR.rotation.x=armP(pR);
  procWalker.position.set(0,0,0);}}
function stepFoot(dt){
 const o=footIsle;if(!o)return;
 stepBoatAuto(dt);
 /* unmanned boat carries real mass & momentum (both after crash & between rope heaves!) */
 if(!boatAuto&&(beached||ropeTied||helper.active)){
  const bSpd=hypot(S.vx,S.vz);
  if(bSpd>.03||abs(pullYawV)>.004){
   S.x+=S.vx*dt;S.z+=S.vz*dt;S.h+=pullYawV*dt;
   const fx=sin(S.h),fz=cos(S.h),rx=fz,rz=-fx;
   const gC=ground(o,S.x,S.z),gB=ground(o,S.x+fx*2.4,S.z+fz*2.4),gS=ground(o,S.x-fx*2.4,S.z-fz*2.4);
   S.y=max(wave(S.x,S.z),max(gC,(gB+gS)*.5)+.14);
   S.p+=(atan((gB-gS)/4.8)-S.p)*min(1,dt*8);
   const bSh=shoreOf(o,S.x,S.z),gFrac=clamp((-bSh+1.4)/2.6,.14,1);
   /* axial vs lateral keel friction: deep-V keel resists skidding sideways in sand */
   let vA=S.vx*fx+S.vz*fz,vS=S.vx*rx+S.vz*rz;
   if(ropeTied)vA-=sin(S.p)*3.0*dt; /* downhill slope helps slightly once moving toward sea */
   vA*=exp(-(ropeTied?(3.0+3.4*gFrac):1.85)*dt);
   vS*=exp(-(6.2+5.8*gFrac)*dt);
   if(abs(vA)<.02&&!ropeTied)vA=0;
   S.vx=fx*vA+rx*vS;S.vz=fz*vA+rz*vS;
   pullYawV*=exp(-(5.5+8.5*gFrac)*dt);
   resolveCols(o,S,2.1);
   if(gC>2.6){S.vx=S.vz=0;pullYawV=0;thud(.4);}
   if(bSpd>.35&&AC&&scrapeCool<=0)scrape();}}
 /* spring-damper hull roll rock during heavy heaves */
 pullRockV+=(-pullRock*26-pullRockV*4.8)*dt;
 pullRock=clamp(pullRock+pullRockV*dt,-.15,.15);
 if(ropeCreakT>0)ropeCreakT-=dt;
 if(breathT>0)breathT-=dt;
 if(pullShake>0)pullShake=max(0,pullShake-dt*2.4);
 if(sipT>0){sipT=max(0,sipT-dt);if(sipT===0&&heldDrink&&heldDrink.sips<=0){heldDrink=null;drinkAnchor.clear();drinkAnchor.visible=false;}}
 if(sipCooldown>0)sipCooldown=max(0,sipCooldown-dt);
 if(shopOpen){animateWalker(dt,0,false,false);syncHeldDrinkTransform();return;}
 /* === SHORELINE BEACH CHAIR RELAXATION STATE MACHINE === */
 if(rest.state!=='none'){
  const sp=rest.spot;
  const sSide=sp.side||-1;
  const capOutX=sSide*cos(sp.yaw),capOutZ=-sSide*sin(sp.yaw);
  if(rest.state==='enter'){
   rest.t=min(1,rest.t+dt/1.35);
   const moveU=_sm(0,.42,rest.t);
   footPos.set(
    rest.startX+(sp.x-rest.startX)*moveU,
    rest.startY+(sp.y-rest.startY)*moveU,
    rest.startZ+(sp.z-rest.startZ)*moveU
   );
   footYaw=rest.startYaw+atan2(sin(sp.yaw-rest.startYaw),cos(sp.yaw-rest.startYaw))*_sm(0,.35,rest.t);
   walker.position.copy(footPos);walker.rotation.y=footYaw;
   if(rest.t>=1){rest.state='lounging';rest.t=0;}
  }else if(rest.state==='lounging'){
   footPos.set(sp.x,sp.y,sp.z);footYaw=sp.yaw;
   walker.position.copy(footPos);walker.rotation.y=footYaw;
   boost=min(100,boost+4.5*dt);
   if(heldDrink&&sipT<=0){rest.autoSipT-=dt;if(rest.autoSipT<=0){rest.autoSipT=7.5+random()*3.5;triggerSip();}}
   if(K.up||K.dn||K.lf||K.rt||K.sp)exitRest();
  }else if(rest.state==='exit'){
   rest.t=min(1,rest.t+dt/1.55);
   const stepOut=_sm(.54,.96,rest.t);
   const outX=sp.x+capOutX*(.84*stepOut)+sin(sp.yaw)*(.16*stepOut);
   const outZ=sp.z+capOutZ*(.84*stepOut)+cos(sp.yaw)*(.16*stepOut);
   footPos.set(outX,max(sp.y,footGround(o,outX,outZ)),outZ);
   walker.position.copy(footPos);walker.rotation.y=sp.yaw;
   if(rest.stepFlag===0&&rest.t>=.54){rest.stepFlag=1;footstepSound('sand',.85,false);}
   if(rest.stepFlag===1&&rest.t>=.86){rest.stepFlag=2;footstepSound('sand',.92,false);}
   if(rest.t>=1){
    footYaw=sp.yaw-1.22;
    footCamYaw=footYaw;
    walker.rotation.y=footYaw;
    rest.state='none';rest.spot=null;footVx=footVz=footYawV=0;}
  }
  animateWalker(dt,0,false,false);
  syncHeldDrinkTransform();
  stepHelper(dt,o,0,0,0,0,false);
  if(AC){eg.gain.setTargetAtTime(0,AC.currentTime,.18);wg.gain.setTargetAtTime(.015,AC.currentTime,.45);wng.gain.setTargetAtTime(.022,AC.currentTime,.45);}
  return;}
 /* === ACTIVE BICYCLE RIDING PHYSICS & PARKED BIKE UPDATE === */
 if(bike.active&&bike.isle===o){
  if(bike.riding){stepBike(dt,o);return;}
  stepBike(dt,o);
 }
 /* === CAPTAIN PHYSICAL CLIMB-OUT / APPROACH / CLIMB-ABOARD (SAME 5-STAGE RULE AS CREW!) === */
 if(capBoard.state!=='none'){
  boat.position.set(S.x,S.y+.22,S.z);boat.rotation.set(-S.p,S.h,S.r+pullRock+sandList+windHeel);boat.updateMatrixWorld();U.boatInv.value.copy(boat.matrixWorld).invert();
  if(capBoard.state==='exit'){
   capBoard.t=min(1,capBoard.t+dt/3.1);
   poseCapDisembark(capBoard.t,o);
   const wdD=max(0,wave(footPos.x,footPos.z)-footGround(o,footPos.x,footPos.z));
   const sType=footSurfType(o,footPos.x,footPos.z,wdD);
   if(capBoard.step===0&&capBoard.t>=.18){capBoard.step=1;footstepSound('wood',.72,false);}
   if(capBoard.step===1&&capBoard.t>=.34){capBoard.step=2;footstepSound('wood',.74,false);}
   if(capBoard.step===2&&capBoard.t>=.54){capBoard.step=3;footstepSound('wood',.95,true);pullRockV+=capBoard.side*.52;}
   if(capBoard.step===3&&capBoard.t>=.80){
    capBoard.step=4;footstepSound(sType,.95,true);
    if(wdD<.12&&sType!=='wood'&&typeof sandGrain==='function')for(let k=0;k<6;k++)sandGrain(footPos.x,footPos.y+.04,footPos.z,random()*1.4-.7,.6+random()*1.1,random()*1.4-.7,footPos.y-.04);}
   if(capBoard.step===4&&capBoard.t>=.95){
    capBoard.step=5;footstepSound(sType,1.05,true);pullRockV-=capBoard.side*.38;
    if(wdD<.12&&sType!=='wood'&&typeof stampFootprint==='function'){stampFootprint(o,footPos.x-cos(footYaw)*.12,footPos.z+sin(footYaw)*.12,footYaw,-1,1.1,1);stampFootprint(o,footPos.x+cos(footYaw)*.12,footPos.z-sin(footYaw)*.12,footYaw,1,1.1,1);}else if(wdD>.04&&typeof spawnWaterEntrySplash==='function'){spawnWaterEntrySplash(footPos.x,wave(footPos.x,footPos.z),footPos.z,footYaw,2.2,false);}
    if(wdD<.12&&sType!=='wood'&&typeof sandGrain==='function')for(let k=0;k<8;k++)sandGrain(footPos.x,footPos.y+.04,footPos.z,random()*1.6-.8,.7+random()*1.2,random()*1.6-.8,footPos.y-.04);}
   if(capBoard.t>=1){
    capBoard.state='none';footVx=0;footVz=0;footVy=0;walkW=0;walkPh=0;stepDist=0;
    footPos.y=max(footGround(o,footPos.x,footPos.z),wave(footPos.x,footPos.z)-1.08);
    walker.position.copy(footPos);walker.rotation.y=footYaw;
    /* Schedule Michelle to autonomously stroll over to the Coastal Café / shops and chill while you explore! */
    if(!helper.active&&!boatDamaged&&shoreOf(o,S.x,S.z)>=-.6)partnerAutoT=3.2;}
   stepHelper(dt,o,0,0,0,0,false);
   return;}
  if(capBoard.state==='approach'){
   /* clean outside-hull perimeter walk to the aft boarding gap (NEVER cuts through the boat!) */
   capBoard.approachT+=dt;
   const bfx=sin(S.h),bfz=cos(S.h),brx=bfz,brz=-bfx;
   const tgtLX=capBoard.side*1.76,tgtLZ=-1.55;
   const tgtWX=S.x+brx*tgtLX+bfx*tgtLZ,tgtWZ=S.z+brz*tgtLX+bfz*tgtLZ;
   const curDX=footPos.x-S.x,curDZ=footPos.z-S.z,curLX=curDX*brx+curDZ*brz,curLZ=curDX*bfx+curDZ*bfz;
   let navX=tgtWX,navZ=tgtWZ;
   const crossSides=curLX*tgtLX<-.15&&abs(curLZ)<3.75;
   if(crossSides){
    const viaZ=curLZ>1.2?3.95:-3.95,sideS=Math.sign(curLX||1);
    if(abs(curLZ)<3.55){navX=S.x+brx*(sideS*1.88)+bfx*viaZ;navZ=S.z+brz*(sideS*1.88)+bfz*viaZ;}
    else{navX=S.x+brx*(Math.sign(tgtLX||-sideS)*1.88)+bfx*viaZ;navZ=S.z+brz*(Math.sign(tgtLX||-sideS)*1.88)+bfz*viaZ;}
   }else if(abs(curLX)<1.52&&abs(curLZ)<3.45){
    const sideS=Math.sign(curLX||tgtLX||1);
    navX=S.x+brx*(sideS*1.82)+bfx*tgtLZ;navZ=S.z+brz*(sideS*1.82)+bfz*tgtLZ;}
   const dTgt=hypot(tgtWX-footPos.x,tgtWZ-footPos.z);
   if(dTgt<.65||capBoard.approachT>5.5){
    capBoard.state='board';capBoard.t=0;capBoard.step=0;footVx=0;footVz=0;walkW=0;
    poseCapBoard(0,o);stepHelper(dt,o,0,0,0,0,false);return;}
   const prevX=footPos.x,prevZ=footPos.z;
   const ndx=navX-footPos.x,ndz=navZ-footPos.z,nd=max(1e-4,hypot(ndx,ndz));
   const moveSpd=min(3.8,max(1.5,nd*2.8));
   footVx+=((ndx/nd)*moveSpd-footVx)*min(1,dt*12);footVz+=((ndz/nd)*moveSpd-footVz)*min(1,dt*12);
   footPos.x+=footVx*dt;footPos.z+=footVz*dt;
   resolveCols(o,footPos,.46);resolveBoatCol(footPos,.48);wildlifeMgr.resolveSkiffCols(footPos,.48);
   const rawY=footGround(o,footPos.x,footPos.z),wY=wave(footPos.x,footPos.z),wdNow=max(0,wY-rawY);
   footPos.y=max(rawY,wY-1.08);
   const ty=atan2(ndx,ndz);footYaw+=atan2(sin(ty-footYaw),cos(ty-footYaw))*min(1,dt*12);
   walker.position.copy(footPos);walker.rotation.y=footYaw;
   const stepMove=hypot(footPos.x-prevX,footPos.z-prevZ),actSpd=stepMove/max(dt,1e-4);
   stepDist+=stepMove;if(stepDist>=.76){stepDist-=.76;footstepSound(footSurfType(o,footPos.x,footPos.z,wdNow),.78,false);}
   animateWalker(dt,actSpd,false,false,actSpd);
   stepHelper(dt,o,0,0,0,0,false);
   return;}
  if(capBoard.state==='board'){
   capBoard.t=min(1,capBoard.t+dt/2.9);
   poseCapBoard(capBoard.t,o);
   if(capBoard.step===0&&capBoard.t>=.22){capBoard.step=1;footstepSound('wood',.9,true);pullRockV+=capBoard.side*.42;}
   if(capBoard.step===1&&capBoard.t>=.48){capBoard.step=2;footstepSound('wood',.8,false);pullRockV-=capBoard.side*.30;}
   if(capBoard.step===2&&capBoard.t>=.68){capBoard.step=3;footstepSound('wood',.72,false);}
   stepHelper(dt,o,0,0,0,0,false);
   if(capBoard.t>=1)exitFoot(false);
   return;}}
 /* handle high-speed crash ejection flight & sand tumble get-up */
 if(crashFallT>0){
  crashFallT=max(0,crashFallT-dt);
  if(crashAir){
   crashVy-=16*dt;footPos.x+=crashVx*dt;footPos.z+=crashVz*dt;footPos.y+=crashVy*dt;
   resolveCols(o,footPos,.5);
   const gy=max(0,footGround(o,footPos.x,footPos.z));
   if(footPos.y<=gy){footPos.y=gy;crashAir=false;crashVx*=.35;crashVz*=.35;crashVy=0;shake=max(shake,.45);thud(.45);}
  }else{
   footPos.x+=crashVx*dt;footPos.z+=crashVz*dt;crashVx*=exp(-5*dt);crashVz*=exp(-5*dt);
   resolveCols(o,footPos,.5);resolveBoatCol(footPos,.55);wildlifeMgr.resolveSkiffCols(footPos,.52);footPos.y=max(0,footGround(o,footPos.x,footPos.z));}
  walker.position.copy(footPos);walker.rotation.y=footYaw;
  animateWalker(dt,0,false,false);return;}
 /* === INTERACTIVE 3D CLIMBING & MANTLING (CHAIRS, TABLES, CRATES, ROCKS, PIER EDGE) === */
 const hRig=ensureHumanRigState(men[0]);
 if(hRig&&hRig.climb.active){
  const cr=stepClimbMotion(men[0],dt,footPos,walker,procWalker,_wbRot,_ikArm,footstepSound);
  footYaw=cr.yaw;footVx=0;footVz=0;footVy=0;footAir=false;jump.state='none';walkSpd=0;
  if(ropeTied||helper.active){boat.position.set(S.x,S.y+.22,S.z);boat.rotation.set(-S.p,S.h,S.r+pullRock+sandList+windHeel);boat.updateMatrixWorld();U.boatInv.value.copy(boat.matrixWorld).invert();}
  stepHelper(dt,o,0,0,0,0,false);stepRopeVerlet(dt);updateRopeMesh();syncHeldDrinkTransform();
  return;}
 const prevX=footPos.x,prevZ=footPos.z;
 const fw=(K.up?1:0)-(K.dn?1:0),sr=(K.rt?1:0)-(K.lf?1:0);
 const fx=sin(footCamYaw),fz=cos(footCamYaw),rx=-fz,rz=fx;
 let mx=fx*fw+rx*sr,mz=fz*fw+rz*sr;const ml=hypot(mx,mz);
 const curSup0=footSupport(o,footPos.x,footPos.z,footPos.y,.44);
 const curWaterD=max(0,wave(footPos.x,footPos.z)-curSup0.y);
 const waterDrag=1-clamp(curWaterD*.36,0,.56);
 const sprint=!!K.sh&&!ropeTied&&curWaterD<.48;
 /* compute live rope load & grounding weight so player feels the 1.5-ton hull resisting their steps */
 const bfx0=sin(S.h),bfz0=cos(S.h),bowX0=S.x+bfx0*3.40,bowZ0=S.z+bfz0*3.40;
 const rdx0=footPos.x-bowX0,rdz0=footPos.z-bowZ0,rdist0=hypot(rdx0,rdz0);
 const rnx0=rdx0/max(rdist0,1e-4),rnz0=rdz0/max(rdist0,1e-4);
 const boatSh0=shoreOf(o,S.x,S.z),groundFrac=clamp((-boatSh0+1.4)/2.6,.14,1);
 const tautStart=ROPE_LEN-.44,fullLen=ROPE_LEN-.14;
 const pullDot0=ml>.01?(mx*rnx0+mz*rnz0)/ml:0;
 const pullingAway=ropeTied&&rdist0>tautStart&&ml>.01&&pullDot0>.12;
 /* speed feels heavy solo on dry sand (1.3-1.7 m/s), and noticeably faster when Michelle pushes! */
 const helpSpdBoost=helper.isPushing?(K.sh?1.75:1.45):0;
 const haulLoadSpd=pullingAway?(1.6-groundFrac*.6-ropeTens*.2+helpSpdBoost)*(1+.4*(pullHeave||0)):(3.45-ropeTens*.65);
 /* Slope-aware gait physics: uphill & water-exit climbing feel tangibly heavier */
 const curH0=curSup0.y;
 const slpAhead=ml>.01?(footGround(o,footPos.x+(mx/ml)*.65,footPos.z+(mz/ml)*.65)-curH0)/.65:0;
 const exitHeavy=hRig?1-hRig.waterExitAmt*.28:1;
 const slopeSpdMul=clamp(1-slpAhead*.34,.74,1.12)*exitHeavy;
 const tgtSlopeLean=clamp(slpAhead*.22,-.10,.15);
 slopeLean+=(tgtSlopeLean-slopeLean)*min(1,dt*6.5);
 const drinkMul=drinkT>0?drinkBoostMul:1;
 const stroll=!!(hRig&&hRig.strollMode)&&!sprint&&!ropeTied;
 let pivotMul=1;
 if(ml>.01&&!ropeTied){
  const wantYaw=atan2(mx,mz),turnGap=abs(atan2(sin(wantYaw-footYaw),cos(wantYaw-footYaw)));
  pivotMul=clamp(1-max(0,turnGap-.55)*.34,.56,1);
 }
 const baseMoveSpd=ropeTied?max(1.2,haulLoadSpd):sprint?6.75:stroll?1.48:3.18;
 const tgtSpd=baseMoveSpd*waterDrag*drinkMul*sandSoft*slopeSpdMul*pivotMul;
 const tvx=ml>.01?mx/ml*tgtSpd:0,tvz=ml>.01?mz/ml*tgtSpd:0;
 const isAccel=ml>.01;
 const acc=footAir?1.85:(ropeTied&&ropeTens>.3?(isAccel?6.5:10.5):(isAccel?(sprint?5.6:6.6):(sandSoft<.9?9.4:7.6)));
 footVx+=(tvx-footVx)*(1-exp(-acc*dt));
 footVz+=(tvz-footVz)*(1-exp(-acc*dt));
 const curHSpd=hypot(footVx,footVz);
 if(curHSpd>.035){
  const tx=footPos.x+footVx*dt,tz=footPos.z+footVz*dt;
  if(footGround(o,tx,tz)>-2.15){footPos.x=tx;footPos.z=tz;}
  else if(footGround(o,tx,footPos.z)>-2.15){footPos.x=tx;footVz=0;}
  else if(footGround(o,footPos.x,tz)>-2.15){footPos.z=tz;footVx=0;}
  else{footVx=footVz=0;}
  if(!ropeTied&&ml>.01){
   const tgtY=atan2(mx,mz);
   const hDiff=atan2(sin(tgtY-footYaw),cos(tgtY-footYaw));
   const yawStiff=sprint?58:72,yawDamp=13.5;
   footYawV+=(hDiff*yawStiff-footYawV*yawDamp)*dt;
   footYaw+=footYawV*dt;
   const tgtBank=clamp(-footYawV*(curHSpd/6.8)*.048,-.16,.16);
   turnLean+=(tgtBank-turnLean)*min(1,dt*8.0);
   if(!drag&&(performance.now()-camDragAt>5500)&&abs(sr)>.1&&fw>=0)footCamYaw+=atan2(sin(footYaw-footCamYaw),cos(footYaw-footCamYaw))*min(1,dt*.55);
  }else{
   footYawV*=exp(-10*dt);turnLean*=exp(-8*dt);
  }
 }else{
  footYawV*=exp(-10*dt);turnLean*=exp(-8*dt);
 }
 resolveCols(o,footPos,.48);
 /* solid boat hull collision — character can NEVER walk through OW·01! */
 if(!crashAir){resolveBoatCol(footPos,.48);wildlifeMgr.resolveSkiffCols(footPos,.48);}
 /* === WEIGHTY BOW-LEVER ROPE PULLING (ONLY WHEN ROPE IS GENUINELY TAUT!) === */
 let isPulling=false;
 if(ropeTied){
  const m=men[0],bfx=sin(S.h),bfz=cos(S.h),brx=bfz,brz=-bfx;
  const bowX=S.x+bfx*3.40,bowZ=S.z+bfz*3.40;
  const dx=footPos.x-bowX,dz=footPos.z-bowZ,dist=hypot(dx,dz);
  const nx=dx/max(dist,1e-4),nz=dz/max(dist,1e-4);
  const rawTens=clamp((dist-tautStart)/(fullLen-tautStart),0,1);
  const pullDot=ml>.01?(mx*nx+mz*nz)/ml:0;
  const wantPull=dist>tautStart+.06&&ml>.01&&pullDot>.12;
  /* ONLY bend back into over-the-shoulder pulling posture once the rope actually snaps taut! */
  const wantHaul=(rawTens>.08&&(wantPull||dist>tautStart+.16))?1:0;
  m.haulBlend=(m.haulBlend||0)+(wantHaul-(m.haulBlend||0))*min(1,dt*7.5);
  if(m.haulBlend>.3){
   /* face AWAY from the boat (into the pull), angled ~22 deg so rope drapes cleanly over right shoulder */
   const haulYaw=atan2(nx,nz)-.38;
   footYaw+=atan2(sin(haulYaw-footYaw),cos(haulYaw-footYaw))*min(1,dt*8);
  }else if(ml>.01){
   const walkY=atan2(mx,mz);
   footYaw+=atan2(sin(walkY-footYaw),cos(walkY-footYaw))*min(1,dt*9);
  }else{
   const faceB=atan2(-dx,-dz);
   footYaw+=atan2(sin(faceB-footYaw),cos(faceB-footYaw))*min(1,dt*5);}
  if(wantPull&&rawTens>.22){
   isPulling=true;
   const boatSpd=hypot(S.vx,S.vz);
   const wasStuck=pullStatic<.82&&boatSpd<.22;
   /* brief static sand-suction resistance before the heavy keel breaks loose */
   pullStatic=min(1,pullStatic+dt/(0.22+0.28*groundFrac));
   const brokeFree=wasStuck&&pullStatic>=.82;
   if(brokeFree){
    pullRockV+=(random()<.5?1:-1)*(.28+.22*groundFrac);
    pullShake=max(pullShake,.16+.12*groundFrac);
    ropeCreakSound(.95);
    if(AC)scrape();
    /* sand puff around bow as hull breaks static friction */
    for(let k=0;k<14;k++)if(typeof sandGrain==='function')sandGrain(bowX+random()*1.4-.7,S.y+.06,bowZ+random()*1.4-.7,nx*1.5+random()*2-1,.8+random()*2.2,nz*1.5+random()*2-1,S.y-.05);}
   /* rhythmic two-step heave pulse synced to the captain's driving legs */
   const heaveWave=.62+.38*pow(max(0,sin(walkPh*2-.4)),1.25);
   const effTens=clamp(rawTens*1.2,0,1);
   const pullForce=(6.8+4.6*heaveWave)*effTens*max(.2,pullStatic)*clamp(pullDot,.3,1);
   const fAlong=nx*bfx+nz*bfz,fSide=nx*brx+nz*brz;
   /* heavy mass along keel + much higher resistance sideways (prevents paper-boat sliding/spinning!) */
   const teamCut=helper.isPushing?.66:1.0;
   const massAlong=(1.0+1.75*groundFrac)*teamCut,massSide=(2.6+5.4*groundFrac)*teamCut;
   S.vx+=(bfx*fAlong*pullForce/massAlong+brx*fSide*pullForce/massSide)*dt;
   S.vz+=(bfz*fAlong*pullForce/massAlong+brz*fSide*pullForce/massSide)*dt;
   /* realistic bow-lever torque resisted heavily by keel dug into sand */
   const rotInertia=1.7+4.8*groundFrac;
   pullYawV+=(fSide*pullForce*.44/rotInertia)*dt;
   /* heave hull rock + subtle tactile camera micro-shake */
   pullRockV+=(fSide*pullForce*.05+sin(walkPh*2)*.26*effTens)*dt;
   if(heaveWave>.88&&ropeCreakT<=0){ropeCreakT=.95+random()*.55;ropeCreakSound(.45+.5*groundFrac*effTens);}
   if(heaveWave>.9&&groundFrac>.45&&breathT<=0){breathT=1.25+random()*.6;heaveBreathSound(.55+.4*groundFrac);}
   /* kick sand grains behind captain's digging shoes on strong driving strides */
   if(heaveWave>.85&&curWaterD<.15&&random()<.45&&typeof sandGrain==='function'){
    sandGrain(footPos.x-sin(footYaw)*.25,footPos.y+.04,footPos.z-cos(footYaw)*.25,-sin(footYaw)*(1.1+random()*1.3)+random()-.4,.6+random()*1.1,-cos(footYaw)*(1.1+random()*1.3)+random()-.4,footPos.y-.03,.032+random()*.022);}
   if(shoreOf(o,S.x,S.z)<.9&&random()<.45)spray(S.x+random()*2-1,S.y+.05,S.z+random()*2-1,nx*1.1,.8+random()*1.3,nz*1.1,.38,.12);
  }else{
   pullStatic=max(0,pullStatic-dt*2.2);
   /* gentle elastic hold force when player stands leaning on a taut line */
   if(rawTens>.6){const holdF=1.3*rawTens*rawTens,fA=nx*bfx+nz*bfz,fS=nx*brx+nz*brz;
    S.vx+=bfx*fA*holdF/(1.4+2*groundFrac)*dt;S.vz+=bfz*fA*holdF/(1.4+2*groundFrac)*dt;
    pullYawV+=fS*holdF*.18/(2+5*groundFrac)*dt;}}
  /* elastic rope tautness gently tugs player back at max line length so weight feels tangible */
  if(dist>fullLen){
   const over=dist-fullLen;
   footPos.x-=nx*over*.88;footPos.z-=nz*over*.88;
   const outV=footVx*nx+footVz*nz;if(outV>0){footVx-=nx*outV*.76;footVz-=nz*outV*.76;}
   if(dist>ROPE_LEN-.02){footPos.x=bowX+nx*(ROPE_LEN-.02);footPos.z=bowZ+nz*(ROPE_LEN-.02);}}
  resolveBoatCol(footPos,.48);}
 /* check if boat floated free (ONLY when beached, rope-tied, or crew is actively pushing the hull — NEVER when partner is just exploring/chilling!) */
 const helperPushingBoat=helper.active&&(helper.state==='approach'||helper.state==='push');
 if((beached||ropeTied||helperPushingBoat)&&shoreOf(o,S.x,S.z)>=2.0){
  ropeTied=false;beached=false;ropeMesh.visible=false;bowKnot.visible=false;pullStatic=0;pullYawV=0;
  if(helperPushingBoat)returnHelperToBoat(false);
  boatHorn();splashCurtain(4.2,false,false,.5);
  toast(boatDamaged?'OW·01 afloat! Now repair hull [E] before sailing':'OW·01 is afloat! [E] Board');}
 const wY=wave(footPos.x,footPos.z);
 const supNow=footSupport(o,footPos.x,footPos.z,footPos.y,footAir?.28:.46,0);
 const rawY=supNow.y,wdNow=max(0,wY-rawY);
 /* Buoyant chest-high bobbing in deeper water (allows swimming out & climbing back up!) */
 const gy=max(rawY,wY-1.12);
 /* === RESEARCH-BASED STANDING / RUNNING JUMP + 3D OBJECT MANTLE / CLIMB + AUTO STEP-UP === */
 if(hRig){
  if(K.sp&&!hRig.spWasDown)hRig.jumpBufT=.14;
  hRig.spWasDown=!!K.sp;
  if(hRig.jumpBufT>0)hRig.jumpBufT=max(0,hRig.jumpBufT-dt);
  if(!footAir)hRig.coyoteT=.12;else hRig.coyoteT=max(0,hRig.coyoteT-dt);
 }
 if(jump.state==='land'){
  jump.landT+=dt;
  if(jump.landT>=(jump.landDur||.25)){jump.state='none';jump.landT=0;}}
 const wantJumpOrClimb=(K.sp||(hRig&&hRig.jumpBufT>0))&&!ropeTied;
 if(wantJumpOrClimb&&!footAir&&(jump.state==='none'||(jump.state==='land'&&jump.landT>.13))){
  /* 1) Check for climbable/mantleable ledge directly ahead (stone chair, table, crate, boulder, counter, pier edge from water!) */
  const climbHit=detectClimbableLedge(o,footPos,footYaw,mx,mz,footGround,wave,.42,1.82);
  if(climbHit&&startClimbLedge(men[0],climbHit,footPos,footYaw)){
   if(hRig)hRig.jumpBufT=0;
   footVx=0;footVz=0;footVy=0;footAir=false;jump.state='none';
   walker.position.copy(footPos);walker.rotation.y=footYaw;
   return;
  }
  /* 2) Otherwise initiate Standing (0.132s deep countermovement) or Running (0.068s rapid single-leg plant) Jump! */
  if(wdNow<.72){
   if(hRig){hRig.jumpBufT=0;hRig.coyoteT=0;hRig.peakY=footPos.y;}
   const hSpdNow=hypot(footVx,footVz);
   jump.state='windup';jump.t=0;
   jump.runAmt=clamp((hSpdNow-.55)/4.4,0,1);
   jump.windupDur=jump.runAmt>.25?.068:.132;
   jump.leadSign=sin(walkPh)>=0?1:-1;
   /* Standing jump gathers feet cleanly; running jump preserves full forward drive! */
   const keepV=jump.runAmt>.25?.98:.86;
   footVx*=keepV;footVz*=keepV;
  }
 }else if(wantJumpOrClimb&&footAir&&hRig&&hRig.coyoteT>0&&jump.state!=='windup'&&wdNow<.72){
  /* Forgiving coyote-time jump right after stepping off a rock, chair, or pier edge */
  hRig.jumpBufT=0;hRig.coyoteT=0;hRig.peakY=footPos.y;
  const hSpdNow=hypot(footVx,footVz);
  jump.runAmt=clamp((hSpdNow-.55)/4.4,0,1);
  const v0=5.75+jump.runAmt*.60+(drinkT>0?.25+drinkJumpAdd:0);
  footVy=v0;jump.peakVy=v0;footAir=true;jump.state='air';jump.airT=0;stepDist=0;
  footstepSound(supNow.surf||'stone',1.02,false);
 }
 if(jump.state==='windup'){
  jump.t+=dt;
  const wDur=jump.windupDur||.11;
  if(jump.t>=wDur){
   const v0=5.75+jump.runAmt*.62+(drinkT>0?.25+drinkJumpAdd:0);
   footVy=v0;jump.peakVy=v0;footAir=true;jump.state='air';jump.airT=0;stepDist=0;
   if(hRig)hRig.peakY=footPos.y;
   /* Standing broad-jump impulse if holding direction, or running horizontal leap boost */
   if(jump.runAmt>.18){footVx+=sin(footYaw)*(.95*jump.runAmt);footVz+=cos(footYaw)*(.95*jump.runAmt);}
   else if(ml>.1){footVx+=(mx/ml)*1.15;footVz+=(mz/ml)*1.15;}
   const sType=wdNow>.06?'water':supNow.surf;
   footstepSound(sType,1.05,false);
   if(wdNow<.12&&(sType==='sand'||sType==='wetSand')&&typeof sandGrain==='function'){
    const lx=cos(footYaw)*.14,lz=-sin(footYaw)*.14;
    if(typeof stampFootprint==='function'){stampFootprint(o,footPos.x-lx,footPos.z-lz,footYaw,-1,1.3,1);stampFootprint(o,footPos.x+lx,footPos.z+lz,footYaw,1,1.3,1);}
    for(let k=0;k<12;k++)sandGrain(footPos.x+random()*.28-.14,footPos.y+.03,footPos.z+random()*.28-.14,-sin(footYaw)*(1.1+random()*1.4)+random()-.5,.6+random()*1.3,-cos(footYaw)*(1.1+random()*1.4)+random()-.5,footPos.y-.03,.030+random()*.022);
   }else if(wdNow>.04&&typeof spawnWaterEntrySplash==='function'){
    spawnWaterEntrySplash(footPos.x,wY,footPos.z,footYaw,2.6,true);}}}
 /* Mid-air ledge catch: jumping toward a boulder, table, crate, counter, or pier lip seamlessly grabs & climbs up! */
 if(footAir&&!ropeTied&&ml>.1&&footVy<2.4&&footVy>-5.5){
  const airLedge=detectClimbableLedge(o,footPos,footYaw,mx,mz,footGround,wave,.32,1.42);
  if(airLedge&&startClimbLedge(men[0],airLedge,footPos,footYaw)){
   footVx=0;footVz=0;footVy=0;footAir=false;jump.state='none';
   walker.position.copy(footPos);walker.rotation.y=footYaw;
   return;}}
 /* 0.28m step-down snap prevents micro-hopping when walking downhill */
 if(footAir||footPos.y>gy+.28||(jump.state==='air'&&footPos.y>gy)){
  if(jump.state==='none'){jump.state='air';jump.airT=0;jump.peakVy=5.6;if(hRig)hRig.peakY=footPos.y;}
  jump.airT+=dt;
  /* Asymmetric biomechanical gravity: crisp hang-time near apex for chair/rock clearance, snappy weighted descent! */
  const grav=footVy>0?18.8:21.6;
  footVy-=grav*dt;footPos.y+=footVy*dt;
  if(hRig&&footPos.y>hRig.peakY)hRig.peakY=footPos.y;
  const supLand=footSupport(o,footPos.x,footPos.z,footPos.y,.28,wdNow);
  const landGy=max(supLand.y,wY-1.12);
  if(footPos.y<=landGy){
   footPos.y=landGy;
   const dropH=hRig?max(0,hRig.peakY-landGy):0;
   const impact=clamp((-footVy/7.4)+dropH*.14,.30,1);
   if(footVy<-1.85){
    landCrouch=impact;
    jump.state='land';jump.landT=0;jump.landAmt=impact;jump.landDur=.22+impact*.10;
    /* Standing landing absorbs cleanly; running landing carries natural forward momentum */
    const dampMul=jump.runAmt>.35?(1-.14*impact):(1-.32*impact);
    footVx*=dampMul;footVz*=dampMul;
    const sType=wdNow>.06?'water':supLand.surf;
    footstepSound(sType,min(1.38,.7+impact*.65),true);
    if(wdNow<.12&&(sType==='sand'||sType==='wetSand')){
     const lx=cos(footYaw)*.15,lz=-sin(footYaw)*.15;
     if(typeof stampFootprint==='function'){stampFootprint(o,footPos.x-lx,footPos.z-lz,footYaw,-1,1.15+impact*.3,1.02);stampFootprint(o,footPos.x+lx,footPos.z+lz,footYaw,1,1.15+impact*.3,1.02);}
     const hs=sandAt(footPos.x,footPos.z);if(hs&&typeof press==='function')press(footPos.x,footPos.z,footYaw,.22,.26,(hs.y<.45?.04:.065)*impact);
     if(typeof sandGrain==='function')for(let k=0;k<round(14*impact);k++)sandGrain(footPos.x+random()*.32-.16,footPos.y+.03,footPos.z+random()*.32-.16,random()*2.1-1.05,.7+random()*1.4,random()*2.1-1.05,footPos.y-.03,.032+random()*.022);
    }else if(wdNow>.04&&typeof spawnWaterEntrySplash==='function'){
     spawnWaterEntrySplash(footPos.x,wY,footPos.z,footYaw,2.8+impact*1.8,false);
     addWaterRipple(footPos.x,footPos.z,1.15+impact*.4);}
   }else{jump.state='none';}
   footVy=0;footAir=false;}
 }else{
  /* Smooth Auto Step-Up over shop steps, stone curbs, doorsteps & low rocks (0.05-0.44m) */
  const rise=gy-footPos.y;
  if(rise>.05&&rise<=.46){
   footPos.y+=rise*min(1,dt*16);
   if(hRig&&hRig.stepUpTimer<=.05){
    hRig.stepUpAmt=clamp(rise/.32,.35,1.0);
    hRig.stepUpTimer=.28;
    hRig.stepUpLead=-hRig.stepUpLead;
   }
  }else{
   footPos.y=gy;
  }
  footVy=0;if(jump.state==='air'){jump.state='none';jump.airT=0;}
 }
 /* water splash ripples around legs when wading offshore! */
 const dxM=footPos.x-prevX,dzM=footPos.z-prevZ,stepMove=hypot(dxM,dzM);
 /* (wading ripples, ankle collars & sparkling droplet fans are now driven per-bone inside stepCharEnvInteract) */
 walker.position.copy(footPos);walker.rotation.y=footYaw;
 const actSpd=stepMove/max(dt,1e-4);
 const relFwd=(dxM*sin(footYaw)+dzM*cos(footYaw))/max(dt,1e-4);
 walkSpd=actSpd;
 /* surface-synced footstep audio (sand, wet sand, wood planks, stone, grass, shallow water) */
 if(!footAir&&actSpd>.35){
  stepDist+=stepMove;
  const stride=ropeTied?(men[0].haulBlend>.35?.66:.72):sprint?1.16:.76;
  if(stepDist>=stride){
   stepDist-=stride;
   const sType=wdNow>.06?'water':supNow.surf;
   footstepSound(sType,ropeTied?.95:sprint?1.18:.76,false);}
 }else if(actSpd<.15){stepDist=max(0,stepDist-dt*1.2);}
 windBody(dt,actSpd>.2||footAir);
 animateWalker(dt,footAir?0:actSpd,sprint,isPulling||ropeTied,relFwd);
 if(ropeTied||helper.active){boat.position.set(S.x,S.y+.22,S.z);boat.rotation.set(-S.p,S.h,S.r+pullRock+sandList+windHeel);boat.updateMatrixWorld();U.boatInv.value.copy(boat.matrixWorld).invert();}
 if(partnerAutoT>0){partnerAutoT-=dt;if(partnerAutoT<=0){partnerAutoT=-1;if(!helper.active&&!ropeTied&&!boatDamaged&&rest.state==='none')sendPartnerToShop(false);}}
 stepHelper(dt,o,mx,mz,ml,groundFrac,isPulling);
 stepRopeVerlet(dt);
 updateRopeMesh();
 syncHeldDrinkTransform();
 if(drinkT>0){drinkT-=dt;if(drinkT<=0){drinkBoostMul=1.18;drinkJumpAdd=0;}}
 if(AC){const mv=boatAuto&&boatAuto.phase==='drive'?max(.35,boatAuto.throttle||.6):0;eg.gain.setTargetAtTime(mv*.11,AC.currentTime,.12);o1.frequency.setTargetAtTime(48+mv*42,AC.currentTime,.1);o2.frequency.setTargetAtTime(24+mv*21,AC.currentTime,.1);bg.gain.setTargetAtTime(0,AC.currentTime,.08);wg.gain.setTargetAtTime(.04+mv*.14,AC.currentTime,.15);wng.gain.setTargetAtTime(.035,AC.currentTime,.2);}}
/* shop UI */
function openShop(spot){
 shopOpen=spot;for(const k in K)K[k]=false;
 $('sh_title').textContent=spot.name;$('sh_sub').textContent=spot.sub;
 $('shop').hidden=false;renderShop();if(AC)tone(540,0,.14,.12,680);}
function closeShop(){shopOpen=null;if($('shop'))$('shop').hidden=true;}
function renderShop(){
 if(!shopOpen)return;
 $('sh_cash').textContent=fmtCash(cash);
 const body=$('sh_body');body.innerHTML='';
 const mkSec=t=>{const d=document.createElement('div');d.className='sh_sec';d.textContent=t;body.appendChild(d);};
 const mkRow=({n,d,pips,maxPips,sw,btnText,cls,dis,onClick})=>{
  const r=document.createElement('div');r.className='sh_row';
  if(sw){const e=document.createElement('span');e.className='sh_sw';e.style.background=sw;r.appendChild(e);}
  const info=document.createElement('div');info.className='sh_info';
  info.innerHTML=`<div class="sh_n">${n}</div><div class="sh_d">${d}</div>`+(maxPips?`<div class="sh_pips">${Array.from({length:maxPips},(_,i)=>`<i class="${i<pips?'on':''}"></i>`).join('')}</div>`:'');
  r.appendChild(info);
  const b=document.createElement('button');b.type='button';b.className='sh_btn '+(cls||'');b.textContent=btnText;b.disabled=!!dis;b.onclick=onClick;r.appendChild(b);
  body.appendChild(r);};
 if(shopOpen.type==='shop'){
  const tabs=document.createElement('div');tabs.className='sh_tabs';
  for(const[id,lbl]of[['fleet','Fleet (6)'],['skins','Skins (12)'],['upg','Upgrades']]){
   const tb=document.createElement('button');tb.type='button';tb.textContent=lbl;
   tb.className=shopTab===id?'act':'';tb.onclick=()=>{shopTab=id;renderShop();};
   tabs.appendChild(tb);
  }
  body.appendChild(tabs);
  if(shopTab==='fleet'){
   mkSec(`Fleet · Active: ${curBoat.n}`);
   BOAT_DEFS.forEach(b=>{
    const own=boatsOwned.has(b.id),eq=activeBoatId===b.id;
    const r=document.createElement('div');r.className='sh_row';
    const sw=document.createElement('span');sw.className='sh_sw rect';sw.style.background=b.sw;r.appendChild(sw);
    const info=document.createElement('div');info.className='sh_info';
    const st=b.stats||{spd:60,hnd:60,stab:60,arm:60};
    info.innerHTML=`<div class="sh_n">${b.n}<span class="sh_tag">${b.cls}</span></div><div class="sh_d">${b.d}</div><div class="sh_stats"><span class="sh_stat">SPD<i><b style="width:${st.spd}%"></b></i></span><span class="sh_stat">HND<i><b style="width:${st.hnd}%"></b></i></span><span class="sh_stat">STAB<i><b style="width:${st.stab}%"></b></i></span><span class="sh_stat">ARM<i><b style="width:${st.arm}%"></b></i></span></div>`;
    r.appendChild(info);
    const bt=document.createElement('button');bt.type='button';
    bt.className='sh_btn '+(eq?'own':own?'':(cash>=b.c?'buy':''));
    bt.textContent=eq?'ACTIVE':own?'LAUNCH':fmtCash(b.c);
    bt.disabled=eq||(!own&&cash<b.c);
    bt.onclick=()=>{
     if(!own){if(cash<b.c)return;cash-=b.c;boatsOwned.add(b.id);chime(4);}
     else chime(2);
     hullHp=100;boatDamaged=false;
     switchBoat(b.id);save();renderShop();
    };
    r.appendChild(bt);body.appendChild(r);
   });
  }else if(shopTab==='skins'){
   mkSec(`Hull Skins & Liveries · ${curBoat.n}`);
   const grid=document.createElement('div');grid.className='sh_skins';
   SKIN_DEFS.forEach(p=>{
    const own=paintsOwned.has(p.id),eq=paint===p.id;
    const card=document.createElement('button');card.type='button';
    card.className='sh_skin'+(eq?' sel':'');
    card.disabled=eq||(!own&&cash<p.c);
    card.innerHTML=`<span class="sh_skin_bar" style="background:${p.sw}"></span><div class="sh_skin_meta"><div style="min-width:0"><div class="sh_skin_nm">${p.n}</div><div class="sh_skin_tg">${p.tag}</div></div><span class="sh_skin_bt ${eq?'own':own?'':(cash>=p.c?'buy':'')}">${eq?'ACTIVE':own?'EQUIP':fmtCash(p.c)}</span></div>`;
    card.onclick=()=>{
     if(!own){if(cash<p.c)return;cash-=p.c;paintsOwned.add(p.id);toast(`Unlocked ${p.n}!`);}
     else toast(`Equipped ${p.n} on ${curBoat.n}`);
     applyPaint(p.id);save();chime(2);renderShop();
    };
    grid.appendChild(card);
   });
   body.appendChild(grid);
  }else{
   mkSec('Hull & Engine Status');
   mkRow({n:boatDamaged?'Repair Damaged Hull & Engine':'Hull & Engine Condition',d:boatDamaged?'Required before sailing or whistling boat':`${curBoat.n} · ${hullHp}% integrity`,
    btnText:boatDamaged||hullHp<100?(cash>=120?'$120':'PATCH'):'OK',cls:boatDamaged||hullHp<100?'buy':'own',dis:!boatDamaged&&hullHp>=100,
    onClick:()=>{repairBoat(cash<120);renderShop();}});
   mkSec('Performance Upgrades (Shared Fleet)');
   UPG_DEFS.forEach(u=>{const lv=upg[u.k],mx=u.costs.length,cost=lv<mx?u.costs[lv]:0;
    mkRow({n:u.n,d:lv<mx?`${u.d} · Tier ${lv+1}/${mx}`:`Maxed out (${mx}/${mx})`,pips:lv,maxPips:mx,
     btnText:lv<mx?fmtCash(cost):'MAX',cls:lv<mx?(cash>=cost?'buy':''):'own',dis:lv>=mx||cash<cost,
     onClick:()=>{if(cash<cost||lv>=mx)return;cash-=cost;upg[u.k]++;save();chime(3);toast(`${u.n} upgraded to Tier ${upg[u.k]}!`);renderShop();}});});
  }
 }else if(shopOpen.type==='fuel'){
  mkSec('Dock Services');
  mkRow({n:'Nitro Overcharge',d:'Fill boost tank to 100% instantly',btnText:boost>=99?'FULL':fmtCash(100),cls:boost>=99?'own':(cash>=100?'buy':''),dis:boost>=99||cash<100,
   onClick:()=>{if(cash<100)return;cash-=100;boost=100;save();chime(2);toast('Boost tank charged to 100%!');renderShop();}});
  mkRow({n:'Golden Beacon Ping',d:'Spawn a 3× cash Golden Beacon nearby',btnText:goldBeacon?'ACTIVE':fmtCash(150),cls:goldBeacon?'own':(cash>=150?'buy':''),dis:goldBeacon||cash<150,
   onClick:()=>{if(cash<150)return;cash-=150;newBeacon();setBeaconGold(true);save();chime(4);toast('Golden Beacon marked on radar (3× cash)!');renderShop();}});
  mkRow({n:'Auto-Reveal Nearest Island',d:'Chart next undiscovered harbor (+$0 fee)',btnText:'CHART',cls:'',dis:false,
   onClick:()=>{const u=[...isles.values()].filter(x=>!found.has(ikey(x))).sort((a,b)=>hypot(a.x-S.x,a.z-S.z)-hypot(b.x-S.x,b.z-S.z))[0];if(u){toast(`Next harbor: ${u.name} (${round(hypot(u.x-S.x,u.z-S.z))}m)`);}else toast('All nearby islands charted!');}});
 }else if(shopOpen.type==='bike'){
  mkSec('Coastal Bicycles · Buy & Ride Along the Sea');
  BIKE_DEFS.forEach(b=>{
   const own=bikesOwned.has(b.id);
   const ridingThis=bike.active&&bike.riding&&bike.def.id===b.id;
   const freeTest=b.id==='cruiser'&&bikesOwned.size===0&&cash<b.c;
   mkRow({
    n:b.n,
    d:own?`${b.d} · Owned`:freeTest?`${b.d} · Free Harbor Test Ride!`:`${b.d} · Top ${round(b.maxSpd*3.6)} km/h`,
    sw:b.sw,
    btnText:ridingThis?'RIDING':own?'RIDE':freeTest?'TEST RIDE':fmtCash(b.c),
    cls:ridingThis?'own':(own||freeTest||cash>=b.c?'buy':''),
    dis:ridingThis||(!own&&!freeTest&&cash<b.c),
    onClick:()=>{
     if(!own&&!freeTest){
      if(cash<b.c)return;
      cash-=b.c;bikesOwned.add(b.id);activeBike=b.id;save();chime(3);
      toast(`Purchased ${b.n}!`);
     }else if(own){activeBike=b.id;save();}
     spawnAndRideBike(b.id,shopOpen);
    }
   });
  });
 }else if(shopOpen.type==='cafe'){
  mkSec('Handcrafted Coastal Drinks');
  CAFE_DRINKS.forEach(dr=>{
   const holding=heldDrink&&heldDrink.id===dr.id;
   mkRow({n:dr.n,d:holding?`In your hand (${heldDrink.sips}/${heldDrink.maxSips} sips) · [F] sip`:dr.d,sw:dr.sw,
    btnText:holding?'HOLDING':fmtCash(dr.c),cls:holding?'own':(cash>=dr.c?'buy':''),dis:holding||cash<dr.c,
    onClick:()=>{if(cash<dr.c)return;cash-=dr.c;equipDrink(dr);save();sipSound();toast(`Grabbed ${dr.n}! Walk to a beach chair to relax · [F] Sip`);renderShop();}});});
  mkSec('Island Ambience');
  mkRow({n:'Golden Hour Mode',d:'Switch lighting to Sunset & warm string lights',btnText:'SUNSET',cls:'',dis:false,onClick:()=>{setTime(1);save();toast('Golden Hour ambience');}});
  mkRow({n:'Night Harbor Mode',d:'Switch to Night · watch pier lights glow',btnText:'NIGHT',cls:'',dis:false,onClick:()=>{setTime(2);save();toast('Night harbor ambience');}});
  mkRow({n:'Acoustic Chill Guitar',d:'Warm unplugged coastal guitar while relaxing on shore [L]',btnText:loungeAmb.musicEnabled?'ON':'PLAY',cls:loungeAmb.musicEnabled?'own':'buy',dis:false,onClick:()=>{toggleChillMusic();renderShop();}});
  mkRow({n:'Tune Live Radio',d:'Cycle Chennai & English FM stations',btnText:'TUNER',cls:'',dis:false,onClick:()=>{closeShop();toggleRadioUI(true);}});
 }}
function findPrompt(){
 if(paused||shopOpen||MP.on)return null;
 if(!onFoot){
  for(const o of near){const dp=hypot(S.x-o.dockX,S.z-o.dockZ),sh=shoreOf(o,S.x,S.z);
   if((dp<18||sh<15)&&abs(spd)<20)return{kind:'land',o,label:sh<.8?`Step Ashore · ${o.name}`:`Land at ${o.name}`};}
  return null;}
 if(crashFallT>0||capBoard.state!=='none')return null;
 const o=footIsle;if(!o)return null;
 if(bike.riding)return bike.mountState==='none'?{kind:'dismount',label:`Park ${bike.def.n} · [B] Bell · [Space] Skid`}:null;
 if(rest.state==='lounging'){const withHer=helper.active&&helper.state==='lounging';return heldDrink?{kind:'sip',label:withHer?`Cheers & Sip Together (${heldDrink.sips})`:`Sip ${heldDrink.name} (${heldDrink.sips}) · [WASD] Stand`}:{kind:'stand',label:'Stand Up'};}
 if(rest.state!=='none')return null;
 if(ropeTied)return{kind:'untie',label:helper.active?'Untie Rope (Crew helping!)':'Untie Rope · [Shift] Crew Help'};
 const bfx=sin(S.h),bfz=cos(S.h),bowX=S.x+bfx*3.1,bowZ=S.z+bfz*3.1;
 const dBow=hypot(footPos.x-bowX,footPos.z-bowZ),boatSh=shoreOf(o,S.x,S.z),dBoat=hypot(footPos.x-S.x,footPos.z-S.z);
 if(boatSh<1.9&&dBow<5.2)return{kind:'tie',label:'Tie Rope to Bow'};
 if(boatDamaged&&dBoat<7.8)return{kind:'repair',label:cash>=120?'Repair OW·01 · $120':'Emergency Patch (Free)'};
 if(bike.active&&!bike.riding&&bike.isle===o&&hypot(footPos.x-bike.x,footPos.z-bike.z)<2.8)return{kind:'mountBike',label:`Ride ${bike.def.n}`};
 if(dBoat<8.5&&boatSh>=-1.2)return{kind:'board',label:'Board Boat'};
 let bestFreeRest=null,bestFreeD=1e9;
 for(const sp of o.spots){
  if(sp.type==='chest'&&looted.has(sp.id))continue;
  if(sp.type==='lookout'&&lookouts.has(sp.id))continue;
  const d=hypot(footPos.x-sp.x,footPos.z-sp.z);
  if(sp.type==='rest'){
   if(d<3.2&&!isSeatTaken(sp,'player')&&d<bestFreeD){bestFreeD=d;bestFreeRest=sp;}
   continue;
  }
  if(d<sp.r){
   if(sp.type==='chest')return{kind:'chest',sp,o,label:'Open Chest · $350'};
   if(sp.type==='lookout')return{kind:'lookout',sp,o,label:'Claim Lookout · $120'};
   return{kind:'shop',sp,label:`Enter ${sp.name}`};}}
 if(bestFreeRest)return{kind:'rest',sp:bestFreeRest,o,label:heldDrink?`Relax & Sip ${heldDrink.name}`:'Relax in Beach Chair'};
 return null;}
function triggerPrompt(){
 const p=findPrompt();if(!p)return;
 if(p.kind==='land')enterFoot(p.o,shoreOf(p.o,S.x,S.z)<2.5);
 else if(p.kind==='board')startCapBoard();
 else if(p.kind==='tie'){ropeTied=true;pullStatic=0;pullYawV=0;seedRopeNodes();ropeSound();toast('Bowline tied! Pull toward sea · [Shift] Call crew to push');}
 else if(p.kind==='untie'){ropeTied=false;ropeMesh.visible=false;bowKnot.visible=false;pullStatic=0;ropeSound();toast('Rope untied');}
 else if(p.kind==='repair'){repairBoat(cash<120);}
 else if(p.kind==='shop')openShop(p.sp);
 else if(p.kind==='rest')startRest(p.sp);
 else if(p.kind==='sip')triggerSip();
 else if(p.kind==='stand')exitRest();
 else if(p.kind==='dismount')dismountBike();
 else if(p.kind==='mountBike')mountParkedBike();
 else if(p.kind==='chest'){
  looted.add(p.sp.id);cash+=350;save();chime(5);
  if(p.o.chest){p.o.chest.lid.rotation.x=-1.65;p.o.chest.glow.visible=false;}
  toast('Treasure Chest opened! +$350');}
 else if(p.kind==='lookout'){
  lookouts.add(p.sp.id);cash+=120;save();chime(4);toast(`${p.o.name} Overlook discovered! +$120`);}}
function rampAt(x,z){
 for(const r of ramps){const dx=x-r.x,dz=z-r.z;if(dx*dx+dz*dz>(r.len*r.len+r.w*r.w))continue;
  const c=cos(r.ang),s=sin(r.ang),lx=dx*c-dz*s,lz=dx*s+dz*c;
  if(abs(lx)<=r.w*.5+.35&&abs(lz)<=r.len*.5){
   const u=(lz+r.len*.5)/r.len,ry=r.y-.7+(r.h+.7)*u*u,slp=atan2(2*(r.h+.7)*u/r.len,1);
   return{r,u,ry,slp};}}
 return null;}
function toast(s){const m=$('msg');m.textContent=s;m.style.opacity=1;clearTimeout(tmsg);tmsg=setTimeout(()=>m.style.opacity=0,2400);}
function step(dt){
 const bp=curBoat,hL=bp.halfLen,hB=bp.halfBeam;
 const fx=sin(S.h),fz=cos(S.h),th=(K.up?1:0)-(K.dn?1:0),st=(K.lf?1:0)-(K.rt?1:0);
 const at=(f,l)=>wave(S.x+fx*f+fz*l,S.z+fz*f-fx*l);
 const hb=at(hL,0),hs=at(-hL,0),hl=at(0,hB),hr=at(0,-hB),wy=(hb+hs+hl+hr)/4;
 const tw=U.uTsunami.value,tsuOn=tw.w>.5;
 const wv=clamp((wy-S.pw)/dt,tsuOn?-18:-9,tsuOn?32:9);S.pw=wy;
 let v=S.vx*fx+S.vz*fz,lat=S.vx*fz-S.vz*fx;
 if(comboT>0){comboT-=dt;if(comboT<=0){comboT=0;combo=0;}}
 if(rampCool>0)rampCool-=dt;
 const rm=rampAt(S.x,S.z),hitRamp=rm&&S.y>=rm.ry-1.5&&S.y<=rm.ry+1.1;
 const surfY=hitRamp?max(wy,rm.ry):wy,depth=surfY-S.y,fall=-S.vy;
 const rDir=rm?sin(S.h)*sin(rm.r.ang)+cos(S.h)*cos(rm.r.ang):0;
 const slope=hitRamp&&abs(rDir)>.3?rm.slp*(rDir>0?1:-1):clamp(atan((hb-hs)/(hL*2)),tsuOn?-.78:-.48,tsuOn?.78:.48);
 /* 4-corner hull hydrostatics: real bow / stern / chine submersion scaled per vessel */
 const yBow=S.y+sin(S.p)*hL,yStern=S.y-sin(S.p)*hL,yPort=S.y+sin(S.r)*hB,yStbd=S.y-sin(S.r)*hB;
 const dBow=hitRamp?0:max(0,hb-yBow),dStern=hitRamp?0:max(0,hs-yStern),dPort=hitRamp?0:max(0,hl-yPort),dStbd=hitRamp?0:max(0,hr-yStbd);
 const imm=(dBow+dStern)*.35+(dPort+dStbd)*.15,anyWet=hitRamp||dBow>.04||dStern>.04||dPort>.04||dStbd>.04;
 onRamp=!!hitRamp;flying=!beached&&!anyWet&&depth<-.18;
 boostOn=!!K.sp&&boost>(boostOn?.5:2);
 const bstDrain=1-upg.bst*.2,bstRegen=1+upg.bst*.28;
 if(boostOn)boost=max(0,boost-(flying?18:30)*bstDrain*dt);else boost=min(100,boost+(9+(MP.on&&MP.drafting?14:0))*bstRegen*dt);
 boostF+=((boostOn?1:0)-boostF)*min(1,dt*10);
 if(cavT>0)cavT-=dt;if(landDelay>0)landDelay-=dt;
 S.vy-=(19+7*clamp(-S.vy*.5,0,1))*dt;
 if(hitRamp){
  S.y=max(S.y,rm.ry);const rv=max(0,v*(rDir>0?1:-1));
  if(rm.u>.84&&rv>9&&rampCool<=0){S.vy=min(14.5,max(S.vy,rv*sin(rm.slp)*(.68/Math.sqrt(max(.45,bp.mass)))+3.2));boost=min(100,boost+18);rampsJumped++;save();rampCool=.65;shake=max(shake,.22);toast('Ramp launch! +Boost');if(AC)tone(360,0,.35,.18,740);}
  else S.vy=min(14.5,max(S.vy,rv*sin(rm.slp)*.85*(rDir>0?1:-1)));
 }else if(anyWet){
  /* progressive per-hull buoyancy + quadratic hydrodynamic entry drag */
  const relVy=S.vy-wv;
  S.vy+=min(imm,tsuOn?6.0:2.2)*(tsuOn?bp.buoyKTsu:bp.buoyK)*dt;
  if(relVy<0)S.vy+=min(-relVy*.96,min(tsuOn?3.0:1.8,imm*(tsuOn?1.75:1.45))*(-relVy*relVy)*(tsuOn?.38:.32)*dt);
  S.vy+=(wv-S.vy)*min(1,((tsuOn?5.0:bp.vertDamp)+imm*(tsuOn?6.0:bp.immDamp))*dt);
  if(v>20&&wv>1.5&&depth<.42&&S.air===0)S.vy=min(tsuOn?24:10.2,max(S.vy,wv*.94));}
 S.y=max(S.y+S.vy*dt,hitRamp?rm.ry:wy-(tsuOn?.65:2.3));
 /* secondary bow slap after a stern-first touchdown */
 if(bowArm>0){bowSlapT+=dt;if(dBow>.09&&bowSlapT>.08){const bk=clamp(abs(S.pv)*2.4+fall*.35,2.5,8.5);splashCurtain(bk,true,false,.52);splashSound(bk*.65,.45);camDipV+=min(2.4,bk*.24);shake=max(shake,min(.45,bk*.05));U.imp.value.set(S.x+fx*(hL*.92),S.z+fz*(hL*.92),0,clamp(bk/12,.25,.7));bowArm=0;}else if(bowSlapT>.95)bowArm=0;}
 if(flying){S.air+=dt;S.peakY=max(S.peakY,max(0,S.y-wy));if(S.air<1.8)boost=min(100,boost+8*dt);}
 else{if(S.air>.32&&anyWet){
   const relP=S.p-slope,err=abs(relP),hit=max(0,wv-S.vy+fall*.55),pk=S.peakY,at_=S.air;
   const noseDown=relP<-.18,sternFirst=relP>.14,flat=clamp(1-abs(relP-.04)*1.6,.2,1);
   shake=min(tsuOn?.75:1.3,hit*.06+err*.75);splashLens=min(1,max(splashLens,hit*.07));camDipV+=min(5.2,hit*.42+flat*.9);
   splashCurtain(hit,noseDown,sternFirst,tsuOn?.52:1);splashSound(hit,flat);
   U.imp.value.set(S.x+fx*(noseDown?hL*.68:sternFirst?-hL*.68:0),S.z+fz*(noseDown?hL*.68:sternFirst?-hL*.68:0),0,clamp(hit/8.5,.32,1.45));
   cavT=clamp(hit*.075,.18,.68);landDelay=.24;
   if(noseDown){
    v*=1-min(.44,(-relP)*.62);S.pv=min(3.2,S.pv+min(2.8,(-relP)*hit*.34));
   }else if(sternFirst){
    v*=1-min(.14,err*.22);S.pv*=.45;bowArm=1;bowSlapT=0;
   }else{v*=1-min(.28,err*.48);S.pv*=.38;}
   let lbl='Smooth!',landCash=0;if(err<.15||(sternFirst&&relP<.28)){lbl='Perfect!';boost=min(100,boost+36);v*=1.05;landCash=100;cash+=landCash;}else if(err<.34){lbl='Smooth!';boost=min(100,boost+20);}else{lbl=noseDown?'Bow stuff!':'Hard slap!';}
   let rec='';if(at_>best){best=at_;rec='New airtime record! ';}if(pk>bestH){bestH=pk;if(!rec)rec='New height record! ';}if(rec||landCash)save();
   toast(`${rec}${lbl} ${at_.toFixed(2)} s · ${pk.toFixed(1)} m${landCash?' · +$'+landCash:''}`);}
  S.air=0;S.peakY=0;}
 if(!flying){
  const dryStuck=beached&&beachIsle&&shoreOf(beachIsle,S.x,S.z)<bp.dryStuckCut;
  const engDead=boatDamaged;
  const engMul=1+upg.eng*.2,topMul=1+upg.eng*.15,trimMul=1+upg.trim*.14;
  const draftMul=(MP.on&&MP.drafting)?1.12:1;
  const drvT=(dryStuck||engDead)?0:(boostOn?bp.boostThrust:th>0?bp.thrust:th<0?-bp.revThrust:0)*engMul*draftMul*(.55+.0045*hullHp),dragK=(boostOn?bp.boostDragK:bp.dragK)/((topMul*draftMul)*(topMul*draftMul));
  if(engDead&&th!==0&&beachToastCool<=0){beachToastCool=3.8;sputterSound();toast(`Engine damaged! [E] Step ashore & repair ${bp.n}`);}
  v+=drvT*(cavT>0?.55:1)*dt;v-=(v*abs(v)*dragK+v*bp.linDrag)*dt;v=max(v,-bp.revThrust);lat*=exp(-bp.latDamp*trimMul*dt);
  if(tsuOn){
   const dsT=S.x*tw.x+S.z*tw.y-tw.z;
   if(abs(dsT)<24){
    const pushK=exp(-(dsT*dsT)/320)*tw.w*dt/Math.sqrt(max(.45,bp.mass));
    v+=(tw.x*fx+tw.y*fz)*pushK*.75;
    lat+=(tw.x*fz-tw.y*fx)*pushK*.75;
    if(dsT>-6&&dsT<14&&random()<.45)spray(S.x+random()*3-1.5,wy+.4,S.z+random()*3-1.5,tw.x*4,2+random()*3,tw.y*4,.45,.16);
   }
  }
  S.h+=st*dt*bp.turnRate*trimMul*clamp(v/9,-1,1)*(1-min(bp.speedTurnLoss,abs(v)/120));
  const tp=slope+clamp(v/35,0,1)*.07,tr=hitRamp?0:atan((hl-hr)/(hB*2))*.8-st*clamp(v/30,-1,1)*bp.bankK;
  const pK=landDelay>0?bp.pitchK*.4:bp.pitchK,pD=landDelay>0?bp.pitchDamp*.65:bp.pitchDamp;
  S.pv+=((tp-S.p)*pK-S.pv*pD+(dBow-dStern)*(tsuOn?8:14)/max(.6,bp.mass))*dt;
  S.rv+=((tr-S.r)*bp.rollK-S.rv*bp.rollDamp+(dPort-dStbd)*(tsuOn?7:12)/max(.6,bp.mass))*dt;
 }else{v*=exp(-.055*dt);S.pv+=(-th*bp.airPitchRate-.16)*dt;S.pv*=exp(-1.5*dt);S.rv-=S.r*4*dt;S.rv*=exp(-2*dt);S.h+=st*dt*bp.airTurnRate;}
 S.p=clamp(S.p+S.pv*dt,tsuOn?-.85:-.72,tsuOn?.85:.72);S.r=clamp(S.r+S.rv*dt,-.78,.78);
 if(!Number.isFinite(v))v=0;if(!Number.isFinite(lat))lat=0;
 if(!Number.isFinite(S.y))S.y=wy;if(!Number.isFinite(S.vy))S.vy=0;if(!Number.isFinite(S.p))S.p=0;if(!Number.isFinite(S.r))S.r=0;
 S.vx=v*fx+lat*fz;S.vz=v*fz-lat*fx;S.x+=S.vx*dt;S.z+=S.vz*dt;spd=v;
 if(beachToastCool>0)beachToastCool-=dt;
 if(hitCool>0)hitCool-=dt;
 let anyBeached=false;
 for(const o of near.slice(0,3)){
  const dx=S.x-o.x,dz=S.z-o.z,d=hypot(dx,dz),er=edge(o,atan2(dz,dx)),sh=d-er,key=ikey(o),prevSh=prevShMap.has(key)?prevShMap.get(key):99;
  prevShMap.set(key,sh);
  if(MP.on){
   const RACE_PAD=9.5+max(0,hB-1.1);
   if(sh<RACE_PAD){
    const nx=dx/max(d,.01),nz=dz/max(d,.01),radVel=S.vx*nx+S.vz*nz;
    S.x=o.x+nx*(er+RACE_PAD);S.z=o.z+nz*(er+RACE_PAD);
    if(radVel<0){
     S.vx-=nx*radVel*1.18;S.vz-=nz*radVel*1.18;
     S.vx*=.90;S.vz*=.90;
     const outAng=atan2(nx,nz),dA=atan2(sin(S.h-outAng),cos(S.h-outAng));
     if(abs(dA)>PI*.55)S.h+=Math.sign(dA||1)*min(abs(dA)-PI*.55,.16);
     if(hitCool<=0){
      hitCool=.45;shake=max(shake,min(.28,-radVel*.014));scrape();
      const wyR=wave(S.x,S.z);
      for(let k=0;k<6;k++)spray(S.x-nx*1.2+(random()-.5),wyR+.15,S.z-nz*1.2+(random()-.5),nx*2+(random()-.5)*2,1+random()*2,nz*2+(random()-.5)*2,.35,.1);
      if(beachToastCool<=0){beachToastCool=2.8;toast('Islands off-limits during race!');}
     }
    }
   }
   continue;
  }
  if(d<o.r*1.25+70&&!found.has(key)){found.add(key);cash+=250;save();toast(`Discovered ${o.name} · +$250`);chime();}
  if(sh<5.5+bp.draft){
   const nx=dx/max(d,.01),nz=dz/max(d,.01),radVel=S.vx*nx+S.vz*nz;
   if(sh<.6&&prevSh>=.6&&radVel<-8&&S.y<ground(o,S.x,S.z)+1.4){
    shake=min(.6,-radVel*.02);thud(min(1,-radVel/30));
    if(radVel>=-24)toast('Ran aground · sliding up the sand');
    else if(damageHull(min(8,-radVel-24),'Hard grounding')){crashEject(o,fx,fz,-radVel);return;}}
   if(sh<bp.beachCut&&S.y<ground(o,S.x,S.z)+1.4){
    anyBeached=true;beachIsle=o;
    const gC=ground(o,S.x,S.z),gB=ground(o,S.x+fx*hL,S.z+fz*hL),gS=ground(o,S.x-fx*hL,S.z-fz*hL);
    S.y=max(S.y,max(gC,(gB+gS)*.5)+bp.groundClear);
    const bSlp=atan((gB-gS)/(hL*2));S.p+=(bSlp-S.p)*min(1,dt*8);S.pv*=exp(-6*dt);
    const sp=hypot(S.vx,S.vz),sDrag=sh<.6&&sp>4?max(0,sp-(((ground(o,S.x,S.z)<.45?10:18)*bp.sandDragMul)+max(0,10-sp))*dt)/sp:exp(-(sh<-.5?4.6*bp.sandDragMul:2.2*bp.sandDragMul)*dt);S.vx*=sDrag;S.vz*=sDrag;if(S.vy<0)S.vy=0;
    if(abs(v)>1.2){scrape();}
    if(sh<bp.dryStuckCut&&th!==0&&beachToastCool<=0){beachToastCool=4.5;toast('Beached on dry sand! [E] Step ashore & pull with rope');}}
   else if(sh<5&&abs(v)>3)scrape();
   const hit=hitSolid(o);
   if(hit>2&&hitCool<=0){
    hitCool=.6;shake=max(shake,min(1,hit*.04));thud(min(1,hit/22));scrape();
    if(hit>5){
     burst(hit*5);
     if(damageHull((hit-5)*3.2,hit>16?'Heavy rock strike':'Rock hit')){
      crashEject(o,fx,fz,max(13,hit));S.vx=S.vz=0;return;}}}
   if(ground(o,S.x,S.z)>2.4){S.x+=nx*1.2;S.z+=nz*1.2;S.vx*=-.25;S.vz*=-.25;if(radVel<-3){shake=min(1,-radVel*.04);thud(-radVel/22);}}}}
 beached=anyBeached;
 wildlifeMgr.resolveSkiffBoatHit(S,wave,spray,thud,scrape);
 if(hypot(S.x-bea.position.x,S.z-bea.position.z)<(MP.on?16:7+max(0,hB-1.1)))reach();
 const a=abs(v);
 /* Dynamic bow spray wings + hull wetness surge + idle lapping droplets (matching ref photos 1, 2, 3, 5!) */
 const tgtSpray=(flying||onRamp||beached)?0:clamp((a-3.2)/13.5,0,1.25)*(1+clamp(dBow*.95,0,.85)+boostF*.35);
 bowSprayAmt+=(tgtSpray-bowSprayAmt)*min(1,dt*(tgtSpray>bowSprayAmt?8.5:4.2));
 const tgtWet=(flying||onRamp)?0:clamp(a/20+dBow*.85+boostF*.32,0,1);
 hullWetMem=tgtWet>hullWetMem?hullWetMem+(tgtWet-hullWetMem)*min(1,dt*10):max(0,hullWetMem-dt*.24);
 if(!flying&&!onRamp&&!beached){
  if(a>4){
   /* Boiling twin prop-wash mist + flared chine spray + backlit glassy water droplets! */
   const nSp=min(14,Math.ceil(a*(boostOn?.52:.34)));
   for(let i=0;i<nSp;i++){const s=random()<.5?1:-1,o=2.4+random()*a*.14;
    spray(S.x-fx*bp.wakeOff+fz*s*(bp.halfBeam*.32)+random()*.5-.25,wy+.08,S.z-fz*bp.wakeOff-fx*s*(bp.halfBeam*.32)+random()*.5-.25,S.vx*.36+random()*2.2-1.1,.9+random()*a*(boostOn?.15:.10),S.vz*.36+random()*2.2-1.1,.42+random()*.45,.10+random()*(boostOn?.22:.16));
    spray(S.x+fx*(hL*.42)+fz*s*bp.wakeW,wy+.16,S.z+fz*(hL*.42)-fx*s*bp.wakeW,S.vx*.46+fz*s*o,.6+random()*a*.09,S.vz*.46-fx*s*o,.26+random()*.32,.07+random()*.11);}
   if(typeof waterDrop==='function'){
    const nDr=min(8,Math.ceil(a*.28+dBow*5));
    for(let i=0;i<nDr;i++){const s=i%2?1:-1,o=2.2+random()*a*.17;
     const bx=S.x+fx*(hL*.58+(random()-.4)*.9)+fz*s*(bp.halfBeam*.98),bz=S.z+fz*(hL*.58+(random()-.4)*.9)-fx*s*(bp.halfBeam*.98);
     waterDrop(bx,wy+.18,bz,S.vx*.42+fz*s*o,1.2+random()*a*.13+dBow*2.6,S.vz*.42-fx*s*o,.36+random()*.34,.028+random()*.042,i%3===0?1:0,false);}
    if(a>7)for(let i=0;i<2;i++){const s=i%2?1:-1;
     waterDrop(S.x-fx*(bp.wakeOff-.6)+fz*s*(bp.halfBeam*.34),wy+.14,S.z-fz*(bp.wakeOff-.6)-fx*s*(bp.halfBeam*.34),S.vx*.25+(random()-.5)*2.4,1.2+random()*a*.08,S.vz*.25+(random()-.5)*2.4,.42+random()*.28,.032+random()*.034,1,false);}
   }
  }else if(typeof waterDrop==='function'&&(dBow>.05||dStern>.05)&&random()<dt*16){
   /* Idle / anchored swim-platform & bow lapping bubbles (matching ref photo 2!) */
   const atBow=random()<.4,s=random()<.5?1:-1;
   const lx=atBow?S.x+fx*(hL*.85)+fz*s*(bp.halfBeam*.6):S.x-fx*(hL*1.04)+fz*s*(random()*.7*bp.halfBeam);
   const lz=atBow?S.z+fz*(hL*.85)-fx*s*(bp.halfBeam*.6):S.z-fz*(hL*1.04)-fx*s*(random()*.7*bp.halfBeam);
   waterDrop(lx,wy+.06,lz,fz*s*.45,.45+random()*.55,-fx*s*.45,.34+random()*.22,.024+random()*.022,random()<.5?1:0,false);
  }
 }
 if(scrapeCool>0)scrapeCool-=dt;
 if((gullT-=dt)<=0){gullT=13+random()*14;if(near[0]&&hypot(near[0].x-S.x,near[0].z-S.z)<320)gullCry();}
 if(AC){const n=AC.currentTime,gas=th>0||boostOn,rpm=.1+a/45+(gas?.18:0)+(boostOn?.28:0)+(flying&&gas?.3:0),hz=bp.engineHz||1;
  o1.frequency.setTargetAtTime((36+rpm*90)*hz,n,.08);o2.frequency.setTargetAtTime((18.2+rpm*45)*hz,n,.08);ef.frequency.setTargetAtTime(180+rpm*800*hz,n,.1);eg.gain.setTargetAtTime(.06+.09*min(1,rpm),n,.1);
  wg.gain.setTargetAtTime(flying?.03:.1+min(.4,a/70),n,.1);wf.frequency.setTargetAtTime(450+a*55,n,.1);
  wng.gain.setTargetAtTime(.025+min(.075,a/260),n,.2);wnf.frequency.setTargetAtTime(280+sin(time*.35)*70+a*9,n,.2);
  bg.gain.setTargetAtTime(boostF*.13,n,.08);bf.frequency.setTargetAtTime(750+boostF*650+a*18,n,.08);}
 const steerT=-st*.4;activeMotUnits.forEach(u=>u.rotation.y+=(steerT-u.rotation.y)*min(1,dt*8));
 if(activeWheel){if(bp.id==='jetski')activeWheel.rotation.y+=(-st*.38-activeWheel.rotation.y)*min(1,dt*9);else activeWheel.rotation.z+=(st*1.15-activeWheel.rotation.z)*min(1,dt*8);}
 if(activeThrot)activeThrot.rotation.x+=((boostOn?.62:th>0?.38:th<0?-.32:0)-activeThrot.rotation.x)*min(1,dt*9);
 const pSpin=dt*(6+a*3+(boostOn?22:0)+(cavT>0?28:0));activeProps.forEach((pr,i)=>{pr.rotation.z+=(i%2?-pSpin:pSpin);});
}

/* GTA IV / RAGE post-processing pipeline + Dynamic Resolution Scaler (DRS) */
let rageGrade=1;
let _acVisCache=[],_mirVis=[];
const post=createPostPipeline(R,scene,cam,U,{
 onBeforeMirror(){
  _acVisCache=ankleCollars.map(c=>c.visible);
  water.visible=dome.visible=pts.visible=skPts.visible=gPts.visible=dropPts.visible=sandMesh.visible=fpMesh.visible=tireTracks.mesh.visible=clods.visible=false;
  ankleCollars.forEach(c=>c.visible=false);footShadows.forEach(c=>{c._pre=c.visible;c.visible=false;});
  npcMgr.setMirrorHidden(true);
  wildlifeMgr.setMirrorHidden(true);
  birdMgr.setMirrorHidden(true);
  /* Hide small/dense ground foliage & distant islands from planar reflection (~90% fewer reflected tris!) */
  _mirVis.length=0;
  for(const tr of tikiTorches){if(tr.fl.visible){_mirVis.push(tr.fl);tr.fl.visible=false;}if(tr.core.visible){_mirVis.push(tr.core);tr.core.visible=false;}}
  for(const o of isles.values()){
   for(const m of[o.grassMesh,o.bushMesh,o.cocoMesh,o.rockMesh]){if(m&&m.visible){_mirVis.push(m);m.visible=false;}}
   if(o.g&&o.g.visible&&o._dEdge>620){_mirVis.push(o.g);o.g.visible=false;}
  }
 },
 onAfterMirror(){
  water.visible=dome.visible=pts.visible=skPts.visible=gPts.visible=dropPts.visible=fpMesh.visible=tireTracks.mesh.visible=clods.visible=true;
  sandMesh.visible=sandHasVis;
  ankleCollars.forEach((c,i)=>{c.visible=_acVisCache[i];});footShadows.forEach(c=>{if(c._pre!==undefined)c.visible=c._pre;});
  npcMgr.setMirrorHidden(false);
  wildlifeMgr.setMirrorHidden(false);
  birdMgr.setMirrorHidden(false);
  for(let i=0;i<_mirVis.length;i++)_mirVis[i].visible=true;
  _mirVis.length=0;
 }
});
const comp=post.comp;
const QPRES=[
 {name:'Low',  dpr:1.0,  nw:88,           det:2, refl:0,    reflStride:0, sh:512,  bloom:0,   rays:false, msaa:0},
 {name:'Med',  dpr:1.25, nw:112,          det:3, refl:.25,  reflStride:4, sh:1024, bloom:.48, rays:false, msaa:0},
 {name:'High', dpr:1.5,  nw:mob?112:136,  det:3, refl:.30,  reflStride:3, sh:1024, bloom:.58, rays:false, msaa:0},
 {name:'Ultra',dpr:1.65, nw:mob?136:168,  det:4, refl:.38,  reflStride:2, sh:1024, bloom:.72, rays:false, msaa:0}
];
const _bufSz=new T.Vector2();
let qIdx=mob?1:2,q=1,dirty=false,_nearT=9,_nearX=1e9,_nearZ=1e9,_streamT=9,_radarT=9,_flagTick=0;
const drs=createDRS({
 onScaleChange(nextQ){q=nextQ;targets();}
});
function render(){
 const qp=QPRES[qIdx];
 const doMirror=qp.refl<=0?'off':(drs.reflStride===0?'off':drs.shouldRenderReflection(qp.reflStride));
 const speedF=onFoot?0:clamp((abs(spd)-14)/24+boostF*.65,0,1.25);
 comp.uniforms.grade.value=rageGrade;
 const sharp=q<.99?1.25:.85;
 post.render(qp,{waterH:S.pw,doMirror,speedF,splashF:splashLens,sharp,time});
}
function resize(){
 const qp=QPRES[qIdx];
 R.setPixelRatio(min(devicePixelRatio||1,qp.dpr));R.setSize(innerWidth,innerHeight);cam.aspect=max(1,innerWidth)/max(1,innerHeight);cam.updateProjectionMatrix();targets();}
function targets(){
 const qp=QPRES[qIdx],s=R.getDrawingBufferSize(_bufSz).multiplyScalar(q).floor();if(s.x<1)s.x=1;if(s.y<1)s.y=1;
 post.setSize(s,max(.1,qp.refl),qp.msaa);
 SM.uniforms.H.value=s.y*.85;skMat.uniforms.H.value=s.y*.85;gM.uniforms.H.value=s.y*.85;dropMat.uniforms.H.value=s.y*.85;}
function setQuality(i,quiet){
 qIdx=(i+QPRES.length)%QPRES.length;const qp=QPRES[qIdx];U.detail.value=qp.det;
 const old=water.geometry;water.geometry=makeWaterGeo(qp.nw);old.dispose();
 if(sl.shadow.mapSize.x!==qp.sh){sl.shadow.mapSize.set(qp.sh,qp.sh);if(sl.shadow.map){sl.shadow.map.dispose();sl.shadow.map=null;}}
 if(onFoot){const _shR=qIdx>=3?16:12;Object.assign(sl.shadow.camera,{left:-_shR,right:_shR,top:_shR,bottom:-_shR,far:72});sl.shadow.camera.updateProjectionMatrix();}
 drs.reset(1);q=1;
 resize();syncBar();if(!quiet){save();toast('Quality: '+qp.name+' (Auto-DRS)');}}
addEventListener('resize',()=>dirty=true);

/* time of day: GTA IV / RAGE atmospheric lighting + hemisphere bounce + PMREM environment */
const pm=new T.PMREMGenerator(R),envS=new T.Scene();envS.add(new T.Mesh(new T.SphereGeometry(50,48,24),skyMat()));
let tod=0,todMode=0,autoT=0,env,envTick=0;
const _cA=new T.Color(),_cB=new T.Color(),_vA=V3(0,0,0),_vB=V3(0,0,0);
const baseSunDir=V3(.46,.44,.77).normalize(),baseMoonDir=V3(-.3,.38,.87).normalize(),_tgtSun=V3(0,1,0),_tgtMoon=V3(0,1,0);
function applySky(u,rebuildEnv){
 const i0=floor(u)%3,i1=(i0+1)%3,f=u-floor(u),A=TOD[i0],B=TOD[i1];
 _vA.set(...A[0]).normalize();_vB.set(...B[0]).normalize();
 baseSunDir.lerpVectors(_vA,_vB,f).normalize();
 const ntA=A[4]+(B[4]-A[4])*f;
 const sunAz=atan2(baseSunDir.x,baseSunDir.z);
 /* Keep Moon well separated across the sky (~105 deg away) during Day & Sunset — NEVER right beside the Sun! */
 const mAz=ntA>.5?sunAz:(sunAz+1.82);
 const mEl=ntA>.5?.31:max(.34,baseSunDir.y+.12);
 const mHz=Math.sqrt(max(.01,1-mEl*mEl));
 baseMoonDir.set(sin(mAz)*mHz,mEl,cos(mAz)*mHz).normalize();
 if(rest.state==='none'){U.sun.value.copy(baseSunDir);U.moon.value.copy(baseMoonDir);}
 U.sunC.value.copy(lin(A[1])).lerp(_cB.copy(lin(B[1])),f);
 U.zen.value.copy(lin(A[2])).lerp(_cB.copy(lin(B[2])),f);
 U.hor.value.copy(lin(A[3])).lerp(_cB.copy(lin(B[3])),f);
 U.night.value=A[4]+(B[4]-A[4])*f;
 sl.color.copy(U.sunC.value);sl.intensity=A[5]+(B[5]-A[5])*f;
 hemi.color.copy(lin(A[7])).lerp(_cB.copy(lin(B[7])),f);
 hemi.groundColor.copy(lin(A[8])).lerp(_cB.copy(lin(B[8])),f);
 hemi.intensity=.85-U.night.value*.38;
 comp.uniforms.ex.value=A[6]+(B[6]-A[6])*f;scene.fog.color.copy(U.hor.value);
 SM.uniforms.c.value.copy(U.hor.value).lerp(U.sunC.value,.5).multiplyScalar(U.night.value>.5?.5:1.1);
 document.documentElement.dataset.theme=U.night.value>.45?'dark':'light';
 if(rebuildEnv){if(env)env.dispose();env=pm.fromScene(envS);scene.environment=env.texture;}}
function updateCelestials(dt){
 const nt=U.night.value;
 if(onFoot&&rest.state!=='none'&&rest.spot){
  /* Sunset/Day: Golden Sun low over the left-sea horizon, pale Moon far across the opposite sky (~105 deg apart!); Night: calm silver Moon cleanly over the sea! */
  const seaY=rest.spot.seaYaw!==undefined?rest.spot.seaYaw:rest.spot.yaw;
  const sunEl=nt>.5?.30:clamp(baseSunDir.y,.13,.32);
  const sunAz=nt>.5?(seaY+.14):(seaY-.42);
  const sHz=Math.sqrt(max(.01,1-sunEl*sunEl));
  _tgtSun.set(sin(sunAz)*sHz,sunEl,cos(sunAz)*sHz).normalize();
  const moonEl=nt>.5?.30:clamp(sunEl+.18,.32,.44);
  const moonAz=nt>.5?(seaY+.14):(seaY+1.38);
  const mHz=Math.sqrt(max(.01,1-moonEl*moonEl));
  _tgtMoon.set(sin(moonAz)*mHz,moonEl,cos(moonAz)*mHz).normalize();
 }else{
  _tgtSun.copy(baseSunDir);
  _tgtMoon.copy(baseMoonDir);
 }
 const k=1-exp(-2.4*dt);
 U.sun.value.lerp(_tgtSun,k).normalize();
 U.moon.value.lerp(_tgtMoon,k).normalize();
 U.moonVis.value=1.0;}
function setTime(i){tod=i%3;todMode=i;if(i===3){autoT=tod;applySky(autoT,true);}else applySky(i,true);syncBar();if(typeof syncMpWorld==='function')syncMpWorld();}

/* controls */
let mode=0,camH=0,camY=4,started=false,bootReady=false,loopStarted=false,paused=false,orbitYaw=0,orbitPitch=0,helmYaw=0,helmPitch=0,boatZoom=1,footZoom=1,restZoom=1,camDragAt=0,drag=null;
function syncBar(){
 if(!$('bt_t'))return;
 $('bt_t').textContent=['☀','🌇','☾','↻'][todMode];
 $('bt_g').textContent=QPRES[qIdx].name[0];
 if($('bt_v'))$('bt_v').classList.toggle('on',!!rageGrade);
 $('bt_m').textContent=muted?'✕':'♪';}
let rstArm=0;
function togglePause(force){if(!started)return;if(typeof mapOpen!=='undefined'&&mapOpen&&force===undefined){toggleMapUI(false);return;}if(shopOpen&&force===undefined){closeShop();return;}paused=force!==undefined?force:!paused;$('pause').hidden=!paused;rstArm=0;$('p_rst').textContent='Reset progress';
 if(paused){if(wOpen)toggleWaveUI(false);$('p_stats').textContent=`Cash ${fmtCash(cash)} · Score ${score} · ${beacons} beacons · Best combo x${max(1,bestCombo)} · Ramps ${rampsJumped} · Islands ${found.size} · Best ${best.toFixed(2)} s / ${bestH.toFixed(1)} m · GPU ${R.info.render.calls} draws / ${(R.info.render.triangles/1000).toFixed(0)}k tris`;for(const k in K)K[k]=false;stopStream();}
 else if(radIdx>0&&!document.hidden)connectStream(false);
 if(AC)paused?AC.suspend():AC.resume();syncRadio();}
function start(force=false){if(!bootReady&&!force)return;audio();if(started)return;started=true;$('go').style.display='none';if(!loopStarted){loopStarted=true;last=performance.now();requestAnimationFrame(loop);}if(radIdx>0)connectStream(false);syncRadio();}
function act(c){if(c==='KeyE'){if(shopOpen)closeShop();else triggerPrompt();return;}
 if(c==='CapsLock'&&onFoot&&!shopOpen&&men[0]){const r=ensureHumanRigState(men[0]);r.strollMode=!r.strollMode;toast(r.strollMode?'Gait: Casual Stroll (CapsLock)':'Gait: Normal Walk (CapsLock)');return;}
 if(c==='KeyH'&&onFoot&&!shopOpen){callPartnerToRest();return;}
 if(c==='KeyL'&&onFoot&&!shopOpen){toggleChillMusic();return;}
 if(c==='KeyB'&&onFoot&&bike.riding&&!shopOpen){if(bike.bellCd<=0){bike.bellCd=.42;bikeBellSound();birdMgr.spookNear(bike.x,bike.z,18);toast('♪ Ting-ting!');}return;}
 if(c==='KeyF'&&onFoot&&!shopOpen&&(heldDrink||(rest.state==='lounging'&&helper.active&&helper.state==='lounging'))){triggerSip();return;}
 if(c==='KeyQ'&&onFoot&&!shopOpen){if(rest.state!=='none')exitRest();else summonBoat();return;}
 if((c==='ShiftLeft'||c==='ShiftRight')&&onFoot&&!shopOpen&&rest.state!=='none'){callPartnerToRest();return;}
 if((c==='ShiftLeft'||c==='ShiftRight')&&onFoot&&!shopOpen&&footIsle&&crashFallT<=0&&(ropeTied||hypot(footPos.x-S.x,footPos.z-S.z)<20)&&shoreOf(footIsle,S.x,S.z)<2.2){deployHelper();return;}
 if(c==='KeyY'&&!shopOpen){openBoatyardQuick();return;}
 if(c==='KeyR')setRadio(radIdx+1);
 if(c==='KeyV')cycleWavePreset();
 if(c==='KeyT'){setTime((todMode+1)%4);save();toast(['Day','Sunset','Night','Auto cycle'][todMode]);}
 if(c==='KeyC'){if(onFoot){toggleFootCamMode();return;}mode=(mode+1)%4;orbitYaw=0;orbitPitch=0;helmYaw=0;helmPitch=0;boatZoom=1;if(mode===3)orbitPitch=.25;save();toast(['Chase camera','High camera','Helm view','Free camera · Drag to rotate'][mode]);}
 if(c==='KeyM'){muted=!muted;if(MG)MG.gain.value=muted?0:.6;rAudio.muted=muted;syncBar();syncRadio();save();toast(muted?'Sound off':'Sound on');}
 if(c==='KeyK'){rageGrade=rageGrade?0:1;syncBar();save();toast(rageGrade?'Visuals: GTA IV RAGE Grade':'Visuals: Riviera Clean');}
 if(c==='KeyX'){drs.setEnabled(!drs.enabled);toast(drs.enabled?'Auto-DRS: ON (75–100%)':'Native 100% Locked');}
 if(c==='KeyG')setQuality(qIdx+1);
 if(c==='Escape'||c==='KeyP'){if(shopOpen)closeShop();else togglePause();}}
const keys={KeyW:'up',ArrowUp:'up',KeyS:'dn',ArrowDown:'dn',KeyA:'lf',ArrowLeft:'lf',KeyD:'rt',ArrowRight:'rt',Space:'sp',ShiftLeft:'sh',ShiftRight:'sh'};
addEventListener('keydown',e=>{if(e.ctrlKey||e.metaKey||e.target.tagName==='INPUT')return;if(e.code==='Escape'||e.code==='KeyP'||e.code==='KeyE'||e.code==='KeyQ'){if(!e.repeat)act(e.code);return;}start();if(paused||shopOpen)return;if(keys[e.code]){K[keys[e.code]]=true;e.preventDefault();}if(!e.repeat)act(e.code);});
addEventListener('keyup',e=>{if(keys[e.code])K[keys[e.code]]=false;});
addEventListener('blur',()=>{for(const k in K)K[k]=false;});
addEventListener('contextmenu',e=>{if(e.target.tagName!=='INPUT')e.preventDefault();});
document.addEventListener('visibilitychange',()=>{if(document.hidden||paused){if(AC)AC.suspend();stopStream();}else{if(AC)AC.resume();if(started&&radIdx>0)connectStream(false);}syncRadio();});
if($('go_btn'))$('go_btn').addEventListener('click',e=>{e.stopPropagation();start();});
if($('ld_skip'))$('ld_skip').addEventListener('click',e=>{e.stopPropagation();bootReady=true;start(true);});
$('go').addEventListener('click',()=>{if(bootReady)start();});
$('act_p').onclick=e=>{e.currentTarget.blur();start();triggerPrompt();};
if($('part_p'))$('part_p').onclick=e=>{e.currentTarget.blur();start();if(rest.state==='lounging'&&helper.active&&helper.state==='lounging'){act('KeyT');}else callPartnerToRest();};
if($('view_p'))$('view_p').onclick=e=>{e.currentTarget.blur();start();toggleRestCamMode();};
if($('chill_p'))$('chill_p').onclick=e=>{e.currentTarget.blur();start();toggleChillMusic();};
if($('call_p'))$('call_p').onclick=e=>{e.currentTarget.blur();start();callPartnerToRest();};
if($('wh_p'))$('wh_p').onclick=e=>{e.currentTarget.blur();start();summonBoat();};
$('sh_close').onclick=closeShop;
$('shop').addEventListener('click',e=>{if(e.target===$('shop'))closeShop();});
$('p_res').onclick=()=>togglePause(false);
$('p_rst').onclick=()=>{if(!rstArm){rstArm=1;$('p_rst').textContent='Confirm reset';return;}if(onFoot)exitFoot(true);best=bestH=score=beacons=combo=comboT=bestCombo=rampsJumped=cash=0;upg={eng:0,bst:0,trim:0};paintsOwned=new Set(['white']);applyPaint('white');setWaveStr(1,true);found.clear();looted.clear();lookouts.clear();try{localStorage.removeItem(SAVE_KEY);localStorage.removeItem('ow-air');}catch(e){}rstArm=0;$('p_rst').textContent='Reset progress';$('p_stats').textContent='Progress cleared.';toast('Progress reset');};
$('p_glb0').onclick=()=>{glbPickIdx=0;$('glb_in').value='';$('glb_in').click();};
$('p_glb1').onclick=()=>{glbPickIdx=1;$('glb_in').value='';$('glb_in').click();};
$('p_glb_rst').onclick=resetCrewToProcedural;
$('glb_in').onchange=e=>{const f=e.target.files&&e.target.files[0];if(f)loadGLBFile(f,glbPickIdx);};
addEventListener('dragover',e=>{if(e.dataTransfer&&[...e.dataTransfer.types].includes('Files'))e.preventDefault();});
addEventListener('drop',e=>{const f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];if(!f||!/\.(glb|gltf)$/i.test(f.name))return;e.preventDefault();const idx=/pass|guest|copil|crew2/i.test(f.name)?1:/capt|driv|pilot/i.test(f.name)?0:(men[0].isGLB&&!men[1].isGLB?1:0);loadGLBFile(f,idx);});
$('bt_r').onclick=e=>{e.currentTarget.blur();start();toggleRadioUI();};
function openBoatyardQuick(){if(typeof MP!=='undefined'&&MP.on){toast('Switch boats between races!');return;}if(shopOpen&&shopOpen.type==='shop'){closeShop();return;}openShop({type:'shop',name:'Harbor Boatyard',sub:'Fleet · Skins · Upgrades'});}
if($('bt_f'))$('bt_f').onclick=e=>{e.currentTarget.blur();start();openBoatyardQuick();};
$('bt_w').onclick=e=>{e.currentTarget.blur();start();toggleWaveUI();};
$('wp_sl').oninput=e=>{setWaveStr(+e.target.value/100,true);};
$('wp_sl').onchange=()=>{save();toast(`Waves: ${waveLabel(waveStr)} (${round(waveStr*100)}%)`);};
$('wp_dn').onclick=()=>{start();setWaveStr(waveStr-.2);};
$('wp_up').onclick=()=>{start();setWaveStr(waveStr+.2);};
$('p_wave').oninput=e=>{setWaveStr(+e.target.value/100,true);};
$('p_wave').onchange=()=>save();
$('rnow').onclick=()=>{start();toggleRadioUI(true);};
$('rp_prv').onclick=()=>{start();setRadio(radIdx-1);};
$('rp_nxt').onclick=()=>{start();setRadio(radIdx+1);};
$('rp_try').onclick=()=>{start();if(radIdx>0){radioStatic();connectStream(false);toast(`Reconnecting ${STATIONS[radIdx].f}…`);}};
$('rp_vol').oninput=e=>{radVol=+e.target.value/100;rAudio.volume=radVol;save();};
$('rt_ch').onclick=()=>setRadioTab('ch');
$('rt_en').onclick=()=>setRadioTab('en');
$('rt_off').onclick=()=>{start();setRadio(0);};
$('bt_t').onclick=e=>{e.currentTarget.blur();start();act('KeyT');};
$('bt_c').onclick=e=>{e.currentTarget.blur();start();act('KeyC');};
if($('bt_v'))$('bt_v').onclick=e=>{e.currentTarget.blur();start();act('KeyK');};
$('bt_g').onclick=e=>{e.currentTarget.blur();start();act('KeyG');};
$('bt_m').onclick=e=>{e.currentTarget.blur();start();act('KeyM');};
$('bt_p').onclick=e=>{e.currentTarget.blur();act('Escape');};
R.domElement.addEventListener('pointerdown',e=>{
 if(paused||shopOpen||(typeof mapOpen!=='undefined'&&mapOpen))return;
 drag={id:e.pointerId,x:e.clientX,y:e.clientY};
 if(!onFoot&&mode<2&&orbitPitch===0)orbitPitch=mode===1?.34:.26;
 R.domElement.style.cursor='grabbing';
 try{R.domElement.setPointerCapture(e.pointerId);}catch(_){}
});
R.domElement.addEventListener('pointermove',e=>{
 if(!drag||e.pointerId!==drag.id)return;
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
 if(dx||dy)camDragAt=performance.now();
 if(onFoot){
  if(rest.state!=='none'){
   if(rest.camMode==='eye'){rest.eyeYaw=clamp(rest.eyeYaw-dx*.0065,-1.65,1.65);rest.eyePitch=clamp(rest.eyePitch-dy*.0055,-.35,.78);}
   else{rest.camOrbit-=dx*.0075;rest.camPitch=clamp(rest.camPitch+dy*.0055,-.12,.78);}
  }else if(footCamMode===1){footCamYaw-=dx*.0075;footEyePitch=clamp(footEyePitch-dy*.006,-.68,.92);}
  else{footCamYaw-=dx*.008;footCamPitch=clamp(footCamPitch+dy*.006,.06,.92);}
 }else if(mode===2){
  helmYaw=clamp(helmYaw-dx*.007,-2.2,2.2);helmPitch=clamp(helmPitch-dy*.0055,-.40,.78);
 }else{
  orbitYaw-=dx*.008;orbitPitch=clamp((orbitPitch||(mode===1?.34:mode===3?.25:.26))+dy*.006,.06,1.08);
 }
 drag.x=e.clientX;drag.y=e.clientY;
});
for(const ev of['pointerup','pointercancel','lostpointercapture'])R.domElement.addEventListener(ev,e=>{if(drag&&e.pointerId===drag.id){drag=null;R.domElement.style.cursor='';}});
R.domElement.addEventListener('wheel',e=>{
 if(!started||paused||shopOpen||(typeof mapOpen!=='undefined'&&mapOpen))return;
 e.preventDefault();
 const k=e.deltaY>0?1.10:.91;
 if(onFoot){
  if(rest.state!=='none'&&rest.camMode!=='eye')restZoom=clamp(restZoom*k,.65,1.85);
  else if(footCamMode!==1)footZoom=clamp(footZoom*k,.55,1.85);
 }else if(mode!==2){
  boatZoom=clamp(boatZoom*k,.55,2.2);
 }
},{passive:false});
R.domElement.addEventListener('dblclick',()=>{
 if(!started||paused||shopOpen||(typeof mapOpen!=='undefined'&&mapOpen))return;
 if(onFoot){
  if(rest.state!=='none'){rest.camOrbit=.40;rest.camPitch=.12;rest.eyeYaw=0;rest.eyePitch=.13;restZoom=1;}
  else{footCamYaw=footYaw;footEyePitch=.04;footCamPitch=.28;footZoom=1;camDragAt=0;}
 }else{orbitYaw=0;orbitPitch=mode===3?.25:0;helmYaw=0;helmPitch=0;boatZoom=1;}
 toast('Camera centered');
});
if(mob||'ontouchstart'in window){
 const mk=(label,css,key,code)=>{const b=document.createElement('button');b.className='b';b.textContent=label;b.style.cssText=css;document.body.appendChild(b);
  b.addEventListener('pointerdown',e=>{e.preventDefault();audio();b.setPointerCapture(e.pointerId);code?act(code):key&&(K[key]=true);});
  for(const ev of['pointerup','pointercancel','lostpointercapture'])b.addEventListener(ev,()=>{if(key)K[key]=false;});return b;};
 const bt=n=>`bottom:calc(env(safe-area-inset-bottom,0px) + var(--tb) + ${n}px);`,side=(l,n)=>`${l}:calc(env(safe-area-inset-${l},0px) + ${n}px)`;
 mk('◀',bt(12)+side('left',10),'lf');mk('▶',bt(12)+side('left',62),'rt');mk('E',bt(64)+side('left',10),null,'KeyE');mk('Q',bt(64)+side('left',62),null,'KeyQ');
 mk('▲',bt(64)+side('right',10),'up');mk('▼',bt(12)+side('right',10),'dn');mk('⚡',bt(12)+side('right',62),'sp');
 const util=(label,n,code)=>{const b=mk(label,`top:calc(env(safe-area-inset-top,0px) + ${8+(n>>1)*42}px);`+side('right',n%2?50:8),null,code);b.classList.add('u');return b;};
 ['☀KeyT','◎KeyC','♪KeyM','♫KeyR','≈KeyV'].forEach((v,n)=>util(v[0],n,v.slice(1)));
 util('≋',5).onclick=()=>$('bt_n').click();
 const fsOn=()=>document.fullscreenElement||document.webkitFullscreenElement;
 const goFull=()=>{const el=document.documentElement,f=el.requestFullscreen||el.webkitRequestFullscreen;
  if(!f){toast('Full screen is not supported in this browser');return;}
  const p=f.call(el,{navigationUI:'hide'});if(p&&p.catch)p.catch(()=>toast('Full screen was blocked'));};
 util('⛶',6).onclick=()=>fsOn()?(document.exitFullscreen||document.webkitExitFullscreen).call(document):goFull();
 $('go').addEventListener('click',()=>{if(mob&&!fsOn())goFull();});}

/* multiplayer race over the artifact room: all state travels as presence */
/* === ZERO-LAG WEBRTC P2P MULTIPLAYER (FREE-ROAM BOAT/FOOT/BIKE + 2–4P RACES) === */
const RACE_LEVELS=[
 {name:'Calm Harbor',tag:'L1 EASY',gates:4,dMin:150,dMax:210,turn:.45,wave:.55,wind:.25,tod:0,tsu:'none',wxShift:false,haz:0,ramps:0,rings:2,prize:250,fin:100},
 {name:'Rolling Channel',tag:'L2 MED',gates:6,dMin:175,dMax:255,turn:.75,wave:1.05,wind:.52,tod:1,tsu:'none',wxShift:true,haz:3,ramps:1,rings:3,prize:500,fin:180},
 {name:'Choppy Offshore',tag:'L3 HARD',gates:8,dMin:210,dMax:300,turn:1.10,wave:1.60,wind:.82,tod:1,tsu:'mid',wxShift:true,haz:6,ramps:2,rings:3,prize:900,fin:300},
 {name:'Tempest Gauntlet',tag:'L4 PRO',gates:10,dMin:240,dMax:340,turn:1.45,wave:2.05,wind:1.00,tod:2,tsu:'multi',wxShift:true,haz:9,ramps:3,rings:4,prize:1500,fin:450},
 {name:'Tsunami Zone',tag:'L5 IMPOSS',gates:10,dMin:250,dMax:355,turn:1.30,wave:1.75,wind:1.00,tod:2,tsu:'only',wxShift:true,haz:10,ramps:3,rings:4,prize:3000,fin:800},
];
const RACE_MODES={sprint:'SPRINT',circuit:'CIRCUIT',beacon:'BEACON',elim:'ELIM'};
const MP={on:false,hold:false,host:false,code:'',gates:[],g:0,go:0,t0:0,f:0,beep:0,level:1,mode:'sprint',seq:0,totalGates:6,laps:1,lapStartT:0,bestLap:0,winnerName:'',winnerAnnounced:false,firstFinishAt:0,finCountdown:0,paid:false,results:new Map(),wins:new Map(),resOpen:false,resKey:'',ended:false,seaSaved:false,prevWave:1,prevWind:.35,prevTodMode:0,prevAutoT:0,drafting:false,wwT:0,wrongWay:false,elimT:22,elimOut:false,tsuWarned:-1,tsuActive:false,tsuWaveIdx:-1,wxStage:0,isNewPb:false,pbVal:0,hazards:[],rings:[],raceRamps:[],leaderGateT:[]};
let mpSelLevel=1,mpSelMode='sprint',raceGrp=null,gateArch=null,nextArch=null,archBannerMat=null,archCheckTex=null,archOrangeMat=null,ringMat=null,hazMat=null,hRedMat=null,ringGeoC=null,hBodyGeoC=null,hBandGeoC=null,hTopGeoC=null;
function loadRacePbs(){try{return JSON.parse(localStorage.getItem('ow-race-pbs')||'{}')||{};}catch(_){return{};}}
function saveRacePb(key,sec){try{const m=loadRacePbs();if(!m[key]||sec<m[key]){m[key]=round(sec*10)/10;localStorage.setItem('ow-race-pbs',JSON.stringify(m));return m[key];}}catch(_){}return 0;}
function syncSeaLockUI(){
 const locked=MP.on;
 if(locked){
  if(wOpen){wOpen=false;if($('wpop'))$('wpop').hidden=true;}
  if($('wdpop'))$('wdpop').hidden=true;
 }
 for(const id of['bt_w','bt_n','wp_sl','wp_dn','wp_up','p_wave','wd_sl','wd_dn','wd_up']){
  const el=$(id);if(el)el.disabled=locked;
 }}
function restorePreRaceSea(){
 if(!MP.seaSaved)return;
 const pw=MP.prevWave,pn=MP.prevWind,ptm=MP.prevTodMode,pat=MP.prevAutoT;
 MP.seaSaved=false;_raceSeaOverride=true;_mpWorldSuppress=true;
 try{
  U.uTsunami.value.set(0,1,1e6,0);
  setWaveStr(pw,true);if(typeof setWind==='function')setWind(pn,true);
  if(ptm===3){todMode=3;autoT=pat;applySky(autoT,true);syncBar();}else setTime(ptm);
 }finally{_raceSeaOverride=false;_mpWorldSuppress=false;}}
function clearRaceObjects(){
 if(raceGrp){const seen=new Set();scene.remove(raceGrp);raceGrp.traverse(o=>{if(o.isMesh&&o.geometry&&o.userData._raceOwn&&!seen.has(o.geometry)){seen.add(o.geometry);o.geometry.dispose();}});raceGrp=null;gateArch=null;nextArch=null;}
 for(const r of MP.raceRamps){scene.remove(r.g);r.g.traverse(disposeIsleObj);const i=ramps.indexOf(r);if(i>=0)ramps.splice(i,1);}
 MP.raceRamps=[];MP.hazards=[];MP.rings=[];
 U.uTsunami.value.set(0,1,1e6,0);
 if($('race_alerts'))$('race_alerts').hidden=true;}
function makeCheckTex(){
 const cv=document.createElement('canvas');cv.width=128;cv.height=32;const c=cv.getContext('2d');
 for(let y=0;y<4;y++)for(let x=0;x<16;x++){c.fillStyle=(x+y)%2?'#141413':'#f4f1ea';c.fillRect(x*8,y*8,8,8);}
 const t=new T.CanvasTexture(cv);t.wrapS=t.wrapT=T.RepeatWrapping;t.needsUpdate=true;return t;}
function buildRaceObjects(code,lvIdx,seq){
 clearRaceObjects();
 const lv=RACE_LEVELS[lvIdx];
 raceGrp=new T.Group();
 if(!archOrangeMat)archOrangeMat=new T.MeshBasicMaterial({color:0xff4d1c,transparent:true,opacity:.88});
 if(!archCheckTex)archCheckTex=makeCheckTex();
 if(!archBannerMat)archBannerMat=new T.MeshBasicMaterial({map:archCheckTex,side:T.DoubleSide});
 if(!ringMat)ringMat=new T.MeshBasicMaterial({color:0x36e6ff,transparent:true,opacity:.78,side:T.DoubleSide,depthWrite:false});
 if(!hazMat)hazMat=PM('#e8b818',.38,.2);
 if(!hRedMat)hRedMat=PM('#d92c1e',.35,.2);
 if(!ringGeoC){ringGeoC=new T.RingGeometry(4.2,7.2,24);ringGeoC.rotateX(-PI/2);}
 if(!hBodyGeoC)hBodyGeoC=new T.CylinderGeometry(.9,1.25,2.2,10);
 if(!hBandGeoC)hBandGeoC=new T.CylinderGeometry(.98,.98,.5,10);
 if(!hTopGeoC)hTopGeoC=new T.ConeGeometry(.8,1.1,8);
 const mkArch=(isNext)=>{
  const g=new T.Group();
  const pylonG=new T.CylinderGeometry(isNext?.42:.62,isNext?.72:.98,isNext?6.8:9.5,10);
  const pMat=isNext?new T.MeshBasicMaterial({color:0xf0a800,transparent:true,opacity:.36}):archOrangeMat;
  for(const s of[-1,1]){
   const py=new T.Mesh(pylonG,pMat);py.position.set(s*11.5,isNext?3.1:4.4,0);py.userData._raceOwn=true;g.add(py);
   if(!isNext){
    const base=new T.Mesh(new T.CylinderGeometry(1.5,1.8,1.1,10),white);base.position.set(s*11.5,.25,0);base.userData._raceOwn=true;g.add(base);
    const bulb=new T.Mesh(new T.SphereGeometry(.75,10,8),glow('#ffd24d',3.2));bulb.position.set(s*11.5,9.6,0);bulb.userData._raceOwn=true;g.add(bulb);
   }
  }
  const bar=new T.Mesh(new T.PlaneGeometry(23,isNext?1.1:2.0),isNext?pMat:archBannerMat);
  bar.position.set(0,isNext?6.1:8.2,0);bar.userData._raceOwn=true;g.add(bar);g.userData.bar=bar;
  return g;
 };
 gateArch=mkArch(false);nextArch=mkArch(true);
 raceGrp.add(gateArch,nextArch);
 /* Seeded course boost rings, floating hazards & wave-jump ramps along straightaways */
 const r=rng(([...code].reduce((a,c)=>a*31+c.charCodeAt(0)|0,19)+lvIdx*131+seq*419)|0);
 const segN=MP.gates.length;
 let prevX=0,prevZ=0;
 const segs=[];
 for(let i=0;i<segN;i++){
  const gx=MP.gates[i][0],gz=MP.gates[i][1],ang=atan2(gx-prevX,gz-prevZ),len=hypot(gx-prevX,gz-prevZ);
  segs.push({ax:prevX,az:prevZ,bx:gx,bz:gz,ang,len});
  prevX=gx;prevZ=gz;
 }
 /* Boost rings (glowing cyan water halos) */
 for(let k=0;k<lv.rings&&k<segs.length;k++){
  const sg=segs[Math.floor((k+.5)*segs.length/lv.rings)%segs.length];
  const u=.38+r()*.24,rx=sg.ax+(sg.bx-sg.ax)*u,rz=sg.az+(sg.bz-sg.az)*u;
  if(!clear(rx,rz))continue;
  const m=new T.Mesh(ringGeoC,ringMat);m.position.set(rx,.28,rz);m.userData._raceOwn=false;raceGrp.add(m);
  MP.rings.push({x:rx,z:rz,m,cool:0});
 }
 /* Floating red/yellow hazard buoys (slow & splash on hit, zero wreck) */
 for(let k=0;k<lv.haz&&segs.length>0;k++){
  const sg=segs[k%segs.length];
  const u=.28+r()*.46,side=(r()<.5?-1:1)*(7+r()*12);
  const hx=sg.ax+(sg.bx-sg.ax)*u+cos(sg.ang)*side,hz=sg.az+(sg.bz-sg.az)*u-sin(sg.ang)*side;
  if(!clear(hx,hz))continue;
  const g=new T.Group();
  const bd=new T.Mesh(hBodyGeoC,hazMat);bd.position.y=.6;g.add(bd);
  const bn=new T.Mesh(hBandGeoC,hRedMat);bn.position.y=1.1;g.add(bn);
  const tp=new T.Mesh(hTopGeoC,hRedMat);tp.position.y=2.25;g.add(tp);
  g.position.set(hx,0,hz);raceGrp.add(g);
  MP.hazards.push({x:hx,z:hz,g,cool:0,ph:r()*6.28});
 }
 /* Course wave-jump ramps aligned cleanly along the racing line! */
 for(let k=0;k<lv.ramps&&k<segs.length;k++){
  const sg=segs[Math.min(segs.length-1,1+k*2)];
  const u=.50,rx=sg.ax+(sg.bx-sg.ax)*u-cos(sg.ang)*6,rz=sg.az+(sg.bz-sg.az)*u+sin(sg.ang)*6;
  if(!clear(rx,rz))continue;
  const rp=addRamp(rx,rz,sg.ang,18,7.2,4.4);
  MP.raceRamps.push(rp);
 }
 scene.add(raceGrp);
 syncGateArches();}
function syncGateArches(){
 if(!gateArch||!MP.gates.length)return;
 const cur=MP.gates[MP.g];
 if(cur){
  const prev=MP.g>0?MP.gates[MP.g-1]:[0,0];
  const ang=atan2(cur[0]-prev[0],cur[1]-prev[1]);
  gateArch.position.set(cur[0],wave(cur[0],cur[1]),cur[1]);
  gateArch.rotation.y=ang;
  const isFin=MP.g===MP.totalGates-1;
  if(gateArch.userData.bar)gateArch.userData.bar.material=isFin?archBannerMat:archOrangeMat;
  gateArch.visible=true;
 }else gateArch.visible=false;
 const nxt=MP.gates[MP.g+1];
 if(nxt&&cur){
  nextArch.position.set(nxt[0],wave(nxt[0],nxt[1]),nxt[1]);
  nextArch.rotation.y=atan2(nxt[0]-cur[0],nxt[1]-cur[1]);
  nextArch.visible=true;
 }else if(nextArch)nextArch.visible=false;}
function playTsunamiRumble(){
 if(!AC||muted)return;
 const t=AC.currentTime,o=AC.createOscillator(),g=AC.createGain();
 o.type='sine';o.frequency.setValueAtTime(58,t);o.frequency.exponentialRampToValueAtTime(34,t+2.2);
 g.gain.setValueAtTime(.001,t);g.gain.linearRampToValueAtTime(.22,t+.45);g.gain.exponentialRampToValueAtTime(.001,t+2.6);
 o.connect(g);g.connect(MG);o.start(t);o.stop(t+2.7);}
function stepRaceDirector(dt){
 if(!MP.on)return;
 const lv=RACE_LEVELS[clamp(MP.level|0,0,RACE_LEVELS.length-1)];
 const el=max(0,(performance.now()-MP.t0)/1000);
 /* 1. Synced 3D Tsunami waves (L3 mid-race, L4 multi, L5 IMPOSSIBLE continuous tsunami-only!) */
 let tsuShowAlert=false,tsuTxt='🌊 TSUNAMI INCOMING';
 if(MP.hold&&lv.tsu==='only'){tsuShowAlert=true;tsuTxt='🌊 IMPOSSIBLE · TSUNAMI ZONE';}
 if(!MP.hold&&lv.tsu!=='none'){
  let activeIdx=-1,localT=0,wHeight=8.2,period=22,baseAng=(((MP.seq*1.7+MP.level*.9)%6.28));
  if(lv.tsu==='mid'){
   if(el>=10&&el<14){tsuShowAlert=true;tsuTxt='🌊 TSUNAMI IN 4S — BRACE!';if(MP.tsuWarned!==0){MP.tsuWarned=0;playTsunamiRumble();toast('🌊 TSUNAMI INCOMING!');}}
   if(el>=14&&el<=40){activeIdx=0;localT=el-14;wHeight=9.2;}
  }else if(lv.tsu==='multi'){
   period=22;const k=Math.floor((el-10)/period);
   if(el>=6){
    const nextStart=10+max(0,k+1)*period;
    if(nextStart-el<4.0&&nextStart-el>0){tsuShowAlert=true;tsuTxt=`🌊 TSUNAMI #${max(1,k+2)} INCOMING`;if(MP.tsuWarned!==k+1){MP.tsuWarned=k+1;playTsunamiRumble();}}
    if(el>=10&&el-(10+k*period)<20){activeIdx=k;localT=el-(10+k*period);wHeight=10.2;}
   }
  }else if(lv.tsu==='only'){
   period=14;const k=Math.floor(el/period);
   activeIdx=k;localT=el-k*period;wHeight=11.6;
   tsuShowAlert=true;tsuTxt=`🌊 TSUNAMI WAVE #${k+1} · 12M WALL`;
   if(MP.tsuWaveIdx!==k){MP.tsuWaveIdx=k;MP.tsuOrigin=undefined;playTsunamiRumble();}
  }
  if(activeIdx>=0){
   const ang=baseAng+activeIdx*1.15;
   const dx=sin(ang),dz=cos(ang);
   const refDot=S.x*dx+S.z*dz;
   if(MP.tsuWaveIdx!==activeIdx&&lv.tsu!=='only'){MP.tsuWaveIdx=activeIdx;MP.tsuOrigin=refDot-260;}
   else if(lv.tsu==='only'&&!Number.isFinite(MP.tsuOrigin))MP.tsuOrigin=refDot-220;
   const env=sin(clamp(localT/(lv.tsu==='only'?14:22),0,1)*PI);
   const h=wHeight*Math.pow(env,.32);
   const speed=lv.tsu==='only'?24:20;
   const crest=(MP.tsuOrigin!==undefined?MP.tsuOrigin:(refDot-220))+localT*speed;
   U.uTsunami.value.set(dx,dz,crest,h);
   MP.tsuActive=h>1.5;
  }else{U.uTsunami.value.set(0,1,1e6,0);MP.tsuActive=false;MP.tsuOrigin=undefined;}
 }else{U.uTsunami.value.set(0,1,1e6,0);MP.tsuActive=false;}
 /* 2. Mid-race dynamic weather & dramatic lighting shifts (+ synchronized lightning on L4/L5!) */
 if(!MP.hold&&lv.wxShift){
  const prog=clamp(MP.g/max(1,MP.totalGates),0,1);
  const gust=sin(el*.55)*.10;
  const tgtW=clamp(lv.wave+prog*.30+gust*.35,.35,2.25);
  const tgtN=clamp(lv.wind+prog*.22+gust,.15,1.0);
  _raceSeaOverride=true;_mpWorldSuppress=true;
  try{
   waveStr+=(tgtW-waveStr)*min(1,dt*.45);U.waveStr.value=waveStr;
   windStr+=(tgtN-windStr)*min(1,dt*.45);U.windStr.value=windStr;
  }finally{_raceSeaOverride=false;_mpWorldSuppress=false;}
  const targetTod=lv.tod+(lv.tsu==='only'?0:(prog>.55?1:0));
  if(targetTod!==MP.wxStage){MP.wxStage=targetTod;applySky(min(2,targetTod),false);if(prog>.55&&lv.tsu==='none')toast('⛈ Weather shifting — rough gusts ahead!');}
  /* Brief synced lightning flash in L4/L5 storms (only when storm night sky is active!) */
  if((lv.tsu==='multi'||lv.tsu==='only')&&U.night.value>.6){
   const fl=sin(el*1.9)*sin(el*7.3);
   if(fl>.965)U.sunC.value.setRGB(2.4,2.6,3.0);
   else if(U.sunC.value.r>1.2)U.sunC.value.copy(lin(TOD[2][1]));
  }
 }
 /* 3. Animate gate arches, boost rings, and hazard buoys */
 syncGateArches();
 for(const rg of MP.rings){
  if(rg.cool>0)rg.cool=max(0,rg.cool-dt);
  rg.m.position.y=wave(rg.x,rg.z)+.28;
  rg.m.rotation.z=time*1.6;
  const sc=1+sin(time*4)*.07;rg.m.scale.set(sc,sc,1);
  if(!MP.hold&&!MP.f&&rg.cool<=0&&hypot(S.x-rg.x,S.z-rg.z)<8.2){
   rg.cool=5.0;boost=min(100,boost+34);
   const fx=sin(S.h),fz=cos(S.h);S.vx+=fx*10.5;S.vz+=fz*10.5;
   chime(5);shake=max(shake,.16);toast('⚡ BOOST RING! +34%');
  }
 }
 for(const hz of MP.hazards){
  if(hz.cool>0)hz.cool=max(0,hz.cool-dt);
  hz.g.position.y=wave(hz.x,hz.z);
  hz.g.rotation.set(sin(time*1.8+hz.ph)*.14,0,cos(time*1.5+hz.ph)*.14);
  if(!MP.hold&&!MP.f&&hz.cool<=0&&hypot(S.x-hz.x,S.z-hz.z)<3.6){
   hz.cool=1.6;S.vx*=.58;S.vz*=.58;shake=max(shake,.38);thud(.55);
   const wyH=wave(hz.x,hz.z);for(let k=0;k<8;k++)spray(hz.x+(random()-.5),wyH+.3,hz.z+(random()-.5),(random()-.5)*4,1.5+random()*2.5,(random()-.5)*4,.45,.15);
   toast('⚠ Buoy strike! Slowed');
  }
 }
 /* 4. Wake slipstream drafting (+12% speed behind rival boats!) */
 let drafting=false;
 if(!MP.hold&&!MP.f&&mpNet.isActive()){
  const fx=sin(S.h),fz=cos(S.h);
  for(const p of mpNet.getPeers().values()){
   if(!p.validOut)continue;const q=p.out;if((q.flags&FLAG_ON_FOOT)!==0)continue;
   const rSp=hypot(q.bvx,q.bvz);if(rSp<7)continue;
   const dx=q.bx-S.x,dz=q.bz-S.z,d=hypot(dx,dz);
   if(d>9&&d<40){
    const rfx=sin(q.bh),rfz=cos(q.bh);
    if((dx*fx+dz*fz)/d>.86&&(dx*rfx+dz*rfz)/d>.80){drafting=true;break;}
   }
  }
 }
 MP.drafting=drafting;
 /* 5. Wrong-way check */
 const curG=MP.gates[MP.g];
 if(!MP.hold&&!MP.f&&curG&&hypot(S.vx,S.vz)>5){
  const dx=curG[0]-S.x,dz=curG[1]-S.z,d=max(.1,hypot(dx,dz));
  const dot=(sin(S.h)*dx+cos(S.h)*dz)/d;
  if(dot<-.45)MP.wwT+=dt;else MP.wwT=0;
  MP.wrongWay=MP.wwT>1.0;
 }else{MP.wwT=0;MP.wrongWay=false;}
 /* 6. Elimination mode knockout timer */
 if(MP.mode==='elim'&&!MP.hold&&!MP.elimOut&&!MP.f){
  MP.elimT-=dt;
  if(MP.elimT<=0){
   MP.elimT=22;
   const rows=collectRaceStandings();
   if(rows.length>1&&rows[rows.length-1].self&&rows[rows.length-1].time===0){
    MP.elimOut=true;MP.f=999.9;toast('Eliminated! Finished last on the clock');checkRaceStatus();renderRaceResults();
   }else toast('Round survived! Next elimination in 22s');
  }
 }
 /* 7. 10-second finish countdown after 1st place settles */
 if(MP.winnerAnnounced&&!MP.ended&&MP.finCountdown>0){
  MP.finCountdown=max(0,MP.finCountdown-dt);
  if(MP.finCountdown<=0){MP.ended=true;MP.resKey='';renderRaceResults();}
 }
 /* 8. Update crisp live race alert pills */
 const showAl=MP.on&&(tsuShowAlert||MP.wrongWay||MP.drafting||(MP.winnerAnnounced&&!MP.ended&&MP.finCountdown>0));
 if($('race_alerts')){$('race_alerts').hidden=!showAl;}
 if($('ra_tsu')){$('ra_tsu').hidden=!tsuShowAlert;$('ra_tsu').textContent=tsuTxt;}
 if($('ra_ww'))$('ra_ww').hidden=!MP.wrongWay;
 if($('ra_draft'))$('ra_draft').hidden=!MP.drafting;
 if($('ra_fin')){$('ra_fin').hidden=!(MP.winnerAnnounced&&!MP.ended&&MP.finCountdown>0);$('ra_fin').textContent=`FINISH IN ${Math.ceil(MP.finCountdown)}S`;}}
const _mpTx={flags:0,gate:0,drink:0,sipping:0,bx:0,bz:0,bh:0,bvx:0,bvz:0,bAlt:0,bp:0,px:0,py:0,pz:0,pyaw:0,pspd:0,raceFinish:0};
const _DRINK_IDX={coconut:1,mango:2,espresso:3,coldbrew:4};
const _rmtMouth=V3(0,.104,.144);
const remoteRigs=new Map();
const rng=a=>()=>{let t=a+=0x6D2B79F5;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};
const clear=(x,z)=>{const ci=floor(x/CELL),cj=floor(z/CELL);for(let i=ci-1;i<=ci+1;i++)for(let j=cj-1;j<=cj+1;j++){const o=spec(i,j);if(o&&hypot(x-o.x,z-o.z)<o.r*1.32+34)return false;}return true;};
function course(code,level=1,seq=0,mode='sprint'){
 const lv=RACE_LEVELS[clamp(level|0,0,RACE_LEVELS.length-1)];
 const seed=([...code].reduce((a,c)=>a*31+c.charCodeAt(0)|0,7)+level*97+seq*313)|0;
 const r=rng(seed),g=[];let x=0,z=0,h=0;
 if(mode==='circuit'){
  const baseN=min(7,max(4,round(lv.gates*.65))),rad=165+level*28;
  const cx=0,cz=rad+45;
  const lapPts=[];
  for(let i=0;i<baseN;i++){
   const a=-PI/2+(i/baseN)*PI*2;
   let px=cx+cos(a)*rad,pz=cz+sin(a)*rad;
   if(!clear(px,pz)){px+=cos(a)*45;pz+=sin(a)*45;}
   lapPts.push([px,pz]);
  }
  for(let l=0;l<2;l++)for(const p of lapPts)g.push([p[0],p[1]]);
  return g;
 }
 const count=mode==='beacon'?5:mode==='elim'?8:lv.gates;
 const turnK=mode==='beacon'?2.15:lv.turn*2;
 const spK=mode==='beacon'?1.22:1.0;
 for(let n=0;n<count;n++)for(let i=0;i<60;i++){const a=h+(r()-.5)*(i<30?turnK:4),d=(lv.dMin+r()*(lv.dMax-lv.dMin))*spK,nx=x+sin(a)*d,nz=z+cos(a)*d;if(clear(nx,nz)||i===59){x=nx;z=nz;h=a;g.push([x,z]);break;}}
 return g;}
/* Clean lightweight OW·01 shell template captured BEFORE async GLB crew loads! */
const ghost=ow01Hull.clone();ghost.visible=false;
scene.add(ghost);
const _rPaintCache=new Map();
const _rSkinM=PM('#d9ad87',.72,0),_rHatM=M('#2d2520',.82,0),_rPantM=M('#2c323b',.88,0),_rDarkM=M('#1d2024',.6,.35);
function getRemotePaint(colHex){let m=_rPaintCache.get(colHex);if(!m){m=PM(colHex,.25,.2);_rPaintCache.set(colHex,m);}return m;}
function tintRemoteSuitMat(src,colHex,kind){
 const m=src.clone();
 const col=new T.Color(colHex);
 if(kind==='bottom')col.multiplyScalar(.62);
 const amt=kind==='top'?.78:.55;
 m.onBeforeCompile=sh=>{
  sh.uniforms.uPeerTint={value:col};
  sh.uniforms.uPeerTintAmt={value:amt};
  sh.uniforms.uSunColC=U.sunC;
  sh.uniforms.uNtC=U.night;
  sh.fragmentShader='uniform vec3 uPeerTint,uSunColC;uniform float uPeerTintAmt,uNtC;\n'+sh.fragmentShader.replace(
   '#include <color_fragment>',
   `#include <color_fragment>
    float pLum=dot(diffuseColor.rgb,vec3(.299,.587,.114));
    float pMask=${kind==='top'?'1.-smoothstep(.58,.86,pLum)*.68':'1.'};
    diffuseColor.rgb=mix(diffuseColor.rgb,uPeerTint*(pLum*1.42+.03),uPeerTintAmt*pMask);`
  ).replace(
   '#include <emissivemap_fragment>',
   `#include <emissivemap_fragment>
    float pRim=pow(1.-clamp(dot(normalize(vNormal),normalize(vViewPosition)),0.,1.),3.8);
    totalEmissiveRadiance+=diffuseColor.rgb*uSunColC*pRim*(.085*(1.-uNtC*.78));`
  );
 };
 m.customProgramCacheKey=()=>`rmt_suit_p1_${kind}`;
 m.needsUpdate=true;
 return m;}
function makeNameSprite(name,colHex){
 const cv=document.createElement('canvas');cv.width=256;cv.height=48;
 const cx=cv.getContext('2d');
 cx.fillStyle='rgba(17,18,20,0.62)';cx.beginPath();if(cx.roundRect)cx.roundRect(18,8,220,32,16);else cx.rect(18,8,220,32);cx.fill();
 cx.strokeStyle=colHex;cx.lineWidth=2;cx.stroke();
 cx.fillStyle='#f4f1ea';cx.font='600 19px "JetBrains Mono",monospace';cx.textAlign='center';cx.textBaseline='middle';
 cx.fillText(String(name||'Sailor').slice(0,14),128,25);
 const tex=new T.CanvasTexture(cv);tex.minFilter=T.LinearFilter;
 const spr=new T.Sprite(new T.SpriteMaterial({map:tex,transparent:true,depthTest:false}));
 spr.scale.set(2.35,.44,1);spr.renderOrder=6;
 spr.userData={tex,name,colHex};return spr;}
function upgradeRemoteRigToGLB(rig){
 if(rig.isGLB||!remoteCapTpl)return;
 const model=skeletonClone(remoteCapTpl.raw);
 model.position.copy(remoteCapTpl.basePos);
 model.rotation.set(0,0,0);
 const ownedMats=[];
 model.traverse(o=>{
  if(!o.isMesh)return;
  o.castShadow=o.receiveShadow=true;o.frustumCulled=false;
  const swap=m=>{
   if(!m)return m;
   const nm=(m.name||'').toLowerCase();
   if(/outfit_top|jacket|shirt|suit|coat/.test(nm)){const cm=tintRemoteSuitMat(m,rig.colHex,'top');ownedMats.push(cm);return cm;}
   if(/outfit_bottom|pant|trouser/.test(nm)){const cm=tintRemoteSuitMat(m,rig.colHex,'bottom');ownedMats.push(cm);return cm;}
   return m;
  };
  o.material=Array.isArray(o.material)?o.material.map(swap):swap(o.material);
 });
 let mixer=null,acts=null;
 if(remoteCapClips){
  mixer=new T.AnimationMixer(model);acts={};
  for(const k of['idle','walk','run']){
   if(remoteCapClips[k]){const a=mixer.clipAction(remoteCapClips[k]);a.play();a.setEffectiveWeight(k==='idle'?1:0);acts[k]=a;}
  }
 }
 const bDef=BIKE_DEFS[clamp(rig.colorIdx|0,0,BIKE_DEFS.length-1)];
 const bikeRig=bikeKit.createBicycleRig(bDef,true);
 bikeRig.root.visible=false;
 if(bikeRig.kickstand)bikeRig.kickstand.rotation.x=-1.35;
 const glbHolder=new T.Group();glbHolder.add(model);
 /* Map cloned bone references to reuse men[0] immutable standQuats/standParentInv for exact reclining lounge posture! */
 let boneWrap=null;
 if(men[0].isGLB&&men[0].standBones&&men[0].standParentInv){
  const sb=[];model.traverse(o=>{if(o.isBone)sb.push(o);});
  const byName=k=>sb.find(b=>b.name===k)||null;
  const mb=men[0].bones;
  boneWrap={
   isGLB:true,g:glbHolder,standBones:sb,standQuats:men[0].standQuats,standParentInv:men[0].standParentInv,
   standRawPos:remoteCapTpl.basePos,tHipsRestLocal:men[0].tHipsRestLocal||null,soleH:men[0].soleH||.105,
   bones:{
    raw:model,hips:mb.hips?byName(mb.hips.name):null,
    sp0:mb.sp0?byName(mb.sp0.name):null,sp1:mb.sp1?byName(mb.sp1.name):null,sp2:mb.sp2?byName(mb.sp2.name):null,sp:mb.sp?byName(mb.sp.name):null,
    neck:mb.neck?byName(mb.neck.name):null,hd:mb.hd?byName(mb.hd.name):null,
    upL:mb.upL?byName(mb.upL.name):null,upR:mb.upR?byName(mb.upR.name):null,
    loL:mb.loL?byName(mb.loL.name):null,loR:mb.loR?byName(mb.loR.name):null,
    ftL:mb.ftL?byName(mb.ftL.name):null,ftR:mb.ftR?byName(mb.ftR.name):null,
    toeL:mb.toeL?byName(mb.toeL.name):null,toeR:mb.toeR?byName(mb.toeR.name):null,
    armL:mb.armL?byName(mb.armL.name):null,armR:mb.armR?byName(mb.armR.name):null,
    foreL:mb.foreL?byName(mb.foreL.name):null,foreR:mb.foreR?byName(mb.foreR.name):null,
    handL:mb.handL?byName(mb.handL.name):null,handR:mb.handR?byName(mb.handR.name):null,
   }
  };
 }
 rig.cap.add(glbHolder);
 rig.cap.add(bikeRig.root);
 if(rig.fallbackG){rig.cap.remove(rig.fallbackG);rig.fallbackG.traverse(o=>{if(o.isMesh&&o.geometry)o.geometry.dispose();});rig.fallbackG=null;}
 rig.glb=model;rig.glbHolder=glbHolder;rig.boneWrap=boneWrap;rig.mixer=mixer;rig.acts=acts;rig.bikeRig=bikeRig;rig.ownedMats=ownedMats;
 rig.wIdle=1;rig.wWalk=0;rig.wRun=0;rig.wheelRot=0;rig.isGLB=true;}
function createRemoteRig(name,colorIdx,boatId='ow01',skinId='white'){
 const colHex=PEER_COLORS[clamp(colorIdx|0,0,PEER_COLORS.length-1)];
 const rDef=getBoatDef(boatId),rSkin=getSkinDef(skinId);
 const rWhite=white.clone(),rNavy=navy.clone(),rAccent=accentPaint.clone();
 for(const rm of[rWhite,rNavy,rAccent]){rm.onBeforeCompile=()=>{};rm.customProgramCacheKey=()=>'rmt_hull_plain';}
 applySkinToMaterialSet(rSkin,{primary:rWhite,secondary:rNavy,accent:rAccent},lin);
 /* Default white skin tints lightly to peer accent color if uncustomized so rivals stay easy to spot! */
 if(rSkin.id==='white'&&colorIdx>0)rWhite.color.copy(lin(colHex));
 let bt;
 if(rDef.id==='ow01'){
  bt=ghost.clone();bt.visible=false;
  bt.traverse(o=>{if(o.isMesh){if(o.material===white)o.material=rWhite;else if(o.material===navy)o.material=rNavy;else if(o.material===accentPaint)o.material=rAccent;o.castShadow=false;o.receiveShadow=false;}});
 }else{
  bt=getBoatVariantEntry(rDef,{white:rWhite,navy:rNavy,accentPaint:rAccent}).group;
  bt.visible=false;bt.traverse(o=>{if(o.isMesh){o.castShadow=false;o.receiveShadow=false;}});
 }
 scene.add(bt);
 const cap=new T.Group();cap.rotation.order='YXZ';cap.visible=false;
 /* Temporary loading silhouette used only during the brief window before readyplayer.me.glb finishes loading */
 const paintM=getRemotePaint(colHex);
 const fallbackG=new T.Group();
 const torso=new T.Mesh(new T.BoxGeometry(.40,.54,.24),paintM);torso.position.y=1.14;
 const head=new T.Mesh(new T.SphereGeometry(.14,10,8),_rSkinM);head.position.y=1.56;
 const brim=new T.Mesh(new T.CylinderGeometry(.22,.22,.025,10),_rHatM);brim.position.y=1.67;
 const crown=new T.Mesh(new T.CylinderGeometry(.12,.14,.11,10),_rHatM);crown.position.y=1.72;
 const armL=new T.Mesh(new T.BoxGeometry(.12,.52,.12),paintM);armL.position.set(.27,1.14,0);
 const armR=new T.Mesh(new T.BoxGeometry(.12,.52,.12),paintM);armR.position.set(-.27,1.14,0);
 const legL=new T.Mesh(new T.BoxGeometry(.14,.74,.14),_rPantM);legL.position.set(.10,.48,0);
 const legR=new T.Mesh(new T.BoxGeometry(.14,.74,.14),_rPantM);legR.position.set(-.10,.48,0);
 fallbackG.add(torso,head,brim,crown,armL,armR,legL,legR);
 cap.add(fallbackG);
 scene.add(cap);
 const tag=makeNameSprite(name,colHex);tag.visible=false;scene.add(tag);
 const drinkAnchor=new T.Group();drinkAnchor.visible=false;scene.add(drinkAnchor);
 const rig={boat:bt,boatId:rDef.id,boatDef:rDef,skinId:rSkin.id,rWhite,rNavy,rAccent,cap,fallbackG,armL,armR,legL,legR,glb:null,mixer:null,acts:null,bikeRig:null,ownedMats:null,isGLB:false,wIdle:1,wWalk:0,wRun:0,wheelRot:0,crankAng:0,bPitch:0,trkInit:false,rTrkX:0,rTrkZ:0,fTrkX:0,fTrkZ:0,fpInit:false,fpX:0,fpZ:0,fpSide:1,bTrkInit:false,bTrkX:0,bTrkZ:0,bOffSandT:0,drinkAnchor,drinkId:0,sipAnim:0,tag,colorIdx,colHex,phase:0,name,bumpCd:0};
 if(remoteCapTpl)upgradeRemoteRigToGLB(rig);
 return rig;}
function disposeRemoteRig(rig){
 if(!rig)return;
 if(rig.mixer){rig.mixer.stopAllAction();if(rig.glb)rig.mixer.uncacheRoot(rig.glb);rig.mixer=null;}
 if(rig.drinkAnchor){rig.drinkAnchor.clear();scene.remove(rig.drinkAnchor);}
 scene.remove(rig.boat);scene.remove(rig.cap);scene.remove(rig.tag);
 if(rig.rWhite)rig.rWhite.dispose();if(rig.rNavy)rig.rNavy.dispose();if(rig.rAccent)rig.rAccent.dispose();
 if(rig.fallbackG)rig.fallbackG.traverse(o=>{if(o.isMesh&&o.geometry)o.geometry.dispose();});
 /* Dispose only cloned peer suit materials — never shared readyplayer.me.glb buffers/textures! */
 if(rig.ownedMats)for(const m of rig.ownedMats)m.dispose();
 if(rig.tag.userData&&rig.tag.userData.tex)rig.tag.userData.tex.dispose();
 if(rig.tag.material)rig.tag.material.dispose();}
const say=m=>{if($('mpm'))$('mpm').textContent=m;};
const lane=()=>{const idx=mpNet.getColorIdx();return(idx-1.5)*4.2;};
function showMp(){
 const act=mpNet.isActive();
 if($('mpj'))$('mpj').hidden=act;
 if($('mpl'))$('mpl').hidden=!act;
 if($('mpcode'))$('mpcode').textContent=mpNet.getCode();
 if($('mpb')){
  $('mpb').classList.toggle('live',act);
  const cnt=mpNet.getSummary().length,rtt=mpNet.getBestRtt();
  $('mpb').textContent=act?`⚑ ${cnt}${rtt?' · '+rtt+'ms':''}`:'⚑ Multi';
 }}
function syncMpRaceButtons(){
 const list=mpNet.getSummary(),isH=mpNet.isHost(),enough=list.length>=2;
 if($('mplv')){$('mplv').hidden=!isH;Array.from($('mplv').children).forEach((b,i)=>b.classList.toggle('act',i===mpSelLevel));}
 if($('mpmode')){$('mpmode').hidden=!isH;Array.from($('mpmode').children).forEach(b=>b.classList.toggle('act',b.dataset.mode===mpSelMode));}
 if($('mps')){$('mps').hidden=!(isH&&enough&&!MP.on);$('mps').textContent='Start race';}
 if($('mpe')){$('mpe').hidden=!MP.on;$('mpe').textContent=isH?'End race':'Leave race';}
 if($('race_end')){$('race_end').hidden=!MP.on;$('race_end').textContent=isH?'End race':'Leave race';}}
function updateMpList(list){
 showMp();
 syncMpRaceButtons();
 if(!$('mpwho'))return;
 $('mpwho').innerHTML=list.map(p=>{
  const c=PEER_COLORS[clamp(p.colorIdx|0,0,PEER_COLORS.length-1)];
  const wc=MP.wins.get(p.self?'me':p.id)||0;
  const crown=wc>0?` 👑${wc}`:'';
  const rttTxt=p.self?(p.isHost?'HOST':'YOU'):(p.rtt?`${p.rtt}ms${p.fastOpen?' UDP':' RELAY'}`:(p.fastOpen?'UDP':'RELAY'));
  return`<div><span class="mpdot" style="background:${c}"></span>${String(p.name).replace(/[<>&]/g,'')}${crown}<span class="mprtt">${rttTxt}</span></div>`;
 }).join('');}
let _mpWorldSuppress=false;
function syncMpWorld(){if(_mpWorldSuppress||!mpNet.isActive()||!mpNet.isHost())return;mpNet.sendWorld({todMode,autoT,waveStr,windStr});}
const mpNet=createMultiplayerManager({
 onStatus:say,
 onPeersChanged:updateMpList,
 onWorldSync:w=>{
  _mpWorldSuppress=true;
  try{
   if(!MP.on&&Number.isFinite(w.waveStr))setWaveStr(w.waveStr,true);
   if(!MP.on&&Number.isFinite(w.windStr)&&typeof setWind==='function')setWind(w.windStr,true);
   if(Number.isInteger(w.todMode)&&w.todMode>=0&&w.todMode<=3){
    if(w.todMode===3&&Number.isFinite(w.autoT)){todMode=3;autoT=w.autoT;applySky(autoT,true);syncBar();}
    else setTime(w.todMode);
   }
  }finally{_mpWorldSuppress=false;}},
 onRaceStart:(go,c,lv,seq,mode)=>{if(c)MP.code=c;race(go,lv,seq,mode);},
 onRaceEnd:()=>{endRace(true,'Host ended the race');},
 onPeerRemove:(id,name,reason)=>{
  const r=remoteRigs.get(id);if(r){disposeRemoteRig(r);remoteRigs.delete(id);}
  if(name&&reason&&mpNet.isActive())toast(reason==='timeout'?`${name} disconnected.`:`${name} left the room.`);},
 onHostLeft:(name,reason)=>{
  clearRaceObjects();
  if($('race_res'))$('race_res').hidden=true;
  Object.assign(MP,{on:false,hold:false,host:false,code:'',go:0,f:0,g:0,winnerName:'',winnerAnnounced:false,firstFinishAt:0,finCountdown:0,paid:false,resOpen:false,resKey:'',ended:false,drafting:false,wwT:0,wrongWay:false,elimOut:false,tsuWarned:-1,tsuActive:false,tsuWaveIdx:-1,tsuOrigin:undefined,isNewPb:false,pbVal:0});
  restorePreRaceSea();syncSeaLockUI();
  MP.results.clear();syncMpRaceButtons();
  bea.scale.setScalar(1);newBeacon();showMp();
  toast(reason==='timeout'?`Lost host (${name}) — returned to solo.`:'Host closed the room — returned to solo.');},
 onBump:(msg)=>{
  if(MP.hold||beached||ropeTied)return;
  const ix=clamp(+msg.ix||0,-18,18),iz=clamp(+msg.iz||0,-18,18);
  S.vx+=ix;S.vz+=iz;
  S.h+=clamp(+msg.yawKick||0,-.22,.22);
  S.rv+=clamp(+msg.rollKick||0,-.9,.9);
  const hit=clamp(+msg.hit||0,0,25);
  shake=max(shake,min(.85,hit*.045));
  if(hit>2.6)thud(min(.85,hit/18));else if(hit>.8)scrape();},
});
function mark(){const q=MP.gates[MP.g];if(q)bea.position.set(q[0],0,q[1]);bea.scale.setScalar(MP.g===MP.totalGates-1?1.7:1);}
function collectRaceStandings(){
 const rows=[];
 const selfName=($('mpn')&&$('mpn').value.trim())||(mpNet.isHost()?'Host':'You');
 rows.push({id:'me',name:selfName,colorIdx:mpNet.getColorIdx(),gate:MP.g,total:MP.totalGates,time:MP.f||0,self:true});
 for(const[id,p]of mpNet.getPeers()){
  const locked=MP.results.get(id);
  const g=locked?MP.totalGates:(p.validOut?p.out.gate:0);
  const tm=locked?locked.time:(p.validOut&&p.out.raceFinish>0?p.out.raceFinish:0);
  rows.push({id,name:p.name||'Sailor',colorIdx:p.colorIdx,gate:g,total:MP.totalGates,time:tm,self:false});
 }
 rows.sort((a,b)=>{
  const ao=a.time>=900,bo=b.time>=900;
  if(ao!==bo)return ao?1:-1;
  if(a.time>0&&b.time>0)return a.time-b.time;
  if(a.time>0)return -1;
  if(b.time>0)return 1;
  return b.gate-a.gate;
 });
 return rows;}
function renderRaceResults(){
 if(!$('race_res'))return;
 const lv=RACE_LEVELS[clamp(MP.level|0,0,RACE_LEVELS.length-1)];
 const rows=collectRaceStandings();
 const key=`${MP.ended?1:0}:${MP.level}:${rows.map(r=>`${r.id}:${r.gate}:${r.time.toFixed(1)}`).join('|')}`;
 if(MP.resOpen&&key===MP.resKey)return;
 MP.resKey=key;
 const win=rows.find(r=>r.time>0&&r.time<900);
 const allDone=rows.every(r=>r.time>0);
 const waitingPhoto=win&&!allDone&&!MP.winnerAnnounced&&!MP.ended;
 if($('rr_eye'))$('rr_eye').textContent=(MP.ended||allDone)?`${lv.tag} · ${RACE_MODES[MP.mode]||'SPRINT'} · FINAL`:waitingPhoto?`${lv.tag} · PHOTO FINISH…`:`${lv.tag} · LIVE FINISH`;
 if($('rr_title'))$('rr_title').textContent=waitingPhoto?'Checking Winner…':win?(win.self?'You Win!':`${String(win.name).slice(0,14)} Wins!`):'Race Ended';
 if($('rr_sub'))$('rr_sub').textContent=`${lv.name} · ${MP.totalGates} gates · Waves ${round(lv.wave*100)}% · Wind ${round(lv.wind*100)}%${lv.tsu==='only'?' · TSUNAMI ONLY':''}${win&&!waitingPhoto?` · ${win.time.toFixed(1)}s`:''}`;
 if($('rr_pb')){
  if(MP.isNewPb){$('rr_pb').hidden=false;$('rr_pb').textContent=`★ New Personal Best: ${MP.pbVal.toFixed(1)}s`;}
  else if(MP.pbVal>0){$('rr_pb').hidden=false;$('rr_pb').textContent=`Best (${lv.tag}): ${MP.pbVal.toFixed(1)}s`;}
  else $('rr_pb').hidden=true;
 }
 if($('rr_rows'))$('rr_rows').innerHTML=rows.map((r,i)=>{
  const c=PEER_COLORS[clamp(r.colorIdx|0,0,PEER_COLORS.length-1)];
  const isOut=r.time>=900;
  const rk=r.time>0&&!isOut?(i===0?'1ST':i===1?'2ND':i===2?'3RD':`${i+1}TH`):(isOut?'OUT':'—');
  const wc=MP.wins.get(r.id)||0,crown=wc>0?` 👑${wc}`:'';
  const tm=isOut?'OUT':r.time>0?`${r.time.toFixed(1)}s`:`${r.gate}/${r.total}`;
  return`<div class="rr_row${i===0&&r.time>0&&!isOut?' win':''}"><span class="rr_rk">${rk}</span><span class="rr_nm"><span class="mpdot" style="background:${c};width:7px;height:7px;border-radius:50%;display:inline-block"></span>${String(r.name).replace(/[<>&]/g,'')}${r.self?' (YOU)':''}${crown}</span><span class="rr_tm">${tm}</span></div>`;
 }).join('');
 const isH=mpNet.isHost(),canStart=isH&&mpNet.getSummary().length>=2;
 if($('rr_again'))$('rr_again').hidden=!canStart;
 if($('rr_next')){$('rr_next').hidden=!canStart;$('rr_next').textContent=MP.level<RACE_LEVELS.length-1?`Next: ${RACE_LEVELS[MP.level+1].name}`:'Replay L1';}
 $('race_res').hidden=false;MP.resOpen=true;}
function checkRaceStatus(){
 if(!MP.on)return;
 for(const[id,p]of mpNet.getPeers()){
  if(p.validOut&&p.out.raceFinish>0&&!MP.results.has(id)){
   MP.results.set(id,{time:p.out.raceFinish,name:p.name||'Sailor'});
  }
 }
 if(MP.f>0&&!MP.results.has('me'))MP.results.set('me',{time:MP.f,name:'YOU'});
 const rows=collectRaceStandings();
 const win=rows.find(r=>r.time>0&&r.time<900);
 const allDone=rows.length>0&&rows.every(r=>r.time>0);
 if(win&&!MP.firstFinishAt)MP.firstFinishAt=performance.now();
 /* Photo-finish window (1.2 s) ensures lowest synced race TIME always wins, never whoever crossed/sent packet first! */
 const settleNow=win&&(allDone||(performance.now()-MP.firstFinishAt>=1200));
 if(settleNow&&!MP.winnerAnnounced){
  MP.winnerAnnounced=true;MP.winnerName=win.self?'YOU':win.name;
  MP.finCountdown=allDone?0:10.0;
  MP.wins.set(win.id,(MP.wins.get(win.id)||0)+1);
  updateMpList(mpNet.getSummary());
  chime(win.self?6:4);
  if(AC&&!muted){tone(523,.0,.18,.12);tone(659,.14,.18,.12);tone(784,.28,.34,.14);}
  const lv=RACE_LEVELS[clamp(MP.level|0,0,RACE_LEVELS.length-1)];
  if(win.self&&!MP.paid){
   MP.paid=true;cash+=lv.prize;save();toast(`🏆 YOU WIN ${lv.tag}! ${win.time.toFixed(1)}s (+${fmtCash(lv.prize)})`);
  }else{
   toast(`🏆 ${win.name.toUpperCase()} WINS! (${win.time.toFixed(1)}s)`);
  }
  if(MP.f>0&&!MP.paid){MP.paid=true;cash+=lv.fin;save();}
  if(MP.f>0&&!MP.elimOut){
   const pbKey=`${MP.mode}_${MP.level}`,prev=loadRacePbs()[pbKey]||0;
   const saved=saveRacePb(pbKey,MP.f);
   if(saved>0){MP.isNewPb=true;MP.pbVal=saved;}else{MP.isNewPb=false;MP.pbVal=prev;}
  }
  MP.resKey='';renderRaceResults();
 }else if(MP.resOpen){
  renderRaceResults();
 }
 if(allDone&&!MP.ended){
  MP.ended=true;MP.finCountdown=0;MP.resKey='';renderRaceResults();
 }}
function race(go,level=mpSelLevel,seq=0,mode=mpSelMode){
 if(onFoot)exitFoot(true);
 const lvIdx=clamp(level|0,0,RACE_LEVELS.length-1);
 const lv=RACE_LEVELS[lvIdx];
 const useMode=RACE_MODES[mode]?mode:'sprint';
 mpSelLevel=lvIdx;mpSelMode=useMode;
 MP.code=mpNet.getCode()||MP.code;
 if(!MP.seaSaved){MP.prevWave=waveStr;MP.prevWind=windStr;MP.prevTodMode=todMode;MP.prevAutoT=autoT;MP.seaSaved=true;}
 MP.results.clear();
 const gList=course(MP.code,lvIdx,seq|0,useMode);
 /* RTT-compensated shared start time: Host & Guests hit GO! simultaneously (zero start-order advantage!) */
 const hostNow=mpNet.isHost()?Date.now():(Date.now()+mpNet.getHostClockOffset());
 const leftMs=go>1e12?clamp(go-hostNow,1400,6000):4200;
 Object.assign(MP,{go,level:lvIdx,mode:useMode,seq:seq|0,totalGates:gList.length,gates:gList,g:0,f:0,on:true,hold:true,t0:performance.now()+leftMs,lapStartT:performance.now()+leftMs,bestLap:0,beep:0,winnerName:'',winnerAnnounced:false,firstFinishAt:0,finCountdown:0,paid:false,resOpen:false,resKey:'',ended:false,drafting:false,wwT:0,wrongWay:false,elimT:22,elimOut:false,tsuWarned:-1,tsuActive:false,tsuWaveIdx:-1,tsuOrigin:undefined,wxStage:lv.tod,isNewPb:false,pbVal:loadRacePbs()[`${useMode}_${lvIdx}`]||0,leaderGateT:[]});
 _raceSeaOverride=true;_mpWorldSuppress=true;
 try{setWaveStr(lv.wave,true);if(typeof setWind==='function')setWind(lv.wind,true);applySky(lv.tod,true);}
 finally{_raceSeaOverride=false;_mpWorldSuppress=false;}
 syncSeaLockUI();
 const x=lane();boost=100;boatDamaged=false;hullHp=100;setHullScuff(false);beached=false;ropeTied=false;Object.assign(S,{x,z:0,h:0,vx:0,vz:0,vy:0,p:0,pv:0,r:0,rv:0,air:0});S.y=S.pw=wave(x,0);camH=0;trail.length=0;
 buildRaceObjects(MP.code,lvIdx,seq|0);mark();
 if($('mpp'))$('mpp').hidden=true;
 if($('race_res'))$('race_res').hidden=true;
 syncMpRaceButtons();
 toast(`${lv.tag} ${RACE_MODES[useMode]} · Waves ${round(lv.wave*100)}% · Wind ${round(lv.wind*100)}%${lv.tsu==='only'?' · TSUNAMI ONLY!':lv.tsu!=='none'?' · TSUNAMI RISK':''}`);}
function endRace(quiet=false,msgText=''){
 clearRaceObjects();
 if(!MP.on&&!MP.resOpen){if($('race_res'))$('race_res').hidden=true;restorePreRaceSea();syncSeaLockUI();return;}
 MP.ended=true;
 Object.assign(MP,{on:false,hold:false,g:0,f:0,go:0,firstFinishAt:0,finCountdown:0,resOpen:false,resKey:'',drafting:false,wrongWay:false,tsuActive:false,tsuOrigin:undefined});
 MP.results.clear();
 restorePreRaceSea();syncSeaLockUI();
 if($('race_res'))$('race_res').hidden=true;
 $('msg').style.opacity=0;
 bea.scale.setScalar(1);newBeacon();syncMpRaceButtons();
 if(msgText)toast(msgText);else if(!quiet)toast('Returned to free-roam');}
function reach(){if(!MP.on){combo=comboT>0?min(10,combo+1):1;comboT=30;bestCombo=max(bestCombo,combo);beacons++;score+=combo;const reward=(150+75*(combo-1))*(goldBeacon?3:1);cash+=reward;const wasGold=goldBeacon;boost=min(100,boost+24);save();chime(combo+(wasGold?2:0));toast(`${wasGold?'GOLD BEACON! ':''}+${fmtCash(reward)}${combo>1?' (×'+combo+')':''}`);newBeacon();return;}
 if(MP.hold||MP.f)return;chime();
 const nowEl=(performance.now()-MP.t0)/1000;
 MP.g++;
 if(MP.g<MP.totalGates){
  let extra='';
  if(MP.mode==='circuit'&&MP.g===Math.floor(MP.totalGates/2)){
   const lt=(performance.now()-MP.lapStartT)/1000;MP.lapStartT=performance.now();
   if(!MP.bestLap||lt<MP.bestLap)MP.bestLap=lt;
   extra=` · LAP 2/2 (${lt.toFixed(1)}s)`;
  }else{
   /* Live split delta vs fastest boat's gate pace */
   let maxPeerG=0;for(const p of mpNet.getPeers().values())if(p.validOut&&p.out.gate>maxPeerG)maxPeerG=p.out.gate;
   if(maxPeerG>MP.g){extra=` · ${((maxPeerG-MP.g)*3.2).toFixed(1)}s BEHIND`;}
   else if(MP.g>maxPeerG&&mpNet.getPeers().size>0){extra=` · LEADING!`;}
  }
  mark();syncGateArches();toast(`Gate ${MP.g}/${MP.totalGates}${extra}`);
 }else{
  MP.f=nowEl;
  const pbKey=`${MP.mode}_${MP.level}`,prev=loadRacePbs()[pbKey]||0;
  const saved=saveRacePb(pbKey,MP.f);
  if(saved>0){MP.isNewPb=true;MP.pbVal=saved;}else{MP.isNewPb=false;MP.pbVal=prev;}
  checkRaceStatus();renderRaceResults();
 }}
function board(){
 const lv=RACE_LEVELS[clamp(MP.level|0,0,RACE_LEVELS.length-1)];
 const t=MP.f||max(0,(performance.now()-MP.t0)/1000);
 const lapTxt=MP.mode==='circuit'?` · L${MP.g>=Math.floor(MP.totalGates/2)?2:1}/2`:MP.mode==='elim'?` · E${Math.ceil(MP.elimT)}S`:'';
 const rows=collectRaceStandings().map((r,i)=>`${r.time>0&&r.time<900?`${i+1}. `:''}${r.self?'<b>YOU</b>':String(r.name).replace(/[<>&]/g,'').slice(0,10)} ${r.gate}/${r.total}${r.time>=900?' · OUT':r.time?' · '+r.time.toFixed(1)+'s':''}`);
 return`<div class="st_h"><span class="led"></span>${lv.tag}${lapTxt} · ${t.toFixed(1)}S</div>`+rows.join('<br>');}
function findRemoteIsle(x,z){
 if(footIsle&&hypot(x-footIsle.x,z-footIsle.z)<footIsle.r+32)return footIsle;
 for(const o of near)if(hypot(x-o.x,z-o.z)<o.r+32)return o;
 return null;}
function stampRemoteBikeWheel(o,wx,wz,prevX,prevZ,isRear,sp,fx,fz,def){
 const dist=hypot(wx-prevX,wz-prevZ);
 if(dist>3.5)return[wx,wz];
 if(dist<.20)return[prevX,prevZ];
 const wyW=wave(wx,wz),gyW=footGround(o,wx,wz),wdW=max(0,wyW-gyW);
 const stW=footSurfType(o,wx,wz,wdW);
 if(stW==='sand'||stW==='wetSand'){
  const segYaw=atan2(wx-prevX,wz-prevZ),isWet=stW==='wetSand';
  const tW=def.tireW*3.0,style=def.knobby?1:0;
  const eps=.25,gX=(footGround(o,wx+eps,wz)-footGround(o,wx-eps,wz))/(2*eps),gZ=(footGround(o,wx,wz+eps)-footGround(o,wx,wz-eps))/(2*eps);
  const syW=sandSurfaceY(o,wx,wz);
  tireTracks.stamp((wx+prevX)*.5,syW,(wz+prevZ)*.5,segYaw,tW,dist*1.32,isWet,style,-gX,1,-gZ);
  press(wx,wz,segYaw,def.knobby?.14:.09,.18,(isWet?.024:.038)*(def.knobby?1.25:1.0),false);
  if(isRear&&sp>1.4&&typeof sandGrain==='function'){
   const cnt=min(4,round(sp*.45));
   for(let k=0;k<cnt;k++){
    const sSpd=sp*(.26+random()*.24);
    sandGrain(wx+(random()-.5)*.08,syW+.04,wz+(random()-.5)*.08,-fx*sSpd+(random()-.5)*.7,.5+random()*.6,-fz*sSpd+(random()-.5)*.7,syW-.02,.024+random()*.018);
   }
  }
 }else if(stW==='water'&&wdW>.03&&sp>1.0&&typeof addWaterRipple==='function'){
  addWaterRipple(wx,wz,.6+min(.5,sp*.07));
 }
 return[wx,wz];}
const _rmtFwd=V3(0,0,1),_rmtLeft=V3(1,0,0),_rmtUp=V3(0,1,0),_rmtTmp=V3(0,0,0),_rmtKneeR=V3(0,0,0),_rmtKneeL=V3(0,0,0),_rmtPalm=V3(0,-1,0),_rmtElbL=V3(0,0,0),_rmtElbR=V3(0,0,0);
function netTick(dt){
 if(!mpNet.isActive())return;
 if(MP.hold){const left=(MP.t0-performance.now())/1000;S.x=lane();S.z=0;S.vx=S.vz=0;S.h=0;boostOn=false;boost=100;
  if(left<=0){MP.hold=false;toast('GO!');if(AC)tone(880,0,.4,.3);}
  else{const n=Math.ceil(left);$('msg').textContent=n>3?'READY':n;$('msg').style.opacity=1;if(n!==MP.beep){MP.beep=n;if(AC&&n<=3)tone(440,0,.15,.3);}}}
 /* Pack local state into pre-allocated TX struct (zero GC allocations!) */
 const wdCur=onFoot&&footIsle?max(0,wave(footPos.x,footPos.z)-footGround(footIsle,footPos.x,footPos.z)):0;
 _mpTx.flags=(onFoot?FLAG_ON_FOOT:0)|(bike.riding?FLAG_BIKE:0)|(K.sh?FLAG_SPRINT:0)|(wdCur>.88?FLAG_SWIM:0)|((footAir||bike.air)?FLAG_AIR:0)|(MP.f>0?FLAG_RACE_DONE:0)|(wdCur>.08?FLAG_IN_WATER:0)|((rest.state==='lounging'||rest.state==='enter')?FLAG_REST:0);
 _mpTx.gate=MP.on?MP.g:0;
 _mpTx.drink=(onFoot&&heldDrink)?(_DRINK_IDX[heldDrink.id]||0):0;
 _mpTx.sipping=(_mpTx.drink>0&&sipT>0)?1:0;
 _mpTx.bx=S.x;_mpTx.bz=S.z;_mpTx.bh=S.h;_mpTx.bvx=S.vx;_mpTx.bvz=S.vz;_mpTx.bAlt=S.y-S.pw;_mpTx.bp=S.p;
 _mpTx.px=onFoot?footPos.x:S.x;_mpTx.py=onFoot?footPos.y:S.y;_mpTx.pz=onFoot?footPos.z:S.z;
 _mpTx.pyaw=onFoot?footYaw:S.h;_mpTx.pspd=onFoot?(bike.riding?abs(bike.speed):walkSpd):hypot(S.vx,S.vz);
 _mpTx.raceFinish=MP.on?MP.f:0;
 mpNet.tick(dt,_mpTx);
 /* Update pooled remote boats, lightweight captains & nametags from interpolated snapshots */
 const refX=onFoot?footPos.x:S.x,refZ=onFoot?footPos.z:S.z;
 for(const[id,p]of mpNet.getPeers()){
  if(!p.validOut)continue;
  const q=p.out;
  let rig=remoteRigs.get(id);
  const pBoatId=p.boatId||'ow01',pSkinId=p.skinId||'white';
  if(!rig||rig.colorIdx!==q.colorIdx||rig.name!==p.name||rig.boatId!==pBoatId){
   if(rig)disposeRemoteRig(rig);
   rig=createRemoteRig(p.name,q.colorIdx,pBoatId,pSkinId);remoteRigs.set(id,rig);
  }else if(rig.skinId!==pSkinId){
   const rSk=getSkinDef(pSkinId);rig.skinId=rSk.id;
   applySkinToMaterialSet(rSk,{primary:rig.rWhite,secondary:rig.rNavy,accent:rig.rAccent},lin);
   if(rSk.id==='white'&&q.colorIdx>0)rig.rWhite.color.copy(lin(rig.colHex));
  }
  const rDef=rig.boatDef||BOAT_DEFS[0];
  const bt=rig.boat,g=bt.position,h=q.bh,fx=sin(h),fz=cos(h);
  const w=wave(q.bx,q.bz),at=(a,b)=>wave(q.bx+fx*a+fz*b,q.bz+fz*a-fx*b);
  g.set(q.bx,w+q.bAlt+.22,q.bz);
  bt.rotation.set(-(q.bAlt>.3?q.bp:atan((at(rDef.halfLen,0)-at(-rDef.halfLen,0))/(rDef.halfLen*2))+.03),h,atan((at(0,rDef.halfBeam)-at(0,-rDef.halfBeam))/(rDef.halfBeam*2))*.8);
  bt.visible=true;
  const dBoat=hypot(q.bx-refX,q.bz-refZ),bSpd=hypot(q.bvx,q.bvz);
  if(dBoat<160&&bSpd>5)for(let i=0;i<3;i++)spray(q.bx-fx*(rDef.wakeOff*.86)+random()-.5,w+.1,q.bz-fz*(rDef.wakeOff*.86)+random()-.5,q.bvx*.4+random()*2-1,1+random()*2.6,q.bvz*.4+random()*2-1,.35+random()*.35,.1+random()*.15);
  /* Remote friend boat sand furrow & berm spray (scaled per vessel width/length!) */
  const rsb=dBoat<60?sandAt(q.bx,q.bz):null,rbOn=!!rsb&&q.bAlt<1.2;
  if(!rbOn){rig.bOffSandT+=dt;if(rig.bOffSandT>.35)rig.bTrkInit=false;}
  else{
   rig.bOffSandT=0;
   if(!rig.bTrkInit){rig.bTrkX=q.bx;rig.bTrkZ=q.bz;rig.bTrkInit=true;}
   else if(bSpd>.18){
    const dB=hypot(q.bx-rig.bTrkX,q.bz-rig.bTrkZ);
    if(dB>4.5){rig.bTrkX=q.bx;rig.bTrkZ=q.bz;}
    else if(dB>=.28){
     const nB=Math.ceil(dB/.28),wetB=rsb.y<.45;
     const impB=clamp(Math.sqrt(max(0,bSpd-.05)/14),.16,1);
     const depB=(wetB?.088:.106)*(.26+.74*impB),hwB=rDef.scarHW+.27*impB,bmB=.48+.64*impB;
     for(let k=1;k<=nB;k++){
      const px=rig.bTrkX+(q.bx-rig.bTrkX)*k/nB,pz=rig.bTrkZ+(q.bz-rig.bTrkZ)*k/nB;
      press(px,pz,q.bh,hwB,rDef.scarHL,depB,true,false,bmB);
      const sc={x:px,z:pz,h:q.bh,d:depB,hw:hwB,bm:bmB,wash:0};
      if(boatScars.length<MAX_SCARS)boatScars.push(sc);
      else{boatScars[scarPtr]=sc;scarPtr=(scarPtr+1)%MAX_SCARS;}
     }
     for(let gg=0;gg<min(16,max(3,round(dB*(10+20*impB))));gg++){
      const sdG=(gg%2?1:-1)*(rDef.scarHW+random()*.38),alongG=(random()-.5)*1.4;
      const gx=q.bx+fx*alongG+fz*sdG,gz=q.bz+fz*alongG-fx*sdG,gy=sandSurfaceY(rsb.o,gx,gz);
      sandGrain(gx,gy+.025,gz,fz*(sdG>0?1:-1)*(.28+.65*impB)+fx*(random()-.5)*.4,.24+.55*impB,-fx*(sdG>0?1:-1)*(.28+.65*impB)+fz*(random()-.5)*.4,gy-.01,.018+random()*.016);
     }
     rig.bTrkX=q.bx;rig.bTrkZ=q.bz;
    }
   }
  }
  /* Real 3-disc hull capsule boat-to-boat physics scaled by both vessels' dimensions! */
  if(rig.bumpCd>0)rig.bumpCd=max(0,rig.bumpCd-dt);
  const pairMinD=(curBoat.capMinD+rDef.capMinD)*.5,pairRange=max(curBoat.len,rDef.len)*1.25;
  if(!MP.hold&&!beached&&!ropeTied&&hypot(S.x-q.bx,S.z-q.bz)<pairRange){
   const fA=sin(S.h),gA=cos(S.h),offsA=curBoat.capDiscs,offsB=rDef.capDiscs;
   let bestPen=0,bnx=0,bnz=0,bcx=0,bcz=0,armX=0,armZ=0;
   for(let a=0;a<3;a++){
    const ax=S.x+fA*offsA[a],az=S.z+gA*offsA[a];
    for(let b=0;b<3;b++){
     const bx=q.bx+fx*offsB[b],bz=q.bz+fz*offsB[b];
     const dx=ax-bx,dz=az-bz,d=hypot(dx,dz),minD=pairMinD;
     if(d<minD&&d>1e-4){
      const pen=minD-d;
      if(pen>bestPen){bestPen=pen;bnx=dx/d;bnz=dz/d;bcx=(ax+bx)*.5;bcz=(az+bz)*.5;armX=ax-S.x;armZ=az-S.z;}
     }
    }
   }
   if(bestPen>0){
    const massRatio=rDef.mass/(curBoat.mass+rDef.mass);
    const sep=onFoot?bestPen:bestPen*clamp(massRatio*1.15,.22,.88);
    S.x+=bnx*sep;S.z+=bnz*sep;
    const relVn=(S.vx-q.bvx)*bnx+(S.vz-q.bvz)*bnz;
    if(relVn<0){
     const j=-1.42*relVn*massRatio;
     const ix=bnx*j,iz=bnz*j;
     S.vx+=ix;S.vz+=iz;
     const imp=-relVn;
     const torque=clamp((armZ*bnx-armX*bnz)*.012*min(imp,12)/max(.6,curBoat.mass),-.18,.18);
     const rollSide=(bnx*gA-bnz*fA)*min(.85,imp*.07/max(.6,curBoat.mass));
     S.h+=torque;S.rv+=rollSide;
     if(rig.bumpCd<=0){
      rig.bumpCd=.18;
      mpNet.sendBump(id,-ix*(curBoat.mass/max(.4,rDef.mass)),-iz*(curBoat.mass/max(.4,rDef.mass)),-torque,-rollSide,imp);
      if(!onFoot)shake=max(shake,min(.85,imp*.045));
      if(imp>2.5)thud(min(.85,imp/18));else if(imp>.8)scrape();
      const wyC=wave(bcx,bcz);
      for(let k=0;k<min(14,4+(imp|0));k++){
       spray(bcx+(random()-.5)*.7,wyC+.15,bcz+(random()-.5)*.7,(S.vx+q.bvx)*.25+(random()-.5)*3.2,1.1+random()*2.6,(S.vz+q.bvz)*.25+(random()-.5)*3.2,.38+random()*.28,.09+random()*.11);
      }
     }
    }
   }
  }
  if(!rig.isGLB&&remoteCapTpl)upgradeRemoteRigToGLB(rig);
  else if(rig.isGLB&&!rig.mixer&&remoteCapClips){
   const mx=new T.AnimationMixer(rig.glb),acts={};
   for(const k of['idle','walk','run'])if(remoteCapClips[k]){const a=mx.clipAction(remoteCapClips[k]);a.play();a.setEffectiveWeight(k==='idle'?1:0);acts[k]=a;}
   rig.mixer=mx;rig.acts=acts;
  }
  const rOnFoot=(q.flags&FLAG_ON_FOOT)!==0,dCap=hypot(q.px-refX,q.pz-refZ);
  const showSeatedBoatCap=!rOnFoot&&dBoat<220&&rig.isGLB&&rig.boneWrap&&men[0].seatedQuats&&men[0].seatedRawPos&&rig.boneWrap.standBones.length===men[0].seatedQuats.length;
  rig.cap.visible=(rOnFoot&&dCap<220)||showSeatedBoatCap;
  if(showSeatedBoatCap){
   /* Show the real high-poly remote Captain GLB seated at the helm (boat stays empty when friend is ashore!) */
   const bw=rig.boneWrap;
   if(rig.acts)for(const k in rig.acts)rig.acts[k].setEffectiveWeight(0);
   if(rig.bikeRig)rig.bikeRig.root.visible=false;
   if(rig.drinkAnchor)rig.drinkAnchor.visible=false;
   rig.sipAnim=0;rig.trkInit=false;rig.fpInit=false;
   rig.cap.position.copy(rig.boat.position);
   rig.cap.quaternion.copy(rig.boat.quaternion);
   const rSeat=(rDef.crew&&rDef.crew[0])||{x:-.46,y:0,z:0};
   rig.glbHolder.position.set(rSeat.x,rSeat.y,rSeat.z);
   rig.glb.position.copy(men[0].seatedRawPos);
   rig.glb.rotation.set(0,0,0);
   bw.standBones.forEach((bn,i)=>bn.quaternion.copy(men[0].seatedQuats[i]));
  }else if(rig.cap.visible){
   rig.cap.position.set(q.px,q.py,q.pz);
   rig.cap.rotation.set(0,q.pyaw,0);
   const isBike=(q.flags&FLAG_BIKE)!==0,isSwim=(q.flags&FLAG_SWIM)!==0,isRest=(q.flags&FLAG_REST)!==0,isAir=(q.flags&FLAG_AIR)!==0,sp=q.pspd;
   const rIsl=dCap<90?findRemoteIsle(q.px,q.pz):null;
   /* Emit real tire tracks, 3D sand furrows & walking/running footprints for remote friends! */
   if(rIsl&&!isAir&&!isSwim&&!isRest){
    const rfx=sin(q.pyaw),rfz=cos(q.pyaw);
    if(isBike){
     rig.fpInit=false;
     const rDef=BIKE_DEFS[clamp(rig.colorIdx|0,0,BIKE_DEFS.length-1)];
     const rwX=q.px+rfx*BIKE_GEO.REAR_Z,rwZ=q.pz+rfz*BIKE_GEO.REAR_Z;
     const fwX=q.px+rfx*BIKE_GEO.FRONT_Z,fwZ=q.pz+rfz*BIKE_GEO.FRONT_Z;
     if(!rig.trkInit){rig.rTrkX=rwX;rig.rTrkZ=rwZ;rig.fTrkX=fwX;rig.fTrkZ=fwZ;rig.trkInit=true;}
     else{
      [rig.rTrkX,rig.rTrkZ]=stampRemoteBikeWheel(rIsl,rwX,rwZ,rig.rTrkX,rig.rTrkZ,true,sp,rfx,rfz,rDef);
      [rig.fTrkX,rig.fTrkZ]=stampRemoteBikeWheel(rIsl,fwX,fwZ,rig.fTrkX,rig.fTrkZ,false,sp,rfx,rfz,rDef);
     }
    }else{
     rig.trkInit=false;
     if(!rig.fpInit){rig.fpX=q.px;rig.fpZ=q.pz;rig.fpInit=true;}
     else{
      const stepD=hypot(q.px-rig.fpX,q.pz-rig.fpZ);
      if(stepD>4.0){rig.fpX=q.px;rig.fpZ=q.pz;}
      else if(stepD>=(sp>3.9?.68:.56)){
       rig.fpSide=-rig.fpSide;
       const lat=rig.fpSide*.13,fxF=q.px+cos(q.pyaw)*lat,fzF=q.pz-sin(q.pyaw)*lat;
       const wdF=max(0,wave(fxF,fzF)-footGround(rIsl,fxF,fzF));
       const stF=footSurfType(rIsl,fxF,fzF,wdF);
       if(stF==='sand'||stF==='wetSand'){
        const pressA=sp>3.9?1.25:1.0;
        stampFootprint(rIsl,fxF,fzF,q.pyaw,rig.fpSide,pressA,1.0);
        press(fxF,fzF,q.pyaw,.24,.30,stF==='wetSand'?.016*pressA:.030*pressA,false);
        if(stF==='sand'&&sp>3.5&&typeof sandGrain==='function'){
         const syF=sandSurfaceY(rIsl,fxF,fzF);
         for(let k=0;k<3;k++)sandGrain(fxF+(random()-.5)*.08,syF+.03,fzF+(random()-.5)*.08,-rfx*(1+random())+(random()-.5)*.5,.4+random()*.5,-rfz*(1+random())+(random()-.5)*.5,syF-.02,.020+random()*.014);
        }
       }else if(stF==='water'&&wdF>.05&&typeof addWaterRipple==='function'){
        addWaterRipple(fxF,fzF,.42+min(.3,sp*.05));
       }
       rig.fpX=q.px;rig.fpZ=q.pz;
      }
     }
    }
   }else{rig.trkInit=false;rig.fpInit=false;}
   if(rig.isGLB){
    rig.bikeRig.root.visible=isBike;
    const bp=remoteCapTpl.basePos;
    if(isRest&&rig.boneWrap&&rig.boneWrap.standBones.length===rig.boneWrap.standQuats.length){
     const bw=rig.boneWrap,b=bw.bones;
     if(rig.acts)for(const k in rig.acts)rig.acts[k].setEffectiveWeight(0);
     if(bw.tHipsRestLocal&&b.hips)b.hips.position.copy(bw.tHipsRestLocal);
     rig.glb.position.copy(bp);rig.glb.rotation.set(0,0,0);
     bw.standBones.forEach((bn,i)=>bn.quaternion.copy(bw.standQuats[i]));
     const br=sin(time*1.55+rig.colorIdx)*.017;
     _wbRot(bw,b.hips,-.74,0,0);
     if(b.sp0&&b.sp1&&b.sp2){_wbRot(bw,b.sp0,(-.18+br)*.28,0,0);_wbRot(bw,b.sp1,(-.18+br)*.34,0,0);_wbRot(bw,b.sp2,(-.18+br)*.38,0,0);}
     else if(b.sp)_wbRot(bw,b.sp,-.18+br,0,0);
     if(b.neck)_wbRot(bw,b.neck,.35,0,0);
     if(b.hd)_wbRot(bw,b.hd,.35,sin(time*.36+rig.colorIdx)*.16,0);
     _wbRot(bw,b.upL,-1.04+.08,0,.05);_wbRot(bw,b.upR,-1.04-.12,0,-.05);
     _wbRot(bw,b.loL,.21,0,0);_wbRot(bw,b.loR,.75,0,0);
     _wbRot(bw,b.ftL,.45,0,0);_wbRot(bw,b.ftR,.45,0,0);
     rig.glbHolder.position.set(0,0,0);rig.cap.updateMatrixWorld(true);
     if(b.upL&&b.upR){
      const h=b.upL.getWorldPosition(V3(0,0,0)).add(b.upR.getWorldPosition(V3(0,0,0))).multiplyScalar(.5);
      rig.cap.worldToLocal(h);
      rig.glbHolder.position.set(-h.x,.52-h.y,-.14-h.z);
      rig.cap.updateMatrixWorld(true);
     }
     _armRest(bw,'left',1,rig.cap,q.pyaw);
     if(!q.drink)_armRest(bw,'right',1,rig.cap,q.pyaw);
    }else if(isBike&&rig.boneWrap&&rig.boneWrap.standBones.length===rig.boneWrap.standQuats.length){
     /* Real seated + pedaling cyclist biomechanics with IK locked onto saddle, spinning pedals & grips! */
     const bw=rig.boneWrap,b=bw.bones,bDef=BIKE_DEFS[clamp(rig.colorIdx|0,0,BIKE_DEFS.length-1)];
     const rfx=sin(q.pyaw),rfz=cos(q.pyaw);
     let tgtPitch=0;
     if(rIsl&&!isAir){
      const hF=footGround(rIsl,q.px+rfx*BIKE_GEO.FRONT_Z,q.pz+rfz*BIKE_GEO.FRONT_Z);
      const hR=footGround(rIsl,q.px+rfx*BIKE_GEO.REAR_Z,q.pz+rfz*BIKE_GEO.REAR_Z);
      if(abs(hF-hR)<=.60)tgtPitch=-clamp((hF-hR)/BIKE_GEO.WB,-.38,.38);
     }
     rig.bPitch+=(tgtPitch-rig.bPitch)*min(1,dt*10);
     rig.wheelRot+=(sp*dt)/BIKE_GEO.WHEEL_R;
     if(sp>.2)rig.crankAng=(rig.crankAng+max(2.4,sp*1.32)*dt)%(PI*2);
     rig.bikeRig.root.rotation.set(rig.bPitch,0,0);
     if(rig.bikeRig.rearWheel)rig.bikeRig.rearWheel.rotation.x=rig.wheelRot;
     if(rig.bikeRig.frontWheel)rig.bikeRig.frontWheel.rotation.x=rig.wheelRot;
     if(rig.bikeRig.crankGrp)rig.bikeRig.crankGrp.rotation.x=rig.crankAng;
     if(rig.bikeRig.pedalL)rig.bikeRig.pedalL.rotation.x=-rig.crankAng;
     if(rig.bikeRig.pedalR)rig.bikeRig.pedalR.rotation.x=-rig.crankAng;

     if(rig.acts)for(const k in rig.acts)rig.acts[k].setEffectiveWeight(0);
     if(bw.tHipsRestLocal&&b.hips)b.hips.position.copy(bw.tHipsRestLocal);
     rig.glb.position.copy(bp);rig.glb.rotation.set(0,0,0);
     bw.standBones.forEach((bn,i)=>bn.quaternion.copy(bw.standQuats[i]));

     const isSpr=(q.flags&FLAG_SPRINT)!==0;
     const torsoFwd=(bDef.leanStyle||.24)+(isSpr?.10:0);
     const hipRock=sp>.25?sin(rig.crankAng)*.04:0;
     _wbRot(bw,b.hips,torsoFwd*.45,0,hipRock);
     if(b.sp0&&b.sp1&&b.sp2){_wbRot(bw,b.sp0,torsoFwd*.28,0,-hipRock*.4);_wbRot(bw,b.sp1,torsoFwd*.34,0,-hipRock*.4);_wbRot(bw,b.sp2,torsoFwd*.38,0,-hipRock*.3);}
     else if(b.sp)_wbRot(bw,b.sp,torsoFwd,0,-hipRock*.7);
     if(b.neck)_wbRot(bw,b.neck,-torsoFwd*.55,0,0);
     if(b.hd)_wbRot(bw,b.hd,-torsoFwd*.45,0,0);

     rig.glbHolder.position.set(0,0,0);rig.cap.updateMatrixWorld(true);
     if(b.upL&&b.upR){
      const hipMid=b.upL.getWorldPosition(_rmtTmp).add(b.upR.getWorldPosition(V3(0,0,0))).multiplyScalar(.5);
      rig.cap.worldToLocal(hipMid);
      rig.glbHolder.position.set(-hipMid.x,(BIKE_GEO.SADDLE_Y+.038)-hipMid.y,(BIKE_GEO.SADDLE_Z-.025)-hipMid.z);
      rig.cap.updateMatrixWorld(true);
     }
     _rmtFwd.set(0,0,1).applyQuaternion(rig.bikeRig.root.getWorldQuaternion(_tq)).normalize();
     _rmtLeft.set(1,0,0).applyQuaternion(_tq).normalize();
     _rmtUp.set(0,1,0).applyQuaternion(_tq).normalize();
     const pedRW=rig.bikeRig.pedalR.getWorldPosition(V3(0,0,0)).addScaledVector(_rmtUp,(bw.soleH||.105)-.025);
     const pedLW=rig.bikeRig.pedalL.getWorldPosition(V3(0,0,0)).addScaledVector(_rmtUp,(bw.soleH||.105)-.025);
     _rmtKneeR.copy(_rmtFwd).addScaledVector(_rmtLeft,-.14).addScaledVector(_rmtUp,.15).normalize();
     _rmtKneeL.copy(_rmtFwd).addScaledVector(_rmtLeft,.18).addScaledVector(_rmtUp,.15).normalize();
     _ikLeg(bw,'right',pedRW,_rmtKneeR,_rmtFwd,sin(rig.crankAng)*.14,rig.cap);
     _ikLeg(bw,'left',pedLW,_rmtKneeL,_rmtFwd,sin(rig.crankAng+PI)*.14,rig.cap);

     const gLW=rig.bikeRig.gripL.getWorldPosition(V3(0,0,0));
     const gRW=rig.bikeRig.gripR.getWorldPosition(V3(0,0,0));
     _rmtPalm.copy(_rmtUp).negate().addScaledVector(_rmtFwd,.22).normalize();
     _rmtElbL.copy(_rmtLeft).multiplyScalar(.45).addScaledVector(_rmtUp,-.75).addScaledVector(_rmtFwd,-.45);
     _rmtElbR.copy(_rmtLeft).multiplyScalar(-.45).addScaledVector(_rmtUp,-.75).addScaledVector(_rmtFwd,-.45);
     _reach(bw,'left',gLW,_rmtElbL,_rmtFwd,_rmtPalm,.65,rig.cap);
     _reach(bw,'right',gRW,_rmtElbR,_rmtFwd,_rmtPalm,.65,rig.cap);
    }else{
     if(rig.glbHolder)rig.glbHolder.position.set(0,0,0);
     if(isBike){
      rig.wheelRot+=(sp*dt)/BIKE_GEO.WHEEL_R;
      if(rig.bikeRig.rearWheel)rig.bikeRig.rearWheel.rotation.x=rig.wheelRot;
      if(rig.bikeRig.frontWheel)rig.bikeRig.frontWheel.rotation.x=rig.wheelRot;
      if(rig.bikeRig.crankGrp)rig.bikeRig.crankGrp.rotation.x=rig.wheelRot*.45;
      rig.glb.position.set(bp.x,bp.y+.01,bp.z-.24);
      rig.glb.rotation.set(.24,0,0);
     }else if(isSwim){
      rig.glb.position.set(bp.x,bp.y-.18+sin(time*2.6)*.05,bp.z);
      rig.glb.rotation.set(sp>.4?1.05:.25,0,0);
     }else{
      rig.glb.position.copy(bp);
      rig.glb.rotation.set(0,0,0);
     }
     if(rig.mixer&&rig.acts){
      const kMix=min(1,dt*8);
      const tRun=(isSwim&&sp>.35)||(!isBike&&sp>3.9)?1:0;
      const tWalk=!tRun&&!isBike&&sp>.35?1:0;
      const tIdle=!tWalk&&!tRun?1:0;
      rig.wIdle+=(tIdle-rig.wIdle)*kMix;
      rig.wWalk+=(tWalk-rig.wWalk)*kMix;
      rig.wRun+=(tRun-rig.wRun)*kMix;
      if(rig.acts.idle)rig.acts.idle.setEffectiveWeight(rig.wIdle);
      if(rig.acts.walk){rig.acts.walk.setEffectiveWeight(rig.wWalk);rig.acts.walk.timeScale=clamp(sp/1.65,.65,1.45);}
      if(rig.acts.run){rig.acts.run.setEffectiveWeight(rig.wRun);rig.acts.run.timeScale=isSwim?.85:clamp(sp/4.8,.78,1.38);}
      rig.mixer.update(dt);
     }
    }
   }else if(rig.fallbackG){
    if(isSwim){
     rig.armL.rotation.x=-1.1+sin(time*4.2)*.55;rig.armR.rotation.x=-1.1-sin(time*4.2)*.55;
     rig.legL.rotation.x=sin(time*6.2)*.4;rig.legR.rotation.x=-sin(time*6.2)*.4;
    }else{
     rig.phase=(rig.phase+dt*clamp(sp*2.1,0,11))%(PI*2);
     const sw=sp>.25?min(1,sp/4.5)*.58:0;
     rig.legL.rotation.x=sin(rig.phase)*sw;rig.legR.rotation.x=-sin(rig.phase)*sw;
     rig.armL.rotation.x=-sin(rig.phase)*sw*.85;rig.armR.rotation.x=sin(rig.phase)*sw*.85;
    }
   }
   /* Sync remote friend's held 3D café drink & sipping pose (standing, walking & beach lounging!) */
   if(rig.drinkAnchor){
    const dIdx=q.drink|0;
    const showDrink=dIdx>0&&dIdx<=CAFE_DRINKS.length&&!isBike&&!isSwim&&rig.isGLB&&rig.boneWrap&&rig.boneWrap.bones.handR&&rig.boneWrap.bones.armR;
    if(showDrink){
     const dDef=CAFE_DRINKS[dIdx-1];
     if(rig.drinkId!==dIdx){
      rig.drinkAnchor.clear();
      rig.drinkAnchor.add(loungeKit.createDrinkMesh(dDef.id));
      rig.drinkId=dIdx;
     }
     rig.sipAnim+=((q.sipping?1:0)-rig.sipAnim)*min(1,dt*7);
     _drinkSipPose(rig.boneWrap,dDef,rig.drinkAnchor,rig.cap,q.pyaw,isRest?1:0,rig.sipAnim,_rmtMouth);
     rig.drinkAnchor.visible=true;
    }else{
     rig.drinkAnchor.visible=false;
     rig.sipAnim=0;
    }
   }
  }else if(rig.drinkAnchor){rig.drinkAnchor.visible=false;rig.sipAnim=0;}
  const rRest=(q.flags&FLAG_REST)!==0;
  const tx=rOnFoot?q.px:q.bx,ty=(rOnFoot?q.py+(rRest?1.48:2.08):g.y+2.35),tz=rOnFoot?q.pz:q.bz;
  const td=hypot(tx-refX,tz-refZ);
  rig.tag.visible=td<320;
  if(rig.tag.visible){
   rig.tag.position.set(tx,ty,tz);
   const sc=clamp(.32+td*.014,.32,1.65);rig.tag.scale.set(2.35*sc,.44*sc,1);
  }
 }
 if(MP.on){stepRaceDirector(dt);checkRaceStatus();}}
function savedMpName(){try{return localStorage.getItem('ow-mp-name')||'';}catch(e){return'';}}
function saveMpName(v){try{localStorage.setItem('ow-mp-name',String(v||'').slice(0,14));}catch(e){}}
if($('mpn'))$('mpn').value=savedMpName();
async function enterMp(code,host){
 const name=($('mpn')&&$('mpn').value.trim())||(host?'Host':'Sailor');
 saveMpName(name);
 const ok=await mpNet.join(code,host,name,{todMode,autoT,waveStr,windStr});
 if(ok){MP.code=code;MP.host=host;MP.go=0;showMp();}
 else showMp();}
function parseRoomInput(raw){
 const s=String(raw||'').trim();
 const m=s.match(/[?&]room=([A-Za-z0-9]{5})/i);
 if(m)return m[1].toUpperCase();
 const c=s.toUpperCase().replace(/[^A-Z0-9]/g,'');
 return c.length===5?c:'';}
$('mpb').onclick=()=>{start();$('mpp').hidden=!$('mpp').hidden;};
$('mpc').onclick=()=>{const c=makeRoomCode();enterMp(c,true);};
$('mpk').onclick=()=>{const c=parseRoomInput($('mpi').value);if(c){$('mpi').value=c;enterMp(c,false);}else say('Enter the 5-character code or invite link.');};
$('mpi').onkeydown=e=>{if(e.key==='Enter')$('mpk').click();};
if($('mpn'))$('mpn').onchange=e=>{saveMpName(e.target.value);mpNet.setName(e.target.value);};
if($('mpcopy'))$('mpcopy').onclick=()=>{
 const url=`${location.origin}${location.pathname}?room=${mpNet.getCode()}`;
 if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(url).then(()=>toast(`Invite link copied · Room ${mpNet.getCode()}`)).catch(()=>toast(`Room code: ${mpNet.getCode()}`));
 else toast(`Room code: ${mpNet.getCode()}`);};
$('mpx').onclick=()=>{mpNet.leave();endRace(true);Object.assign(MP,{host:false,code:''});showMp();};
function hostLaunchRace(lv=mpSelLevel,mode=mpSelMode){
 if(!mpNet.isHost()||mpNet.getSummary().length<2)return;
 mpSelLevel=clamp(lv|0,0,RACE_LEVELS.length-1);
 mpSelMode=RACE_MODES[mode]?mode:'sprint';
 const seq=(MP.seq+1)|0,go=Date.now()+4500;
 mpNet.startRace(go,mpSelLevel,seq,mpSelMode);race(go,mpSelLevel,seq,mpSelMode);}
function userEndRace(){
 if(mpNet.isHost()){mpNet.endRace('host');endRace(true,'Race ended — free-roam');}
 else endRace(true,'Left race — free-roam');}
$('mps').onclick=()=>hostLaunchRace(mpSelLevel,mpSelMode);
if($('mpe'))$('mpe').onclick=userEndRace;
if($('race_end'))$('race_end').onclick=userEndRace;
if($('rr_again'))$('rr_again').onclick=()=>hostLaunchRace(MP.level,MP.mode);
if($('rr_next'))$('rr_next').onclick=()=>hostLaunchRace((MP.level+1)%RACE_LEVELS.length,MP.mode);
if($('rr_close'))$('rr_close').onclick=userEndRace;
if($('mplv'))$('mplv').addEventListener('click',e=>{const b=e.target.closest('button[data-lv]');if(!b)return;mpSelLevel=clamp(+b.dataset.lv|0,0,RACE_LEVELS.length-1);syncMpRaceButtons();b.blur();});
if($('mpmode'))$('mpmode').addEventListener('click',e=>{const b=e.target.closest('button[data-mode]');if(!b)return;mpSelMode=b.dataset.mode;syncMpRaceButtons();b.blur();});
$('mp').addEventListener('click',e=>{if(e.target.tagName==='BUTTON')e.target.blur();});
try{const rm=new URLSearchParams(location.search).get('room');if(rm&&/^[A-Za-z0-9]{5}$/.test(rm)&&$('mpi')&&$('mpp')){$('mpi').value=rm.toUpperCase();$('mpp').hidden=false;say('Click Join to enter room '+rm.toUpperCase());}}catch(_){}

/* main loop */
const trail=[],look=V3(0,0,0),fp=fg.attributes.position;
let last=performance.now(),physAcc=0;
const _eu=new T.Euler(),_tq=new T.Quaternion();
/* ===== real sand: soft-round grains, keel furrow, crisp normal-mapped footprints, shallow water ripples/collars/droplets ===== */
const NG=3600,gP=new Float32Array(NG*3).fill(-99),gSz=new Float32Array(NG).fill(.018),gA=new Float32Array(NG),gD=Array.from({length:NG},()=>({v:V3(0,0,0),l:0,m:1,g:0})),gG=new T.BufferGeometry();
gG.setAttribute('position',new T.BufferAttribute(gP,3));
gG.setAttribute('s',new T.BufferAttribute(gSz,1));
gG.setAttribute('a',new T.BufferAttribute(gA,1));
const gCol=new Float32Array(NG*3);
for(let i=0;i<NG;i++){
 const h=['#f0d8a4','#dfc086','#c7a065','#b38b52','#f7e5be','#9e7a48'][i%6];
 const k=lin(h).multiplyScalar(.82+random()*.36);gCol.set([k.r,k.g,k.b],i*3);}
gG.setAttribute('color',new T.BufferAttribute(gCol,3));
const gM=new T.ShaderMaterial({
 uniforms:{H:{value:600},uLit:{value:1},uSunC:{value:new T.Color(1,1,1)}},
 transparent:true,depthWrite:false,
 vertexShader:`attribute float s,a;attribute vec3 color;uniform float H;varying float vA;varying vec3 vC;
 void main(){vA=a;vC=color;vec4 m=modelViewMatrix*vec4(position,1.);gl_PointSize=clamp(s*H/max(-m.z,.2),1.5,14.);gl_Position=projectionMatrix*m;}`,
 fragmentShader:`uniform float uLit;uniform vec3 uSunC;varying float vA;varying vec3 vC;
 void main(){vec2 p=gl_PointCoord-.5;float r=length(p);if(r>.5)discard;
 float body=1.-smoothstep(.24,.5,r);
 float gl=exp(-dot(p-vec2(-.13,-.15),p-vec2(-.13,-.15))*28.)*.45;
 vec3 col=vC*(.62+.42*uLit)+uSunC*gl*uLit;
 gl_FragColor=vec4(col,vA*body);}`
});
const gPts=new T.Points(gG,gM);gPts.renderOrder=4;gPts.frustumCulled=false;scene.add(gPts);
let gi=0,trkX=0,trkZ=0,ftX=0,ftZ=0,ftSide=1,plow=0,sandList=0,listSide=1,sandG=null,lastX=0,lastZ=0;
function sandGrain(x,y,z,vx,vy,vz,floor,size=.030){
 const i=gi++%NG,d=gD[i];gP.set([x,y,z],i*3);d.v.set(vx,vy,vz);d.l=d.m=.90+random()*1.25;d.g=floor;gSz[i]=size*(.65+random()*.75);gA[i]=1;}

/* === HIGH-DEFINITION SPARKLING WATER DROPLET & SPLASH BEAD POOL (MATCHING REF PHOTO 2) === */
const ND=950,drP=new Float32Array(ND*3).fill(-99),drA=new Float32Array(ND),drS=new Float32Array(ND),drK=new Float32Array(ND);
const drD=Array.from({length:ND},()=>({v:V3(0,0,0),l:0,m:1,rip:false})),drGeo=new T.BufferGeometry();
drGeo.setAttribute('position',new T.BufferAttribute(drP,3));
drGeo.setAttribute('a',new T.BufferAttribute(drA,1));
drGeo.setAttribute('s',new T.BufferAttribute(drS,1));
drGeo.setAttribute('k',new T.BufferAttribute(drK,1));
const dropMat=new T.ShaderMaterial({
 uniforms:{H:{value:600},uSunC:{value:new T.Color(1,1,1)},uHor:{value:new T.Color(.7,.85,.95)},uNt:{value:0}},
 transparent:true,depthWrite:false,
 vertexShader:`attribute float a,s,k;uniform float H;varying float vA,vK;
 void main(){vA=a;vK=k;vec4 m=modelViewMatrix*vec4(position,1.);gl_PointSize=clamp(s*H/max(-m.z,.25),1.5,10.5);gl_Position=projectionMatrix*m;}`,
 fragmentShader:`uniform vec3 uSunC,uHor;uniform float uNt;varying float vA,vK;
 void main(){vec2 p=gl_PointCoord-.5;float r=length(p);if(r>.5)discard;
 if(vK<.5){
  /* glassy translucent water bead with bright specular highlight & refractive rim */
  float rim=smoothstep(.20,.46,r)*(1.-smoothstep(.46,.5,r));
  float core=1.-smoothstep(0.,.48,r);
  float spec=exp(-dot(p-vec2(-.15,-.16),p-vec2(-.15,-.16))*36.);
  vec3 c=mix(uHor*.85,vec3(.96,.99,1.),.48+rim*.42)+uSunC*spec*(1.4-uNt*.7);
  float al=vA*(core*.42+rim*.65+spec*.9);
  gl_FragColor=vec4(c,clamp(al,0.,1.));
 }else{
  /* delicate lacy splash sheet micro-foam */
  float n=fract(sin(dot(gl_PointCoord*9.+vA*13.,vec2(12.9,78.2)))*43758.5);
  float soft=(1.-smoothstep(.08,.5,r));
  vec3 c=mix(uHor*.9,vec3(1.),.68)+uSunC*.22*(1.-uNt*.7);
  gl_FragColor=vec4(c,vA*soft*soft*(.45+.55*n));}}`
});
const dropPts=new T.Points(drGeo,dropMat);dropPts.renderOrder=4;dropPts.frustumCulled=false;scene.add(dropPts);
let drI=0;
function waterDrop(x,y,z,vx,vy,vz,life=.48,size=.042,kind=0,spawnRip=false){
 const i=drI++%ND,d=drD[i];drP.set([x,y,z],i*3);d.v.set(vx,vy,vz);d.l=d.m=life;drS[i]=size;drK[i]=kind;drA[i]=1;d.rip=spawnRip;}

/* === CONCENTRIC EXPANDING WATER RIPPLE POOL (DRIVES GPU SHADER wr[16]) === */
const WR_MAX=16,wrList=Array.from({length:WR_MAX},()=>({x:1e6,z:1e6,age:99,str:0}));
let wrPtr=0;
function addWaterRipple(x,z,str=.85){
 /* merge very close brand-new ripples so we never starve the 16-slot pool */
 for(let i=0;i<WR_MAX;i++){const r=wrList[i];if(r.age<.11&&hypot(r.x-x,r.z-z)<.28){r.str=max(r.str,str);r.x=(r.x+x)*.5;r.z=(r.z+z)*.5;return;}}
 const r=wrList[wrPtr++%WR_MAX];r.x=x;r.z=z;r.age=0;r.str=clamp(str,.15,1.6);}

/* === 3D LACY ANKLE MENISCUS & WATER-ENTRY COLLAR RINGS (MATCHING REF PHOTO 3) === */
const ankleCollarGeo=new T.PlaneGeometry(1.12,1.12);ankleCollarGeo.rotateX(-PI/2);
/* Soft grounded contact AO shadow discs under both shoes (eliminates pasted/floating look!) */
const footShadowGeo=new T.PlaneGeometry(.34,.44);footShadowGeo.rotateX(-PI/2);
const footShadows=Array.from({length:4},()=>{
 const m=new T.ShaderMaterial({
  uniforms:{uOp:{value:0}},transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3,
  vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'uniform float uOp;varying vec2 vUv;void main(){vec2 q=(vUv-.5)*2.;float r2=dot(q,q);if(r2>1.)discard;float a=pow(1.-r2,1.9)*uOp;gl_FragColor=vec4(.05,.04,.03,a);}'
 });
 const mesh=new T.Mesh(footShadowGeo,m);mesh.visible=false;mesh.renderOrder=1;scene.add(mesh);return mesh;});
/* Exact JS mirror of GLSL swashReaches() so shoes react to the EXACT scalloped waves washing up the beach! */
function swashAt(o,x,z){
 const dx=x-o.x,dz=z-o.z,a=atan2(dz,dx),er=edge(o,a),sh=hypot(dx,dz)-er;
 if(sh>3.5||sh<-5.5)return{active:false,depth:0,surfY:0,flow:0};
 const al=a*o.r,amp=clamp(.45+.55*waveStr,.28,1.35);
 const lb1=.74*sin(al*.56+.4)+.44*sin(al*1.26-1.3)+.22*sin(al*2.62+.8);
 const ph1=time*.82+al*.055,run1=pow(.5+.5*sin(ph1),.70);
 const r1=(.35-3.45*run1*amp)-lb1*(.42+.58*run1);
 const d1=sh-r1;
 if(d1<0)return{active:false,depth:0,surfY:0,flow:0};
 const by=max(0,-sh/max(40,er)*7.70833),sandH=by+.12*clamp((by-.02)*6,0,1);
 const depth=clamp(.035+d1*.065,.03,.28);
 const flow=abs(cos(ph1))*1.35*amp;
 return{active:true,depth,surfY:sandH+.028,flow};}
const ankleCollars=Array.from({length:4},()=>{
 const mat=new T.ShaderMaterial({
  uniforms:{uT:{value:0},uSpd:{value:0},uDepth:{value:0},uSunC:{value:new T.Color(1,1,1)},uHor:{value:new T.Color(.7,.85,.95)},uNt:{value:0},uPulse:{value:0}},
  transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,
  vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`uniform float uT,uSpd,uDepth,uNt,uPulse;uniform vec3 uSunC,uHor;varying vec2 vUv;
  float hh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+1.),f.x),f.y);}
  void main(){
   vec2 q=(vUv-.5)*2.;float r=length(q);if(r>1.)discard;
   float n1=vn(q*9.+vec2(uT*1.6,-uT*1.1));
   float n2=vn(q*22.-vec2(uT*2.2,uT*1.4));
   float lace=n1*.62+n2*.38;
   float dFade=clamp(uDepth*4.5,0.,1.);
   /* tight bubbly white meniscus hugging the instep & ankle waterline */
   float collarR=.20+.035*sin(atan(q.y,q.x)*4.+uT*5.)*clamp(uSpd,0.,1.);
   float collar=exp(-pow((r-collarR)/.105,2.))*smoothstep(.26,.72,lace+.20)*(.65+.48*clamp(uSpd,0.,1.2));
   /* tiny sparkling foam beads right at inner cuff */
   float beads=smoothstep(.62,.80,n2)*exp(-pow((r-collarR-.035)/.11,2.))*.95;
   /* crisp expanding outer ripple crest ring on foot entry/lift */
   float rRing=.25+uPulse*.72;
   float waveRing=exp(-pow((r-rRing)/.042,2.))*(1.-uPulse)*.78*(.55+.45*n1);
   float outerCap=exp(-pow((r-.48-.10*sin(uT*3.))/.14,2.))*clamp(uSpd*.45,0.,.45)*smoothstep(.35,.78,n1);
   float al=clamp((collar+beads*.85+waveRing+outerCap)*dFade,0.,1.);
   if(al<.02)discard;
   vec3 col=mix(uHor*.85,vec3(.98,.99,1.),.72+.22*beads)+uSunC*.16*(1.-uNt*.7);
   gl_FragColor=vec4(col*(1.-uNt*.35),al*.86);}`
 });
 const mesh=new T.Mesh(ankleCollarGeo,mat);mesh.visible=false;mesh.renderOrder=3;scene.add(mesh);return mesh;});

/* === PRE-BAKED ANATOMICAL NORMAL-MAPPED SAND FOOTPRINT DECALS === */
const FP_MAX=320;
const fpGeo=new T.PlaneGeometry(.34,.50);fpGeo.rotateX(-PI/2);fpGeo.rotateY(PI);
/* After rotateX(-PI/2) + rotateY(PI): normal is strictly (0,+1,0) CCW front-facing,
   toes (uv.y=1) point toward local +Z (forward), and local +X maps to uv.x=0 (we mirror in shader!). */
const fpFadeArr=new Float32Array(FP_MAX),fpWetArr=new Float32Array(FP_MAX),fpSideArr=new Float32Array(FP_MAX).fill(1),fpPressArr=new Float32Array(FP_MAX).fill(1);
fpGeo.setAttribute('aFade',new T.InstancedBufferAttribute(fpFadeArr,1));
fpGeo.setAttribute('aWet',new T.InstancedBufferAttribute(fpWetArr,1));
fpGeo.setAttribute('aSide',new T.InstancedBufferAttribute(fpSideArr,1));
fpGeo.setAttribute('aPress',new T.InstancedBufferAttribute(fpPressArr,1));
const fpMat=new T.ShaderMaterial({
 uniforms:{uNorm:{value:fpMaps.nTex},uMask:{value:fpMaps.mTex},uSun:{value:U.sun.value},uSunC:{value:U.sunC.value},uHor:{value:U.hor.value},uZen:{value:U.zen.value},uNt:{value:U.night.value}},
 transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4,
 vertexShader:`attribute float aFade,aWet,aSide,aPress;
 varying vec2 vUv;varying vec3 vT,vB,vN;varying float vFade,vWet,vSide,vPress;
 void main(){
  vUv=uv;vFade=aFade;vWet=aWet;vSide=aSide;vPress=aPress;
  mat3 m3=mat3(instanceMatrix);
  vT=normalize(m3*vec3(1.,0.,0.));
  vB=normalize(m3*vec3(0.,0.,1.));
  vN=normalize(m3*vec3(0.,1.,0.));
  vec4 wp=instanceMatrix*vec4(position,1.);
  gl_Position=projectionMatrix*viewMatrix*wp;}`,
 fragmentShader:`uniform sampler2D uNorm,uMask;uniform vec3 uSun,uSunC,uHor,uZen;uniform float uNt;
 varying vec2 vUv;varying vec3 vT,vB,vN;varying float vFade,vWet,vSide,vPress;
 void main(){
  if(vFade<=.01)discard;
  /* mirror X cleanly for left vs right foot (accounting for rotateY(PI) on fpGeo) so big toe & medial arch face inward */
  vec2 uv=vec2(vSide>0.?1.-vUv.x:vUv.x,vUv.y);
  vec4 mk=texture2D(uMask,uv);
  float al=mk.a*vFade*clamp(.55+.45*vPress,0.,1.2);
  if(al<.03)discard;
  vec3 tn=texture2D(uNorm,uv).xyz*2.-1.;
  /* vT points along local +X (uv.x decreasing), vB points along local +Z (uv.y increasing) */
  tn.x*=(vSide>0.?1.:-1.);
  tn.xy*=clamp(1.30*vPress,.6,1.9);
  vec3 N=normalize(vT*tn.x+vB*tn.y+vN*tn.z);
  vec3 L=normalize(uSun);
  float NdL=max(dot(N,L),0.),flatNdL=max(dot(normalize(vN),L),0.);
  /* crisp self-shadow ratio inside deep cavity & sunlit highlight on heaped lip */
  float relief=clamp((NdL+.04)/(flatNdL+.14),0.22,1.68);
  vec3 baseDry=vec3(.78,.60,.36);
  vec3 baseWet=vec3(.34,.25,.15);
  vec3 sandCol=mix(baseDry,baseWet,vWet);
  float cav=mk.r,rim=mk.g,gr=mk.b;
  /* Crisp deep shadowed interior crater with cool sky-blue bounce + bright sunlit displaced outer sand collar (like ref photos 4 & 5!) */
  vec3 amb=mix(uHor,uZen,.42)*.48;
  vec3 skyShadow=mix(vec3(.68,.78,.94),uZen,.45);
  vec3 lit=sandCol*(amb+uSunC*(.32+.74*flatNdL))*relief;
  lit=mix(lit,lit*skyShadow*(1.-cav*.54*clamp(vPress,.6,1.35)),cav*.88);
  lit+=rim*uSunC*(.20+.24*max(dot(N,L),0.))*(1.-uNt*.7)*(1.-vWet*.42);
  /* granular micro-sand sparkle along ridge & rim */
  lit*=.90+.20*gr;
  /* glossy wet sheen pooling gently inside shoreline prints */
  float wetPool=vWet*cav;
  lit*=1.-wetPool*.22;
  vec3 V=normalize(vec3(0.,1.,.3));
  lit+=uSunC*pow(max(dot(N,normalize(L+V)),0.),28.)*wetPool*.45*(1.-uNt*.8);
  gl_FragColor=vec4(lit,clamp(al*(.85+cav*.15),0.,.96));}`
});
const fpMesh=new T.InstancedMesh(fpGeo,fpMat,FP_MAX);
fpMesh.frustumCulled=false;fpMesh.renderOrder=1;scene.add(fpMesh);
const fpData=Array.from({length:FP_MAX},()=>({x:0,y:-99,z:0,age:0,wet:0,life:Infinity}));
let fpPtr=0;
const _fpDum=new T.Object3D(),_fpUp=V3(0,1,0),_fpNrm=V3(0,1,0),_fpQ1=new T.Quaternion(),_fpQ2=new T.Quaternion();
{ _fpDum.scale.set(0,0,0);_fpDum.updateMatrix();for(let i=0;i<FP_MAX;i++)fpMesh.setMatrixAt(i,_fpDum.matrix); }
function stampFootprint(o,x,z,yaw,side,pressAmt=1,scale=1){
 if(!o)return;
 const y=footGround(o,x,z),wY=wave(x,z);
 if(wY-y>.12)return;
 const sType=footSurfType(o,x,z,max(0,wY-y));
 if(sType!=='sand'&&sType!=='wetSand')return;
 const wetF=clamp(1-(y-.12)/.62,0,1);
 /* estimate exact local terrain slope normal so decal hugs angled dunes with zero floating */
 const hE=footGround(o,x+.18,z),hW=footGround(o,x-.18,z),hN=footGround(o,x,z+.18),hS=footGround(o,x,z-.18);
 _fpNrm.set(hW-hE,.36,hS-hN).normalize();
 _fpQ1.setFromUnitVectors(_fpUp,_fpNrm);
 /* natural slight toe-out splay (±7.5 deg) matching human walking stance! */
 const toeOut=(side>0?-.13:.13);
 _fpQ2.setFromAxisAngle(_fpUp,yaw+toeOut);
 const i=fpPtr++%FP_MAX;
 const syF=sandSurfaceY(o,x,z);
 _fpDum.position.set(x,syF+.016,z);
 _fpDum.quaternion.copy(_fpQ1).multiply(_fpQ2);
 _fpDum.scale.set(scale*(.96+random()*.08),1,scale*(.96+random()*.08));
 _fpDum.updateMatrix();
 fpMesh.setMatrixAt(i,_fpDum.matrix);
 fpMesh.instanceMatrix.needsUpdate=true;
 fpFadeArr[i]=1;fpWetArr[i]=wetF;fpSideArr[i]=side;fpPressArr[i]=clamp(pressAmt,.55,1.45);
 fpGeo.attributes.aFade.needsUpdate=fpGeo.attributes.aWet.needsUpdate=fpGeo.attributes.aSide.needsUpdate=fpGeo.attributes.aPress.needsUpdate=true;
 fpData[i].x=x;fpData[i].y=y;fpData[i].z=z;fpData[i].age=0;fpData[i].wet=wetF;
 /* Footprints fade ONLY when live ocean swash waves actually wash over them — dry sand lasts forever! */
 fpData[i].life=Infinity;}

/* === REAL BONE-DRIVEN FOOT CONTACT TRACKER (CAPTAIN & PASSENGER) === */
const _envTmp=V3(0,0,0),_envTmp2=V3(0,0,0);
const envFeet=[0,1].map(()=>({
 L:{x:0,y:0,z:0,prevX:0,prevZ:0,inited:false,wasDown:false,wasWet:false,lastPrintX:1e6,lastPrintZ:1e6,lastRipX:1e6,lastRipZ:1e6,pulse:1,cool:0},
 R:{x:0,y:0,z:0,prevX:0,prevZ:0,inited:false,wasDown:false,wasWet:false,lastPrintX:1e6,lastPrintZ:1e6,lastRipX:1e6,lastRipZ:1e6,pulse:1,cool:0}
}));
function resetEnvFoot(idx){
 const ef=envFeet[idx];
 for(const k of['L','R']){ef[k].inited=false;ef[k].wasDown=false;ef[k].wasWet=false;ef[k].pulse=1;ef[k].cool=0;}}
function spawnSandHeelFlick(x,y,z,yaw,speed,isLift){
 const fwX=sin(yaw),fwZ=cos(yaw),n=isLift?min(26,round(10+speed*2.4)):min(16,round(6+speed*1.5));
 for(let k=0;k<n;k++){
  const sp=(isLift?.65:.36)+random()*(isLift?.95:.62);
  const side=(random()-.5)*1.1;
  sandGrain(x+(random()-.5)*.14,y+.02,z+(random()-.5)*.14,
   -fwX*sp+cos(yaw)*side*(isLift?.65:.85),
   (isLift?.45:.24)+random()*(isLift?.95:.48),
   -fwZ*sp-sin(yaw)*side*(isLift?.65:.85),
   y-.025,.009+random()*.014);}}
function spawnWaterEntrySplash(x,wY,z,yaw,spd,isLift){
 const n=isLift?min(20,round(8+spd*2.2)):min(22,round(9+spd*2.4));
 const fwX=sin(yaw),fwZ=cos(yaw);
 addWaterRipple(x,z,isLift?(.48+min(.38,spd*.08)):(.65+min(.55,spd*.10)));
 for(let k=0;k<n;k++){
  const a=isLift?(yaw+PI+(random()-.5)*1.8):(random()*PI*2);
  const lat=(isLift?(0.55+random()*1.35+spd*.22):(0.75+random()*1.55+spd*.20));
  const up=(isLift?(1.15+random()*1.85+spd*.2):(1.05+random()*1.65+spd*.16));
  const ox=cos(a)*.07,oz=sin(a)*.07;
  waterDrop(x+ox,wY+.03,z+oz,sin(a)*lat+(isLift?fwX*-.2:0),up,cos(a)*lat+(isLift?fwZ*-.2:0),.32+random()*.32,.024+random()*.030,k%4===0?1:0,k<3);}}
function stepCharEnvInteract(idx,o,active,dt,isAir){
 const ef=envFeet[idx],m=men[idx],cBase=idx*2;
 if(!active||!o||!m){
  ankleCollars[cBase].visible=false;ankleCollars[cBase+1].visible=false;
  footShadows[cBase].visible=false;footShadows[cBase+1].visible=false;
  U.wf.value[cBase].set(1e6,1e6,0,0);U.wf.value[cBase+1].set(1e6,1e6,0,0);
  if(!active)resetEnvFoot(idx);
  return;}
 let anyWetFrame=false,maxWetTop=-99;
 const rootPos=idx===0?footPos:helper.pos;
 const rootYaw=idx===0?footYaw:helper.yaw;
 const rootObj=idx===0?walker:helperWalker;
 rootObj.updateMatrixWorld(true);
 const fwX=sin(rootYaw),fwZ=cos(rootYaw),lfX=cos(rootYaw),lfZ=-sin(rootYaw);
 const isGLBFoot=!!(m.isGLB&&m.bones&&m.bones.ftL&&m.bones.ftR);
 const soleH=m.soleH||.105;
 const scaleFoot=idx===1?.92:1.0;
 for(const[sIdx,sideKey,sideSign]of[[0,'L',-1],[1,'R',1]]){
  /* sideSign: -1 = LEFT foot (aSide=-1 mirrors arch inward), +1 = RIGHT foot */
  const st=ef[sideKey],slot=cBase+sIdx,colMesh=ankleCollars[slot];
  if(st.cool>0)st.cool-=dt;
  st.pulse=min(1,st.pulse+dt*1.55);
  let fx,fy,fz;
  if(isGLBFoot){
   const fB=sideKey==='L'?m.bones.ftL:m.bones.ftR;
   const tB=sideKey==='L'?m.bones.toeL:m.bones.toeR;
   fB.getWorldPosition(_envTmp);
   if(tB){tB.getWorldPosition(_envTmp2);fx=_envTmp.x*.55+_envTmp2.x*.45;fz=_envTmp.z*.55+_envTmp2.z*.45;fy=min(_envTmp.y-soleH,_envTmp2.y-(m.toeSoleH||.03));}
   else{fx=_envTmp.x;fz=_envTmp.z;fy=_envTmp.y-soleH;}
  }else{
   const ph=idx===0?walkPh:helper.walkPh,w=idx===0?walkW:helper.walkW;
   const pSide=sideKey==='L'?ph:ph+PI,latOff=(sideKey==='L'?.13:-.13);
   fx=rootPos.x+lfX*latOff+fwX*sin(pSide)*.26*w;
   fz=rootPos.z+lfZ*latOff+fwZ*sin(pSide)*.26*w;
   fy=rootPos.y+max(0,cos(pSide))*.12*w;}
  if(!st.inited){st.x=st.prevX=fx;st.y=fy;st.z=st.prevZ=fz;st.inited=true;}
  const hSpd=hypot(fx-st.prevX,fz-st.prevZ)/max(dt,1e-4);
  st.prevX=st.x;st.prevZ=st.z;st.x=fx;st.y=fy;st.z=fz;
  const fSup=idx===0?footSupport(o,fx,fz,rootPos.y,.40,0):{y:footGround(o,fx,fz),surf:footSurfType(o,fx,fz,0),onObject:false};
  const gY=fSup.y,wY=wave(fx,fz),wdBase=max(0,wY-gY);
  const swInfo=swashAt(o,fx,fz);
  const effWY=swInfo.active?max(wY,swInfo.surfY):wY;
  const wd=swInfo.active?max(wdBase,swInfo.depth):wdBase;
  const footClear=fy-gY,submerged=wd>.022&&fy<effWY+.08;
  const isDown=!isAir&&footClear<.088;
  const fsMesh=footShadows[slot];
  if(fsMesh){
   const shOp=isAir?0:clamp(1-max(0,footClear)/.20,0,1)*(.56-U.night.value*.28);
   fsMesh.visible=shOp>.02&&!submerged;
   if(fsMesh.visible){
    fsMesh.position.set(fx,(fSup.onObject?gY:max(gY,sandSurfaceY(o,fx,fz)))+.014,fz);
    fsMesh.rotation.set(0,rootYaw,0);
    fsMesh.material.uniforms.uOp.value=shOp;
   }
  }
  if(submerged){anyWetFrame=true;maxWetTop=max(maxWetTop,effWY+.055);}
  /* --- SAND FOOTPRINT & HEEL-LIFT SAND GRAINS --- */
  if(wd<.12&&!isAir){
   const sType=fSup.onObject?fSup.surf:footSurfType(o,fx,fz,wd);
   if(sType==='sand'||sType==='wetSand'){
    const pDist=hypot(fx-st.lastPrintX,fz-st.lastPrintZ);
    const stepHit=(isDown&&!st.wasDown&&pDist>.18)||(footClear<.095&&hSpd>.35&&pDist>.44);
    if(stepHit&&st.cool<=0){
     const isHaul=idx===0&&ropeTied&&(men[0].haulBlend||0)>.3;
     const pressA=clamp(.85+(isHaul?.38:0)+min(.35,hSpd*.08),.7,1.4);
     /* REAL 3D sculpted sand depression + crisp anatomical footprint decal seated cleanly above it! */
     if(typeof sandAt==='function'&&sandAt(fx,fz)){
      press(fx,fz,rootYaw,.24,.30,sType==='wetSand'?.018*pressA:.034*pressA,false);
     }
     stampFootprint(o,fx,fz,rootYaw,sideSign,pressA*1.15,scaleFoot);
     spawnSandHeelFlick(fx,sandSurfaceY(o,fx,fz),fz,rootYaw,max(.8,hSpd),false);
     st.lastPrintX=fx;st.lastPrintZ=fz;st.cool=.16;}
    if(!isDown&&st.wasDown){
     /* Gentle heel-rim push behind the footprint without burying the freshly stamped sole decal */
     if(typeof sandAt==='function'&&sandAt(fx,fz)&&sType==='sand'){
      press(fx-fwX*.15,fz-fwZ*.15,rootYaw,.11,.12,-.012,false);
     }
     spawnSandHeelFlick(fx,sandSurfaceY(o,fx,fz),fz,rootYaw,max(1.3,hSpd),true);}}}
  /* --- SHALLOW WATER WALKING: RIPPLES, ANKLE COLLAR, SHADOW & SPARKLING DROPLETS --- */
  if(submerged){
   const dRip=hypot(fx-st.lastRipX,fz-st.lastRipZ);
   const flowEff=max(hSpd*.32,swInfo.flow*.65);
   U.wf.value[slot].set(fx,fz,wd,min(1.6,flowEff));
   colMesh.visible=true;
   colMesh.position.set(fx,effWY+.018,fz);
   colMesh.rotation.set(0,rootYaw,0);
   colMesh.material.uniforms.uT.value=time+slot*1.9;
   colMesh.material.uniforms.uSpd.value=min(1.6,flowEff+.25);
   colMesh.material.uniforms.uDepth.value=max(wd,.09);
   colMesh.material.uniforms.uPulse.value=st.pulse;
   colMesh.material.uniforms.uSunC.value.copy(U.sunC.value);
   colMesh.material.uniforms.uHor.value.copy(U.hor.value);
   colMesh.material.uniforms.uNt.value=U.night.value;
   if(!st.wasWet&&!isAir){
    st.pulse=0;st.lastRipX=fx;st.lastRipZ=fz;
    spawnWaterEntrySplash(fx,effWY,fz,rootYaw,max(1.0,max(hSpd,swInfo.flow*1.4)),false);
    if(idx===0&&swInfo.active&&hSpd<.25)footstepSound('water',.48,false);
   }else if((dRip>.24&&hSpd>.35)||(swInfo.active&&swInfo.flow>.55&&random()<dt*5.5)){
    addWaterRipple(fx,fz,.32+min(.28,flowEff*.25));
    st.lastRipX=fx;st.lastRipZ=fz;
    if(random()<.72){
     const ang=hSpd>.35?(atan2(fx-st.prevX,fz-st.prevZ)+PI+(random()-.5)*1.4):(atan2(o.z-fz,o.x-fx)+(random()-.5)*1.6);
     waterDrop(fx+sin(ang)*.09,effWY+.03,fz+cos(ang)*.09,sin(ang)*(.38+random()*.68),.48+random()*.82,cos(ang)*(.38+random()*.68),.26+random()*.22,.018+random()*.022,random()<.35?1:0,false);}}
  }else{
   U.wf.value[slot].set(1e6,1e6,0,0);
   colMesh.visible=false;
   if(st.wasWet&&!isAir&&wd>.025){
    st.pulse=0;
    spawnWaterEntrySplash(fx,effWY,fz,rootYaw,max(1.2,hSpd),true);}}
  st.wasDown=isDown;
  st.wasWet=submerged;}
 const cw=crewWet[idx];
 cw.uBaseY.value=rootPos.y;
 if(anyWetFrame){
  cw.uWetAmt.value=min(1,cw.uWetAmt.value+dt*5.5);
  cw.wetH=max(cw.wetH,maxWetTop-rootPos.y);
  cw.uWetY.value=rootPos.y+cw.wetH;
  cw.uSandDust.value=max(0,cw.uSandDust.value-dt*1.4);
 }else{
  if(cw.uWetAmt.value>0){
   cw.uWetAmt.value=max(0,cw.uWetAmt.value-dt/16.0);
   cw.uWetY.value=rootPos.y+cw.wetH;
   if(cw.uWetAmt.value<=.001)cw.wetH=0;
  }
  const onDrySand=o&&footSurfType(o,rootPos.x,rootPos.z,0)==='sand';
  if(onDrySand)cw.uSandDust.value=min(1,cw.uSandDust.value+dt*.16);
  else cw.uSandDust.value=max(0,cw.uSandDust.value-dt*.08);
 }}

const dum=new T.Object3D();dum.rotation.order='YXZ';
function decals(geo,mat,n){const m=new T.InstancedMesh(geo,mat,n);dum.scale.set(0,0,0);dum.updateMatrix();for(let i=0;i<n;i++){m.setMatrixAt(i,dum.matrix);m.setColorAt(i,new T.Color(1,1,1));}m.frustumCulled=false;m.receiveShadow=true;m.userData.i=0;m.userData.die=new Array(n).fill(Infinity);scene.add(m);return m;}
function stamp(m,x,y,z,rx,ry,rz,sx,sz,wet){const i=m.userData.i++%m.count;dum.position.set(x,y,z);dum.rotation.set(rx,ry,rz);dum.scale.set(sx,1,sz);dum.updateMatrix();m.userData.die[i]=wet?time+7+random()*5:Infinity;m.setMatrixAt(i,dum.matrix);m.setColorAt(i,new T.Color().setScalar(wet?.65:1));m.instanceMatrix.needsUpdate=m.instanceColor.needsUpdate=true;}
const clods=decals((()=>{const g=new T.DodecahedronGeometry(.07,0);g.scale(.95,.26,.90);return g;})(),new T.MeshStandardMaterial({color:lin('#d8c08e'),map:fineSandTex,roughness:1}),700);
/* deformable sand: 43.2m × 43.2m 3D height-field (same 181×181 vertices, >3× range!) + persistent speed-scaled boat scars */
const DN=181,DC=.24,DH=90,DL=46,NN=DN*DN;
const MAX_SCARS=280,boatScars=[];let scarPtr=0,offSandT=0,fpWaveT=0;
function setAttrRange(attr,offset,count){if(attr.clearUpdateRanges){attr.clearUpdateRanges();if(count!==-1)attr.addUpdateRange(offset,count);}else if(attr.updateRange){attr.updateRange.offset=offset;attr.updateRange.count=count;}}
let defD=new Float32Array(NN),defF=new Float32Array(NN),_oldD=new Float32Array(NN),_oldF=new Float32Array(NN),ox=1e9,oz=1e9,slump=0,tideT=0,r0=DN,r1=-1;
const _sandL=new Float32Array(DL*DL*4),_sandCol=new T.Color();
const defB=new Float32Array(NN),defC=new Float32Array(NN*3),dP=new Float32Array(NN*3),dN=new Float32Array(NN*3),dK=new Float32Array(NN*3),dU=new Float32Array(NN*2),dA=new Float32Array(NN),dG=new T.BufferGeometry(),uDay={value:1};
for(const[n,a,s]of[['position',dP,3],['normal',dN,3],['color',dK,3],['uv',dU,2],['al',dA,1],['flatSand',defF,1]])dG.setAttribute(n,new T.BufferAttribute(a,s));
{const ix=[];for(let j=0;j<DN-1;j++)for(let i=0;i<DN-1;i++){const q=j*DN+i,r=q+DN;ix.push(q,r,q+1,q+1,r,r+1);}dG.setIndex(ix);}
const dM=isleMat.clone();dM.transparent=true;dM.depthWrite=false;dM.polygonOffset=true;dM.polygonOffsetFactor=-1;dM.polygonOffsetUnits=-1;
dM.onBeforeCompile=sh=>{sh.uniforms.uDay=uDay;
 sh.vertexShader='attribute float al,flatSand;varying float vAl,vFlat;varying vec3 vW;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvAl=al;vFlat=flatSand;vW=(modelMatrix*vec4(position,1.)).xyz;');
 sh.fragmentShader='uniform float uDay;varying float vAl,vFlat;varying vec3 vW;\n'+sh.fragmentShader
 .replace('#include <color_fragment>','#include <color_fragment>\nfloat gh=fract(sin(dot(floor(vW.xz*56.),vec2(12.9898,78.233)))*43758.5453);float nf=1.-smoothstep(6.,24.,length(vViewPosition));float wf=1.-smoothstep(.16,.68,vW.y);diffuseColor.rgb*=(1.+(gh-.5)*.05*nf)*(1.-.30*wf);diffuseColor.a*=vAl;if(diffuseColor.a<.01)discard;')
 .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.18,wf);')
 .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(step(.998,gh)*nf*(1.-wf)*.22*uDay);');sandShade(sh,'vW','vFlat');};
let sandHasVis=false;
const sandMesh=new T.Mesh(dG,dM);sandMesh.visible=false;sandMesh.receiveShadow=true;sandMesh.frustumCulled=false;scene.add(sandMesh);
/* Organic foot-worn beach hollows & wind-sculpted crests */
const ripple=(x,z,y=.6)=>{
 const dry=clamp((y-.34)/.42,0,1);
 if(dry<.01)return .002*sin(x*1.2+z*.7);
 const h1=noise(x*.55+11.3,z*.55-7.1)-.5;
 const h2=noise(x*1.45-4.2,z*1.45+9.6)-.5;
 return (h1*.034+h2*.014)*dry;};
/* exact height of the island's render mesh, so the fine sand sits flush on it */
function meshY(o,x,z){
 const g=o.gridY||(o.gridY=new Float32Array(129*41).map((_,k)=>{const a=(k%129)/128*2*PI,rr=(k/129|0)/40*1.38*edge(o,a);return ground(o,o.x+cos(a)*rr,o.z+sin(a)*rr);}));
 let a=atan2(z-o.z,x-o.x);if(a<0)a+=2*PI;
 const u=min(127.999,a/(2*PI)*128),v=min(39.999,hypot(x-o.x,z-o.z)/(1.38*edge(o,a))*40),i=u|0,j=v|0,f=u-i,h=v-j,q=j*129+i;
 return f+h<1?g[q]+f*(g[q+1]-g[q])+h*(g[q+129]-g[q]):g[q+130]+(1-f)*(g[q+129]-g[q+130])+(1-h)*(g[q+1]-g[q+130]);}
function sandCentre(x,z){
 /* Skip entire 26k-vert heightfield scroll & GPU re-upload whenever sailing open ocean away from beaches! */
 let nearSand=false;
 for(let i=0;i<near.length;i++)if(shoreOf(near[i],x,z)<38){nearSand=true;break;}
 if(!nearSand){sandHasVis=false;sandMesh.visible=false;return;}
 if(hypot(x-ox-DH*DC,z-oz-DH*DC)<9.5)return;
 const nx=Math.round(x/DC-DH)*DC,nz=Math.round(z/DC-DH)*DC,si=Math.round((nx-ox)/DC),sj=Math.round((nz-oz)/DC);
 _oldD.set(defD);_oldF.set(defF);
 ox=nx;oz=nz;
 for(let b=0;b<DL;b++)for(let a=0;a<DL;a++){
  const wx=ox+a*4*DC,wz=oz+b*4*DC,o=near.find(o=>shoreOf(o,wx,wz)<4),y=o?meshY(o,wx,wz):-1;
  _sandCol.copy(wet).lerp(sand,clamp((y-.05)*1.5,0,1)).multiplyScalar(.86+.26*noise(wx*.38,wz*.38));
  const li=(b*DL+a)*4;_sandL[li]=y;_sandL[li+1]=_sandCol.r;_sandL[li+2]=_sandCol.g;_sandL[li+3]=_sandCol.b;}
 let anyVis=false;
 for(let j=0;j<DN;j++)for(let i=0;i<DN;i++){const k=j*DN+i,a=min(DL-2,i>>2),b=min(DL-2,j>>2),f=i/4-a,h=j/4-b,q=(b*DL+a)*4,wx=ox+i*DC,wz=oz+j*DC;
  const q1=q+4,q2=q+DL*4,q3=q2+4;
  const m0=(_sandL[q]*(1-f)+_sandL[q1]*f)*(1-h)+(_sandL[q2]*(1-f)+_sandL[q3]*f)*h;
  defB[k]=m0;
  defC[k*3]=(_sandL[q+1]*(1-f)+_sandL[q1+1]*f)*(1-h)+(_sandL[q2+1]*(1-f)+_sandL[q3+1]*f)*h;
  defC[k*3+1]=(_sandL[q+2]*(1-f)+_sandL[q1+2]*f)*(1-h)+(_sandL[q2+2]*(1-f)+_sandL[q3+2]*f)*h;
  defC[k*3+2]=(_sandL[q+3]*(1-f)+_sandL[q1+3]*f)*(1-h)+(_sandL[q2+3]*(1-f)+_sandL[q3+3]*f)*h;
  const oi=i+si,oj=j+sj,keep=oi>=0&&oj>=0&&oi<DN&&oj<DN;
  defD[k]=keep?_oldD[oj*DN+oi]:ripple(wx,wz,m0);
  defF[k]=keep?_oldF[oj*DN+oi]:0;
  dP[k*3]=wx;dP[k*3+2]=wz;dU[k*2]=wx/4.5;dU[k*2+1]=wz/4.5;
  const av=clamp((1-max(abs(i-DH),abs(j-DH))/DH)*10,0,1)*clamp((m0-.02)*6,0,1)*clamp((2.6-m0)*2.0,0,1);dA[k]=av;if(av>.01)anyVis=true;}
 /* Re-stamp persistent boat hull scars whenever the heightfield window scrolls back over them! */
 const xMax=ox+(DN-1)*DC,zMax=oz+(DN-1)*DC;
 for(let i=0;i<boatScars.length;i++){
  const sc=boatScars[i];if(sc.wash>=.98)continue;
  if(sc.x>ox-1.8&&sc.x<xMax+1.8&&sc.z>oz-1.8&&sc.z<zMax+1.8){
   const k=1-sc.wash;
   press(sc.x,sc.z,sc.h,sc.hw,.74,sc.d*k,true,true,sc.bm*k);
  }
 }
 sandHasVis=anyVis;sandMesh.visible=anyVis;
 if(anyVis){for(const n of['position','uv','al','flatSand']){setAttrRange(dG.attributes[n],0,-1);dG.attributes[n].needsUpdate=true;}r0=0;r1=DN-1;}else{r0=DN;r1=-1;}}
/* press a shape into the sand (clamped above -0.106m so sculpted troughs NEVER clip underneath the base island mesh!) */
function press(x,z,yaw,hw,hl,depth,vee,noSlump=false,bermMul=1){
 const fx=sin(yaw),fz=cos(yaw),R=max(hw,hl)*1.65,a=max(1,(x-R-ox)/DC|0),b=max(1,(z-R-oz)/DC|0),c=min(DN-2,(x+R-ox)/DC+1|0),d=min(DN-2,(z+R-oz)/DC+1|0);
 for(let j=b;j<=d;j++)for(let i=a;i<=c;i++){const dx=ox+i*DC-x,dz=oz+j*DC-z,u=(dx*fz-dz*fx)/hw,v=(dx*fx+dz*fz)/hl,r=hypot(u,v),k=j*DN+i;
  if(r<1){
   const au=abs(u),prof=vee?max(0,1-(au*.72+u*u*.28)):Math.sqrt(1-r*r);
   const t=depth>0?max(-.106,-depth*prof):-depth*Math.sqrt(1-r*r);
   defD[k]=depth>0?min(defD[k],t):max(defD[k],t);
   if(vee){const fl=clamp(1-max(0,r-.74)/.26,0,1)*clamp(.35+depth*8,0,1);if(fl>defF[k])defF[k]=fl;}
   else if(depth>.015){const fl=clamp((1-r)*1.4,0,.85);if(fl>defF[k])defF[k]=fl;}
  }else if(r<1.58&&depth>0&&defD[k]>-.02){
   const bermW=sin(((r-1)/.58)*PI);
   defD[k]=min(.165,max(defD[k],depth*bermMul*1.06*bermW));
   if(vee){const fl=bermW*.58*clamp(.35+depth*7,0,1);if(fl>defF[k])defF[k]=fl;}
  }}
 r0=min(r0,b);r1=max(r1,d);if(!noSlump)slump=10;}
function sandRefresh(dt){
 if(!sandHasVis)return;
 /* gentle repose slump so sculpted hull troughs & outer berms keep sharp walls */
 if(slump>0&&r1>=r0){slump--;for(let j=r0;j<=r1;j++)for(let i=1;i<DN-2;i++){const k=j*DN+i;if(defB[k]<.45)continue;
   for(const n of[k+1,k+DN]){const e=defD[k]-defD[n];if(abs(e)>.095){const m=(e-Math.sign(e)*.095)*.12;defD[k]-=m;defD[n]+=m;}}}}
 /* ONLY sand actually hit by live ocean swash waves fades back — slowly, just like real life! */
 tideT+=dt;if(tideT>1.0){tideT=0;
  const o0=footIsle||near[0];
  if(o0){
   for(let k=0;k<NN;k++){
    if(defB[k]>=.95)continue;
    if(abs(defD[k])<.03&&defF[k]<.02)continue;
    if(!swashAt(o0,dP[k*3],dP[k*3+2]).active)continue;
    const t=ripple(dP[k*3],dP[k*3+2],defB[k]),e=t-defD[k];
    defD[k]+=e*.014;defF[k]*=.982;
    const j=k/DN|0;r0=min(r0,j);r1=max(r1,j);
   }
   for(let i=0;i<boatScars.length;i++){
    const sc=boatScars[i];
    if(sc.wash<1&&swashAt(o0,sc.x,sc.z).active)sc.wash=min(1,sc.wash+.014);
   }
  }}
 if(r1<r0)return;
 const a=max(0,r0-1),b=min(DN-1,r1+1);
 for(let j=a;j<=b;j++)for(let i=0;i<DN;i++){const k=j*DN+i,l=i?k-1:k,r=i<DN-1?k+1:k,u=j?k-DN:k,d=j<DN-1?k+DN:k;
  dP[k*3+1]=defB[k]+.12+defD[k];
  const gx=(defB[r]+defD[r]-defB[l]-defD[l])/(2*DC),gz=(defB[d]+defD[d]-defB[u]-defD[u])/(2*DC),q=1/hypot(gx,1,gz),s=1+clamp(defD[k]*3.4,-.36,.22)-defF[k]*.10;
  dN[k*3]=-gx*q;dN[k*3+1]=q;dN[k*3+2]=-gz*q;for(let c=0;c<3;c++)dK[k*3+c]=defC[k*3+c]*s;}
 const full=(a===0&&b===DN-1),off=a*DN*3,cnt=(b-a+1)*DN*3;
 for(const n of['position','normal','color']){const t=dG.attributes[n];setAttrRange(t,full?0:off,full?-1:cnt);t.needsUpdate=true;}
 {const t=dG.attributes.flatSand;setAttrRange(t,full?0:a*DN,full?-1:(b-a+1)*DN);t.needsUpdate=true;}
 r0=DN;r1=-1;}
let sandSoft=1;
const sandAt=(x,z)=>{for(const o of near){if(shoreOf(o,x,z)<1.8){const y=ground(o,x,z);return y>-.15&&y<2.6?{o,y}:null;}}return null;};
function stepSand(dt){
 const fp=onFoot?footPos:S;sandCentre(fp.x,fp.z);
 const fx=sin(S.h),fz=cos(S.h),mx0=S.x-lastX,mz0=S.z-lastZ,sp=min(40,hypot(mx0,mz0)/max(dt,1e-3));lastX=S.x;lastZ=S.z;
 const s=sandAt(S.x,S.z),on=!!s&&S.y-s.y<1.2,mv=on&&sp>((ropeTied||helper.active)?.08:.28);
 if(!on){offSandT+=dt;if(offSandT>.35){trkX=S.x;trkZ=S.z;plow=0;}}else offSandT=0;
 if(mv){
  const d=hypot(S.x-trkX,S.z-trkZ);
  if(d>4.5){trkX=S.x;trkZ=S.z;}
  else if(d>=.28){const n=Math.ceil(d/.28),wetS=s.y<.45;
   /* Sand gouge depth, width & berm height scale smoothly with boat impact speed! */
   const impactF=clamp(Math.sqrt(max(0,sp-.05)/14),.16,1);
   const dep=(wetS?.088:.106)*(.26+.74*impactF);
   const hw=curBoat.scarHW+.27*impactF;
   const bm=.48+.64*impactF;
   for(let k=1;k<=n;k++){
    const px=trkX+(S.x-trkX)*k/n,pz=trkZ+(S.z-trkZ)*k/n;
    press(px,pz,S.h,hw,curBoat.scarHL,dep,true,false,bm);
    const sc={x:px,z:pz,h:S.h,d:dep,hw,bm,wash:0};
    if(boatScars.length<MAX_SCARS)boatScars.push(sc);
    else{boatScars[scarPtr]=sc;scarPtr=(scarPtr+1)%MAX_SCARS;}
   }
   /* Spill fine 3D glittering sand grains outward along the pushed-up berms even during slow manual pushes! */
   for(let g=0;g<min(28,max(4,round(d*(16+36*impactF))));g++){
    const sdG=(g%2?1:-1)*(curBoat.scarHW+random()*.38),alongG=(random()-.5)*1.4;
    const gx=S.x+fx*alongG+fz*sdG,gz=S.z+fz*alongG-fx*sdG,gy=sandSurfaceY(s.o,gx,gz);
    sandGrain(gx,gy+.025,gz,fz*(sdG>.0?1:-1)*(.28+.75*impactF+random()*.4)+fx*(random()-.5)*.45,.24+.65*impactF+random()*.3,-fx*(sdG>.0?1:-1)*(.28+.75*impactF+random()*.4)+fz*(random()-.5)*.45,gy-.01,.018+random()*.018);
   }
   if(random()<d*(.2+.5*impactF)){const q=(random()<.5?-1:1)*(1.08+random()*.32),x=S.x+fz*q,z=S.z-fx*q,c=.4+.75*impactF;stamp(clods,x,sandSurfaceY(s.o,x,z)+.008,z,(random()-.5)*.2,random()*3,(random()-.5)*.2,c,c,wetS);}
   trkX=S.x;trkZ=S.z;}
  for(let i=min(20,sp*.9)*dt*60|0;i>0;i--){const q=random()<.5?-1:1,r=1+random()*2,out=random()*sp*.2*q,along=random()*sp*.35;
   sandGrain(S.x+fx*r+fz*q,s.y+.15,S.z+fz*r-fx*q,fx*along+fz*out,1+random()*sp*.22,fz*along-fx*out,s.y,.052);}
  shake=max(shake,min(.16,sp*.007));
  if(s.y>.45&&sp>3&&random()<sp*.06){const dk=1-.8*U.night.value;emitFx(S.x-fx+random()*2-1,s.y+.3,S.z-fz+random()*2-1,random()*1.6-.2,.3+random(),random()*1.6-.6,1.2+random(),.7+random()*.8,.72*dk,.61*dk,.43*dk,-.35);}
  if(mx0*fx+mz0*fz>0)press(S.x+fx*2.5,S.z+fz*2.5,S.h,.95+.2*clamp(sp/14,0,1),.55,-.04-.10*clamp(sp/14,0,1));
  listSide=S.r>=0?1:-1;}
 sandBerm.visible=false;uDay.value=1-U.night.value;
 /* shudder while grinding; a deep-V hull settles onto one side once stopped */
 sandList+=((!on||boatDamaged?0:mv?sin(time*27)*min(.035,sp*.003):.17*listSide)-sandList)*min(1,dt*(mv?20:2.2));
 if(AC){if(!sandG){const n=AC.createBufferSource(),f=AC.createBiquadFilter();n.buffer=nb;n.loop=true;f.type='bandpass';f.frequency.value=800;f.Q.value=.6;sandG=AC.createGain();sandG.gain.value=0;n.connect(f);f.connect(sandG);sandG.connect(MG);n.start();}
  const g=sandG.gain,t=AC.currentTime;g.cancelScheduledValues(t);g.setTargetAtTime(muted||!mv?0:min(.3,sp*.02),t,.05);g.setTargetAtTime(0,t+.15,.08);}
 /* live bone-synced sand footprints, heel sand flicks & shallow water ripples/collars/droplets for BOTH characters! */
 stepCharEnvInteract(0,footIsle,onFoot&&walker.visible&&crashFallT<=0&&!bike.riding,dt,footAir);
 tireTracks.update(dt);
 stepCharEnvInteract(1,footIsle,onFoot&&helper.active&&helperWalker.visible,dt,false);
 /* update footprint decal lighting & wet-swash wash-away erosion */
 fpMat.uniforms.uSun.value.copy(U.sun.value);
 fpMat.uniforms.uSunC.value.copy(U.sunC.value);
 fpMat.uniforms.uHor.value.copy(U.hor.value);
 fpMat.uniforms.uZen.value.copy(U.zen.value);
 fpMat.uniforms.uNt.value=U.night.value;
 fpWaveT+=dt;
 if(fpWaveT>.5){fpWaveT=0;
  const o0=footIsle||near[0];
  /* Wind slowly fills footprints (Calm=permanent, Breeze~3.3m, Mid~1.5m, Gale~43s); damp sand resists wind! */
  const wA=clamp(windStr,0,1);
  const baseWind=wA>.05?(.0012+wA*wA*.0105):0;
  let fpDirty=false;
  for(let i=0;i<FP_MAX;i++){
   const fd=fpData[i];if(fpFadeArr[i]<=0||fd.y<-50)continue;
   const waveHit=o0?swashAt(o0,fd.x,fd.z).active:false;
   const fadeAmt=(waveHit?.012:0)+baseWind*(1-fd.wet*.45);
   if(fadeAmt<=0)continue;
   fpFadeArr[i]=max(0,fpFadeArr[i]-fadeAmt);fpDirty=true;
  }
  if(fpDirty)fpGeo.attributes.aFade.needsUpdate=true;
 }
 /* update expanding GPU water ripple pool + active count early-out */
 let activeRip=0;
 for(let i=0;i<WR_MAX;i++){
  const r=wrList[i];
  if(r.str>0){r.age+=dt;if(r.age>3.4){r.str=0;r.age=99;}else activeRip++;}
  U.wr.value[i].set(r.x,r.z,r.age,r.str);}
 for(let i=0;i<4;i++)if(U.wf.value[i].z>.015)activeRip++;
 U.wrCount.value=activeRip;
 /* update sparkling water droplets (with landing micro-ripple on water contact!) */
 dropMat.uniforms.uSunC.value.copy(U.sunC.value);
 dropMat.uniforms.uHor.value.copy(U.hor.value);
 dropMat.uniforms.uNt.value=U.night.value;
 let drMoved=false;
 for(let i=0;i<ND;i++){
  const d=drD[i],j=i*3;if(d.l<=0)continue;drMoved=true;
  d.l-=dt;
  if(d.l<=0){drP[j+1]=-99;drA[i]=0;continue;}
  d.v.y-=15.5*dt;drP[j]+=d.v.x*dt;drP[j+1]+=d.v.y*dt;drP[j+2]+=d.v.z*dt;
  const wyD=wave(drP[j],drP[j+2]);
  if(drP[j+1]<=wyD+.01&&d.v.y<0){
   if(d.rip&&random()<.4)addWaterRipple(drP[j],drP[j+2],.18);
   d.l=0;drP[j+1]=-99;drA[i]=0;continue;}
  drA[i]=clamp(d.l/d.m,0,1);}
 if(drMoved)drGeo.attributes.position.needsUpdate=drGeo.attributes.a.needsUpdate=drGeo.attributes.s.needsUpdate=drGeo.attributes.k.needsUpdate=true;
 for(const m of[clods])m.userData.die.forEach((t,i)=>{if(time>t){m.userData.die[i]=Infinity;dum.scale.set(0,0,0);dum.updateMatrix();m.setMatrixAt(i,dum.matrix);m.instanceMatrix.needsUpdate=true;}});
 const fw=onFoot?sandAt(footPos.x,footPos.z):null;sandSoft=fw&&fw.y>.45?.8:1;
 /* update glistening round sand grains */
 gM.uniforms.uLit.value=1-.78*U.night.value;gM.uniforms.uSunC.value.copy(U.sunC.value);
 let gMoved=false;
 for(let i=0;i<NG;i++){const d=gD[i],j=i*3;if(d.l<=0)continue;gMoved=true;d.l-=dt;
  if(d.l<=0){gP[j+1]=-99;gA[i]=0;continue;}
  d.v.y-=18*dt;gP[j]+=d.v.x*dt;gP[j+1]+=d.v.y*dt;gP[j+2]+=d.v.z*dt;
  if(gP[j+1]<d.g+.03){gP[j+1]=d.g+.03;d.v.set(0,0,0);}
  gA[i]=clamp(d.l/(d.m*.45),0,1);}
 if(gMoved)gG.attributes.position.needsUpdate=gG.attributes.a.needsUpdate=gG.attributes.s.needsUpdate=true;
 sandRefresh(dt);}
/* Pre-baked WebP PBR textures loaded asynchronously via assets.js — no inline base64 or CSS filter overhead! */
function loop(now){
 requestAnimationFrame(loop);
 const rawDt=clamp((now-last)/1000,.001,.1);last=now;
 if(!paused)drs.tick(rawDt);
 if(splashLens>0)splashLens=max(0,splashLens-rawDt*.95);
 windTick(rawDt);
 if(dirty){dirty=false;resize();}
 if(paused){render();return;}
 time+=rawDt;U.t.value=time;
 if(todMode===3&&!MP.on){autoT=(autoT+rawDt*.02)%3;envTick+=rawDt;applySky(autoT,envTick>6.5);if(envTick>6.5)envTick=0;}
 updateCelestials(rawDt);
 if((_streamT+=rawDt)>=.4){_streamT=0;stream();}
 const refX=onFoot?footPos.x:S.x,refZ=onFoot?footPos.z:S.z;
 if((_nearT+=rawDt)>=.25||hypot(refX-_nearX,refZ-_nearZ)>12){
  _nearT=0;_nearX=refX;_nearZ=refZ;
  near=[...isles.values()].sort((a,b)=>hypot(a.x-refX,a.z-refZ)-a.r-hypot(b.x-refX,b.z-refZ)+b.r).slice(0,6);
  U.isl.value.forEach((v,i)=>{const o=near[i];o?v.set(o.x,o.z,o.r,o.s):v.set(1e6,1e6,1,0);});
 }
 physAcc=min(physAcc+rawDt,.05);const fdt=1/60;while(physAcc>=fdt){if(onFoot)stepFoot(fdt);else step(fdt);physAcc-=fdt;}
 const dt=rawDt;netTick(dt);
 const fx=sin(S.h),fz=cos(S.h);
 const valetDriving=!!(boatAuto&&boatAuto.phase==='drive');
 if(onFoot){const vRev=valetDriving&&boatAuto.revT>0;if(!beached){S.y=S.pw=wave(S.x,S.z);S.p=valetDriving?(vRev?-.025:.055):sin(time*1.3)*.015;}else{S.pw=wave(S.x,S.z);}S.r=(valetDriving?sin(time*2)*.04-boatAuto.steer*(vRev?.06:.12):boatDamaged?.16+cos(time*1.1)*.01:beached?cos(time*1.4)*.012:cos(time*1.1)*.02)+pullRock+(boatAuto&&boatAuto.seatRoll?boatAuto.seatRoll:0);if(valetDriving){const vp=dt*(vRev?-16:28);activeProps.forEach((pr,i)=>{pr.rotation.z+=(i%2?-vp:vp);});}}
 /* hydraulic kick-up of twin outboards (+X = tilt lower unit UP & AFT out of sand!) + coolant steam & exhaust wisps */
 if(activeMot)activeMot.rotation.x+=((boatDamaged?.66:0)-activeMot.rotation.x)*min(1,dt*5);
 if(boatDamaged&&random()<.55){const wp=V3(random()*.5-.25,1.05,curBoat.motorPos[2]).applyMatrix4(boat.matrixWorld);
  const steam=random()<.5;emitFx(wp.x,wp.y,wp.z,random()*.7-.35,1.3+random()*1.4,random()*.7-.35,1.6+random()*1.2,.38+random()*.32,steam?.78:.28,steam?.78:.26,steam?.78:.24,-.28);}
 /* live plowed sand berm hugging the bow when grounded on beach */
 stepSand(dt);
 let skMoved=false;for(let i=0;i<SMKP;i++){const d=skD[i];if(d.l>0){skMoved=true;d.l-=dt;d.v.y-=d.g*dt;skP[i*3]+=d.v.x*dt;skP[i*3+1]+=d.v.y*dt;skP[i*3+2]+=d.v.z*dt;skA[i]=max(0,d.l/d.m)*(d.g>0?.85:.48);if(d.g<0)skS[i]+=dt*.42;}}
 if(skMoved)for(const k of['position','a','s','c'])skGeo.attributes[k].needsUpdate=true;
 if(crashFx>0){crashFx=max(0,crashFx-dt*1.8);if($('crashfx'))$('crashfx').style.opacity=crashFx.toFixed(2);}
 boat.position.set(S.x,S.y+.22,S.z);boat.rotation.set(-S.p,S.h,S.r+sandList+windHeel);boat.updateMatrixWorld();U.boatInv.value.copy(boat.matrixWorld).invert();U.bspeed.value=(onFoot&&!valetDriving)||S.air>.2||onRamp?0:abs(spd)+(cavT>0?12:0);U.boostF.value=(onFoot&&!valetDriving)||S.air>.2||onRamp?0:boostF+(cavT>0?.45:0);
 /* Update live hull wetness & 3D bow spray wings */
 hullWetU.y.value=S.pw;hullWetU.sp.value=onFoot?0:hullWetMem;hullWetU.t.value=time;
 bowSprayMat.uniforms.uT.value=time;bowSprayMat.uniforms.uAmt.value=(onFoot&&!valetDriving)||S.air>.2||onRamp?0:bowSprayAmt;
 bowSprayMat.uniforms.uSunC.value.copy(U.sunC.value);bowSprayMat.uniforms.uHor.value.copy(U.hor.value);bowSprayMat.uniforms.uNt.value=U.night.value;
 bowSprayGroup.visible=bowSprayMat.uniforms.uAmt.value>.02;
 if(U.imp.value.w>0){U.imp.value.z+=dt;if(U.imp.value.z>3.2)U.imp.value.w=0;}
 if(activeRadome)activeRadome.rotation.y=time*2.2;
 const nt=U.night.value,dsk=max(0,.35-U.sun.value.y);
 if(onFoot&&bike.active&&bike.riding){
  const bfx=sin(bike.yaw),bfz=cos(bike.yaw);
  boatLight.distance=12;
  boatLight.position.set(bike.x+bfx*1.45,bike.y+0.95,bike.z+bfz*1.45);
  boatLight.intensity=(nt*2.8+dsk*2.4)*3.6;
 }else{
  boatLight.distance=curBoat.id==='yacht'?11:7;
  boatLight.position.set(...curBoat.lightPos).applyMatrix4(boat.matrixWorld);boatLight.intensity=(nt*2.4+dsk*2.2)*3.2;
 }
 activeDeckLedM.color.copy(lin('#ffd9b0')).multiplyScalar(.5+nt*2.4+dsk*1.8);
 activeUnderGlowM.color.copy(lin('#6bd8ff')).multiplyScalar(.2+nt*2.6+dsk*1.2);
 activeHeadLedM.color.copy(lin('#fff6e0')).multiplyScalar(.6+nt*3.5+dsk*2);
 activeMastGlowM.color.copy(lin('#fff8e8')).multiplyScalar(1.2+nt*4+dsk*2);
 lhBeamM.uniforms.uOp.value=clamp(.08+U.night.value*.38+max(0,.35-U.sun.value.y)*.55,0,.48);
 winGlowM.color.copy(lin('#ffcf87')).multiplyScalar(.55+nt*2.8+dsk*2.1);
 for(const p of lighthouses)p.rotation.y=time*.75;
 for(const dr of dockRings){const ps=1+sin(time*2.8)*.08;dr.scale.set(ps,ps,1);}
 for(const cg of chestGlints){if(cg.visible)cg.position.y=1.15+sin(time*3.2)*.14;}
 propKit.setNightGlow(nt,dsk);
 if(near[0]&&hypot(near[0].vx-refX,near[0].vz-refZ)<140){villageLight.position.set(near[0].vx,7.4,near[0].vz);villageLight.intensity=(.9+nt*5.2+dsk*4.2)*3.5;}else villageLight.intensity=0;
 const litIsle=onFoot?footIsle:(near[0]&&hypot(near[0].vx-refX,near[0].vz-refZ)<60?near[0]:null);
 if(litIsle&&litIsle.spots){
  const shops=litIsle.spots.filter(s=>s.type==='shop'||s.type==='cafe'||s.type==='bike'||s.type==='fuel')
   .map(s=>({s,d:hypot(s.x-refX,s.z-refZ)})).filter(x=>x.d<42).sort((a,b)=>a.d-b.d);
  const warmI=(2.2+nt*4.4+dsk*3.0)*3.2;
  if(shops[0]){const s0=shops[0].s;shopLight.position.set(s0.x-sin(s0.yaw||0)*.6,s0.wy+2.45,s0.z-cos(s0.yaw||0)*.6);shopLight.intensity=warmI;}else shopLight.intensity=0;
  if(shops[1]){const s1=shops[1].s;cafeLight.position.set(s1.x-sin(s1.yaw||0)*.6,s1.wy+2.45,s1.z-cos(s1.yaw||0)*.6);cafeLight.intensity=warmI*.92;}else cafeLight.intensity=0;
 }else{shopLight.intensity=0;cafeLight.intensity=0;}
 /* Warm flickering beach-lounge tiki torch lanterns (auto-light at sunset & night, 0 GPU cost at noon!) */
 const torchOp=clamp(nt*1.25+max(0,.36-U.sun.value.y)*3.4,0,1);
 loungeKit.tikiFlameMat.uniforms.uOp.value=torchOp;
 loungeKit.tikiGlowCoreMat.opacity=torchOp*.82;
 const torchLit=torchOp>.02;
 let nearT=null,bestTD=1e9;
 for(const tr of tikiTorches){
  const d=hypot(tr.x-refX,tr.z-refZ);
  const vis=torchLit&&d<140;
  tr.fl.visible=tr.core.visible=vis;
  if(vis){
   const flick=.90+sin(time*12.5+tr.ph)*.11+sin(time*23+tr.ph*1.7)*.06;
   tr.fl.scale.set(flick,.88+sin(time*16+tr.ph)*.16,flick);
   tr.core.scale.setScalar(.88+sin(time*19+tr.ph)*.14);
   if(d<bestTD){bestTD=d;nearT=tr;}
   if(d<36&&random()<dt*4.5)emitFx(tr.x+random()*.12-.06,tr.y+.18,tr.z+random()*.12-.06,WX*windStr*1.1+random()*.5-.25,1.0+random()*1.1,WZ*windStr*1.1+random()*.5-.25,.65+random()*.65,.045+random()*.028,1.0,.60+random()*.3,.10,-.22);
  }
 }
 let nearF=null,bestFD=1e9;
 for(const cf of campfires){const pulse=.94+sin(time*9+cf.ph)*.08+sin(time*17+cf.ph*2)*.05;cf.fl.scale.set(pulse,.92+sin(time*13+cf.ph)*.12,pulse);const d=hypot(cf.x-refX,cf.z-refZ);if(d<bestFD){bestFD=d;nearF=cf;}}
 /* Reuse the single fireLight between beach-lounge tiki torches & campfires (ZERO extra shader PointLights!) */
 const useLoungeTorch=torchLit&&((rest.state!=='none'&&rest.spot&&rest.spot.midX!==undefined)||(nearT&&bestTD<bestFD&&bestTD<48));
 if(useLoungeTorch){
  const lx=rest.state!=='none'&&rest.spot?rest.spot.midX:nearT.x;
  const ly=rest.state!=='none'&&rest.spot?rest.spot.y+2.15:nearT.y+.2;
  const lz=rest.state!=='none'&&rest.spot?rest.spot.midZ:nearT.z;
  fireLight.position.set(lx+sin(time*9)*.06,ly,lz+cos(time*11)*.06);
  fireLight.intensity=(.95+nt*2.4+dsk*2.8)*torchOp*(.88+sin(time*14)*.10+sin(time*27)*.06)*3.4;
 }else if(nearF&&bestFD<120){
  fireLight.position.set(nearF.x,nearF.y+.6,nearF.z);
  fireLight.intensity=(.8+U.night.value*2.6+max(0,.35-U.sun.value.y)*3.2)*(.86+sin(time*17)*.14+sin(time*29)*.08)*3.6;
  if(bestFD<70){
   if(random()<dt*22)emitFx(nearF.x+random()*.45-.22,nearF.y-.35+random()*.4,nearF.z+random()*.45-.22,WX*windStr*1.6+random()*1.1-.55,1.8+random()*2.4,WZ*windStr*1.6+random()*1.1-.55,.85+random()*.85,.065+random()*.045,1.0,.52+random()*.35,.08,-.35);
   if(random()<dt*8){const smShade=.38*(1-U.night.value*.65);emitFx(nearF.x+random()*.3-.15,nearF.y+.65,nearF.z+random()*.3-.15,WX*windStr*1.9+random()*.5-.25,1.15+random()*.75,WZ*windStr*1.9+random()*.5-.25,2.2+random()*1.6,.42+random()*.38,smShade,smShade,smShade,-.22);}
  }
 }else fireLight.intensity=0;
 loungeAmb.update(dt,{ac:AC,masterGain:MG,muted,paused,isResting:rest.state!=='none',withPartner:helper.active&&helper.state==='lounging',onFoot,nightAmt:nt,duskAmt:dsk,waveStrength:waveStr});
 /* Per-island Distance LOD: hides grass > 105m, cocos > 130m, bushes > 250m, rocks > 500m & distant tree shadows! */
 for(const o of isles.values()){
  const dEdge=hypot(o.x-refX,o.z-refZ)-o.r;
  o._dEdge=dEdge;
  if(o.grassMesh)o.grassMesh.visible=dEdge<105;
  if(o.cocoMesh)o.cocoMesh.visible=dEdge<130;
  if(o.bushMesh)o.bushMesh.visible=dEdge<250;
  if(o.rockMesh)o.rockMesh.visible=dEdge<500;
  const nearShad=onFoot&&dEdge<55;
  if(o.palmTrunkMesh)o.palmTrunkMesh.castShadow=nearShad;
  if(o.palmLeafMesh)o.palmLeafMesh.castShadow=nearShad;
  if(o.hardTrunkMesh)o.hardTrunkMesh.castShadow=nearShad;
  if(o.rockMesh)o.rockMesh.castShadow=nearShad;
 }
 npcMgr.update(dt,time,refX,refZ);
 wildlifeMgr.update(dt,time,refX,refZ,S.x,S.z);
 for(const r of ramps){r.y=wave(r.x,r.z)*.28;r.g.position.y=r.y;r.g.rotation.z=sin(time*.8+r.x*.05)*.025;}
 for(const b of buoys){const bw=wave(b.x,b.z);b.g.position.y=bw;b.g.rotation.set(sin(time*1.3+b.phase)*.09,0,cos(time*1.1+b.phase)*.09);
  const pulse=.25+.75*(sin(time*2.6+b.phase)>.35?1:0)*(1+U.night.value*1.5);b.lm.color.copy(lin(b.redSide?'#ff3030':'#30ff80')).multiplyScalar(pulse*3.2);
  if(b.cool>0)b.cool-=dt;else if(!onFoot&&hypot(S.x-b.x,S.z-b.z)<11){b.cool=8;if(AC)tone(b.redSide?523:659,0,.65,.09);}}
 const sx=S.x-fx*(curBoat.wakeOff*.72),sz=S.z-fz*(curBoat.wakeOff*.72),wake={x:sx,z:sz,k:(onFoot&&!valetDriving)||S.air>.25?0:clamp((abs(spd)-1)/9,0,1),a:0};
 trail.forEach(p=>p.a+=dt);
 if(trail.length<2||hypot(sx-trail[1].x,sz-trail[1].z)>3.5)trail.unshift(wake);else trail[0]=wake;
 if(trail.length>32)trail.pop();
 let activeWk=0;U.wk.value.forEach((v,i)=>{const p=trail[i];if(p){const k=p.k*max(0,1-p.a/7);v.set(p.x,p.z,k,p.a);if(k>.005)activeWk=i+1;}else v.set(0,0,0,0);});U.wkCount.value=activeWk;
 if(ow01Hull.visible&&(++_flagTick&1)){for(let i=0;i<fp.count;i++){const z=fp.getZ(i);fp.setX(i,sin(z*11+time*15)*-z*.12);}fp.needsUpdate=true;fg.computeVertexNormals();}
 let spMoved=false;for(let i=0;i<NP;i++){const d=pd[i];if(d.l>0){spMoved=true;d.l-=dt;d.v.y-=9.8*dt;pp[i*3]+=d.v.x*dt;pp[i*3+1]+=d.v.y*dt;pp[i*3+2]+=d.v.z*dt;pa[i]=d.l>0?d.l/d.m*.7:0;}}
 if(spMoved)for(const k of['position','a','s'])sg.attributes[k].needsUpdate=true;
 const o=near[0],nearby=o&&hypot(o.x-refX,o.z-refZ)<560;
 const _bThreats=[];
 if(onFoot){
  _bThreats.push({x:footPos.x,z:footPos.z,spd:bike.riding?abs(bike.speed):walkSpd});
  if(helper.active)_bThreats.push({x:helper.pos.x,z:helper.pos.z,spd:hypot(helper.vx,helper.vz)});
 }else{_bThreats.push({x:S.x,z:S.z,spd:abs(spd)});}
 birdMgr.update(dt,time,refX,refZ,{island:nearby?o:null,list:_bThreats});
 bea.position.y=wave(bea.position.x,bea.position.z);core.position.y=3+sin(time*2)*.4;core.rotation.y=time;ring.position.y=.6+sin(time*3)*.2;
 /* camera */
 camH+=atan2(sin(S.h-camH),cos(S.h-camH))*(1-exp(-4*dt));
 if(!onFoot)drv.visible=mode!==2;
 if(boatAuto)animateCrewValet(dt);
 men.forEach((m,i)=>{
  if(onFoot&&i===0)return;
  if((helper.active||boatAuto)&&i===1)return;
  if(m.mixer)m.mixer.update(dt);
  const breath=sin(time*2.1+i*1.7)*.006,gLean=onFoot?0:clamp(-S.rv*.075,-.14,.14),pBrace=onFoot?0:clamp((flying?.08:boostF*.06)+landDelay*.18,-.08,.18);
  const ty=onFoot?sin(time*.4+i)*.35:(K.lf?.48:K.rt?-.48:i?sin(time*.35)*.62:0),tx=onFoot?0:(flying?-.12:boostF*.08+sin(time*1.3+i)*.03);
  if(m.isGLB){
   m.hy=(m.hy||0)+(ty-(m.hy||0))*min(1,dt*4);m.hx=(m.hx||0)+(tx-(m.hx||0))*min(1,dt*5);
   m.g.position.y=m.by+breath;
   if(m.sp&&m.baseSpQ){_tq.setFromEuler(_eu.set(-pBrace,0,gLean,'YXZ'));m.sp.quaternion.copy(m.baseSpQ).multiply(_tq);}
   if(m.hd&&m.baseHdQ){_tq.setFromEuler(_eu.set(m.hx,m.hy,0,'YXZ'));m.hd.quaternion.copy(m.baseHdQ).multiply(_tq);}
  }else{
   m.g.rotation.z=gLean;m.g.rotation.x=-pBrace;m.g.position.y=breath;
   m.hd.rotation.y+=(ty-m.hd.rotation.y)*min(1,dt*4);
   m.hd.rotation.x+=(tx-m.hd.rotation.x)*min(1,dt*5);}});
 /* camera dip spring on splashdown */
 camDipV+=(-camDip*42-camDipV*8.5)*dt;camDip=clamp(camDip+camDipV*dt,-.35,.85);
 if(onFoot){
  const fd=shopOpen&&shopOpen.type==='shop'?3.2:5.8,el=shopOpen?0.12:footCamPitch;
  if(shopOpen&&shopOpen.type==='shop'){
   const fy=shopOpen.yaw;cam.position.set(shopOpen.inX+sin(fy)*3.6,shopOpen.wy+2.05,shopOpen.inZ+cos(fy)*3.6);
   look.set(shopOpen.inX-sin(fy)*1.4,shopOpen.wy+1.45,shopOpen.inZ-cos(fy)*1.4);
  }else if(rest.state!=='none'&&rest.spot){
   const sp=rest.spot,seaY=sp.seaYaw!==undefined?sp.seaYaw:sp.yaw;
   const withPartner=helper.active&&(helper.state==='walkToLounge'||helper.state==='loungeEnter'||helper.state==='lounging');
   if(rest.camMode==='eye'){
    /* FIRST-PERSON EYE VIEW: camera right at Captain's eyes looking across his legs, drink, partner, ocean & Sun/Moon! */
    const m0=men[0],eyeP=V3(sp.x-sin(sp.yaw)*.42,sp.y+1.16,sp.z-cos(sp.yaw)*.42);
    if(m0&&m0.isGLB&&m0.bones&&m0.bones.hd){
     walker.updateMatrixWorld(true);
     m0.bones.hd.getWorldPosition(eyeP);
     eyeP.y+=.145;eyeP.x+=sin(sp.yaw)*.10;eyeP.z+=cos(sp.yaw)*.10;
    }
    cam.position.copy(eyeP);
    const ly=sp.yaw+rest.eyeYaw,lp=rest.eyePitch;
    look.set(eyeP.x+sin(ly)*cos(lp)*10,eyeP.y+sin(lp)*10,eyeP.z+cos(ly)*cos(lp)*10);
   }else{
    /* TRUE CENTER-ORBIT CAMERA: rotates smoothly 360 deg right around the chair(s) with zero off-angle drift! */
    const focX=withPartner&&sp.midX!==undefined?sp.midX:sp.x;
    const focZ=withPartner&&sp.midZ!==undefined?sp.midZ:sp.z;
    const pivY=sp.y+.92;
    const orb=seaY+PI+rest.camOrbit;
    const el=clamp(rest.camPitch,-.12,.78);
    const distR=(withPartner?4.45:3.85)*restZoom;
    const tx=focX+sin(orb)*cos(el)*distR;
    const ty=pivY+sin(el)*distR;
    const tz=focZ+cos(orb)*cos(el)*distR;
    if(!camLagInit){camLag.set(tx,ty,tz);camLagInit=true;}
    const smK=1-exp(-(drag?16:7.5)*dt);
    camLag.x+=(tx-camLag.x)*smK;camLag.y+=(ty-camLag.y)*smK;camLag.z+=(tz-camLag.z)*smK;
    cam.position.copy(camLag);
    let low=wave(cam.position.x,cam.position.z)+.68;if(footIsle)low=max(low,footGround(footIsle,cam.position.x,cam.position.z)+.48);
    cam.position.y=max(cam.position.y,low);
    /* Look dead-center at the chair pivot (with gentle sky lift when viewing low over the ocean!) */
    const lookY=pivY+max(0,.16-el)*1.65;
    look.set(focX,lookY,focZ);
   }
  }else if(footCamMode===1&&capBoard.state==='none'&&crashFallT<=0){
   if(!footLookInit||abs(footPos.y-footLookY)>2.5){footLookY=footPos.y;footLookInit=true;}
   else footLookY+=(footPos.y-footLookY)*(1-exp(-(footAir?18:11)*dt));
   const moveF=bike.riding?clamp(abs(bike.speed)/7,0,1):clamp(walkSpd/4.5,0,1.25)*(footAir?0:1);
   const bobY=bike.riding?(sin(bike.crankAng*2)*.010*moveF+bike.standClimb*.06-bike.stopBlend*.06):(sin(walkPh*2)*.012*moveF - landCrouch*.09);
   const bobX=bike.riding?(sin(bike.crankAng)*.012*bike.standClimb):(cos(walkPh)*.006*moveF);
   const ex=footPos.x+sin(footCamYaw)*(bike.riding?.06:.09)+cos(footCamYaw)*bobX;
   const ey=footLookY+(bike.riding?1.64:1.60)+bobY;
   const ez=footPos.z+cos(footCamYaw)*(bike.riding?.06:.09)-sin(footCamYaw)*bobX;
   cam.position.set(ex,ey,ez);
   if(pullShake>.01){cam.position.x+=(random()-.5)*pullShake*.025;cam.position.y+=(random()-.5)*pullShake*.025;}
   look.set(ex+sin(footCamYaw)*cos(footEyePitch)*10,ey+sin(footEyePitch)*10,ez+cos(footCamYaw)*cos(footEyePitch)*10);
  }else{
   if(!footLookInit||abs(footPos.y-footLookY)>2.5){footLookY=footPos.y;footLookInit=true;}
   else footLookY+=(footPos.y-footLookY)*(1-exp(-(footAir?18:9.5)*dt));
   const _roofHit=(px,pz,pad=0)=>{
    if(!footIsle||!footIsle.roofs)return null;
    for(const rf of footIsle.roofs){
     const dx=px-rf.x,dz=pz-rf.z,lx=dx*rf.uz-dz*rf.ux,lz=dx*rf.ux+dz*rf.uz;
     if(abs(lx)<rf.hw+pad&&abs(lz)<rf.hd+pad)return rf;
    }
    return null;};
   const playerRoof=_roofHit(footPos.x,footPos.z,.9);
   const baseD=(footCamMode===2?8.2:fd)*footZoom;
   let cd=playerRoof?2.95:baseD,cel=playerRoof?min(el,.07):(footCamMode===2?max(.22,el):el);
   const pStr=ropeTied?(men[0].pullStrain||0)*(men[0].haulBlend||0):0;
   const camHeave=pStr*pullHeave*.03;
   const moveF=clamp(walkSpd/4.0,0,1)*(footAir?0:1);
   const bobY=sin(walkPh*2)*.007*moveF;
   const bobX=cos(walkPh)*.004*moveF;
   let tx=footPos.x-sin(footCamYaw)*cos(cel)*cd+cos(footCamYaw)*bobX;
   let ty=footLookY+1.58+sin(cel)*cd-camHeave+bobY;
   let tz=footPos.z-cos(footCamYaw)*cos(cel)*cd-sin(footCamYaw)*bobX;
   const camRoof=playerRoof||_roofHit(tx,tz,1.15);
   if(camRoof){
    if(!playerRoof){
     cd=min(cd,3.2);cel=min(cel,.08);
     tx=footPos.x-sin(footCamYaw)*cos(cel)*cd+cos(footCamYaw)*bobX;
     tz=footPos.z-cos(footCamYaw)*cos(cel)*cd-sin(footCamYaw)*bobX;
     ty=footLookY+1.56+sin(cel)*cd-camHeave+bobY;
    }
    ty=min(ty,camRoof.ceilY-.36);
   }
   if(!camLagInit){camLag.set(tx,ty,tz);camLagInit=true;}
   const lagK=1-exp(-10.0*dt);
   camLag.x+=(tx-camLag.x)*lagK;camLag.y+=(ty-camLag.y)*lagK;camLag.z+=(tz-camLag.z)*lagK;
   if(camRoof)camLag.y=min(camLag.y,camRoof.ceilY-.30);
   cam.position.copy(camLag);
   let low=wave(cam.position.x,cam.position.z)+.9;if(footIsle)low=max(low,footGround(footIsle,cam.position.x,cam.position.z)+.65);
   if(cam.position.y<low)cam.position.y+=(low-cam.position.y)*min(1,dt*14);
   if(pullShake>.01){cam.position.x+=(random()-.5)*pullShake*.04;cam.position.y+=(random()-.5)*pullShake*.04;}
   look.set(footPos.x,footLookY+1.40-pStr*.10,footPos.z);}
  cam.up.set(0,1,0);cam.lookAt(look);
  const tgtFov=rest.state!=='none'?(rest.camMode==='eye'?68:58):(footCamMode===1?(68+clamp(walkSpd-3.8,0,3.2)*2.2):60)-(ropeTied?(men[0].pullStrain||0)*(men[0].haulBlend||0)*2.8:0);
  cam.fov+=(tgtFov-cam.fov)*min(1,dt*4.5);cam.updateProjectionMatrix();
  sl.position.copy(footPos).addScaledVector(U.sun.value,36);
 }else{
  if(mode===2){const he=curBoat.helmEye;cam.position.set(he[0],he[1],he[2]).applyMatrix4(boat.matrixWorld);look.set(he[0]+sin(helmYaw)*cos(helmPitch)*12,he[1]+sin(helmPitch)*12-.5*cos(helmPitch),he[2]+cos(helmYaw)*cos(helmPitch)*12).applyMatrix4(boat.matrixWorld);cam.up.set(0,1,0);}
  else{const d=curBoat.camD[mode]*boatZoom,hh=curBoat.camH[mode];
   const manualCam=mode===3||orbitYaw!==0||orbitPitch!==0;
   if(manualCam){
    const a=camH+orbitYaw,el=orbitPitch||(mode===1?.34:mode===3?.25:.26);
    const airH=max(0,boat.position.y-(S.pw+.22)),dAir=d+min(2.6,airH*.45);
    const tgtY=boat.position.y+sin(el)*dAir+(mode===3?1.2:0.9)-camDip*.55;
    camY+=(tgtY-camY)*(1-exp(-(drag?18:10)*dt));
    cam.position.set(S.x-sin(a)*cos(el)*dAir,camY,S.z-cos(a)*cos(el)*dAir);
   }else{
    const airH=max(0,boat.position.y-(S.pw+.22)),dAir=d+min(2.6,airH*.45);
    const targetY=S.pw+.22+hh+airH*.38;
    camY+=(targetY-camY)*(1-exp(-7*dt));cam.position.set(S.x-sin(camH)*dAir,camY-camDip,S.z-cos(camH)*dAir);
   }
   if(!Number.isFinite(camY))camY=boat.position.y+3;
   let low=wave(cam.position.x,cam.position.z)+.9;if(near[0])low=max(low,ground(near[0],cam.position.x,cam.position.z)+1.2);
   cam.position.y=max(cam.position.y,low);
   const f=mode===3?0:3*max(0,cos(orbitYaw));look.set(S.x+sin(camH)*f,boat.position.y+.9-camDip*.35,S.z+cos(camH)*f);
   const bank=mode===0?clamp(-S.r*.22,-.07,.07)*max(0,cos(orbitYaw)):0;cam.up.set(-sin(bank)*cos(camH),cos(bank),sin(bank)*sin(camH));}
  if(shake>.01){cam.position.x+=(random()-.5)*shake*.7;cam.position.y+=(random()-.5)*shake*.7;shake*=exp(-5*dt);}
  cam.lookAt(look);cam.fov=60+min(14,abs(spd)*.32)+boostF*8;cam.updateProjectionMatrix();
  sl.position.copy(boat.position).addScaledVector(U.sun.value,20);}
 dome.position.copy(cam.position);water.position.set(round(refX*2)/2,0,round(refZ*2)/2);
 /* HUD + context action prompt */
 if(onFoot){const islN=footIsle?footIsle.name.toUpperCase():'ISLAND',pHere=helper.active&&helper.state==='lounging';$('sp').textContent=bike.riding?`${round(abs(bike.speed)*3.6)} KM/H · ${bike.def.n.toUpperCase()}`:rest.state==='lounging'?(pHere?`${islN} · RELAXING TOGETHER`:`${islN} · RELAXING`):heldDrink?`${islN} · ${heldDrink.name.toUpperCase()} (${heldDrink.sips})`:`${islN}`+(drinkT>0?' · REFRESHED':'');}
 else $('sp').textContent=round(abs(spd)*3.6)+' KM/H'+(S.air>.3?' · '+S.air.toFixed(1)+'S':'');
 const bf=$('bf');bf.style.width=boost.toFixed(1)+'%';bf.style.background=boostOn?'#FF4D1C':boost<20?'#8E8D88':'var(--accent)';
 $('st').innerHTML=MP.on?board():`<div class="st_h"><span class="led"></span>01 // RAGE · ${drs.fps} FPS · ${drs.enabled?'RES ':'LOCK '}${round(q*100)}%</div>CASH <b class="ac">${fmtCash(cash)}</b> · BCN <b>${beacons}</b>${combo>1?' <span class="ac">×'+combo+' '+Math.ceil(comboT)+'S</span>':''}<br>ISL <b>${String(found.size).padStart(2,'0')}</b> · ${boatDamaged?'<span class="ac">HULL DAMAGED</span>':hullHp<100?'HULL '+hullHp+'%':onFoot?'ON FOOT':'BEST <b>'+best.toFixed(1)+'S</b> / <b>'+bestH.toFixed(1)+'M</b>'}`;
 const pr=findPrompt();activePrompt=pr;if($('act_p')){$('act_p').hidden=!pr;if(pr)$('act_t').textContent=pr.label;}
 const showFootSide=onFoot&&!shopOpen&&!paused&&capBoard.state==='none'&&rest.state==='none';
 if($('wh_p'))$('wh_p').hidden=!showFootSide;
 if($('call_p')){
  $('call_p').hidden=!showFootSide;
  if(showFootSide&&$('call_t')){
   $('call_t').textContent=helper.active&&helper.state==='follow'?'Send Partner to Café':helper.active&&helper.state==='shopChill'?'Call Partner Over':'Call Partner';
  }}
 if($('lounge_row')){
  const showLounge=onFoot&&!shopOpen&&!paused&&capBoard.state==='none'&&rest.state==='lounging';
  $('lounge_row').hidden=!showLounge;
  if(showLounge){
   const pHere=helper.active&&helper.state==='lounging';
   const pWalk=helper.active&&(helper.state==='walkToLounge'||helper.state==='loungeEnter'||(helper.state==='exit'&&helper.loungeTarget));
   $('part_k').textContent=pHere?'T':'H';
   $('part_t').textContent=pHere?'Sun / Sunset / Moon':pWalk?'Partner On Her Way…':'Call Partner to Relax';
   if($('view_p')){
    $('view_p').classList.toggle('on',rest.camMode==='eye');
    $('view_t').textContent=rest.camMode==='eye'?'Orbit View':'Eye View';
   }
   if($('chill_p')){
    $('chill_p').classList.toggle('on',loungeAmb.musicEnabled);
    $('chill_t').textContent=loungeAmb.musicEnabled?'Acoustic Chill: ON':'Acoustic Chill';
   }
  }}
 const bx=bea.position.x-refX,bz=bea.position.z-refZ,lx=look.x-cam.position.x,lz=look.z-cam.position.z;
 $('ar').style.transform=`rotate(${atan2(bz*lx-bx*lz,bx*lx+bz*lz)-PI/2}rad)`;$('ds').textContent=round(hypot(bx,bz))+'M';
 if((_radarT+=dt)>=.05){_radarT=0;drawRadar();}
 render();
}
const radC=$('rad'),radX=radC.getContext('2d');
const mapCv=$('map_cv'),mapX=mapCv?mapCv.getContext('2d'):null;
let mapOpen=false,mapRange=1350,mapPanX=0,mapPanZ=0,mapDrag=null;
function toggleMapUI(force){
 mapOpen=force!==undefined?force:!mapOpen;
 if($('map_ov'))$('map_ov').hidden=!mapOpen;
 if(mapOpen){mapPanX=0;mapPanZ=0;drawFullMap();}}
function coastPath(c,o,toXY,steps,pad=0){
 c.beginPath();
 for(let i=0;i<=steps;i++){
  const a=(i/steps)*PI*2,rr=edge(o,a)+pad;
  const[px,py]=toXY(o.x+cos(a)*rr,o.z+sin(a)*rr);
  if(i===0)c.moveTo(px,py);else c.lineTo(px,py);
 }
 c.closePath();}
function drawRaceRoute(c,toXY,dpr,showNums){
 if(!MP.on||!MP.gates||!MP.gates.length)return;
 c.save();
 /* Draw live tsunami crest line sweeping across the map! */
 const tw=U.uTsunami.value;
 if(tw.w>.5){
  const px=-tw.y,pz=tw.x,cx0=tw.x*tw.z,cz0=tw.y*tw.z;
  const[a1,b1]=toXY(cx0+px*2400,cz0+pz*2400),[a2,b2]=toXY(cx0-px*2400,cz0-pz*2400);
  c.strokeStyle='rgba(70,224,255,0.88)';c.lineWidth=4.5*dpr;c.beginPath();c.moveTo(a1,b1);c.lineTo(a2,b2);c.stroke();
  c.strokeStyle='rgba(255,255,255,0.82)';c.lineWidth=1.6*dpr;c.beginPath();c.moveTo(a1,b1);c.lineTo(a2,b2);c.stroke();
 }
 /* Boost rings (cyan circles) & hazards (yellow triangles) */
 for(const rg of MP.rings){const[rx,ry]=toXY(rg.x,rg.z);c.strokeStyle='#36e6ff';c.lineWidth=1.6*dpr;c.beginPath();c.arc(rx,ry,3.2*dpr,0,2*PI);c.stroke();}
 for(const hz of MP.hazards){const[hx,hy]=toXY(hz.x,hz.z);c.fillStyle='#ffd230';c.beginPath();c.moveTo(hx,hy-3*dpr);c.lineTo(hx+2.8*dpr,hy+2.5*dpr);c.lineTo(hx-2.8*dpr,hy+2.5*dpr);c.closePath();c.fill();}
 c.strokeStyle='rgba(255,140,28,0.82)';c.lineWidth=1.8*dpr;c.setLineDash([5*dpr,4*dpr]);
 c.beginPath();
 const sx=onFoot?footPos.x:S.x,sz=onFoot?footPos.z:S.z;
 const[p0x,p0y]=toXY(sx,sz);c.moveTo(p0x,p0y);
 for(let i=MP.g;i<MP.gates.length;i++){const[gx,gy]=toXY(MP.gates[i][0],MP.gates[i][1]);c.lineTo(gx,gy);}
 c.stroke();c.setLineDash([]);
 for(let i=MP.g;i<MP.gates.length;i++){
  const isCur=i===MP.g,isFin=i===MP.gates.length-1;
  const[gx,gy]=toXY(MP.gates[i][0],MP.gates[i][1]);
  const r=(isCur?6.2:isFin?5.8:4.4)*dpr;
  c.fillStyle=isFin?'#f4f1ea':isCur?'#ff4d1c':'#f0a800';
  c.beginPath();c.arc(gx,gy,r,0,2*PI);c.fill();
  c.strokeStyle=isFin?'#141413':'#fff';c.lineWidth=1.3*dpr;c.stroke();
  if(showNums){
   c.fillStyle=isFin?'#141413':'#fff';
   c.font=`700 ${round(7.5*dpr)}px "JetBrains Mono",monospace`;
   c.textAlign='center';c.textBaseline='middle';
   c.fillText(isFin?'F':String(i+1),gx,gy+.5*dpr);
  }
 }
 c.restore();}
function drawArrow(c,x,y,ang,sz,fill,stroke){
 c.save();c.translate(x,y);c.rotate(ang);
 c.beginPath();c.moveTo(0,-sz);c.lineTo(sz*.72,sz*.8);c.lineTo(0,sz*.38);c.lineTo(-sz*.72,sz*.8);c.closePath();
 c.fillStyle=fill;c.fill();if(stroke){c.strokeStyle=stroke;c.lineWidth=max(1,sz*.22);c.stroke();}
 c.restore();}
function drawRadar(){
 const rect=radC.getBoundingClientRect(),w=rect.width;if(w<4)return;
 const dpr=min(devicePixelRatio||1,2),px=round(w*dpr);if(radC.width!==px||radC.height!==px){radC.width=radC.height=px;}
 const c=radX,R0=px/2,rng=MP.on?980:onFoot?290:650,sc=R0*.88/rng,chRaw=atan2(look.x-cam.position.x,look.z-cam.position.z),ch=Number.isFinite(chRaw)?chRaw:(Number.isFinite(S.h)?S.h:0),co=cos(ch),si=sin(ch);
 const rpx=onFoot?footPos.x:(Number.isFinite(S.x)?S.x:0),rpz=onFoot?footPos.z:(Number.isFinite(S.z)?S.z:0);
 const toR=(wx,wz)=>{const dx=wx-rpx,dz=wz-rpz;return[R0-(dx*co-dz*si)*sc,R0-(dx*si+dz*co)*sc];};
 const dark=document.documentElement.dataset.theme==='dark';
 c.clearRect(0,0,px,px);c.save();c.beginPath();c.arc(R0,R0,R0-1,0,2*PI);c.clip();
 /* Tinted nautical water background for crisp map contrast */
 c.fillStyle=dark?'rgba(12,24,34,0.82)':'rgba(206,228,236,0.86)';c.fillRect(0,0,px,px);
 c.strokeStyle=dark?'rgba(242,239,233,0.16)':'rgba(20,40,52,0.16)';c.lineWidth=dpr;
 for(const f of[.33,.66]){c.beginPath();c.arc(R0,R0,R0*.88*f,0,2*PI);c.stroke();}
 c.beginPath();c.moveTo(R0,R0*.12);c.lineTo(R0,R0*1.88);c.moveTo(R0*.12,R0);c.lineTo(R0*1.88,R0);c.stroke();
 /* Forward FOV sight wedge */
 c.fillStyle=dark?'rgba(242,239,233,0.08)':'rgba(20,40,52,0.07)';
 c.beginPath();c.moveTo(R0,R0);c.arc(R0,R0,R0*.88,-PI*.5-.46,-PI*.5+.46);c.closePath();c.fill();
 /* True coastline islands from global spec() grid (+ red keep-out ring during races!) */
 const ci0=floor(rpx/CELL),cj0=floor(rpz/CELL),cr=Math.ceil((rng+180)/CELL);
 for(let ci=ci0-cr;ci<=ci0+cr;ci++)for(let cj=cj0-cr;cj<=cj0+cr;cj++){
  const o=spec(ci,cj);if(!o)continue;
  const[ix,iy]=toR(o.x,o.z);if(hypot(ix-R0,iy-R0)>R0+o.r*1.4*sc)continue;
  const disc=found.has(ci+','+cj);
  coastPath(c,o,toR,16,0);
  c.fillStyle=disc?'rgba(32,148,84,0.72)':dark?'rgba(156,166,158,0.52)':'rgba(112,126,118,0.48)';c.fill();
  c.strokeStyle='#d7b87e';c.lineWidth=max(1.2*dpr,2.2*dpr*(rng<400?1.3:.8));c.stroke();
  if(MP.on){coastPath(c,o,toR,16,9.5);c.strokeStyle='rgba(255,68,38,0.68)';c.lineWidth=1.1*dpr;c.setLineDash([3*dpr,3*dpr]);c.stroke();c.setLineDash([]);}
  const[dx,dy]=toR(o.dockX,o.dockZ);c.fillStyle='#FF4D1C';c.beginPath();c.arc(dx,dy,2.3*dpr,0,2*PI);c.fill();
 }
 /* ramps & buoys */
 c.fillStyle=dark?'#F2EFE9':'#141413';for(const r of ramps){const[rx,ry]=toR(r.x,r.z);if(hypot(rx-R0,ry-R0)<R0){c.fillRect(rx-2.2*dpr,ry-2.2*dpr,4.4*dpr,4.4*dpr);}}
 for(const b of buoys){const[ux,uy]=toR(b.x,b.z);if(hypot(ux-R0,uy-R0)<R0){c.fillStyle=b.redSide?'#FF4D1C':'#18A957';c.beginPath();c.arc(ux,uy,1.8*dpr,0,2*PI);c.fill();}}
 /* full race route line & numbered gates */
 if(MP.on)drawRaceRoute(c,toR,dpr,true);
 else{
  /* single free-roam beacon (clamped to rim) */
  let[bx,by]=toR(bea.position.x,bea.position.z),dx=bx-R0,dy=by-R0,d=hypot(dx,dy),lim=R0*.84;if(d>lim){bx=R0+dx/d*lim;by=R0+dy/d*lim;}
  c.fillStyle=goldBeacon?'#FFC830':'#FF4D1C';c.beginPath();c.moveTo(bx,by-5*dpr);c.lineTo(bx+4.4*dpr,by);c.lineTo(bx,by+5*dpr);c.lineTo(bx-4.4*dpr,by);c.closePath();c.fill();c.strokeStyle='#fff';c.lineWidth=dpr;c.stroke();
 }
 /* remote multiplayer players (directional arrows, clamped to rim!) */
 if(mpNet.isActive())for(const[,p]of mpNet.getPeers()){if(!p.validOut)continue;const q=p.out,rf=(q.flags&FLAG_ON_FOOT)!==0;let[gx,gy]=toR(rf?q.px:q.bx,rf?q.pz:q.bz),dx=gx-R0,dy=gy-R0,d=hypot(dx,dy),lim=R0*.86;if(d>lim){gx=R0+dx/d*lim;gy=R0+dy/d*lim;}drawArrow(c,gx,gy,ch-(rf?q.pyaw:q.bh),4.5*dpr,PEER_COLORS[clamp(q.colorIdx|0,0,PEER_COLORS.length-1)],'#fff');}
 /* boat icon on radar while exploring on foot */
 if(onFoot){const[bx2,by2]=toR(S.x,S.z);c.fillStyle='#18A957';c.beginPath();c.arc(bx2,by2,3.8*dpr,0,2*PI);c.fill();c.strokeStyle='#fff';c.lineWidth=1.2*dpr;c.stroke();}
 /* player boat / explorer arrow */
 drawArrow(c,R0,R0,ch-(onFoot?footYaw:S.h),5.8*dpr,dark?'#F2EFE9':'#141413',dark?'#141413':'#fff');
 /* cardinal N + range scale */
 const nx=R0+si*(R0*.82),ny=R0-co*(R0*.82);c.fillStyle=dark?'#fff':'#141413';c.font=`700 ${round(8.5*dpr)}px "JetBrains Mono",monospace`;c.textAlign='center';c.textBaseline='middle';c.fillText('N',nx,ny);
 c.fillStyle=dark?'rgba(242,239,233,0.72)':'rgba(20,30,36,0.76)';c.font=`600 ${round(6.8*dpr)}px "JetBrains Mono",monospace`;c.fillText(rng+'M · MAP',R0,px-8*dpr);
 c.restore();
 if(mapOpen)drawFullMap();}
function drawFullMap(){
 if(!mapCv||!mapX||!mapOpen)return;
 const rect=mapCv.getBoundingClientRect();if(rect.width<10||rect.height<10)return;
 const dpr=min(devicePixelRatio||1,2),pw=round(rect.width*dpr),ph=round(rect.height*dpr);
 if(mapCv.width!==pw||mapCv.height!==ph){mapCv.width=pw;mapCv.height=ph;}
 const c=mapX,cx=pw/2,cy=ph/2,sc=min(pw,ph)*.46/mapRange;
 const rpx=(onFoot?footPos.x:S.x)+mapPanX,rpz=(onFoot?footPos.z:S.z)+mapPanZ;
 /* North-Up nautical chart: +X right? Wait: atan2(look.x,look.z) has +Z forward (North), -X East in right-handed cam! Use standard consistent screen mapping: North (+Z) UP, East (-X) RIGHT! */
 const toM=(wx,wz)=>[cx-(wx-rpx)*sc,cy-(wz-rpz)*sc];
 const dark=document.documentElement.dataset.theme==='dark';
 if($('map_rng'))$('map_rng').textContent=mapRange>=1000?(mapRange/1000).toFixed(1)+' KM':mapRange+' M';
 if($('map_eye'))$('map_eye').textContent=MP.on?`RACE CHART · ${RACE_LEVELS[clamp(MP.level|0,0,RACE_LEVELS.length-1)].tag} · ISLANDS OFF-LIMITS`:'NAUTICAL CHART · NORTH UP';
 if($('map_title'))$('map_title').textContent=onFoot&&footIsle?footIsle.name:'Solis Archipelago';
 c.clearRect(0,0,pw,ph);
 c.fillStyle=dark?'#0c1a25':'#cfe5ee';c.fillRect(0,0,pw,ph);
 /* subtle lat/lon grid */
 const gStep=mapRange>1800?500:250;
 c.strokeStyle=dark?'rgba(180,220,240,0.09)':'rgba(20,56,74,0.10)';c.lineWidth=dpr;
 const x0=floor((rpx-pw/(2*sc))/gStep)*gStep,x1=rpx+pw/(2*sc);
 const z0=floor((rpz-ph/(2*sc))/gStep)*gStep,z1=rpz+ph/(2*sc);
 c.beginPath();
 for(let gx=x0;gx<=x1;gx+=gStep){const[sx]=toM(gx,rpz);c.moveTo(sx,0);c.lineTo(sx,ph);}
 for(let gz=z0;gz<=z1;gz+=gStep){const[,sy]=toM(rpx,gz);c.moveTo(0,sy);c.lineTo(pw,sy);}
 c.stroke();
 /* every island in chart bounds from global spec() grid */
 const ci0=floor(rpx/CELL),cj0=floor(rpz/CELL),cr=Math.ceil((max(pw,ph)/(2*sc)+200)/CELL);
 for(let ci=ci0-cr;ci<=ci0+cr;ci++)for(let cj=cj0-cr;cj<=cj0+cr;cj++){
  const o=spec(ci,cj);if(!o)continue;
  const[ix,iy]=toM(o.x,o.z);
  if(ix<-120*dpr||ix>pw+120*dpr||iy<-120*dpr||iy>ph+120*dpr)continue;
  const disc=found.has(ci+','+cj);
  /* shallow reef halo */
  coastPath(c,o,toM,28,22);c.fillStyle=dark?'rgba(32,120,136,0.22)':'rgba(64,178,192,0.25)';c.fill();
  /* true island land + sand beach border */
  coastPath(c,o,toM,28,0);
  c.fillStyle=disc?'rgba(38,148,88,0.82)':dark?'rgba(128,142,134,0.68)':'rgba(132,146,136,0.62)';c.fill();
  c.strokeStyle='#dfc082';c.lineWidth=2.6*dpr;c.stroke();
  if(MP.on){coastPath(c,o,toM,28,9.5);c.strokeStyle='rgba(255,68,38,0.82)';c.lineWidth=1.5*dpr;c.setLineDash([5*dpr,4*dpr]);c.stroke();c.setLineDash([]);}
  const[dx,dy]=toM(o.dockX,o.dockZ);c.fillStyle='#FF4D1C';c.beginPath();c.arc(dx,dy,3.2*dpr,0,2*PI);c.fill();
  c.fillStyle=dark?'#f2efe9':'#141413';c.font=`600 ${round(9.5*dpr)}px "JetBrains Mono",monospace`;c.textAlign='center';c.textBaseline='middle';
  c.fillText(o.name,ix,iy);
 }
 /* loaded shop/chest markers */
 for(const o of isles.values())if(o.spots){
  for(const sp of o.spots){
   if(sp.type==='rest')continue;
   if(sp.type==='chest'&&looted.has(sp.id))continue;
   if(sp.type==='lookout'&&lookouts.has(sp.id))continue;
   const[sx,sy]=toM(sp.x,sp.z);
   if(sx<0||sx>pw||sy<0||sy>ph)continue;
   c.fillStyle=sp.type==='chest'?'#ffc830':sp.type==='lookout'?'#42c5ff':'#f2efe9';
   c.beginPath();c.arc(sx,sy,2.4*dpr,0,2*PI);c.fill();
  }
 }
 /* ramps & buoys */
 c.fillStyle=dark?'#f2efe9':'#141413';
 for(const r of ramps){const[rx,ry]=toM(r.x,r.z);if(rx>=0&&rx<=pw&&ry>=0&&ry<=ph)c.fillRect(rx-3*dpr,ry-3*dpr,6*dpr,6*dpr);}
 if(MP.on)drawRaceRoute(c,toM,dpr,true);
 else{
  const[bx,by]=toM(bea.position.x,bea.position.z);
  c.fillStyle=goldBeacon?'#FFC830':'#FF4D1C';
  c.beginPath();c.moveTo(bx,by-7*dpr);c.lineTo(bx+6*dpr,by);c.lineTo(bx,by+7*dpr);c.lineTo(bx-6*dpr,by);c.closePath();c.fill();c.strokeStyle='#fff';c.lineWidth=1.4*dpr;c.stroke();
 }
 /* remote friends with names */
 if(mpNet.isActive())for(const[,p]of mpNet.getPeers()){
  if(!p.validOut)continue;const q=p.out,rf=(q.flags&FLAG_ON_FOOT)!==0;
  const[gx,gy]=toM(rf?q.px:q.bx,rf?q.pz:q.bz),col=PEER_COLORS[clamp(q.colorIdx|0,0,PEER_COLORS.length-1)];
  drawArrow(c,gx,gy,-(rf?q.pyaw:q.bh),6.5*dpr,col,'#fff');
  c.fillStyle=dark?'#fff':'#141413';c.font=`600 ${round(8.5*dpr)}px "JetBrains Mono",monospace`;c.textAlign='center';c.textBaseline='bottom';
  c.fillText(String(p.name||'Sailor').slice(0,12),gx,gy-8*dpr);
 }
 if(onFoot){const[bx2,by2]=toM(S.x,S.z);c.fillStyle='#18A957';c.beginPath();c.arc(bx2,by2,4.5*dpr,0,2*PI);c.fill();c.strokeStyle='#fff';c.lineWidth=1.4*dpr;c.stroke();}
 /* local player */
 const[px0,py0]=toM(onFoot?footPos.x:S.x,onFoot?footPos.z:S.z);
 drawArrow(c,px0,py0,-(onFoot?footYaw:S.h),7.5*dpr,dark?'#f2efe9':'#141413',dark?'#141413':'#fff');
 /* North compass rose */
 c.fillStyle=dark?'#f2efe9':'#141413';c.font=`700 ${round(11*dpr)}px "JetBrains Mono",monospace`;c.textAlign='center';c.textBaseline='middle';
 c.fillText('N',pw-22*dpr,18*dpr);
 drawArrow(c,pw-22*dpr,34*dpr,0,6.5*dpr,'#ff4d1c','#fff');}
radC.onclick=e=>{e.stopPropagation();start();toggleMapUI();};
if($('map_x'))$('map_x').onclick=()=>toggleMapUI(false);
if($('map_ov'))$('map_ov').addEventListener('click',e=>{if(e.target===$('map_ov'))toggleMapUI(false);});
if($('map_zin'))$('map_zin').onclick=()=>{mapRange=max(320,round(mapRange*.7));drawFullMap();};
if($('map_zout'))$('map_zout').onclick=()=>{mapRange=min(4200,round(mapRange*1.4));drawFullMap();};
if($('map_ctr'))$('map_ctr').onclick=()=>{mapPanX=0;mapPanZ=0;drawFullMap();};
if(mapCv){
 mapCv.addEventListener('pointerdown',e=>{mapDrag={x:e.clientX,y:e.clientY,px:mapPanX,pz:mapPanZ};mapCv.setPointerCapture(e.pointerId);});
 mapCv.addEventListener('pointermove',e=>{if(!mapDrag)return;const rect=mapCv.getBoundingClientRect(),sc=min(rect.width,rect.height)*.46/mapRange;mapPanX=mapDrag.px+(e.clientX-mapDrag.x)/sc;mapPanZ=mapDrag.pz+(e.clientY-mapDrag.y)/sc;drawFullMap();});
 mapCv.addEventListener('pointerup',()=>{mapDrag=null;});mapCv.addEventListener('pointercancel',()=>{mapDrag=null;});
 mapCv.addEventListener('wheel',e=>{e.preventDefault();mapRange=clamp(round(mapRange*(e.deltaY>0?1.18:.85)),320,4200);drawFullMap();},{passive:false});
}
addEventListener('keydown',e=>{if(e.code==='Tab'&&started){e.preventDefault();toggleMapUI();}});
R.domElement.addEventListener('webglcontextlost',()=>toast('Graphics reset'));
R.domElement.addEventListener('webglcontextrestored',()=>{dirty=true;setTime(tod);});
/* ===== wind: panel, gust streaks, palm sway, flag flutter, boat drift, sound ===== */
const WIND=[['Calm',0],['Breeze',35],['Windy',65],['Gale',100]],WX=.8,WZ=.6;
const wdp=document.createElement('div');wdp.id='wdpop';wdp.hidden=true;
wdp.innerHTML='<div class="rh"><div class="rfq" id="wd_pct"></div><div class="rinfo"><div class="rnm" id="wd_nm"></div><div class="rsub">Wind strength</div></div></div><div class="rnav" id="wd_btns"></div><div class="rrow"><button id="wd_dn">−</button><span class="rlbl">Wind</span><input id="wd_sl" type="range" min="0" max="100" step="5"><button id="wd_up">+</button></div>';
$('wpop').after(wdp);
function setWind(v,quiet){
 if(typeof MP!=='undefined'&&MP.on&&!_raceSeaOverride){if(!quiet)toast('Wind locked during race!');return;}
 windStr=clamp(round(v*20)/20,0,1);U.windStr.value=windStr;
 if(!quiet&&typeof syncMpWorld==='function')syncMpWorld();
 const pct=round(windStr*100),near=WIND.reduce((a,b)=>abs(b[1]-pct)<abs(a[1]-pct)?b:a);
 $('wd_pct').textContent=pct+'%';$('wd_nm').textContent=near[0];$('wd_sl').value=pct;
 $('wd_btns').innerHTML='';for(const[n,p]of WIND){const b=document.createElement('button');b.textContent=n;b.classList.toggle('act',near[1]===p);b.onclick=()=>{start();setWind(p/100);};$('wd_btns').appendChild(b);}
 if(!quiet){save();toast(`Wind: ${near[0]} (${pct}%)`);}}
$('bt_n').onclick=e=>{e.currentTarget.blur();start();if(typeof MP!=='undefined'&&MP.on){toast('Wind locked during race!');return;}const open=wdp.hidden;toggleWaveUI(false);toggleRadioUI(false);wdp.hidden=!open;};
$('wd_sl').oninput=e=>setWind(+e.target.value/100,true);$('wd_sl').onchange=()=>setWind(windStr);
$('wd_dn').onclick=()=>setWind(windStr-.1);$('wd_up').onclick=()=>setWind(windStr+.1);
addEventListener('keydown',e=>{if(e.code==='KeyN'&&!e.repeat){if(typeof MP!=='undefined'&&MP.on){toast('Wind locked during race!');return;}const p=WIND.find(x=>x[1]/100>windStr+.01)||WIND[0];setWind(p[1]/100);}});
const sway=(mat,key,body)=>{mat.onBeforeCompile=sh=>{sh.uniforms.uT=U.t;sh.uniforms.uW=U.windStr;sh.vertexShader='uniform float uT,uW;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n'+body);};mat.customProgramCacheKey=()=>key;mat.needsUpdate=true;};
const PALM=`#ifdef USE_INSTANCING
 vec3 wl=normalize(vec3(.8,0.,.6)*mat3(instanceMatrix));float ph=uT*2.2-(instanceMatrix[3].x*.8+instanceMatrix[3].z*.6)*.25;
 float h=clamp(position.y/6.15,0.,1.);transformed+=wl*h*h*uW*(.75+.3*sin(ph)+.12*sin(ph*2.7))*1.2;
`;
sway(trunkM,'wt',PALM+'#endif');
leafM.onBeforeCompile=sh=>{
 sh.uniforms.uT=U.t;sh.uniforms.uW=U.windStr;sh.uniforms.uSunL=U.sun;sh.uniforms.uSunCL=U.sunC;sh.uniforms.uNtL=U.night;
 sh.vertexShader='uniform float uT,uW;varying vec3 vLfW;\n'+sh.vertexShader.replace(
  '#include <begin_vertex>',
  '#include <begin_vertex>\n'+PALM+` float ld=length(position.xz-vec2(1.75,0.));transformed+=wl*ld*uW*.32;
  transformed.y+=sin(uT*(4.+8.*uW)+ld*2.8+position.x*3.6)*ld*.075*uW;
  #endif`
 ).replace(
  '#include <project_vertex>',
  '#include <project_vertex>\n#ifdef USE_INSTANCING\nvLfW=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;\n#else\nvLfW=(modelMatrix*vec4(transformed,1.)).xyz;\n#endif'
 );
 sh.fragmentShader='uniform vec3 uSunL,uSunCL;uniform float uNtL;varying vec3 vLfW;\n'+sh.fragmentShader.replace(
  '#include <emissivemap_fragment>',
  `#include <emissivemap_fragment>
   /* Warm sunlit backlit subsurface translucency glowing through feathery palm fronds (like ref photo 1!) */
   vec3 vToC=normalize(cameraPosition-vLfW);
   float backL=pow(max(dot(vToC,-uSunL),0.),2.6)*(1.-uNtL*.9);
   totalEmissiveRadiance+=diffuseColor.rgb*uSunCL*(.06+backL*.48);`
 );
};
leafM.customProgramCacheKey=()=>'palm_leaf_sss_v2';leafM.needsUpdate=true;
const swaySSS=(mat,key,body,sssStr)=>{mat.onBeforeCompile=sh=>{sh.uniforms.uT=U.t;sh.uniforms.uW=U.windStr;sh.uniforms.uSunF=U.sun;sh.uniforms.uSunCF=U.sunC;sh.uniforms.uNtF=U.night;sh.vertexShader='uniform float uT,uW;varying vec3 vFolW;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n'+body).replace('#include <project_vertex>','#include <project_vertex>\n#ifdef USE_INSTANCING\nvFolW=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;\n#else\nvFolW=(modelMatrix*vec4(transformed,1.)).xyz;\n#endif');sh.fragmentShader='uniform vec3 uSunF,uSunCF;uniform float uNtF;varying vec3 vFolW;\n'+sh.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>\nfloat fSSS=pow(max(dot(normalize(cameraPosition-vFolW),-uSunF),0.),2.5)*(1.-uNtF*.9);\ntotalEmissiveRadiance+=diffuseColor.rgb*uSunCF*(fSSS*${sssStr.toFixed(2)});`);};mat.customProgramCacheKey=()=>key;mat.needsUpdate=true;};
swaySSS(bushM,'wb_sss_v1',`#ifdef USE_INSTANCING
 transformed+=normalize(vec3(.8,0.,.6)*mat3(instanceMatrix))*max(0.,position.y+.15)*uW*.22*(.7+.3*sin(uT*4.8+instanceMatrix[3].x*.6+position.y*3.));
#endif`,0.34);
swaySSS(hardCanopyM,'whc_sss_v1',`#ifdef USE_INSTANCING
 vec3 wlh=normalize(vec3(.8,0.,.6)*mat3(instanceMatrix));
 float fh=clamp((position.y-2.2)/2.2,0.,1.);
 transformed+=wlh*fh*uW*.42*(.72+.28*sin(uT*2.8+instanceMatrix[3].x*.35+position.x*1.8));
#endif`,0.30);
sway(grassTuftM,'wgr',`#ifdef USE_INSTANCING
 vec3 wpG=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz;
 float distG=distance(cameraPosition,wpG);
 float lodG=1.-smoothstep(52.,118.,distG);
 transformed*=lodG;
 vec3 wlg=normalize(vec3(.8,0.,.6)*mat3(instanceMatrix));
 float gh=clamp(position.y/.75,0.,1.);
 float wWave=sin(uT*(3.5+4.5*uW)-dot(wpG.xz,vec2(.35,.25)));
 transformed+=wlg*gh*gh*(.14+.42*uW)*(.65+.35*wWave);
#endif`);
const CLOTH='transformed.y+=sin(uT*9.+position.x*3.+position.z*2.)*.09*uW*uW;';
sway(awningM,'wa',CLOTH);sway(thatchM,'wh',CLOTH.replace('.09','.04'));
const flags=[];scene.traverse(o=>{if(o.material&&o.material.map===flagT){o.userData.r0=o.rotation.y;flags.push(o);}});
let windGain=null,windBand=null;
function windSand(w){const c=onFoot?footPos:S;let o=null;
 for(const i of isles.values())if(hypot(c.x-i.x,c.z-i.z)<i.r*1.5+30){o=i;break;}
 if(!o){blown=0;return;}
 for(;blown>=1;blown--){const x=c.x+random()*30-15,z=c.z+random()*30-15,y=footGround(o,x,z);
  if(y<.3||footSurfType(o,x,z,0)!=='sand')continue;
  const v=(2.5+4*random())*w*windG,h=random()*.14,up=.2+random()*w;
  for(let k=0;k<4;k++)sandGrain(x-WX*k*.12+random()*.08,y+.02+h,z-WZ*k*.12+random()*.08,WX*v,up,WZ*v,y,.035+random()*.03);}}
walker.rotation.order=helperWalker.rotation.order='YXZ';
function windBody(dt,moving){const k=windStr*windStr*windG;
 /* Captain uses skeletal wind-gust bracing inside applyHumanEnvAwareness (zero stiff plank tilt!) */
 if(men[0]&&men[0].isGLB&&men[0].humanRig){walker.rotation.x=0;walker.rotation.z=0;}
 else{walker.rotation.x=crashFallT<=0?-(WX*sin(footYaw)+WZ*cos(footYaw))*k*.14:0;walker.rotation.z=crashFallT<=0?(WX*cos(footYaw)-WZ*sin(footYaw))*k*.11:0;}
 if(helper.active){const hy=helperWalker.rotation.y;helperWalker.rotation.x=-(WX*sin(hy)+WZ*cos(hy))*k*.09;helperWalker.rotation.z=(WX*cos(hy)-WZ*sin(hy))*k*.07;}
 else{helperWalker.rotation.x=helperWalker.rotation.z=0;}
 if(moving){footPos.x+=WX*k*.45*dt;footPos.z+=WZ*k*.45*dt;walker.position.copy(footPos);}}
function windTick(dt){const w=windStr,afloat=shore(S.x,S.z)>2;windG=1+.35*sin(time*.9)*sin(time*.37);
 windHeel=w*w*(afloat?-(WX*cos(S.h)-WZ*sin(S.h))*.11*windG*(curBoat.windHeelMul||1)+.025*sin(time*2.3)*(curBoat.windHeelMul||1):0);
 if(!onFoot)walker.rotation.x=walker.rotation.z=0;
 if(!paused){blown+=dt*150*w*w*windG;windSand(w);
 for(const f of flags)f.rotation.y=f.userData.r0+sin(time*(3+9*w))*.3*w;
 if(activeFlagMesh)activeFlagMesh.rotation.y=(activeFlagMesh.userData.r0||0)+sin(time*(3+9*w))*.3*w;
  if(!onFoot&&!boatAuto&&shore(S.x,S.z)>4){const dm=curBoat.windDriftMul||1;S.x+=WX*w*w*1.2*dm*dt;S.z+=WZ*w*w*1.2*dm*dt;}}
 if(AC&&!windGain){const b=AC.createBuffer(1,AC.sampleRate*2,AC.sampleRate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
  const n=AC.createBufferSource();n.buffer=b;n.loop=true;windBand=AC.createBiquadFilter();windBand.type='bandpass';windBand.Q.value=.8;windGain=AC.createGain();windGain.gain.value=0;n.connect(windBand);windBand.connect(windGain);windGain.connect(AC.destination);n.start();}
 if(windGain){const g=windG;windGain.gain.setTargetAtTime(muted||paused?0:w*w*.16*g,AC.currentTime,.2);windBand.frequency.setTargetAtTime(300+500*w*g,AC.currentTime,.3);}}
/* Stream real CC0 Poly Haven photogrammetry PBR textures & 3D scans (rock_boulder_dry, palm_bark, leafy_grass, coast_sand_01, weathered_planks, plastered_wall, roof_tiles, stone_wall, boulder_01, fern_02) */
function applyPBRMaps(mat,maps,normScale=1.15){
 if(maps.diff)mat.map=maps.diff;
 if(maps.nor){mat.normalMap=maps.nor;mat.normalScale=new T.Vector2(normScale,normScale);}
 if(maps.rough){mat.roughnessMap=maps.rough;mat.roughness=1.0;}
 mat.needsUpdate=true;
}
function startPolyHavenStream(){
 return new Promise(resolve=>streamPolyHavenTextures((key,maps)=>{
  if(key==='rock'){
   applyPBRMaps(rockM,maps,1.35);
   if(maps.diff&&isleShaderRef&&isleShaderRef.uniforms.rD)isleShaderRef.uniforms.rD.value=maps.diff;
  }else if(key==='bark'){
   applyPBRMaps(trunkM,maps,1.25);
  }else if(key==='sand'){
   applyPBRMaps(isleMat,maps,.92);
   applyPBRMaps(dM,maps,.92);
   if(maps.disp){uSandH.value=maps.disp;}
   if(maps.diff)sandBerm.material.map=maps.diff;
   if(maps.nor){sandBerm.material.normalMap=maps.nor;sandBerm.material.normalScale=new T.Vector2(.95,.95);}
   sandBerm.material.needsUpdate=true;
  }else if(key==='grass'){
   if(maps.diff&&isleShaderRef&&isleShaderRef.uniforms.gD)isleShaderRef.uniforms.gD.value=maps.diff;
  }else if(key==='wood'){
   applyPBRMaps(pierWoodM,maps,1.15);
   applyPBRMaps(woodIntM,maps,.95);
   applyPBRMaps(propKit.oakDarkM,maps,1.0);
   applyPBRMaps(propKit.teakPropM,maps,.85);
   applyPBRMaps(loungeKit.teakM,maps,.85);
  }else if(key==='timber'){
   applyPBRMaps(loungeKit.oakM,maps,1.1);
  }else if(key==='plaster'){
   applyPBRMaps(plasterM,maps,.95);
   if(maps.diff){lhWhiteM.map=maps.diff;lhWhiteM.needsUpdate=true;}
  }else if(key==='terra'){
   applyPBRMaps(terraM,maps,1.25);
  }else if(key==='stone'){
   applyPBRMaps(stoneM,maps,1.25);
  }
 },(n)=>{if(n>0)console.log(`[PolyHaven] Upgraded ${n} real CC0 PBR texture sets!`);resolve(n);}));
}

/* === ZERO-LAG STAGED PRELOADER WITH LIVE PROGRESS BAR & GPU SHADER WARMUP === */
function setLoadUI(pct,msg){
 const p=clamp(round(pct),0,100);
 if($('ld_bar'))$('ld_bar').style.width=p+'%';
 if($('ld_pct'))$('ld_pct').textContent=p+'%';
 if($('ld_msg')&&msg)$('ld_msg').textContent=msg;}
const raceTimeout=(pr,ms)=>Promise.race([pr,new Promise(r=>setTimeout(r,ms))]);
const nextFrame=()=>new Promise(r=>requestAnimationFrame(()=>r()));

async function runPreloader(){
 const skipTimer=setTimeout(()=>{if(!bootReady&&$('ld_skip'))$('ld_skip').hidden=false;},5200);
 setLoadUI(8,'Initializing ocean & PBR texture bundle…');
 loadSave();switchBoat(activeBoatId,true);setWaveStr(waveStr,true);setWind(windStr,true);setQuality(qIdx,true);
 tod=todMode%3;if(todMode===3)autoT=tod;applySky(todMode===3?autoT:todMode,false);syncBar();setRadio(radIdx,true);
 S.y=S.pw=wave(0,0);
 await nextFrame();

 setLoadUI(24,'Sculpting Solis Atoll harbor & shoreline…');
 const isleReady=new Promise(res=>{
  if(isles.size>0)res();
  else _firstIsleCb=res;
 });
 stream();
 await raceTimeout(isleReady,3500);
 setLoadUI(46,'Loading Captain, Partner & MoCap animations…');
 await nextFrame();

 npcMgr.startLoadingGLBs();
 birdMgr.startLoadingGLBs();
 await raceTimeout(tryAutoGLB(),4000);
 setLoadUI(70,'Streaming 2K photogrammetry sand & textures…');
 await nextFrame();

 await raceTimeout(startPolyHavenStream(),2600);
 setLoadUI(86,'Compiling WebGL shaders & sky reflections…');
 await nextFrame();

 applySky(todMode===3?autoT:todMode,true);
 try{R.compile(scene,cam);}catch(e){}
 setLoadUI(95,'Warming GPU pipeline for smooth launch…');
 for(let w=0;w<3;w++){
  await nextFrame();
  near=[...isles.values()].sort((a,b)=>hypot(a.x-S.x,a.z-S.z)-a.r-hypot(b.x-S.x,b.z-S.z)+b.r).slice(0,6);
  U.isl.value.forEach((v,i)=>{const o=near[i];o?v.set(o.x,o.z,o.r,o.s):v.set(1e6,1e6,1,0);});
  boat.position.set(S.x,S.y+.22,S.z);boat.updateMatrixWorld();U.boatInv.value.copy(boat.matrixWorld).invert();
  dome.position.copy(cam.position);water.position.set(round(S.x*2)/2,0,round(S.z*2)/2);
  render();
 }
 clearTimeout(skipTimer);
 setLoadUI(100,'Ready · Zero-lag launch');
 bootReady=true;
 if($('ld_skip'))$('ld_skip').hidden=true;
 if($('go_btn')){$('go_btn').disabled=false;$('go_btn').textContent='Cast Off →';}
 if(!loopStarted){loopStarted=true;last=performance.now();requestAnimationFrame(loop);}
}
runPreloader();
}
