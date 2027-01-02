import * as THREE from 'three';

const { hypot, PI } = Math;

/* Gerstner swells, shared by GPU and physics: [dx, dz, k, amplitude, omega] */
export const W = [
  [0.2, 1, 62, 0.09],
  [-0.5, 0.8, 38, 0.095],
  [0.9, 0.5, 23, 0.095],
  [-0.9, 0.3, 15, 0.085],
  [0.4, -0.9, 9, 0.07],
  [0.7, 0.7, 30, 0.065],
  [-0.2, 1, 12.5, 0.07],
  [1, -0.1, 6.5, 0.055],
  [-0.7, -0.5, 4.3, 0.045],
].map(([x, z, L, s]) => {
  const l = hypot(x, z);
  const k = (2 * PI) / L;
  return [x / l, z / l, k, s / k, Math.sqrt(9.8 * k)];
});

const G = W.map(
  ([x, z, k, a, w]) =>
    `g(vec2(${x.toFixed(5)},${z.toFixed(5)}),${k.toFixed(5)},${a.toFixed(5)},${w.toFixed(5)},p,m,d,tx,bz);`
).join('');

/* GTA IV / RAGE Atmospheric Time-of-Day Presets:
 * [sunDir, sunColor, zenith, horizon, nightAmt, sunIntensity, exposure, hemiSky, hemiGround]
 */
export const TOD = [
  // 0: Liberty Crisp Morning — bright warm key, deep coastal sky, atmospheric horizon mist
  [[0.46, 0.44, 0.77], '#ffeed4', '#1d549c', '#b6cadc', 0, 2.35, 0.88, '#90b8df', '#223847'],
  // 1: Iconic GTA IV Liberty Sunset — low amber sun, slate-indigo zenith, burnt-orange horizon haze
  [[0.26, 0.115, 0.96], '#ff8030', '#1c294d', '#de814c', 0, 2.65, 1.04, '#e3996b', '#1b2330'],
  // 2: Liberty Harbor Night — cool steel moonlight, deep midnight sky, vivid sodium pier lights
  [[-0.3, 0.38, 0.87], '#93b6e8', '#020611', '#0e1f38', 1, 0.92, 1.32, '#2c4a75', '#060c14'],
];

export const SKY = `uniform float t,night,moonVis;uniform vec3 sun,moon,sunC,zen,hor,deep,shal;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=p*2.03+17.1;a*=.5;}return s;}
vec3 sky(vec3 d){
 float y=max(d.y,0.),s=max(dot(d,sun),0.),dayF=1.-smoothstep(.35,.85,night);
 // Rayleigh + Mie-inspired atmospheric horizon band (GTA IV iconic hazy sky depth)
 vec3 c=mix(hor,zen,pow(y,.46));
 float mie=pow(1.-y,4.2);
 c+=mix(hor,sunC,.6)*mie*(.16+pow(s,3.)*.40)*(1.-night*.68);
 // Radiant Sun corona + crisp solar disc (clearly visible during Day & Sunset)
 c+=sunC*(pow(s,10.)*.26+pow(s,88.)*.74+pow(s,420.)*2.0)*dayF;
 float sunDisc=smoothstep(.99895,.99945,s)*dayF;
 c+=sunC*sunDisc*22.;
 // Twinkling starfield at night
 if(night>.35){
  vec3 q=d*220.;vec3 i=floor(q);
  float stTw=.75+.25*sin(t*2.4+h21(i.xz+i.y*5.1)*6.28);
  c+=step(.987,h21(i.xy+i.z*7.31))*(1.-smoothstep(0.,.45,length(fract(q)-.5)))*2.6*stTw*smoothstep(.35,.75,night)*smoothstep(0.,.1,d.y);
 }
 // Realistic cratered silver Moon: stays well below bloom threshold at night so dark lunar maria stay crisp, never blinding!
 float mDot=dot(d,moon);
 vec3 moonTint=mix(vec3(.92,.95,1.0),vec3(.88,.93,1.0),night);
 float mHalo=pow(max(mDot,0.),28.)*(.025+night*.075)+pow(max(mDot,0.),160.)*(.05+night*.16);
 c+=moonTint*mHalo*moonVis*(.28+.72*night);
 float mDiscOut=0.;
 if(mDot>.9982&&moonVis>.01){
  vec3 mR=normalize(cross(vec3(0.,1.,0.),moon));
  vec3 mU=cross(moon,mR);
  vec2 mp=vec2(dot(d,mR),dot(d,mU))/.027;
  float mr=length(mp);
  if(mr<1.02){
   float mDisc=1.-smoothstep(.90,1.0,mr);
   float mZ=sqrt(max(0.,1.-mr*mr));
   vec3 mN=normalize(vec3(mp,mZ));
   // High-contrast lunar maria (dark basalt basins) & craters
   float maria=vn(mp*2.4+vec2(2.7,1.3))*.62+vn(mp*5.6+vec2(8.1,4.2))*.38;
   float craters=vn(mp*14.0+vec2(1.9,6.4));
   float alb=.44+.56*smoothstep(.28,.74,maria)-.16*smoothstep(.62,.88,craters);
   vec3 phaseL=normalize(mix(vec3(-.72,.26,.64),vec3(.12,.10,.98),smoothstep(.25,.75,night)));
   float lit=smoothstep(-.12,.52,dot(mN,phaseL));
   float limb=.70+.30*mZ;
   vec3 mCol=moonTint*alb*limb*(mix(.92,1.38,night)*lit+night*.07);
   float mOp=mDisc*moonVis*mix(lit*.68,1.0,night);
   c=mix(c,mCol+c*(1.-night)*.36,clamp(mOp,0.,1.));
   mDiscOut=mOp;
  }
 }
 if(d.y>0.){
  // Low cumulus + high wispy cirrus cloud strata
  vec2 p=d.xz/(d.y+.14)*1.45+vec2(t*.009,t*.004);
  float n=fbm(p),k=smoothstep(.46,.79,n);
  float l=clamp((n-fbm(p+sun.xz*.22))*3.8+.48,0.,1.);
  float silver=pow(s,14.)*(1.-k)*2.35*dayF+pow(max(mDot,0.),18.)*(1.-k)*.95*night;
  vec3 cloudDark=mix(zen,hor,.58)*.72;
  vec3 cloudLit=hor*.32+sunC*1.12;
  vec3 cc=mix(cloudDark,cloudLit,l)+sunC*silver;
  float cMask=k*smoothstep(0.,.15,d.y)*.88;
  // Let bright sun & moon discs glow cleanly through thin coastal clouds so they stay clearly visible!
  cMask*=1.-max(sunDisc,mDiscOut)*.58;
  c=mix(c,cc*(1.-night*.82),cMask);
 }
 return c;
}
`;

export const WAVE = `uniform vec4 isl[6];uniform float waveStr;uniform float windStr;uniform vec4 uTsunami;uniform mat4 boatInv;uniform float bspeed,boostF;uniform vec4 uHullDim;float cd;
float tsuH(vec2 p,float sh){
 if(uTsunami.w<.05)return 0.;
 float s=dot(p,uTsunami.xy)-uTsunami.z;
 float w=s>0.?exp(-(s*s)/175.):exp(-(s*s)/1750.);
 return uTsunami.w*w*smoothstep(-2.,18.,sh);
}
vec2 tsuSlope(vec2 p,float sh){
 if(uTsunami.w<.05)return vec2(0.);
 float s=dot(p,uTsunami.xy)-uTsunami.z;
 float k=s>0.?(-2.*s/175.):(-2.*s/1750.);
 float h=tsuH(p,sh);
 return uTsunami.xy*(h*k);
}
vec3 shoreInfo(vec2 p){
 float m=1e5,bestEr=96.,bestAl=0.;
 for(int i=0;i<6;i++){
  vec4 I=isl[i];vec2 q=p-I.xy;
  float a=atan(q.y,q.x+1e-4);
  float er=I.z*(1.+.16*sin(3.*a+I.w)+.09*sin(5.*a+I.w*2.3));
  float d=length(q)-er;
  if(d<m){m=d;bestEr=er;bestAl=a*I.z;}
 }
 return vec3(m,bestEr,bestAl);
}
float shore(vec2 p){return shoreInfo(p).x;}
float att(float s){return .16+.84*smoothstep(0.,45.,s);}
// Shared organic scalloped swash run-up reaches (matches JS swashAt() for live shoe-wave physics!)
vec2 swashReaches(float al,float tt,float wStr){
 float amp=clamp(.45+.55*wStr,.28,1.35);
 float lb1=.74*sin(al*.56+.4)+.44*sin(al*1.26-1.3)+.22*sin(al*2.62+.8);
 float run1=pow(.5+.5*sin(tt*.82+al*.055),.70);
 float r1=(.35-3.45*run1*amp)-lb1*(.42+.58*run1);
 float lb2=.62*sin(al*.72+2.1)+.36*sin(al*1.58+.5)+.18*sin(al*3.05-.9);
 float run2=pow(.5+.5*sin(tt*.82+2.70+al*.062),.76);
 float r2=(.80-2.45*run2*amp)-lb2*(.38+.48*run2);
 return vec2(r1,r2);
}
float beachSurfY(float sh,float er){
 float by=max(0.,-sh/max(40.,er)*7.70833);
 return by+.12*clamp((by-.02)*6.,0.,1.);
}
void g(vec2 D,float k,float a,float w,vec2 p,float m,inout vec3 d,inout vec3 tx,inout vec3 bz){float f=k*dot(D,p)-w*t,S=sin(f),C=cos(f),A=a*m*(1.-smoothstep(40.,90.,cd*k)),q=A*k;d+=vec3(D.x*A*C,A*S,D.y*A*C);tx+=vec3(-D.x*D.x*q*S,D.x*q*C,-D.x*D.y*q*S);bz+=vec3(-D.x*D.y*q*S,D.y*q*C,-D.y*D.y*q*S);}
`;

export const VS = `varying vec3 vP,vN,vSI;varying vec2 vB;varying float vJ,vH,vTsu;
void main(){
 vec2 p=(modelMatrix*vec4(position,1.)).xz;
 cd=distance(cameraPosition,vec3(p.x,0.,p.y));
 vec3 si=shoreInfo(p);float sh=si.x,er=si.y;
 vSI=si;
 float m=att(sh)*waveStr*smoothstep(-1.2,2.4,sh);
 vec3 d=vec3(0),tx=vec3(1,0,0),bz=vec3(0,0,1);
 ${G}
 float th=tsuH(p,sh);
 vec2 ts=tsuSlope(p,sh);
 d.y+=th;tx.y+=ts.x;bz.y+=ts.y;
 // Glide the swash sheet smoothly over the sloped beach sand so scalloped foam tongues never clip sharply!
 float swZone=1.-smoothstep(-.5,2.2,sh);
 float bY=beachSurfY(sh,er)+.028;
 float finalY=mix(d.y,max(d.y,bY),swZone);
 vec3 outP=vec3(p.x+d.x*(1.-swZone*.85),finalY,p.y+d.z*(1.-swZone*.85));
 vec3 outN=normalize(mix(normalize(cross(bz,tx)),vec3(0.,1.,0.),swZone*.78));
 // Physical hull wave displacement: pile up bow shoulder crest & slight stern squat trough!
 if(bspeed>1.2){
  vec3 hL=(boatInv*vec4(outP.x,0.,outP.z,1.)).xyz;
  float hSpanV=max(.6,uHullDim.z-.2);
  float maxRange=uHullDim.z*3.2+4.5;
  if(abs(hL.z)<maxRange&&abs(hL.x)<uHullDim.x*4.2+2.5){
   float spV=clamp(bspeed/18.,0.,1.25);
   float hwV=uHullDim.x*(hL.z>.2?max(0.,1.-pow((hL.z-.2)/hSpanV,2.4)):1.);
   float sideOut=abs(hL.x)-hwV;
   // Flared bow shoulder ridge swelling UP right outside the hull chine and sweeping aft
   float bowZ=smoothstep(-uHullDim.z*.4,uHullDim.z*.92,hL.z)*(1.-smoothstep(uHullDim.z*.95,uHullDim.z*1.45,hL.z));
   float ridge=exp(-pow((sideOut-(.32+.25*spV))/(.55+.35*spV),2.))*bowZ;
   // Stern squat dip just behind the transom when on plane
   float sternEdge=uHullDim.y;
   float trZ=smoothstep(sternEdge-2.8-spV*2.,sternEdge-.2,hL.z)*(1.-smoothstep(sternEdge-.2,sternEdge+.4,hL.z));
   float trX=1.-smoothstep(uHullDim.x*.3,uHullDim.x*1.25,abs(hL.x));
   float disp=(ridge*(.18+.30*spV)-trZ*trX*(.08+.14*spV))*(1.-swZone);
   outP.y+=disp;
   finalY+=disp;
   // Tilt normal slightly along bow shoulder slope so sunlight catches the sculpted ridge!
   if(ridge>.04){
    vec2 outDir=normalize(vec2(sign(hL.x)*(sideOut-.32),-.35));
    outN=normalize(outN+vec3(outDir.x,0.,outDir.y)*ridge*.42*spV);
   }
  }
 }
 vB=p;vP=outP;
 vN=outN;
 vJ=tx.x*bz.z-tx.z*bz.x;vH=finalY;
 vTsu=uTsunami.w>.05?clamp(th/max(uTsunami.w*.62,.1),0.,1.):0.;
 gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
}`;

export const FS = `varying vec3 vP,vN,vSI;varying vec2 vB;varying float vJ,vH,vTsu;
uniform vec4 wk[32],imp;uniform sampler2D refl;uniform vec2 res;
uniform float detail,useRefl;uniform int wkCount,wrCount;
uniform vec4 wr[16],wf[4];

vec2 dn(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.),du=30.*f*f*(f*(f-2.)+1.);float a=h21(i),b=h21(i+vec2(1,0)),c=h21(i+vec2(0,1)),e=h21(i+1.);return du*vec2(mix(b-a,e-c,u.y),mix(c-a,e-b,u.x));}
float vor(vec2 p){vec2 i=floor(p),f=fract(p);float m=2.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 o=vec2(x,y),q=o+.5+.42*sin(t*.7+6.28*vec2(h21(i+o),h21(i+o+7.7)))-f;m=min(m,dot(q,q));}return sqrt(m);}
// Fast sky reflection for water (avoids 10x fbm per water pixel on mobile/low-end!)
vec3 fastSkyRefl(vec3 d){
 float y=max(d.y,0.),s=max(dot(d,sun),0.);
 float dayF=1.-smoothstep(.35,.85,night), ms=max(dot(d,moon),0.);
 vec3 c=mix(hor,zen,pow(y,.46));
 c+=mix(hor,sunC,.55)*pow(1.-y,4.)*(.16+pow(s,3.)*.36)*(1.-night*.68);
 c+=sunC*(pow(s,10.)*.28+pow(s,96.)*.74+smoothstep(.9988,.9995,s)*18.)*dayF;
 c+=vec3(.84,.91,1.0)*(pow(ms,32.)*.12+pow(ms,180.)*.55+smoothstep(.9984,.9994,ms)*1.8)*moonVis*(.18+.82*night);
 if(d.y>0.02&&detail>3.5){
  vec2 p=d.xz/(d.y+.18)*1.35+vec2(t*.009,t*.004);
  float n=vn(p)*.55+vn(p*2.1+7.3)*.30+vn(p*4.4+19.1)*.15;
  float k=smoothstep(.46,.76,n);
  vec3 cc=mix(mix(zen,hor,.55)*.78,hor*.32+sunC*1.12,clamp(n*1.3,0.,1.));
  c=mix(c,cc*(1.-night*.82),k*smoothstep(0.,.18,d.y)*.82);
 }else if(d.y>0.04){
  vec2 p=d.xz/(d.y+.22)*1.25+vec2(t*.008,t*.004);
  float n=vn(p);
  float k=smoothstep(.50,.82,n);
  c=mix(c,mix(hor,sunC,.28)*(1.-night*.82),k*smoothstep(.04,.22,d.y)*.52);
 }
 return c;
}

void main(){
 vec3 L=(boatInv*vec4(vP,1.)).xyz;
 float hSpan=max(.6,uHullDim.z-.2);
 float hw=uHullDim.x*(L.z>.2?max(0.,1.-pow((L.z-.2)/hSpan,2.4)):1.);
 if(L.z>uHullDim.y&&L.z<uHullDim.z&&abs(L.x)<hw&&L.y>uHullDim.w+abs(L.x)*.28+pow(max(L.z-uHullDim.z*.26,0.)/max(1.,uHullDim.z*.8),2.)*.9&&L.y<1.8)discard;
 vec3 V=cameraPosition-vP;float dist=length(V);V/=dist;
 // Reuse vertex shoreInfo far from shore — skips ~5.5M atan() & ~11M sin() calls per frame on open ocean!
 vec3 si=vSI.x<32.?shoreInfo(vB):vSI;float sh=si.x,er=si.y,along=si.z;
 vec3 N=normalize(vN);float J=vJ;
 vec2 gr=vec2(0);float fq=.23,am=.115*(.22+.78*clamp(waveStr,0.,2.2))*(.45+1.65*windStr);mat2 Mx=mat2(1.,0.,0.,1.);
 for(int i=0;i<5;i++){
  if(float(i)>=detail)break;
  float j=float(i);Mx=mat2(.8,.6,-.6,.8)*Mx;
  float fade=1./(1.+dist*fq*.014);if(fade<.14)break;
  vec2 q=(Mx*vP.xz)*fq*vec2(1.,1.35)+vec2(t*(.45+j*.3),t*.2*j)+j*17.;
  gr+=(dn(q)*vec2(1.,1.35))*Mx*am*fade;fq*=2.15;am*=.88;
 }
 N=normalize(N-vec3(gr.x,0.,gr.y));

 // Active-count early-out Kelvin V-wake + boiling aerated prop-wash carpet (0 cost when stationary!)
 float wc=0.,wa=0.,wkTurq=0.;vec2 wg=vec2(0);
 if(wkCount>1&&dist<240.&&distance(vP.xz,wk[0].xy)<155.){
  float wkWBase=max(.55,uHullDim.x*.85);
  for(int i=0;i<31;i++){
   if(i>=wkCount-1)break;
   vec4 A=wk[i],B=wk[i+1];if(B.z<=0.)continue;
   vec2 pa=vP.xz-A.xy,ba=B.xy-A.xy;
   float h=clamp(dot(pa,ba)/max(dot(ba,ba),.001),0.,1.);
   vec2 o=pa-ba*h;float e=length(o),age=mix(A.w,B.w,h),k=mix(A.z,B.z,h);
   // Boiling inner aerated prop-wash carpet (widens gently with age!)
   float innerW=wkWBase*(.95+age*.45);
   float wash=k*(1.-smoothstep(.15,innerW*1.65,e))*exp(-age*.34);
   wc=max(wc,wash*1.12);
   wkTurq=max(wkTurq,k*(1.-smoothstep(.1,innerW*2.2,e))*exp(-age*.30));
   // Sharp sunlit outer Kelvin V-crest shoulder + secondary chevron wave
   float armDist=wkWBase*1.08+age*4.1;
   float w=.38+age*.34,x=(e-armDist)/w;
   float ar=k*exp(-x*x-age*.38);
   float x2=(e-armDist*.68)/(w*.78);
   float ar2=k*.55*exp(-x2*x2-age*.48);
   if(ar+ar2>wa){wa=ar+ar2;wg=((-2.*x/w*ar)+(-2.*x2/(w*.78)*ar2))*o/max(e,.01);}
  }
 }

 float n=vn(vP.xz*.6+vec2(t*.12,-t*.08))*.65+vn(vP.xz*1.4-vec2(t*.09,t*.11))*.35;
 float nHi=vn(vP.xz*2.8+vec2(-t*.24,t*.18));
 float spk=clamp(bspeed/18.,0.,1.2);
 float bdz=max(0.,abs(L.z-.05)-uHullDim.z*.95),bdx=max(0.,abs(L.x)-hw);
 float hullRing=0.,sternChurn=0.,hullAO=0.,hullTurq=0.;vec2 hullG=vec2(0);
 if(abs(L.y)<1.8&&length(L.xz)<uHullDim.z*2.8+6.){
  float hfade=1.-smoothstep(.45,1.45,abs(L.y));
  float hd=length(vec2(bdx,bdz));float bow=smoothstep(-uHullDim.z*.52,uHullDim.z*.88,L.z);
  // Always-on idle lapping foam meniscus around hull sides, bow & swim platform (even at 0 km/h!)
  float lap=sin(L.z*3.2-t*3.6+n*4.5)*.5+.5;
  float idleRing=(1.-smoothstep(0.,.22+.24*lap+.16*nHi,hd))*(.28+.38*lap+.26*n)*smoothstep(-.04,.06,hd+.02);
  // Active speed bow shoulder & flared side chine foam ribbon
  float spdRing=(1.-smoothstep(0.,.52+spk*.95*bow+.35*n,hd))*(.18+.88*spk)*smoothstep(-.05,.12,hd+.05)*(.58+.52*n);
  hullRing=max(idleRing,spdRing)*hfade;
  // Crisp dark contact ambient occlusion directly beneath hull overhang/chine
  hullAO=(1.-smoothstep(0.,.38+.22*spk,hd))*hfade;
  // Turbulent boiling twin-prop stern churn right behind transom & swim platform!
  float sternEdge=uHullDim.y;
  float sternZ=(1.-smoothstep(sternEdge-.42,sternEdge+.42,L.z))*smoothstep(sternEdge-3.8-spk*4.2-boostF*3.6,sternEdge-.1,L.z);
  float twinX=max(1.-smoothstep(.08,.58+spk*.38+max(0.,sternEdge-L.z)*.16,abs(abs(L.x)-uHullDim.x*.34)),
   1.-smoothstep(.15,uHullDim.x*.92+spk*.55+max(0.,sternEdge-L.z)*.18,abs(L.x)));
  float idleStern=(1.-smoothstep(sternEdge-1.05,sternEdge+.15,L.z))*(1.-smoothstep(uHullDim.x*.75,uHullDim.x*1.12,abs(L.x)))*(.32+.35*lap);
  float boil=(.58+.52*nHi)*(.55+.65*n);
  sternChurn=max(idleStern,sternZ*twinX*(.24+spk*.88+boostF*.68))*boil*hfade;
  // Glowing aerated emerald-turquoise bubble water right around bow & stern wash
  hullTurq=clamp(max(sternZ*twinX*(.35+spk*.75),idleStern*.55)+hullRing*.55,0.,1.)*hfade;
  // Ripple gradient pushing outward from hull edge so sunlight glints off the lapping meniscus!
  if(hd>.01&&hd<2.4){
   float ringRip=sin(hd*15.-t*5.8-spk*4.2)*exp(-hd*1.65)*(.16+.28*spk)*hfade;
   hullG=vec2(bdx*sign(L.x+.001),bdz*sign(L.z-.05+.001))/max(hd,.01)*ringRip;
  }
 }

 float impR=0.,impB=0.;vec2 impG=vec2(0);
 if(imp.w>.01&&imp.z<3.2&&dist<220.){
  vec2 ip=vP.xz-imp.xy;float id=length(ip),rad=1.5+imp.z*12.5,iw=1.+imp.z*.85,ix=(id-rad)/iw;
  float env=exp(-imp.z*1.1)*imp.w;impR=exp(-ix*ix)*env;
  impB=(1.-smoothstep(0.,3.6+imp.z*2.6,id))*exp(-imp.z*1.45)*imp.w;
  impG=-2.*ix/iw*impR*ip/max(id,.05);
 }

 // Active-count early-out shallow water foot ripples + ALWAYS-ON shoe/swash wake interaction!
 float footR=0.,footFoam=0.,footShad=0.,shoeDefl=0.;vec2 footG=vec2(0);
 if(dist<85.&&wrCount>0){
  for(int i=0;i<16;i++){
   vec4 Rw=wr[i];if(Rw.w<=.002||Rw.z>3.4)continue;
   vec2 rp=vP.xz-Rw.xy;float rd=length(rp);
   float rMax=.25+Rw.z*1.75;if(rd>rMax+.8)continue;
   float waveR=.08+Rw.z*1.12,band=rd-waveR,env=exp(-band*band/(.045+Rw.z*.19))*exp(-Rw.z*1.05)*Rw.w;
   float ph=band*26.;float ringH=sin(ph)*env;float ringD=cos(ph)*26.*env;
   footR=max(footR,max(0.,ringH)*.85+exp(-band*band/.008)*exp(-Rw.z*1.35)*Rw.w*.55);
   if(rd>.01)footG+=(rp/rd)*clamp(ringD*.032,-.55,.55);
   float band2=rd-(waveR*.68);float env2=exp(-band2*band2/(.035+Rw.z*.14))*exp(-Rw.z*1.3)*Rw.w*.55;
   if(rd>.01)footG+=(rp/rd)*clamp(cos(band2*34.)*34.*env2*.020,-.35,.35);
  }
 }
 if(dist<70.){
  for(int i=0;i<4;i++){
   vec4 Fw=wf[i];if(Fw.z<=.006)continue;
   vec2 fp=vP.xz-Fw.xy;float fd=length(fp);if(fd>1.35)continue;
   float depthFade=clamp(Fw.z*6.5,0.,1.),spdF=clamp(Fw.w,0.,1.6);
   // Crisp shoe contact shadow in shallow swash + bubbly white bow-collar hugging shoe!
   footShad=max(footShad,(1.-smoothstep(.04,.28,fd))*(.42+.20*depthFade));
   float ringC=exp(-pow((fd-.145)/.072,2.))*(.72+.60*spdF)*depthFade;
   float trailF=(1.-smoothstep(.06,.42+spdF*.26,fd))*(.22+spdF*.52)*depthFade;
   footFoam=max(footFoam,max(ringC,trailF));
   // Deflect advancing swash tongue gently around each shoe!
   shoeDefl=max(shoeDefl,exp(-fd*fd/.045)*.22*depthFade);
   float bowR=sin((fd-.14)*34.-t*8.)*exp(-fd*3.8)*(.09+.16*spdF)*depthFade;
   if(fd>.01)footG+=(fp/fd)*bowR;
  }
 }

 N=normalize(N-vec3(wg.x*.58+impG.x*.48+footG.x+hullG.x,0.,wg.y*.58+impG.y*.48+footG.y+hullG.y));
 N=normalize(N+V*max(0.,.04-dot(N,V)));
 float NV=clamp(dot(N,V),0.,1.);vec3 r=reflect(-V,N);r.y=abs(r.y);

 // GTA IV weighty dark ocean absorption + sharp Fresnel reflections
 float F=.025+.975*pow(1.-NV,5.);
 vec3 amb=zen*.48+hor*.52;float hg=clamp(vH*.55+.45,0.,1.);
 vec3 body=deep*(.20+amb*1.05)*(.60+.85*hg);
 float sss=pow(max(dot(V,-normalize(vec3(sun.x,.14,sun.z))),0.),3.2);
 body+=shal*amb*hg*hg*(.07+.68*sss)*(1.-NV*.52);
 body+=vec3(0.,.026,.034)*sunC*max(dot(N,sun),0.);
 float sw=1.-smoothstep(0.,56.,sh);
 body=mix(body,shal*(.14+amb*1.05),sw*sw);

 float shCl=1.-smoothstep(-1.,11.,sh);
 vec3 bedC=vec3(.50,.41,.24)*(amb+sunC*.42);
 if(dist<85.&&shCl>.02){
  float caust=pow(max(0.,1.-vor(vP.xz*1.85+vec2(t*.38,-t*.26))),2.6)*(.45+.55*max(0.,sun.y));
  bedC+=sunC*caust*.40*shCl*(1.-night*.8);
 }
 body=mix(body,bedC,shCl*.72);
 // Deep emerald-slate absorption inside a towering tsunami wall so the face looks massive and real!
 if(vTsu>.08)body=mix(body,mix(deep*.65,shal*.92,smoothstep(.15,.72,vTsu)*(.45+.55*sss)),smoothstep(.08,.65,vTsu)*.62);
 body*=1.-footShad*.58;
 // Glowing aerated emerald-turquoise bubble water inside prop-wash, swim-platform churn & trailing wake
 float aerTurq=clamp(max(max(wkTurq*.85,hullTurq),max(wc*1.1,max(sternChurn*.95,impB*.95))),0.,.88);
 body=mix(body,mix(shal,vec3(.24,.82,.78),.35)*(.26+amb*.95+sunC*.22*(1.-night*.7)),aerTurq);
 // Crisp contact shadow band right along the displaced waterline meniscus
 body*=1.-hullAO*.38;

 vec4 rf=vec4(0.);
 if(useRefl>.5){
  vec2 ru=clamp(vec2(gl_FragCoord.x/res.x,1.-gl_FragCoord.y/res.y)+N.xz*vec2(.055,.085),vec2(.002),vec2(.998));
  if(detail>3.5){
   vec2 ru2=clamp(ru+vec2(0.,.012),vec2(.002),vec2(.998)),ru3=clamp(ru-vec2(0.,.012),vec2(.002),vec2(.998));
   rf=(texture2D(refl,ru)+texture2D(refl,ru2)+texture2D(refl,ru3))/3.;
  }else{
   rf=texture2D(refl,ru);
  }
 }
 vec3 col=mix(body,fastSkyRefl(r)*(1.-rf.a)+rf.rgb,max(F,.32*rf.a));

 // Crisp GGX-inspired sun specular + broad golden glitter path
 float ro=.048+.16*smoothstep(10.,700.,dist),a2=ro*ro,nh=max(dot(N,normalize(V+sun)),0.),dd=nh*nh*(a2-1.)+1.;
 float spec=min(a2/(dd*dd)*.058,18.)*(.25+F*2.2);
 float glitter=pow(nh,28.)*.24*F;
 col+=sunC*(spec+glitter)*(1.-night*.72)*(1.-rf.a*.85);

 // === PHOTOREALISTIC 3D SCALLOPED BEACH SWASH WAVES (MATCHING REAL BEACH REFERENCE!) ===
 vec2 swR=swashReaches(along,t,waveStr);
 float microLobe=(vn(vP.xz*1.9+vec2(t*.12,-t*.09))-.5)*.38+(vn(vP.xz*5.2)-.5)*.14;
 float reach1=swR.x+microLobe+shoeDefl;
 float reach2=swR.y+microLobe*.85+shoeDefl*.7;
 float d1=sh-reach1, d2=sh-reach2;
 // Discard cleanly inland past the foam lip cast shadow — ZERO razor-straight polygon cut!
 if(sh<5.5&&d1<-.12)discard;

 float swashBand=1.-smoothstep(1.5,9.5,sh);
 // Soft cast shadow directly on the glossy wet sand right in front of the thick puffy foam lip!
 float lipCastShad=smoothstep(-.12,-.01,d1)*(1.-smoothstep(-.015,.025,d1))*swashBand;
 if(sh<5.5&&d1<0.){
  vec3 shCol=vec3(.09,.075,.06)*(amb+sunC*.25);
  gl_FragColor=vec4(shCol,lipCastShad*.54);
  return;
 }

 float cap=(1.-smoothstep(.48,.76,J))*smoothstep(.35,.7,n)*max(smoothstep(.15,.72,waveStr),smoothstep(.55,1.,windStr));
 // Offshore breaking surf rollers + scalloped swash sheets
 float sfRoll=(1.-smoothstep(1.5,16.,sh))*smoothstep(.72,1.22,sin(sh*.72+t*2.+n*3.8)*.5+n);
 // Puffy 3D leading foam pillow (0..0.46m behind scalloped edge) + overlapping secondary foam ridge!
 float lip1=smoothstep(0.,.055,d1)*(1.-smoothstep(.18,.52,d1))*swashBand;
 float lip2=smoothstep(0.,.065,d2)*(1.-smoothstep(.16,.44,d2))*swashBand;
 float sheetBehind=smoothstep(.04,.32,d1)*(1.-smoothstep(.55,4.2,d1))*swashBand;

 float tsuCrest=smoothstep(.38,.90,vTsu)*(0.68+0.32*n);
 float mk=clamp(max(max(max(cap,sfRoll),tsuCrest),max(max(wc*1.45,wa*1.08),max(max(hullRing*1.25,sternChurn*1.28),max(max(impR*1.05,impB*1.35),max(footFoam*1.35,footR*.52))))),0.,1.),lace=0.,foam=0.;
 float bub=0.;
 // Skip expensive 3x Voronoi loops completely on clean open-ocean pixels (0 visual change, ~2x ocean shader speed!)
 if(dist<240.&&(mk>.01||sheetBehind>.01)){
  vec2 q=vP.xz+vec2(n,vn(vP.xz*.7))*1.2;
  lace=dist<95.?(vor(q*1.8)*.62+vor(q*4.8)*.38):vor(q*2.2);
  bub=dist<75.?(vor(vP.xz*8.5+vec2(t*.16,-t*.12))*.58+vn(vP.xz*26.)*.42):(.38+.42*nHi);
  if(mk>.01){
   foam=clamp(smoothstep(1.-mk,1.42-mk*.76,lace*.82+n*.26+bub*.18)+smoothstep(.76,1.05,wc)*.46+sternChurn*.30*lace+hullRing*.26*bub,0.,1.)*smoothstep(0.,.14,mk);
  }
 }else if(mk>.01){
  lace=.65;bub=.6;foam=smoothstep(.2,.85,mk)*.75;
 }

 // Lacy bubbly receding foam webbing behind the thick leading pillow!
 float lacyWeb=sheetBehind*smoothstep(.26,.78,lace*.72+bub*.44)*(1.-smoothstep(1.6,4.4,d1)*.65);
 float puffyLip=clamp(max(lip1,lip2*.85),0.,1.);
 float totalFoam=clamp(max(max(foam,lacyWeb*.88),puffyLip*(.86+.18*bub)),0.,1.);

 // 3D Puffy Foam Pillow Lighting: sunlit warm creamy top, cool blue-slate rounded underside edge!
 float lipCrest1=sin(clamp(d1/.44,0.,1.)*3.14159);
 float lipCrest2=sin(clamp(d2/.38,0.,1.)*3.14159);
 float lipTop=clamp(max(lipCrest1*lip1,lipCrest2*lip2)*.85+.18,0.,1.);
 float lipUndercut=(1.-smoothstep(.0,.12,d1))*lip1*.38 + (1.-smoothstep(.0,.10,d2))*lip2*.28;
 vec3 coolUnder=mix(zen,hor,.68)*.56;
 vec3 warmTop=(amb*.72+sunC*(.30+.82*max(dot(N,sun),0.)))*(.86+.26*bub);
 vec3 foamCol=mix(warmTop*(.78+.38*lace),mix(coolUnder,warmTop*1.12,smoothstep(.15,.82,lipTop)),puffyLip);
 foamCol*=1.-lipUndercut*.48;

 col=mix(col,foamCol,totalFoam);
 col+=sunC*footR*.15*(1.-night*.65)*clamp(pow(max(dot(reflect(-V,N),sun),0.),10.)*2.+.3,0.,1.5);
 col*=1.-.42*(1.-smoothstep(.6,2.,length(vec2(L.x/max(.5,uHullDim.x/1.12),L.z*.4/max(.5,uHullDim.z/3.1)))))*step(-1.2,L.y)*step(L.y,1.2)*(1.-totalFoam);
 // Atmospheric aerial perspective horizon blend
 col=mix(col,hor+sunC*pow(max(dot(-V,sun),0.),7.)*.22*(1.-night*.62),smoothstep(220.,2400.,dist));

 // Seamless alpha: glassy translucent thin receding water over wet sand, thick solid white on puffy foam lip,
 // clear vertical dock view over deep fish, and 100% solid alpha=1.0 across open ocean!
 float lookDown=pow(max(V.y,0.),.85);
 float dockZone=smoothstep(34.,6.,sh)*smoothstep(.5,3.5,sh);
 float thinSwashA=mix(.36,1.,smoothstep(0.,2.6,d1))*smoothstep(0.,.045,d1);
 float shoreBlendA=mix(1.,thinSwashA,swashBand);
 float waterA=clamp(max(shoreBlendA*(1.-dockZone*lookDown*.55),puffyLip*.96+lacyWeb*.78+foam*.85+footFoam*.80)+F*.32*smoothstep(0.,.35,d1)+smoothstep(48.,110.,dist),0.,1.);
 gl_FragColor=vec4(col,waterA);
}`;

export function createSkyMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: 'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}',
    fragmentShader: SKY + 'varying vec3 vD;void main(){vec3 d=normalize(vD),c=sky(d);if(d.y<0.)c=mix(c,deep,clamp(-d.y*8.,0.,.85));gl_FragColor=vec4(c,1.);}',
  });
}
