// A position, opacity, three oriented standard deviations and DC color per point.
// Depth keys are monotone in log distance to keep precision near the lens.
const rad=Math.PI/180;
// Each vertex group covers one row of the sorted indices texture. The last
// row can be partial. Keep the same two triangles as the old strip.
const rowSize=1024;
function triangles(){
  const indices=new Uint16Array(rowSize*6);
  for(let i=0;i<rowSize;i++){
    const q=i*4,k=i*6;
    indices[k]=q;indices[k+1]=q+1;indices[k+2]=q+2;
    indices[k+3]=q+2;indices[k+4]=q+1;indices[k+5]=q+3;
  }
  return indices;
}
export function cameraBasis(p) {
  const a=p.heading*rad,b=p.pitch*rad;
  const s=Math.sin(a),c=Math.cos(a),u=Math.sin(b),v=Math.cos(b);
  return {eye:[p.east,p.up,-p.north],right:[c,0,s],up:[-s*u,v,c*u],forward:[s*v,u,-c*v]};
}

export function sortFor(data) {
  const count=data.length/16, bins=new Uint32Array(65536);
  const order=new Uint32Array(rowSize*Math.ceil(count/rowSize)),keys=new Int32Array(count);
  return ({eye,forward:[x,y,z]})=>{
    const shift=x*eye[0]+y*eye[1]+z*eye[2];
    bins.fill(0);
    for(let i=0,p=0;i<count;i++,p+=16){
      const d=data[p]*x+data[p+1]*y+data[p+2]*z-shift;
      if(d<=.035){keys[i]=-1;continue;}
      const bucket=Math.min(65535,Math.floor((Math.log2(d)+5)*1280));
      keys[i]=bucket;
      bins[bucket]++;
    }
    let n=0;
    for(let i=bins.length-1;i>=0;i--){
      const value=bins[i];
      bins[i]=n;
      n+=value;
    }
    for(let i=0;i<count;i++)if(keys[i]>=0)order[bins[keys[i]]++]=i;
    return order.subarray(0,n);
  };
}

// Derive a radius ceiling from the projected area in this frame. A flat
// point-count cap shrinks the few broad ellipses covering blank walls and
// sky. Charge small ellipses only for their estimated work, leaving room
// for larger ones while bounding a hostile pile of near-plane billboards.
export function radiusLimit(data,order,{eye,forward:f,right:r,up:u},width,height,focal){
  const bins=new Uint32Array(192);
  const limit=Math.max(4e6,Math.min(420e6,229*width*height));
  const ceiling=Math.max(width,height)*1.5;
  let active=0;
  for(let i=0;i<order.length;i++){
    const p=order[i]*16;
    const x=data[p]-eye[0],y=data[p+1]-eye[1],z=data[p+2]-eye[2];
    const d=x*f[0]+y*f[1]+z*f[2];
    if(d<=.035)continue;
    const a=(x*r[0]+y*r[1]+z*r[2])/d,b=(x*u[0]+y*u[1]+z*u[2])/d;
    const X=a*focal,Y=b*focal;
    if(Math.abs(X)>.69*width||Math.abs(Y)>.69*height)continue;
    const k=focal/d;
    const rx=(r[0]-a*f[0])*k,ry=(r[1]-a*f[1])*k,rz=(r[2]-a*f[2])*k;
    const ux=(u[0]-b*f[0])*k,uy=(u[1]-b*f[1])*k,uz=(u[2]-b*f[2])*k;
    let xx=.23,yy=.23,l0=0,l1=0,m0=0,m1=0,minor=0;
    for(let j=p+4;j<=p+12;j+=4){
      const l=rx*data[j]+ry*data[j+1]+rz*data[j+2];
      const m=ux*data[j]+uy*data[j+1]+uz*data[j+2];
      xx+=l*l;yy+=m*m;
      if(j===p+4){l0=l;m0=m;}
      else if(j===p+8){l1=l;m1=m;}
      else minor=(l0*m1-l1*m0)**2+(l1*m-l*m1)**2+(l*m0-l0*m)**2;
    }
    // Each screen axis is bounded by the projected standard deviation
    // times three sqrt(2). Clip that rectangle to the image edges.
    const px=3*Math.sqrt(2*xx)+1,py=3*Math.sqrt(2*yy)+1;
    const sw=Math.min(width*.5,X+px)-Math.max(-width*.5,X-px);
    const sh=Math.min(height*.5,Y+py)-Math.max(-height*.5,Y-py);
    if(sw<=0||sh<=0)continue;
    // A six-sigma quad has area 36 times the square root of det(C).
    // The projected row cross product plus the diagonal regularizer
    // avoids the cancellation of xx*yy - xy² on thin diagonal splats.
    // If the smaller eigenvalue is below reliable shader precision,
    // charge the enclosing box even when the input looks needle-thin.
    const det=minor+.23*(xx+yy-.23);
    const area=det<.00001*(xx+yy)**2?sw*sh:Math.min(36*Math.sqrt(det),sw*sh);
    const bin=Number.isFinite(area)?Math.max(0,Math.min(191,Math.ceil(Math.log2(area)*5))):191;
    bins[bin]++;active++;
  }
  if(!active)return 0;
  let remaining=limit;
  for(let i=0;active>0&&i<bins.length;i++){
    if(!bins[i])continue;
    const cost=2**(i/5);
    if(cost*active>=remaining)return Math.min(ceiling,Math.sqrt(remaining/(4*active)));
    remaining-=cost*bins[i];active-=bins[i];
  }
  return ceiling;
}

// A walk can point outside the capture. Only run this on request. Group
// visible material by direction from the eye, even across the north seam.
// No calibration photos or synthetic surfaces are needed in the player.
export function towardModel(data,{east,up,north}){
  const bins=new Float64Array(24*12*4);
  let best=-1;
  for(let i=0;i<data.length;i+=16){
    const weight=data[i+3];
    if(weight<=0)continue;
    const x=data[i]-east,y=data[i+1]-up,z=data[i+2]+north;
    const side=Math.sqrt(x*x+z*z),length=Math.sqrt(side*side+y*y);
    if(length<=.04)continue;
    const column=(Math.round(Math.atan2(x,-z)*12/Math.PI)+24)%24;
    const row=Math.min(11,Math.floor(Math.atan2(y,side)*12/Math.PI+6));
    const k=(row*24+column)*4;
    bins[k]+=weight;
    bins[k+1]+=weight*x/length;
    bins[k+2]+=weight*y/length;
    bins[k+3]+=weight*z/length;
    if(best===-1||bins[k]>bins[best])best=k;
  }
  if(best===-1)return null;
  const x=bins[best+1],y=bins[best+2],z=bins[best+3];
  return {heading:(Math.atan2(x,-z)/rad+360)%360,
    pitch:Math.max(-85,Math.min(85,Math.atan2(y,Math.hypot(x,z))/rad))};
}

// Real spherical harmonics, camera to splat, in the input file's frame.
// One RGB texel per coefficient. Degree zero already includes the 0.5 bias.
const directional=`
uniform sampler2D colors;
uniform int degree;
uniform mat3 toSource;
vec3 term(int k) {
  return texelFetch(colors,ivec2(k&1023,k>>10),0).rgb;
}
vec3 shade(uint idx,vec3 delta,vec3 fallback) {
  if(degree==0)return fallback;
  int n=degree+1;
  int i=int(idx)*n*n;
  vec3 dir=normalize(toSource*delta);
  float x=dir.x,y=dir.y,z=dir.z;
  vec3 color=term(i)+.488602512*(z*term(i+2)-y*term(i+1)-x*term(i+3));
  if(degree==1)return color;
  float xx=x*x,yy=y*y,zz=z*z;
  color+=1.09254843*(x*y*term(i+4)-y*z*term(i+5)-x*z*term(i+7))+
    .315391565*(2.*zz-xx-yy)*term(i+6)+.546274215*(xx-yy)*term(i+8);
  if(degree==2)return color;
  color+=2.890611443*x*y*z*term(i+10)+1.445305721*z*(xx-yy)*term(i+14)
    +.373176333*z*(2.*zz-3.*(xx+yy))*term(i+12)
    -.59004359*(y*(3.*xx-yy)*term(i+9)+x*(xx-3.*yy)*term(i+15))
    -.457045799*(4.*zz-xx-yy)*(y*term(i+11)+x*term(i+13));
  return color;
}
`;
// Keep earlier camera approvals on the exact original shading path.
const vertex=version=>`#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D source;
uniform vec3 eye, right, up, forward;
uniform vec2 resolution;
uniform float focal, budget, exposure, adaptive;
uniform highp usampler2D sorted;
uniform int visible;
flat out vec4 ink;
out vec2 uv;
${version===3?directional:''}void main() {
  int column=gl_VertexID>>2;
  if(gl_InstanceID*${rowSize}+column>=visible){gl_Position=vec4(2,2,0,1);return;}
  uint idx=texelFetch(sorted,ivec2(column,gl_InstanceID),0).r;
  ivec2 pos=ivec2(int(idx&255u)*4,int(idx>>8u));
  vec4 p=texelFetch(source,pos,0);
  vec3 delta=p.xyz-eye;
  float d=dot(forward,delta);
  if(d<.035){gl_Position=vec4(2,2,0,1);return;}
  vec2 slope=vec2(dot(delta,right),dot(delta,up))/d;
  // A centre nearing the eye plane can project a huge lobe into the
  // scene from far outside the view. Fade it only beyond the image edge.
  vec2 edge=abs(slope*focal)/resolution;
  float weight=adaptive>.5?1.-smoothstep(.59,.68,max(edge.x,edge.y)):1.;
  if(weight<=0.){gl_Position=vec4(2,2,0,1);return;}
  vec4 a=texelFetch(source,pos+ivec2(1,0),0);
  vec4 b=texelFetch(source,pos+ivec2(2,0),0);
  vec4 c=texelFetch(source,pos+ivec2(3,0),0);
  // Differentiate the perspective projection along each world basis vector.
  // The dot products form the 2D covariance. Diagonalize in pixel units.
  mat3 axes=mat3(a.xyz,b.xyz,c.xyz);
  vec3 dx=(right-slope.x*forward)*axes*(focal/d);
  vec3 dy=(up-slope.y*forward)*axes*(focal/d);
  float xx=dot(dx,dx)+.23,xy=dot(dx,dy),yy=dot(dy,dy)+.23;
  float average=.5*(xx+yy);
  vec2 vector=vec2((xx-yy)*.5,xy);
  float disc=length(vector);
  float angle=disc>.00001?.5*atan(vector.y,vector.x):0.;
  vec2 mainAxis=vec2(cos(angle),sin(angle));
  // Avoid filling a frame with thousands of giant near-plane billboards.
  vec2 radii=min(vec2(budget),3.*sqrt(max(vec2(.23),vec2(average+disc,average-disc))));
  uv=vec2((gl_VertexID&1)*2-1,(gl_VertexID&2)-1)*3.;
  vec2 offset=mat2(mainAxis,vec2(-mainAxis.y,mainAxis.x))*(uv*radii/3.);
  gl_Position=vec4(2.*(slope*focal+offset)/resolution,0.,1.);
  ink=vec4(${version===3?'shade(idx,delta,vec3(a.w,b.w,c.w))':'vec3(a.w,b.w,c.w)'}*exposure,p.w*weight);
}`;
const fragment=`#version 300 es
precision highp float;
flat in vec4 ink;
in vec2 uv;
out vec4 pixel;
void main(){
  float r2=dot(uv,uv);
  if(r2>9.)discard;
  pixel=vec4(ink.rgb,ink.a*exp(-.5*r2));
}`;

const unavailable='The capture needs WebGL 2. Try another browser or machine, or use the overhead map to plan your path.';
export function viewer(canvas,version=2) {
  if(![1,2,3].includes(version))throw new Error('Open this camera pass in a matching Studio version.');
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,preserveDrawingBuffer:true});
  if(!gl)throw new Error(unavailable);
  const program=gl.createProgram();
  for(const [type,source] of [[gl.VERTEX_SHADER,vertex(version)],[gl.FRAGMENT_SHADER,fragment]]){
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error(unavailable);
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(unavailable);
  gl.useProgram(program);
  const uniform=name=>gl.getUniformLocation(program,name);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(.018,.026,.06,1);
  function create(index,name){
    const handle=gl.createTexture();
    gl.activeTexture(gl.TEXTURE0+index);
    gl.bindTexture(gl.TEXTURE_2D,handle);
    for(const param of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D,param,gl.NEAREST);
    gl.uniform1i(uniform(name),index);
    return handle;
  }
  const texture=create(0,'source');
  const colors=version===3?create(1,'colors'):null;
  const sorted=create(2,'sorted');
  const buffer=gl.createBuffer(),mesh=triangles();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh,gl.STATIC_DRAW);
  let sort,points,bytes,previous;
  function use(data,light=null) {
    if(light&&(!colors||![1,2,3].includes(light.degree)||light.axes?.length!==9||
        light.values?.length!==data.length/16*3*(light.degree+1)**2))throw new Error(unavailable);
    if(colors){
      gl.activeTexture(gl.TEXTURE1);
      gl.uniform1i(uniform('degree'),light?.degree??0);
      gl.uniformMatrix3fv(uniform('toSource'),false,light?.axes??[1,0,0,0,1,0,0,0,1]);
      if(light){
        const h=Math.ceil(light.values.length/3072);
        const packed=new Float32Array(3072*h);
        packed.set(light.values);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB32F,1024,h,0,gl.RGB,gl.FLOAT,packed);
      }else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB32F,1,1,0,gl.RGB,gl.FLOAT,new Float32Array(3));
    }
    gl.activeTexture(gl.TEXTURE0);
    const rows=Math.ceil(data.length/4096);
    const padded=new Float32Array(4096*rows);
    padded.set(data);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,1024,rows,0,gl.RGBA,gl.FLOAT,padded);
    const depthRows=Math.ceil(data.length/(16*rowSize));
    gl.activeTexture(gl.TEXTURE2);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.R32UI,rowSize,depthRows,0,gl.RED_INTEGER,gl.UNSIGNED_INT,null);
    bytes=mesh.byteLength+padded.byteLength+depthRows*rowSize*4+
      (light?Math.ceil(light.values.length/3072)*3072*4:colors?12:0);
    previous=null;points=data;
    sort=sortFor(data);
    if(gl.getError()!==gl.NO_ERROR)throw new Error(unavailable);
  }
  function draw(pose,basis=cameraBasis(pose)) {
    const {width,height}=canvas;
    gl.viewport(0,0,width,height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const order=sort(basis);
    const focal=width/(2*Math.tan(pose.fov*rad/2));
    const budget=!order.length?0:version===1?
      Math.min(width*.5,Math.max(10,Math.sqrt(46*width*height/order.length))):
      radiusLimit(points,order,basis,width,height,focal);
    if(!budget){
      if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw new Error(unavailable);
      return false;
    }
    const rows=Math.ceil(order.length/rowSize);
    // The sort returns the visible prefix of a row-aligned array. Upload the
    // whole last row and let the vertex shader skip its unused slots.
    gl.activeTexture(gl.TEXTURE2);
    gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,rowSize,rows,gl.RED_INTEGER,gl.UNSIGNED_INT,new Uint32Array(order.buffer));
    gl.uniform1i(uniform('visible'),order.length);
    for(const [name,v] of Object.entries(basis))gl.uniform3fv(uniform(name),v);
    gl.uniform2f(uniform('resolution'),width,height);
    gl.uniform1f(uniform('focal'),focal);
    gl.uniform1f(uniform('exposure'),2**(pose.exposure??0));
    gl.uniform1f(uniform('adaptive'),version>=2?1:0);
    gl.uniform1f(uniform('budget'),budget);
    gl.drawElementsInstanced(gl.TRIANGLES,6*Math.min(rowSize,order.length),gl.UNSIGNED_SHORT,0,rows);
    if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw new Error(unavailable);
    previous=pose;
    return true;
  }
  function face(pose){
    // Turning around twice in place should restore the camera exactly.
    let target;
    if(previous&&['east','up','north','pitch','fov'].every(k=>previous[k]===pose[k])&&
        Math.abs(Math.abs(previous.heading-pose.heading)-180)<.00001)
      target={heading:previous.heading,pitch:previous.pitch};
    else target=towardModel(points,pose);
    if(!target)return null;
    // The gap between two clusters can be wider than a narrow lens. Check
    // the proposed direction before returning it to the walk controls.
    const basis=cameraBasis({...pose,...target});
    const {width,height}=canvas,focal=width/(2*Math.tan(pose.fov*rad/2));
    return radiusLimit(points,sort(basis),basis,width,height,focal)?target:null;
  }
  return {use,draw,face,payloadBytes:()=>bytes,dispose(){
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
    gl.deleteTexture(texture);
    gl.deleteTexture(sorted);
    if(colors)gl.deleteTexture(colors);
  }};
}
