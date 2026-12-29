import {bounds,readShot,keyAt,sample,projection,cameraRanges,layerRanges} from './model.mjs';

const sourceIds=shot=>shot.layers.flatMap(({source})=>source.kind==='drawing'?[source.cel]:source.kind==='image'?['picture-'+source.version]:[]);

// The log records geometry only. Each imported drawing stays in memory once,
// even when used in multiple layers, channels or frames.
export function session(shot){
  const back=[],ahead=[];
  let state={shot:readShot(shot),track:-1,frame:0};
  let last=JSON.stringify(shot),gesture;
  function compact(drawings={}){
    const keep=new Set(sourceIds(state.shot));
    for(const list of [back,ahead]){
      for(let i=list.length-1;i>=0;i--){
        const needed=sourceIds(list[i].shot);
        const next=new Set([...keep,...needed]);
        let pixels=0;
        for(const id of next){
          const image=drawings[id]?.image;
          if(image)pixels+=image.width*image.height;
        }
        if(i<list.length-60||next.size>18||pixels>48000000){
          list.splice(0,i+1);break;
        }
        for(const id of needed)keep.add(id);
      }
    }
    return keep;
  }
  function edit(change,group){
    const next=structuredClone(state);
    change(next.shot,next.shot.layers[next.track],next);
    readShot(next.shot);
    next.frame=bounds(next.frame,0,next.shot.frames-1);
    if(JSON.stringify(next.shot)===JSON.stringify(state.shot))return;
    if(!group||group!==gesture)back.push(state);
    gesture=group;
    state=next;
    ahead.length=0;
  }
  function seek(frame){
    gesture=null;
    state={...state,frame:bounds(Math.round(frame),0,state.shot.frames-1)};
  }
  function select(track){
    gesture=null;
    state={...state,track};
  }
  function move(list,other){
    if(!list.length)return;
    gesture=null;
    other.push(state);state=list.pop();
  }
  return {edit,select,seek,compact,state:()=>state,undo:()=>move(back,ahead),redo:()=>move(ahead,back),
    canUndo:()=>back.length>0,canRedo:()=>ahead.length>0,dirty:()=>last!==JSON.stringify(state.shot),
    saved:shot=>{last=JSON.stringify(shot);gesture=null;},
    key(patch,group){edit((shot,layer)=>keyAt(layer?.keys??shot.camera,state.frame,patch),group);}};
}

export function dragStage(canvas,start,apply){
  let drag;
  canvas.addEventListener('pointerdown',event=>{
    if(event.button!==0||drag)return;
    const {shot,track,frame}=start();
    const layer=shot.layers[track],camera=sample(shot.camera,frame);
    const pose=layer?sample(layer.keys,frame):camera;
    const rect=canvas.getBoundingClientRect();
    const rate=layer?projection(camera,layer,pose,rect.width,rect.height).perCm:
      -camera.lens*rect.width/(36*camera.focus);
    const ranges=layer?layerRanges:cameraRanges;
    const axis=(prop,distance)=>bounds(Math.round(pose[prop]+distance/rate),ranges[prop][1],ranges[prop][2]);
    drag={id:event.pointerId,frame,track,point:e=>({x:axis('x',e.clientX-event.clientX),y:axis('y',event.clientY-e.clientY)})};
    canvas.setPointerCapture(drag.id);
  });
  canvas.addEventListener('pointermove',e=>{
    if(e.pointerId===drag?.id)apply(drag.point(e),drag);
  });
  canvas.addEventListener('lostpointercapture',event=>{if(event.pointerId===drag?.id)drag=null;});
}
