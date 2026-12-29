import {styleTeams} from '../workspace/style-teams.mjs';
import {techniques,worlds} from './profiles.mjs';
import {productions} from './passes.mjs';

// The same assignments appear in the preview, the printable sheet and
// the version-bound Canvas question. No text from a project goes here.
const art={
  cartoon:'Protect the comic extreme and the length of the reaction.',
  anime:'Give the key drawing and the moment to spend extra motion.',
  feature:'Show the thought through gaze and weight before the gesture.',
  realism:'Anchor a contact, occlusion and light cue to the plate.',
  cinema:'Locate the practical join and bound the camera move.',
  gouache:'Separate painted depth planes and keep the focal edge crisp.',
  ink:'Choose the decisive outline and solid shadow shapes.',
  clay:'Give pose increments and a support that stays out of frame.',
  pixel:'Mark the pivot and one cluster that must read at native size.',
  lowpoly:'Protect the outline across changes of light and distance.',
  cutout:'Map the pivots and the layer order across one gesture.',
  custom:'Define one repeatable shape rule and a visible exception.'
};
const accent={
  cartoon:'exaggerated recovery',anime:'timed hold',feature:'eye lead',realism:'contact shadow',
  cinema:'lens cue',gouache:'brush edge',ink:'shadow shape',clay:'surface mark',pixel:'pixel cluster',
  lowpoly:'faceted highlight',cutout:'layer overlap',custom:'surface treatment'
};
const crafts=Object.fromEntries(styleTeams.map(({style,role,key})=>[style,[role,key]]));
Object.assign(crafts,{
  gouache:['background-painter','multiplane'],
  ink:['ink-and-paint-artist','finishcel'],
  custom:['look-development-artist','designsheet']
});
const setting={
  future:crafts.future,bright:crafts.future,neon:crafts.future,orbital:crafts.future,retro:crafts.future,
  wild:['environment-artist','designsheet'],ordinary:['environment-artist','designsheet'],
  myth:['worldbuilding-specialist','lore'],historical:['production-designer','designsheet'],
  dream:['production-designer','designsheet']
};
const lead='creative-direction-lead';
const support=[
  ['color-direction-specialist','Assign the focal color and keep it readable in light and shadow.'],
  ['input-and-readability-specialist','Test one action or story cue at phone size and in motion.']
];
export const stylePeople=[lead,...Object.values(crafts).map(row=>row[0]),...Object.values(setting).map(row=>row[0]),
  ...support.map(row=>row[0])];

export const mixedTitle='Bring this look together';
export function styleSeats({primary,accent:other,mix,world}){
  const blend=other!==primary&&mix>0;
  const seat=([role,key],part,label,ask)=>({role,key,part,label,ask});
  const rows=[seat(crafts[primary],'Base',techniques[primary].name+(blend?' · '+(100-mix)+'%':''),art[primary])];
  if(blend)rows.push(seat(crafts[other],'Accent',techniques[other].name+' · '+mix+'%',
    'Borrow one '+accent[other]+'. Keep the main silhouette intact.'));
  if(world!=='free')rows.push(seat(setting[world],'World',worlds[world][0],
    setting[world][0]===crafts.future[0]?'Echo one useful future object in the room and skyline.':
      'Place one lived-in detail near the action and repeat it at a distance.'));
  return rows;
}

export function lookPass(key,look){
  if(key!=='blend')return productions[key];
  const rows=styleSeats(look);
  return {title:mixedTitle,lead,
    goal:'Agree on one frame and the movement that follows it.',
    test:'Watch once at phone size. Can you find the action before the detail?',
    jobs:[...rows.map(({part,role,ask})=>[role,part+' · '+ask]),...support]};
}

export function suggestedPass(look){
  const seats=styleSeats(look);
  if(seats.length>1)return 'blend';
  const key=seats[0].key;
  return Object.hasOwn(productions,key)?key:'blend';
}
