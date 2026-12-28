import {readFile} from 'node:fs/promises';
import {streamLibraryZip} from '../library-zip.mjs';
import {dialogueGraph,stage} from './dialogue.mjs';

const files={
  'reading.js':'reading.js','reading.css':'reading.css',
  'godot/project.godot':'kit/project.godot','godot/Conversation.tscn':'kit/Conversation.tscn',
  'godot/Conversation.gd':'kit/Conversation.gd','csharp/DialogueSession.cs':'kit/DialogueSession.cs',
  'README.md':'kit/README.md'
};

const encode=t=>t.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

export async function kitDocuments(output){
  const graph=dialogueGraph(output);
  const documents={};
  for(const [name,path] of Object.entries(files))documents[name]=await readFile(new URL(path,import.meta.url),'utf8');
  documents['godot/dialogue.json']=JSON.stringify(graph,null,2)+'\n';
  documents['index.html']=`<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${encode(graph.name)} · Conversation</title>
<link rel="stylesheet" href="./reading.css"><script defer src="./reading.js"></script>
</head><body class="reading-player"><main><h1 dir="auto">${encode(graph.name)}</h1>
${stage(graph,encode)}
</main></body></html>`;
  return documents;
}

export async function downloadKit(response,output,recheck){
  const documents=await kitDocuments(output);
  return streamLibraryZip(response,null,{filename:'GameBrain-conversation.zip',documents,files:[],
    timestamp:output.created_at,recheck});
}
