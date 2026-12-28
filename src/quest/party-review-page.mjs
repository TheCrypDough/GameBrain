export function reviewPage({base,project,record},e){
  const {id,saved,rules,moves,point}=record;
  return `<div class="pq pq-record">
    <nav class="pq-row">
      <a href="${base}/play/${id}">← Back to party</a>
      <a href="${base}/quest/${saved.id}">Other parties</a>
    </nav>
    <h1>${e(saved.data.title)} · Replay</h1>
    <div class="pq-review" data-round="${e(JSON.stringify({data:saved.data,rules,moves,point}))}">
      <div>
        <canvas data-rp-map width="1200" height="720" aria-label="Positions of every player at the selected move"></canvas>
        <section class="pq-control">
          <div class="pq-row"><button data-rp-before aria-label="Previous move">←</button>
            <button data-rp-play>Play</button>
            <button data-rp-next aria-label="Next move">→</button><strong data-rp-count></strong>
          </div>
          <input type="range" data-rp-range min="0" max="${moves.length}" step="1" aria-label="Recorded move">
          <div class="pq-row" data-rp-jumps></div>
        </section>
      </div>
      <section class="pq-commands">
        <div class="pq-read">Quest v${saved.version} · ${rules.size} seats · Through move ${moves.length}</div>
        <h2 data-rp-action aria-live="polite"></h2>
        <p data-rp-result></p>
        <div class="pq-team" data-rp-team></div>
        <a data-rp-pin>Link to this move</a>
        <details class="pq-question">
          <summary>Ask about this move</summary>
          <form action="/studio/projects/${project.id}/workspace" method="post" target="_blank" rel="noopener">
            <p>Only this message will open in Workspace. Edit it before choosing a crew. Your party can keep playing.</p>
            <label>Message<textarea maxlength="420" rows="6" name="question" required></textarea></label>
            <label>Ask<select name="recipient">
              <option value="@test-engineer">Test Engineer</option>
              <option value="@multiplayer-engineer">Multiplayer Engineer</option>
              <option value="@database-engineer">Database Engineer</option>
              <option value="@online-services-engineer">Online Services Engineer</option>
              <option value="@mmorpg-specialist">MMORPG Specialist</option>
              <option value="online">Shared world team</option>
            </select></label>
            <button type="submit" class="pq-main">Open draft in Workspace ↗</button>
          </form>
        </details>
      </section>
    </div>
    <p class="pq-read">Replay uses the recorded order of accepted moves. Each seat has its own supplies and XP. The live game stays where you left it.</p>
    <script type="module" src="/quest/party-review-client.mjs"></script>
  </div>`;
}
