// Read a CSV Profiler style frame table. Keep only the elapsed time
// column. Device fields and event labels often contain private strings.
const invalid=()=>{throw new Error('Use a complete CSV or TSV with one FrameTime column in milliseconds.');};
const numeric=/^(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?$/u;
export const maxRows=65536;
const valid=n=>Number.isFinite(n)&&n>0&&n<=60000;
const field=/^(?:frametime|frametime[ _]?(?:ms|\(ms\))|frame \(ms\))$/iu;

function cells(line,separator){
  const out=[];
  for(let start=0;start<=line.length;){
    if(out.length>=4096)invalid();
    let i=start;
    if(line[i]==='"'){
      i++;
      while(i<line.length){
        if(line[i]!=='"'){i++;continue;}
        if(line[i+1]!=='"')break;
        i+=2;
      }
      if(i===line.length)invalid();
      out.push(line.slice(start+1,i).replaceAll('""','"').trim());
      if(++i<line.length&&line[i]!==separator)invalid();
    }else{
      const end=line.indexOf(separator,i);
      i=end===-1?line.length:end;
      const value=line.slice(start,i).trim();
      if(value.includes('"'))invalid();
      out.push(value);
    }
    start=i+1;
  }
  return out;
}

export function parseFrames(text){
  if(typeof text!=='string'||text.length>8*1024*1024||text.includes('\0'))invalid();
  const lines=text.replace(/^\uFEFF/u,'').trimEnd().split(/\r\n?|\n/u,maxRows+4);
  if(lines.length<2||lines.length>maxRows+3)invalid();
  const sep=lines[0].includes('\t')?'\t':',';
  const head=cells(lines[0],sep),index=head.findIndex(v=>field.test(v));
  if(index<0||head.filter(v=>field.test(v)).length!==1)invalid();
  // Some captures repeat the final column set above a metadata line.
  if(/^\s*"?\[(?:platform|build|config|device|commandline|metadata)\]/iu.test(lines.at(-1))){
    const tail=cells(lines.at(-1),sep);
    // Keep final frame events that happen to look like metadata.
    if((tail.length!==head.length||!numeric.test(tail[index]))&&
      tail.length%2===0&&tail.every((name,i)=>i%2||/^\[[^\[\]]+\]$/u.test(name)))lines.pop();
  }
  if(lines.at(-1)===lines[0])lines.pop();
  if(lines.length<2||lines.length>maxRows+1)invalid();
  const frames=[];
  for(let i=1;i<lines.length;i++){
    const row=cells(lines[i],sep);
    if(row.length!==head.length||!numeric.test(row[index]))invalid();
    const n=Number(row[index]);
    if(!valid(n))throw new Error('Check the frame time at sample '+i+'. Use positive milliseconds up to 60000.');
    frames.push(n);
  }
  return frames;
}

function blockTrials(file){
  const {trials,width,height}=file;
  const fail=()=>{throw new Error('Choose a complete six-pass Frame data file from Block workshop.');};
  if(file.version!==1||!Array.isArray(trials)||trials.length!==2||
     ![width,height].every(v=>Number.isInteger(v)&&v>0&&v<=32768))fail();
  return trials.flatMap((trial,r)=>{
    if(trial?.strategy!==['full','nearby'][r]||!Array.isArray(trial.samples)||trial.samples.length!==3)fail();
    return trial.samples.map((sample,i)=>{
      const exercise=['Idle','Moving cuts','Mass cut'][i];
      const frames=sample?.intervalsMs;
      if(sample?.label!==exercise||!Array.isArray(frames)||frames.length!==[30,36,30][i]||!frames.every(valid))fail();
      return {source:'browser',label:(r?'Nearby':'Full')+' · '+exercise+' · '+width+' × '+height,exercise,frames};
    });
  });
}

export function captures(text){
  if(!text.trimStart().startsWith('{'))return [{label:'CSV',source:'table',frames:parseFrames(text)}];
  const fail=()=>{throw new Error('Choose saved walkthrough measurements with movement in at least one layer.');};
  let file;
  try{file=JSON.parse(text.replace(/^\uFEFF/u,''));}catch{fail();}
  if(file?.format==='gamebrain.blocks.frames.v1')return blockTrials(file);
  if(file?.version!==1||!Array.isArray(file.layers)||file.layers.length>4)fail();
  const result=[];
  for(const row of file.layers){
    if(!['Photo model','Furnished','Lightweight','Blockout','Plan'].includes(row?.layer)||
        !Array.isArray(row.intervalsMs)||row.intervalsMs.length>240||!row.intervalsMs.every(valid)||
        ![row.width,row.height].every(v=>Number.isInteger(v)&&v>0&&v<=32768))fail();
    if(row.intervalsMs.length)result.push({label:row.layer+' · '+row.width+' × '+row.height,
      source:'browser',frames:row.intervalsMs});
  }
  if(!result.length)fail();
  return result;
}

export function frameReport(samples,fps){
  if(!Array.isArray(samples)||!samples.length||samples.length>maxRows||!samples.every(valid)||
    !Number.isInteger(fps)||fps<1||fps>480)invalid();
  const count=samples.length,budget=1000/fps;
  const sorted=samples.toSorted((a,b)=>a-b),p=rank=>sorted[Math.ceil(rank*count/100)-1];
  const worst=sorted.at(-1);
  return {fps,count,budget,p50:p(50),p95:p(95),p99:p(99),worst,row:1+samples.indexOf(worst),
    over:samples.filter(v=>v>budget).length,mean:samples.reduce((sum,v)=>sum+v,0)/count};
}

export function compareReports(first,second){
  if(first.source!==second.source)throw new Error('Browser intervals and profiler captures use different clocks. Compare like with like.');
  if(first.exercise!==second.exercise)
    throw new Error('Use the same block exercise for both reports or compare two walkthroughs.');
  if(first.fps!==second.fps||first.count!==second.count)
    throw new Error('Repeat the same route with the same frame count and frame budget.');
  return {p95:second.p95-first.p95,over:second.over-first.over,worst:second.worst-first.worst};
}
