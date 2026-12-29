// Only the saved dialogue graph owns choices. A return can trigger a
// movement response, but a character line is never interpreted as a command.
export function conversation(spec,react,emit=()=>{},mark=()=>{}){
  const {graph,after}=spec;
  const nodes=new Map(graph.nodes.map(n=>[n.id,n]));
  const needed=spec.task==='two'?2:spec.task==='one'?1:0;
  let row,returned=false,following=false,conversing=false,seen=false;
  let notice='',reached=0;
  const gone=()=>row?.id==='away'||row?.id==='away-kept';
  const remembered=()=>!!row?.memory;
  const mission=()=>gone()&&remembered()&&reached<needed;
  function set(id){
    notice='';
    const before=remembered();
    if(before){
      if(spec.forget==='interrupt'&&id==='pause-kept'){
        notice='Interruption cleared the promise.';id='pause';
      }else if(spec.forget==='offline'&&id==='offline-kept'){
        notice='Going offline cleared the promise.';id='offline';
      }else if(spec.forget==='once'&&id==='away-kept'&&returned){
        notice='The promise lasted one return.';id='away';
      }
    }
    row=nodes.get(id);
    if(!row)throw Error('Unknown conversation point.');
    conversing=!gone();
    if(!remembered()){
      reached=0;
      returned=false;
    }
    if(!remembered()||gone())following=false;
    if(before&&!remembered())emit('forget');
    if(row.id.startsWith('refusal')){
      react(spec.refusal??'guard');
      emit('refuse');
    }
    if(row.id==='choice')emit('promise');
    if(row.id.startsWith('pause'))emit('interrupt');
    if(row.id.startsWith('offline'))emit('offline');
    mark(mission());
  }
  function greet(again){
    const kept=again&&remembered();
    returned=!!kept;
    following=kept&&after==='follow';
    react(kept?(following?'greet':after):(spec.hello??'greet'));
    if(!seen)emit('meet');
    if(kept)emit('return');
    seen=true;
  }
  function enter(id){
    if(!id){set(graph.start);greet(false);return;}
    const incoming=gone();
    set(id);
    if(incoming)greet(row.id==='talk-kept');
    else if(id==='talk-kept'&&!returned)greet(true);
  }
  function exit(){
    set(remembered()?'away-kept':'away');
  }
  function collect(){
    if(!mission())return;
    reached++;
    mark(mission());
    if(!mission()){notice='Promise kept.';emit('kept');}
  }
  return {
    gone,remembered,mission,enter,exit,collect,needed,abandon(){if(mission())set('away');},
    get reached(){return reached;},get seen(){return seen;},
    get returned(){return returned;},get following(){return following;},
    get row(){return row;},get notice(){return notice;},get conversing(){return conversing;},
    hide(){conversing=false;},show(){conversing=true;},
    wait(){following=false;},join(){if(returned&&after==='follow')following=true;}
  };
}
