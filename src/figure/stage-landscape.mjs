import * as T from '../cast/three.module.js';
import {sampleEnvironment} from '../environment/sampler.mjs';
import {relief,woodland,shadows,rainfall,snowfall} from '../landscape/mesh.mjs';
import {canopy} from '../landscape/canopy.mjs';
import {uniforms,terrainPaint,light,skyDome,groundShader,seaShader,plantShader} from '../landscape/light.mjs';
import {discard} from './stage-set.mjs';
import {locationGround,openBearing} from './stage-ground.mjs';

// One repeatable wood grain for the whole landing. Deform its bands around
// small knots and give each board a different strip of the same timber.
function wood(){
  const w=512,h=256,rgb=new Uint8Array(w*h*4);
  const colors=[[145,113,91],[126,103,84],[109,93,81],[157,131,108],[133,108,91],[122,97,77],[136,118,97],[120,107,93]];
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const row=j>>5,t=j%32,x=(i-(93+173*row)%460)/18,y=(t-(9+3*row%14))/4;
    const knot=Math.exp(-.65*(x*x+y*y));
    const line=t*.9+Math.sin(i*.031+row)+Math.sin(i*.063+j*.48)*.4+knot*5;
    const grain=6*Math.sin(line*2)+3*Math.sin(line*5)+4*Math.sin(i*43+j*13)-knot*33;
    const edge=t===0||t===31?-42:t===1?11:0;
    const k=(j*w+i)*4;
    for(let c=0;c<3;c++)rgb[k+c]=Math.max(0,colors[row][c]+grain+edge);
    rgb[k+3]=255;
  }
  const map=new T.DataTexture(rgb,w,h);
  map.colorSpace=T.SRGBColorSpace;
  map.wrapS=T.RepeatWrapping;
  map.generateMipmaps=true;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  const timber=new T.MeshStandardMaterial({map,roughness:.89});
  timber.addEventListener('dispose',()=>map.dispose());
  return timber;
}

function platform(){
  const group=new T.Group(),timber=wood();
  const bronze=new T.MeshStandardMaterial({color:0x605349,roughness:.52,metalness:.54});
  const oak=new T.MeshStandardMaterial({color:0x665448,roughness:.79});
  const add=(geometry,material,x,y,z)=>{
    const mesh=new T.Mesh(geometry,material);
    mesh.position.set(x,y,z);
    mesh.receiveShadow=true;
    group.add(mesh);
    return mesh;
  };
  for(let i=0;i<21;i++){
    const plank=new T.BoxGeometry(9,.18,.285),uv=plank.attributes.uv;
    for(let j=0;j<uv.count;j++)uv.setXY(j,uv.getX(j)+i*.227,((i*5%8)+uv.getY(j))/8);
    add(plank,timber,0,-.09,(i-10)*.29);
  }
  const beam=new T.CylinderGeometry(.135,.17,4.6,16);
  const rim=new T.CylinderGeometry(.142,.142,.065,16);
  for(const x of [-4.19,4.19])for(const z of [-2.81,2.81]){
    add(beam,oak,x,-1.88,z).castShadow=true;
    add(rim,bronze,x,.34,z);
    add(rim,bronze,x,.08,z);
  }
  return group;
}

function shadow(){
  const plane=new T.Mesh(new T.CircleGeometry(5.8,32),new T.ShadowMaterial({opacity:.48,depthWrite:false}));
  plane.rotation.x=-Math.PI/2;
  plane.position.y=.008;
  plane.receiveShadow=true;
  return plane;
}

// Landscape paints display RGB. The Film stage composites in linear space
// and applies the selected treatment once at the end of the lens pass.
function linear(material){
  material.fragmentShader=material.fragmentShader.replace('void main(){','void drawLandscape(){')+`
    void main(){
      drawLandscape();
      gl_FragColor.rgb=pow(max(gl_FragColor.rgb,vec3(0.)),vec3(2.1))*.91;
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `;
  return material;
}

export function exterior(site){
  const groundInfo=locationGround(site);
  const {plan,grid,roots,east,north,height,pier,name}=groundInfo;
  const world=new T.Scene(),anchor=new T.Group(),u=uniforms(),rain=rainfall(),snow=snowfall();
  linear(snow.points.material);
  const sky=skyDome(u);
  linear(sky.material);
  const ground=relief(grid);
  const land=new T.Mesh(ground,linear(groundShader(u)));
  land.material.side=T.DoubleSide;
  // The stage uses the moving sky directly for the reflection. Keep the
  // projector outside the texture border to omit the viewport mirror pass.
  const projector=new T.Matrix4().makeTranslation(4096,4096,0);
  const water=new T.Mesh(ground,linear(seaShader(u,null,projector)));
  water.frustumCulled=false;
  terrainPaint(u,site.surface);
  light(u,site.land,plan,sampleEnvironment(plan.profile,site.clock));
  shadows(ground,grid,roots,u.sun.value);
  if(roots.length){
    const trees=new T.Mesh(site.surface==='classic'?woodland(roots):canopy(roots,site.surface),linear(plantShader(u)));
    world.add(trees);
  }
  anchor.position.set(east,height,-north);
  anchor.add(pier?platform():shadow());
  world.add(land,water,sky,rain.lines,snow.points,anchor);
  const camera=new T.PerspectiveCamera();
  const offset=(n,positive,negative)=>Math.abs(n)+' m '+(n<0?negative:positive);
  const note=name+' · '+(pier?'timber landing':'level clearing')+' · '+
    offset(east,'east','west')+', '+offset(north,'north','south');
  return {note,opening:openBearing(groundInfo),dispose:()=>discard(world),render(scene,local,location,second,paint,height){
    // Only the draw pass needs world coordinates. Actors, imported models,
    // camera blocking and interactive movement always work in local metres.
    anchor.rotation.y=-location.bearing*Math.PI/180;
    anchor.updateMatrixWorld(true);
    camera.copy(local,false);
    camera.far=2600;
    if(camera.position.y<.12){
      const centre=camera.getWorldDirection(new T.Vector3()).multiplyScalar(camera.position.length()).add(camera.position);
      camera.position.y=.12;camera.lookAt(centre);
    }
    camera.position.applyMatrix4(anchor.matrixWorld);
    camera.quaternion.premultiply(anchor.quaternion);
    camera.updateProjectionMatrix();
    const state=sampleEnvironment(plan.profile,location.clock+second);
    light(u,location.land,plan,state);
    rain.update(camera,state);
    snow.update(plan,state,height,u.energy.value);
    anchor.add(scene);
    try{paint(world,camera);}
    finally{
      anchor.remove(scene);
      scene.updateMatrixWorld(true);
    }
  }};
}
