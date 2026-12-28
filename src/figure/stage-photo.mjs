import * as T from '../cast/three.module.js';
import {discard} from './stage-set.mjs';

// Decode only the selected, verified bytes. The print host provides a
// private URL for the identical snapshot. No project path enters a shader.
export async function decodePlate(url,signal){
  const res=await fetch(url,{signal,cache:'no-store',redirect:'error'});
  if(!res.ok||!['image/png','image/jpeg'].includes(res.headers.get('Content-Type')?.split(';')[0]))
    throw new Error('Image unavailable.');
  const bitmap=await createImageBitmap(await res.blob());
  try{
    if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>16777216)
      throw new Error('Use a smaller background.');
    const texture=new T.Texture(bitmap);
    texture.colorSpace=T.SRGBColorSpace;
    texture.flipY=false;
    texture.wrapS=T.RepeatWrapping;
    texture.needsUpdate=true;
    return {texture,aspect:bitmap.width/bitmap.height,dispose(){texture.dispose();bitmap.close();}};
  }catch(error){bitmap.close();throw error;}
}

export function photoSet(scene,image){
  const group=new T.Group();
  scene.fog=null;
  scene.background=new T.Color('#202232');
  scene.add(group);
  const uniforms={
    art:{value:image.texture},fit:{value:new T.Vector2()},bias:{value:new T.Vector2()},
    spin:{value:new T.Matrix3()},panorama:{value:false}
  };
  const shader=new T.ShaderMaterial({
    uniforms,depthWrite:false,depthTest:false,
    vertexShader:`varying vec2 coord;
      void main(){coord=uv;gl_Position=vec4(position.xy,1.,1.);}`,
    fragmentShader:`varying vec2 coord;
      uniform sampler2D art;
      uniform vec2 fit,bias;
      uniform mat3 spin;
      uniform bool panorama;
      void main(){
        vec2 uv=(coord-.5)*fit+bias;
        if(panorama){
          vec3 d=normalize(spin*vec3((coord*2.-1.)*fit,-1.));
          uv=vec2(atan(d.x,-d.z)/(2.*3.14159265)+.5,asin(clamp(d.y,-1.,1.))/3.14159265+.5);
        }
        vec2 lookup=vec2(uv.x,1.-uv.y);
        vec2 dx=dFdx(lookup),dy=dFdy(lookup);
        dx.x-=round(dx.x);dy.x-=round(dy.x);
        vec4 color=textureGrad(art,lookup,dx,dy);
        gl_FragColor=vec4(mix(vec3(.055),color.rgb,color.a),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const wall=new T.Mesh(new T.PlaneGeometry(2,2),shader);
  wall.renderOrder=-999;
  wall.frustumCulled=false;
  group.add(wall);
  const shadow=new T.Mesh(new T.PlaneGeometry(24,24),new T.ShadowMaterial({depthWrite:false,color:0x17131a}));
  shadow.rotation.x=-Math.PI/2;
  shadow.receiveShadow=true;
  group.add(shadow);
  const rotation=new T.Matrix4(),cameraWorld=new T.Matrix4(),angles=new T.Euler(0,0,0,'YXZ');
  return {
    update(_,camera,plate){
      shadow.material.opacity=plate.shadow/100;
      shadow.visible=!!plate.shadow;
      const spherical=plate.mode==='sphere';
      uniforms.panorama.value=spherical;
      if(spherical){
        const y=Math.tan(T.MathUtils.degToRad(camera.fov/2));
        uniforms.fit.value.set(camera.aspect*y,y);
        angles.set(T.MathUtils.degToRad(plate.tilt),-T.MathUtils.degToRad(plate.heading),0);
        cameraWorld.makeRotationFromQuaternion(camera.quaternion);
        uniforms.spin.value.setFromMatrix4(rotation.makeRotationFromEuler(angles).multiply(cameraWorld));
      }else{
        const ratio=camera.aspect/image.aspect;
        const w=Math.min(1,ratio)*100/plate.zoom,h=Math.min(1,1/ratio)*100/plate.zoom;
        uniforms.fit.value.set(w,h);
        uniforms.bias.value.set(.5+plate.x*.005*(1-w),.5+plate.y*.005*(1-h));
      }
    },
    dispose(){scene.remove(group);discard(group);}
  };
}
