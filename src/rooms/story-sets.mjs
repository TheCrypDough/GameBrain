import {addOpening,addProp,addRoom,empty} from './plan.mjs';
import {observatory} from './practice.mjs';

export const practiceSets=new Map([
  ['tide',{name:'The Tide Room',create:observatory}],
  ['schoolhouse',{name:'The schoolhouse',create:schoolroom}],
  ['post-office',{name:'The post office',create:postOffice}]
]);

export function schoolroom(){
  const plan=empty();
  plan.name='The schoolhouse';
  addRoom(plan,[-5,-2],[5,8]);
  addOpening(plan,plan.walls[0].id,5,'door');
  addOpening(plan,plan.walls[2].id,5,'door');
  plan.walls[2].finish='cedar';
  for(const wall of [1,3])for(const at of [1.8,5,8.2])addOpening(plan,plan.walls[wall].id,at,'window');
  for(const x of [-2.4,2.4])for(const y of [0,2,4]){
    addProp(plan,'table',[x,y]);
    addProp(plan,'bench',[x,y-.65]);
  }
  for(const x of [-2.65,2.65])addProp(plan,'coats',[x,7.58]);
  plan.stops=[[-.2,-1.45,4,0,1.16],[0,.76,0,0,1.38],[0,3.4,0,-3,1.43],[-1.95,6.2,346,-9,1.39]]
    .map(([east,north,heading,pitch,height])=>({east,north,heading,pitch,height,seconds:2,fov:60}));
  return plan;
}

export function postOffice(){
  const plan=empty();
  plan.name='The post office';
  addRoom(plan,[-4,-1],[4,8]);
  plan.walls[2].finish='steel';
  addOpening(plan,plan.walls[0].id,4,'door');
  addOpening(plan,plan.walls[2].id,4,'window');
  for(const x of [-2.35,2.35]){
    addProp(plan,'cabinet',[x,7.62]);
    addProp(plan,'lamp',[x,6.5]);
  }
  for(const at of [1.7,4.4,7.1])addOpening(plan,plan.walls[1].id,at,'window');
  const counter=addProp(plan,'block',[-1.35,5.78]);
  Object.assign(counter,{width:2.66,height:1.08,depth:.76,finish:'cedar'});
  addProp(plan,'post',[1.35,5.78]);
  addProp(plan,'plant',[3.35,5.4]);
  addProp(plan,'plant',[-3.25,5.4]).angle=49;
  addProp(plan,'sofa',[-3.1,2.8]).angle=90;
  addProp(plan,'bench',[2.95,2.9]).angle=-90;
  plan.stops=[[0,-.3,351,-6,1.4],[-1.62,4.38,58,-8,1.64],[0,3.09,18,-8,1.6],[1.66,4.43,-23,-12,1.48]]
    .map(([east,north,heading,pitch,height])=>({east,north,heading,pitch,height,seconds:2,fov:62}));
  return plan;
}
