export const steamReview={
  label:'Steam review',
  reference:'SELECT version FROM steam_review WHERE project_id=? AND id=?',
  view(store,p,id){
    const review=store.steamReviews.open(p,id);
    const {version,draft,section,demo,questions,currentInstall}=review;
    const crew=['steam-release-specialist','publishing-coordinator','packaging-specialist','store-copywriter'];
    const assembly=[
      'Private '+(draft.kind==='demo'?'demo':'game')+' review '+version+' · '+questions.length+' open checks.',
      (currentInstall?'Reviewed files matched an installation.':'No current install match on this review.'),
      section.prepared.length+' prepared and '+section.live.length+' live AI-assisted content groups.',
      ...demo?['Demo · '+demo.unplanned.length+' unplanned files, '+demo.missing.length+' missing, '+demo.blocked.length+' matches to excluded terms.']:[],
      ...questions.slice(0,6)
    ];
    return {version,assembly,title:'Test a Steam release plan',crew,
      question:[...assembly,'Use only these summaries. The build, store page and contents are private.',
        'Steam Release Specialist, propose a clean client launch and a separate save upgrade check.',
        'Packaging Specialist, identify what the listed file counts cannot prove. Store Copywriter, ask which specific promise a new player should test.',
        'Publishing Coordinator, name the first evidence gap to close and one case to take to the current Steamworks survey.',
        'Keep this a proposal. Do not upload, contact a service, generate paid material or change a release.'].join('\n'),
      disclosure:'Only counts, check names, status and a suggested question enter this draft. It omits content descriptions, prices, test notes, identifiers and file paths.',
      link:'/marketing/steam/review/'+id,reopen:'Reopen this Steam review'};
  }
};
