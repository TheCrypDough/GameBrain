import {trailerPasses} from '../../workspace/trailer-cards.mjs';
import {connected} from './connected.mjs';

export const studio={
  soundpost:{
    'dialogue-editor':['Preserve the words that carry the scene and the gap before the key sound.',
      ['supervising-sound-editor','spot','speech']],
    'adr-supervisor':['Keep the original when possible. Protect the same lead-in if a replacement is needed.',
      ['dialogue-editor','join','repair'],['supervising-sound-editor','speech']],
    'foley-artist':['Let the action read around the voice. Leave the protected gap intact.',
      ['supervising-sound-editor','spot','speech'],['adr-supervisor','sync']],
    'spatial-audio-designer':['Keep the contact in the same place through the cut and player turn.',
      ['foley-artist','contact','prop','alternate']],
    'audio-mixer':['Protect the original voice while the listener moves away from the source.',
      ['dialogue-editor','tone'],['spatial-audio-designer','path'],['supervising-sound-editor','speech']]
  },
  sound:{
    'voice-specialist':['Give the voice a playable intention and an alternative read.',
      ['dialogue-performance-director','objective','takes']],
    'lip-sync-timing-specialist':['Locate the mouth cues in the proposed performance.',
      ['dialogue-performance-director','cue'],['voice-specialist','line','read']],
    'sound-effects-designer':['Give the effect its own moment outside the crucial words.',
      ['dialogue-performance-director','cue'],['lip-sync-timing-specialist','timing']],
    'audio-mixer':['Keep speech clear when the effect enters.',
      ['voice-specialist','read'],['lip-sync-timing-specialist','timing'],['sound-effects-designer','space']]
  },
  scouting:{
    'world-model-and-backdrop-specialist':['Choose a view at this stop and avoid the named risk.',
      ['geospatial-mapping-specialist','point','risk']],
    'lighting-artist':['Place the actor light against the proposed background.',
      ['geospatial-mapping-specialist','point'],['world-model-and-backdrop-specialist','bearing','behind']],
    'animation-layout-artist':['Keep the gesture distinct against the chosen view and light.',
      ['world-model-and-backdrop-specialist','edge'],['lighting-artist','light','read']],
    cinematographer:['Decide how the lens separates the action from this setting.',
      ['world-model-and-backdrop-specialist','behind'],['animation-layout-artist','size','shape']],
    'blender-camera-and-shots-specialist':['Move without losing the subject against this background.',
      ['world-model-and-backdrop-specialist','bearing'],['animation-layout-artist','shape'],['cinematographer','lens']]
  },
  soundscape:{
    'editor':['Pick a frame that makes the sound cause or anticipate the cut.',
      ['sound-effects-designer','noise']],
    'immersiveness-specialist':['Choose how long the sound should belong to this space.',
      ['sound-effects-designer','noise'],['editor','spot']],
    'score-composer':['Leave room around the cue and its decay.',
      ['editor','spot'],['immersiveness-specialist','stay']],
    'audio-mixer':['Keep the cue clear while protecting dialogue.',
      ['sound-effects-designer','noise'],['immersiveness-specialist','space'],['score-composer','gap']]
  },
  dubbing:{
    'voice-specialist':['Balance the voices where their lines overlap.',
      ['dialogue-performance-director','onsetA','onsetB']],
    'lip-sync-timing-specialist':['Find mouth cues for both speakers against the recorded starts.',
      ['dialogue-performance-director','onsetA','onsetB'],['voice-specialist','booth']],
    'lip-sync-implementation-specialist':['Apply separate leads and closures to the two faces.',
      ['lip-sync-timing-specialist','leadA','leadB','closure']],
    'audio-mixer':['Check the final balance while watching both speakers.',
      ['voice-specialist','levelA','levelB'],['lip-sync-implementation-specialist','correction']]
  },
  sync:{
    'voice-specialist':['Plan the read around the words and breathing room.',
      ['narrator','copy','pauses']],
    'lip-sync-timing-specialist':['Mark the sounds that need a clear mouth closure.',
      ['narrator','pauses'],['voice-specialist','read']],
    'lip-sync-implementation-specialist':['Blend poses without smearing the important consonants.',
      ['lip-sync-timing-specialist','timing','transition']],
    'animator':['Keep the face expressive as it follows the spoken cue.',
      ['voice-specialist','read'],['lip-sync-timing-specialist','cue'],['lip-sync-implementation-specialist','blend']]
  },
  score:{
    'score-composer':['Plan the dramatic cue and where it changes.',
      ['music-specialist','brief','layers']],
    'sound-effects-designer':['Reserve room for a distinct effect at the transition.',
      ['score-composer','cue','transition']],
    'audio-mixer':['Make the most important detail audible through the change.',
      ['music-specialist','layers'],['score-composer','transition'],['sound-effects-designer','space']]
  },
  teach:{
    'playability-specialist':['Check whether a newcomer can repeat the move after help fades.',
      ['onboarding-designer','lesson','fade']],
    'player-researcher':['Observe what people do before explaining the hint.',
      ['onboarding-designer','hint'],['playability-specialist','attempt']],
    'accessibility-qa-specialist':['Repeat the learning task with different access needs.',
      ['onboarding-designer','lesson'],['playability-specialist','observe'],['player-researcher','limits']]
  },
  research:{
    'documentation-researcher':['Find the primary documentation for the proposed tool.',
      ['tool-research-specialist','criteria','options']],
    'reddit-researcher':['Look for recurring community reports about a specific question.',
      ['tool-research-specialist','criteria'],['documentation-researcher','question']],
    'forum-researcher':['Compare independent reports under the same conditions.',
      ['documentation-researcher','question'],['reddit-researcher','signal']],
    'open-source-scout':['Check whether a maintained alternative fits the documented constraints.',
      ['tool-research-specialist','criteria'],['documentation-researcher','evidence'],['forum-researcher','condition']],
    'workarounds-and-fixes-specialist':['Separate a reversible workaround from a verified fix.',
      ['documentation-researcher','confirm'],['forum-researcher','condition'],['open-source-scout','trial']]
  },
  debug:{
    'workarounds-and-fixes-specialist':['Choose a reversible way to isolate the suspected cause.',
      ['debugging-specialist','repro','hypotheses']],
    'test-engineer':['Reproduce the problem before and after a fix and a rollback.',
      ['debugging-specialist','repro'],['workarounds-and-fixes-specialist','fix','undo']],
    'independent-evidence-reviewer':['Check what the proposed evidence can actually establish.',
      ['debugging-specialist','repro'],['test-engineer','steps','receipt']]
  },
  automate:{
    'editor-automation-specialist':['Restrict the edit to a documented operation.',
      ['documentation-researcher','question','evidence']],
    'asset-librarian':['Identify assets the edit can touch and how to recover them.',
      ['editor-automation-specialist','operation','restore']],
    'test-engineer':['Test a failed edit on a known asset and check restoration.',
      ['editor-automation-specialist','guard','restore'],['asset-librarian','identity']]
  },
  trailer:connected(trailerPasses,{
    'positioning-strategist':'Connect a likely viewer to a real detail on screen.',
    'store-copywriter':'Make a concrete opening the footage can support.',
    'social-media-specialist':'Ask a different question about the same visible action.',
    'trailer-and-shorts-producer':'Choose a fitting next action after the alternate opening.',
    'editor':'Frame the detail that proves both lines.'
  }),
  launch:{
    'launch-producer':['Schedule the smallest release that can test the idea.',
      ['growth-strategist','experiment','limit']],
    'social-media-specialist':['Write only what the available material can support.',
      ['growth-strategist','lever'],['launch-producer','materials','gate']],
    'creator-relations-specialist':['Invite a relevant creator to test the stated promise.',
      ['growth-strategist','experiment'],['social-media-specialist','promise']],
    'community-lead':['Prepare a welcome and response plan around the invitation.',
      ['launch-producer','calendar'],['social-media-specialist','promise'],['creator-relations-specialist','terms']],
    'campaign-analyst':['Choose a comparison that can change the launch decision.',
      ['growth-strategist','experiment'],['launch-producer','gate'],['community-lead','loop']]
  },
  printmark:{
    'cloth-and-deformation-specialist':['Find a textured patch on the selected panel.',
      ['fashion-and-costume-designer','mark','motif']],
    'texture-and-materials-artist':['Keep the design legible across the grain as it folds.',
      ['fashion-and-costume-designer','motif'],['cloth-and-deformation-specialist','seam','fold']],
    'vfx-artist':['Look for a drifting edge where the surface changes shape.',
      ['cloth-and-deformation-specialist','seam','patch'],['texture-and-materials-artist','grain']],
    'gameplay-designer':['Make the decision available as the mark comes into view.',
      ['fashion-and-costume-designer','intent'],['vfx-artist','edge','printSize']],
    'game-writer':['Keep the meaning of the mark and the action button consistent in both outcomes.',
      ['fashion-and-costume-designer','intent'],['gameplay-designer','action','chance']]
  },
  capturemove:{
    cinematographer:['Protect the leading limb and the change of pose in one fixed view.',
      ['movement-director','signal','turn']],
    'motion-capture-specialist':['Frame the briefest complete action and leave stillness before it starts.',
      ['movement-director','turn'],['cinematographer','edge']],
    'rigging-specialist':['Support the weight shift without losing the signal at the chosen rate.',
      ['movement-director','signal'],['motion-capture-specialist','sampleRate','startCue']],
    'gameplay-animator':['Keep the signal recognizable with the game actor’s own legs.',
      ['movement-director','signal','turn'],['rigging-specialist','contact']]
  },
  reframe:{
    compositor:['Select a patch on the subject the director wants us to notice.',
      ['film-director','subject','reveal']],
    cinematographer:['Choose a move that can protect the reveal even if the match drifts.',
      ['film-director','reveal'],['compositor','method','aim']],
    editor:['Leave enough time for the camera to find the subject before the cut.',
      ['film-director','reveal'],['cinematographer','camera','margin']],
    'trailer-and-shorts-producer':['Protect the intended shape and the cut cue on a smaller screen.',
      ['cinematographer','ratio','margin'],['editor','beat']]
  },
  clue:{
    compositor:['Define the patch around the actual detail a player should spot.',
      ['gameplay-designer','clue']],
    'game-writer':['Keep the cost of acting or waiting clear in both outcomes.',
      ['gameplay-designer','clue','change'],['compositor','aim']],
    'playability-specialist':['Leave time to read the prompt and act before the clue disappears.',
      ['game-writer','prompt'],['compositor','method','aim']],
    'accessibility-qa-specialist':['Check that the same moment works without precise pointer timing.',
      ['game-writer','prompt'],['playability-specialist','duration','window']]
  },
  cut:{
    'continuity-editor':['Track the relationships that must survive the edit.',
      ['editor','sequence','timing']],
    'vfx-artist':['Plan the effect around the cut without hiding a continuity error.',
      ['editor','timing'],['continuity-editor','mismatch']],
    'compositor':['Check the repair where the effect crosses the image edge.',
      ['continuity-editor','repair'],['vfx-artist','event','layers']],
    'audio-mixer':['Place the sound against the intended final picture timing.',
      ['editor','timing'],['vfx-artist','event'],['compositor','delivery']]
  },
  schedule:{
    'art-assets-lead':['List only the art needed for this milestone.',
      ['project-lead','milestone','boundary']],
    'technical-art-lead':['Identify the riskiest handoff and its fallback.',
      ['project-lead','blocker'],['art-assets-lead','hero','breakdown']],
    'production-coordinator':['Give each review a named owner and a receipt.',
      ['project-lead','milestone'],['art-assets-lead','review'],['technical-art-lead','handoffSpec']]
  },
  languages:{
    'localization-specialist':['Preserve the intent of the exchange across languages.',
      ['dialogue-specialist','exchange','subtext']],
    'menu-and-hud-specialist':['Fit longer terms while keeping the primary action visible.',
      ['localization-specialist','terms','fit']],
    'accessibility-specialist':['Check that people can still find and use the same action.',
      ['localization-specialist','adaptation'],['menu-and-hud-specialist','controls','priority']]
  },
  interface:{
    'icon-artist':['Make the icon distinguish states in the actual interaction.',
      ['ui-ux-designer','flow','states']],
    'menu-and-hud-specialist':['Place feedback where the user is already looking.',
      ['ui-ux-designer','feedback'],['icon-artist','glyph','states']],
    'accessibility-specialist':['Verify that the main action works without relying on sight or color.',
      ['ui-ux-designer','flow'],['menu-and-hud-specialist','controls','priority']]
  },
  proof:{
    'accessibility-qa-specialist':['Check the risky cue without depending on color alone.',
      ['color-gradients-specialist','mapping','risk']],
    'performance-qa-specialist':['Measure the cost on the same route used for readability.',
      ['color-gradients-specialist','risk'],['accessibility-qa-specialist','task']],
    'independent-evidence-reviewer':['Ask which observations would overturn the quality claim.',
      ['color-gradients-specialist','risk'],['accessibility-qa-specialist','failure'],['performance-qa-specialist','signals']]
  },
  deliver:{
    'platform-integration-specialist':['Keep the approved master separate from each destination copy.',
      ['film-delivery-specialist','master','derivative']],
    'packaging-specialist':['Plan a reproducible package and verify its fallback.',
      ['film-delivery-specialist','qc'],['platform-integration-specialist','adapter','fallback']],
    'publishing-coordinator':['Identify the exact candidate and the recovery path before release.',
      ['film-delivery-specialist','master'],['platform-integration-specialist','parity'],['packaging-specialist','manifest']]
  },
  campaign:{
    'positioning-strategist':['Frame the promise around a viewer and a possible blind spot.',
      ['audience-researcher','segment','bias']],
    'trailer-and-shorts-producer':['Show the proof shot in both wide and vertical cuts.',
      ['positioning-strategist','promise','proof']],
    'store-copywriter':['Match the listing to what the audience can actually see.',
      ['positioning-strategist','proof'],['trailer-and-shorts-producer','hook','vertical']],
    'campaign-analyst':['Measure the same promise from first view to action.',
      ['audience-researcher','signal'],['trailer-and-shorts-producer','hook'],['store-copywriter','headline']]
  }
};
