// Return to one exact save per step of a shoot. The shared floor gets
// opaque links and generic labels. Leave titles, notes, cues, directions,
// media and the substance of any decision in their respective editors.
export const shootDesks=[
  `SELECT 'storyboard_version',v.storyboard_id,v.version,v.saved_at,json_array_length(v.content,'$.shots'),NULL
    FROM storyboard b JOIN storyboard_version v ON v.storyboard_id=b.id
    WHERE b.project_id=$project ORDER BY v.saved_at DESC,b.rowid DESC,v.version DESC LIMIT 1`,
  `SELECT 'asset_register',a.id,a.revision,a.saved,p.version_id IS NOT NULL,NULL
    FROM asset_register a LEFT JOIN project_library_version p ON p.project_id=a.project_id AND p.version_id=a.file
    WHERE a.project_id=$project ORDER BY a.saved DESC,a.rowid DESC LIMIT 1`,
  `SELECT 'shot_reference',s.id,s.version,coalesce(r.withdrawn,r.approved,s.saved) AS stamp,
    s.board,json_array(s.board_version,s.shot)
    FROM shot_reference s LEFT JOIN reference_review r ON r.set_id=s.id AND r.generation=(
      SELECT max(generation) FROM reference_review h WHERE h.set_id=s.id)
    WHERE s.project_id=$project ORDER BY stamp DESC,s.rowid DESC LIMIT 1`,
  `SELECT 'shot_take',t.id,t.version,coalesce(r.saved,t.saved) AS stamp,t.board,
    json_array(t.shot,r.id,t.ordinal,EXISTS(SELECT 1 FROM project_library_version p
      WHERE p.project_id=t.project_id AND p.version_id=t.file))
    FROM shot_take t LEFT JOIN shot_take_review r ON r.take_id=t.id AND r.revision=(
      SELECT max(revision) FROM shot_take_review h WHERE h.take_id=t.id)
    WHERE t.project_id=$project ORDER BY stamp DESC,r.rowid DESC,t.rowid DESC LIMIT 1`,
  `SELECT 'shot_match_note',m.id,m.version,m.saved,m.board,m.picks
    FROM shot_match_note m WHERE m.project_id=$project ORDER BY m.saved DESC,m.rowid DESC LIMIT 1`,
  `SELECT 'directing_rule',d.id,NULL,d.created_at,NULL,NULL
    FROM project_decision d JOIN project_decision_shot s ON s.decision_id=d.id
    WHERE d.project_id=$project ORDER BY d.created_at DESC,d.rowid DESC LIMIT 1`
].map(sql=>'SELECT * FROM ('+sql+')');

const enc=encodeURIComponent;
export function shootLink(desk,id,version,owner,scene){
  switch(desk){
    case 'storyboard_version':
      return {label:'Storyboard · v'+version,path:'/content/storyboards/'+enc(id)+'/'+version,
        ...(owner>1?{follow:['/content/matches/'+enc(id)+'/'+version,'Check continuity']}:{})};
    case 'asset_register':
      return {label:'Asset register · v'+version,path:'/content/register/'+enc(id)+'#selected',
        ...(owner?{follow:['/content/references#asset-'+enc(id),'Use this asset in a shot']}:{})};
    case 'shot_reference': {
      const [v,shot]=JSON.parse(scene);
      const follow=owner?['/content/takes/'+enc(owner)+'/'+v+'/'+enc(shot)+'?reference='+enc(id)+'#log','Log a take with this set']:
        ['/content/storyboards','Choose a storyboard'];
      return {label:'Shot references · v'+version,path:'/content/references/'+enc(id)+'#review',follow};
    }
    case 'shot_take': {
      const [shot,review,n,pinned]=JSON.parse(scene);
      const path='/content/takes/'+enc(owner)+'/'+version+'/'+enc(shot);
      return {label:(review?'Take decision':'Take log')+' · T'+String(n).padStart(2,'0'),
        path:path+(review?'#decision-'+enc(review):'#take-'+enc(id)),
        follow:review?['/canvas?studioWork=slate.'+enc(review),'Ask the crew about this decision']:
          pinned?[path+'#watch-'+enc(id),'Watch the take']:undefined};
    }
    case 'shot_match_note': {
      const choices=new URLSearchParams(JSON.parse(scene).map(value=>['set',value]));
      return {label:'Match shots · Board v'+version,path:'/content/matches/'+enc(owner)+'/'+version+'?'+choices+'#decision-'+enc(id),
        follow:['/decisions?shot=match.'+enc(id),'Consider a directing rule']};
    }
    case 'directing_rule':
      return {label:'Directing rule',path:'/decisions?saved='+enc(id)+'#decision-'+enc(id)};
  }
}
