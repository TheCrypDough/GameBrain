import assert from 'node:assert/strict';
import {studio,unpack,extract} from './scene-studio.mjs';
import {borrowedHour,tideMarks} from '../../src/story-lab/borrowed-hour.mjs';
import {empty,addFloor,addOpening,addProp,addWall} from '../../src/rooms/plan.mjs';
import {cutData} from '../../src/story-lab/engine/project.mjs';
import {publicScene} from '../../src/story-lab/scene.mjs';

function readingRoom(){
  const plan=empty();
  const points=[[-5,-7],[5,-7],[5,7],[2,11],[-4,9]];
  addFloor(plan,points);
  points.forEach((a,i)=>addWall(plan,a,points[(i+1)%points.length]));
  addOpening(plan,plan.walls[0].id,5,'door');
  addOpening(plan,plan.walls[2].id,2,'window');
  addProp(plan,'bench',[-2.5,6.1]).angle=-33;
  addProp(plan,'lamp',[3.7,-3.3]);
  plan.stops=[[-2,-4,20],[.5,-2,50],[1,1,6],[2.2,5.5,-38]].map(([east,north,heading],i)=>
    ({east,north,heading,height:1.1+.2*i,pitch:3-i*4,fov:56+i*7,seconds:2}));
  plan.name='Private residence';plan.source='Survey receipt';plan.walls[0].id='private-id';
  return plan;
}

export async function stagedProject(t,engine,custom=false){
  const {p,store,save,approve,send,base}=await studio(t);
  const layout=custom&&store.library.places.rooms.save(p,'design','',JSON.stringify(readingRoom()));
  const take=custom?save({...borrowedHour,film:'left',line:'“Go away, <color=red>boats</color>.” 雨'},
    {...tideMarks,event:'none',source:layout.id,light:'blue'}):save();
  const review=approve(take);
  const files=await unpack(await send(base+'/'+take.id+'/'+engine,{review}),engine);
  return {files,take,p,review,layout,...await extract(t,files)};
}

export async function checkEditorAccess(t,engine){
  const {p,other,base,save,approve,send}=await studio(t);
  const plain=save(borrowedHour,null),prior=approve(plain);
  assert.equal((await send(base+'/'+plain.id+'/'+engine,{review:prior})).status,409);
  const take=save(),url=base+'/'+take.id,link=url+'/'+engine;
  assert.doesNotMatch(await (await send(url)).text(),new RegExp('data-'+engine+'-cut','u'));
  assert.equal((await send(link,{review:prior})).status,409);
  const review=approve(take);
  assert.match(await (await send(url)).text(),new RegExp('data-download-'+engine,'u'));
  assert.equal((await send(link,{review},false)).status,401);
  assert.equal((await send(link,{review},true,'https://other.invalid')).status,403);
  assert.equal((await send(link,{review,script:'other.cs'})).status,400);
  assert.equal((await send(link.replace(p,other),{review})).status,404);
  save({...take.scene,film:'left'},undefined,take.id);
  assert.equal((await send(link,{review})).status,409);
}

export function checkApprovedContent({files,take,p,review,layout},custom,data,storyFile=data+'story.json'){
  const story=JSON.parse(files[storyFile]);
  assert.deepEqual(story,JSON.parse(JSON.stringify(cutData(take))));
  assert.deepEqual(story.scene,publicScene(take.scene));
  assert.equal(story.coast,!custom);
  assert.equal(JSON.parse(files[data+'layout.json']).light.time,custom?'blue':'sunset');
  const page=files['Play.html'].toString();
  const copy=JSON.parse(Buffer.from(page.match(/id="file:scene\.json">([a-zA-Z0-9+/=]+)/u)[1],'base64'));
  assert.deepEqual(copy,publicScene(take.scene,take.location));
  for(const name of ['layout.glb','collision.glb',...custom?[]:['ferry.glb','school.glb']]){
    const bytes=files[data+name];
    assert.equal(bytes.toString('ascii',0,4),'glTF');
    assert.equal(bytes.readUInt32LE(8),bytes.length);
    assert.ok(JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12))).meshes.length>0);
  }
  if(custom)assert.ok(!files[data+'ferry.glb']&&!files[data+'school.glb']);
  const hidden=[p,take.id,review,'Private author','Hidden author notes',take.scene.prose,take.scene.want,
    take.scene.secret,'Private residence','Survey receipt','private-id',...custom?[layout.id]:[]];
  for(const [name,bytes] of Object.entries(files)){
    for(const word of hidden)assert.ok(!bytes.includes(word),name);
    if(/\.(?:py|h|cpp|cs)$/u.test(name))assert.ok(!bytes.includes(take.scene.line),name);
  }
}
