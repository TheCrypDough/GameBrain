import {readFigure} from '../figure/recipe.mjs';

export function playerFrom({id,data}){
  const figure=readFigure(data);
  return {id,figure:{...figure,name:'Player',travel:false}};
}

export function playerData(data){
  if(!Object.hasOwn(data,'player'))return {};
  const value=data.player;
  if(typeof value?.id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(value.id)||
    !value.figure||value.figure.name!=='Player'||value.figure.travel!==false||Object.keys(value).length!==2)
    throw new Error('Choose a saved performance from this project.');
  return {player:playerFrom({id:value.id,data:value.figure})};
}

export function playablePlayer(data){
  const {player}=playerData(data);
  return player?{player:{figure:player.figure}}:{};
}
