// Photographs a printed canvas in 1 shader: a phone held over a real surface,
// paper with creases and a curl, window light, and the shadow it throws.

const shader = `#version 300 es
precision highp float;
uniform sampler2D ink;
uniform vec2 size;      // output pixels
uniform vec2 sheet;     // paper half size, in the unit of the surface
uniform float seed;
uniform int on;
uniform vec3 pose;      // turn, tilt x, tilt y
uniform vec2 shift;
uniform vec3 light;
uniform float warm;
uniform float crumple;
uniform vec4 folds;     // 2 folds across, 1 down, strength
uniform vec4 hand;      // the shadow of the person holding the phone
out vec4 color;

float hash(vec2 p){p=fract(p*vec2(123.34,456.21)+seed*.017);p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec2 hash2(vec2 p){return vec2(hash(p),hash(p+17.3));}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}
vec3 cells(vec2 p){vec2 i=floor(p),f=fract(p);float a=9.,b=9.;float id=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y);vec2 o=hash2(i+g);float d=length(g+o-f);
    if(d<a){b=a;a=d;id=hash(i+g+3.7);}else if(d<b)b=d;}return vec3(a,b,id);}

// Flat facets that meet in sharp lines, like paper that was in a pocket.
float facets(vec2 p){vec2 i=floor(p),f=fract(p);float best=9.,h=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y);vec2 o=hash2(i+g);vec2 r=g+o-f;float d=dot(r,r);
    vec2 slope=hash2(i+g+9.1)-.5;float v=dot(-r,slope)+hash(i+g+5.)*.25;h+=v*exp(-14.*d);best+=exp(-14.*d);}
  return h/(best-9.+1e-4);}

float height(vec2 p){
  vec2 q=p/sheet;                       // -1 to 1
  float h=0.;
  float bent=.02*sin(q.x*3.+seed);
  h+=folds.w*.085*(-abs(q.y-folds.x+bent));
  h+=folds.w*.07*(abs(q.y-folds.y-bent*.7));
  h+=folds.w*.05*folds.z*(-abs(q.x-.06+.02*sin(q.y*4.)));
  h+=.045*pow(abs(q.y),6.)+.02*pow(abs(q.x),4.);
  h+=crumple*(.055*facets(p*2.6+seed)+.022*facets(p*6.3+seed*2.)+.02*fbm(p*2.));
  h+=.0011*noise(p*70.);
  return h;
}
vec3 normalAt(vec2 p){float e=.0035;
  float x=height(p+vec2(e,0))-height(p-vec2(e,0)),y=height(p+vec2(0,e))-height(p-vec2(0,e));
  return normalize(vec3(-x/(2.*e),-y/(2.*e),1.));}
float outline(vec2 p){
  vec2 w=vec2(.006*sin(p.y*3.1+seed)+.0025*noise(p.yy*22.),.006*sin(p.x*2.7+seed*3.)+.002*noise(p.xx*26.));
  vec2 d=abs(p+w)-sheet;
  return length(max(d,0.))+min(max(d.x,d.y),0.);}

// Returns color in rgb and a small height in a.
vec4 surface(vec2 p){
  if(on==0){ // plywood
    vec2 q=vec2(p.x*.9,p.y*.12);float g=fbm(q*7.+fbm(q*3.)*2.2);float f=noise(vec2(p.x*90.,p.y*3.));
    vec3 c=mix(vec3(.60,.43,.26),vec3(.80,.65,.45),g);c*=.92+.1*f;
    float knot=length((p-vec2(-1.35,.8))*vec2(1.,.55));c*=1.-.5*smoothstep(.2,.02,knot);
    c*=1.-.16*smoothstep(.03,.0,abs(fract(knot*7.)-.5))*smoothstep(.7,.2,knot);
    return vec4(c,.012*g+.008*f);}
  if(on==1){ // asphalt
    vec3 a=cells(p*26.),b=cells(p*60.+4.);float t=.16+.16*a.z*smoothstep(.55,.1,a.x)+.1*b.z;
    vec3 c=vec3(t)*mix(vec3(.94,.97,1.05),vec3(1.12,1.02,.9),a.z);
    c+=.35*step(.965,a.z)*smoothstep(.4,.1,a.x);return vec4(c,.035*(1.-a.x)+.01*b.z);}
  if(on==2){ // dashboard
    vec3 a=cells(p*20.);float g=smoothstep(.0,.16,a.y-a.x);vec3 c=mix(vec3(.05,.052,.056),vec3(.115,.118,.125),g);
    return vec4(c,.02*g);}
  if(on==3){ // steel workbench
    float s=noise(vec2(p.x*2.,p.y*190.))*.5+noise(vec2(p.x*5.+3.,p.y*70.))*.5;float r=fbm(p*2.2);
    vec3 c=mix(vec3(.36,.38,.41),vec3(.58,.60,.62),s*.65+r*.35);
    float scratch=smoothstep(.012,.0,abs(p.y-.34*p.x+.9+.03*sin(p.x*4.)));c+=.2*scratch;
    c=mix(c,vec3(.40,.27,.17),.4*smoothstep(.62,.8,fbm(p*3.+8.)));return vec4(c,.004*s);}
  if(on==4){ // canvas drop cloth
    vec2 q=p*64.;float w=.5+.25*sin(q.x*3.14)*sign(sin(q.y*1.57))+.25*sin(q.y*3.14)*sign(sin(q.x*1.57));
    vec3 c=mix(vec3(.52,.46,.36),vec3(.74,.68,.56),w*.6+.4*fbm(p*4.));
    float spot=smoothstep(.70,.74,fbm(p*1.7+seed));c=mix(c,vec3(.16,.24,.36),.75*spot);
    float s2=smoothstep(.72,.75,fbm(p*2.6+seed*2.+5.));c=mix(c,vec3(.82,.80,.74),.8*s2);
    return vec4(c,.012*w+.05*fbm(p*1.5));}
  if(on==5){ // concrete
    float g=fbm(p*3.);vec3 b=cells(p*34.);vec3 c=mix(vec3(.45,.44,.42),vec3(.66,.65,.62),g);
    c*=1.-.35*step(.93,b.z)*smoothstep(.35,.1,b.x);c+=.05*(noise(p*120.)-.5);
    float crack=abs(p.x*.5+p.y+.95+.2*fbm(p*4.)-.12);c*=1.-.6*smoothstep(.012,.0,crack);return vec4(c,.02*g);}
  if(on==6){ // cardboard
    float r=.5+.5*sin(p.x*62.);float g=fbm(p*vec2(30.,5.));vec3 c=vec3(.50,.40,.29)*(.86+.24*g)*(.93+.09*r);
    c=mix(c,vec3(.66,.55,.37),.85*step(abs(p.x-.93-.004*sin(p.y*9.)),.2)*(.92+.08*noise(p*vec2(4.,60.))));
    c*=1.-.45*smoothstep(.014,.0,abs(p.y+1.12));return vec4(c,.010*r+.004*g);}
  // diner table, speckled laminate
  vec3 a=cells(p*42.),b=cells(p*19.+7.);vec3 c=vec3(.72,.76,.72);c=mix(c,vec3(.30,.42,.42),step(.86,a.z)*smoothstep(.34,.2,a.x));
  c=mix(c,vec3(.72,.42,.30),step(.93,b.z)*smoothstep(.2,.12,b.x));c*=.94+.1*fbm(p*2.);
  float ring=abs(length(p-vec2(1.12,-1.02))-.44);c*=1.-.16*smoothstep(.03,.008,ring)*(.4+.6*noise(p*5.));return vec4(c,.002);
}

vec3 shot(vec2 pix){
  vec2 uv=(pix-.5*size)/size.y*2.;
  // Undo the camera: tilt, then turn, then where the phone was held.
  float z=1.+uv.x*pose.z+uv.y*pose.y;vec2 g=uv*1.62/z;
  float s=sin(pose.x),k=cos(pose.x);g=mat2(k,-s,s,k)*g+shift;
  vec3 l=normalize(light);
  float e=.004;vec4 f=surface(g);
  vec3 fn=normalize(vec3(f.a-surface(g+vec2(e,0)).a,f.a-surface(g+vec2(0,e)).a,e*2.2));
  vec3 c=f.rgb*(.42+.72*max(dot(fn,l),0.));
  if(on==3||on==2){vec3 hv=normalize(l+vec3(0,0,1));c+=(on==3?.22:.10)*pow(max(dot(fn,hv),0.),on==3?9.:26.);}

  // The shadow leans away from the light and is softer where paper lifts.
  vec2 away=-l.xy/l.z;float lift=.03+.05*pow(clamp(abs(g.y)/sheet.y,0.,1.),4.);
  float soft=outline(g-away*lift);float near=outline(g-away*.008);
  c*=1.-.58*smoothstep(.075,-.045,soft);c*=1.-.45*smoothstep(.018,-.008,near);

  float d=outline(g);float aa=1.6/size.y;
  if(d<.02){
    vec2 q=g;float h=height(q);q+=vec2(pose.z,pose.y)*h*.9;
    vec2 t=q/sheet*.5+.5;vec4 i=texture(ink,vec2(t.x,1.-t.y));
    vec3 n=normalAt(g);float lit=dot(n,l)/l.z;
    vec3 p=i.rgb*(.50+.50*clamp(lit,0.,1.9));
    // Worn fibers show along the folds.
    vec2 r=g/sheet;float bent=.02*sin(r.x*3.+seed);
    float f1=abs(r.y-folds.x+bent)*sheet.y,f2=abs(r.y-folds.y-bent*.7)*sheet.y,f3=abs(r.x-.06+.02*sin(r.y*4.))*sheet.x+1.-folds.z;
    float line=min(f1,min(f2,f3));float wear=folds.w*smoothstep(.011,.0,line)*(.35+.65*noise(g*48.));
    p=mix(p,vec3(.93,.92,.89)*(.62+.4*lit),wear*.55);
    p*=1.-folds.w*.13*smoothstep(.05,.0,line);
    p*=.965+.05*fbm(g*9.);
    float stain=smoothstep(.68,.8,fbm(g*1.3+seed*4.));p*=mix(vec3(1),vec3(.93,.87,.74),stain*.7);
    float back=.5*(1.-i.a);                                    // sprocket holes
    float mask=smoothstep(aa,-aa,d)*step(.5,i.a+back*0.);
    p*=1.-.10*smoothstep(-.02,.0,d);
    c=mix(c,p,mask);
  }
  float body=dot(uv-hand.xy,normalize(hand.zw));
  c*=1.-.36*smoothstep(-.35,.45,body+.18*sin(dot(uv,vec2(-hand.w,hand.z))*2.4+seed));
  c*=mix(vec3(.94,.99,1.07),vec3(1.09,1.,.86),warm);
  c*=1.-.20*dot(uv*.72,uv*.72);
  return c;
}

void main(){
  vec2 pix=vec2(gl_FragCoord.x,gl_FragCoord.y);
  vec2 uv=pix/size-.5;
  // A phone lens is a little soft away from the middle.
  float blur=.35+2.1*smoothstep(.25,.72,length(uv));
  vec3 c=vec3(0);
  for(int i=0;i<9;i++){float a=float(i)*2.399;float r=sqrt(float(i)/9.)*blur;c+=shot(pix+vec2(cos(a),sin(a))*r);}
  c/=9.;
  c=c*1.18;c=c/(1.+max(c-.78,0.)*.55);                          // highlights roll off
  c=pow(clamp(c,0.,1.),vec3(.94));
  float grain=hash(pix+seed)-.5;c+=grain*.026*(1.1-dot(c,vec3(.33)));
  color=vec4(clamp(c,0.,1.),1);
}`;

let gl;
let program;

export function photograph(paper, options, width, height) {
  if (!gl) {
    const canvas = document.createElement('canvas');
    gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false });
    program = gl.createProgram();
    const make = (type, text) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, text);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(program, s);
    };
    make(gl.VERTEX_SHADER, `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}`);
    make(gl.FRAGMENT_SHADER, shader);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
  }
  gl.canvas.width = width;
  gl.canvas.height = height;
  gl.viewport(0, 0, width, height);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paper);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const at = (name) => gl.getUniformLocation(program, name);
  gl.uniform2f(at('size'), width, height);
  gl.uniform2f(at('sheet'), ...options.sheet);
  gl.uniform1f(at('seed'), options.seed);
  gl.uniform1i(at('on'), options.on);
  gl.uniform3f(at('pose'), ...options.pose);
  gl.uniform2f(at('shift'), ...options.shift);
  gl.uniform3f(at('light'), ...options.light);
  gl.uniform1f(at('warm'), options.warm);
  gl.uniform1f(at('crumple'), options.crumple);
  gl.uniform4f(at('folds'), ...options.folds);
  gl.uniform4f(at('hand'), ...options.hand);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  out.getContext('2d').drawImage(gl.canvas, 0, 0);
  gl.deleteTexture(texture);
  return out;
}
