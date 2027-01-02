import { Color } from 'three';
import { degree } from './geometry.mjs';

// The stage uses centimetres, Z up, X north, Y west. A Y reflection
// takes these positions to the Unreal locations in the engine kit.
export const cm=([x,y,z])=>[-100*z,-100*x,100*y];
export const normal=([x,y,z])=>[-z,-x,y];
export const tuple=v=>'('+v.map(x=>Number(x.toFixed(8))).join(', ')+')';
const unit=v=>v.map(n=>n/Math.hypot(...v));

function cameraMatrix(eye,forward){
  // USD row vectors. The camera looks along local -Z, with Y upwards.
  const [a,b,c]=normal(forward);
  const [x,y]=a===0&&b===0?[1,0]:unit([a,b]);
  return '('+[tuple([y,-x,0,0]),tuple([-x*c,-y*c,Math.hypot(a,b),0]),
    tuple([-a,-b,-c,0]),tuple([...cm(eye),1])].join(', ')+')';
}

function track(type,frames,value){
  const line=type+' = '+value(frames[0]);
  if(frames.length===1)return line;
  const samples=frames.map((f,i)=>'      '+i+': '+value(f)).join(',\n');
  return line+'\n    '+type+'.timeSamples = {\n'+samples+'\n    }';
}

export function header(film,base=false){
  return `#usda 1.0
(
    defaultPrim = "Studio"
    metersPerUnit = 0.01
    upAxis = "Z"
    framesPerSecond = ${film.fps}
    timeCodesPerSecond = ${film.fps}
    startTimeCode = 0
    endTimeCode = ${Math.max(0,film.frames.length-1)}${base?'':'\n    subLayers = [@./Shot.usda@]'}
)
def Xform "Studio" {
`;
}

function practicals(plan,quality){
  if(quality==='blockout')return '';
  return plan.props.filter(p=>p.kind==='lamp'||p.kind==='model').slice(0,quality==='full'?5:2).map(p=>{
    // In a path tracer the bulb itself blocks a light at its centre.
    // Move the emitter just beyond its edge, toward the approach.
    const orb=p.kind==='model',[east,north]=p.at;
    const offset=Math.max(p.width,p.depth)*(orb?.106:.31)+(orb?.15:.07);
    const h=plan.start.heading*degree;
    const position=cm([east-offset*Math.sin(h),(p.levelBase??0)+p.height*(orb?.64:.876),-north+offset*Math.cos(h)]);
    return `
  def SphereLight "Light_${p.id.replaceAll('-','_')}" {
    bool inputs:normalize = true
    bool inputs:treatAsPoint = true
    float inputs:radius = 0.16
    float inputs:intensity = ${orb?32:20}
    color3f inputs:color = (1, 0.55, 0.24)
    double3 xformOp:translate = ${tuple(position)}
    uniform token[] xformOpOrder = ["xformOp:translate"]
  }`;
  }).join('');
}

function stairs(lights){
  // Normalized RectLights keep power independent of stage units.
  return lights.map(l=>`
  def RectLight "${l.name}" {
    bool inputs:normalize = true
    float inputs:width = ${l.width*100}
    float inputs:height = ${l.height*100}
    float inputs:intensity = ${l.watts}
    color3f inputs:color = ${tuple(new Color(l.color).toArray())}
    matrix4d xformOp:transform = ${cameraMatrix(l.eye,l.forward)}
    uniform token[] xformOpOrder = ["xformOp:transform"]
  }`).join('');
}

export function shotLayer({film,light,plan,quality,fill:stairLights=[]}){
  const frames=film.frames.length?film.frames:[film.start];
  const lens=f=>Number((18/Math.tan(f.horizontalFov*degree/2)).toFixed(8));
  const measured=light.time==='measured';
  const sky=tuple(new Color(light.sky).toArray());
  const fill=measured?`def DomeLight "Fill" {
    float inputs:intensity = ${light.ambient/Math.PI}
    color3f inputs:color = ${tuple(new Color(light.air).toArray())}
  }`:null;
  return header(film,true)+`
  def Camera "Walkthrough" {
    token projection = "perspective"
    float horizontalAperture = 36${measured?'\n    float exposure = '+plan.daylight.stops:''}
    float verticalAperture = 20.25
    float2 clippingRange = (4, 220000)
    ${track('float focalLength',frames,lens)}
    ${track('matrix4d xformOp:transform',frames,f=>cameraMatrix(f.eye,f.forward))}
    uniform token[] xformOpOrder = ["xformOp:transform"]
  }
  def DistantLight "Key" {
    float inputs:angle = ${light.diameter??6.88}
    float inputs:intensity = ${light.intensity}
    color3f inputs:color = ${sky}
    matrix4d xformOp:transform = ${cameraMatrix(light.sun,unit(light.sun.map(n=>-n)))}
    uniform token[] xformOpOrder = ["xformOp:transform"]
  }
  ${fill??`def DistantLight "Fill" {
    float inputs:angle = 17
    float inputs:intensity = 1.2
    color3f inputs:color = (0.7, 0.85, 1)
    float3 xformOp:rotateXYZ = (0, -66, ${10-plan.start.heading})
    uniform token[] xformOpOrder = ["xformOp:rotateXYZ"]
  }`}${practicals(plan,quality)}${stairs(stairLights)}
}
`;
}
