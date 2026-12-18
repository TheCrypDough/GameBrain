import { awardSheet, bellSheet, resultSheet, replaySheet } from './skill-replay.mjs';
import { measureSkill } from './skill-checks.mjs';

// The adviser selects a next check. Studio keeps the receipt rules,
// observations and the example inputs separate from that selection.
const outside=/\b(?:cash|purchases?|transactions?|money|payments?|bill\w*|credits? card|currenc\w*|trade\w*|refund\w*|real accounts?|production|code|sql|schema|api|patch|implement\w*|sources?|links?|docs?|documentation|official|references?|logs? show|earlier answer|as above|write|translate|json|markdown|(?:a|one|two|three|\d+) (?:words?|lines?|steps?|sentences?|bullets?))\b|[$€£%<>{}`=]|https?:/iu;
const interrupted=/\b(?:disconnec\w*|reconnec\w*|tim(?:e|es|ed|ing)[ -]?out|retr(?:y\w*|ie[ds])|repeat\w*|lost|los(?:e|es|ing)|twice|duplicat\w*)\b/iu;
const request=/[?]|\b(?:test|check|how|what|verify|specify|compare|prevent|suggest|who|show|practice)\b/iu;
function choicesFor(sheet,q) {
  if (!request.test(q) || !interrupted.test(q) || outside.test(q)) return;
  if (sheet===awardSheet) {
    if (!/\b(?:qualif\w+|earn(?:ed)?|complet\w*|finish\w*)\b/iu.test(q) ||
        !/\b(?:rewards?|grants?|payouts?|deliver\w*|awards?|loot|earn\w*|claim\w*|owed)\b/iu.test(q) ||
        /\b(?:rank\w*|split\w*|shar(?:e|ing) (?:one|a single)|variable|differ\w*|proportional|partial|bonus\w*|random\w*|unequal|odds|chance|rolls?|tiers?|exclude\w*|except|only|ineligible|late (?:arrival\w*|join\w*)|not all|multiple|eligible if|pool\w*|shared (?:prize|rewards?|loot)|in total|between them|per (?:group|team|party)|altogether|fees?|penalt\w*)\b/iu.test(q)) return;
    return {
      eligibility:'Compare the list of eligible players at completion with the list of receipts. A reconnect adds nobody.',
      pending:'For the returning player, read the delivery record before retrying. A timeout alone leaves delivery unknown.',
      committed:'For a confirmed delivery, return its receipt on every retry. That player is owed nothing more for this event.'
    };
  }
  if (sheet===bellSheet) {
    if (!/\b(?:bells?|gong|chime)\b/iu.test(q) || !/\b(?:clients?|players?|server)\b/iu.test(q) ||
        !/\b(?:one|same|simultaneous\w*|at once|together|both|twice|duplicat\w*)\b/iu.test(q)) return;
    return {
      decision:'Send both requests together, then reverse their delays. Check whether the authority accepted two strikes in one window.',
      playback:'Count actual audio starts per player. One accepted event can still trigger two sounds on a client.',
      restore:'Reconnect one listener. Listen for silence during state recovery, then one strike on the next live event.'
    };
  }
  const reward=/\b(?:rewards?|grants?|awards?)\b/iu.test(q);
  if (!(reward || /\b(?:scores?|leaderboard\w*)\b/iu.test(q)) ||
      !/\b(?:submit\w*|submission\w*|record\w*|results?|rows?|posts?|sends?|sending|writes?|wrote|complet\w*|earned)\b/iu.test(q)) return;
  return {
    identity:'Compare the original submission ID with the retry. A new ID for the same run defeats duplicate detection.',
    restart:'Restart after recording the result but before replying. Reuse the ID and read back the saved result.',
    conflict:'Change the points while reusing an accepted ID. The original points must survive unchanged.'
  };
}

// Only copy an explicit participant count from a single, completed group.
// Neither "twice" nor a count of receipts, items or attempts is a party size.
const words='zero one two three four five six seven eight nine ten eleven twelve'.split(' ');
const count=text=>/^\d{1,4}$/u.test(text)?Number(text):words.indexOf(text.toLowerCase());
const group=/^(\d{1,4}|[a-z]+) (?:eligible )?(?:(?:crew|team|party|raid|guild) members|players|friends|people|members|participants|heroes|sailors) (?:all )?(?:qualify|qualified|completed?|finish(?:ed)?|earn(?:ed)?)\b/iu;
const delivered=/(?:^|[.!?]\s+)(?:the )?server (?:has )?(?:record(?:s|ed)|confirm(?:s|ed)|commit(?:s|ted)) (?:a|one) (?:successful )?(?:grant|delivery|reward|payout) (?:to|for) (?:one (?:of them|member|player|participant)|the (?:last|returning|disconnected)|the (\w+))\b(?: (?:member|player|friend|participant))?(?=[.,!?]|$)/iu;
const paidMembers=/\b(\w+) (?:distinct )?(?:players|members|participants) (?:have |were |are )?(?:received|paid|confirmed paid|got|have receipts)\b/iu;
// A receipt is for one complete grant. Never assume a pool can be split
// equally, or interpret retry counts and group size as individual amounts.
function perPlayer(q) {
  const explicit=q.match(/\b(an?|one|\d+|[a-z]+) (?:(?:gold|silver|bronze|rare|special) )?\w+ (?:each|apiece|per (?:eligible )?(?:player|person|participant|member))\b/iu);
  const declared=q.match(/\b(?:qualif(?:y|ied) for|earn(?:ed)?|(?:receive|get)(?:s)?) (\w+)\b(?! (?:retries|attempts|requests|replies)\b)/iu);
  const raw=explicit?.[1]??declared?.[1];
  if (!raw || /^an?$/iu.test(raw)) return 1;
  const quantity=count(raw);
  if (quantity<1 || quantity>1000 || (quantity>1 && !explicit)) return;
  return quantity;
}
function awardInputs(q,units) {
  const found=group.exec(q);
  if (!found || /\b(?:but|unless|if(?! it worked\b)|others?|more|fewer|additional|another|groups|and \w+ (?:more |other )?(?:players?|friends?|members?|participants?))\b/iu.test(q)) return;
  const n=count(found[1]);
  if (n<1 || n>1000) return;
  const recorded=delivered.exec(q);
  const receipts=paidMembers.exec(q);
  if (recorded && receipts) return;
  if (recorded?.[1]) {
    const position='first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth'.split(' ').indexOf(recorded[1].toLowerCase())+1;
    if (!position || position>n) return;
  }
  if (!recorded && !receipts && /\b(?:paid|credited|(?<!being )delivered|recorded|approved|granted|got|received|confirmed|receipts?|had|owes|missing)\b/iu.test(q)) return;
  const paid=receipts?count(receipts[1]):recorded?1:0;
  if (paid<0 || paid>n) return;
  return {eligible:String(n),units:String(units),paid:String(paid),open:'0'};
}

export function replayAdvice(roleId,question,{guides,decisions}={}) {
  const sheet=replaySheet(roleId);
  if (!sheet || guides?.length || decisions?.length || question.length>700) return;
  const q=question.trim().replace(/\s+/gu,' ').replace(/^practice only\. /iu,'');
  const choices=choicesFor(sheet,q);
  if (!choices) return;
  const units=sheet===awardSheet?perPlayer(q):1;
  if (!units || sheet===awardSheet && /(?:\d[.,]\d|\b(?:half|plus|minus|instead|mixed|lost eligibility|and (?:an?|\d+|one|two|three|four|five|six) (?:tokens?|gems?|medals?|coins?|prizes?|rewards?))\b)/iu.test(q)) return;
  const supplied=sheet===awardSheet && awardInputs(q,units);
  const options=Object.keys(choices);
  const format={type:'object',required:['test'],additionalProperties:false,properties:{test:{type:'string',enum:options}}};
  const guidance='Select the most useful first check for this question. The studio will show both outcomes of a retry as a local exercise. '+
    options.map(k=>`${k} means “${choices[k]}”`).join(' ')+' Return only the specified JSON.';
  const read=raw=>{
    let parsed;
    try {parsed=JSON.parse(raw);} catch { /* Leave the adviser selection empty. */ }
    const valid=typeof parsed?.test==='string' && Object.keys(parsed).length===1 && options.includes(parsed.test);
    const values=supplied || Object.fromEntries(sheet.fields.map(([name,,sample])=>[name,sample]));
    if (sheet===awardSheet && !supplied) values.units=String(units);
    if (sheet===resultSheet && /\b(?:rewards?|grants?|awards?)\b/iu.test(q)) {
      Object.assign(values,{score:'1',alternate:'2'});
    }
    const {headline,basis,note}=measureSkill(roleId,values);
    const scope=supplied?'Assuming one complete delivery per player, counting only receipts I could identify.' :
      sheet===awardSheet?'Example only · four eligible players, one confirmed delivery.' :
      sheet===bellSheet?'Example only · first arrival through 250 ms wins. A wins a tie.' :
      'Example only · one result per run. Change the points to try your case.';
    const first=valid?choices[parsed.test]:'Studio exercise · no first check selected.';
    return {status:'completed',answer:`${first}\n\n${scope}\n${headline}\n${basis}\n\n${note}`,data:{skillInputs:values}};
  };
  return {format,guidance,read};
}
