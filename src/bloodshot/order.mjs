import {assembleCut,numbered} from './project.mjs';
import {StudioError} from '../studio-fields.mjs';
import {orderText} from '../assembly/recut-options.mjs';
import {compareReturn} from './return.mjs';

// Both timelines come from the server-side menu of the exact edit. A
// choice identifies a move, never server paths or submitted clip data.
export function orderRequest(store,p,id,fields){
  const {subject,choice,tracks}=fields;
  const {menu,rate,stamp,focus,aim,data}=store.content.joins.recut.resolve(p,subject,id);
  const move=menu.find(item=>item.key===choice&&item.key!=='keep');
  if(!move||!['omit','keep'].includes(tracks))throw new StudioError('Select an alternate and its sound.');
  const extra=tracks==='keep';
  const audio=extra&&!!(data.narration||data.audioCues.length);
  const captions=extra&&!!data.captions;
  if(extra&&!audio&&!captions)throw new StudioError('There are no extra tracks to keep.');
  return {move,focus,aim,stamp,rate:String(rate),...(audio&&{audio:'include'}),...(captions&&{captions:'include'})};
}

// Long comparisons follow the chosen placement even when it travels
// outside the first 30 seconds. The complete edit is in the two projects.
export function orderWindow(project,focus){
  const rate=Number(project.rate);
  const video=project.clips.filter(c=>c.track===0);
  const total=Math.max(...video.map(c=>c.at+c.duration));
  const at=video.find(c=>c.id===numbered('shot',focus)).at;
  const duration=Math.min(total,30*rate);
  const first=Math.max(0,Math.min(at-3*rate,total-duration));
  return {first:String(first),until:String(first+duration)};
}

export function orderProjects(kit,whole,sources,marker,settings,mode){
  const {move:{order},focus,aim}=settings;
  const fps=Number(kit.project.rate);
  const clips=order.map(i=>whole.clips[i]);
  const alt=assembleCut({...whole,clips},fps,sources,null,marker);
  // Preserve the original placement IDs. Reassigning a name by its new
  // position would silently move a marker to another use of the same file.
  for(const [i,row] of alt.project.clips.entries()){
    if(row.track===0)row.id=numbered('shot',order[i]);
  }
  compareReturn(alt.project,kit.project,whole,sources);
  if(mode==='pack'){
    const pictures=alt.project.clips.filter(c=>c.track===0);
    kit.documents['proposal.json']=JSON.stringify(alt.project,null,2)+'\n';
    kit.documents['Compare.md']=[
      '# Compare two shot orders','',
      'Keep both projects with the media folder. A is cut.json. B is proposal.json. Edit a separate copy. Both use the same sources.',
      'A follows the original sequence. B follows '+orderText(order)+'. Shot '+(focus+1)+' is the key image.',
      aim==='control'?'The last shot stays in place. Check the first player action and the skip path in the game.':
        'Pause just before the key shot. What do you expect to happen? Compare that expectation with the next image.','',
      '    bloodshot project validate proposal.json',
      '    bloodshot project render cut.json -o original.mp4',
      '    bloodshot project render proposal.json -o alternate.mp4','',
      '## Alternate at '+fps+' fps','',
      ...pictures.map(c=>'* Frame '+c.at+' · '+c.id+' · '+c.src+' from frame '+c.in+' for '+c.duration+' frames'),'',
      'Source sound follows each shot. Any additional tracks and caption files retain their original times. Check the joins before release.',
      'Return the JSON to the source cut under Edit in Bloodshot. A return preserves the original edit. Read the media sharing note in Read me.md.',''
    ].join('\n');
    kit.filename='gamebrain-shot-orders-'+fps+'fps.zip';
    return {kit,fields:{}};
  }
  const selected=mode==='a'?kit:alt;
  return {kit:selected,fields:orderWindow(selected.project,focus)};
}
