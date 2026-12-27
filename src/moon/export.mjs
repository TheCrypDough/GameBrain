import {fileURLToPath} from 'node:url';
import {harbor} from './lantern.mjs';
import {createSetExport} from '../blender/set-export.mjs';

const script=fileURLToPath(new URL('./scene.py',import.meta.url));
const endings=fileURLToPath(new URL('./endings.py',import.meta.url));

function guidance(version,{thread,snip}){
  function describe(name,{at,level},start){
    return level?`${name} starts at film frame ${start+at}, set to ${level}%.`:
      `${name} is muted. You can bring it back in the Video Sequencer.`;
  }
  return `# Thread of Hope

Open **Thread of Hope.blend** with Blender ${version} or a compatible version.
The 165 frames start at zero and play at 24 fps. Work in a copy.
This is the original 3D set with the selected rehearsal’s two sound controls.
Lights, materials and cameras are editable. Both original effects are packed.

- ${describe('Cotton and paper',thread,0)}
- ${describe('Scissors',snip,30)}
- The blades meet on frame 72. The view changes on frames 30 and 105.
- The sound strips end by the next cut, even if you delayed a cue.

Press Space to watch. Try muting the first strip. Does the moon seem heavier?
To change the final shot, select camera 03 and press F12 to render a still.
Your changes stay here until you bring a new render back into GameBrain.
`;
}

function endingGuide(version,title,plan){
  const cue=(name,sound,start)=>sound.level?
    `${name} starts at F${start+sound.at}, set to ${sound.level}%.`:
    `${name} is muted. You can unmute it in the Video Sequencer.`;
  return `# ${title}

Open **${title}.blend** in Blender ${version} or a compatible version. Save a copy before editing.
Press Space to play the ending at 24 fps. The first frame is zero. The last is 143.

- ${cue('The glass',plan.eye,0)}
- ${cue('The window',plan.window,24)}
- ${cue('The harbor',plan.boat,60)}

The three stereo effects travel inside this file. Each stops at the next cut.
The Studio movie mixes them to mono. The cameras change at F24 and F60.
Select **Post boat** at F60 and follow it to F143. Does the turn or landing
still read with sound off? Changes stay here until you bring a new render into Studio.
`;
}

export function createMoonExport(executable,scratchRoot,turn){
  const opening=createSetExport(executable,scratchRoot,turn,{
    script,set:'Thread of Hope.blend',kind:'moon',filename:'Thread-of-Hope.zip',
    parameters:({thread,snip})=>['--thread',String(thread.at),String(thread.level),'--snip',String(snip.at),String(snip.level)],
    guide:(version,plan)=>({'Start here.md':guidance(version,plan)})
  });
  const branches=new Map(harbor.map(({key,board:{title}})=>[key,createSetExport(executable,scratchRoot,turn,{
    script:endings,set:title+'.blend',kind:'moon',filename:'Thread-of-Hope-'+key+'.zip',
    parameters:plan=>['--ending',key,...['eye','window','boat'].flatMap(name=>[
      '--'+name,String(plan[name].at),String(plan[name].level)
    ])],
    guide:(version,plan)=>({'Start here.md':endingGuide(version,title,plan)})
  })]));
  return job=>job.plan.ending?branches.get(job.plan.ending)(job):opening(job);
}
