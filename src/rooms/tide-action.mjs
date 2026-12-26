import * as T from './vendor/three.module.js';
import {boatPose,tideAt} from './tide-time.mjs';
import {vessel} from './tide-vessel.mjs';

function effects(world,side){
  const ship=vessel(T,side===-1);
  const token=ship.clone();
  const carrier=new T.Group();
  const brass=new T.MeshStandardMaterial({color:0xe7a447,metalness:.44,roughness:.39});
  const stem=new T.Mesh(new T.CylinderGeometry(.009,.018,1,10),brass);
  const pivot=new T.Vector3(0,1.49,-8.8),up=new T.Vector3(0,1,0),arm=new T.Vector3();
  const gold=new T.MeshBasicMaterial({color:0xffe389,toneMapped:false});
  const ring=new T.Mesh(new T.TorusGeometry(.34,.009,6,48),brass);
  ring.rotation.x=Math.PI/2;
  const base=new T.Mesh(new T.CylinderGeometry(.335,.285,.045,32),brass);
  base.position.y=-.03;
  const turntable=new T.Mesh(new T.CylinderGeometry(.31,.31,.015,32),side<0?gold:new T.MeshBasicMaterial({color:0x52dfd5}));
  turntable.position.y=-.006;
  carrier.add(token,ring,base,turntable);
  const waves=new T.InstancedMesh(new T.SphereGeometry(1,8,4),
    new T.MeshBasicMaterial({color:0xfff2c5,transparent:true,opacity:.68,depthWrite:false}),24);
  const sparks=new T.InstancedMesh(new T.OctahedronGeometry(1),gold,32);
  for(const mesh of [waves,sparks])mesh.frustumCulled=false;
  const dummy=new T.Object3D();
  world.add(ship,carrier,stem,waves,sparks);
  return (boat,moment)=>{
    const {seconds:t}=moment;
    const {size,sparks:flash,phase,position,rotation,platform,scale,stemSize,turn}=boatPose(boat,moment,side);
    const [x,,z]=position,[east,height]=platform;
    ship.visible=waves.visible=size>.001;
    carrier.visible=stem.visible=stemSize>.001;
    sparks.visible=flash>.001;
    ship.position.fromArray(position);
    ship.rotation.set(...rotation,'YXZ');
    ship.scale.setScalar(size);
    if(waves.visible){
      for(let i=0;i<waves.count;i++){
        const drift=(i/24+t*.21)%1;
        dummy.position.set(x+side*(drift*12-4.6)*size,-3.169,z+(i%2?1:-1)*(1.27+drift*2.55)*size);
        dummy.scale.set(size*(.52+.55*Math.sin(drift*Math.PI)),.03,.091*size*(1-drift));
        dummy.rotation.y=(i%2?1:-1)*side*-.19;
        dummy.updateMatrix();waves.setMatrixAt(i,dummy.matrix);
      }
      waves.instanceMatrix.needsUpdate=true;
    }
    carrier.position.fromArray(platform);
    carrier.scale.setScalar(scale);
    arm.subVectors(carrier.position,pivot);
    stem.position.copy(pivot).addScaledVector(arm,.5);
    stem.scale.set(stemSize,arm.length(),stemSize);
    stem.quaternion.setFromUnitVectors(up,arm.normalize());
    token.rotation.set(0,turn,rotation[2]);
    token.scale.setScalar(.063);
    token.position.y=.022;
    if(sparks.visible){
      for(let i=0;i<sparks.count;i++){
        const a=i*2.39996+phase,rad=(.06+(i%7)*.036)*flash;
        dummy.position.set(east+rad*Math.cos(a),height+.052+(i*13%32)*.027*flash,platform[2]+rad*Math.sin(a));
        dummy.scale.setScalar((.009+.004*(i%3))*flash);
        dummy.updateMatrix();sparks.setMatrixAt(i,dummy.matrix);
      }
      sparks.instanceMatrix.needsUpdate=true;
    }
  };
}

export function tideAction(world){
  const ferry=effects(world,-1),school=effects(world,1);
  return cue=>{
    const moment=tideAt(cue);
    ferry(moment.ferry,moment);
    school(moment.school,moment);
  };
}
