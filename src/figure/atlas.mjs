import {moves,timing} from './recipe.mjs';

export const directions={
  front:['Front',0],right_front:['Front right',-45],right:['Right',-90],right_back:['Back right',-135],
  back:['Back',180],left_back:['Back left',135],left:['Left',90],left_front:['Front left',45]
};
export const looks={lit:'Studio shading',outline:'Ink outline',cel:'Cel shading',pixel:'Pixel art'};
export const layout={moves:'All six moves',turns:'Eight directions'};
export const angles={level:['Level',0,82],high:['Raised',19,77],top:['Top down',45,69]};
export const initialAtlas={view:'moves',move:'walk',direction:'right',pitch:'level',size:128,look:'lit'};
export function readAtlas(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length!==6||
    ![64,128,256].includes(raw.size)||![['direction',directions],['move',moves],['pitch',angles],['view',layout],['look',looks]]
      .every(([key,options])=>typeof raw[key]==='string'&&Object.hasOwn(options,raw[key]))){
    throw new Error('Select a sheet, view, movement, shading and resolution from the available choices.');
  }
  return {view:raw.view,move:raw.view==='moves'?'walk':raw.move,direction:raw.view==='moves'?raw.direction:'front',
    pitch:raw.pitch,size:raw.size,look:raw.look};
}
export function planAtlas(figure,input){
  const opts=readAtlas(input);
  const turns=opts.view==='turns';
  const rows=Object.keys(turns?directions:moves).map((item,i)=>{
    const motion=turns?opts.move:item,direction=turns?item:opts.direction;
    const {seconds,frames}=timing({...figure,motion});
    const loop=['still','walk','run'].includes(motion);
    return {motion,direction,name:turns?motion+'_'+direction:motion,first:i*8+1,last:i*8+8,
      speed:Math.max(1,Math.round(8/seconds)),loop,frames,seconds};
  });
  const size=opts.size;
  return {format:'gamebrain.actor-atlas.v1',file:'player.png',options:opts,
    title:(turns?moves[opts.move][0]+' · Eight directions':'Six moves · '+directions[opts.direction][0]),
    fps:24,columns:8,rows:rows.length,states:rows,pivotX:50,pivotY:angles[opts.pitch][2],cell:size,width:8*size,height:size*rows.length};
}

export function framesForAtlas(plan){
  return plan.states.map(({name,first,last,speed,loop})=>({name,first,last,speed,loop}));
}
