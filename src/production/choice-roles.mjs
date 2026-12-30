import {choiceFields} from '../workspace/decisions.mjs';
import {workflows} from '../workspace/workflows.mjs';
import {findSpecialist} from '../specialist-roster.mjs';

const backups={
  scroll:'sidescroller-specialist',stealth:'stealth-action-specialist',shooter:'first-person-shooter-specialist',
  quest:'rpg-specialist',life:'3d-life-simulation-specialist',voxel:'voxel-specialist'
};
const labels={scroll:'Platformer',shooter:'First person',stealth:'Stealth',quest:'RPG',life:'Life sim',voxel:'Voxel'};
function assignments(kind,genre,key){
  if(kind==='level'){
    const designer=choiceFields(workflows.get(genre)).find(f=>f.key===key)?.role??backups[genre];
    const partner=designer===backups[genre]?'gameplay-designer':backups[genre];
    return [
      [designer,'Explain one effect of the control on a player’s next decision.'],
      [partner,'Challenge the trade-off. Which player or route might lose out?'],
      ['playability-specialist','Design a repeatable playtest, changing only this setting.']
    ];
  }
  if(kind==='drawing'){
    const timing=key==='fps'||key==='hold';
    return [
      [timing?'cel-animator':'compositor',timing?'Judge anticipation or recovery time for this motion.':'Test the outline against a second background.'],
      [timing?'editor':'colorist',timing?'Question the rhythm where the action cuts or loops.':'Challenge how the contrast reads at phone size.'],
      ['film-director','Describe how a viewer could judge the action without narration.']
    ];
  }
  const light=key==='light',blocking=key==='marks'||key==='gap';
  return [
    [light?'lighting-artist':blocking?'animator':'cinematographer',
      light?'Compare silhouette and light direction.':blocking?'Judge the space for a gesture between performers.':'Judge the frame and the movement of the viewer’s eye.'],
    ['film-director','Test whether the choice helps the audience read a reaction.'],
    ['editor','Challenge continuity. What should the creator check across the cut?']
  ];
}
export function choiceCrew(kind,genre,option){
  const roles=assignments(kind,genre,option.key);
  const asks=Object.fromEntries(roles.map(([role,ask])=>[role,findSpecialist(role).name+' · '+ask]));
  const label=kind==='scene'?'Film stage':kind==='drawing'?'Cel animation':labels[genre];
  return {label,asks,names:roles.map(([role])=>findSpecialist(role).name)};
}
