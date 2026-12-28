// The playable room and the GLB share coordinates and materials. Y is up.
// The clear strip through z=0 joins all the work areas.
export const themes={
  Loft:['#e6b481','#faf1da','#326676','#f8794a','#496f58','#a1ddec','#613e3b'],
  Garden:['#cb9866','#ebecc6','#426748','#eea436','#73a149','#fff1ba','#523f37'],
  Skyline:['#665080','#aea6d0','#405080','#ff799e','#45bbb8','#56d0f9','#292944']
};
export function mark(action,i){
  switch(action){
    case 'Rest':return [i?3.62:-3.62,1.65,i?1.3:-1.3];
    case 'Grow':return [4,-1.67,-2.86];
    case 'Cook':return [-4,-1.68,2.82];
    case 'Make':return [0,-1.64,3.14];
    case 'Talk':return [-2.12,1.33,.32];
    case 'Meet':return i?[2.36,1.86,-1.57]:[.24,1.86,1.57];
  }
}

export function household(add,d){
  const [oak,paper,tile,accent,leaf,glass,wood]=themes[d.home];
  const cream='#fff3d1',ink='#273549',steel='#b1cbcc',fern='#2f785d',clay='#bf5c38';
  const box=(group,c,x,z,y,w,depth,h)=>add(group,'block',c,x,z,y,w,depth,h);
  const post=(group,c,x,z,y,w,h)=>add(group,'drum',c,x,z,y,w,w,h);
  const ball=(group,c,x,z,y,w,h,light=false)=>add(group,'ball',c,x,z,y,w,w,h,light);

  box('Foundation',wood,0,0,-.28,12.14,8.1,.5);
  for(let j=0;j<20;j++)box('Floor',oak,0,j*.4-3.8,-.04,12,.386,.08);
  box('Back wall',paper,0,-3.94,1.36,12,.18,2.72);
  for(const x of [-4,0,4]){
    box('Windows',wood,x,-3.78,1.86,2.9,.14,1.47);
    for(const dx of [-1,0,1]){
      add('Windows','block',glass,x+.93*dx,-3.68,1.86,.864,.09,1.28,true);
    }
    box('Windows',oak,x,-3.59,1.13,3.05,.33,.09);
    box('Lamps',ink,x,-2.36,2.68,.03,.03,.68);
    add('Lamps','peak',accent,x,-2.36,2.38,.58,.58,.28);
    ball('Lamps',cream,x,-2.36,2.24,.23,.23,true);
  }
  for(const x of [-5.93,-2.08,2.08,5.93]){
    box('Partitions',paper,x,-2.69,.79,.15,2.48,1.58);
    box('Partitions',wood,x,-2.69,1.59,.22,2.48,.08);
  }
  box('Runner',tile,0,0,.01,10.6,1.07,.02);
  for(const z of [-.412,.412])box('Runner',cream,0,z,.024,10.24,.038,.01);
  for(let x=-4;x<=4;x++)post('Runner',paper,x,0,.025,.108,.014);
  function counter(group,x,z,w,c){
    box(group,c,x,z,.415,w,1,.83);
    box(group,wood,x,z,.865,w+.08,1.08,.08);
    for(const dx of [-.33,0,.33]){
      box(group,c,x+dx*w,z+.502,.44,w*.304,.04,.68);
      box(group,cream,x+dx*w,z+.54,.68,.24,.047,.042);
    }
  }
  counter('Kitchen',-4,-3.05,3.1,tile);
  box('Kitchen',ink,-4.68,-3,.93,1.22,.77,.04);
  for(const x of [-4.97,-4.41])for(const z of [-3.16,-2.83])post('Kitchen',steel,x,z,.963,.27,.02);
  post('Kitchen',accent,-4.41,-2.83,1.111,.36,.27);
  post('Kitchen',cream,-4.41,-2.83,1.248,.38,.03);
  post('Kitchen',paper,-3.18,-2.96,.976,.66,.15);
  for(const dx of [-.15,.017,.18])ball('Kitchen',dx>0?clay:accent,-3.18+dx,-3+dx*.4,1.13,.212,.19);
  counter('Workbench',0,-3.03,3.03,clay);
  for(let i=0;i<6;i++)box('Workbench',i%2?oak:paper,-1.12+i*.13,-3.2,1.13,.12,.46,.43+i*.019);
  box('Workbench',tile,.59,-2.92,.94,1.2,.59,.034);
  for(let i=0;i<4;i++)post('Workbench',i%2?oak:accent,.51+i*.074,-2.94,.99+i*.093,.49,.084);
  function plant(x,z,h,scale){
    post('Plants',clay,x,z,h+.25*scale,.57*scale,.5*scale);
    post('Plants',wood,x,z,h+.52*scale,.62*scale,.07*scale);
    for(let i=0;i<5;i++){
      const u=x+.215*scale*Math.cos(i*1.253),v=z+.215*scale*Math.sin(i*1.253);
      ball('Plants',i%2?leaf:fern,u,v,h+(.76+i*.067)*scale,.39*scale,(.63+i*.125)*scale);
      if(i%2)ball('Plants',accent,u,v,h+(1.09+i*.126)*scale,.19*scale,.25*scale);
    }
  }
  for(const [x,size] of [[2.84,1.28],[3.58,.91],[4.39,1.2],[5.13,1.58]])plant(x,-3.09,0,size);
  if(d.home==='Garden')for(const side of [-1,1])for(let j=0;j<5;j++)plant(side*6.45,j*1.39-3,0,.62+.27*(j%3));
  if(d.home==='Skyline')for(let i=0;i<11;i++){
    const h=(i*5)%7*.42+.47;
    box('Skyline',tile,i-5,-4.61,h/2,.83,.96,h);
    add('Skyline','block',accent,i-5,-4.61,h,.79,.89,.05,true);
  }
  for(const side of [-1,1]){
    const x=side*4.96;
    box('Beds',wood,x,2.24,.31,1.65,2.64,.62);
    box('Beds',cream,x,2.24,.69,1.63,2.62,.19);
    box('Beds',side>0?tile:accent,x,2.58,.81,1.66,1.89,.13);
    box('Beds',paper,x,1.26,.86,1.17,.49,.22);
    for(let j=0;j<4;j++)box('Beds',cream,x,2.86+j*.15,.88,1.59,.055,.021);
  }
  box('Desk',wood,-1.93,2.69,.76,1.66,.82,.11);
  for(const x of [-2.57,-1.29])box('Desk',wood,x,2.69,.385,.11,.64,.77);
  box('Desk',paper,-1.98,2.62,.83,.81,.5,.04);
  post('Desk',tile,-1.48,2.79,1,.24,.36);
  post('Table',accent,1.3,1.86,.414,.31,.828);
  post('Table',paper,1.3,1.86,.827,1.47,.11);
  for(const x of [.94,1.66])post('Table',tile,x,1.86,.99,.19,.225);
  plant(.02,3.31,0,.63);
}
