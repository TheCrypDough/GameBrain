import {dialogueFor} from '../figure/conversation.mjs';
import {StudioError} from '../studio-fields.mjs';

// Compile a fixed set of replayable states. No generated code or private
// character notes enter the portable game, even on a refusal or recovery.
export function dialogueGraph(output){
  if(output.kind!=='characters')throw new StudioError('Choose a character rehearsal.',404);
  return dialogueFor(output.fields);
}

export function stage(graph,e){
  return `<div class="read-room" data-reading="${e(JSON.stringify(graph))}">
    <div class="read-room-head"><span>Conversation</span>
      <button type="button" data-reset>Start over</button>
    </div>
    <div role="status" aria-atomic="true">
      <p class="read-mode"><span data-beat></span><span data-memory></span></p>
      <p class="read-quote" dir="auto" data-say></p>
    </div>
    <div role="group" aria-label="Choose an action" data-replies-to-character></div>
    <details>
      <summary><span data-lines></span> · Review take</summary>
      <ol data-record></ol>
      <p>Set a hold in seconds for each line. The estimate starts from reading length. Only spoken lines and their times go in the subtitle file.</p>
      <button type="button" data-subtitles>Download subtitles · SRT</button>
    </details>
  </div>`;
}

const cues={
  choice:'reaction',pause:'interrupt',offline:'offline',refusal:'forget',away:'remember',talk:'trigger'
};
export function characterRoom(output,path,e){
  const graph=dialogueGraph(output);
  const {fields}=output;
  const branched=graph.nodes.some(row=>row.memory);
  const example=branched?'Make the choice, leave and return. Then forget the choice and compare the reply.':
    'Try a refusal, interruption or loss of connection. A saved choice and return line add a second path.';
  return `<section class="ws-read">
    <h2>Play the conversation</h2>
    <div class="read-layout">
      ${stage(graph,e)}
      <div class="read-guide">
        <h3>Try a different path</h3>
        <p>${example}</p>
        <p>Scripted rehearsal. Memory lasts for this take. The fallback line covers refusals and offline play.</p>
        <div data-direction hidden>
          <h3>Private direction</h3>
          ${Object.entries(cues).map(([beat,k])=>fields[k]?`<p hidden data-cue="${beat}" dir="auto">${e(fields[k])}</p>`:'').join('')}
        </div>
        <a class="ws-run" data-dialogue-kit href="${path}/output/${output.id}/kit">Download playable kit · ZIP</a>
        <p>Web, Godot 4 and engine-neutral JSON. Includes the name, spoken lines${branched?', player choice':''} and actions. Review their wording before sharing. Direction and private profile fields stay here.</p>
      </div>
    </div>
    <script defer src="/workspace/reading.js"></script>
  </section>`;
}
