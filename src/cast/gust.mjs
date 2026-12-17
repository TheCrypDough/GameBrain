import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stageThreeFiles } from '../environment-three.mjs';
import { portableWorld } from '../portable-world.mjs';

const files=['model.mjs','look.mjs','set.mjs','gust-stage.mjs','gust-clock.mjs','gust-motion.mjs','gust-sound.mjs','oilskin.mjs'];
const html=await readFile(new URL('./gust.html',import.meta.url),'utf8');

// Only the private Studio wrapper knows where to return. The shot contains
// no creator text, project identifiers, imported content or remote assets.
export function bellPage(back, note='') {
  return html.replace('./player.css','/cast/gust.css').replace('./scene.mjs','/cast/gust-player.mjs')
    .replace('<!-- studio-navigation -->','<a href="'+back+'">'+(back==='/studio'?'Studio':'Crew handoff')+'</a>')
    .replace('</head>',note ? '<link rel="stylesheet" href="/cast/gust-return.css"></head>' : '</head>')
    .replace('<!-- studio-note -->',()=>note+`<div class="studio">
      <form method="post" action="/studio/second-bell"><button>Download offline exercise</button>
      <small>Fresh copy · One HTML file · No project data or takes</small></form>
      <a href="${back}">Back to ${back==='/studio'?'Studio':'this crew'}</a></div>`);
}

export async function bellFile() {
  const scratch=await mkdtemp(join(tmpdir(),'gamebrain-second-bell-'));
  try {
    const modules=[];
    const stage=[['gust.html','index.html'],['gust.css','player.css'],['gust-player.mjs','scene.mjs'],
      ...files.map(name=>[name,name])];
    await stageThreeFiles(scratch,stage.map(([name,target])=>[new URL(name,import.meta.url),target]),modules);
    const output=await portableWorld({directory:scratch,scratch,modules,files:[]});
    return await readFile(join(output,'index.html'));
  } finally {
    await rm(scratch,{recursive:true,force:true});
  }
}
