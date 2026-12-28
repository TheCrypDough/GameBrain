import {columns,height} from './track.mjs';

// Renderer and set export share the same floor seams, wall trim and rails.
// The water and skyline outside the playable floor stay in the browser.
export function architecture(w,p,box){
  box(p.base,12,7,-.18,24,14,.32);
  for(let y=0;y<height;y++)for(let x=0;x<columns;x++){
    const u=x+.5,v=y+.5;
    box((x+y)%3===0?p.deck:p.floor,u,v,-.015,.984,.984,.03);
    for(const i of [-.44,.44])box(p.rim,u+i,v-.39,.0015,.038,.05,.003);
    if((x*y+2*x+y)%11===2)for(const i of [-.1,0,.1])box(p.rim,u+i,v+.29,.001,.043,.19,.003);
    if(y===7&&x%2===1)box(p.edge,u,v,.002,.38,.045,.003,true);
  }
  for(const block of w.blocks){
    const {x,y,height:h}=block,u=x+.5,v=y+.5,low=h<1;
    box(p.dark,u,v,h*.5,.992,.992,h);
    box(low?p.stripe:p.paint,u,v,h*.5+.035,.994,.994,h-.115);
    box(low?p.paint:p.stripe,u,v,h*.79,.999,.999,low?.055:.13);
    box(p.dark,u,v,.075,1,1,.15);
    if(!low){
      box(p.rim,u,v,1.493,.88,.88,.014);
      for(const i of [-1,1]){
        box(p.dark,u+.491*i,v,1,.018,.43,.08);
        box(p.edge,u+.495*i,v,1,.011,.25,.027,true);
        box(p.dark,u,v+.491*i,1,.43,.018,.08);
        box(p.edge,u,v+.495*i,1,.25,.011,.027,true);
        for(const j of [-1,1])box(p.rim,u+.461*i,v+.461*j,.61,.078,.078,.91);
      }
    }
  }
  for(const side of [0,1]){
    for(const k of [-.02,columns+.02]){
      const shift=side&&k>1?height+.02:k;
      const span=side?columns:height;
      const rail=(color,at,z,len,thick,tall,lit)=>box(color,side?at:shift,side?shift:at,z,side?len:thick,side?thick:len,tall,lit);
      rail(p.dark,span/2,.08,span,.14,.18);
      rail(p.edge,span/2,.35,span,.048,.044,true);
      for(let i=0;i<=span;i+=2)rail(p.paint,i,.2,.13,.15,.5);
    }
  }
}
