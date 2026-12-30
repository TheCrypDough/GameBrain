import {defaultFigure,readFigure} from '../figure/recipe.mjs';

export const roles=['maker','envoy','ally'];

// A game borrows appearance. The role sets the gait and the action.
// Leave the actor's private title, custom poses and performance directions behind.
export function outfit(data){
  const {body,suit,weave,fabric,trim,pants,look}=readFigure(data);
  return {...defaultFigure,name:'Traveler',body,suit,weave,fabric,trim,pants,look};
}
export function costume(role,cast){
  if(cast?.[role])return cast[role];
  const base={...defaultFigure,body:'compact'};
  if(role==='envoy')return {...base,suit:'mantle',fabric:'#5545a6',trim:'#ffce60'};
  if(role==='ally')return {...base,suit:'scarf',fabric:'#228989',trim:'#ffe3aa'};
  return {...base,suit:'knit',fabric:'#ef5338',trim:'#f6ce48'};
}
