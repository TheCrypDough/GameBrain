export const art={
  toonacting:{
    'cel-animator':['Reserve the reaction frames.',
      ['cartoon-performance-animator','distort','hold']],
    'inbetween-artist':['Keep the anchored point still.',
      ['cartoon-performance-animator','setup'],['cel-animator','keys','timing']],
    '2d-effects-animator':['Keep the strongest outline visible.',
      ['cel-animator','timing'],['inbetween-artist','arc','contact']],
    'animation-checker':['Check the hold and effect exit.',
      ['cartoon-performance-animator','hold'],['inbetween-artist','contact'],['2d-effects-animator','clear']]
  },
  animecut:{
    'animation-layout-artist':['Place the turn in frame.',
      ['anime-episode-director','layout','accent']],
    'cel-animator':['Reconcile the drawing budget.',
      ['anime-episode-director','cells','accent'],['animation-layout-artist','layout']],
    '2d-effects-animator':['Clear the last expression.',
      ['animation-layout-artist','depth'],['cel-animator','keys','timing']],
    'editor':['Verify the hold before cutting.',
      ['anime-episode-director','accent'],['cel-animator','timing'],['2d-effects-animator','clear']]
  },
  featurepose:{
    'rigging-specialist':['Protect the planted side.',
      ['feature-animation-director','want','weight']],
    'animator':['Carry the support through the transfer.',
      ['feature-animation-director','weight','settle'],['rigging-specialist','limits']],
    'facial-animator':['Time the eyes against the body.',
      ['feature-animation-director','want'],['animator','poses','spacing']],
    'cinematographer':['Watch for an obscured turn.',
      ['feature-animation-director','settle'],['animator','poses'],['facial-animator','gaze']]
  },
  platefit:{
    'blender-camera-and-shots-specialist':['Check scale and parallax.',
      ['photoreal-integration-supervisor','plate','ground']],
    'lighting-artist':['Ground the object at the chosen lens.',
      ['photoreal-integration-supervisor','ground','match'],['blender-camera-and-shots-specialist','camera']],
    'compositor':['Match the sampled plate.',
      ['photoreal-integration-supervisor','match'],['blender-camera-and-shots-specialist','keys'],['lighting-artist','response']],
    'colorist':['Keep the black level and contrast consistent.',
      ['photoreal-integration-supervisor','match'],['lighting-artist','light'],['compositor','edge']]
  },
  futurekit:{
    'prop-artist':['Make the mechanism understandable.',
      ['futurist-designer','need','kit']],
    'texture-and-materials-artist':['Show wear from the owner’s hand.',
      ['futurist-designer','kit','break'],['prop-artist','fit']],
    'environment-artist':['Scale up the working form.',
      ['futurist-designer','kit'],['prop-artist','pivot'],['texture-and-materials-artist','variant']],
    'lighting-artist':['Keep the exception visible from a distance.',
      ['futurist-designer','break'],['texture-and-materials-artist','stack'],['environment-artist','masses']]
  },
  claytake:{
    'rigging-specialist':['Guard the widest practical pose.',
      ['stop-motion-animator','stage','increments']],
    'cinematographer':['Give the animator access to the puppet.',
      ['stop-motion-animator','stage','pickup'],['rigging-specialist','limits']],
    'lighting-artist':['Keep hands and supports from changing the light.',
      ['stop-motion-animator','stage'],['rigging-specialist','skeleton'],['cinematographer','composition']],
    'animation-checker':['Check the return after a pause.',
      ['stop-motion-animator','increments','pickup'],['lighting-artist','light']]
  },
  vstage:{
    'world-model-and-backdrop-specialist':['Maintain scale through the join.',
      ['virtual-production-supervisor','join','coverage']],
    'lighting-artist':['Protect foreground edges.',
      ['virtual-production-supervisor','join'],['world-model-and-backdrop-specialist','world','parallax']],
    'rendering-and-shader-specialist':['Compare motion and rest.',
      ['virtual-production-supervisor','coverage','sync'],['lighting-artist','budget']],
    'compositor':['Keep a fallback if tracking slips.',
      ['virtual-production-supervisor','join','sync'],['rendering-and-shader-specialist','render']]
  },
  spritegrid:{
    '2d-artist':['Protect the gesture at one pixel per cell unit.',
      ['pixel-artist','grid','cluster']],
    'gameplay-animator':['Align the pivot on every frame.',
      ['pixel-artist','grid','loop'],['2d-artist','construction']],
    'color-direction-specialist':['Check silhouettes at the action marker.',
      ['pixel-artist','cluster'],['2d-artist','scale'],['gameplay-animator','marker']],
    'rendering-and-shader-specialist':['Look for shimmer or inconsistent pixels.',
      ['pixel-artist','grid'],['gameplay-animator','resume'],['color-direction-specialist','read']]
  },
  lowmesh:{
    '3d-modeler':['Keep geometry on the outline.',
      ['low-poly-artist','outline','lod']],
    'texture-and-materials-artist':['Protect the intentional plane breaks.',
      ['low-poly-artist','planes'],['3d-modeler','build','surface']],
    'rendering-and-shader-specialist':['Look for changes to normals.',
      ['low-poly-artist','planes'],['3d-modeler','surface'],['texture-and-materials-artist','stack']],
    'asset-import-and-performance-specialist':['Confirm the distance switch after import.',
      ['low-poly-artist','lod'],['3d-modeler','delivery'],['rendering-and-shader-specialist','profile']]
  },
  paperjoint:{
    '2d-artist':['Cover the joints through the gesture.',
      ['paper-cutout-animator','parts','hinge']],
    'rigging-specialist':['Carry the underlap into the rig.',
      ['paper-cutout-animator','hinge'],['2d-artist','construction','layers']],
    'animator':['Time the front-to-back swap.',
      ['paper-cutout-animator','swap'],['rigging-specialist','skeleton','limits']],
    'compositor':['Inspect the extreme in motion.',
      ['paper-cutout-animator','swap'],['2d-artist','layers'],['animator','poses']]
  },
  titlemove:{
    'ui-ux-designer':['Keep the words clear of the interface.',
      ['motion-graphics-designer','copy','safe']],
    'color-direction-specialist':['Protect legibility during movement.',
      ['motion-graphics-designer','copy'],['ui-ux-designer','flow','states']],
    'compositor':['Check that the reading interval stays still.',
      ['motion-graphics-designer','window','safe'],['color-direction-specialist','read']],
    'film-delivery-specialist':['Check the final crop and copy.',
      ['motion-graphics-designer','copy','safe'],['compositor','delivery']]
  },
  sourcing:{
    'free-asset-scout':['Find a reusable asset that fits the intended silhouette.',
      ['concept-artist','frame','model']],
    'asset-rights-specialist':['Separate a promising source from evidence of allowed use.',
      ['free-asset-scout','search','rights']],
    'asset-librarian':['Record the asset identity beside its permission evidence.',
      ['free-asset-scout','fit'],['asset-rights-specialist','use','proof']],
    'asset-import-and-performance-specialist':['Estimate the cost of the exact asset and a lower-cost substitute.',
      ['asset-rights-specialist','fallback'],['asset-librarian','identity','inventory']]
  },
  model:{
    '3d-modeler':['Translate the reference silhouette into buildable forms.',
      ['concept-artist','frame','model']],
    'blender-build-specialist':['Choose a reversible build and an export the next tool accepts.',
      ['3d-modeler','build','delivery']],
    'texture-and-materials-artist':['Fit textures to the geometry and modifier stack.',
      ['3d-modeler','surface'],['blender-build-specialist','stack']],
    'asset-import-and-performance-specialist':['Check the exported model and its maps in the target runtime.',
      ['3d-modeler','delivery'],['blender-build-specialist','export'],['texture-and-materials-artist','mapping']]
  },
  staging:{
    'animation-layout-artist':['Keep screen direction clear as the actors change poses.',
      ['blender-camera-and-shots-specialist','marks','axis']],
    'lighting-artist':['Separate the actors at the most important moment.',
      ['blender-camera-and-shots-specialist','gap'],['animation-layout-artist','beat']],
    'colorist':['Preserve the important detail under the chosen light.',
      ['lighting-artist','light','detail']],
    'compositor':['Control edges and texture without losing the chosen finish.',
      ['lighting-artist','light'],['colorist','finish','mix']],
    'animator':['Let the gesture read at the intended cadence.',
      ['animation-layout-artist','beat'],['lighting-artist','detail'],['compositor','cue']]
  },
  coverage:{
    'animation-layout-artist':['Place the camera to reveal the subject at the requested scale.',
      ['film-director','view','size']],
    'cinematographer':['Choose a lens and move that preserve the intended point of view.',
      ['film-director','intent'],['animation-layout-artist','height','yaw']],
    'lighting-artist':['Keep the intended subject visible throughout the move.',
      ['film-director','intent'],['cinematographer','move','path']],
    'editor':['Hold the shot until the viewer can register the change.',
      ['film-director','intent'],['cinematographer','path'],['lighting-artist','focus']]
  },
  facekey:{
    'character-development-specialist':['Let the eyes give away part of this thought.',
      ['animation-supervisor','intent','blink']],
    'facial-animator':['Keep the feeling readable as the eyes shift.',
      ['character-development-specialist','motive','gaze','eyesUp']],
    'lip-sync-implementation-specialist':['Choose how much of this expression reaches the mouth.',
      ['animation-supervisor','intent'],['character-development-specialist','motive'],['facial-animator','read']]
  },
  posecrew:{
    'movement-director':['Support this thought through posture.',
      ['animation-supervisor','intent','blink']],
    'facial-animator':['Keep this thought and tilt readable at close range.',
      ['animation-supervisor','intent','blink'],['movement-director','tilt']],
    'animator':['Honor the side of each contact through the turn.',
      ['animation-supervisor','intent'],['movement-director','twist'],['facial-animator','turn']],
    'rigging-specialist':['Keep both elbows clear of the body through this gesture.',
      ['animator','left','right','gesture']]
  },
  finishcel:{
    'animation-cleanup-artist':['Clean the contour without moving the contact.',
      ['inbetween-artist','arc','contact']],
    'ink-and-paint-artist':['Carry the cleaned shape through both grounds.',
      ['animation-cleanup-artist','shape','edge','gap']],
    '2d-effects-animator':['Leave the held contact and color boundary legible through the effect.',
      ['inbetween-artist','contact','spacing'],['ink-and-paint-artist','contain']],
    'animation-checker':['Identify one exact exposure or event to compare before calling a retake.',
      ['inbetween-artist','contact'],['ink-and-paint-artist','read'],['2d-effects-animator','clear']]
  },
  framecamera:{
    cinematographer:['Choose how tightly to frame the action.',
      ['film-director','intent','cut']],
    'blender-camera-and-shots-specialist':['Use the new lens and distance to plan both axes.',
      ['film-director','intent'],['cinematographer','lens','z']],
    compositor:['Keep the chosen detail clear at the end of this movement.',
      ['film-director','intent'],['cinematographer','z'],['blender-camera-and-shots-specialist','path']]
  },
  multiplane:{
    'background-painter':['Match the layout and protect the performer’s action area.',
      ['animation-layout-artist','layout','depth']],
    'cinematographer':['Use a move that the painted margins can cover.',
      ['animation-layout-artist','limits'],['background-painter','planes','margin']],
    'compositor':['Check the silhouette and depth at both extremes of the camera move.',
      ['background-painter','quiet'],['cinematographer','move','match']],
    'playable-film-assembly-specialist':['Use the same framing and control state on play and skip.',
      ['cinematographer','move'],['compositor','edge','delivery']]
  },
  acting:{
    'movement-director':['Show the intention through a change in weight. Keep the protected pose.',
      ['animation-supervisor','want','anchor']],
    'motion-capture-specialist':['Keep contact and weight distinct. Offer keys when no take is available.',
      ['movement-director','release','support','lead']],
    'facial-animator':['Make the eyes and body describe the same thought.',
      ['animation-supervisor','want','anchor'],['movement-director','lead']],
    'gameplay-animator':['Connect the return pose with the first accepted input.',
      ['movement-director','release'],['motion-capture-specialist','drift'],['facial-animator','distance']]
  },
  creaturemotion:{
    'creature-animator':['Make the protected moment readable in the motion of this body.',
      ['animation-supervisor','want','anchor']],
    'rigging-specialist':['Build support for this movement first.',
      ['creature-animator','balance','gait','signal']],
    'foley-artist':['Place the sound at contact. Protect the warning and recovery.',
      ['creature-animator','gait','signal'],['rigging-specialist','limits']],
    'gameplay-animator':['Carry the warning through contact or cancellation. Match the audio cue.',
      ['creature-animator','signal'],['rigging-specialist','limits'],['foley-artist','contact']]
  },
  animate:{
    'character-modeler':['Give the character a readable silhouette for this performance.',
      ['film-director','expression','beat']],
    'rigging-specialist':['Work within the proportions and costume when placing contacts.',
      ['film-director','beat'],['character-modeler','body','suit']],
    'animator':['Time the acting choice to the reach and weight of the rig.',
      ['film-director','expression'],['rigging-specialist','power','travel']],
    'lighting-artist':['Separate the figure from the set during the fastest movement.',
      ['character-modeler','suit'],['animator','motion','tempo']]
  },
  drape:{
    'cloth-and-deformation-specialist':['Match fabric weight and clearance to the attachment.',
      ['fashion-and-costume-designer','cut','anchor']],
    'wind-systems-specialist':['Choose an airflow that reveals the material’s response.',
      ['fashion-and-costume-designer','cut'],['cloth-and-deformation-specialist','weight','bend']],
    'rigging-specialist':['Allow space for the garment throughout the rig’s travel.',
      ['fashion-and-costume-designer','anchor'],['cloth-and-deformation-specialist','clearance'],['wind-systems-specialist','wind']],
    'animator':['Find a movement that shows weight and wind together.',
      ['cloth-and-deformation-specialist','weight'],['wind-systems-specialist','wind'],['rigging-specialist','travel']]
  },
  designsheet:{
    'character-designer':['Carry the design rule into the silhouette and make the exception visible.',
      ['production-designer','motif','exception','scale']],
    'environment-artist':['Keep the route in scale and frame the figure against the set.',
      ['production-designer','motif','scale'],['character-designer','outline']],
    'prop-artist':['Fit the prop to the action and its resting place.',
      ['production-designer','scale'],['character-designer','pose'],['environment-artist','path']],
    'look-development-artist':['Protect the figure, landmark and prop state through the light change.',
      ['character-designer','outline'],['environment-artist','masses'],['prop-artist','states']]
  },
  lookdev:{
    'color-direction-specialist':['Anchor the focal color in the chosen world.',
      ['styling-specialist','primary','world','shape']],
    'color-gradients-specialist':['Protect the accent through the value ramp.',
      ['styling-specialist','primary'],['color-direction-specialist','ramp','accent']],
    colorist:['Balance the light against the chosen colors and shading.',
      ['color-direction-specialist','ramp','warmth'],['color-gradients-specialist','bands']],
    'input-and-readability-specialist':['Preserve edges through the brightest part of the shot.',
      ['styling-specialist','shape'],['color-gradients-specialist','mapping'],['colorist','detail']]
  },
  grade:{
    'color-direction-specialist':['Set a palette that respects the intended look and its limits.',
      ['styling-specialist','language','avoid']],
    'color-gradients-specialist':['Place gradient stops around the planned color change.',
      ['color-direction-specialist','palette','shift']],
    'colorist':['Match tones while keeping surface detail intact.',
      ['styling-specialist','surface'],['color-direction-specialist','palette'],['color-gradients-specialist','mapping']],
    'input-and-readability-specialist':['Check cues at their smallest size in the proposed grade.',
      ['color-direction-specialist','read'],['color-gradients-specialist','risk'],['colorist','look']]
  },
  sprites:{
    'concept-artist':['Give the motive a shape.',['character-development-specialist','want','feeling']],
    'color-gradients-specialist':['Make the silhouette easy to spot.',['concept-artist','character','read']],
    'cel-animator':['Let the character act while waiting.',
      ['character-development-specialist','want','feeling'],['concept-artist','character']],
    'sidescroller-specialist':['Carry the waiting pose into the stride.',
      ['cel-animator','gesture','beat'],['concept-artist','read']],
    'playability-specialist':['Distinguish the fall from the rise against the chosen background.',
      ['sidescroller-specialist','takeoff','rhythm'],['color-gradients-specialist','contrast']]
  },
  duet:{
    'casting-director':['Cast the instigator first, then the receiver.',['film-director','change','possession']],
    'color-gradients-specialist':['Check both silhouettes and the object.',
      ['casting-director','first','second'],['film-director','prop']],
    'cel-animator':['Time the first performance around the planned turn.',
      ['film-director','change','turn'],['casting-director','first']],
    animator:['Time the partner’s reaction against the first gestures.',
      ['cel-animator','timing'],['film-director','turn','change']],
    editor:['Cut to a face when the reaction can be read.',
      ['cel-animator','timing'],['animator','reaction','delay']]
  },
  cel:{
    '2d-artist':['Separate the moving layers inside the planned frame.',
      ['animation-layout-artist','layout','limits']],
    'cel-animator':['Draw keys that hold their volume across the layers.',
      ['animation-layout-artist','depth'],['2d-artist','construction','layers']],
    'compositor':['Check compositing edges on the intended exposures.',
      ['2d-artist','layers'],['cel-animator','timing','cleanup']],
    'editor':['Choose the exact frame where the pose has read long enough.',
      ['animation-layout-artist','layout'],['cel-animator','timing'],['compositor','delivery']]
  },
  portrait:{
    'rigging-specialist':['Set expression limits around the face’s actual shape.',
      ['character-modeler','forms','deform']],
    'cinematographer':['Frame the expression without asking for an impossible pose.',
      ['character-modeler','forms'],['rigging-specialist','limits']],
    'lighting-artist':['Keep the expression clear at both ends of the move.',
      ['rigging-specialist','limits'],['cinematographer','composition','move']],
    'colorist':['Match skin and material response through the change of angle.',
      ['character-modeler','variant'],['cinematographer','match'],['lighting-artist','response']]
  },
  direction:{
    'concept-artist':['Show two genuinely different readings of the idea.',
      ['dreamer','premise','second']],
    'color-direction-specialist':['Use value and hue to distinguish the alternatives.',
      ['concept-artist','frame','variant']],
    'overall-design-specialist':['Pick the principle a first art test must prove.',
      ['dreamer','proof'],['concept-artist','variant'],['color-direction-specialist','read']]
  },
  draw:{
    'animator':['Keep volume and layer order clear from pose to pose.',
      ['2d-artist','construction','layers']],
    'vfx-artist':['Fit the effect around the action instead of covering it.',
      ['2d-artist','scale'],['animator','poses','spacing']],
    'continuity-editor':['Compare the drawing before and after the effect.',
      ['2d-artist','layers'],['animator','poses'],['vfx-artist','event']]
  },
  creature:{
    'rigging-specialist':['Place joints that survive the intended export.',
      ['3d-modeler','build','delivery']],
    'animator':['Find a readable action inside the available joint limits.',
      ['rigging-specialist','skeleton','limits']],
    'cloth-and-deformation-specialist':['Check deformation where the surface folds at extreme poses.',
      ['3d-modeler','surface'],['rigging-specialist','limits'],['animator','poses']],
    'lighting-artist':['Expose the silhouette and the most difficult contact point.',
      ['3d-modeler','surface'],['animator','poses'],['cloth-and-deformation-specialist','collision']]
  },
  miniature:{
    'blender-build-specialist':['Build the small-scale surface cues into the model.',
      ['styling-specialist','language','surface']],
    'animator':['Choose deliberate pose spacing the build can support.',
      ['styling-specialist','language'],['blender-build-specialist','stack']],
    'blender-camera-and-shots-specialist':['Give the move enough clearance to show the handmade action.',
      ['blender-build-specialist','build'],['animator','poses','timing']]
  },
  pixel:{
    'level-designer':['Fit routes and landmarks to the pixel grid.',
      ['2d-artist','scale','construction']],
    'gameplay-systems-engineer':['Tie the moving layers and checkpoints to game state.',
      ['2d-artist','layers'],['level-designer','route','checkpoint']],
    'input-and-readability-specialist':['Check at native size that each event has a distinct cue.',
      ['2d-artist','scale'],['level-designer','read'],['gameplay-systems-engineer','events']]
  },
  realism:{
    'texture-and-materials-artist':['Choose materials at the right scale for the visible area.',
      ['world-model-and-backdrop-specialist','world','extent']],
    'lighting-artist':['Show the intended time of day through surface response.',
      ['world-model-and-backdrop-specialist','world'],['texture-and-materials-artist','stack']],
    'blender-camera-and-shots-specialist':['Move far enough to reveal flat surfaces or sliding detail.',
      ['world-model-and-backdrop-specialist','parallax'],['texture-and-materials-artist','mapping'],['lighting-artist','light']],
    'rendering-and-shader-specialist':['Profile the demanding view before reducing detail.',
      ['texture-and-materials-artist','variant'],['lighting-artist','budget'],['blender-camera-and-shots-specialist','keys']]
  },
  wardrobe:{
    'casting-director':['Cast a performance that shows the motive before a line is spoken.',
      ['character-development-specialist','drive','gesture','gaze']],
    'fashion-and-costume-designer':['Design clothing that supports the gesture and speed of movement.',
      ['character-development-specialist','gesture'],['casting-director','brief','pace']],
    'makeup-designer':['Keep the face readable next to the wardrobe in the chosen light.',
      ['casting-director','expression'],['fashion-and-costume-designer','fabric','trim']]
  },
  flyover:{
    'storyboard-artist':['Stage the chosen place so the intended discovery reads.',
      ['film-director','subject','beat']],
    'cinematographer':['Set the lens to preserve staging as the shot changes.',
      ['film-director','beat'],['storyboard-artist','height','edge']],
    'blender-camera-and-shots-specialist':['Move around the chosen stop without losing the framing.',
      ['film-director','subject'],['storyboard-artist','height'],['cinematographer','lens']],
    'editor':['Cut on a visible change and describe how control or action continues.',
      ['film-director','beat'],['blender-camera-and-shots-specialist','travel','speed']]
  },
  habitat:{
    'weather-systems-specialist':['Light the chosen landform and keep its silhouettes legible.',
      ['terrain-generation-specialist','landform','relief']],
    'wind-systems-specialist':['Choose a wind that works with the exposure and terrain.',
      ['terrain-generation-specialist','footing'],['weather-systems-specialist','weather']],
    'water-simulation-specialist':['Coordinate the waterline and swell with the ground and gusts.',
      ['terrain-generation-specialist','relief'],['weather-systems-specialist','weather'],
      ['wind-systems-specialist','wind']],
    'foliage-physics-specialist':['Protect the sight line at the shoreline as the wind changes.',
      ['terrain-generation-specialist','footing'],['wind-systems-specialist','movement'],['water-simulation-specialist','tide']]
  },
  world:{
    'weather-systems-specialist':['Choose a weather change visible across the terrain.',
      ['terrain-generation-specialist','terrain','tiles']],
    'wind-systems-specialist':['Give the weather a coherent direction and speed.',
      ['terrain-generation-specialist','terrain'],['weather-systems-specialist','forecast']],
    'water-simulation-specialist':['Match surface motion to the shore, rain and wind.',
      ['terrain-generation-specialist','terrain'],['weather-systems-specialist','response'],['wind-systems-specialist','field']],
    'foliage-physics-specialist':['Make vegetation respond to the same wind and water.',
      ['terrain-generation-specialist','detail'],['wind-systems-specialist','field'],['water-simulation-specialist','forces']]
  },
  city:{
    'city-generation-specialist':['Separate observed structures from inferred rooms and streets.',
      ['geospatial-mapping-specialist','extent','sources','accuracy']],
    'world-model-and-backdrop-specialist':['Distinguish distant scenery from rooms the player can enter.',
      ['geospatial-mapping-specialist','accuracy'],['city-generation-specialist','block','interior']],
    'physics-engineer':['Test contact at doors and boundaries as geometry loads.',
      ['city-generation-specialist','interior','stream'],['world-model-and-backdrop-specialist','extent']],
    'map-designer':['Plan a walk from a visible landmark through a usable entrance.',
      ['city-generation-specialist','block'],['world-model-and-backdrop-specialist','world'],['physics-engineer','failure']]
  },
  engine:{
    'texture-and-materials-artist':['Build a material stack that fits the rendering target.',
      ['rendering-and-shader-specialist','shading','render']],
    'asset-import-and-performance-specialist':['Plan the import with a measurable lower-cost alternative.',
      ['rendering-and-shader-specialist','profile'],['texture-and-materials-artist','mapping','variant']],
    'performance-qa-specialist':['Repeat the same camera path under both budgets.',
      ['rendering-and-shader-specialist','profile'],['asset-import-and-performance-specialist','cost','fallback']]
  }
};
