import {lensCue} from './stage-optics.mjs';
import {vantagePoints} from './stage-site.mjs';
import {locationGround,openBearing} from './stage-ground.mjs';

// The same measurements drive the brief and the local comparison.
export function measureStops(site){
  return Object.fromEntries(Object.entries(vantagePoints).map(([point,label])=>{
    const ground=locationGround({...site,point});
    const height=Math.round((ground.height-ground.plan.water)*10)/10;
    return [point,{label,height,pier:ground.pier,heading:openBearing(ground)}];
  }));
}

// Share measurements, never the location key, title, seed or an image.
export function scoutBrief({plan,cast},index,note){
  const {land,point,bearing}=plan.site,shot=plan.shots[index];
  const survey=Object.values(measureStops(plan.site)).map(({label,height,pier,heading})=>
    label+' '+(pier?'landing':height+'m')+' '+heading+'°');
  return [
    [land.landform,land.light,land.weather].join(', ')+'. '+cast.length+' on stage.',
    'Shot '+(index+1)+', '+(shot.track?'Blender camera':lensCue(shot))+'. Set at '+vantagePoints[point]+' '+bearing+'°.',
    'Height above water and open view from north. '+survey.join(', ')+'.',
    note
  ].filter(Boolean).join(' ');
}
