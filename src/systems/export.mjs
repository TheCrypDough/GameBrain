import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {streamLibraryZip} from '../library-zip.mjs';
import {readRules} from './rules.mjs';

const source=async file=>(await readFile(new URL(file,import.meta.url),'utf8')).replace(/\r\n?/gu,'\n');
const digest=text=>"'sha256-"+createHash('sha256').update(text).digest('base64')+"'";
const files=['godot/project.godot','godot/Workbench.tscn','godot/Workbench.gd','godot/Session.gd',
  'csharp/RuleSession.cs','unity/PlayRules.cs','README.md'];

// Only Studio's fixed code enters the script. Escape all tag openings in
// the inert data block, including any user-entered HTML or closing tags.
export async function gameHTML(model){
  const rules=readRules(model);
  const data=JSON.stringify(rules).replaceAll('<','\\u003c');
  const style=await source('kit/game.css');
  const code=await Promise.all(['rules.mjs','pieces.mjs','kit/game.js'].map(source));
  const script="'use strict';\n"+code.join('\n').replace(/^export (?=function |const )/gmu,'');
  const page=await source('kit/game.html');
  const slots={style,script,data,policy:`default-src 'none'; script-src ${digest(script)}; style-src ${digest(style)}; base-uri 'none'; form-action 'none'`};
  return page.replace(/##(style|script|data|policy)##/gu,(_,id)=>slots[id]);
}

export async function systemKit(rules){
  const documents={'index.html':await gameHTML(rules),'godot/rules.json':JSON.stringify(readRules(rules),null,2)+'\n'};
  for(const name of files)documents[name]=await source('kit/'+name);
  return documents;
}

export async function downloadSystemsKit(response,saved,recheck){
  const documents=await systemKit(saved.rules);
  return streamLibraryZip(response,null,{filename:'GameBrain-game-kit.zip',documents,files:[],timestamp:saved.created_at,recheck});
}
