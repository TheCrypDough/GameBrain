import {levelKind} from '../levels/kinds.mjs';
import {lights,sets,formats,marks,views,sizes,moves,focusModes,heights} from '../figure/stage.mjs';
import {stageStyles} from '../figure/stage-style.mjs';

// Only the editor's named controls are kept with a report. Raw art,
// recordings, notes, reference IDs and private script text stay in place.
export function settingsFor(db,item){
  const {kind,versionId}=item;
  if(kind==='level'){
    const row=db.prepare('SELECT genre,settings FROM level_take WHERE project_id=? AND id=?').get(item.project,versionId);
    const data=JSON.parse(row.settings);
    const values={'Level type':row.genre};
    for(const [field,[label,options]] of Object.entries(levelKind(row.genre).options)){
      if(options.includes(data[field]))values[label]=String(data[field]);
    }
    return values;
  }
  if(kind==='drawing'){
    const raw=db.prepare('SELECT drawing FROM cel_version WHERE project_id=? AND id=?').get(item.project,versionId);
    const clip=JSON.parse(raw.drawing);
    const values={Canvas:clip.size,Speed:clip.fps+' fps',Drawings:String(clip.poses.length),
      Background:clip.transparent?'Transparent':'Solid',Backdrop:clip.back.length+' strokes'};
    clip.poses.forEach((pose,i)=>{
      values['Drawing '+(i+1)]=pose.hold+' frames · '+pose.ink.length+' ink strokes · '+pose.paint.length+' paint strokes';
    });
    return values;
  }
  const raw=db.prepare(`SELECT s.settings FROM performance_scene s JOIN figure_take a ON a.id=s.take
    WHERE a.project_id=? AND s.id=?`).get(item.project,versionId);
  const plan=JSON.parse(raw.settings);
  const style=value=>value?[stageStyles[value.source]??'Project look',value.mix+'%',...(value.step?[24/value.step+' poses/s']:[])].join(' · '):'Original';
  const values={Frame:formats[plan.format][0],Set:sets[plan.set],Light:lights[plan.light],
    Staging:marks[plan.marks],Finish:style(plan.style),Shots:String(plan.shots.length)};
  plan.shots.forEach((s,i)=>{
    const row=[s.frames+' frames',views[s.view],sizes[s.size],heights[s.height],s.lens+' mm',moves[s.move],focusModes[s.focus]];
    if(Object.hasOwn(s,'look'))row.push(style(s.look));
    values['Shot '+(i+1)]=row.join(' · ');
  });
  return values;
}

export function changesBetween(before,after){
  if(before.kind!==after.kind||!before.settings||!after.settings)return null;
  const keys=new Set([...Object.keys(before.settings),...Object.keys(after.settings)]);
  return [...keys].filter(key=>before.settings[key]!==after.settings[key])
    .map(key=>({key,from:before.settings[key]??'—',to:after.settings[key]??'—'}));
}

export function changeTable(before,after,e){
  const rows=changesBetween(before,after);
  if(!rows)return '';
  const hint=before.kind==='scene'?'Shots are compared by position. Play both versions to judge the performance and sound.':
    before.kind==='drawing'?'Compare timing and stroke counts by drawing position. Play both to judge the artwork.':
    'These are level settings. Play both versions to check the layout, controls and cues.';
  if(!rows.length)return `<p>No difference in the settings shown. ${hint}</p>`;
  return `<details class="pp-settings" open>
    <summary>Changed settings · ${rows.length}</summary>
    <dl>${rows.map(r=>`<div><dt>${e(r.key)}</dt><dd><span><small>Before</small>${e(r.from)}</span>
      <span><small>Now</small>${e(r.to)}</span></dd></div>`).join('')}</dl>
    <p>${e(hint)}</p>
  </details>`;
}
