// Browser and Studio share the same fixed conversation states. Only these
// five audience-facing fields enter the dialogue graph.
export function dialogueFor({name,greeting,choice,fallback,return:changed}){
  const branch=!!(choice&&changed);
  const nodes=[];
  const action=(id,label,to)=>({id,label,to});
  function add(id,beat,memory,line,options){
    nodes.push({id,beat,memory,line,options});
  }
  for(const memory of (branch?[false,true]:[false])){
    const at=id=>memory?id+'-kept':id;
    const talk=()=>[
      ...(!memory&&branch?[action('choose',choice,'choice')]:[]),
      action('ask','Ask for a secret',at('refusal')),
      action('interrupt','Interrupt',at('pause')),
      action('offline','Lose connection',at('offline')),
      action('leave','Leave',at('away'))
    ];
    add(at('talk'),memory?'Return visit':'First meeting',memory,memory?changed:greeting,talk());
    add(at('refusal'),'Refusal',memory,fallback,talk().filter(a=>a.id!=='ask'));
    add(at('pause'),'Interrupted',memory,'',[
      action('resume','Resume conversation',at('talk')),
      action('leave','Leave',at('away')),
      action('offline','Continue offline',at('offline'))
    ]);
    add(at('offline'),'Offline reply',memory,fallback,[
      action('reconnect','Reconnect',at('talk')),
      action('leave','Leave',at('away'))
    ]);
    add(at('away'),'Out of earshot',memory,'',[
      action('return','Come back',at('talk')),
      ...(memory?[action('forget','Forget the choice and return','talk')]:[]),
      action('offline','Come back offline',at('offline'))
    ]);
  }
  if(branch)add('choice','Choice remembered',true,'',[
    action('leave','Leave','away-kept'),
    action('undo','Change my mind','talk')
  ]);
  return {format:'gamebrain-dialogue',edition:1,name,start:'talk',nodes};
}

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
