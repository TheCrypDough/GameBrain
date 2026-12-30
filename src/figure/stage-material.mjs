import * as T from '../cast/three.module.js';
import {rgb} from '../look/profiles.mjs';

// Work in display RGB after the camera and tone curve. Use geometry depth
// as well as local contrast so an outline can separate similar colors.
export function lookPass(){
  const uniforms={
    frameSize:{value:new T.Vector2()},levels:{value:new T.Vector4()},paint:{value:new T.Vector4()},
    finish:{value:new T.Vector4()},pigment:{value:Array.from({length:5},()=>new T.Vector3())},
    surface:{value:0},compareAt:{value:0}
  };
  function setup(style,w,h,compare){
    uniforms.frameSize.value.set(w,h);
    uniforms.compareAt.value=compare ? .5 : 0;
    if(!style||!style.mix){uniforms.finish.value.set(0,1,0,1);return;}
    const {grade:g,palette}=style;
    palette.forEach((hex,i)=>uniforms.pigment.value[i].fromArray(rgb(hex)).multiplyScalar(1/255));
    uniforms.levels.value.set(2**(g.light/50),1+g.contrast*.012,g.color/100,g.warmth*.72/255);
    uniforms.paint.value.set(g.tint/100,g.bands/100,g.ink/100,g.glow/100);
    uniforms.finish.value.set(g.grain/100,g.grid,style.mix/100,12-Math.round(.09*g.bands));
    uniforms.surface.value={clean:0,halftone:1,hatch:2,rim:3,fiber:4}[style.texture];
  }
  return {uniforms,setup};
}

export const materialPass=`
  uniform vec2 frameSize;
  uniform vec3 pigment[5];
  uniform vec4 levels,paint,finish;
  uniform int surface;
  uniform float compareAt;
  const vec3 weights=vec3(.2126,.7152,.0722);
  float valueAt(vec2 q,float lod){
    return sqrt(clamp(dot(textureLod(picture,q,lod).rgb,weights),0.,1.));
  }
  float noiseAt(vec2 q){
    vec3 k=fract(vec3(q.xyx)*vec3(.1031,.103,.0973));
    k+=dot(k,k.yzx+33.33);
    return fract((k.x+k.y)*k.z);
  }
  float eyeDepth(vec2 q){
    float z=texture2D(depth,q).x;
    return range.x*range.y/(range.y+z*(range.x-range.y));
  }
  float edgeAt(vec2 q,vec2 axis,float z,float l,float lod){
    vec2 a=q+axis,b=q-axis;
    float za=eyeDepth(a),zb=eyeDepth(b);
    // A second difference suppresses outlines on a continuous tilted plane.
    float crease=abs(za+zb-2.*z)/max(.25,z);
    float la=valueAt(a,lod),lb=valueAt(b,lod);
    float detail=max(abs(la-l),abs(lb-l));
    return max(smoothstep(.005,.04,crease),smoothstep(.09,.42,detail)*.86);
  }
  vec3 ramp(float y){
    float t=floor(clamp(y,0.,1.)*255.+.5)*4./255.;
    vec3 a=mix(pigment[0],pigment[1],min(1.,t));
    a=mix(a,pigment[2],clamp(t-1.,0.,1.));
    a=mix(a,pigment[3],clamp(t-2.,0.,1.));
    return mix(a,pigment[4],max(0.,t-3.));
  }
  vec3 finishLight(vec3 base,vec2 uv,float lod,float z,float blur){
    float y=dot(base,weights);
    float v=clamp((y*levels.x-118./255.)*levels.y+118./255.,0.,1.);
    float mapped=mix(v,floor(v*finish.w+.5)/finish.w,paint.y);
    vec3 detail=(base-y)*levels.z*levels.x*levels.y*(1.-.32*paint.y);
    vec3 result=mix(vec3(mapped)+detail,ramp(mapped),paint.x);
    result+=levels.w*vec3(1.,.12,-1.);
    float unit=min(frameSize.x,frameSize.y)/720.;
    vec2 pos=uv*frameSize/unit;
    float grain=noiseAt(floor(pos))-.5;
    if(paint.w>0.){
      vec3 lights=textureLod(picture,uv,4.6+log2(unit)).rgb;
      result+=paint.w*.39*max(sqrt(lights)-.55,0.);
    }
    if(surface==1){
      vec2 tile=fract(mat2(.866,.5,-.5,.866)*pos/6.)-.5;
      float dots=1.-smoothstep(.0,.15,length(tile)-.44*(1.-v));
      result=mix(result,pigment[0],.60*dots*(1.-.55*blur));
    }else if(surface==2){
      float lines=1.-smoothstep(.06,.22,abs(fract((pos.x-pos.y*.58)/5.)-.5));
      float crosslines=1.-smoothstep(.06,.21,abs(fract((pos.y+pos.x*.27)/6.)-.5));
      float hatch=lines*(1.-smoothstep(.1,.59,v))+crosslines*(1.-smoothstep(0.,.31,v));
      result=mix(result,pigment[0],clamp(.7*hatch,0.,.83));
    }else if(surface==4){
      float paper=noiseAt(floor(pos*vec2(.31,.97)))-.5;
      result+=.1*paper+.042*grain;
    }
    if(paint.z>0.||surface==3){
      float l=valueAt(uv,lod);
      vec2 axis=vec2(max(1.,unit*(.8+paint.z*.68)))/frameSize;
      float edge=max(edgeAt(uv,vec2(axis.x,0.),z,l,lod),edgeAt(uv,vec2(0.,axis.y),z,l,lod));
      edge*=1.-blur*.88;
      if(surface==3)result+=mix(pigment[2],pigment[3],v)*edge*.8;
      else result=mix(result,pigment[0],paint.z*edge);
    }
    result+=grain*finish.x*.48;
    return mix(base,clamp(result,0.,1.),finish.z);
  }
`;

// Depth comes from the same lens and geometry as the subject. Keep
// the focal plane sharp as the camera moves and soften distant scenery.
export function lensPass(renderer,displayRGB=false){
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,10);
  camera.position.z=1;
  let target;
  const grade=lookPass();
  const uniforms={...grade.uniforms,picture:{value:null},depth:{value:null},plane:{value:1},rack:{value:false},aperture:{value:0},range:{value:new T.Vector2()}};
  const mat=new T.ShaderMaterial({
    defines:displayRGB?{GB_DISPLAY_RGB:1}:{},
    uniforms,depthTest:false,depthWrite:false,
    vertexShader:'varying vec2 p; void main(){p=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`varying vec2 p;
      uniform sampler2D picture,depth;
      uniform vec2 range;
      uniform float plane,aperture;
      uniform bool rack;
      ${materialPass}
      void main(){
        bool applyLook=finish.z>0.&&p.x>=compareAt;
        float block=applyLook&&finish.y>1.?max(1.,round(mix(1.,finish.y,finish.z)*min(frameSize.x,frameSize.y)/720.)):1.;
        vec2 q=block>1.?(floor(p*frameSize/block)+.5)*block/frameSize:p;
        float metres=eyeDepth(q);
        float delta=abs(metres-plane);
        float falloff=rack?smoothstep(.095,1.42,delta):smoothstep(.34,4.5,delta);
        float radius=1.+falloff*aperture;
        float lod=log2(radius);
        vec3 rgb=textureLod(picture,q,lod).rgb;
        gl_FragColor=vec4(rgb,1.);
        #ifndef GB_DISPLAY_RGB
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        #endif
        if(applyLook)gl_FragColor.rgb=finishLight(gl_FragColor.rgb,q,lod,metres,falloff*min(1.,aperture));
        if(compareAt>0.&&abs(p.x-compareAt)<1./frameSize.x)gl_FragColor.rgb=vec3(1.);
      }`
  });
  const quad=new T.PlaneGeometry(2,2);
  scene.add(new T.Mesh(quad,mat));
  return {
    render(world,lens,w,h,distance,strength,style,compare,rack=false){
      if(!strength&&!style?.mix){renderer.render(world,lens);return;}
      grade.setup(style,w,h,compare&&style?.mix);
      if(!target||target.width!==w||target.height!==h){
        target?.dispose();
        target=new T.WebGLRenderTarget(w,h,{samples:4,depthTexture:new T.DepthTexture(w,h),
          minFilter:displayRGB?T.LinearFilter:T.LinearMipmapLinearFilter,generateMipmaps:!displayRGB});
        uniforms.picture.value=target.texture;
        uniforms.depth.value=target.depthTexture;
      }
      renderer.setRenderTarget(target);
      renderer.render(world,lens);
      renderer.setRenderTarget(null);
      uniforms.plane.value=distance;
      uniforms.rack.value=rack;
      uniforms.aperture.value=strength*Math.min(w,h)/720;
      uniforms.range.value.set(lens.near,lens.far);
      renderer.render(scene,camera);
    },
    dispose(){target?.dispose();quad.dispose();mat.dispose();}
  };
}
