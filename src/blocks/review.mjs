import {blockReference} from './store.mjs';

export const blockReview={
  reference:blockReference,label:'Block workshop',
  view(store,p,id){
    const take=store.blocks.open(p,id);
    const {record:r,version}=take;
    const assembly=[
      'Layout revision '+take.layout+' · block version '+version,
      r.count.toLocaleString('en-US')+' occupied cells · '+Math.round(r.cell*100)+' cm per block',
      '10 second orbit · '+({clear:'daylight',cool:'moonlight',warm:'golden hour'})[r.light]+
        (r.score?' · score on':' · silent')
    ];
    if(r.test){
      const t=r.test,ms=value=>value.toFixed(1)+' ms';
      assembly.push('Reported browser intervals at '+t.width+' × '+t.height+
        ', '+t.target+' fps target. Ran '+t.first+' first. '+t.differentPixels+' preview pixels differ.');
      for(const [i,sample] of t.trials[0].samples.entries()){
        const repeat=t.trials[1].samples[i];
        assembly.push(sample.label+' · full and nearby P95 '+ms(sample.report.p95)+' / '+ms(repeat.report.p95)+
          ' · peaks '+ms(sample.report.worst)+' / '+ms(repeat.report.worst));
      }
    }else assembly.push('No browser timing supplied.');
    return {version,assembly,title:'Review a saved block set',
      crew:['voxel-specialist','terrain-generation-specialist','performance-qa-specialist','blender-camera-and-shots-specialist'],
      question:['Review an editable voxel cutaway. These counts and browser observations are all you have. No picture or underlying layout is available to you.',
        ...assembly,
        'Voxel Specialist, choose a test for one visible chunk seam. Terrain Generation Specialist, check footing on each side after an undo. Performance QA Specialist, explain one repeat test and what result would disprove the speed claim. Blender Camera and Shots Specialist, propose a way to keep that edit visible in the orbit. Give the creator a first step and ask before changing anything.'].join('\n'),
      link:'/places/'+take.space+'/layout/blocks/'+take.source+'/'+id+'#project',reopen:'Reopen this block version',
      disclosure:'Only version numbers, counts, scale, lighting, score choice and available timing summaries enter the draft. No geometry, private labels, coordinates, photos, audio, raw samples or images.'};
  }
};
