// A voyage has a shared tide budget. Both the host and the offline player
// execute these pure rules. A submitted action never contains a score or state.
export const starters=Object.freeze([
  {title:'The sunken observatory',west:'Ember Point',east:'Glass Spire',seed:73,tide:14,light:'morning'},
  {title:'The sunken observatory',west:'Ember Point',east:'Glass Spire',seed:73,tide:10,light:'dusk'},
  {title:'The sunken observatory',west:'Ember Point',east:'Glass Spire',seed:73,tide:7,light:'night'}
].map(Object.freeze));
export const lights={morning:'Sea mist',dusk:'Copper sunset',night:'Midnight blue'};
export const decks=['Kite','Petrel'];
export const ports=['haven','west','east','dome'];
export const commands=[...ports,'light','recover','pass','flare'];
export const resultNames={sailing:'At sea',home:'Chart secured',flooded:'Tide closed'};
export const controls={haven:'Return to port',west:'Sail west',east:'Sail east',dome:'Sail to the dome',
  light:'Light the beacon',recover:'Recover chart',pass:'Hand over chart',flare:'Send flare'};

export function blueprint(value){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!Object.hasOwn(starters[0],k)))
    throw new Error('Check the voyage settings.');
  const {tide,seed,light}=value;
  function text(key,max){
    const raw=value[key];
    if(typeof raw!=='string'||!raw.trim()||!raw.isWellFormed()||raw.trim().length>max||/[\x00-\x1f\x7f]/u.test(raw))
      throw new Error('Enter a '+key+' name of up to '+max+' characters on one line.');
    return raw.trim();
  }
  const title=text('title',88),west=text('west',32),east=text('east',32);
  if(west.toLowerCase()===east.toLowerCase())throw new Error('Give the two beacons different names.');
  if(!Number.isInteger(seed)||seed<1||seed>999999)throw new Error('Choose a map number from 1 to 999999.');
  if(!Number.isInteger(tide)||tide<7||tide>30)throw new Error('Allow 7 to 30 moves.');
  if(typeof light!=='string'||!Object.hasOwn(lights,light))throw new Error('Choose the lighting.');
  return {title,west,east,seed,tide,light};
}

export function randomFrom(seed){
  let x=seed|0;
  return ()=>{
    x=(Math.imul(x,1664525)+1013904223)|0;
    return (x>>>0)/4294967296;
  };
}
export function sites(config){
  const rng=randomFrom(config.seed);
  return [
    {name:'Port',x:1.8*rng()-.9,z:5.2},
    {name:config.west,x:-6.8+rng(),z:rng()*2.8-1.2},
    {name:config.east,x:6.8-rng(),z:rng()*2.8-1.2},
    {name:'Observatory',x:2.8*rng()-1.4,z:-4.6-rng()}
  ];
}
export function travel(config,from,to){
  const map=sites(config),a=map[from],b=map[to];
  return Math.hypot(a.x-b.x,a.z-b.z);
}
export const revealed=state=>state.beacons.every(v=>v!==null);
export function initial(config){
  return {boats:[0,0],beacons:[null,null],flares:[false,false],cargo:null,passed:false,remaining:config.tide,status:'sailing'};
}
export function can(state,helm,action){
  if((helm!==0&&helm!==1)||state.status!=='sailing')return false;
  const position=state.boats[helm],target=ports.indexOf(action);
  if(target!==-1)return target!==position&&(target!==3||revealed(state));
  if(action==='light')return (position===1||position===2)&&state.beacons[position-1]===null;
  if(action==='recover')return position===3&&revealed(state)&&state.cargo===null;
  if(action==='pass')return !state.passed&&state.cargo===helm&&state.boats[1-helm]===position;
  return action==='flare'&&!state.flares[helm];
}
export function actions(state,helm){
  return commands.filter(a=>can(state,helm,a));
}
export function advance(state,helm,action){
  if(!can(state,helm,action))return null;
  const next={...state,boats:[...state.boats],beacons:[...state.beacons],flares:[...state.flares]};
  if(action==='flare')next.flares[helm]=true;
  else if(action==='pass'){next.cargo=1-helm;next.passed=true}
  else{
    next.remaining--;
    if(action==='light')next.beacons[state.boats[helm]-1]=helm;
    else if(action==='recover')next.cargo=helm;
    else next.boats[helm]=ports.indexOf(action);
  }
  if(next.cargo!==null&&next.boats[next.cargo]===0)next.status='home';
  else if(next.remaining===0)next.status='flooded';
  return next;
}
export function replay(config,events){
  let next=initial(config);
  for(const event of events){
    next=advance(next,event.helm,event.action);
    if(!next)throw new Error('Invalid move in this voyage.');
  }
  return next;
}
export function explain(state,helm){
  if(state.status==='home')return decks[state.cargo]+' brought the chart home. The observatory is safe.';
  if(state.status==='flooded')return 'The tide covered the landing. On your next trip, light each beacon before sailing on.';
  if(state.cargo!==null)return state.cargo===helm?'Return to port with the chart.':decks[state.cargo]+' has the chart. Save a move for the trip home.';
  if(revealed(state))return state.boats[helm]===3?'Recover the chart from the dome.':'Both lights are on. Sail to the observatory.';
  if(can(state,helm,'light'))return 'Light the beacon here before sailing on.';
  return 'Light both beacons to raise the observatory.';
}
export function eventLabel(config,event){
  const port=ports.indexOf(event.action);
  return decks[event.helm]+' · '+(port>=0?'Sail to '+sites(config)[port].name:controls[event.action]);
}
