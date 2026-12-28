// A language cue for the reader, never evidence of a decision. The source
// text stays intact, including quotes, hypothetical and negative statements.
export function approvalWording(value){
  return typeof value==='string'&&/\b(?:approv(?:al|als|ed|es)|green[- ]?lit|sign(?:ed|s)?[- ]off|authori[zs](?:ed|ation))\b/iu.test(value);
}

export function approvalNotice(value){
  return approvalWording(value)
    ?'<small class="ws-claim">Mentions approval. This proposal cannot approve work.</small>':'';
}
