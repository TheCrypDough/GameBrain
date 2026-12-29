import {limits,ensure} from '../light-table/sequence.mjs';
import {sampleArt,trackNames} from './art-model.mjs';

// A fixed order of integer counts is enough to replay the drawing
// assignments. A repeated exposure uses the very same source slot.
// No path, image, content hash, caption or crop enters this description.
export function drawingCounts(key,art){
  return trackNames(key).map(name=>art.tracks.get(name)?.length??0);
}

function arrangement(key,counts){
  const names=trackNames(key),tracks=new Map();
  const message='Check the drawing counts for this sheet.';
  ensure(Array.isArray(counts)&&counts.length===names.length,message);
  let total=0;
  for(const [i,n] of counts.entries()){
    ensure(Number.isInteger(n)&&n>=0&&(total+=n)<=limits.count&&(names[i]!=='background'||n<=1),message);
    if(n)tracks.set(names[i],Array.from({length:n},()=>({})));
  }
  ensure(total>0,message);
  return {tracks,total:total-counts[1]};
}

const span=phase=>'f'+phase.start+(phase.end===phase.start+1?'':'–'+(phase.end-1));
export function sourceAt(art,trial,cell){
  const pick=sampleArt(art,trial,cell);
  if(!pick)return art.tracks.has('background')?'Backdrop only':'Empty';
  return (pick.track==='shot'?'Strip':pick.track)+' #'+(pick.index+1);
}

export function drawingReport(key,trial,counts){
  const art=arrangement(key,counts),used=new Set(),rows=[];
  let gaps=0;
  const {phases,cells}=trial;
  for(const [i,phase] of phases.entries()){
    const sources=new Set();
    for(const cell of cells.filter(c=>c.phase===i)){
      const pick=sampleArt(art,trial,cell);
      if(pick){
        sources.add(pick.pose);
        used.add(pick.pose);
      }else gaps+=cell.end-cell.start;
    }
    rows.push({label:phase.name,range:span(phase),start:phase.start,slots:sources.size});
  }
  const summary=used.size+' of '+art.total+' foreground drawings used.'+
    (gaps?' '+gaps+(gaps===1?' frame':' frames')+' without foreground.':'')+
    (counts[1]?' Separate backdrop.':'');
  const split=key==='claytake'?'Positions with foreground, in order · '+rows.map(r=>r.slots?'1':'0').join(' ')+'.':
    'Drawings by phase · '+rows.map(r=>r.label+' '+r.slots).join(', ')+'.';
  return {rows,summary,gaps,used:used.size,available:art.total,note:summary+' '+split};
}

export function drawingHandoff(key,trial,layout){
  ensure(Array.isArray(layout),'Choose timing only or include drawing counts.');
  const v=trial.settings;
  const report=layout.length?drawingReport(key,trial,layout):null;
  const count=report?report.summary:'Timing only.';
  const ranges=key==='claytake'?'Pose starts at frames '+trial.phases.map(r=>r.start).join(', '):
    trial.phases.map(r=>r.name+' '+span(r)).join(', ');
  const timing=v.total+' frames at '+v.fps+' fps. '+ranges+'.';
  const detail=report?report.note:'Use the timing alone. The drawings are private.';
  let facts;
  switch(key){
    case 'toonacting':
      facts={setup:'Intention — '+v.thought+'. '+detail,hold:timing+' Check that the change reads on the accent.'};
      break;
    case 'animecut':
      facts={cells:timing+' '+detail,accent:'Reserve '+v.second+' frames for the burst from f'+v.first+'. Check the last pose across the freeze.'};
      break;
    case 'featurepose':
      facts={weight:timing+' '+count,settle:'Intention — '+v.thought+'. Check the final pose on '+span(trial.phases.at(-1))+'.'};
      break;
    case 'claytake':
      facts={increments:timing+' '+count,pickup:'After f'+(trial.phases[v.replaceAt-1].start-1)+', resume on pose '+v.replaceAt+'. Check continuity against the last frame.'};
      break;
    case 'paperjoint':
      facts={parts:detail,swap:timing+' Check the change of order on f'+v.cross+' and f'+v.back+'.'};
      break;
    case 'spritegrid':
      facts={grid:v.width+' × '+v.height+' pixels. Pivot ('+v.x+', '+v.y+') from top left. '+detail,
        loop:timing+' Compare f'+(v.total-1)+' with f0 for drift at game size.'};
      break;
    case 'titlemove':
      facts={copy:'Intended title “'+v.text+'”. Check the final render for legibility. '+detail,window:timing};
      break;
    default:throw new Error('Choose a motion sheet for drawing counts.');
  }
  return {facts,report};
}
