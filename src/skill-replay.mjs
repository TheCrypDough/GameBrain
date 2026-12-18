// Local examples only. The simulation does not open a connection or touch a game save.
export const awardSheet = {
  title:'Who is still owed a reward?',
  help:'One event, the same amount per player. Count complete deliveries by player. Keep both delivery counts at zero if you have no evidence yet.',
  fields:[
    ['eligible','Players who earned it','4'],
    ['units','Rewards per player','1','One receipt covers the full amount.'],
    ['paid','Players confirmed delivered','1','Include a delivery even if its reply went missing.'],
    ['open','Players confirmed undelivered','0','Count only cases you checked. Leave anyone else out of both totals.']
  ]
};
export const resultSheet = {
  title:'Retry a result after a timeout',
  help:'Use one score or reward amount. Before sending, save a unique operation ID tied to the account and run. Count only retries that reach the server.',
  fields:[
    ['score','Original points','860'],
    ['copies','Matching retries received','2','Try 0, then 2.'],
    ['alternate','Points sent with the same ID after acceptance','900']
  ]
};
export const bellSheet = {
  title:'Can two players ring one bell twice?',
  help:'Both press together. In this example, the first request received within 250 ms wins. A wins an exact tie. Both players are listening during the strike, then B reconnects.',
  fields:[
    ['a','Delay from A in ms','85'],
    ['b','Delay from B in ms','30'],
    ['copies','Old event copies per listener after reconnect','2','Change the delays to swap the winner. Both players can also miss the window.']
  ]
};
export function replaySheet(roleId) {
  if (roleId==='mmorpg-specialist') return awardSheet;
  if (roleId==='online-services-engineer') return resultSheet;
  if (roleId==='multiplayer-engineer') return bellSheet;
}

function value(field,label,max,min=0) {
  const raw=String(field??'').trim();
  if (!/^\d{1,9}$/u.test(raw) || +raw<min || +raw>max) throw new RangeError(`Check ${label}. Enter a whole number from ${min} to ${max}.`);
  return Number(raw);
}

export function awardCheck(data) {
  const n=value(data.eligible,'eligible players',1000,1);
  const units=value(data.units,'rewards per player',1000,1);
  const paid=value(data.paid,'deliveries',n);
  const open=value(data.open,'confirmed gaps',n);
  if (open+paid>n) throw new RangeError('Check the totals. Count each eligible player in at most one group.');
  const unknown=n-paid-open;
  return {
    headline:`${n*units} earned in total · ${n} ${n===1?'player':'players'} × ${units} each. 0 extra on reconnect.`,
    basis:`By player · ${paid} confirmed delivered · ${open} confirmed missing · ${unknown} to check.\n`+
      (unknown ? `Read the missing records before paying anyone again. Rewards still owed could range from ${open*units} to ${(open+unknown)*units}.` :
        open ? `Deliver only the confirmed gaps, once each. ${open*units} ${open*units===1?'reward remains':'rewards remain'}.` : 'Everyone has theirs. Return the saved receipts.'),
    note:'Keep completion separate from delivery. Use one key per event occurrence and player. If the request never arrived, reconcile a missing grant once. If only the reply was lost, return the same receipt. Save the grant and receipt together. Return twice and reopen each inventory. Check that each person kept the full amount exactly once.'
  };
}

// Each row describes one run with a fixed payload. This simulates observable
// results, not concurrency. The restart test also exercises a real unique key.
export function resultCheck(data) {
  const score=value(data.score,'original score',999999999);
  const copies=value(data.copies,'retries received',50);
  const alternate=value(data.alternate,'second score',999999999);
  const recovery=copies ? `1 row at ${score}. The first retry writes it. Repeat receipts · ${copies-1}.` :
    '0 rows. Show pending and reconcile with the server.';
  return {
    headline:`${score} ${score===1?'point':'points'} submitted · ${copies} matching ${copies===1?'retry':'retries'} received.`,
    basis:`Request lost before commit · ${recovery}\nReply lost after commit · 1 row at ${score}. All retries return its receipt.\n`+
      (alternate===score ? 'Same points, same ID after acceptance · return that receipt again.' :
        `Changed value of ${alternate} after acceptance · reject the conflict and keep ${score}.`),
    note:'Keep one ID per account and run across timeouts and restart. Save the receipt and result in one transaction. Limit retries. Read back the result and balance from the server before showing success. A new run gets a new ID.'
  };
}

// One occurrence is consumed only once. Restoring a snapshot advances B's
// cursor without replaying old audio. A new window must still be audible.
export function bellRun(data,{forgetB=false}={}) {
  const a=value(data.a,'delay from A',5000);
  const b=value(data.b,'delay from B',5000);
  const copies=value(data.copies,'copies',50);
  const first=Math.min(a,b);
  const winner=first<=250 ? a<=b?'A':'B' : null;
  const starts={A:[],B:[]};
  const seen={A:0,B:0};
  const receive = (sequence,phase) => {
    for (const player of ['A','B']) {
      if (sequence<=seen[player]) continue;
      seen[player]=sequence;
      starts[player].push(phase);
    }
  };
  if (winner) receive(1,0);
  seen.B=winner && !forgetB?1:0; // Restore only the server's last event sequence.
  if (winner) for (let i=0;i<copies;i++) receive(1,1);
  receive(2,2);
  return {winner,first,copies,starts};
}
export function bellCheck(data) {
  const {winner,first,copies,starts}=bellRun(data);
  const count=phase=>['A','B'].map(p=>starts[p].filter(i=>i===phase).length).join(' / ');
  return {
    headline:winner?`${winner} wins at ${first} ms · one strike, one start per listener.`:'Both requests arrive late. No strike in this window.',
    basis:`Sound starts on A / B\nFirst window · ${count(0)}\nRejoin${winner?` (${copies} old ${copies===1?'copy':'copies'})`:''} · ${count(1)}\nFresh strike · ${count(2)}`,
    note:'Let one server accept at most one request per bell and window. Log both request IDs and the accepted event ID. Restore the last event number silently. In a real test, compare server decisions with actual sound starts on both devices. Try a lost reply and reverse the delays.'
  };
}
