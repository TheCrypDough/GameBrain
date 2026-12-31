import {workflows} from './workflows.mjs';
import {startingTeams} from './starting-teams.mjs';
import {isDraftRound} from './draft-round.mjs';
import {productionRoute} from './production-route.mjs';
import {passage} from './handoff.mjs';
import {specialistMessageLimit} from '../specialist-conversations.mjs';

// Every entry after the reason names the earlier steps that a recipient
// needs, starting with recipient 2. An empty list means start separately.
// Individual jobs can supply a specific field instead of their first idea.
const from=(position,field)=>({position,field});
const routes={
  return:['Compare the reason the character came back with what the player can actually do on return.',
    [1],[1,2],[2,3]],
  universe:['Give the world builder both the first premise and the team’s direction. Check the world rule against that direction.',
    [1],[1,2],[3],[from(2,'north'),4]],
  adapt:['Keep the prose turn beside the proposed scene. Check the cut against the story before drawing the next shot.',
    [1],[from(1,'turn'),2],[from(2,'turn'),3],[from(3,'scene'),from(4,'turn')],[4,5]],
  arc:['Keep the character’s drive visible as the writer develops the turn and the editor checks the cutaway.',
    [1],[1,2],[3],[3,from(4,'insert')]],
  quest:['Give the quest team the player choice and the character’s response. Follow both paths into the return state.',
    [1],[1,2],[3],[3,from(4,'completion')]],
  speak:['Keep casting direction with the line. Review the timing and the dubbed take together before directing another reading.',
    [1],[1,2],[from(2,'read'),from(3,'timing')],[3,4]],
  character:['Design costume and face from one character intention. Consider fit, motion and the finished portrait together.',
    [1],[1],[from(2,'forms'),3],[2,4]],
  designsheet:['Check the model and the lighting against the same design sheet before trusting a silhouette.',
    [1],[1,2],[2,from(3,'deform')]],
  duet:['Carry the board turn through layout and acting. Compare the illustrated timing with the board at the cut.',
    [1],[2],[from(2,'turn'),3],[2,4]],
  cel:['Keep the board alongside the layered drawing. Check key timing against the original turn.',
    [1],[2],[from(2,'turn'),from(3,'layers')],[2,4]],
  feature:['Give animation both the model and its rig limits. Stage the motion against the original visual direction.',
    [1],[2],[3],[from(3,'build'),from(4,'limits')],[from(2,'frame'),5]],
  fabric:['Let cloth and rigging start from the costume. Combine the movement limits before the Blender build.',
    [from(1,'motion')],[2],[2],[3,from(4,'limits')],[3,5]],
  miniature:['Give the camera team both the miniature build and the planned depth layers.',
    [1],[from(1,'frame'),from(2,'build')],[3],[3,from(4,'depth')]],
  location:['Keep the location risk beside the staging plan and check both against the proposed coverage.',
    [1],[2],[3],[3,4],[3,5]],
  bloodshot:['Protect the reveal when writing both endings. Try them against the proposed crop and camera path.',
    [from(1,'intent')],[from(1,'intent'),2],[2,3]],
  camera:['Keep the board beside the camera move. Let the editor compare the intended turn with the Blender plan.',
    [1],[2],[from(2,'turn'),3],[2,4]],
  take:['Keep the board in view through coverage. Give the editor both the take and the proposed insert.',
    [1],[2],[from(2,'turn'),from(3,'keys')],[4],[from(4,'move'),from(5,'insert')]],
  sound:['Give the mixer the intended read, environment and score cue. Work on the environment and cue in parallel.',
    [from(1,'pauses')],[2],[2],[from(2,'read'),from(3,'noise'),from(4,'cue')]],
  finish:['Keep the cut alongside the composite. Check the color decision and the edit together at delivery.',
    [1],[2],[from(2,'timing'),3],[4],[2,from(5,'match')]],
  play:['Keep both player paths together. Compare the consequence and rejoin before assembling the playable cut.',
    [1],[2],[3],[3,4],[4,5]],
  resume:['Let story and input work from one board. Check what the player knows and controls after a skip.',
    [1],[2],[2],[3,4]],
  first:['Give the menu team the goal and the controls. Check the lesson against the actual interaction.',
    [1],[2],[2,3],[4],[from(3,'binding'),5]],
  combat:['Give combat the enemy states and the attack window. Check the proposed encounter against the player’s counter.',
    [from(1,'states')],[from(1,'states'),from(2,'window')],[from(2,'window'),3],[from(2,'counter'),4]],
  shooter:['Plan aiming and controls from one design. Check the camera and remapping together.',
    [1],[2],[1,from(3,'remap')],[3,4]],
  playhero:['Take the character into sprites. Compare the pose and the jump timing with the level’s demands.',
    [1],[2],[3],[3,4]],
  scroll:['Give the layout team the side-scrolling path and the level route. Check the final jump against both.',
    [1],[1,2],[1,from(3,'route')],[3,4]],
  stealth:['Give level design a stealth route and a map. Check recovery against the actual route.',
    [1],[1,2],[from(1,'alert'),from(3,'route')],[3,4]],
  life:['Plan character reactions and resources in parallel. Check the routine against both.',
    [1],[1],[2,3],[2,4]],
  craft:['Let crafting and progression work from one rule. Check the recipe and the progression gate together.',
    [1],[1],[2,from(3,'gate')],[from(2,'value'),3,4]],
  mmo:['Keep authority with the record design. Check shared writes and streaming boundaries together before the rollout.',
    [1],[from(1,'authority'),2],[2,from(3,'write')],[4],[4,from(5,'crossing')]],
  party:['Bring the multiplayer event and data model together. Verify the write path under degraded service.',
    [1],[1,from(2,'ordering')],[3],[3,from(4,'degraded')]],
  spatial:['Check the gesture and its accessible equivalent against the same control scheme and comfort constraints.',
    [1],[2],[from(1,'comfort'),3],[2,from(4,'equivalent')]],
  look:['Carry the original visual idea into color and materials. Check the gradient against the lighting response.',
    [from(1,'transform')],[2],[3],[from(3,'frame'),from(4,'palette')],[4,5]],
  real:['Keep the lighting condition beside the material and face. Check the rendering cost against the final look.',
    [1],[1,from(2,'frame')],[1,3],[4],[from(4,'response'),5]],
  places:['Keep map extent alongside terrain. Compare the building plan and usable ground during the location scout.',
    [1],[1,from(2,'field')],[from(2,'coupling'),from(3,'interior')],[from(3,'block'),4],[from(1,'accuracy'),5]],
  weather:['Test wind against the general simulation before handing plant motion and ground behavior to the environment team.',
    [1],[2],[3],[3,from(4,'coupling')],[2,from(5,'contact')]],
  flight:['Check the camera against the planned travel and the location risk.',
    [1],[2],[2,3],[3,4]],
  voxel:['Compare the block grid and level route before estimating chunk boundaries and reviewing navigation.',
    [1],[2],[1,from(3,'route')],[3,4]],
  assets:['Review source and rights before the modeling plan. Carry the rights check through import.',
    [1],[from(1,'rights'),2],[from(2,'rights'),3],[3,4]],
  sprites:['Compare the icon with the pixel scale before reviewing the HUD and controls.',
    [1],[2],[3],[3,from(4,'states')]],
  studio:['Keep the owner’s intent beside the leads’ plan. Have the Project Lead compare scope and schedule.',
    [1],[1,2],[2,3],[3,4]],
  build:['Keep the design loop with the engine plan. Compare the intended change and recovery before test planning.',
    [1],[2],[3],[from(3,'profile'),from(4,'guard')],[2,5]],
  fix:['Research the documentation and reusable code separately. Compare the proposed fix with a way to undo it.',
    [1],[1],[2,from(3,'trial')],[2,from(4,'hypotheses')],[2,from(5,'patch')]],
  review:['Keep independent play observations separate until the proof review. Give the coordinator the claim and the counterexample.',
    [],[from(1,'observe'),from(2,'observation')],[3],[3,from(4,'counter')]],
  access:['Compare control mapping and screen states. Check the accessible path against the localized interface.',
    [1],[2],[from(2,'binding'),3],[4],[from(2,'remap'),5]],
  trailer:['Use the audience promise for the board and check the edited sequence against that promise.',
    [1],[2],[3],[from(2,'hook'),from(4,'sequence')],[4,5]],
  ad:['Review the creative promise against the trailer. Match campaign measurement to the actual launch plan.',
    [1],[2],[2,3],[3,4],[from(2,'hook'),5]],
  steam:['Let copy and platform specialists work from the audience direction. Compare the copy and the submission gate together.',
    [1],[2],[2],[from(3,'description'),4]],
  mobile:['Use the same control plan for iOS and Android. Have performance QA compare both targets.',
    [1],[2],[2],[from(3,'gate'),from(4,'gate')]],
  launch:['Carry the readiness check into release planning. Compare the proposed invitation and launch gate before community outreach.',
    [from(1,'gate')],[2],[from(2,'missing'),from(3,'manifest')],[4],[4,from(5,'invitation')]]
};

const orders=new Map();
const identity=keys=>JSON.stringify(keys);
function orderFor(rows){
  if(!orders.size)for(const job of startingTeams(workflows.values()))orders.set(identity(job.steps),job);
  const order=orders.get(identity(rows.map(row=>row.key)));
  if(!order)return;
  const group=workflows.get(order.key)?.group;
  if(group==='Engines')return ['Compare what the game should do with the proposed engine and editor operations. Keep the engine version visible to the tester.',
    [1],[1,2],[2,3]];
  if(group==='Platforms')return ['Keep the destination with the package plan. Have QA compare the package with the platform gate.',
    [1],[1,2],[2,from(3,'install')]];
  if(rows.length===3){
    const route=productionRoute(rows[1].key);
    if(!route||rows[0].key!=='@'+route.start||rows[2].key!=='@'+route.end)return;
    const source=from(1,route.field);
    return ['Check the proposed result against the original direction. '+route.why,[source],[source,2]];
  }
  return routes[order.key];
}

// The source describes a job, never its response. Resolve the actual
// named fields on this version before offering a connection.
function outputs(row,field){
  const role=row.key.startsWith('@')?row.key.slice(1):null;
  if(role){
    const input=row.options.find(o=>o.role===role&&(field?o.field===field:!['check','handoff'].includes(o.field)));
    return [input];
  }
  const route=productionRoute(row.key);
  if(!route||field&&!route.answers.includes(field))return [];
  return (field?[field]:route.answers).map(name=>row.options.find(o=>o.role===route.owner&&o.field===name));
}

function requestLimit(row,fields){
  const length=fields.reduce((total,o)=>total+1+passage({...o,fixed:true,value:'x'.repeat(o.max)}).length,0);
  return specialistMessageLimit-row.message.question.length-length+row.plan.brief.length;
}

// Keep complete pairs (a choice and its consequence, both branches
// or a test and recovery). Never shorten a message or drop an input.
export function teamHandoffs(rows,fits){
  if(rows.length<3||rows.some((r,i)=>!r.stamp||r.position!==i+1||r.plan.teach||r.plan.meeting))return;
  const pair=isDraftRound(rows.map(row=>row.key),rows.map(row=>row.plan.need?.type));
  if(!pair&&rows.some(row=>row.plan.need))return;
  const spec=pair?['The second specialist reads just the draft. The first receives that text and the recommendation for a new version. You can hold either handoff for review.',
    [from(1,'material')],[from(1,'material'),from(2,'pick')]]:orderFor(rows);
  if(!spec||spec.length!==rows.length)return;
  const [why,...wiring]=spec,links=[],steps=[];
  let joins=0,limit=Infinity,bottleneck,needsSpace=false;
  for(const {position,title} of rows){
    const requests=wiring[position-2]??[],groups=[],seen=new Set();
    for(const request of requests){
      const {position:step,field}=typeof request==='number'?{position:request}:request;
      const row=rows[step-1];
      if(!row||step>=position||seen.has(step))return;
      const fields=outputs(row,field);
      if(!fields.length||fields.length>3||fields.some(o=>!o))return;
      seen.add(step);
      groups.push({position:step,title:row.title,fields});
    }
    const inputs=groups.flatMap(g=>g.fields);
    if(inputs.length){
      const row=rows[position-1];
      if(!row.receive||inputs.length>6)return;
      const room=requestLimit(row,inputs);
      if(room<limit){limit=room;bottleneck=position;}
      if(room<row.plan.brief.length)needsSpace=true;
      else if(!fits(row.plan,inputs))return;
      let after;
      if(groups.length===1){
        after={position:groups[0].position,fields:inputs.map(({role,field})=>({role,field}))};
      }else{
        joins++;
        after={sources:groups.flatMap(g=>g.fields.map(({role,field})=>({position:g.position,role,field})))};
      }
      links.push({position,after});
    }
    steps.push({position,title,groups});
  }
  if(!joins)return;
  if(needsSpace){
    if(limit<1||rows.some(r=>r.work))return;
    return {why,steps,joins,limit,bottleneck,needsSpace,...(pair&&{pair:true})};
  }
  return {why,links,steps,joins,limit,bottleneck,...(pair&&{pair:true})};
}
