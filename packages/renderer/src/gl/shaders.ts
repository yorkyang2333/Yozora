const header = `#version 300 es
precision highp float;
precision highp int;
`

// Draw each shell tail as an instanced, tightly bounded capsule with a soft core.
// No geometry upload for vertices shared by two triangles.
const corner = `vec2(float(gl_VertexID & 1),float(gl_VertexID >> 1))`
export const lightVS =
  header +
  `
layout (location=0) in vec4 path;
layout (location=1) in vec4 style;
uniform vec2 viewport;
out vec3 local;
flat out vec4 tint;
flat out float shine;
void main(){
  float lengthPx=length(path.zw);
  float radius=max(style.x,.18);
  shine=style.w;
  float extent=radius*(shine>0. ? 2.+6.*shine : shine == -1. ? 1.: 2.8);
  vec2 q=${corner};
  vec2 d=lengthPx>.0001?path.zw/lengthPx:vec2(1.,0.);
  vec2 basis=mix(vec2(-extent),vec2(lengthPx+extent,extent),q);
  local=vec3(basis,lengthPx)/radius;
  vec2 p=path.xy+d*basis.x+vec2(-d.y,d.x)*basis.y;
  gl_Position=vec4((p/viewport-.5)*vec2(2.,-2.),0.,1.);
  uint rgb=uint(style.y);
  tint=vec4(vec3(rgb>>16,(rgb>>8)&255u,rgb&255u)/255.,style.z);
}`

export const lightFS =
  header +
  `
in vec3 local;
flat in vec4 tint;
flat in float shine;
out vec4 frag;
void main(){
  vec2 p=local.xy;
  p.x-=clamp(p.x,0.,local.z);
  float d2=dot(p,p);
  float f;
  if(shine == -3.){
    f=1.-step(1.,max(abs(p.x),abs(p.y)));
  }else if(shine == -1.){
    f=pow(max(0.,1.-sqrt(d2)),2.2);
  }else{
    f=exp(-1.82*d2)+.143*exp(-.38*d2);
    if(local.z>.001){
      float u=clamp(local.x/local.z,0.,1.);
      f*=1.-.62*u;
      if(shine < -1.){
        vec2 cell=floor(gl_FragCoord.xy);
        vec3 n=fract(cell.xyx*.1371);n+=dot(n,n.yzx+31.32);
        float grit=fract((n.x+n.y)*n.z);
        f*=.33+2.06*grit*grit;
        f+=.096*exp(-d2*.22);
      }
    }
    if(shine>0.){
      float spike=min(abs(local.x),abs(local.y));
      f+=exp(-spike*6.2)*max(0.,1.-length(local.xy)/(2.+6.*shine))*.91;
    }
  }
  frag=vec4(tint.rgb*f*tint.a,0.);
}`

export const worldVS =
  header +
  `
out vec2 screen;
void main(){
  screen=${corner};
  gl_Position=vec4((screen-.5)*vec2(2.,-2.),0.,1.);
}`

export const worldFS =
  header +
  `
in vec2 screen;
out vec4 frag;
uniform sampler2D baseImage;
uniform sampler2D dayImage;
uniform sampler2D twilight;
uniform sampler2D clouds;
uniform vec4 sun;
uniform vec4 air;
uniform vec2 orb;
uniform sampler2D sparks;
uniform sampler2D mapImage;
uniform vec4 plate;
uniform vec4 phases;
uniform vec4 opts;
uniform vec4 view;
uniform vec3 radianceL;
uniform vec3 radianceR;
uniform float time;
uniform float seed;
uniform float sweep;
float hash(vec2 p){
  vec3 p3=fract(vec3(p.xyx)*.1031);
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
vec3 sky(vec2 uv){
  if(view.z==0.)return vec3(0.);
  return texture(sparks,vec2(uv.x,1.-uv.y)).rgb;
}
vec3 paint(vec2 uv){
  vec3 base=texture(baseImage,uv).rgb;
  if(sun.x==0.)return base;
  return mix(base,texture(dayImage,uv).rgb,sun.x);
}
float water(vec2 p,bool tall){
  // Near and far shore keep reflected light off the headland and the railway.
  float line=tall?.620:.582;
  float a=tall?.402:.355;
  float b=tall?.704:.796;
  float d=p.y-line;
  float coastL=a+(tall?2.31:1.56)*max(0.,d-.103);
  float coastR=b+max(0.,d-.048)*.24;
  float wet=smoothstep(line,line+.006,p.y)*(1.-smoothstep(.80,.88,p.y));
  if(tall)wet*=smoothstep(.0,.027,distance(p,vec2(.475,.677)));
  else {
    wet*=smoothstep(.029,.038,distance(p,vec2(.43,.648)));
    wet*=smoothstep(.018,.029,distance(p,vec2(.524,.623)));
    wet*=smoothstep(.001,.012,abs(p.x-.354));
  }
  return wet*smoothstep(coastL,coastL+.046,p.x)*(1.-smoothstep(coastR-.035,coastR,p.x));
}
vec3 bay(vec2 uv,vec3 col,float mask,bool tall){
  float sea=tall?.620:.582;
  float depth=uv.y-sea;
  float r=sin(uv.x*81.+uv.y*657.+time*.78)+sin(uv.y*461.+time*1.23+uv.x*33.);
  float shimmer=sin(uv.x*113.+time*.71+uv.y*874.)*sin(uv.y*736.-time*1.81);
  float strength=clamp(depth*7.,.06,1.);
  vec2 shift=vec2(r*.0015,shimmer*.0017)*strength;
  vec3 drift=paint(uv+shift);
  float crest=.28+.72*smoothstep(.14,.97,.66*shimmer+r*.26+.3);
  vec2 mirror=vec2(uv.x+shift.x*6.,sea-depth*1.88+shift.y*10.)*plate.zw+plate.xy;
  mirror.x+=(mirror.x-.49)*depth*1.36;
  vec3 echoes=sky(mirror)*crest*.71;
  vec3 moon=vec3(.66,.76,.9)*crest*pow(max(drift.r-.21,0.),1.19)*sun.z;
  vec3 horizon=paint(vec2(uv.x,sea-depth*.53+shift.y));
  return mix(col,drift*(.88+.13*crest)+moon*.36+echoes+horizon*.064,mask);
}
vec3 beam(vec2 uv,bool tall){
  vec2 d=uv-(tall?vec2(.888,.554):vec2(.922,.470));
  vec2 delta=d*vec2(plate.z*view.x/view.y,plate.w);
  float radius=tall?.15:.252;
  float dist=-delta.x*sign(sweep);
  float lengthScale=radius*abs(sweep)+.0001;
  float width=(.0027+max(dist,0.)*.056);
  float edge=(delta.y+.002*cos(time*.5)*dist)/width;
  float shaft=exp(-edge*edge)*smoothstep(-.004,.003,dist)*(1.-smoothstep(.01,lengthScale+.01,dist));
  float flare=1.-smoothstep(.0,.016,dot(delta,delta)*124.);
  return vec3(1.,.971,.896)*(shaft*.63+.38*flare);
}
void main(){
  vec2 uv=(screen-plate.xy)/plate.zw;
  if(plate.y>0. && uv.y<.47)uv.y=screen.y*.47/(plate.y+plate.w*.47);
  bool tall=opts.x>.5;
  bool coast=opts.y>.5;
  float m=phases.x, dark=phases.y, flash=phases.z, warm=phases.w;
  vec3 c=paint(uv);
  if(coast && opts.z>.5){
    float mask=water(uv,tall);
    if(mask>.0)c=bay(uv,c,mask,tall);
  }
  if(sun.y>0.){
    c=mix(c,vec3(.043,.051,.17),.39*sun.y);
    vec4 haze=texture(twilight,uv);
    c=mix(c,haze.rgb,haze.a*sun.y);
  }
  if(sun.w>0. && uv.y<air.z){
    vec2 extent=plate.zw*view.xy;
    vec2 d=(uv-orb)*extent/min(extent.x,extent.y);
    float r=dot(d,d);
    float halo=.46*exp(-r*47.)+.5*exp(-r*307.)+.56*(1.-smoothstep(.00023,.00034,r));
    c+=vec3(1.,.69,.38)*halo*(sun.w*.23+sun.y*.59)*(1.-smoothstep(air.z-.06,air.z,uv.y));
  }
  if(uv.y<.48){
    vec2 p=vec2(uv.x*(tall?.68:1.)-air.x,(uv.y-(tall?.21:.1))/(tall?.19:.38));
    // The cloud strip has transparent edges. Implicit derivatives at the
    // branch boundary can sample a coarse mip and leave a bright seam.
    if(p.y>0. && p.y<1.) c+=textureLod(clouds,p,0.).a*air.y*vec3(.95,.81,.74);
  }
  if(air.w>.5)c=mix(c,vec3(.095,.168,.278),.11+.19*sun.w);
  if(sun.z>0.){
    if(uv.y>.44){
      vec3 night=texture(baseImage,uv).rgb;
      // Isolate amber windows. Neutral specular highlights in the bay and
      // moonlit snow must not inherit the building-by-building light phase.
      float amber=smoothstep(.09,.24,night.r-night.b)*smoothstep(.34,.66,night.r);
      float energy=amber*max(night.r-.57*night.b,0.)*smoothstep(.44,.66,uv.y);
      float cell=hash(floor(uv*vec2(72.,54.))+seed*31.);
      float pulse=sin(time*.58+cell*6.28);
      float switchOn=smoothstep(cell*.57,cell*.57+.43,sun.z);
      c+=vec3(.38,.22,.097)*energy*(.4*warm+.24*pulse)*switchOn;
      c+=vec3(.77,.41,.107)*energy*switchOn*sun.y;
    }
    if(coast)c+=beam(uv,tall)*view.w;
    else{
      vec2 d=uv-(tall?vec2(.085,.51):vec2(.068,.35));
      d.x*=plate.z*view.x/(plate.w*view.y);
      c+=vec3(1.,.62,.27)*(.055+.024*sin(time*2.13)+.022*warm+.47*sun.y)*sun.z*exp(-dot(d,d)*(tall?850.:150.));
    }
  }
  vec3 light=mix(radianceL,radianceR,smoothstep(.05,.95,screen.x));
  float world=smoothstep(.23,.65,uv.y)*(1.-smoothstep(.87,1.24,uv.y));
  float snow=coast?0.:max(c.b-c.r*.43,0.)*smoothstep(.51,.8,uv.y);
  c+=light*((c*vec3(.47,.34,.34)+.038)*world+snow*.19+.052*(1.-world));

  vec2 mapUV=screen;
  if(tall) mapUV.x=screen.x*.63+.126;
  if(opts.w<0.)mapUV.y=min(screen.y/.838,1.);
  float dissolve=m;
  if(opts.w<0.)dissolve*=1.-smoothstep(.753,.833,screen.y);
  if(opts.w!=0. && dissolve>0.) c=mix(c,texture(mapImage,mapUV).rgb,dissolve);
  vec3 glow=sky(screen);
  float skyMask=1.-smoothstep(tall?.484:.517,tall?.537:.559,uv.y);
  if(!coast && !tall && uv.x<.115 && uv.y>.198)skyMask*=smoothstep(.008,.024,abs(uv.x-.069));
  if(!coast && (uv.x<.167||uv.x>.914))skyMask*=1.-.79*smoothstep(.15,.49,c.r);
  c+=glow*mix(skyMask,1.,m);
  c*=1.-dark*.69;
  vec2 center=screen-vec2(.5,.34);
  c+=vec3(1.,.77,.5)*flash*(.166+.45*exp(-dot(center,center)*15.));
  frag=vec4(c,1.);
}`

export const spriteVS =
  header +
  `
uniform vec4 rect;
uniform vec4 pose;
out vec2 uv;
out vec2 screen;
void main(){
  uv=${corner};
  vec2 q=(uv-.5)*rect.zw;
  vec2 delta=mat2(pose.x,pose.y,0.,1.)*q;
  screen=(rect.xy+rect.zw*.5+delta)/pose.zw;
  gl_Position=vec4((screen-.5)*vec2(2.,-2.),0.,1.);
}`

export const spriteFS =
  header +
  `
in vec2 uv;
in vec2 screen;
uniform sampler2D cel;
uniform vec4 controls;
uniform vec3 glow;
uniform vec4 plate;
uniform float dark;
uniform vec2 place;
out vec4 frag;
float cut(float d,float radius){return smoothstep(radius*.66,radius,d);}
float overlap(vec2 p) {
  if(place.x>.5) {
    if(place.y>.5){
      if(p.y<.755) return cut(abs(p.x-.235),.004);
      if(p.y<.811) return cut(abs(p.x-.394),.004);
    }else{
      if(p.y<.699) return cut(abs(p.x-.191),.0014);
      if(p.y<.772) return cut(abs(p.x-.255),.0019);
      if(p.y<.841) return cut(abs(p.x-.353),.002);
    }
  }else{
    if(place.y>.5){
      if(p.y>.681) return cut(abs(p.x-.345),.0029);
      if(p.y>.655) return cut(abs(p.x-.541),.0017);
    }else{
      if(p.y>.803) return cut(abs(p.x-.416),.0017);
      if(p.y>.787) return cut(abs(p.x-.488),.0015);
    }
  }
  return 1.;
}
void main(){
  if(controls.z>3.5){
    frag=vec4(texture(cel,vec2(uv.x,1.-uv.y)).rgb,controls.y);
    return;
  }
  vec2 pos=uv;
  if(controls.x<0.)pos.x=1.-pos.x;
  if(controls.z==2.) pos.y*=1.31;
  vec4 color=texture(cel,min(pos,vec2(1.,.997)));
  if(controls.z>2.5){frag=vec4(color.rgb,color.a*controls.y);return;}
  if(controls.z>.5){
    if(controls.z>1.5){
      color.rgb=mix(color.rgb,vec3(.022,.061,.131),smoothstep(.94,1.17,pos.y));
      color.a*=1.-smoothstep(1.11,1.31,pos.y);
    }
    float exposure=.24+.77*pow(1.-uv.y,1.55);
    vec2 dx=vec2(.005,0.);
    float rim=1.-min(texture(cel,pos-dx).a,texture(cel,pos+dx).a);
    color.rgb+=glow*exposure*(color.rgb*.92+vec3(.15+rim*.73));
  }else{
    color.a*=overlap((screen-plate.xy)/plate.zw);
    color.rgb*=.904;
    float head=1.-smoothstep(.01,.146,length(vec2((abs(pos.x-.879)-.075)*2.,pos.y-.736)));
    color.rgb+=vec3(1.,.68,.29)*head*controls.w*.45;
  }
  color.rgb*=1.-dark*.69;
  frag=vec4(color.rgb,color.a*controls.y);
}`
