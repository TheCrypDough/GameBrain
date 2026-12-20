import {resultNames} from './rules.mjs';
import {StudioError} from '../studio-fields.mjs';

export function harborReview({world,id,events,state}){
  if(state.status==='sailing')throw new StudioError('Finish the voyage before reviewing its moves.',409);
  const counts=[0,1].map(slot=>events.filter(e=>e.helm===slot).length);
  const assembly=[
    `${resultNames[state.status]} · ${events.length} actions. ${state.remaining} of ${world.config.tide} moves left.`,
    `Kite · ${counts[0]} actions. Petrel · ${counts[1]} actions.`,
    events.map(e=>(e.helm===0?'K':'P')+' '+e.action).join(' → ')
  ];
  const question=`Two boats share a tide. Light west and east, recover a chart at the dome and return to port. A flare or pass is free.\n${assembly.join('\n')}\n`+
    'Gameplay Designer, find one confusing move or a useful shortcut. Multiplayer Engineer, suggest a race or reconnect test. Playability Specialist, say what a first-time player needs to see. Preserve one strength and change just one thing.';
  return {version:world.version,title:world.config.title,link:'/harbor/voyage/'+id,reopen:'Replay this voyage',
    disclosure:'The draft uses boat actions and the tide budget. No dates, private names, network information or project files.',
    crew:['gameplay-designer','multiplayer-engineer','playability-specialist'],question,assembly};
}
