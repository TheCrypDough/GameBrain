import {readRules} from './rules.mjs';

function system(title,resources,actions,items,xp=0){
  return readRules({format:'gamebrain-systems',edition:1,title,
    stock:resources.map(([name,initial,cap])=>({name,initial,cap})),
    moves:actions.map(([name,pay,gain,gate=0,xp=0])=>({name,pay,gain,gate,xp})),
    goal:{items,xp}});
}

export function starter(key){
  switch(key){
    case 'craft':return system('Workshop',[['Ore',2,8],['Alloy',0,4],['Core',0,1]],[
      ['Gather',[0,0,0],[2,0,0]],
      ['Refine',[2,0,0],[0,1,0],0,5],
      ['Build core',[0,2,0],[0,0,1],10],
      ['Recycle',[0,1,0],[1,0,0]]
    ],[0,0,1]);
    case 'trade':return system('Market',[['Coins',5,12],['Pass',0,1],['Keepsake',0,1]],[
      ['Buy pass',[5,0,0],[0,1,0]],
      ['Pick up a keepsake',[3,0,0],[0,0,1]],
      ['Sell keepsake',[0,0,1],[2,0,0]]
    ],[0,1,0]);
    case 'train':return system('Training',[['Energy',3,3],['Medal',0,1]],[
      ['Train',[1,0],[0,0],0,10],
      ['Rest',[0,0],[1,0]],
      ['Compete',[2,0],[0,1],30,20]
    ],[0,1],50);
    case 'blank':return system('New system',[['Item',0,10]],[['Collect',[0],[1]]],[1]);
    default:throw new Error('Choose a starting point.');
  }
}
