import * as T from './vendor/three.module.js';
import {noise} from './palette.mjs';

// The tide is scenery outside the editable land. Freeze time for comparisons.
export function sea(scene,w){
  const {nx,nz}=w;
  const mask=new Uint8Array(nx*nz),map=new T.DataTexture(mask,nx,nz,T.RedFormat);
  const clock={value:0},hue={value:new T.Color()},haze={value:new T.Color()};
  const shader=new T.ShaderMaterial({
    uniforms:{stamp:clock,mask:{value:map},size:{value:new T.Vector2(nx,nz)},sea:{value:hue.value},mist:{value:haze.value}},
    vertexShader:`varying vec3 point;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        point=p.xyz;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:`uniform sampler2D mask;uniform vec2 size;uniform float stamp;
    uniform vec3 sea,mist; varying vec3 point;
    float hash(vec2 p){return fract(sin(dot(p,vec2(33.63,17.44)))*29452.12);}
    float land(vec2 p){
      vec2 uv=(p+.5)/size;
      if(min(uv.x,uv.y)<0.||max(uv.x,uv.y)>1.)return 0.;
      return texture2D(mask,uv).r;
    }
    void main(){
      vec2 p=floor(point.xz);
      vec2 delta=abs(p-size*.5)/(size*.5);
      float t=stamp*.68;
      float swell1=sin(p.y*.13+p.x*.07-t*.48);
      float swell2=sin(p.x*.11-p.y*.03+t*.65);
      float wave=sin(p.x*.35+swell1+t)+sin(p.y*.72+swell2+t*.84)+sin((p.x+p.y)*.29-t);
      float d=length(delta);
      float swell=hash(floor(p*vec2(.33,.75)));
      vec3 rgb=sea*(.8+.025*floor(wave*2.)+swell*.09);
      rgb=mix(rgb,rgb*vec3(1.8,1.75,1.22),smoothstep(.0,.65,1.36-d));
      float sparkle=smoothstep(1.36,2.8,wave)*step(.78,swell);
      rgb+=sparkle*(.14+hash(p)*.43);
      vec2 f=vec2(1.,0.);
      float rim=max(max(land(p+f),land(p-f)),max(land(p+f.yx),land(p-f.yx)));
      rgb=mix(rgb,vec3(.72,.98,.89),rim*.82);
      float faraway=smoothstep(140.,420.,length(p-size*.5));
      gl_FragColor=vec4(mix(rgb,mist,faraway),1.);
      #include <colorspace_fragment>
    }`
  });
  const plane=new T.Mesh(new T.PlaneGeometry(4000,4000),shader);
  plane.rotation.x=-Math.PI/2;plane.position.set(nx/2,8.2,nz/2);scene.add(plane);
  const clouds=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial({color:0xfff7df}),78);
  const o=new T.Object3D();
  for(let i=0;i<clouds.count;i++){
    const k=i%13,j=Math.floor(i/13),angle=(k+.45)*Math.PI*2/13;
    const x=nx/2+Math.sin(angle)*295,z=nz/2+Math.cos(angle)*295;
    o.position.set(x+j*6,40+noise(k,312,5)*38+noise(k,j,0)*8,z+j*2);
    o.scale.set(12+noise(k,j,10)*20,5+noise(j,27,k)*9,8+noise(k,52,j)*18);
    o.updateMatrix();clouds.setMatrixAt(i,o.matrix);
  }
  scene.add(clouds);
  return {
    light(sea,sky,cloud){hue.value.set(sea);haze.value.set(sky);clouds.material.color.set(cloud);},
    time(seconds){clock.value=seconds;},
    map(w){
      for(let z=0;z<nz;z++)for(let x=0;x<nx;x++)mask[x+z*nx]=w.get(x,8,z)||w.get(x,9,z)?255:0;
      map.needsUpdate=true;
    }
  };
}
