// Only for the full craft assignments. One-field revisions carry their own scope.
export const designCues=Object.freeze({
  'craft-production-designer':'Repeat a simple shape across three scales. Break it with one contrasting shape that guides attention to the action. Compare sizes using body parts.',
  'craft-character-designer':'Choose a distinct outline at rest. In turn, keep one identifying feature on the same anatomical side from front to back. In pose, show the requested action.',
  'craft-environment-artist':'Locate a landmark from both approaches. Use the design rule and preserve a clear background around the action. Name one prop to move out of the way.',
  'craft-prop-artist':'Specify the contact, pivot and a visible change. Keep start, movement and end in order. Say which state persists after release. Honor the stated final action.',
  'craft-look-development-artist':'Compare the named surfaces under two lights with fixed settings. Keep the shapes readable. For fallback, identify a cheaper treatment and state what it must preserve.'
});

export const art={
  'production-designer':[
    ['motif','World rule','Describe one recurring shape at the scale of a building, a person and an object.'],
    ['exception','Story exception','Locate one deliberate break in that rule and explain who or what should draw the eye.'],
    ['scale','Shared measure','Set one human-scale reference that relates the cast, a handled object and a landmark.']
  ],
  'character-designer':[
    ['outline','Silhouette','Choose a distinctive large shape and a gap that keeps an action clear in a small rear view.'],
    ['turn','Turnaround','Locate shared landmarks across front, profile and back. Specify the body side of any asymmetry.'],
    ['pose','Acting test','Describe a revealing gesture and how to preserve its meaning from close-up to player view.']
  ],
  'environment-artist':[
    ['masses','Set and sightline','Stage entry, focal landmark and destination for the shot and the reverse player approach.'],
    ['kit','Scenery kit','Choose reusable pieces, a repeat breaker and wear that tells a local story.'],
    ['path','Open route','Reserve a clear interaction space and identify a likely camera or navigation obstruction.']
  ],
  'prop-artist':[
    ['fit','Grip and scale','Relate the prop to a hand and its resting place. Give the contact patch and clearance.'],
    ['pivot','Moving parts','Set the pivot, parent and release order for a moving part. Identify the likely collision.'],
    ['states','Readable states','Distinguish start, use and end in silhouette. State which version returns to play and how to reset.']
  ],
  'concept-artist':[
    ['frame','Concept frame','Describe one original image with a dominant shape, a secondary read and evidence of the subject’s story.'],
    ['variant','Design variant','Change silhouette, materials or proportion while preserving one identifiable feature. Specify the different impression.'],
    ['model','Construction note','Identify a view, scale reference or hidden attachment the modeler needs before building.']
  ],
  'asset-librarian':[
    ['inventory','Asset inventory','List the minimum assets for this assignment with their intended uses, dependencies and missing versions.'],
    ['identity','Version rule','Give one stable descriptive name and specify how to distinguish a master from an engine or editorial derivative.'],
    ['reuse','Reuse check','Explain which item may already serve multiple uses and what to verify before copying it.']
  ],
  'free-asset-scout':[
    ['search','Search plan','Provide targeted search terms and a relevant source category for one missing asset. Treat unsourced candidates as leads.'],
    ['fit','Fit criteria','Specify the required format, scale, appearance or sound characteristics and a quick way to compare candidates.'],
    ['rights','Permission check','Identify the original creator, license evidence and attribution to obtain. Price alone cannot establish rights.']
  ],
  'asset-rights-specialist':[
    ['use','Intended use','Map each supplied source to the actual use, including changes, in-app display, redistribution or promotional use.'],
    ['proof','Evidence needed','Separate supplied permission from missing terms, releases, credit language and restrictions. Leave uncertain rights open.'],
    ['fallback','Replacement option','Offer an original, removable placeholder if a needed permission cannot be confirmed.']
  ],
  '2d-artist':[
    ['construction','Drawing instructions','Set the pose, major shapes, overlap and landmark proportions for a clean drawing.'],
    ['layers','Layer separation','Separate line, paint and static background. Describe what must stay registered as the subject moves.'],
    ['scale','Smallest useful view','Name the detail to exaggerate or remove when the drawing is seen at its smallest target size.']
  ],
  'icon-artist':[
    ['glyph','Icon construction','Describe a distinct original glyph using a simple grid, a clear silhouette and intentional negative space.'],
    ['states','Button states','Define normal, selected and disabled variations that survive loss of color. Include an accessible name.'],
    ['export','Transparent export','Give the intended PNG sizes and padding plus a light and dark edge check for halos.']
  ],
  '3d-modeler':[
    ['build','Model breakdown','Break the object into editable forms in consistent units. State origin, local axes and the detail visible at the intended distance.'],
    ['surface','Topology and UVs','Describe where loops, seams or separate material regions matter most to movement and appearance.'],
    ['delivery','Runtime delivery','Identify the export representation, simplified collision or distance version and a scale check at import.']
  ],
  'voxel-specialist':[
    ['grid','Voxel rules','Define scale, cell types and an adjacency rule. Show a tiny example that makes the intended style or play clear.'],
    ['chunks','Chunk boundary','State which cells become dirty on a boundary edit and how the neighbor mesh and collision update.'],
    ['memory','Storage cost','Propose what to store per edited cell and how to reconstruct unedited terrain consistently.']
  ],
  'texture-and-materials-artist':[
    ['stack','Material recipe','Describe base color, roughness, normal detail and any other response required under the chosen lighting.'],
    ['mapping','Texture mapping','Set a reference scale, tiling or seams and which channels represent color versus numerical data.'],
    ['variant','Variation','Give a non-repeating variation or lower-cost substitute while preserving the most visible material cue.']
  ],
  'color-gradients-specialist':[
    ['stops','Gradient stops','Specify color values and positions from 0 to 100 percent for a usable ramp. Say what it represents.'],
    ['mapping','Application','Define the axis or signal driving the gradient, its interpolation and behavior outside the range.'],
    ['risk','Display risk','Name a likely banding or legibility problem and an alternate cue for important thresholds.']
  ],
  'makeup-designer':[
    ['look','Makeup design','Describe the original character’s appearance through color, shape, surface and one story-bearing detail.'],
    ['light','Under the lights','Describe the same look in a close portrait and under the scene lighting. Preserve identity at both distances.'],
    ['continuity','Continuity marks','Name two landmarks and a state change to track across takes or character variants.']
  ],
  'fashion-and-costume-designer':[
    ['costume','Costume breakdown','Dress the character for their activity, environment and history. Give a silhouette, layered materials and one signature detail.'],
    ['motion','Fit and movement','Identify attachment points, stretch or drape and one pose where cloth might intersect the body.'],
    ['continuity','Wardrobe states','Specify how the garment changes with action or time and what must match between shots or player states.']
  ],
  'animation-layout-artist':[
    ['layout','Staging diagram','Place the horizon, action line and subject within the intended frame using relative positions.'],
    ['depth','Planes and parallax','Describe the foreground occlusion, playing area and distant layer with a direction of travel for each.'],
    ['limits','Framing limits','Name the most extreme pose or camera position and the margin needed to keep it readable.']
  ],
  'character-modeler':[
    ['forms','Character volumes','Describe front, profile and three-quarter volumes with landmark ratios and a recognizable silhouette.'],
    ['deform','Deformation plan','Name the facial or body joints requiring deliberate edge flow and an expression or stretch that exposes failure.'],
    ['variant','Variant boundary','Identify shared geometry, swappable elements and one seam to preserve across the cast.']
  ]
};

export const technical={
  'look-development-artist':[
    ['reference','Reference setup','Fix the camera and display treatment. Specify a neutral witness, broad light and grazing light for the comparison.'],
    ['response','Surface response','Choose one property to vary. Describe what would point to the lighting instead of the material.'],
    ['fallback','Player view','Keep one important surface cue in the lower-cost treatment and describe a comparison that reveals its loss.']
  ],
  'vfx-artist':[
    ['event','Effect cue','Describe the event, buildup, visual peak and decay. Keep the gameplay or story information readable.'],
    ['layers','Effect layers','Separate geometry, particles, light and sound triggers. Say which continues when the emitter stops.'],
    ['fallback','Reduced effects','Preserve timing and direction while reducing flashes, overdraw and motion for a lighter version.']
  ],
  'lighting-artist':[
    ['light','Lighting setup','Place a motivated key source, fill and separation light relative to the subject. State the intended contrast.'],
    ['response','Light response','Describe what happens to skin, cloth or terrain as the subject moves between two zones.'],
    ['budget','Practical compromise','Identify one light or shadow to simplify and the cue that must survive.']
  ],
  'rendering-and-shader-specialist':[
    ['shading','Shading model','Describe the inputs, coordinate space and response of one material or pass. Include the intended appearance under light.'],
    ['render','Pass order','Place this effect relative to depth, transparency and color conversion where applicable. Identify a likely artifact.'],
    ['profile','Performance measure','Choose a GPU measurement and a lower-cost path to compare on the target device. No invented timings.']
  ],
  'rigging-specialist':[
    ['skeleton','Rig hierarchy','Define root, primary chain, control relationships and rest pose. State scale and orientation.'],
    ['limits','Deformation controls','Give the joint or shape constraint that preserves a critical pose and the area needing weight checks.'],
    ['transfer','Transfer test','Choose a contact or extreme expression that reveals mismatched axes, drift or lost volume.']
  ],
  animator:[
    ['poses','Acting keys','Mark the starting weight, anticipation, committed action and settle. Name a stable contact landmark.'],
    ['spacing','Spacing and timing','Specify a clock, held moments, fastest spacing and a delayed secondary action.'],
    ['blend','Transition','Describe how the performance enters and leaves a cut, loop, physics state or player-controlled movement.']
  ],
  'blender-build-specialist':[
    ['build','Blender build plan','Specify units, editable objects, key dimensions, transforms and a non-destructive construction order.'],
    ['stack','Modifier order','Explain a geometry or material dependency and which operation must remain editable until review.'],
    ['export','Delivery check','Identify originals to keep and the applied transforms, normals or named objects to verify in a separate export.']
  ],
  'world-model-and-backdrop-specialist':[
    ['world','Backdrop direction','Describe a horizon, depth layers, landmark and consistent light behind the action.'],
    ['parallax','Motion envelope','Define the allowed camera travel and where a flat plate needs geometry, parallax or a second view.'],
    ['extent','Unknown space','Mark unseen sides or interiors as missing or proposed. Give a transition that hides an unsupported view.']
  ],
  'asset-import-and-performance-specialist':[
    ['manifest','Import manifest','Set units, pivot, texture roles, export representation and first target scene or device.'],
    ['cost','Budget check','Identify a specific source of geometry, texture, draw or memory cost and the measurement needed.'],
    ['fallback','Fallback asset','Describe an interchangeable lighter variant and which socket, animation or collision must stay compatible.']
  ],
  'cel-animator':[
    ['keys','Key drawings','Define a contact, passing pose and extreme through visible silhouette changes. Name one stationary landmark.'],
    ['timing','Exposure sheet','List the frame rate, named drawings and frame holds in order. Keep the supplied timing limits.'],
    ['cleanup','Cleanup rule','Describe the registration, line weight and color boundary to preserve in the in-betweens.']
  ]
};

export const environment={
  'cloth-and-deformation-specialist':[
    ['garment','Garment response','Specify the moving fabric regions, anchors, grain or stretch direction and the motion that reveals its weight.'],
    ['collision','Contact handling','Describe the collider and a recovery for intersections during rapid motion or a pose change.'],
    ['fallback','Lower-cost version','Name the folds that can be baked or driven by a rig and the motion to preserve in simulation.']
  ],
  'water-simulation-specialist':[
    ['surface','Water motion','Describe the large wave, near-surface detail, shore response and a scale cue tied to the scene.'],
    ['forces','Interaction','Separate the physical height and buoyancy used by gameplay from shading, foam and wake effects.'],
    ['tier','Distance behavior','Choose a simulation area and a distant approximation. Keep the boundary and visible waterline consistent.']
  ],
  'weather-systems-specialist':[
    ['forecast','Weather sequence','Specify an initial condition, trigger, transition and recovery in a common clock.'],
    ['response','World response','Coordinate sky, surface wetness, visibility, sound and gameplay changes through one authoritative signal.'],
    ['access','Visibility floor','Protect a navigation or safety cue during the worst condition, including reduced flash and effects.']
  ],
  'wind-systems-specialist':[
    ['field','Wind field','Set the direction convention, speed units, gust timing and a visible reference object at a known scale.'],
    ['coupling','Shared motion','Show how cloth, leaves, water and particles sample the same gust with different response and delay.'],
    ['repeat','Repeatability','Specify which seed or time must match for a repeated shot or multiplayer check.']
  ],
  'foliage-physics-specialist':[
    ['plant','Plant movement','Separate root, stem, branches and leaves. Describe bending and recovery at the intended scale.'],
    ['contact','Contact response','Connect wind and nearby character motion without double displacement or changing the collision unexpectedly.'],
    ['distance','Distance tiers','Show where full response becomes a shader approximation and how to hide a jump in motion.']
  ],
  'geospatial-mapping-specialist':[
    ['extent','Location and scale','Define the area, origin, coordinate system and a ground measurement to verify. Leave absent measurements unknown.'],
    ['sources','Permitted sources','Separate visual references from data authorized for geometry, textures and distribution. List the evidence still needed.'],
    ['accuracy','Accuracy boundary','Identify missing interiors, occluded areas or uncertain elevations. Label inferred detail as a reconstruction.']
  ],
  'terrain-generation-specialist':[
    ['terrain','Elevation recipe','Specify horizontal units, elevation range, data source or procedural rule, and a landmark for scale.'],
    ['tiles','Tile seams','Define tile boundaries, shared edge samples and the relationship between render mesh, navigation and collision.'],
    ['detail','Local detail','Name a close-range surface treatment that preserves drainage, roads and the original height data.']
  ],
  'city-generation-specialist':[
    ['block','City block','Describe streets, footprints, setbacks, roof forms and a traversable route tied to a recognizable landmark.'],
    ['interior','Interior transition','Give a door-to-room scale check, accessible path and an explicit boundary between surveyed and invented space.'],
    ['stream','Streaming plan','Stage distant, exterior and interior representations without losing collision or live occupants at a handoff.']
  ]
};
