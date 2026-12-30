import {maxDuration,maxShots,stageTime,readStage,shot,timeShot} from './stage.mjs';
import {voiceFor,speakerSlots} from './stage-voice.mjs';

// A reading is measured in milliseconds. Round outward at each entrance,
// leaving the creator's requested pause between complete lines.
export function arrangeReading(original,pair,readings,{start=0,gap=6,camera='keep',replace=false}={}){
  const plan=structuredClone(original);
  if(!Number.isInteger(start)||start<0||!Number.isInteger(gap)||gap<0||gap>48||
    !['keep','extend','speakers'].includes(camera))throw Error('Check the starting frame, pauses and camera choice.');
  if(!readings.length)throw Error('Select at least one finished reading.');
  if(replace){delete plan.sound;delete plan.balance;}
  const held=new Set(Object.keys(plan.sound??{}));
  let frame=start;
  const placements=readings.map((line,index)=>{
    if(!line.job||!Number.isSafeInteger(line.ms)||line.ms<=0)throw Error('Wait for the recording to finish.');
    const role=line.key[0];
    if(role!=='a'&&(role!=='b'||!pair))throw Error('Match the cast to this reading first.');
    const slot=speakerSlots(role).find(key=>!held.has(key));
    if(!slot)throw Error('No free line for '+role.toUpperCase()+'. Choose fewer takes or replace the current dialogue.');
    held.add(slot);
    const frames=Math.ceil(line.ms*24/1000);
    const at=frame;
    frame+=frames+(index===readings.length-1?0:gap);
    return {slot,at,frames,line};
  });
  const duration=stageTime(original).frames;
  if(frame>maxDuration)throw Error('The last line ends at frame '+frame+' of 576. Shorten the pause, start earlier or use fewer lines.');
  if(camera==='speakers'){
    if(start)throw Error('Start at the beginning to cut to each speaker.');
    // Preserve the scene duration, cues and performances. Leave room
    // for a longer line or hold on the final speaker after the reply.
    const shots=[];
    for(const [index,{slot,at}] of placements.entries()){
      let span=(placements[index+1]?.at??Math.max(frame,duration))-at;
      if(span<3)throw Error('Use a longer pause so each shot lasts at least three frames.');
      while(span>0){
        const count=Math.min(240,span>240?span-3:span);
        const view=shot(slot[0],count);
        if(shots.at(-1)?.view===view.view&&shots.at(-1).size==='medium')view.size='close';
        shots.push(view);span-=count;
      }
    }
    if(shots.length>maxShots)throw Error('Use fewer readings or keep your cameras.');
    plan.shots=shots;
  }else if(frame>duration){
    if(camera!=='extend')throw Error('The last line ends at frame '+frame+' of '+duration+'. Choose a longer camera option or fewer lines.');
    const last=plan.shots.at(-1),frames=last.frames+frame-duration;
    if(frames>240)throw Error('The last shot would exceed 10 seconds. Add a shot, use fewer lines or cut to the speakers.');
    timeShot(last,frames);
  }
  return {plan,placements,frame,duration:stageTime(plan).frames};
}

export function placeReading({plan,placements},pair,pins){
  const edit=structuredClone(plan);
  for(const {slot,at,line} of placements){
    const pin=pins.get(line.key);
    if(!pin?.version||pin.key!==line.key)throw Error('Check the pins for the selected readings.');
    (edit.sound??={})[slot]={...voiceFor(pin.version,at),...(pin.speech&&{speech:true})};
  }
  return readStage(edit,pair);
}
