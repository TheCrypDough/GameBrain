import {readAlong} from './read-along.mjs';
import {StudioError} from '../studio-fields.mjs';

export async function download(p,chapter,id,{store,runner,check,formData,request,response}){
  const {title,gap,picks:encoded}=id===null
    ?await formData(request,65536,['title','gap','picks'])
    :await formData(request,2048,['title','gap']);
  let choices;
  if(id===null){
    try{choices=JSON.parse(encoded);}
    catch{throw new StudioError('Choose the recordings again.');}
  }
  if(title.length>120||/\p{Cc}/u.test(title)||!['0','160','350','700'].includes(gap))
    throw new StudioError('Check the title and pause between lines.');
  if(!runner.listeningCopy)throw new StudioError('Enable the local voice worker on this Studio host.',409);
  const {narration}=store.missions.auditions;
  function selected(){
    check();
    const readings=id===null?narration.combine(p,chapter,choices):narration.review(p,chapter,id).readings;
    return readings.map(({job,line,ms})=>{
      if(!job)throw new StudioError('Wait for every line in this reading to finish.',409);
      const {audio,playbackMs}=store.content.voiceTake(p,job);
      if(ms!==playbackMs)throw new StudioError('The recording has changed. Refresh this reading.',409);
      return {line,job,audio,playbackMs};
    });
  }
  const picks=selected();
  const track=await runner.listeningCopy(picks,Number(gap),()=>{
    check();
    if(response.destroyed)throw new StudioError('Download cancelled.',409);
  });
  if(JSON.stringify(selected())!==JSON.stringify(picks))
    throw new StudioError('The recording has changed. Refresh this reading.',409);
  const html=readAlong(title.trim(),picks.map(r=>r.line),track);
  response.writeHead(200,{'Content-Type':'text/html; charset=utf-8',
    'Content-Disposition':'attachment; filename="GameBrain-reading.html"'});
  response.end(html);
}
