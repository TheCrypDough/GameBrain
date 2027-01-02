import { randomUUID } from 'node:crypto';
import {tryOption,compareOptions} from './option-rehearsal.mjs';
import {pinRepair} from './library-restore.mjs';
import {performanceTools} from './bloodshot/release.mjs';
import {footagePage} from './assembly/footage-page.mjs';
import {assemblyPage} from './assembly/page.mjs';
import {cutScreening} from './review-copy/cut.mjs';
import {studioShelf} from './content-shelf-page.mjs';
import {poseDesk} from './bloodshot/pose-page.mjs';
import { finishedCrew } from './crew-clarification.mjs';
import { proposedEdit } from './release-experiment.mjs';
import { openingId } from './creator-choice.mjs';
import { reactions } from './first-play.mjs';
import { storyEvent, storySounds } from './story-game.mjs';
import { outcomeLabel, outcomeTeams, outcomeTiming, reviewConstraint, filmObservation as observation } from './film-outcomes.mjs';
import { endingSide } from './story-lab/endings.mjs';
import { pairedEndingPath } from './story-lab/ending-links.mjs';
import { voiceDraft } from './voice-draft.mjs';
import { artDecisions, artNoteLimit, artQuestionLimit, artReviewSpecialists } from './art-direction-store.mjs';
import { iosChannels } from './apple-distribution.mjs';
import { decisionLimits, decisionOutcomes } from './project-decisions.mjs';
import { campaignReleasePath } from './audience-store.mjs';
import { feedbackResults, feedbackUpdateLimit } from './feedback-followup-store.mjs';
import { blenderModelSpecialist } from './blender-model-runner.mjs';
import { blenderSpecialist, maxBlenderFrames } from './blender-runner.mjs';
import { browserBuildSpecialist } from './browser-build-runner.mjs';
import { browserAssetDirectory, browserAssetPathLimit, stationControls, stationControlPath } from './browser-assets.mjs';
import { StudioError } from './studio-fields.mjs';
import { availableRecordingPauses, browserQaPlanLimit, browserQaProfiles, browserQaSpecialist, browserQaStep, canPlanBrowserQa, canRunBrowserQa, previewResults, qaObjectiveLimit } from './browser-qa-plan.mjs';
import { returnMove, returnGoal } from './cinematic-check.mjs';
import { repairAttempts, repairMinutes } from './browser-repair.mjs';
import { captionText, captionTextLimit } from './captions.mjs';
import {filmCuePicker} from './workspace/cue-page.mjs';
import { audioCueKinds, blenderFormats, cutFormats, maxAudioCues } from './content-store.mjs';
import { shotRoles } from './shot-direction.mjs';
import { moveEditor, shelfLinks } from './moves/page.mjs';
import { referencePage } from './references/page.mjs';
import {registerPage} from './register/page.mjs';
import {takePage} from './register/takes-page.mjs';
import {matchPage} from './register/matches-page.mjs';
import { shotContent } from './shot-review/page.mjs';
import {coverFeedbackContent} from './covers/feedback-page.mjs';
import {specialty} from './workspace/crafts/index.mjs';
import {reelContent as systemReelContent} from './systems/reel-page.mjs';
import {systemsContent} from './systems/page.mjs';
import {atlasContent} from './figure/atlas-page.mjs';
import {highlightContent} from './encounter/clip-page.mjs';
import {replayContent} from './encounter/replay-page.mjs';
import {landingPath,landingKey} from './landscape/landing-review.mjs';
import {landscapeContent} from './landscape/page.mjs';
import {levelContent} from './levels/page.mjs';
import {partyContent} from './quest/party-page.mjs';
import {encounterContent} from './encounter/page.mjs';
import {actorGameContent} from './figure/game-page.mjs';
import {crewCameraContent} from './figure/stage-crew-page.mjs';
import {branchContent} from './figure/branch-page.mjs';
import {insideContent} from './figure/inside-markup.mjs';
import {stageContent} from './figure/stage-page.mjs';
import {actorShotContent} from './figure/shot-page.mjs';
import {actorContent} from './figure/page.mjs';
import {celContent} from './cels/page.mjs';
import {planesContent} from './multiplane/page.mjs';
import {playContent as choiceContent} from './multiplane/play-page.mjs';
import {lookContent,artworkDirection} from './look/page.mjs';
import {designContent} from './sheets/page.mjs';
import {retryCrewPanel} from './workspace/retry-panel.mjs';
import {catchUpPanel} from './catch-up-panel.mjs';
import {missionCritique} from './workspace/critique-page.mjs';
import {workspaceContent} from './workspace/page.mjs';
import {coverTrialContent} from './covers/page.mjs';
import { frameNoteContent } from './frame-notes/page.mjs';
import { editPage } from './edits/page.mjs';
import { auditionContent } from './auditions/page.mjs';
import { playtestTrailer } from './playtest-trailers/page.mjs';
import { motionPage } from './motion/page.mjs';
import { storyLabContent } from './story-lab/page.mjs';
import {finishReturn} from './figure/stage-finish-review.mjs';
import {draftReturn} from './assembly/draft-review.mjs';
import {leadPath} from './production/starter-lead.mjs';
import {starterPath} from './production/starter-crew.mjs';
import {choicePath} from './production/choice-meeting.mjs';
import {actingReturn} from './figure/stage-acting-review.mjs';
import {recutPageBody} from './assembly/recut-page.mjs';
import {recutPath} from './assembly/recut-store.mjs';
import {joinReturn} from './joins/review.mjs';
import {challengePath} from './manuscript/challenge.mjs';
import {opinionPath} from './manuscript/opinion.mjs';
import {playablePage} from './bloodshot/detail-route.mjs';
import {exportPage as bloodshotContent} from './bloodshot/page.mjs';
import {joinContent,joinLinks} from './joins/page.mjs';
import {scriptReturn} from './screenplay/review.mjs';
import { mixPath,parseMixSubject } from './manuscript/mix-review.mjs';
import { cutReviewPath,parseCutSubject } from './story-lab/cut-review.mjs';
import { transitionPath,parseTransition,armLabel } from './story-lab/transition.mjs';
import { isReaderResponse,readingLink,readingPath } from './story-lab/first-reader.mjs';
import { directorContent,directorPanel } from './director/page.mjs';
import { manuscriptContent } from './manuscript/page.mjs';
import { chapterFilmPanel } from './manuscript/film-page.mjs';
import { reelContent } from './manuscript/reel-page.mjs';
import {canCarryMovie} from './portable-film.mjs';
import { comparisonContent } from './rooms/compare-page.mjs';
import { spanContent } from './survey/span-page.mjs';
import { floorContent } from './survey/page.mjs';
import { reconstructionContent } from './reconstruction/page.mjs';
import { roomContent } from './rooms/page.mjs';
import { placeContent } from './places/page.mjs';
import { splatContent } from './splats/page.mjs';
import { scoutContent } from './scout/page.mjs';
import { streetContent } from './street/page.mjs';
import { harborContent } from './harbor/page.mjs';
import { planPage } from './production/page.mjs';
import { sheetPage } from './frames/page.mjs';
import { lightTable } from './light-table/page.mjs';
import {soundEdit} from './sound-edit/page.mjs';
import { castCrew } from './cast/crew.mjs';
import { sceneSummary } from './cast/play-page.mjs';
import { filmDimensions, filmQualities } from './blender-film.mjs';
import { promoFormats, promoFraming } from './promo.mjs';
import { creatorProfileLimits } from './creator-store.mjs';
import {worldLinks} from './worlds/page.mjs';
import { canRunDesktopStartup, desktopStartupMarkerLimit, desktopStartupSpecialist, desktopStartupTarget } from './desktop-startup.mjs';
import { packageCheckLogLimit } from './godot-package-check.mjs';
import { releaseDetailFields, releaseDetailLimit, releaseGenres, releasePlatforms } from './release-details.mjs';
import { coverAltLimit } from './release-cover-store.mjs';
import { gameDesignFields, gameDesignLenses } from './game-design-store.mjs';
import { decisions as takeLabels } from './register/takes.mjs';
import { maxStoryboardShots } from './storyboard-store.mjs';
import { sorceressPromptLimit, sorceressRatios, sorceressSpecialist } from './sorceress-runner.mjs';
import { googleImageModel, googleImagePromptLimit, googleImageRatios, googleImageSpecialist } from './google-image-runner.mjs';
import { genieDirections, geniePreviewSeconds, geniePromptLimit, genieSpecialist } from './genie-runner.mjs';
import { releaseTarget } from './release-targets.mjs';
import { steamCampaignTag, steamCampaignUrl, steamMetricEntries, steamMetrics } from './steam-campaign.mjs';
import { hasRevisionPackage, isPrivateIOSPackage } from './revision-package.mjs';
import { godotSpecialist } from './godot-runner.mjs';
import { projectLeadModels } from './subscriptions/lead-models.mjs';
import { canConveneLeads, canPlanCanvasReply, canvasAssignmentTitle, roundtableTeam } from './lead-review.mjs';
import { replayLesson, replayLimit } from './replay-coach.mjs';
import { debriefQuestionLimit, defaultDebriefQuestion } from './production-debrief.mjs';
import { assetKinds, canInspectLibraryImage } from './library-files.mjs';
import { marketingChannels, marketingCopyLimit } from './marketing-store.mjs';
import { copyTeam } from './copy-review.mjs';
import { sameInvitation } from './launch-invitation.mjs';
import { launchPlacementLimits } from './launch-plan-store.mjs';
import { announcementCampaignPath, announcementLimits } from './project-announcement-store.mjs';
import { maxMissionTasks } from './mission-store.mjs';
import { steamDepotTargets, steamRevisionArchitecture } from './steam-kit.mjs';
import { steamInstallPlatforms } from './steam-install.mjs';
import { steamReviewContent } from './steam-review/page.mjs';
import { portablePlans, portableSpecialist } from './portable-engine.mjs';
import { unityBuildSpecialist } from './unity-desktop.mjs';
import { unrealBuildSpecialist } from './unreal-desktop.mjs';
import { editorTarget, legacyUnrealPreview, previousEditors, previousUnityEditors, releaseReference } from './engine-releases.mjs';
import { releaseSource } from './engine-release-reader.mjs';
import { checkSheet } from './skill-checks.mjs';
import { frameDelay } from './skill-footage.mjs';
import { screenPractice } from './screen-practice.mjs';
import { spareSeat } from './cast/spare.mjs';
import { roleSkill } from './role-skills.mjs';
import { opinionContext, opinionLink, opinionPreview, skillExercises } from './opinion-page.mjs';
import { practicePage, relatedPractice } from './skill-practice.mjs';
import {studyPanel} from './bloodshot/craft-page.mjs';
import { skillReference } from './skill-references.mjs';
import { roundView } from './review-rounds/page.mjs';
import { crewReviewView } from './crew-review/page.mjs';
import { leadMission,leadView } from './responsibilities/lead-page.mjs';
import { responsibilityView } from './responsibilities/page.mjs';
import { floorView } from './floor/page.mjs';
import {assignmentHistory} from './workspace/role-work-page.mjs';
import {rolePathPanel} from './workspace/role-paths.mjs';
import { studioTeam } from './team-directory.mjs';
import {pitchPicker,entranceDirectory} from './workspace/entrance.mjs';
import { guestPicker } from './idea-specialist-page.mjs';
import { providerContent, savedModelTasks, draftDestinations, replyService, clientName, consent, privacy, questionModels, specialistModelName, localDefaultName } from './subscriptions/page.mjs';
import { originNote } from './story-edit-page.mjs';
import { continuityReport } from './story-check-page.mjs';
import { inputMethods } from './control-measure.mjs';
import { controlReference } from './control-reference.mjs';
import { timingReference } from './engine-timing-reference.mjs';
import { frameFinding } from './cast/import-study.mjs';
import { repeatFinding } from './cast/import-result.mjs';
import { canScreenFilm, filmChoiceLimit, filmPlayerBody, filmSceneLimit, filmScreeningIdentity, filmWaitLimit } from './playable-film.mjs';
import { canRenderCut, editClock, cutFrameRates } from './film-runner.mjs';
import { defaultEditRate } from './joins/timing.mjs';
import { stageOptions, stageSummary, timingExperiment } from './animatic.mjs';
import { openingCheck, openingScript } from './opening-check.mjs';
import { teaserFormats } from './playable-film-teaser.mjs';
import { momentPath } from './scene-teaser.mjs';
import { moderationActions, reportCategories, reportLimit } from './moderation-store.mjs';
import { spotlightNoteLimit } from './spotlight-store.mjs';
import { projectEntrance } from './floor/project.mjs';
import {artSettings} from './floor/art-page.mjs';
import {titleContent} from './titles/page.mjs';
import { briefLimit, destinations, feedbackKinds, feedbackLimits, mediaTypes } from './studio-store.mjs';
import { actionLabels, adviceExcerpt, productionActions } from './dispatch-task.mjs';
import { canConveneCouncil, councilBases, councilNotesLimit, councilRubric, councilSeats, councilScoreLine, councilScorePairs } from './review-council.mjs';
import { comparisonLimits, comparisonVerdicts, cueChecks, cueVerdicts, sceneChange, sceneCheck } from './revision-comparison.mjs';
import { noteLimit } from './live-canvas.mjs';
import { comparisonAudio, comparisonLayouts } from './comparison-video.mjs';
import { gameplayLimits } from './gameplay-footage.mjs';
import { modelTrialProviders, sliceTrialPrompt } from './model-trial.mjs';
import { sceneRoles } from './scene-team.mjs';
import { moveLimits } from './agent-playtest.mjs';
import { editTargets } from './prototype-edit.mjs';
import { courierTargets } from './sky-courier.mjs';
import { playerEvidence, playtestResult, suggestImprovement } from './playtest-learning.mjs';
import { webBuildFingerprint } from './web-build.mjs';
import { sourceReviewLimits } from './source-files.mjs';
import { sourceSpecialist } from './source-review.mjs';
import { maxScreenshotBytes } from './workbench-files.mjs';
import { androidRetestResults, browserRetestResults, desktopRetestResults, findingLimits, replyEvidence, retestReleasePath, retestResults } from './workbench-store.mjs';
import { pairOfCues, panelArtist } from './panel-pair.mjs';
import { replyWords } from './short-replies.mjs';
import { motifPlayback } from './skill-motif.mjs';
import { instruments } from './score-sketch.mjs';
import { specialistMessageLimit } from './specialist-conversations.mjs';
import { toolCandidateLimit, toolQueryLimit, toolQuestionLimit, toolResearchRoleId } from './tool-search.mjs';
import { observationRoutes, trialImpressions, otherChecks } from './delivery-reports.mjs';
import { deliveryReference, deliveryRoles, researchReference } from './delivery-research.mjs';
import { canConsultSpecialists, findSpecialist, leadershipNames, specialistConsultant, specialistTeams, studioLeadership } from './specialist-roster.mjs';
import { noteScope } from './study-advice.mjs';
import { researchSources } from './engine-research.mjs';
import { changes, runLabel } from './research-evidence.mjs';
import { pairedReadings, readingGroups, readingName } from './test-measurements.mjs';
import { creativeGuides, guidedCrewLimit } from './creative-guide.mjs';
import { isLocalVoice, voiceProviders, voiceScriptLimit, voiceSpecialist } from './voice-runner.mjs';
import { effectSource, exerciseHistory } from './effect-page.mjs';
import { soundPromptLimit, soundSpecialist } from './earshot-runner.mjs';
import { musicPromptLimit, musicSpecialist } from './lyria-runner.mjs';
import { tripoFaceLimits, tripoPromptLimit, tripoSpecialist } from './tripo-runner.mjs';
import { higgsfieldSpecialist, shotPromptLimit, shotRatios, shotResolutions } from './higgsfield-runner.mjs';
import { somaTools } from './soma-motion.mjs';
import { kimodoModel, kimodoPromptLimit, kimodoSpecialist } from './kimodo-runner.mjs';
import { motionbricksModel, motionbricksSpecialist } from './motionbricks-runner.mjs';
import { nedoSpecialist } from './nedo-runner.mjs';
import { liveFittingInputs } from './nedo-live-data.mjs';
import { terrainGridSizes, terrainLandforms, terrainRegionSizes } from './terrain-intake.mjs';
import { cityDefaults, districtStyles, streetModes } from './city-generator.mjs';
import { trafficModes } from './city-traffic.mjs';
import { copernicusOptions } from './copernicus-elevation.mjs';
import { environmentDefaults } from './environment-kit.mjs';
import { flightBounds, starterGates } from './environment/three/flight-course.mjs';
import { flightPaces } from './flight-rehearsal.mjs';
import { rescueReport, rescueOutcome } from './rescue-report.mjs';
import { companionFieldPrefix, maxLandscapeTiles } from './environment-landscape.mjs';
import { clothMaterials, environmentSourceLimit } from './environment-sampler.mjs';

const escapeMap = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const e = (value) => String(value ?? '').replace(/[&<>"']/g, character => escapeMap[character]);
const projectPath = id => `/studio/projects/${encodeURIComponent(id)}`;
const announcementPath = id => `/projects/${encodeURIComponent(id)}`;
const releasePath = id => `/releases/${encodeURIComponent(id)}`;
const spotlightPath = id => `/spotlight/${encodeURIComponent(id)}`;
const assetPath = id => `/studio/library/assets/${encodeURIComponent(id)}`;
const creatorPath = id => `/creators/${encodeURIComponent(id)}`;
const formatBytes = new Intl.NumberFormat('en');
const formatPostTime = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const formatUtc = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
const modes = { mission: 'Mission approval', yolo: 'Scoped YOLO' };

function layout(title, content, section = '', graph, canvas = false) {
  return `<!doctype html>
  <html lang="en"${graph ? ' prefix="og: https://ogp.me/ns#"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  ${graph ? Object.entries(graph).map(([key, value]) => `<meta property="og:${e(key)}" content="${e(value)}">`).join('') : ''}
  <title>${e(title)} · GameBrain</title><link rel="stylesheet" href="/gamebrain.css">${canvas ? '<link rel="stylesheet" href="/live-canvas.css">' : ''}</head>
  <body><a class="skip" href="#content">Skip to content</a><header class="site-header"><div class="shell header-inner">
  <a class="brand" href="/"><span class="mark" aria-hidden="true">G</span>GameBrain</a>
  <nav aria-label="Main navigation"><a href="/"${section === 'discovery' ? ' aria-current="page"' : ''}>Discover</a>
  <a href="/community"${section === 'community' ? ' aria-current="page"' : ''}>Community</a>
  <a href="/studio"${section === 'studio' ? ' aria-current="page"' : ''}>Studio</a></nav>
  </div></header><main id="content" class="shell" tabindex="-1">${content}</main><!--studio-guide--></body></html>`;
}

function options(labels, selected) {
  return Object.entries(labels).map(([value, text]) =>
    `<option value="${e(value)}"${value === selected ? ' selected' : ''}>${e(text)}</option>`
  ).join('');
}

function roleOptions(groups) {
  const roles = names => options(Object.fromEntries(names.map(name => [name, name])));
  return `<optgroup label="Project leadership">${roles(leadershipNames)}</optgroup>
    ${groups.map(group => `<optgroup label="${e(group.lead)}">${roles([`${group.lead} Lead`, ...group.roles])}</optgroup>`).join('')}`;
}

function input(name, label, max, type = 'text') {
  return `<label>${label}<input name="${name}" type="${type}" maxlength="${max}" required></label>`;
}

function area(name, label, max, value = '') {
  return `<label>${label}<textarea name="${name}" maxlength="${max}" rows="3" required>${e(value)}</textarea></label>`;
}

function releaseRow(entry) {
  const details = releaseClassification(entry.releaseDetails);
  const increase = entry.increase > 0 ? ` · +${formatBytes.format(entry.increase)} ${entry.increase === 1 ? 'open' : 'opens'}` : '';
  const type = `<span class="type">${e(mediaTypes[entry.media])}</span>`;
  return `<li class="release-row">${entry.coverAlt ? `<div class="catalog-cover">
    <img src="${releasePath(entry.id)}/cover" alt="${e(entry.coverAlt)}" loading="lazy" decoding="async">${type}</div>` : type}
    <div><h3><a href="${releasePath(entry.id)}">${e(entry.title)}</a></h3>
    <p class="muted"><a href="${creatorPath(entry.creator_id)}">${e(entry.creator)}</a> · ${e(entry.revision)}${details ? ' · ' + e(details) : ''}${increase}</p></div>
    <a class="open" href="${releasePath(entry.id)}" aria-label="View ${e(entry.title)}">View release <span aria-hidden="true">↗</span></a></li>`;
}

function releaseClassification(details) {
  return [releaseGenres[details?.genre], ...(details?.platforms ?? []).map(platform => releasePlatforms[platform])].filter(Boolean).join(' · ');
}

function releaseGuide(details) {
  if (!details) return '';
  const classification = releaseClassification(details);
  const notes = Object.entries(releaseDetailFields).filter(([key]) => details[key]);
  return `${classification ? `<p class="muted">${e(classification)}</p>` : ''}
    ${notes.length ? `<dl class="release-guide">${notes.map(([key, label]) => `
      <dt>${e(label)}</dt><dd class="prose">${e(details[key])}</dd>`).join('')}</dl>` : ''}`;
}

function creatorFollowForm(id, selected, followedName) {
  return `<form method="post" action="${creatorPath(id)}/follow">
    <input type="hidden" name="intent" value="${selected ? 'remove' : 'add'}">
    ${followedName ? '<input type="hidden" name="from" value="following">' : ''}
    <button class="quiet"${followedName ? ` aria-label="Unfollow ${e(followedName)}"` : ''}>${selected ? 'Unfollow' : 'Follow'}</button></form>`;
}

function projectFollowForm(id, selected, { name, releaseId, campaign } = {}) {
  return `<form method="post" action="${announcementPath(id)}/follow">
    <input type="hidden" name="intent" value="${selected ? 'remove' : 'add'}">
    ${name ? `<input type="hidden" name="from" value="following">` : ''}
    ${releaseId ? `<input type="hidden" name="releaseId" value="${e(releaseId)}">` : ''}
    ${campaign ? `<input type="hidden" name="campaign" value="${e(campaign)}">` : ''}
    <button class="quiet"${name ? ` aria-label="Unfollow ${e(name)}"` : ''}>${selected ? 'Unfollow project' : 'Follow project'}</button></form>`;
}

function creatorProfileHeader(profile, origin, viewer, followers) {
  const path = creatorPath(profile.id);
  return `<a class="back" href="/">← Discover</a><h1>${e(profile.name)}</h1>
    ${profile.bio ? `<p class="prose">${e(profile.bio)}</p>` : ''}
    <div class="row">
      <span>${formatBytes.format(followers.total)} ${followers.total === 1 ? 'follower' : 'followers'}</span>
      ${viewer ? creatorFollowForm(profile.id, followers.selected)
        : `<a class="quiet" href="/community?${e(new URLSearchParams({ returnTo: path }))}">Sign in to follow</a>`}
      ${profile.website ? `<a class="quiet" href="${e(profile.website)}" target="_blank" rel="noopener noreferrer">Website ↗</a>` : ''}
      ${profile.social ? `<a class="quiet" href="${e(profile.social)}" target="_blank" rel="noopener noreferrer">Social profile ↗</a>` : ''}
    </div><details><summary>Share creator profile</summary>
      <label>Profile link<input readonly value="${e(origin + path)}"></label></details>`;
}

export function creatorEditPage(profile, saved) {
  const path = creatorPath(profile.id);
  return layout('Creator profile', `<div class="hero"><a class="back" href="/studio">← Studio</a>
    <h1>${e(profile.name)}</h1>
    <p>Bring related releases together in one place.</p>
    <div class="row"><a class="quiet" href="/studio${path}/worlds">Story worlds</a></div></div>
    <section class="panel"><h2>Creator profile</h2>
      ${saved ? '<p class="notice" role="status">Creator profile saved.</p>' : ''}
      ${profile.visible ? `<p><a href="${path}">Open public profile ↗</a></p>` : '<p>The profile becomes visible when this creator publishes an announcement or a release.</p>'}
      <form class="review" action="/studio${path}" method="post">
        <label>Public bio<textarea name="bio" maxlength="${creatorProfileLimits.bio}" rows="4">${e(profile.bio)}</textarea></label>
        <label>Website<input name="website" type="url" maxlength="${creatorProfileLimits.link}" value="${e(profile.website)}"></label>
        <label>Social profile<input name="social" type="url" maxlength="${creatorProfileLimits.link}" value="${e(profile.social)}"></label>
        <button class="action">Save creator profile</button>
      </form></section>`, 'studio');
}

export function catalogPage(entries, { filter = '', search = '', genre = '', platform = '', sort = 'newest',
  featured, profile, origin, viewer, followers, followed, followedProjects = [], upcoming = [], worlds = [] } = {}) {
  const title = profile?.name ?? (followed ? 'Following' : 'Discover');
  const action = profile ? creatorPath(profile.id) : followed ? '/following' : '/';
  function catalogLink(type, order) {
    const params = new URLSearchParams();
    if (type) params.set('type', type);
    if (search) params.set('q', search);
    if (genre) params.set('genre', genre);
    if (platform) params.set('platform', platform);
    if (order !== 'newest') params.set('sort', order);
    return action + (params.size ? `?${params}` : '');
  }
  const links = Object.entries({ '': 'All releases', game: 'Games', film: 'Films', content: 'Other content' }).map(([key, label]) =>
    `<a href="${e(catalogLink(key, sort))}"${filter === key ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  return layout(title, `
    <div class="hero">${profile ? creatorProfileHeader(profile, origin, viewer, followers)
      : followed ? `<a class="back" href="/">← Discover</a><h1>Following</h1>
        <p>Announcements and releases from projects and creators you follow.</p>
        ${followed.length ? `<details><summary>Creators you follow</summary>
          <ul class="index">${followed.map(item => `<li class="device-row">
            ${item.visible ? `<a href="${creatorPath(item.id)}">${e(item.name)}</a>` : `<span>${e(item.name)}</span>`}
            ${creatorFollowForm(item.id, true, item.name)}</li>`).join('')}</ul></details>` : ''}
        ${followedProjects.length ? `<details><summary>Projects you follow</summary><ul class="index">${followedProjects.map(item =>
          `<li class="device-row"><span>${e(item.title)}</span>${projectFollowForm(item.id, true, { name: item.title })}</li>`).join('')}</ul></details>` : ''}`
      : `<h1>Discover</h1><p>Find games to play, films to watch, and new work from independent creators.</p>
        <div class="row"><a class="quiet" href="/spotlight">Community Spotlight</a>
          <a class="quiet" href="/following">Following</a><a class="quiet" href="/leaderboard">Creator leaderboard</a></div>`}
    </div>
    ${featured ? `<section class="panel spotlight-feature" aria-label="Featured release">
      <h2>Spotlight winner</h2>${featuredRelease(featured)}</section>` : ''}
    ${worldLinks(worlds)}
    <section aria-label="Release catalog">
      <div class="catalog-tools"><nav class="tabs" aria-label="Release format">${links}</nav>
        <form class="search" action="${action}" role="search">
          <label class="sr-only" for="catalog-search">Search releases</label>
          <input id="catalog-search" name="q" type="search" placeholder="Search releases" maxlength="120" value="${e(search)}">
          ${filter ? `<input type="hidden" name="type" value="${e(filter)}">` : ''}
          ${sort !== 'newest' ? `<input type="hidden" name="sort" value="${e(sort)}">` : ''}
          <div class="catalog-filter"><label for="catalog-genre">Genre</label>
            <select id="catalog-genre" name="genre"><option value="">Any genre</option>${options(releaseGenres, genre)}</select></div>
          <div class="catalog-filter"><label for="catalog-platform">Platform</label>
            <select id="catalog-platform" name="platform"><option value="">Any platform</option>${options(releasePlatforms, platform)}</select></div>
          <button class="quiet">Search</button>
        </form></div>
      <nav class="tabs" aria-label="Release order">
        <a href="${e(catalogLink(filter, 'newest'))}"${sort === 'newest' ? ' aria-current="page"' : ''}>Newest</a>
        <a href="${e(catalogLink(filter, 'trending'))}"${sort === 'trending' ? ' aria-current="page"' : ''}>Trending</a>
        <a href="${e(catalogLink(filter, 'opened'))}"${sort === 'opened' ? ' aria-current="page"' : ''}>Most opened this week</a>
        <a href="${e(catalogLink(filter, 'votes'))}"${sort === 'votes' ? ' aria-current="page"' : ''}>Most upvoted</a>
      </nav>
      ${sort === 'trending' ? '<p class="muted">Current releases with more opens in the last seven UTC days than in the previous seven.</p>' : ''}
      ${entries.length ? `<ul class="index">${entries.map(releaseRow).join('')}</ul>` : `
        <div class="empty"><h2>${sort === 'trending' ? 'No trending releases here' : search || genre || platform ? 'No matching releases' : 'No releases here yet'}</h2>
        <p>${sort === 'trending' ? `<a href="${e(catalogLink(filter, 'newest'))}">Browse newest releases</a>` : search || filter || genre || platform ? 'Try a different search or filter.' :
          followed?.length || followedProjects.length ? 'No current releases from projects or creators you follow.' :
          followed ? 'Follow a project or creator to see their releases here.' :
          'Published games, films and other work appear here.'}</p></div>`}
    </section>
    ${upcoming.length ? `<section class="feedback" aria-labelledby="upcoming-title"><h2 id="upcoming-title">Coming soon</h2>
      <ul class="index">${upcoming.map(item => `<li class="release-row">
        <span class="type">${e(mediaTypes[item.media])}</span>
        <div><h3><a href="${announcementPath(item.id)}">${e(item.title)}</a></h3>
          <p class="muted"><a href="${creatorPath(item.creator_id)}">${e(item.creator)}</a>${item.window ? ' · ' + e(item.window) : ''}</p></div>
        <a class="open" href="${announcementPath(item.id)}" aria-label="View announcement for ${e(item.title)}">View announcement ↗</a></li>`).join('')}</ul>
    </section>` : ''}`, 'discovery');
}

export function creatorLeaderboardPage(entries) {
  return layout('Creator leaderboard', `<div class="hero"><a class="back" href="/">← Discover</a>
    <h1>Creator leaderboard</h1><p>Up to 50 creators ranked by Community upvotes on their current public projects.</p></div>
    ${entries.length ? `<ol class="index" role="list" aria-label="Ranked creators">${entries.map(entry => `<li class="device-row" value="${e(entry.rank)}">
      <span><span class="muted">${formatBytes.format(entry.rank)}.</span> <a href="${creatorPath(entry.id)}">${e(entry.name)}</a></span>
      <span>${formatBytes.format(entry.upvotes)} ${entry.upvotes === 1 ? 'upvote' : 'upvotes'}</span></li>`).join('')}</ol>`
      : '<p class="empty">Creators appear here when their public projects receive upvotes.</p>'}`, 'discovery');
}

const roundStatuses = { scheduled: 'Upcoming', voting: 'Voting open', review: 'Awaiting certification', certified: 'Certified', cancelled: 'Cancelled' };
const utcTime = value => `<time datetime="${e(value)}">${e(formatUtc.format(new Date(value)))} UTC</time>`;

function featuredRelease(winner) {
  return `<p><a href="${releasePath(winner.release_id)}">${e(winner.title)}</a> · ${e(winner.creator)} · ${e(winner.revision)}</p>
    <p class="muted"><a href="${spotlightPath(winner.round_id)}">${e(winner.round_title)}</a> · ${formatBytes.format(winner.votes)} certified ${winner.votes === 1 ? 'vote' : 'votes'}</p>`;
}

function spotlightRounds(rounds, prefix) {
  return rounds.length ? `<ul class="index">${rounds.map(item => `<li class="project-row"><div>
    <h3><a href="${prefix}${spotlightPath(item.id)}">${e(item.title)}</a></h3>
    <p class="muted">${e(roundStatuses[item.phase])} · ${utcTime(item.opens_at)} to ${utcTime(item.closes_at)}</p></div></li>`).join('')}</ul>`
    : '<p class="muted">No rounds listed.</p>';
}

export function spotlightPage(rounds, archive) {
  return layout('Community Spotlight', `<div class="hero"><a class="back" href="/">← Discover</a>
    <h1>Community Spotlight</h1><p>Explore new work and vote for releases you want more people to see.</p></div>
    <div class="detail-grid studio-grid"><section class="panel"><h2>Spotlight rounds</h2>${spotlightRounds(rounds, '')}</section>
    <section class="panel" id="winners"><h2>Past winners</h2>
      ${archive.rows.length ? `<ul class="index">${archive.rows.map(item => `<li class="project-row"><div>${featuredRelease(item)}</div></li>`).join('')}</ul>`
        : '<p class="muted">No winning releases on this page.</p>'}
      <nav class="row" aria-label="Winners archive pages">
        ${archive.number > 1 ? `<a class="quiet" href="/spotlight?archive=${archive.number - 1}#winners">Previous page</a>` : ''}
        ${archive.hasNext ? `<a class="quiet" href="/spotlight?archive=${archive.number + 1}#winners">Next page</a>` : ''}
      </nav></section></div>`, 'discovery');
}

export function spotlightRoundPage({ item, entries, winner }, viewer) {
  const path = spotlightPath(item.id);
  const notes = {
    scheduled: 'Community accounts can vote when the round opens.',
    voting: 'Each Community account can vote once per entry. Totals stay private until certification.',
    review: 'Voting has closed. The result will appear after a Studio operator certifies it.',
    certified: item.winner_id ? 'The certified release is currently unavailable.' : 'This round closed without a winner.'
  };
  return layout(item.title, `<div class="hero"><a class="back" href="/spotlight">← Spotlight</a>
    <h1>${e(item.title)}</h1><p>${e(roundStatuses[item.phase])} · ${utcTime(item.opens_at)} to ${utcTime(item.closes_at)}</p>
    <p>Eligible revisions were first published from ${utcTime(item.eligible_from)} before voting opened.</p></div>
    ${winner ? `<section class="panel spotlight-feature"><h2>Certified winner</h2>${featuredRelease(winner)}</section>` : `<p class="notice">${e(notes[item.phase])}</p>`}
    ${!viewer && item.phase === 'voting' ? `<p><a class="quiet" href="/community?${e(new URLSearchParams({ returnTo: path }))}">Sign in to vote in Spotlight</a></p>` : ''}
    <section class="panel"><h2>Round entries</h2>
      ${entries.length ? `<ul class="index">${entries.map(entry => `<li class="project-row" id="entry-${e(entry.id)}"><div>
        <h3><a href="${releasePath(entry.release_id)}">${e(entry.title)}</a></h3>
        <p class="muted">${e(entry.creator)} · ${e(mediaTypes[entry.media])} · ${e(entry.revision)}</p></div>
        ${viewer && item.phase === 'voting' ? `<form method="post" action="${path}/vote/${e(entry.id)}">
          <input type="hidden" name="intent" value="${entry.selected ? 'remove' : 'add'}">
          <button class="quiet">${entry.selected ? 'Remove Spotlight vote' : 'Vote in Spotlight'}</button></form>` : ''}</li>`).join('')}</ul>`
        : '<p class="muted">No public entries are available for this round.</p>'}</section>`, 'discovery');
}

export function studioSpotlightPage(rounds, selected) {
  const base = '/studio/spotlight';
  if (!selected) return layout('Studio Spotlight', `<div class="hero"><a class="back" href="/studio">← Studio</a>
    <h1>Studio Spotlight</h1><a class="quiet" href="/spotlight">View public Spotlight</a></div>
    <div class="detail-grid studio-grid"><section class="panel"><h2>Rounds</h2>${spotlightRounds(rounds, '/studio')}</section>
      <section class="panel"><h2>Schedule a round</h2><form method="post" action="${base}">${input('title', 'Round title', 120)}
        <label>First eligible publication (UTC)<input type="datetime-local" name="eligibleFrom" required></label>
        <label>Voting opens (UTC)<input type="datetime-local" name="opensAt" required></label>
        <label>Voting closes (UTC)<input type="datetime-local" name="closesAt" required></label>
        <button class="action">Schedule Spotlight</button></form></section></div>`, 'studio');

  const { item, entries, eligible, result } = selected;
  const path = `${base}/${e(item.id)}`;
  const highest = entries.reduce((total, entry) => entry.eligible ? Math.max(total, entry.votes) : total, 0);
  const candidates = highest ? entries.filter(entry => entry.eligible && entry.votes === highest) : [];
  const showTally = item.phase === 'review' || item.phase === 'certified';
  return layout('Studio Spotlight', `<div class="hero"><a class="back" href="${base}">← Studio Spotlight</a>
    <h1>${e(item.title)}</h1><p>${e(roundStatuses[item.phase])} · ${utcTime(item.opens_at)} to ${utcTime(item.closes_at)}</p>
    <p>Eligible revisions were first published from ${utcTime(item.eligible_from)} before voting opened.</p>
    ${item.phase === 'cancelled' ? '' : `<a class="quiet" href="${spotlightPath(item.id)}">View public round</a>`}
    ${item.phase === 'scheduled' ? `<form action="${path}/cancel" method="post"><button class="quiet">Cancel scheduled round</button></form>` : ''}</div>
    <div class="detail-grid studio-grid"><section class="panel"><h2>Round entries</h2>
      ${entries.length ? `<ul class="index">${entries.map(entry => `<li class="project-row"><div>
        <h3><a href="${projectPath(entry.project_id)}#revision-${e(entry.revision_id)}">${e(entry.title)} · ${e(entry.revision)}</a></h3>
        <p class="muted">${entry.withdrawn_at ? 'Entry withdrawn' : entry.eligible ? 'Eligible' : 'Public release unavailable'}
        ${showTally ? ` · ${formatBytes.format(entry.votes)} ${entry.votes === 1 ? 'vote' : 'votes'}` : ''}</p>
        <p class="muted">Creator consent recorded ${utcTime(entry.consent_at)}</p></div>
        ${entry.withdrawn_at ? '' : `<form method="post" action="${path}/withdraw">
          <input type="hidden" name="entryId" value="${e(entry.id)}"><button class="quiet">Withdraw Spotlight entry</button></form>`}</li>`).join('')}</ul>`
        : '<p class="muted">No releases entered yet.</p>'}</section>
    <section class="panel"><h2>${item.phase === 'scheduled' ? 'Enter an eligible release' : 'Certification'}</h2>
      ${item.phase === 'scheduled' ? (eligible.length ? `<form action="${path}/enter" method="post">
        <label>Current release<select name="releaseId" required><option value="">Choose a release</option>
          ${options(Object.fromEntries(eligible.map(release => [release.id, `${release.title} · ${release.label}`])))}</select></label>
        <label class="spotlight-consent"><input type="checkbox" name="consent" value="yes" required> The creator approves this revision for public featuring.</label>
        <button class="action">Enter Spotlight</button></form>` : '<p class="muted">No unentered releases meet the eligibility window.</p>') : ''}
      ${item.phase === 'voting' ? '<p class="muted">Totals will be available for review after voting closes.</p>' : ''}
      ${item.phase === 'review' ? `<form method="post" action="${path}/certify">
        <label>Round outcome<select name="entryId" required><option value="">Choose an outcome</option>
          ${options(Object.fromEntries(candidates.map(entry => [entry.id, `${entry.title} · ${entry.revision}`])))}
          <option value="none">Close without a winner</option></select></label>
        ${area('note', 'Certification note', spotlightNoteLimit)}<button class="action">Certify result</button></form>` : ''}
      ${item.phase === 'cancelled' ? '<p class="muted">This round closed before voting opened.</p>' : ''}
      ${result ? `<p>${result.entry_id ? `${e(entries.find(entry => entry.id === result.entry_id).title)} · ${formatBytes.format(result.votes)} certified ${result.votes === 1 ? 'vote' : 'votes'}` : 'Closed without a winner'}</p>
        <p class="muted">${utcTime(result.certified_at)}</p><p class="prose">${e(result.note)}</p>` : ''}
      </section></div>`, 'studio');
}

function storefrontAction({ label, channel }) {
  if (channel === 'testflight') return 'Join TestFlight';
  return label === 'App Store' ? 'View on the App Store' : `View on ${label}`;
}

function releaseAction(entry, target) {
  if (target?.kind === 'store') return storefrontAction(target);
  if (target?.kind === 'download') return `Download ${target.label}`;
  return destinations[entry.destination];
}

function androidMinimum(target) {
  return target?.minSdk ? `<p class="muted">Minimum Android API ${e(target.minSdk)}${target.abis?.length ? ' · ' + e(target.abis.join(', ')) : ''}</p>` : '';
}

function ratingSummary(rating) {
  if (!rating.total) return 'No player ratings yet';
  return `${rating.average.toFixed(1)} out of 5 · ${formatBytes.format(rating.total)} ${rating.total === 1 ? 'rating' : 'ratings'}`;
}

export function publicRelease(entry, origin, submitted, campaign,
  { viewer, vote, rating, reported, target, targets, parent, projectFollowed, linkedReport, worlds = [], recommendations = { creator: [], related: [] } }) {
  const path = releasePath(entry.id);
  const hosted = entry.hasWebBuild || entry.hasHostedVideo || entry.hasHostedPackage;
  const downloads = targets.filter(item => item.kind === 'download');
  const storefronts = targets.filter(item => item.kind === 'store');
  const action = releaseAction(entry, target);
  const returnTo = `${path}${campaign ? '?campaign=' + campaign : ''}`;
  const destinationUrl = target?.platform === 'steam' ? steamCampaignUrl(entry.url, campaign)
    : campaign && (entry.hasWebBuild || entry.hasHostedVideo) ? `${entry.url}?campaign=${campaign}` : entry.url;
  const campaignField = campaign ? `<input type="hidden" name="campaign" value="${e(campaign)}">` : '';
  const graph = entry.coverAlt ? { title: entry.title, type: 'website', url: origin + path,
    image: origin + path + '/cover', 'image:alt': entry.coverAlt } : null;
  return layout(entry.title, `
    <div class="hero"><a class="back" href="${parent ? releasePath(parent) : '/'}">← ${parent ? 'Main release' : 'Discover'}</a><h1>${e(entry.title)}</h1>
      <p><a href="${creatorPath(entry.creator_id)}">${e(entry.creator)}</a> · ${e(mediaTypes[entry.media])} · ${e(entry.revision)}</p>
    </div>
    <div class="detail-grid"><section class="panel"><h2>About this release</h2>
      ${entry.coverAlt ? `<img class="release-cover" src="${path}/cover" alt="${e(entry.coverAlt)}" decoding="async">` : ''}
      <p class="prose">${e(entry.description)}</p>
      ${releaseGuide(entry.releaseDetails)}
      ${entry.current ? '' : '<p class="muted">This is an earlier release.</p>'}
      <a class="action" href="${e(destinationUrl)}" data-release-activity="${path}/activity" data-campaign="${e(campaign)}" data-destination-key="primary"${hosted ? '' : ' rel="noreferrer" target="_blank"'}>${e(action)}${hosted ? '' : ' ↗'}</a>
      ${androidMinimum(target)}
      <div class="row review"><span>${formatBytes.format(vote.total)} ${vote.total === 1 ? 'upvote' : 'upvotes'}</span>
      ${viewer ? `<form method="post" action="${path}/vote"><input type="hidden" name="intent" value="${vote.selected ? 'remove' : 'add'}">
        ${campaign ? `<input type="hidden" name="campaign" value="${e(campaign)}">` : ''}
        <button class="quiet">${vote.selected ? 'Remove upvote' : 'Upvote project'}</button></form>`
        : `<a class="quiet" href="/community?${e(new URLSearchParams({ returnTo }))}">Sign in to upvote</a>`}
        ${viewer ? projectFollowForm(entry.project_id, projectFollowed, { releaseId: entry.id, campaign })
          : `<a class="quiet" href="/community?${e(new URLSearchParams({ returnTo }))}">Sign in to follow project</a>`}</div>
    </section>
    <section class="panel"><h2>Share this release</h2>
      <label>Release link<input readonly value="${e(origin + path)}"></label>
      <a class="quiet" href="${path}/export">Download release details</a>
      ${entry.hasWebBuild && entry.hasWebDownload ? `<a class="quiet" href="${path}/download" data-release-activity="${path}/activity"
        data-campaign="${e(campaign)}" data-destination-key="browser-zip">Download browser ZIP</a>` : ''}
      ${entry.offlineHtml && entry.hasWebDownload ? `<a class="quiet" href="${path}/download?format=html" data-release-activity="${path}/activity"
        data-campaign="${e(campaign)}" data-destination-key="offline-html">Download offline HTML</a>
        <p class="muted">Open the file in a WebGL 2 browser to play without a connection.</p>` : ''}
    </section></div>
    ${downloads.length ? `<section class="panel"><h2>${downloads.some(option => option.platform === 'android') ? 'Downloads' : 'Desktop downloads'}</h2><ul class="index">${downloads.map(option => {
      const target = releasePath(option.id);
      return `<li><a href="${target}/download" data-release-activity="${path}/activity" data-campaign="${e(campaign)}"
        data-destination-key="${e(option.id)}">Download ${e(option.label)}</a> ·
        <a href="${target}">Feedback for ${e(option.revision)}</a>
        ${androidMinimum(option)}</li>`;
    }).join('')}</ul></section>` : ''}
    ${storefronts.length ? `<section class="panel"><h2>Storefronts</h2><ul class="index">${storefronts.map(option => `<li>
      <a href="${e(option.platform === 'steam' ? steamCampaignUrl(option.url, campaign) : option.url)}" rel="noreferrer" target="_blank" data-release-activity="${path}/activity" data-campaign="${e(campaign)}"
        data-destination-key="${e(option.id)}">${e(storefrontAction(option))} ↗</a> ·
      <a href="${releasePath(option.id)}">Feedback for ${e(option.revision)}</a></li>`).join('')}</ul></section>` : ''}
    <section class="panel feedback" id="ratings" aria-labelledby="ratings-title">
      <h2 id="ratings-title">Player ratings</h2>
      <p>${e(ratingSummary(rating))}</p>
      ${viewer ? `<form action="${path}/rating" method="post">${campaignField}
        <input type="hidden" name="intent" value="save">
        <label>Your rating<select name="score" required><option value="">Choose a rating</option>
          ${options({ 1: '1 star', 2: '2 stars', 3: '3 stars', 4: '4 stars', 5: '5 stars' }, String(rating.selected ?? ''))}
        </select></label>
        <button class="quiet">Save rating</button></form>
        ${rating.selected !== null ? `<form action="${path}/rating" method="post">${campaignField}
          <input type="hidden" name="intent" value="remove"><button class="quiet">Remove rating</button></form>` : ''}
        ` : `<a class="quiet" href="/community?${e(new URLSearchParams({ returnTo }))}">Sign in to rate this release</a>`}
    </section>
    <section class="panel feedback"><h2>Send feedback</h2>
      ${linkedReport ? `<div class="reply-actions">${feedbackReturn(entry.id)}</div>` : ''}
      <p class="muted">The creator receives your feedback for ${e(entry.revision)}.</p>
      ${submitted ? '<p class="notice" role="status">Feedback sent.</p>' : ''}
      <form action="${path}/feedback" method="post">${campaign ? `<input type="hidden" name="campaign" value="${e(campaign)}">` : ''}
        <label>Feedback type<select name="kind">${options(feedbackKinds, 'general')}</select></label>
        ${area('note', 'What did you notice?', feedbackLimits.note)}
        <label>Steps to repeat or where it happened (optional)<textarea name="steps" maxlength="${feedbackLimits.steps}" rows="3"></textarea></label>
        <label>What did you expect? (optional)<textarea name="expected" maxlength="${feedbackLimits.expected}" rows="3"></textarea></label>
        ${viewer ? `<div class="scope-actions"><label><input type="checkbox" name="updates" value="yes">
          Save to <span>My feedback</span> for private creator updates</label></div>` :
          `<p><a href="/community?${e(new URLSearchParams({ returnTo }))}">Sign in to receive private updates</a></p>`}
        <button class="action">Send feedback</button></form>
    </section>
    <section class="panel feedback" id="report">
      ${reported ? '<p class="notice" role="status">You reported this revision for private review.</p>' : `<details>
        <summary>Report this release</summary>
        <p class="muted">Studio moderation receives this report privately for ${e(entry.revision)}.</p>
        ${viewer ? `<form action="${path}/report" method="post">
          ${campaign ? `<input type="hidden" name="campaign" value="${e(campaign)}">` : ''}
          <label>Report reason<select name="category" required><option value="">Choose a reason</option>${options(reportCategories)}</select></label>
          ${area('details', 'Report details', reportLimit)}<button class="quiet">Send private report</button></form>`
          : `<a class="quiet" href="/community?${e(new URLSearchParams({ returnTo }))}">Sign in to report</a>`}
      </details>`}
    </section>
    ${worldLinks(worlds)}
    ${recommendations.creator.length ? `<section class="panel" aria-labelledby="creator-releases">
      <h2 id="creator-releases">More from ${e(entry.creator)}</h2>
      <ul class="index">${recommendations.creator.map(releaseRow).join('')}</ul></section>` : ''}
    ${recommendations.related.length ? `<section class="panel" aria-labelledby="related-releases">
      <h2 id="related-releases">Related releases</h2>
      <ul class="index">${recommendations.related.map(releaseRow).join('')}</ul></section>` : ''}
    <script src="/release-activity.js" defer></script>`, 'discovery', graph);
}

function pendingScreening(screening) {
  if (!screening || screening.passed) return '';
  return screening.retest ? 'Pass the original film retest on this revision before publishing.'
    : 'Complete a passing film screening on this revision before publishing.';
}

function checksPath(project, revisionId, screening) {
  return project + '/workbench/browser-qa?revision=' + e(revisionId) +
    (screening?.findingId ? '&amp;finding=' + e(screening.findingId) : '');
}

// The private rehearsal and listing editor must offer the same destinations.
export function listingActions(projectId, revisionId, { entry, target, targets, cover }) {
  const project = projectPath(projectId);
  const revision = `${project}/revisions/${e(revisionId)}`;
  const downloadPath = (path, option) => path + (option?.platform === 'android' ? '/android-apk' : '/package');
  const primary = entry.hasWebBuild ? revision + '/play'
    : entry.hasHostedVideo ? revision + '/preview'
      : entry.hasHostedPackage ? downloadPath(revision, target) : entry.url;
  const downloads = targets.filter(option => option.kind === 'download');
  const storefronts = targets.filter(option => option.kind === 'store');
  const about = `${cover ? `<img class="release-cover" src="${assetPath(cover.asset_id)}/versions/${e(cover.id)}/preview" alt="${e(cover.alt_text)}" decoding="async">` : ''}
      <p class="prose">${e(entry.description)}</p>
      ${releaseGuide(entry.releaseDetails)}
      ${primary ? `<a class="action" href="${e(primary)}"${primary === entry.url ? ' rel="noreferrer" target="_blank"' : ''}>${e(releaseAction(entry, target))}</a>` : ''}
      ${androidMinimum(target)}
      ${entry.hasWebBuild && entry.hasWebDownload ? `<p><a href="${revision}/play/export">Download browser ZIP</a></p>` : ''}
      ${entry.offlineHtml && entry.hasWebDownload ? `<p><a href="${revision}/play/export?format=html">Download offline HTML</a></p>` : ''}`;
  const destinations = `${downloads.length ? `<section class="panel"><h2>${downloads.some(option => option.platform === 'android') ? 'Downloads' : 'Desktop downloads'}</h2>
      <ul class="index">${downloads.map(option => `<li>
        <a href="${downloadPath(`${project}/revisions/${e(option.revisionId)}`, option)}">Download ${e(option.label)}</a> · ${e(option.revision)}
        ${androidMinimum(option)}</li>`).join('')}</ul></section>` : ''}
    ${storefronts.length ? `<section class="panel"><h2>Storefronts</h2><ul class="index">${storefronts.map(option => `<li>
      <a href="${e(option.url)}" rel="noreferrer" target="_blank">${e(storefrontAction(option))} ↗</a> · ${e(option.revision)}</li>`).join('')}
    </ul></section>` : ''}`;
  return { primary, about, destinations };
}

export function listingPreviewPage(projectId, revisionId, listing, coverChoices, { draft, fromDraft, clueReport, writingReport }) {
  const { entry, targets, canPublish, held, decision, isCurrent, screening, expectedReleaseId, expectedRestoreId,
    reviewKey, published, cover } = listing;
  const project = projectPath(projectId);
  const revision = `${project}/revisions/${e(revisionId)}`;
  const { primary, about, destinations } = listingActions(projectId, revisionId, listing);
  const status = held ? 'This revision is on moderation hold.'
    : decision === 'changes' ? 'Changes were requested. Review a new revision before publishing.'
    : decision !== 'accepted' ? 'Record acceptance of this revision before publishing.'
      : pendingScreening(screening) || (
        !primary ? 'Add a release destination before publishing.'
        : cover && !cover.ready ? 'Choose a cover with a current art approval, or remove this cover before publishing.' : '');
  const targetFields = `<input type="hidden" name="packageSelection" value="yes">
    ${targets.map(option => `<input type="hidden" name="package-${e(option.revisionId)}" value="yes">`).join('')}`;
  const draftMatches = draft?.reviewKey === reviewKey;
  const artwork = Object.fromEntries(coverChoices.map(image => [image.id, `${image.title} · ${image.label}`]));
  if (!published && cover && !Object.hasOwn(artwork, cover.id)) artwork[cover.id] = `${cover.title} · ${cover.label} (approval or pin changed)`;
  return layout('Discover listing preview', `
    <div class="hero"><a class="back" href="${project}#revision-${e(revisionId)}">← Back to revision</a>
      <p class="type">Private Discover listing preview</p><h1>${e(entry.title)}</h1>
      ${clueReport ? `<p><a href="${revision}/story?review=${e(clueReport.missionId)}#clues">Clue review · ${clueReport.count} flagged</a> · Private advice only</p>` : ''}
      ${writingReport ? `<p><a href="${revision}/story?writing=${e(writingReport.missionId)}#writing">Writing review · ${writingReport.count} flagged</a> · Private advice only</p>` : ''}
      <p>${e(entry.creator)} · ${e(mediaTypes[entry.media])} · ${e(entry.revision)}</p>
    </div>
    <div class="detail-grid"><section class="panel"><h2>About this release</h2>
      ${about}
    </section>
    <section class="panel"><h2>Publish to Discover</h2>
      ${status ? `<p>${e(status)}</p>` : ''}
      ${pendingScreening(screening) ? `<a href="${checksPath(project, revisionId, screening)}">Review film checks</a>` : ''}
      ${fromDraft ? `<p class="notice">${draftMatches ? 'Release draft saved.' : 'The listing has changed. Review this preview and save the updated draft.'}</p>` : ''}
      ${canPublish && (!fromDraft || draftMatches) ? `<form method="post" action="${revision}/publish">
        <input type="hidden" name="expectedReleaseId" value="${e(expectedReleaseId)}">
        <input type="hidden" name="expectedRestoreId" value="${e(expectedRestoreId)}">
        <input type="hidden" name="listingReviewKey" value="${e(reviewKey)}">
        ${fromDraft ? `<input type="hidden" name="listingDraftId" value="${e(draft.id)}">` : ''}
        ${targetFields}
        <button class="action">${isCurrent ? 'Update release destinations' : `Publish ${e(entry.revision)}`}</button>
      </form>` : ''}
      ${!fromDraft || !draftMatches ? `<form method="post" action="${revision}/release-draft">
        <input type="hidden" name="expectedDraftId" value="${e(draft?.id ?? '')}">
        <input type="hidden" name="draftReviewKey" value="${e(reviewKey)}">
        ${targetFields}
        <button class="quiet">${draft ? 'Save updated release draft' : 'Save release draft'}</button>
      </form>` : ''}
      ${draft && !fromDraft ? `<p><a href="${revision}/listing-preview?savedDraft=yes">Open saved release draft</a></p>` : ''}
      ${!held && draftMatches ? `<p><a href="${revision}/rehearsal">Rehearse this release</a></p>` : ''}
      ${!published ? `<p><a href="${project}/marketing?revision=${e(revisionId)}#prelaunch-kits">Prepare a prelaunch press kit</a></p>` : ''}
      ${fromDraft && draftMatches ? `<p><a href="${project}/marketing?revision=${e(revisionId)}#launch-team">Prepare launch copy for this listing</a></p>` : ''}
    </section></div>
    ${!published ? `<section class="panel"><h2>Cover art</h2>
      <p><a href="${project}/content/covers">Compare covers before choosing</a></p>
      ${Object.keys(artwork).length ? `<form method="post" action="${revision}/release-cover">${targetFields}
        ${fromDraft ? '<input type="hidden" name="savedDraft" value="yes">' : ''}
        <label for="listing-cover">Cover image</label>
        <select id="listing-cover" name="versionId"><option value="">No cover</option>${options(artwork, cover?.id)}</select>
        <label>Cover image description<input name="alt" maxlength="${coverAltLimit}" value="${e(cover?.alt_text ?? '')}"></label>
        <p class="muted">Describe what is visible. The published release uses this image and description in Discover and when shared.</p>
        <button class="quiet">Save cover</button>
      </form>` : `<p><a href="${project}/art-direction">Approve a pinned image in Art Direction</a> to use it as cover art.</p>`}
    </section>` : ''}
    ${destinations}`, 'studio');
}

export function communityPage(viewer, returnTo) {
  const form = (action, label, autocomplete) => `<form method="post" action="/community/${action}">
    <input type="hidden" name="returnTo" value="${e(returnTo)}">
    <label>Community handle<input name="handle" maxlength="32" autocomplete="username" required></label>
    <label>Password<input name="password" type="password" minlength="15" maxlength="256" autocomplete="${autocomplete}" required></label>
    <button class="action">${label}</button></form>`;
  return layout('Community', `<div class="hero"><a class="back" href="${e(returnTo || '/')}">← ${returnTo ? 'Back' : 'Discover'}</a>
    <h1>Community</h1></div>
    ${viewer ? `<section class="panel"><h2>${e(viewer.handle)}</h2>
      ${returnTo ? `<p><a href="${e(returnTo)}">Continue</a></p>` : ''}
      <p><a href="/community/feedback">My feedback</a></p>
      <form method="post" action="/community/sign-out"><button class="quiet">Sign out of Community</button></form></section>`
    : `<div class="detail-grid studio-grid">
      <section class="panel"><h2>Sign in</h2>${form('sign-in', 'Sign in to Community', 'current-password')}</section>
      <section class="panel"><h2>Create account</h2>
        <p>Choose a handle and a password of at least 15 characters to follow creators, vote or report a release.</p>
        ${form('join', 'Create community account', 'new-password')}</section></div>`}`, 'community');
}

function feedbackReturn(releaseId) {
  return `<a class="quiet" href="/community/feedback?release=${e(releaseId)}">Return to my feedback</a>`;
}

function releaseBack(back, label, linkedRelease) {
  if (!linkedRelease) return `<a class="back" href="${e(back)}">← ${e(label)}</a>`;
  return `<div class="reply-actions">${feedbackReturn(linkedRelease)}<a href="${e(back)}">Release page</a></div>`;
}

export function feedbackInboxPage({ threads, page, hasNext, target }) {
  const path = '/community/feedback';
  const filter = target ? 'release=' + e(target.releaseId) + (target.positionMs == null ? '' : '&amp;positionMs=' + e(target.positionMs)) : '';
  const suffix = target ? '?' + filter + '#result-' + e(target.releaseId) : '';
  const pagination = path + '?' + (filter ? filter + '&amp;' : '');
  return layout('My feedback', `<div class="hero"><a class="back" href="/community">← Community</a>
    <h1>My feedback</h1>${target ? '<p>Choose the report you tried on this release.</p>' : ''}</div>
    <section class="panel">${threads.length ? `<ul class="index">${threads.map(thread => `<li class="device-row">
      <div><a href="${path}/${e(thread.id)}${suffix}">${e(thread.title)} · ${e(thread.revision)}</a>
        ${target ? `<p class="prose">${e(thread.note)}</p>` : ''}
        <p class="muted">${e(formatPostTime.format(new Date(thread.updated_at ?? thread.created_at)))}</p></div>
      <span class="type">${thread.outcome ? feedbackResults[thread.outcome] : thread.updated_at ? 'Creator replied' : 'Awaiting update'}</span></li>`).join('')}</ul>`
      : '<p>No feedback on this page.</p>'}
      ${page > 1 || hasNext ? `<div class="row">
        ${page > 1 ? `<a href="${pagination}page=${page - 1}">Newer feedback</a>` : ''}
        ${hasNext ? `<a href="${pagination}page=${page + 1}">Older feedback</a>` : ''}
      </div>` : ''}</section>`, 'community');
}

function checkedReplies(path, matches) {
  if (!matches?.length) return '';
  return `<div class="checked-replies"><h3>Reply about a checked release</h3>
    <p>Invite the reporter to try the version you reviewed.</p>
    <ul class="index">${matches.map(row => `<li><p>${e(replyEvidence[row.kind])} · Release ${e(row.id.slice(0, 8))}</p>
      <a class="quiet" href="${path}?check=${e(row.checkId)}&amp;release=${e(row.id)}#compose">Reply about ${e(row.label)}</a></li>`).join('')}</ul></div>`;
}

function resultForRelease(thread, update, target, studio) {
  if (!update.latest_link || !update.release_id) return '';
  const release = e(update.release_id);
  const label = e(update.revision);
  if (update.answered_at) {
    const link = studio ? projectPath(thread.project_id) + '#feedback-' : '/community/feedback/';
    return `<div class="private-result" id="result-${release}">
      <h3>${studio ? 'Reporter’s result' : 'Your private result'} · ${label}</h3>
      <p><strong>${update.report_id ? feedbackResults.persists : feedbackResults.fixed}</strong> ·
        <time datetime="${e(update.answered_at)}">${e(formatPostTime.format(new Date(update.answered_at)))}</time></p>
      ${update.report_id ? `${update.report_ms != null ? `<p>New moment · ${(update.report_ms / 1000).toFixed(3)} s</p>` : ''}
        <p class="prose">${e(update.report_note)}</p>
        <a href="${link}${e(update.report_id)}">${studio ? 'Review the repeat report' : 'Open my new report'}</a>` : ''}
    </div>`;
  }
  if (studio || !update.release_available) return '';
  const action = `/community/feedback/${e(thread.id)}/releases/${release}`;
  const time = update.watchable && target?.releaseId === update.release_id ? target.positionMs : null;
  return `<div class="private-result" id="result-${release}">
    <h3>How did ${label} work for you?</h3>
    <p class="muted">Send one private result to the creator for this release.</p>
    <form method="post" action="${action}"><button class="quiet" name="result" value="fixed">${feedbackResults.fixed}</button></form>
    <details${time != null ? ' open' : ''}><summary>${feedbackResults.persists}</summary>
      <form class="review" method="post" action="${action}">
        <input type="hidden" name="result" value="persists">
        ${time != null ? `<label class="check"><input type="checkbox" name="positionMs" value="${e(time)}" checked> Include the new moment at ${(Number(time) / 1000).toFixed(3)} s</label>` : ''}
        ${area('note', 'What still happens?', feedbackUpdateLimit)}
        <p class="muted">This opens a new private report for ${label} in My feedback. The creator can reply there.</p>
        <button class="action">Send repeat report</button>
      </form>
    </details>
  </div>`;
}

export function feedbackThreadPage({ thread, updates, releases, options: matches, selected, previous, target }, studio) {
  return layout('Feedback for ' + thread.title, `<div class="hero">
    <a class="back" href="${e(studio?.back ?? '/community/feedback')}">← ${studio ? 'Audience feedback' : 'My feedback'}</a>
    <h1>${e(thread.title)}</h1><p>Private feedback · ${e(thread.revision)}
      ${thread.release_available ? ` · <a href="${releasePath(thread.release_id)}">Open reported release</a>` : ''}</p></div>
    <section class="panel"><h2>Original feedback</h2><p class="prose">${e(thread.note)}</p>
      ${previous ? `<p><a href="${studio ? projectPath(thread.project_id) + '/feedback/' + e(previous) + '/updates' : '/community/feedback/' + e(previous)}">Earlier report</a></p>` : ''}
      ${thread.position_ms != null ? `<p>Reported moment · ${(thread.position_ms / 1000).toFixed(3)} s</p>` : ''}
      ${thread.steps ? `<div class="review"><h3>Steps or location</h3><p class="prose">${e(thread.steps)}</p></div>` : ''}
      ${thread.expected ? `<div class="review"><h3>Expected result</h3><p class="prose">${e(thread.expected)}</p></div>` : ''}
      ${studio && thread.finding_id ? `<p><a href="${projectPath(thread.project_id)}/workbench/${e(thread.finding_id)}">Open Workbench finding</a></p>` : ''}
    </section>
    <section class="panel feedback"><h2>Creator updates</h2>
      ${updates.length ? `<ul class="index">${updates.toReversed().map(update => `<li class="review" id="update-${e(update.id)}">
        <time datetime="${e(update.created_at)}">${e(formatPostTime.format(new Date(update.created_at)))}</time>
        <p class="prose">${e(update.note)}</p>
        ${update.release_available ? `<div class="reply-actions">
          ${!studio && (update.playable || update.watchable) ? `<a class="action" href="${releasePath(update.release_id)}/${update.playable ? 'play' : 'watch'}">
            ${update.playable ? 'Play' : 'Watch'} ${e(update.revision)}</a>` : ''}
          <a href="${releasePath(update.release_id)}">Open ${e(update.revision)}</a></div>`
          : update.release_id ? '<p class="muted">The linked release is unavailable.</p>' : ''}
        ${resultForRelease(thread, update, target, studio)}
      </li>`).join('')}</ul>` : '<p>No creator updates yet.</p>'}
      ${studio && !selected ? checkedReplies(studio.path, matches) : ''}
      ${studio ? `<form id="compose" class="review" method="post" action="${e(studio.path)}">
        <input type="hidden" name="id" value="${randomUUID()}">
        ${selected ? `<h3>${e(replyEvidence[selected.kind])}</h3>
          <p>Linking <a href="${releasePath(selected.id)}">${e(selected.label)} · ${e(selected.id.slice(0, 8))}</a>.</p>
          <p>Describe what changed and what to try. Only your message and the release link go to the reporter.</p>
          <input type="hidden" name="checkId" value="${e(selected.checkId)}">
          <input type="hidden" name="releaseId" value="${e(selected.id)}">
          <a href="${e(studio.path)}#compose">Write a general update instead</a>` : ''}
        ${area('note', 'Private update', feedbackUpdateLimit)}
        ${!selected && releases.length ? `<label>Link a later published revision (optional)<select name="releaseId">
          <option value="">Choose a release</option>${options(Object.fromEntries(releases.map(item => [item.id, item.label])))}
        </select></label>` : ''}
        <button class="action">Post private update</button></form>` : ''}
    </section>`, studio ? 'studio' : 'community');
}

export function signInPage(message = '') {
  return layout('Studio sign-in', `
    <div class="hero"><h1>Studio sign-in</h1></div>
    <section class="panel sign-in">
      ${message ? `<p class="error" role="alert">${e(message)}</p>` : ''}
      <p>Enter the access key saved by setup or printed when Studio started.</p>
      <form action="/studio/sign-in" method="post">
        <label>Studio access key<input name="key" type="password" maxlength="256" autocomplete="current-password" required></label>
        <label>Device name (optional)<input name="device" type="text" maxlength="60" placeholder="e.g. Phone"></label>
        <button class="action">Open Studio</button>
      </form>
    </section>`, 'studio');
}

function organization(groups,start) {
  return `<section class="panel" id="organization" tabindex="-1"><h2>Studio organization</h2>
    <p class="muted">The main studio agent coordinates with the Project Lead, Producer, Creative Director and department heads.</p>
    ${start?`<p>Choose one extra voice for the first discussion. Saving your pitch keeps the invitation private. No one receives it until you start the discussion.</p>
      ${guestPicker(e)}
      <a class="back" href="#idea-brief">Back to my pitch ↑</a>`:''}
    <div class="departments">${groups.map(({ lead, specialists }) =>
      `<details><summary>${e(lead)}</summary><p>${e(specialists)}</p></details>`).join('')}</div></section>`;
}

const studioWorkLabels = {
  blocker: 'Open blocker', due: 'Check due', 'expired-check': 'Check expired',
  guests: 'Guest feedback',
  unconfirmed: 'Delivery unconfirmed', evidence: 'Handoff report missing', requests: 'Specialist requests',
  retry: 'Delivery needs attention', revision: 'Revision to review', draft: 'Mission draft', 'release-draft': 'Release draft'
};

function studioHomeUrl({ query, format }, view = 'overview', page = 1) {
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  if (format) params.set('format', format);
  if (view !== 'overview') params.set('view', view);
  if (page > 1) params.set('page', page);
  return '/studio' + (params.size ? '?' + params : '');
}

function studioWorkPanel(panel, overview, view, heading, empty) {
  const full = overview.view === view;
  if (!full && !panel.rows.length) return '';
  return `<section class="panel" aria-labelledby="studio-${view}"><h2 id="studio-${view}" tabindex="-1">${heading}</h2>
    ${panel.rows.length ? `<ul class="index">${panel.rows.map(item => {
      const project = projectPath(item.project_id);
      const href = ['blocker','due','expired-check'].includes(item.kind) ? `${project}/missions/${e(item.item_id)}/responsibility`
        : item.kind === 'guests' ? `${project}?guestFolder=open#guest-review`
        : item.kind === 'revision' ? `${project}#revision-${e(item.item_id)}`
        : item.kind === 'release-draft' ? `${project}/revisions/${e(item.item_id)}/listing-preview?savedDraft=yes`
          : `${project}/missions/${e(item.item_id)}${item.task_id ? '#task-' + e(item.task_id) : ''}`;
      return `<li class="project-row"><div><h3><a href="${href}">${e(item.title)}</a></h3>
        <p class="muted">${e(item.project)}${item.specialist ? ' · ' + e(item.specialist) : ''}</p></div>
        <span class="type">${e(studioWorkLabels[item.kind] ?? runLabels[item.delivery_state])}</span></li>`;
    }).join('')}</ul>` : `<p>${empty}</p>`}
    ${full ? studioPageNav(overview, view, panel.hasNext, heading) :
      panel.hasNext ? `<p><a href="${e(studioHomeUrl(overview, view))}">See all ${view === 'attention' ? 'attention items' : 'active deliveries'}</a></p>` : ''}</section>`;
}

function studioPageNav(overview, view, hasNext, label) {
  const page = overview.page;
  return page > 1 || hasNext ? `<nav class="row" aria-label="${label} pages">
    ${page > 1 ? `<a href="${e(studioHomeUrl(overview, view, page - 1))}">Previous page</a>` : ''}
    <span>Page ${page}</span>${hasNext ? `<a href="${e(studioHomeUrl(overview, view, page + 1))}">Next page</a>` : ''}</nav>` : '';
}

function tourIntro({media, blender, chime, moon, order, cape, titles}) {
  return `<section class="tour-intro" aria-labelledby="tour-title">
    <div class="tour-lead">
      <div><p class="tour-kicker">GAMEBRAIN &nbsp; / &nbsp; FIRST SESSION</p>
        <h1 id="tour-title">The Second Bell</h1>
        <p>Six seconds on a ferry. Watch Mina turn at the bell. Then take control and decide how long she waits.</p>
        <a class="action" href="/studio/second-bell">Try a playable film <span aria-hidden="true">↗</span></a>
      </div>
      ${tourHarbor()}
    </div>
    <form class="tour-book" action="/studio/tour/hour" method="post">
      <svg viewBox="0 0 96 116" aria-hidden="true" width="96" height="116">
        <rect x="1" y="1" width="94" height="114" rx="4" fill="#24353a" stroke="#566970"/>
        <path d="M9 2v112M13 2v112" stroke="#749a9d" opacity=".54"/>
        <circle cx="52" cy="49" r="31" fill="#13262e" stroke="#ecb769" stroke-width="1.8"/>
        <circle cx="52" cy="49" r="27" fill="none" stroke="#ecb769" stroke-width="4" stroke-dasharray="1.2 12.94" transform="rotate(-2 52 49)"/>
        <path d="M52 24v26l16-7" stroke="#ffd99d" stroke-width="2" fill="none"/>
        <path d="M38 46l7 5 7-10 7 10 8-5-5 15H42z" fill="#f3ce92" stroke="#182c31" stroke-width="1.5"/>
        <path d="M22 83c11-6 19 6 30 0s19 6 30 0M27 90c9-5 16 5 25 0s16 5 25 0M33 97c6-4 12 4 19 0s13 4 19 0" stroke="#a7d8d0" fill="none" stroke-width="2"/>
      </svg>
      <div>
        <span class="tour-kicker">BOOK &nbsp; / &nbsp; FILM &nbsp; / &nbsp; GAME</span>
        <h2>A Borrowed Hour</h2>
        <p>Mara can bring her father’s ferry back after twenty years. Who loses their place at the pier?</p>
      </div>
      <div class="tour-book-actions">
        <button class="action">Read, watch and play</button>
        <button class="quiet" formaction="/studio/tour/opening">Direct the opening</button>
        <button class="quiet" formaction="/studio/tour/crossing">Rehearse a playable cut</button>
        <button class="quiet" formaction="/studio/tour/morning">Play four endings</button>
      </div>
    </form>

    ${moon?`<form class="tour-book" action="/studio/tour/moon" method="post">
      <svg width="96" height="116" viewBox="0 0 96 116" aria-hidden="true">
        <defs><linearGradient id="paper-sky" x2="0" y2="1"><stop stop-color="#0c2447"/><stop offset="1" stop-color="#217986"/></linearGradient></defs>
        <rect x="1" y="1" width="94" height="114" rx="4" fill="url(#paper-sky)" stroke="#497d97"/>
        <path d="M12 106V45A36 36 0 0 1 84 45V106M12 47h72M56 13v93" fill="none" stroke="#c78856" stroke-width="3"/>
        <path d="M31 1V57" stroke="#ff774e" stroke-width="2" stroke-dasharray="3 1"/>
        <path d="M48 53a26 26 0 1 0 17 39 26 26 0 0 1-17-39" fill="#ffe0a2" stroke="#d3793c" stroke-width="1.5"/>
        <path d="M21 77q4 5 8 0m6 0q4 5 8 0m-14 9q4 4 7 0" fill="none" stroke="#793718" stroke-width="1.5"/>
        <path d="M23 33l42 6 11 8m-52-1 40-8 12-10" stroke="#fbc56c" fill="none" stroke-width="2.7"/>
        <g stroke="#ffe0a2" stroke-width="2" fill="#af4834"><ellipse cx="80" cy="27" rx="9" ry="6"/><ellipse cx="80" cy="49" rx="9" ry="6"/></g>
        <path d="M44 23v8m-4-4h8M71 71v10m-5-5h10M76 97v6m-3-3h6" stroke="#ffcd83"/>
      </svg>
      <div>
        <span class="tour-kicker">PLAYABLE FILM &nbsp; / &nbsp; SOUND</span>
        <h2>Thread of Hope</h2>
        <p>One light for a whole town. Would you put it out to guide your mother’s boat home?</p>
      </div>
      <div class="tour-book-actions">
        <button class="action" formaction="/studio/tour/light">Try both endings</button>
        <button class="quiet">Mix the short film</button>
        <small role="status">Prepares a private copy here.</small>
      </div>
    </form>`:''}

    ${cape?`<form class="tour-book" action="/studio/tour/cape" method="post">
      <svg width="96" height="116" viewBox="0 0 96 116" aria-hidden="true">
        <defs><linearGradient id="pass-sky" x2="0" y2="1"><stop stop-color="#766184"/><stop offset=".48" stop-color="#f38b53"/><stop offset="1" stop-color="#352338"/></linearGradient></defs>
        <rect x="1" y="1" width="94" height="114" rx="4" fill="url(#pass-sky)"/>
        <circle cx="70" cy="34" r="18" fill="#fff4bb"/>
        <path d="M1 62 18 23 29 45 37 40 61 71 84 36 95 47V115H1Z" fill="#77374b"/>
        <path d="M1 75 27 57 66 83 95 50V115H1Z" fill="#343453"/>
        <path d="m21 113 7-63 12-7 1-13 9-6 10 6 3 13 10 8 13 62Z" fill="#161b34"/>
        <path d="m26 49 42-3q-2 24 21 53l-74 5q13-36 11-55Z" stroke="#ffbe6f" stroke-width="2" fill="#174960"/>
        <path d="m49 54 3 13 10-5-7 8 13 3-13 3 7 9-10-6-3 15-4-15-10 6 7-9-13-3 13-3-7-8 10 5Z" fill="#fff3c8"/>
      </svg>
      <div>
        <span class="tour-kicker">COSTUME &nbsp; / &nbsp; VISUAL EFFECTS</span>
        <h2>The pass at dawn</h2>
        <p>Give a traveller a crest. Track the stitches on a windblown cloak and see how your design moves with the folds.</p>
      </div>
      <div class="tour-book-actions">
        <button class="action">Pin artwork to a cloak</button>
        <small role="status">Makes a private 2½-second shot.</small>
      </div>
    </form>`:''}

    <div class="tour-choices">
      <form action="/studio/tour/rescue" method="post">
        <span class="tour-kicker">GAME &nbsp; / &nbsp; THREE.JS</span>
        <h2>Breakwater</h2>
        <p>Bring three crews home. Steer through the swell, then move a raft and compare the next run.</p>
        <button class="quiet">Play the rescue</button>
        <button class="quiet" formaction="/studio/tour/harbor">Try a two-boat game</button>
        <button class="quiet" formaction="/studio/tour/street">Explore Lantern Lane</button>
      </form>
      <form action="/studio/tour/wick" method="post">
        <span class="tour-kicker">${media?'FILM &nbsp; / &nbsp; 12 SECONDS':'ANIMATION &nbsp; / &nbsp; 16 POSES'}</span>
        <h2>Special delivery</h2>
        <p>${media?'Turn four panels into a film. Keep them in order to add the music and hear the letter box answer.':
          'Watch Wick cross the rooftops. Try four actions, then change a loop or adjust where the character lands.'}</p>
        <button class="quiet">${media?'Edit the four shots':'Animate Wick'}</button>
        ${order?'<button class="quiet" formaction="/studio/tour/order">Try another order</button>':''}
        ${titles?'<button class="quiet" formaction="/studio/tour/titles">Title the opening</button>':''}
        ${chime?'<button class="quiet" formaction="/studio/tour/chime">Hear two cuts</button>':''}
        <button class="quiet" formaction="/studio/tour/signal">Write a playable scene</button>
        <button class="quiet" formaction="/studio/tour/clip">Make a launch clip</button>
      </form>
      <form action="/studio/tour/tram" method="post">
        <span class="tour-kicker">PRODUCTION &nbsp; / &nbsp; AGENTS</span>
        <h2>Meet your crew</h2>
        <p>Direct a camera move, then walk through the same set. Ask the crew about one change.${blender?' Blender layout export is on.':''}</p>
        <button class="quiet" formaction="/studio/tour/tide">Walk The Tide Room</button>
        <a class="quiet" href="#organization">Explore departments</a>
        <button class="quiet">Test two characters</button>
      </form>
    </div>
    <p class="tour-info">Private tour · All three paths through A Borrowed Hour share one book and one project.
      The night signal and its launch clip also share a project. Automatic missions are off. Try Guide at any step.</p>
  </section>`;
}

function tourHarbor() {
  // The ferry's light and its reflection share an axis at the right of the stage.
  return `<svg class="tour-harbor" aria-hidden="true" viewBox="0 0 520 306" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient id="twilight" x2="0" y2="1">
        <stop stop-color="#132638"/><stop offset=".47" stop-color="#527f87"/><stop offset=".68" stop-color="#efa56c"/><stop offset="1" stop-color="#253f4c"/>
      </linearGradient>
      <linearGradient id="tide" x2="0" y2="1">
        <stop stop-color="#498591"/><stop offset="1" stop-color="#132436"/>
      </linearGradient>
    </defs>
    <path fill="url(#twilight)" d="M0 0h520v306H0z"/>
    <circle cx="341" cy="118" r="63" fill="#ffb677" opacity=".22"/>
    <circle cx="341" cy="118" r="53" fill="#ffe2a7"/>
    <path d="M6 110H208L83 105ZM157 77H271L229 74ZM263 125H460L385 119ZM303 134H442L415 131Z" fill="#ffd99c" opacity=".58"/>
    <path fill="#456475" d="M0 144L41 130L99 146L171 118L228 132L299 157L330 151L390 159L520 109V211H0Z"/>
    <path fill="#294860" d="M0 150L40 158L86 146L148 150L259 189L421 159L464 141L520 147V202H0Z"/>
    <path fill="#132d3d" d="M0 167L47 160L74 172L126 166L220 195L411 171L435 162L463 157L520 164V212H0Z"/>
    <path fill="#e19d62" d="M105 173h5v2h-5zm21 4h4v2h-4zm276-2h4v2h-4zm23-4h3v2h-3z"/>
    <path fill="url(#tide)" d="M0 194H520V306H0Z"/>
    <path fill="#edbd85" d="M305 195h75l-62 4zM284 202l119-1-67 4zM307 212l93-4-45 5zM292 219l132-4-92 6zM327 229h66l-58 4zM260 241l147-4-104 7zM294 252l76 1-42 4zM325 268h63l-38 4z" opacity=".75"/>
    <path fill="#a2c7c5" d="M0 208l125 1-90 4zm159 8h92l-127 4zm273-10h80l-59 3zM11 241l179-9-86 8zM408 251l112-5v3zM103 272l199-8-138 11zm261 14l147-9-61 8z" opacity=".65"/>
    <path fill="#101e2b" d="M206 192h158l-22 16H226L200 201l-11-12zM221 190v-17h94v17zm14-19v-16h54v16zm-6-16v-4h68v4zm-10 18v-3h104v3zm35-23v-26h3v26zm-11-13h24v2h-24zm-1 16v-7h5v7zm65 19v-7h4v7z"/>
    <path fill="none" stroke="#172735" stroke-width="1.5" d="M197 191v-6h161v9M223 170l32-41 57 43M331 191v-6m16 6v-6"/>
    <path fill="#ffcf7e" d="M240 158h11v9h-11zm16 0h11v9h-11zm16 0h12v9h-12zm-45 18h8v7h-8zm13 0h8v7h-8zm13 0h8v7h-8zm13 0h8v7h-8zm13 0h8v7h-8zm13 0h8v7h-8z"/>
    <circle cx="255.5" cy="124" r="2" fill="#ffaf5c"/>
    <path fill="#afd0c9" d="M105 209l122-9-66 9zm64 6l121-6-106 9zM325 204l45-6-20 8z"/>
    <path fill="none" stroke="#172938" stroke-width="2.5" d="M151 73q11-4 18 5 4-10 16-11M193 53q6 0 9 5 3-6 10-7M124 89q7-1 10 4 4-7 13-6"/>
    <path fill="#101c24" d="M490 244l-47-6-12-14 13 5 6-51h24l7 49 39-4v83H384l68-31zM446 174v-6h30v6zm7-7v-16h17v16zm-7-17 15-12 15 12z"/>
    <path fill="#ffcf80" d="M456 153h5v11h-5zm8 0h4v11h-4z"/>
  </svg>`;
}

export function reviewRoundPage(view) {
  return layout('Revision rounds',roundView(view,e,(revision,clip)=>findingCaptureForm(view.project.id,revision,'video',clip),comparisonPlayer),'studio');
}

export function crewReviewPage(view) {
  return layout('Check crew choices',crewReviewView(view,e),'studio');
}

export function responsibilityPage(view) {
  if (view.duty) return layout('Brief two leads',leadView(view,e,specialistModelName),'studio');
  return layout('Crew responsibilities', responsibilityView(view,e), 'studio');
}

export function floorPage(view, room, capabilities) {
  return layout('Studio floor', floorView(view, room, capabilities, e), 'studio');
}

export function studioHome(overview, groups, missionDispatch = true, voice = false, tour = false, pickerHash, directoryHash) {
  const { query, format, view, projects, attention, active } = overview;
  const start = view === 'overview' && !query && !format && overview.page === 1;
  const attentionPanel = studioWorkPanel(attention, overview, 'attention', 'Needs attention', 'No items need attention on this page.');
  const activePanel = studioWorkPanel(active, overview, 'active', 'Active deliveries', 'No active deliveries on this page.');
  return layout('Studio', `
    ${tour && start ? tourIntro(tour) : ''}
    <div class="hero studio-home${start&&!tour?' studio-entry':''}">
      ${start&&!tour?`<div class="studio-heading">
        <h1>Studio</h1>
        <nav aria-label="In the studio">
          <a href="#studio-projects">Projects</a><a href="#organization">Meet the crew</a>
          ${attentionPanel?'<a href="#studio-attention">Needs attention</a>':''}
          ${activePanel?'<a href="#studio-active">Active deliveries</a>':''}
        </nav>
      </div>`:tour&&start?'<h2>Start your own project</h2>':'<h1>Studio</h1>'}
      <div class="studio-entrance">
        <div>
          ${start?`<form class="idea-start" id="studio-pitch" method="post" action="/studio/idea/explore">
            <input type="hidden" name="requestId" value="${randomUUID()}">
            <label for="idea-brief">What do you want someone to experience?</label>
            <textarea id="idea-brief" rows="3" name="brief" required maxlength="1600" aria-describedby="idea-note"
              placeholder="A book, film and game about a train that arrives empty, with my voice calling from inside."></textarea>
            ${directoryHash?pitchPicker():''}
            <div class="pitch-companion" data-guest-note hidden>
              <a href="#organization"></a><button type="button" class="quiet">Remove</button>
            </div>
            <div class="row"><button class="action">Explore this idea</button>
              ${directoryHash?'<button type="button" class="quiet" aria-label="Choose crew" data-pick-launch hidden><span>Choose </span>crew</button>':''}${voice ? voiceDraft('idea-brief') : ''}
              <small class="muted" id="idea-note">Save a private pitch. You decide when to invite your team.</small></div>
          </form>`:'<p>Track revisions, review builds and cuts, and publish accepted work.</p>'}
          <div class="row studio-starts"><a href="/studio/idea" aria-label="Start a game">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5h8q3 0 4 4l2 8q0 4-3 2l-4-4H9l-4 4q-3 2-3-2l2-8q1-4 4-4ZM6 10h4m-2-2v4m7-1h.3m2-2h.3"/></svg>Game</a>
            <a href="/studio/idea/video" aria-label="Start a film or video">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h18v11H3ZM3 9l-1-4 18-3 1 4Zm3-1 3-4m3 3 3-4"/></svg>Film or video</a>
            <a href="/studio/projects/new/manuscript" aria-label="Start a book">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7C9 5 6 4 2 5v14q5-1 10 1 5-2 10-1V5q-5-1-10 2Zm0 0v13"/></svg>Book</a></div>
        </div>
        ${start&&!tour?`<a class="studio-screening" href="/studio/second-bell" aria-label="Try a playable film" aria-description="The Second Bell">
          ${tourHarbor()}
          <span class="studio-marquee"><span><strong>The Second Bell</strong>
            <span>Try a playable film</span></span>
            <svg viewBox="0 0 44 44" width="44" height="44" aria-hidden="true">
              <circle cx="22" cy="22" r="21" stroke="currentColor" fill="none"/>
              <path d="M18 14l12 8-12 8Z" fill="currentColor"/>
            </svg>
          </span>
        </a>`:''}
      </div>
      ${missionDispatch?'':'<p class="notice">Mission dispatch is held. You can still write, rehearse and review your work.</p>'}
      <div class="row studio-utilities">
      <a class="quiet" href="/studio/floor">Studio floor</a>
      <a class="quiet" href="/studio/library">Library</a><a class="quiet" href="/studio/moderation">Moderation</a>
      <a class="quiet" href="/studio/spotlight">Spotlight</a>
      <a class="quiet" href="/studio/sessions">Signed-in devices</a>
      <form method="post" action="/studio/sign-out"><button class="quiet">Sign out</button></form></div>
    </div>
    <form id="studio-projects" tabindex="-1" method="get" action="/studio" class="row studio-project-filter" aria-label="Filter Studio projects">
      ${view === 'overview' ? '' : `<input type="hidden" name="view" value="${e(view)}">`}
      <div><label for="studio-project-search">Search projects</label>
        <input id="studio-project-search" type="search" name="q" maxlength="120" value="${e(query)}"></div>
      <div><label for="studio-project-format">Project format</label>
        <select id="studio-project-format" name="format"><option value="">All formats</option>${options({...mediaTypes,manuscript:'Has manuscript'}, format)}</select></div>
      <button class="quiet">Filter projects</button>
      ${query || format ? `<a href="${e(studioHomeUrl({}, view))}">Clear filters</a>` : ''}</form>
    ${view === 'overview' ? `${attentionPanel || activePanel ? `<div class="studio-work ${attentionPanel && activePanel ? 'detail-grid studio-grid' : 'stack'}">${attentionPanel}${activePanel}</div>` : ''}
    <div class="detail-grid studio-grid">
      <section><h2>Projects</h2>
      ${projects.rows.length ? `<ul class="index">${projects.rows.map(project => `
        <li class="project-row"><div><h3><a href="${projectPath(project.id)}${project.open_idea&&!project.working_title&&!project.planned ? '/idea' : ''}">${project.working_title?e(project.working_title):project.open_idea
          ? e(project.open_idea.slice(0, 90)) + (project.open_idea.length > 90 ? '…' : '') : e(project.title)}</a></h3>
        <p class="muted">${project.open_idea ? 'Open idea' : project.has_chapters && project.media==='content' ? 'Manuscript' : e(mediaTypes[project.media])} · ${project.held ? 'Moderation hold' : project.release_id ? 'Listed' : 'Private'}</p>
        <a href="${projectPath(project.id)}/workspace" aria-label="Open workspace for ${e(project.working_title||project.title)}">Workspace</a>
        ${project.open_idea&&(project.planned||project.working_title)?` · <a href="${projectPath(project.id)}/idea">Idea and team</a>`:''}
        ${project.has_chapters ? ` · <a href="${projectPath(project.id)}/manuscript" aria-label="Open manuscript for ${e(project.title)}">Open manuscript</a>` : ''}</div></li>`).join('')}</ul>` :
        `<p class="empty">${query || format || overview.page > 1 ? 'No projects on this page match the filters.' : 'Create a project to add a build, cut, or other revision.'}</p>`}
        ${studioPageNav(overview, view, projects.hasNext, 'Project')}
      </section>
      <section class="panel"><h2>New project</h2>
        <form action="/studio/projects" method="post">${input('title', 'Title', 120)}
        <label>Format<select name="media">${options(mediaTypes, 'game')}</select></label>
        ${input('creator', 'Creator name', 100)}${area('description', 'Public description', 1600)}
        <button class="action">Create project</button></form>
      </section></div>
    ${start&&directoryHash?entranceDirectory(directoryHash):''}
    ${organization(groups,start)}
    ${start&&pickerHash?`<script defer src="/idea-specialist.js" integrity="${pickerHash}"></script>`:''}` : `<p><a href="${e(studioHomeUrl(overview))}">Back to projects</a></p>${view === 'attention' ? attentionPanel : activePanel}`}`, 'studio');
}

export function moderationPage({ pending, holds, history }) {
  const base = '/studio/moderation';
  const revision = item => `<a href="${projectPath(item.project_id)}#revision-${e(item.revision_id)}">${e(item.title)} · ${e(item.label)}</a>`;
  const date = item => `<time datetime="${e(item.created_at)}">${e(formatPostTime.format(new Date(item.created_at)))}</time>`;
  const report = item => `<p class="muted">${e(reportCategories[item.category])} · ${e(item.handle)}</p><p class="prose">${e(item.details)}</p>`;
  const pagination = (key, panel, heading) => panel.number === 1 && !panel.hasNext ? '' : `
    <nav class="row" aria-label="${heading} pages">
      ${panel.number > 1 ? `<a class="quiet" href="${base}?${key}=${panel.number - 1}#${key}">Previous page</a>` : ''}
      ${panel.hasNext ? `<a class="quiet" href="${base}?${key}=${panel.number + 1}#${key}">Next page</a>` : ''}
    </nav>`;
  return layout('Moderation', `<div class="hero"><a class="back" href="/studio">← Studio</a><h1>Moderation</h1>
    <p>Holding a revision disables all its GameBrain release links. Its Studio preview remains available.</p></div>
    <div class="detail-grid studio-grid">
      <section class="panel" id="pending"><h2>Reports to review</h2>
        ${pending.rows.length ? `<ul class="index">${pending.rows.map(item => `<li class="project-row" id="report-${e(item.id)}">
          <div><h3>${revision(item)}</h3><p class="muted">Reported ${date(item)}</p>${report(item)}
          ${item.held ? '<p class="notice">This revision is already on hold.</p>' : ''}</div>
          <form method="post" action="${base}/reports/${e(item.id)}">
            <label>Moderation action<select name="action" required><option value="">Choose an action</option>
              <option value="dismiss">Dismiss report</option>${item.held ? '' : '<option value="hold">Hold revision</option>'}</select></label>
            ${area('note', 'Review note', reportLimit)}<button class="action">Save decision</button>
          </form></li>`).join('')}</ul>` : '<p class="muted">No reports on this page.</p>'}
        ${pagination('pending', pending, 'Report')}
      </section>
      <section class="panel" id="holds"><h2>Active holds</h2>
        ${holds.rows.length ? `<ul class="index">${holds.rows.map(item => `<li class="project-row" id="hold-${e(item.id)}">
          <div><h3>${revision(item)}</h3><p class="muted">Held ${date(item)}</p><p class="prose">${e(item.note)}</p></div>
          <form method="post" action="${base}/revisions/${e(item.revision_id)}">
            <input type="hidden" name="heldBy" value="${e(item.id)}">
            ${area('note', 'Restore note', reportLimit)}<button class="quiet">Restore revision</button>
          </form></li>`).join('')}</ul>` : '<p class="muted">No holds on this page.</p>'}
        ${pagination('holds', holds, 'Hold')}
      </section>
    </div>
    <section class="panel feedback" id="history"><h2>Decision history</h2>
      ${history.rows.length ? `<ul class="index">${history.rows.map(item => `<li class="project-row"><div><h3>${revision(item)}</h3>
        <p class="muted">${e(moderationActions[item.action])} · Studio operator · ${date(item)}</p><p class="prose">${e(item.note)}</p>
        ${item.details ? `<details><summary>Original report</summary>${report(item)}</details>` : ''}</div></li>`).join('')}</ul>`
        : '<p class="muted">No decisions on this page.</p>'}
      ${pagination('history', history, 'Decision history')}
    </section>`, 'studio');
}

function libraryForm(path, hasTitle) {
  return `<form method="post" action="${path}">
    ${hasTitle ? input('title', 'Asset title', 120) : ''}${input('label', 'Version label', 80)}
    <label>Source file<input name="file" maxlength="2048" required></label>
    <p class="muted">Enter a path relative to the Library source folder.</p>
    <details><summary>Source and usage rights</summary>
      <label>Credit<input name="credit" maxlength="200"></label>
      <label>Usage rights<input name="rights" maxlength="400"></label>
      <label>Source tool<input name="tool" maxlength="100"></label>
      <label>Source URL<input name="source" type="url" maxlength="2048"></label>
    </details><button class="action">${hasTitle ? 'Import asset' : 'Import new version'}</button>
  </form>`;
}

export function cameraMovesPage(view) {
  return layout('Camera moves',moveEditor(view,e),'studio');
}

export function characterTestPage(view) {
  return layout('Character test',auditionContent(view,e),'studio');
}

export function playtestTrailerPage(view) {
  return layout('Playtest trailer', playtestTrailer(view, e), 'studio');
}

export function launchClipPage(view){
  return layout('Launch clip',motionPage(view,e),'studio');
}

export function manuscriptPage(view) {
  return layout(view.aloud?'Read aloud':view.screenplay?.sequence?'Screenplay sequence':view.screenplay?'Screenplay':view.progress?'Follow this passage':view.finder?'Find in this story':view.look?'Find passages':view.promises?'Questions and payoffs':view.continuity?'Continuity':view.impact?'Review affected work':view.chapterMap?'Chapter map':view.reading?'Reading copy':view.pitch?'Plan with the team':'Manuscript',manuscriptContent(view,e),'studio');
}
export function chapterReelPage(view) {
  return layout('Film rehearsal',reelContent(view,e),'studio');
}

export function storyLabPage(view) {
  return layout('Story lab',storyLabContent(view,e),'studio');
}

export function roomComparisonPage(view) {
  return layout('Compare one change',comparisonContent(view,e),'studio');
}

export function spanPage(view) {
  return layout('Check a distance',spanContent(view,e),'studio');
}

export function surveyPage(view) {
  return layout('Mark a floor',floorContent(view,e),'studio');
}

export function reconstructionPage(view) {
  return layout('Reconstruct from photos',reconstructionContent(view,e),'studio');
}

export function roomPage(view) {
  return layout('Layout and walk',roomContent(view,e),'studio');
}

export function placePage(view) {
  return layout('Build a place',placeContent(view,e),'studio');
}

export function splatPage(view) {
  if(view.missing)return layout('Splat camera',pinRepair(view,e),'studio');
  return layout('Splat camera',splatContent(view,e),'studio');
}

export function scoutPage(view) {
  return layout('Location scout',scoutContent(view,e),'studio');
}

export function streetPage(view) {
  return layout('Street set',streetContent(view,e),'studio');
}

export function harborPage(view) {
  return layout('Shared world',harborContent(view,e),'studio');
}

export function productionPage(view) {
  return layout('Production plan',planPage(view,e),'studio');
}

export function soundEditPage(view){
  return layout('Sound edit',soundEdit(view,e),'studio');
}

export function tablePage(view) {
  return layout('Light table',lightTable(view.project,e,view),'studio');
}

export function frameSheetPage(view) {
  return layout('Panels and sprites',sheetPage(view,e),'studio');
}

export function sourceShotPage(view) {
  return layout('Shot review',shotContent(view,e),'studio');
}

export function coverFeedbackPage(view){
  return layout('Cover feedback',coverFeedbackContent(view,e),'studio');
}
export function workspacePage(view){
  return layout('Project workspace',workspaceContent(view,e),'studio');
}

export function reelPage(view){
  return layout('Film this run',systemReelContent(view,e),'studio');
}

export function systemsPage(view){
  return layout('Systems lab',systemsContent(view,e),'studio');
}

export function actorAtlasPage(view){
  return layout('Make sprites',atlasContent(view,e),'studio');
}

export function highlightPage(view){
  return layout('Make a highlight',highlightContent(view,e),'studio');
}

export function replayPage(view){
  return layout('Review a playtest',replayContent(view,e),'studio');
}

export function partyPage(view){
  return layout('Quest party',partyContent(view,e),'studio');
}
export function landscapePage(view){
  return layout('Landscape',landscapeContent(view,e),'studio');
}
export function levelPage(view){
  return layout('Level Studio',levelContent(view,e),'studio');
}
export function encounterPage(view){
  return layout('Encounter Studio',encounterContent(view,e),'studio');
}

export function actorGamePage(view){
  return layout(view.visitor?'Meet the character':view.gesture?'Play your gesture':'Play this actor',actorGameContent(view,e),'studio');
}

export function stageCrewPage(view){
  return layout('Direct a shot',crewCameraContent(view,e),'studio');
}

export function branchPage(view){
  return layout('Branching film',branchContent(view,e),'studio');
}

export function insidePage(view){
  return layout('Make it playable',insideContent(view,e),'studio');
}

export function filmStagePage(view){
  return layout('Film stage',stageContent(view,e),'studio');
}

export function actorShotPage(view){
  return layout('Film this take',actorShotContent(view,e),'studio');
}

export function actorPage(view){
  return layout('Performance Studio',actorContent(view,e),'studio');
}

export function planeChoicePage(view){
  return layout('Hand control to a player',choiceContent(view,e),'studio');
}

export function planesPage(view){
  return layout('Multiplane Studio',planesContent(view,e),'studio');
}

export function celPage(view){
  return layout('Cel Studio',celContent(view,e),'studio');
}

export function designPage(view){
  return layout('Design sheets',designContent(view,e),'studio');
}

export function lookPage(view){
  return layout('Look Studio',lookContent(view,e),'studio');
}

export function openingTitlePage(view){
  return layout('Title Studio',titleContent(view,e),'studio');
}
export function homeArtPage(view){
  return layout('Project art',artSettings(view,e),'studio');
}
export function coverTrialsPage(view){
  if(view.missing)return layout('Compare covers',pinRepair(view,e),'studio');
  return layout('Compare covers',coverTrialContent(view,e),'studio');
}
export function frameNotesPage(view){
  return layout(view.screen?'Private screening':'Frame notes',frameNoteContent(view,e),'studio');
}
export function editRecordingsPage(view) {
  return layout('Edit recordings',editPage(view,e),'studio');
}

export function matchShotsPage(view){
  return layout(view.screening?(view.waiting?'Screen keepers':'Screen board'):'Match shots',matchPage(view,e),'studio');
}
export function takeLogPage(view){
  return layout('Take log','<link rel="stylesheet" href="/register/takes.css">'+takePage(view,e),'studio');
}
export function assetRegisterPage(view){
  return layout('Asset register',registerPage(view,e),'studio');
}

export function shotReferencesPage(view) {
  return layout('Shot references',referencePage(view,e),'studio');
}

function referenceUseLinks(path,uses,id) {
  const matches=uses.filter(item=>item.version_id===id);
  if(!matches.length)return '';
  return `<details><summary>${matches.length} shot reference version${matches.length===1?'':'s'}</summary>
    <p>Unpinning pauses their downloads.</p>
    ${matches.map(row=>`<p><a href="${path}/content/references/${row.id}#review">${e(row.title)} v${row.version} · File ${row.position}${row.cleared?' · Reviewed':''}</a></p>`).join('')}</details>`;
}

export function libraryPage({ assets, hasNext }, { search, kind, index, canImport, moves=[], projects=[] }) {
  const pageLink = number => `/studio/library?${new URLSearchParams({ q: search, kind, page: number })}`;
  return layout('Library', `
    <div class="hero"><a class="back" href="/studio">← Studio</a><h1>Library</h1>
      <p>Keep asset history, source credits and the versions used in each project.</p></div>
    ${shelfLinks(moves,projects,e)}
    <div class="detail-grid studio-grid">
      <section aria-label="Assets"><form class="search library-search" method="get" action="/studio/library" role="search">
        <label class="sr-only" for="asset-search">Search assets</label>
        <input name="q" id="asset-search" type="search" maxlength="120" value="${e(search)}" placeholder="Search assets">
        <label class="sr-only" for="asset-kind">Asset type</label>
        <select name="kind" id="asset-kind">${options({ '': 'All asset types', ...assetKinds }, kind)}</select>
        <button class="quiet">Search</button>
      </form>
      ${assets.length ? `<ul class="index">${assets.map(asset => `<li class="project-row"><div>
        <h3><a href="${assetPath(asset.id)}">${e(asset.title)}</a></h3>
        <p class="muted">${e(assetKinds[asset.kind])} · ${e(asset.label)} · ${e(asset.filename)}</p></div></li>`).join('')}</ul>` :
        `<p class="empty">${search || kind || index > 1 ? 'No matching assets.' : 'Your imported assets will appear here.'}</p>`}
      ${index > 1 || hasNext ? `<nav class="row" aria-label="Library pages">
        ${index > 1 ? `<a href="${e(pageLink(index - 1))}">Previous page</a>` : ''}
        ${hasNext ? `<a href="${e(pageLink(index + 1))}">Next page</a>` : ''}</nav>` : ''}
      </section>
      ${canImport ? `<section class="panel"><h2>Import an asset</h2>${libraryForm('/studio/library/assets', true)}</section>` : ''}
    </div>`, 'studio');
}

function assetPreview(asset, version, path) {
  if (version.preview?.startsWith('image/')) return `<img class="library-preview" src="${path}/preview" alt="${e(asset.title)} · ${e(version.label)}" loading="lazy" decoding="async">`;
  if (version.preview?.startsWith('audio/')) return `<audio class="library-audio" controls preload="none" src="${path}/preview"></audio>`;
  if (version.preview?.startsWith('video/')) return `<video class="review-video" controls playsinline preload="metadata" src="${path}/preview"></video>`;
  return '';
}

function artHistoryNavigation(path, { page, hasNext }) {
  if (!(page > 1 || hasNext)) return '';
  return `<nav class="row" aria-label="Art Direction pages">
    ${page > 1 ? `<a href="${path}?page=${page - 1}">Previous page</a>` : ''}
    ${hasNext ? `<a href="${path}?page=${page + 1}">Next page</a>` : ''}</nav>`;
}

export function artDirectionPage(project, history) {
  const projectUrl = projectPath(project.id);
  const path = `${projectUrl}/art-direction`;
  return layout('Art Direction', `
    <div class="hero"><a class="back" href="${projectUrl}">← ${e(project.title)}</a>
      <h1>Art Direction</h1><p>Review concept art, textures, storyboards and other pinned images.</p>
      <div class="row"><a class="quiet" href="${projectUrl}/look">Look Studio</a>
        <a class="quiet" href="${projectUrl}/content/covers">Compare covers</a>
        <a class="quiet" href="${path}/generate">Generate artwork</a>
        <a class="quiet" href="${path}/icons">Icon workshop</a></div></div>
    <section class="panel"><h2>Image versions</h2>
      ${history.rows.length ? `<ul class="index">${history.rows.map(asset => `<li class="device-row"><div>
        <a href="${path}/${e(asset.id)}">${e(asset.title)} · ${e(asset.label)}</a><p class="muted">${e(asset.filename)}</p>
      </div><div>${e(artDecisions[asset.decision] ?? 'Awaiting review')}${asset.pinned ? '' : ' · Unpinned'}</div></li>`).join('')}</ul>`
        : '<p class="empty">Pin an image from Library to start a review.</p>'}
      ${artHistoryNavigation(path, history)}
      <p><a href="/studio/library?kind=image">Browse Library images</a></p>
    </section>`, 'studio');
}

export function artGenerationPage(project, configured, images, scope, activeLook) {
  const projectUrl = projectPath(project.id);
  const base = projectUrl + '/art-direction';
  const path = base + '/generate';
  function providerForm({ provider, title, agent, ready, limit, ratios, instructions, button, requirements }) {
    const allowed = scope?.agents.includes(agent.id) && scope.actions.includes('build');
    return `<section class="panel"><h2>${e(title)}</h2>
      ${ready && allowed ? `<form method="post" action="${path}">
        <input type="hidden" name="provider" value="${e(provider)}">
        ${input('title', 'Image title', 100)}${area('prompt', 'Image prompt', limit)}
        <label>Aspect ratio<select name="ratio">${options(ratios, '1:1')}</select></label>
        <p>${e(instructions)}</p><button class="action">${e(button)}</button>
      </form>` : ready ? `<p><a href="${projectUrl}/missions">Allow Build for ${e(agent.name)}</a> to draft artwork.</p>`
        : `<p>${e(requirements)}</p>`}</section>`;
  }
  return layout('Generate artwork', `
    <div class="hero"><a class="back" href="${base}">← Art Direction</a>
      <h1>Generate artwork</h1></div>
    ${artworkDirection(activeLook,e)}
    <div class="detail-grid studio-grid">
      ${providerForm({ provider: 'sorceress', title: 'Sorceress Z-Image', agent: sorceressSpecialist, ready: configured.sorceress,
        limit: sorceressPromptLimit, ratios: sorceressRatios, instructions: 'Review the provider quote and prompt in the mission before sending the request.',
        button: 'Draft art generation', requirements: 'Configure a Sorceress API key on the Studio host to draft artwork.' })}
      ${providerForm({ provider: 'google-image', title: 'Google Nano Banana 2.1', agent: googleImageSpecialist, ready: configured.google,
        limit: googleImagePromptLimit, ratios: googleImageRatios, instructions: 'Draft one 1K PNG. Review the prompt and authorize one billable request in the mission.',
        button: 'Draft Google image', requirements: 'Configure a Gemini API key and FFmpeg on the Studio host to draft Google artwork.' })}
    </div>
    ${images.length ? `<section class="panel"><h2>Generated images</h2>
      <ul class="index">${images.map(image => `<li class="revision panel">
        <h3>${e(image.title)}</h3><p>${e(image.model)}</p><img class="library-preview" alt="${e(image.title)}"
          src="${path}/${e(image.id)}/preview" loading="lazy" decoding="async">
        <div class="row"><a href="${projectUrl}/missions/${e(image.mission_id)}">Source mission</a>
          <form method="post" action="${path}/${e(image.id)}/library"><button class="quiet">Pin and review in Art Direction</button></form></div>
      </li>`).join('')}</ul></section>` : ''}`, 'studio');
}

export function artReviewPage(project, { asset, history, original, replacements }, { canInspect, canDraft, visionConfigured, inspections }) {
  const projectUrl = projectPath(project.id);
  const index = `${projectUrl}/art-direction`;
  const path = `${index}/${e(asset.id)}`;
  const library = assetPath(asset.asset_id);
  const mission = id => `${projectUrl}/missions/${e(id)}`;
  const ready = asset.pinned && canInspect;
  const artRoles = options(Object.fromEntries(artReviewSpecialists.map(role => [role.id, role.name])), 'concept-artist');
  const eligible = canInspectLibraryImage(asset);
  const completeReviews = inspections.filter(item => item.outcome === 'completed');
  const suggestedControl = asset.filename.startsWith('speech-') ? 'radio' : asset.filename.startsWith('star-') ? 'restored' : 'pulse';
  const preview = item => assetPreview(asset, item, `${assetPath(item.asset_id)}/versions/${e(item.id)}`);
  return layout(asset.title, `
    <div class="hero"><a class="back" href="${index}">← Art Direction</a>
      <h1>${e(asset.title)}</h1><p>${e(asset.label)} · ${e(artDecisions[asset.decision] ?? 'Awaiting review')}${asset.pinned ? '' : ' · Unpinned'}</p>
      <a href="${library}#version-${e(asset.id)}">Open this Library version</a>
      ${ready && project.media === 'game' && asset.preview === 'image/png' && /\.png$/iu.test(asset.filename)
        ? `<form class="row station-control" action="${projectUrl}/missions/browser-assets">
          <input type="hidden" name="asset" value="${e(asset.id)}">
          <label>Station control<select name="control">${options(stationControls, suggestedControl)}</select></label>
          <button class="quiet">Try in Weather Signal</button>
        </form>` : ''}
    </div>
    ${original ? `<section class="panel"><h2>Compare original and replacement</h2>
      ${canInspect ? `<div class="detail-grid comparison-grid">
        <section><h3>Original · ${e(original.label)}</h3>${preview(original)}</section>
        <section><h3>Replacement · ${e(asset.label)}</h3>${preview(asset)}</section>
      </div>` : '<p>Image storage is unavailable on this host.</p>'}
      <p class="prose">${e(original.note)}</p>
      <div class="row"><a href="${index}/${e(original.id)}#decision-${e(original.decision_id)}">Open original change request</a>
      ${original.mission_id ? `<a href="${mission(original.mission_id)}">Open art revision mission</a>` : ''}</div>
    </section>` : ''}
    <div class="detail-grid studio-grid">
      ${!original || asset.credit || asset.rights ? `<section class="panel"><h2>${original ? 'Replacement credits' : 'Image under review'}</h2>
        ${original ? '' : canInspect ? preview(asset) : '<p>Image storage is unavailable on this host.</p>'}
        ${asset.credit || asset.rights ? `<dl class="asset-metadata">
          ${asset.credit ? `<dt>Credit</dt><dd>${e(asset.credit)}</dd>` : ''}
          ${asset.rights ? `<dt>Usage rights</dt><dd>${e(asset.rights)}</dd>` : ''}</dl>` : ''}
      </section>` : ''}
      <section class="panel"><h2>Art decision</h2>
        ${ready ? `<form method="post" action="${path}">
          <input type="hidden" name="previous" value="${e(asset.decision_id ?? '')}">
          ${area('note', 'What works or needs to change?', artNoteLimit)}
          <div class="row"><button class="action" name="decision" value="approved">Approve this image</button>
          <button class="quiet" name="decision" value="changes">Request changes</button></div>
        </form>` : asset.pinned ? '<p>Open Studio on the host that stores this image to review it.</p>' : '<p>Pin this version again to review it.</p>'}
        ${asset.decision === 'changes' && !asset.mission_id && ready ? `<h3>Plan the next version</h3>
          ${canDraft ? `<form method="post" action="${path}/draft">
            <input type="hidden" name="decisionId" value="${e(asset.decision_id)}">
            <label>Art &amp; Assets specialist<select name="roleId">
              ${artRoles}
            </select></label>
            ${completeReviews.length ? `<label>Completed image review<select name="inspectionId">
              <option value="">Use my change request</option>
              ${completeReviews.map(item => `<option value="${e(item.id)}">${e(item.specialist)} · ${e(item.goal)}</option>`).join('')}
            </select></label>` : ''}
            <p class="muted">The draft gives the specialist your review note and the exact Library version. The planning agent receives text.</p>
            <button class="action">Draft art revision mission</button>
          </form>` : `<p>Allow Plan for Local specialist conversations in <a href="${projectUrl}/missions">Missions</a> to draft the next version.</p>`}` : ''}
      </section>
    </div>
    ${(ready && asset.decision === 'changes') || replacements.length ? `<section class="panel"><h2>Replacement images</h2>
      ${ready && asset.decision === 'changes' ? `<form method="post" action="${path}/replace" enctype="multipart/form-data">
        <input type="hidden" name="decisionId" value="${e(asset.decision_id)}">
        ${input('label', 'Version label', 80)}
        <label>Replacement image<input type="file" name="image" accept=".png,.jpg,.jpeg,.webp" required></label>
        <p class="muted">Upload a PNG, JPEG or WebP up to 4 MiB to review alongside this image.</p>
        <details><summary>Credits and source</summary>
          <label>Credit<input name="credit" maxlength="200"></label>
          <label>Usage rights<input name="rights" maxlength="400"></label>
          <label>Source tool<input name="tool" maxlength="100"></label>
          <label>Source URL<input name="source" type="url" maxlength="2048"></label>
        </details>
        <button class="action">Upload replacement for review</button>
      </form>` : ''}
      ${replacements.length ? `<h3>Recent replacements</h3>
        <ul class="index">${replacements.map(item => `<li><a href="${index}/${e(item.id)}">${e(item.label)}</a></li>`).join('')}</ul>` : ''}
    </section>` : ''}
    ${ready || inspections.length ? `<section class="panel"><h2>Specialist image review</h2>
      ${ready && eligible && visionConfigured && canDraft ? `<form method="post" action="${path}/inspect">
        <label>Review specialist<select name="roleId">${artRoles}</select></label>
        ${area('question', 'What should the specialist look for?', artQuestionLimit)}
        <p class="muted">After approval, the configured local Ollama vision model sees this exact image.</p>
        <button class="action">Draft image review</button>
      </form>` : ready ? `<p>${!eligible ? 'Specialist image review accepts PNG, JPEG or WebP versions up to 4 MiB.'
        : !visionConfigured ? 'Enable a local Ollama vision model to draft an image review.'
          : `Allow Plan for Local specialist conversations in <a href="${projectUrl}/missions">Missions</a>.`}</p>` : ''}
      ${inspections.length ? `<h3>Recent image reviews</h3><ul class="index">${inspections.map(item => `<li>
        <a href="${mission(item.id)}">${e(item.goal)}</a>
        <p class="muted">${e(item.specialist)} · ${e(item.outcome ?? item.state)}</p></li>`).join('')}</ul>` : ''}
    </section>` : ''}
    <section class="panel"><h2>Decision history</h2>
      ${history.rows.length ? `<ol class="index">${history.rows.map(item => `<li id="decision-${e(item.id)}">
        <h3>${e(artDecisions[item.decision])}</h3><time class="muted" datetime="${e(item.created_at)}">${e(item.created_at.slice(0, 10))}</time>
        <p class="prose">${e(item.note)}</p>${item.mission_id ? `<a href="${mission(item.mission_id)}">Open art revision mission</a>` : ''}
      </li>`).join('')}</ol>` : '<p>No decisions saved for this image version.</p>'}
      ${artHistoryNavigation(path, history)}
    </section>`, 'studio');
}

function rehearsalPath(projectId, cameraId, scoreId) {
  const path = projectPath(projectId) + '/team/storyboard-artist/' + e(cameraId) + '/camera';
  return scoreId ? path + '?score=' + e(scoreId) : path;
}

function stageUse(base,filename,id,project,size,tool){
  const prefix=project?e(project)+' · ':'';
  if(size<=32*1024*1024&&/\.glb$/iu.test(filename)){
    const extra=filename==='performance.glb'&&performanceTools.includes(tool)?
      `<a href="${base}/film-stage?performance=${e(id)}">Film the performance</a>
       · <a href="${base}/actors/practice/game?performance=${e(id)}">Play the gesture</a> · `:
      (filename==='gesture.glb'||filename==='gesture-player.glb')&&tool==='GameBrain · Gesture transfer'?
        `<a href="${base}/film-stage?gesture=${e(id)}">Film this gesture</a> · `:'';
    return `<p>${prefix}${extra}<a href="${base}/film-stage?character=${e(id)}">Cast in a scene</a>
      · <a href="${base}/film-stage?piece=${e(id)}">Use as set piece</a></p>`;
  }
  if(size<=4*1024*1024&&/\.(?:png|jpe?g)$/iu.test(filename))return `<p>${prefix}<a href="${base}/film-stage?background=${e(id)}">Use as film background</a></p>`;
  return '';
}

function assetVersion(asset, version, projects, pins) {
  const path = `${assetPath(asset.id)}/versions/${e(version.id)}`;
  const linked = pins.filter(pin => pin.version_id === version.id);
  const choices = projects.filter(project => !linked.some(pin => pin.id === project.id));
  return `<article id="version-${e(version.id)}" class="panel revision">
    <header><h3>${e(version.label)}</h3><p class="muted">${e(version.filename)}</p></header>
    ${assetPreview(asset, version, path)}
    <p><a class="quiet" href="${path}/download">Download this version</a></p>
    ${version.rehearsal_project ? `<p>
      <a href="${rehearsalPath(version.rehearsal_project, version.camera_message, version.score_mission)}">Reopen camera rehearsal</a>
      · ${version.id === version.scene_version
        ? `<a href="${assetPath(version.mix_asset)}#version-${e(version.mix_version)}">Hear the matching film mix</a>`
        : `<a href="${assetPath(version.scene_asset)}#version-${e(version.scene_version)}">Open the matching Blender scene</a>`}
    </p>` : ''}
    ${version.art_project_id ? `<p><a href="${projectPath(version.art_project_id)}/art-direction/${e(version.id)}">Open Art Direction comparison</a></p>` : ''}
    ${version.task_id ? `<p><a href="${projectPath(version.project_id)}/missions/${e(version.mission_id)}#task-${e(version.task_id)}">${
      ({ handoff: 'Source specialist handoff', voice: 'Source voice mission', lyria: 'Source music mission', earshot: 'Source sound mission',
        'blender-model': 'Source Blender model mission', tripo: 'Source Tripo mission', higgsfield: 'Source Higgsfield mission',
        sorceress: 'Source Sorceress mission', 'google-image': 'Source Google image mission', kimodo: 'Source Kimodo mission',
        genie: 'Source Genie mission', motionbricks: 'Source MotionBricks mission' })[version.source_kind]
      ?? 'Source render mission'}</a></p>` : ''}
    ${version.blender_source_asset ? `<p>Pinned Blender source <a href="${assetPath(version.blender_source_asset)}#version-${e(version.blender_source_version)}">${e(version.blender_source_title)} · ${e(version.blender_source_label)}</a></p>` : ''}
    ${version.blender_motion_asset ? `<p>Pinned motion source <a href="${assetPath(version.blender_motion_asset)}#version-${e(version.blender_motion_version)}">${e(version.blender_motion_title)}</a></p>
      ${version.blender_motion_rights ? `<p>Motion usage rights · ${e(version.blender_motion_rights)}</p>` : ''}` : ''}
    ${version.nedo_kit_asset ? `<p><a href="${assetPath(version.nedo_kit_asset)}#version-${e(version.nedo_kit_version)}">Source deformation kit</a></p>` : ''}
    ${version.gameplay_revision_id ? `<p><a href="${projectPath(version.gameplay_project_id)}/revisions/${e(version.gameplay_revision_id)}/gameplay">Source revision · ${e(version.gameplay_revision_label)}</a>
      · ${version.gameplay_duration.toFixed(2)} s</p>
      ${linked.some(pin => pin.id === version.gameplay_project_id) ? `<form class="row" method="post" action="${projectPath(version.gameplay_project_id)}/revisions/${e(version.gameplay_revision_id)}/gameplay/cut">
        <input type="hidden" name="versionId" value="${e(version.id)}">
        <label>Cut format<select name="format">${options(cutFormats)}</select></label>
        <button class="action">Open as editable cut</button>
        <a href="${projectPath(version.gameplay_project_id)}/playtest-trailers/new/${e(version.id)}">Make a trailer</a>
        <a href="${projectPath(version.gameplay_project_id)}/marketing/announcement?trailer=${e(version.id)}">Use as announcement trailer</a>
      </form>` : ''}` : ''}
    <dl class="asset-metadata">
      ${version.credit ? `<dt>Credit</dt><dd>${e(version.credit)}</dd>` : ''}
      ${version.rights ? `<dt>Usage rights</dt><dd>${e(version.rights)}</dd>` : ''}
      ${version.tool ? `<dt>Source tool</dt><dd>${e(version.tool)}</dd>` : ''}
      ${version.flow_metadata_asset ? `<dt>Flow metadata</dt>
        <dd><a href="${assetPath(version.flow_metadata_asset)}#version-${e(version.flow_metadata_version)}">View paired metadata</a></dd>` : ''}
      ${version.earth_source_asset ? `<dt>Earth Studio source</dt>
        <dd><a href="${assetPath(version.earth_source_asset)}#version-${e(version.earth_source_version)}">View original tracking JSON</a></dd>` : ''}
      ${version.motion_source_asset ? `<dt>Motion source</dt>
        <dd><a href="${assetPath(version.motion_source_asset)}#version-${e(version.motion_source_version)}">View original BVH</a></dd>` : ''}
      ${version.source ? `<dt>Source</dt><dd><a href="${e(version.source)}" rel="noreferrer" target="_blank">Open source ↗</a></dd>` : ''}
      <dt>File size</dt><dd>${e(formatBytes.format(version.size))} bytes</dd>
      <dt>SHA-256</dt><dd><code>${e(version.sha256)}</code></dd>
    </dl>
    ${linked.length ? `<p>Used in ${linked.map(pin => `<a href="${projectPath(pin.id)}#project-assets">${e(pin.title)}</a>`).join(', ')}</p>` : ''}
    ${linked.map(pin=>stageUse(projectPath(pin.id),version.filename,version.id,pin.title,version.size,version.tool)).join('')}
    ${version.source_kind === 'earshot' ? linked.map(pin => {
      const base = projectPath(pin.id);
      const game = projects.find(project => project.id === pin.id)?.media === 'game';
      return `<p>${e(pin.title)} · <a href="${base}/content">Add to a cut as a sound effect</a>
        ${game ? ` · <a href="${base}/missions/browser-assets?asset=${e(version.id)}">Use in browser build</a>` : ''}</p>`;
    }).join('') : ''}
    ${choices.length ? `<form method="post" action="${path}/pin">
      <label>Project<select name="projectId">${options(Object.fromEntries(choices.map(project => [project.id, project.title])))}</select></label>
      <button class="quiet">Pin this version</button>
    </form>` : ''}</article>`;
}

export function assetPage({ asset, versions, projects: pins }, projects, canImport) {
  const path = assetPath(asset.id);
  return layout(asset.title, `
    <div class="hero"><a class="back" href="/studio/library">← Library</a><h1>${e(asset.title)}</h1>
      <p>${e(assetKinds[asset.kind])}</p></div>
    <div class="detail-grid studio-grid"><section><h2>Versions</h2>
      ${versions.map(version => assetVersion(asset, version, projects, pins)).join('')}
    </section>${canImport ? `<section class="panel"><h2>Add a version</h2>${libraryForm(`${path}/versions`, false)}</section>` : ''}</div>`, 'studio');
}

function sessionTime(value) {
  const date = new Date(value);
  return `<time datetime="${e(date.toISOString())}">${e(formatPostTime.format(date))}</time>`;
}

export function sessionsPage(sessions, currentId) {
  return layout('Signed-in devices', `
    <div class="hero"><a class="back" href="/studio">← Studio</a><h1>Signed-in devices</h1>
    <p>Each browser has its own session. Sign out a device to end its current access.</p></div>
    <ul class="index">${sessions.map(session => {
      const current = session.id === currentId;
      const action = current ? '/studio/sign-out' : `/studio/sessions/${e(session.id)}/revoke`;
      return `<li class="device-row"><div><h3>${e(session.device)}</h3>
      <p class="muted">${current ? 'This browser · ' : ''}Signed in ${sessionTime(session.startedAt)} · Expires ${sessionTime(session.expiresAt)}</p></div>
      <form method="post" action="${action}"><button class="quiet" aria-label="Sign out ${e(session.device)}">Sign out</button></form></li>`;
    }).join('')}</ul>`, 'studio');
}

function godotReleaseReceiptPanel(receipt) {
  if (!receipt) return '';
  return `<h4>Godot release receipt</h4>
    <p>Godot ${e(receipt.version)} · ${e(receipt.preset)} · Smoke test ${e(receipt.smoke.resource)}</p>
    <p>Staged source SHA-256 <code class="preview-hash">${e(receipt.sourceSha256)}</code></p>
    <p>Receipt SHA-256 <code class="preview-hash">${e(receipt.receiptSha256)}</code></p>`;
}

function buildEvidencePanel(build, { ios_checked_at: iosCheckedAt, play_checked_at: playCheckedAt }) {
  if (build.kind === 'apple-distribution') {
    return `<details><summary>Verified App Store Connect build</summary>
      <p><code>${e(build.bundleId)}</code> · Version ${e(build.version)} · Build ${e(build.buildNumber)}</p>
      <p>iOS · ${e(iosChannels[build.channel])} · Upload checked <time datetime="${e(build.checkedAt)}">${e(build.checkedAt.slice(0, 10))}</time></p>
      ${build.ipa ? `<p>IPA matched the Apple upload · ${e(formatBytes.format(build.ipa.size))} bytes<br>SHA-256 <code class="preview-hash">${e(build.ipa.sha256)}</code></p>` : ''}
      ${iosCheckedAt ? `<p>Distribution confirmed at publication <time datetime="${e(iosCheckedAt)}">${e(iosCheckedAt.slice(0, 10))}</time>.</p>` :
        '<p>Studio rechecks Apple’s distribution status when you publish.</p>'}</details>`;
  }
  if (build.kind === 'android-apk') {
    const obbs = build.steamObbs ?? [];
    return `<details><summary>Verified Android release APK</summary>
      ${build.networkBuild ? `<p>Build worker ${e(build.networkBuild.worker)}</p>` : ''}
      <p><code>${e(build.applicationId)}</code> · Version code ${e(build.versionCode)} · Android API ${e(build.minSdk)} minimum / ${e(build.targetSdk)} target</p>
      <p>${e(formatBytes.format(build.apk.size))} bytes${build.abis.length ? ' · ' + e(build.abis.join(', ')) : ''}</p>
      <p>Signing certificate SHA-256 <code class="preview-hash">${e(build.certificateSha256)}</code></p>
      <p>APK SHA-256 <code class="preview-hash">${e(build.apk.sha256)}</code></p>
      ${godotReleaseReceiptPanel(build.godotRelease)}
      ${obbs.length ? `<h4>Steam expansion files</h4><ul class="artifact-list">${obbs.map(file =>
        `<li><code>obb/${e(file.name)}</code> · ${e(formatBytes.format(file.size))} bytes<br>SHA-256 <code class="preview-hash">${e(file.sha256)}</code></li>`).join('')}</ul>` : ''}
      </details>`;
  }
  if (build.kind === 'android-bundle') {
    return `<details><summary>Verified Android App Bundle</summary>
      ${build.networkBuild ? `<p>Build worker ${e(build.networkBuild.worker)}</p>` : ''}
      <p><code>${e(build.applicationId)}</code> · Version code ${e(build.versionCode)} · Android API ${e(build.minSdk)} minimum / ${e(build.targetSdk)} target</p>
      <p>Bundletool ${e(build.bundletoolVersion)} · ${e(formatBytes.format(build.bundle.size))} bytes</p>
      <p>Upload certificate SHA-256 <code class="preview-hash">${e(build.certificateSha256)}</code></p>
      <p>Bundle SHA-256 <code class="preview-hash">${e(build.bundle.sha256)}</code></p>
      ${godotReleaseReceiptPanel(build.godotRelease)}
      ${playCheckedAt ? `<p>Google Play production confirmed at publication <time datetime="${e(playCheckedAt)}">${e(playCheckedAt.slice(0, 10))}</time>.</p>` :
        build.googlePlay ? '<p>Studio checks the completed Google Play production release and uploaded bundle when you publish.</p>' : ''}
    </details>`;
  }
  if (build.kind === 'portable-engine') {
    const simulator = build.iosSimulator;
    const archive = build.iosArchive;
    return `<details><summary>${e(build.engine)} ${e(build.version)} · Portable ${e(build.action)} evidence</summary>
      ${build.networkBuild ? `<p>Build worker ${e(build.networkBuild.worker)}</p>` : ''}
      ${simulator ? `<p>iOS Simulator startup passed on ${e(simulator.device.name)} · iOS ${e(simulator.runtime.version)} · ${e(simulator.architecture)}.</p>
        <p><code>${e(simulator.bundleId)}</code> · Version ${e(simulator.version)} · Build ${e(simulator.buildNumber)} · Simulator SDK ${e(simulator.sdk)}</p>` : ''}
      ${simulator?.playtest ? `<p>iOS Simulator playtest passed.</p><ul>${simulator.playtest.tests.map(test => `<li><code>${e(test)}</code></li>`).join('')}</ul>` : ''}
      ${archive ? `<p>Unsigned iOS device archive · ${e(archive.architecture)} · ${e(archive.configuration)}</p>
        <p><code>${e(archive.bundleId)}</code> · Version ${e(archive.version)} · Build ${e(archive.buildNumber)} · Device SDK ${e(archive.sdk)}</p>` : ''}
      ${archive?.godot ? `<p>Godot preset <code>${e(archive.godot.preset)}</code> · Xcode ${e(archive.godot.xcode)}</p>
        <p>Smoke test <code>${e(archive.godot.smoke)}</code> passed. Packed game SHA-256 <code class="preview-hash">${e(archive.godot.packSha256)}</code></p>` : ''}
      ${build.godotDesktop ? `<p>${e(build.godotDesktop.preset)} · ${e(build.desktopLauncher.architecture)} · Headless startup passed${build.godotDesktop.boot.xrMode === 'off' ? ' with XR disabled' : ''}.</p>
        <p>Smoke test <code>${e(build.godotDesktop.smoke)}</code> and startup marker <code>${e(build.godotDesktop.boot.marker)}</code></p>` : ''}
      ${build.godotDesktop?.macOS ? `<p>Ad hoc signature verified · Bundle <code>${e(build.godotDesktop.macOS.bundleId)}</code></p>
        <p>macOS template SHA-256 <code class="preview-hash">${e(build.godotDesktop.macOS.templateSha256)}</code></p>` : ''}
      <p>${e(build.platform)} · ${e(build.inputs.count)} declared source files</p>
      <p>Source SHA-256 <code class="preview-hash">${e(build.inputs.sha256)}</code></p>
      ${build.inputs.contentSha256 ? `<p>Shared source content SHA-256 <code class="preview-hash">${e(build.inputs.contentSha256)}</code></p>` : ''}
      ${build.probe ? `<p>Version probe <code>${e(build.probe.line)}</code></p>` : build.unrealDesktop ?
        `<p>Build.version SHA-256 <code>${e(build.unrealDesktop.versionSha256)}</code></p>` : ''}
      ${build.testedEditorBatch ? `<p>Packaged from the source verified by ${build.testedEditorBatch.length} editor reports.</p>`
        : build.testedEditor ? '<p>Packaged from the source verified by the attached editor report.</p>' : ''}
      <ul>${build.checks.map(check => `<li>${e(check.tool)} · ${e(check.line || 'Command completed')}</li>`).join('')}</ul>
      ${build.artifacts.length ? `<ul class="artifact-list">${build.artifacts.map(file =>
        `<li>${e(file.path)} · ${e(formatBytes.format(file.bytes))} bytes<br>SHA-256 <code>${e(file.sha256)}</code></li>`).join('')}</ul>` : ''}
      </details>`;
  }
  const platform = { linux: 'Linux', windows: 'Windows', android: 'Android' }[build.platform];
  return `<details><summary>Build files matched the manifest</summary>
    <p>Godot ${e(build.version)} · ${e(platform)} ${e(build.architecture)} · ${e(build.preset)}</p>
    <p>Files checked <time datetime="${e(build.checkedAt)}">${e(build.checkedAt.slice(0, 10))}</time>.</p>
    <p>Smoke test <code>${e(build.smoke.resource)}</code> passed.</p>
    ${build.platform === 'android' ? `<p>Signed debug APK · <code>${e(build.application.id)}</code> · Emulator startup on Android API ${e(build.boot.api)}.</p>
      <p>Certificate SHA-256 <code>${e(build.application.certificateSha256)}</code></p>`
      : `<p>Headless packaged startup passed with a ${e(build.boot.frameLimit)}-frame limit${build.boot.xrMode === 'off' ? ' and XR disabled' : ''}.</p>`}
    <p>Startup marker <code>${e(build.boot.marker)}</code></p>
    <ul class="artifact-list">${build.artifacts.map(file => `<li>${e(file.path)} · ${e(formatBytes.format(file.bytes))} bytes<br>
      SHA-256 <code>${e(file.sha256)}</code></li>`).join('')}</ul>
  </details>`;
}

const editorNames = { unity: 'Unity', unreal: 'Unreal Engine' };

function editorTestPanel(test, path) {
  return `<details><summary>${e(editorNames[test.engine])} editor tests · ${e(test.passed)} passed</summary>
    <p>${e(test.version)} · ${e(test.mode)} · ${e(test.suite)}</p>
    ${test.warnings ? `<p>${e(test.warnings)} test(s) passed with warnings.</p>` : ''}
    ${test.stagedChange ? `<p>Tested staged replacement <code>${e(test.stagedChange.file.path)}</code>.</p>
      <p>Candidate source SHA-256 <code>${e(test.candidateSha256)}</code></p>` : ''}
    <p>Report SHA-256 <code>${e(test.sha256)}</code></p>
    <p><a href="${path}/missions/${e(test.missionId)}">Open test mission</a></p></details>`;
}

function revisionStatus(revision) {
  if (revision.held) return 'Moderation hold';
  if (revision.listedTarget) return 'Current release destination';
  return revision.current ? 'Current public revision' :
    ({ accepted: 'Accepted', changes: 'Changes requested' }[revision.decision] ?? 'Awaiting review');
}

function experimentAction(base, test, open = '', label = 'Try this experiment') {
  if (!test) return '';
  const path = test.path ? outcomeUrl(base, test.revisionId, test.noteId) : base + '/comparisons?experiment=' + e(test.noteId);
  const last = test.latest;
  return `<a class="quiet" ${open} href="${path}">${e(label)}</a>
    ${last ? `<a ${open} href="${base}/comparisons/${e(last.id)}">${e(last.label)} · ${e(comparisonVerdicts[last.verdict] ?? 'Awaiting your verdict')}</a>` : ''}`;
}

export function originalCheck(base, test) {
  return base + '/canvas?' + (test.crewTest ? 'try=' + e(test.missionId) + '&amp;result=' + e(test.crewTest.resultId)
    : 'recheck=' + e(test.missionId));
}

export function experimentSummary(base, test, showQuestion = false) {
  if (test.direction) return `<div class="experiment" data-experiment>
    <p class="experiment-by">${e(test.label)} · Check by ${e(test.lead)}</p>
    ${showQuestion ? `<p><strong>${e(test.question)}</strong></p>` : ''}
    <p><strong>Your direction</strong>${test.crewTest ? '' : ' · Started from ' + e(test.contributor ?? 'Main Studio Agent')}</p>
    <p class="prose">${e(test.direction)}</p>
    ${test.change !== test.direction ? `<details><summary>Original suggestion</summary><p class="prose">${e(test.change)}</p></details>` : ''}
    <p><strong>Check both versions</strong> · ${e(test.repeat)}</p>
    <div class="row"><a href="${originalCheck(base, test)}" target="_blank" rel="noopener">Try the original ↗</a>
      ${test.comparisonId ? `<a href="${base}/comparisons/${e(test.comparisonId)}">Previous comparison</a>` : ''}
      <a href="${base}/missions/${e(test.missionId)}">${test.crewTest ? 'Team test' : 'Team discussion'}</a></div></div>`;
  const [change, ...explanation] = test.kind === 'game' ? test.change.split(/(?<=\.) /u) : [test.change];
  return `<div class="experiment" data-experiment>
    <p class="experiment-by">${e(test.lead)} · ${e(test.label)}${test.ms === null ? '' : ' · ' + (test.ms / 1000).toFixed(3) + ' s'}</p>
    ${showQuestion ? `<p><strong>${e(test.question)}</strong></p>` : ''}
    <p><strong>Try</strong> · ${e(change)}</p>
    <p>${e(test.repeat)}${test.timing ? ' ' + e(test.timing) : ''}</p>
    <details><summary>Your note and the team’s reasoning</summary>
      <p class="prose">You noticed “${e(test.observation)}”</p>
      ${explanation.length ? `<p>${e(explanation.join(' '))}</p>` : ''}
      <div class="row"><a href="${base}/canvas?note=${e(test.noteId)}">Reopen observation</a>
        <a href="${base}/missions/${e(test.missionId)}">Team discussion</a></div>
    </details></div>`;
}

function directionBuildPanel(base, experiment) {
  const { scope, tools, steps, profile, runs } = experiment.build;
  const builders = webBuilders(scope, tools);
  const enabled = builders.length && tools.qa && canRunBrowserQa(scope) && scope.actions.includes('build');
  const canEdit = enabled && tools.canRepair && scope.actions.includes('plan') && scope.agents.includes(sourceSpecialist.id);
  const replay = steps?.length && { profile, plan: steps.map(step => browserQaStep(step)).join('\n') };
  return `<details class="panel feedback" id="direction-build"${experiment.build.open ? ' open' : ''}><summary>Build and compare from your workspace</summary>
    ${runs.length ? `<details><summary>Recent missions (${runs.length})</summary><ul class="index">${runs.map(run =>
      `<li><a href="${base}/missions/${e(run.id)}">Build ${e(run.id.slice(0, 8))} · ${e(run.state)}</a></li>`).join('')}</ul></details>` : ''}
    ${enabled ? `<form method="post" action="${base}/comparisons/${e(experiment.comparisonId)}/build">
      <input type="hidden" name="requestId" value="${randomUUID()}">
      <input type="hidden" name="scopeId" value="${e(scope.id)}">
      <input type="hidden" name="experimentNoteId" value="${e(experiment.noteId)}">
      <input type="hidden" name="baseline" value="${e(experiment.revisionId)}">
      <p>Studio builds a private copy of <code>${e(scope.workspace)}</code> and leaves your source untouched.</p>
      ${canEdit ? `<label hidden data-edit-choice><input type="checkbox" name="sourceEdit" value="yes"> Ask specialists to edit the copy</label>
        <fieldset hidden disabled data-edit-brief data-files-url="${base}/workbench/source-review/files">
          <legend>What the team receives</legend>
          <p>Local specialists see your brief and selected files. If the Main Studio Agent assigns the work, the team also sees project decisions.</p>
          ${experiment.direction.length > sourceReviewLimits.question ?
            `<p>Your saved direction is longer than the source brief. Choose one change and describe it in up to ${sourceReviewLimits.question} characters.</p>` : ''}
          ${area('question', 'Brief for the source team', sourceReviewLimits.question,
            experiment.direction.length <= sourceReviewLimits.question ? experiment.direction : '')}
          <label>Project file<textarea name="paths" data-single rows="2" required maxlength="${sourceReviewLimits.pathList}" placeholder="src/game.js"></textarea></label>
          ${sourcePicker(scope, tools)}
        </fieldset>` : ''}
      <p class="muted" data-prepared>Make the change in your engine first.${canEdit ? '' :
        ` To request an edit here, <a href="${base}/missions?agents=1#scope">enable local Source Review and allow Plan</a>.`}</p>
      ${builderFields(builders, 'Browser builder')}
      <p>${replay ? 'Review the steps from the original playtest.' : 'Write a short check with an expected result.'} QA runs these steps on ${e(experiment.label)} and the new export.</p>
      ${browserQaStepFields({ replay })}
      <p><strong>Check by ${e(experiment.lead)}</strong> · ${e(experiment.repeat)}</p>
      ${canEdit ? `<div hidden data-edit-run>
        <p>Your builder can run generated code with host permissions before you see it. Applying the edit needs separate approval.</p>
        <button class="action" disabled>${scope.mode === 'yolo' ? 'Edit and compare · Scoped YOLO' : 'Draft edit and comparison'}</button>
      </div>` : ''}
      <button class="action" data-prepared>${scope.mode === 'yolo' ? 'Build and compare · Scoped YOLO' : 'Draft build and comparison'}</button>
    </form>` : `<p><a href="${base}/missions?agents=1#scope">Set up the workspace</a> with Build for Vite, Godot Web or a portable browser export and Test for browser QA. You can also add a revision yourself.</p>`}
  </details>`;
}

export function comparisonIndex(project, revisions, history, experiment) {
  const base = projectPath(project.id);
  const path = base + '/comparisons';
  const versionOptions = options(Object.fromEntries(revisions.filter(r => r.id !== experiment?.revisionId)
    .map(r => [r.id, experiment ? r.label + ' · ' + r.id.slice(0, 8) : r.label])));
  const pageUrl = path + (experiment ? '?experiment=' + e(experiment.noteId) + '&amp;' : '?') + 'page=';
  return layout('Compare revisions', `
    <div class="${experiment ? 'experiment-heading' : 'hero'}"><a class="back" href="${base}#revisions">← ${e(project.title)}</a><h1>${experiment ? 'Try one change' : 'Compare revisions'}</h1></div>
    ${experiment ? `<section class="panel">${experimentSummary(base, experiment, true)}
      <div class="row">${experiment.editor ? `<a class="action" href="${base}/${experiment.editor}${e(experiment.noteId)}">${experiment.editor === 'prototype/' ? 'Revise this game' : 'Revise this moment'}</a>` : ''}
        ${revisions.length > 1 ? '<a class="quiet" href="#choose-version">Choose a version ↓</a>' : ''}
        <a href="${base}#revisions">Add a revision</a></div></section>` : ''}
    ${experiment?.build ? directionBuildPanel(base, experiment) : ''}
    <div class="detail-grid studio-grid"><section class="panel" id="choose-version"><h2>New comparison</h2>
      ${revisions.length >= 2 ? `<form method="post" action="${path}">
        <input type="hidden" name="id" value="${randomUUID()}">
        ${experiment ? `<input type="hidden" name="baseline" value="${e(experiment.revisionId)}">
          <input type="hidden" name="experimentNoteId" value="${e(experiment.noteId)}">
          <p>Original · ${e(experiment.label)} · ${e(experiment.revisionId.slice(0, 8))}</p>` :
          `<label>Baseline<select name="baseline" required><option value="">Choose a revision</option>${versionOptions}</select></label>`}
        <label>Candidate<select name="candidate" required><option value="">Choose a revision</option>${versionOptions}</select></label>
        ${experiment?.source === 'preview' && experiment.ms !== null ? `<label>Matching moment in the candidate, in seconds (optional)
          <input name="experimentTime" inputmode="decimal" maxlength="9"></label>
          <p class="muted">Leave blank to use the saved edit timing if available. A different cut can move the same picture.</p>` : ''}
        ${area('criterion', 'What should both revisions do well?', comparisonLimits.criterion, experiment?.question)}
        <button class="action">Open comparison</button></form>` : `<p><a href="${base}#revisions">Save two revisions</a> to compare them.</p>`}
    </section><section class="panel"><h2>Saved comparisons</h2>
      ${history.rows.length ? `<ul class="index">${history.rows.map(saved => `<li>
        <a href="${path}/${e(saved.id)}">${e(saved.baseline_label)} and ${e(saved.candidate_label)}</a>
        <p class="prose">${e(saved.criterion)}</p><p class="muted">${e(comparisonVerdicts[saved.verdict] ?? 'Awaiting verdict')}</p></li>`).join('')}</ul>`
        : '<p class="muted">No comparisons on this page.</p>'}
      ${history.page > 1 || history.hasOlder ? `<nav class="row" aria-label="Comparison history pages">
        ${history.page > 1 ? `<a href="${pageUrl}${history.page - 1}">Newer comparisons</a>` : ''}
        ${history.hasOlder ? `<a href="${pageUrl}${history.page + 1}">Older comparisons</a>` : ''}</nav>` : ''}
      ${experiment ? `<a href="${path}">All project comparisons</a>` : ''}
    </section></div>`, 'studio');
}

function chosenReplies(base, {missionId,quotes}) {
  return quotes.map(({author,postId,line,round})=>`<p class="prose"><a href="${base}/missions/${e(round??missionId)}#task-${e(postId)}"
    target="_blank" rel="noopener">${e(author)} ↗</a> · ${e(line)}</p>`).join('');
}

export function questionContext(base, post) {
  if(post.studio_work?.startsWith('opinion.')){
    const token=post.kind==='brief'?'brief.'+post.id:'mission.'+post.mission_id;
    const path=opinionPath(post.studio_work,token);
    return `<a class="lc-reference" href="${e(base+path)}">Second opinion · v${post.work_version}</a>`+discussionContext(base,post);
  }
  if(post.studio_work?.startsWith('connection.')){
    const token=post.kind==='brief'?'brief.'+post.id:'mission.'+post.mission_id;
    const path=challengePath(post.studio_work.slice('connection.'.length),token);
    return `<a class="lc-reference" href="${e(base+path)}">Story connection · v${post.work_version}</a>`+discussionContext(base,post);
  }
  if(post.studio_work?.startsWith('landing.')){
    const key=landingKey(post.studio_work);
    return `<a class="lc-reference" href="${e(base+landingPath(key))}">Landscape v${post.work_version} · Picture ${key.picture}</a>`+discussionContext(base,post);
  }
  if(post.studio_work?.startsWith('draftpair.')){
    const token=post.kind==='brief'?'brief.'+post.id:'mission.'+post.mission_id;
    return `<a class="lc-reference" href="${e(base+draftReturn(post.studio_work,token))}">Compare drafts · v${post.work_version}</a>`+discussionContext(base,post);
  }
  if(post.studio_work?.startsWith('passlead.')){
    const token=post.kind==='brief'?'brief.'+post.id:'mission.'+post.mission_id;
    return `<a class="lc-reference" href="${e(base+leadPath(post.studio_work,token))}">Lead comparison · v${post.work_version}</a>`+discussionContext(base,post);
  }
  if(post.studio_work?.startsWith('starter.')){
    const token=post.kind==='brief'?'brief.'+post.id:'mission.'+post.mission_id;
    return `<a class="lc-reference" href="${e(base+starterPath(post.studio_work,token))}">First pass · v${post.work_version}</a>`+discussionContext(base,post);
  }
  if(post.studio_work?.startsWith('variant.')){
    const token=post.kind==='brief'?'brief.'+post.id:'mission.'+post.mission_id;
    const path=choicePath(post.studio_work,token);
    return `<a class="lc-reference" href="${e(base+path)}">Compare settings · v${post.work_version}</a>`+discussionContext(base,post);
  }
  if(post.pitch_path&&post.studio_work?.startsWith('pitch.')){
    const token=post.kind==='brief'?'brief.'+post.id:'mission.'+post.mission_id;
    const path=post.pitch_path+'&discussion='+token+'#audience-team';
    return `<a class="lc-reference" href="${e(base+path)}">First audience · Draft ${post.work_version}</a>`+discussionContext(base,post);
  }
  if(post.improvement_path&&post.studio_work?.startsWith('improve.')){
    const token=post.kind==='brief'?'brief.'+post.id:'mission.'+post.mission_id;
    const path=post.improvement_path+'?discussion='+token+'#test-'+post.studio_work.slice(8);
    return `<a class="lc-reference" href="${e(base+path)}">Review test · v${post.work_version}</a>`+discussionContext(base,post);
  }
  if(post.studio_work?.startsWith('acting.')){
    const token=post.kind==='brief'?'brief.'+post.id:'mission.'+post.mission_id;
    const path=actingReturn(post.studio_work,token);
    return `<a class="lc-reference" href="${e(base+path)}">Rehearse a line · Scene ${post.work_version}</a>`+discussionContext(base,post);
  }
  if(post.studio_work?.startsWith('finish.')){
    const token=post.kind==='brief'?'brief.'+post.id:'mission.'+post.mission_id;
    const path=finishReturn(post.studio_work,token);
    return `<a class="lc-reference" href="${e(base+path)}">Compare finishes · Scene ${post.work_version}</a>`+discussionContext(base,post);
  }
  if(post.studio_work?.startsWith('detail.')){
    const token=post.kind==='brief'?'brief.'+post.id:'mission.'+post.mission_id;
    return `<a class="lc-reference" href="${base}/content/details/${e(post.studio_work.slice(7))}?discussion=${e(token)}#writing-team">Review playable choice · v${post.work_version}</a>`+discussionContext(base,post);
  }
  if(post.studio_work?.startsWith('recut.')){
    const token=post.kind==='brief'?'brief.'+post.id:'mission.'+post.mission_id;
    return `<a class="lc-reference" href="${e(base+recutPath(post.studio_work,token))}">Compare shot orders</a>`+discussionContext(base,post);
  }
  if(post.studio_work?.startsWith('join.')){
    const token=post.kind==='brief'?'brief.'+post.id:'mission.'+post.mission_id;
    const path=joinReturn(post.studio_work,token);
    return `<a class="lc-reference" href="${e(base+path)}">Edit rehearsal · ${post.work_version}</a>`+discussionContext(base,post);
  }
  if(post.studio_work?.startsWith('script.')){
    const token=post.kind==='brief'?'brief.'+post.id:'mission.'+post.mission_id;
    const path=scriptReturn(post.studio_work,token);
    return `<a class="lc-reference" href="${e(base+path)}">Screenplay notes · v${post.work_version}</a>`+discussionContext(base,post);
  }
  if(isReaderResponse(post.studio_work)){
    const key=post.kind==='brief'?'brief.'+post.id:'mission.'+post.mission_id;
    const path=readingPath(readingLink(post.studio_work),key);
    return `<a class="lc-reference" href="${e(base+path)}">Reader notes · Take ${post.work_version}</a>`+discussionContext(base,post);
  }
  if(post.studio_work?.startsWith('transition.')){
    const key=post.kind==='brief'?'brief.'+post.id:'mission.'+post.mission_id;
    const link=parseTransition(post.studio_work);
    return `<a class="lc-reference" href="${e(base+transitionPath(link,key))}">Transition notes · Choice ${armLabel(link.arm)} · Take ${post.work_version}</a>`+discussionContext(base,post);
  }
  if(post.studio_work?.startsWith('mix.')){
    const key=post.kind==='brief'?'brief.'+post.id:'mission.'+post.mission_id;
    const {mix,frame}=parseMixSubject(post.studio_work);
    return `<a class="lc-reference" href="${e(base+mixPath(post.studio_work,key))}">Mix notes · ${mix} · F${frame}</a>`+discussionContext(base,post);
  }
  if(post.studio_work?.startsWith('cut.')){
    const key=post.kind==='brief'?'brief.'+post.id:'mission.'+post.mission_id;
    const {take,cut}=parseCutSubject(post.studio_work);
    return `<a class="lc-reference" href="${e(base+cutReviewPath(take,cut,key))}">Cut notes · F${cut.frame} · Take ${post.work_version}</a>`+discussionContext(base,post);
  }
  if(post.studio_work?.startsWith('beat.')){
    const key=post.kind==='brief'?'brief.'+post.id:'mission.'+post.mission_id;
    return `<a class="lc-reference" href="${base}/story-lab/${e(post.studio_work.slice(5))}?discussion=${e(key)}#scene-notes">Scene notes · Take ${post.work_version}</a>`+discussionContext(base,post);
  }
  if(post.studio_work)return `<a class="lc-reference" href="${base}/canvas?studioWork=${e(post.studio_work)}">${e(post.work_label)} v${post.work_version}</a>`+discussionContext(base,post);
  if(post.recording_edit)return `<a class="lc-reference" href="${base}/canvas?recordingEdit=${e(post.recording_edit)}">Recording edit v${post.recording_version}</a>`+discussionContext(base,post);
  if(post.reference_set)return `<a class="lc-reference" href="${base}/canvas?referenceSet=${e(post.reference_set)}">Shot references v${post.reference_version}</a>`+discussionContext(base,post);
  const camera = post.camera_move ? `<a class="lc-reference" href="${base}/canvas?cameraMove=${e(post.camera_move)}&amp;frame=${post.camera_frame}">Camera v${post.camera_version} · Frame ${post.camera_frame}</a>` : '';
  return camera + discussionContext(base,post);
}

function discussionContext(base, post) {
  if (post.delegation) {
    const job = JSON.parse(post.delegation);
    const link = (id, name) => `<a href="${base}/missions/${e(post.mission_id)}#task-${e(id)}" target="_blank" rel="noopener">${e(name)} ↗</a>`;
    return `<p class="muted">Assigned by ${link(job.leadId, job.lead)}${job.previous ? ' · Follows ' + link(job.previousId, job.previous) : ''}</p>
      <p class="prose">${e(job.assignment)}</p>`;
  }
  if (post.reply_goal) return `<p class="muted">Re · ${e(post.reply_goal.slice(0, 90))}${post.reply_goal.length > 90 ? '…' : ''}</p>`;
  if (!post.question_source) return '';
  const { selection, author, missionId, postId, canvasReference, repeatFindingId, checkMissionId, comparisonId, recheckMissionId, revisionReview } = JSON.parse(post.question_source);
  if (selection) return `<details class="lc-excerpts"><summary>${selection.trial?'Selected suggestion':'Selected from '+selection.quotes.length+' replies'}</summary>
    ${chosenReplies(base,selection)}</details>`;
  if (revisionReview?.resultId) return `<a class="lc-reference" href="${base}/canvas?try=${e(revisionReview.testId)}&amp;result=${e(revisionReview.resultId)}" target="_blank" rel="noopener">${e(canvasReference.label)} · Saved test result ↗</a>`;
  if (checkMissionId) return `<a class="lc-reference" href="${base}/canvas?check=${e(checkMissionId)}">${e(canvasReference.label)} · Creator observation</a>`;
  if (repeatFindingId) return `<a class="lc-reference" href="${base}/workbench/${e(repeatFindingId)}#${canvasReference.source === 'First report' ? 'first' : 'repeat'}-review">${e(canvasReference.label)} · ${e(canvasReference.source)}</a>`;
  const view = canvasReference?.view;
  const review = comparisonId && view && !recheckMissionId;
  const target = review ? discussionUrl(base, comparisonId, canvasReference.revisionId, post.id) : base + '/canvas?question=' + e(post.id);
  return (comparisonId ? `<a class="lc-reference" href="${base}/comparisons/${e(comparisonId)}">Revision comparison</a> ` : '') +
    (missionId ? `<a class="lc-reference" href="${base}/missions/${e(missionId)}#task-${e(postId)}" target="_blank" rel="noopener">In reply to ${e(author)} ↗</a> ` : '') +
    (view ? `<a class="lc-reference" href="${target}"${review ? ` data-discussion="${e(post.id)}" target="_blank" rel="noopener"` : ''}>${review ? 'Team review · ' : ''}${e(canvasReference.label)}${view.ms === null ? '' : ' · ' + (view.ms / 1000).toFixed(3) + ' s'}</a>` : '');
}

export function releaseQuestion(base,step,scope,live=false){
  const open = live ? 'target="_blank" rel="noopener"' : '';
  return step.missionId ? `<a ${open} href="${base}/missions/${e(step.missionId)}">Open release check-in</a>`
    : scope ? `<form method="post" action="${base}/conversation/release-check" ${open}>
      <input type="hidden" name="scopeId" value="${e(scope.id)}">
      <input type="hidden" name="revisionId" value="${e(step.revisionId)}">
      <input type="hidden" name="key" value="${e(step.key)}">
      <p>Ask the ${e(step.lead)} and Main Studio Agent what to check first. Advice only.</p>
      <button class="quiet">${scope.mode === 'yolo' ? 'Run release check-in' : 'Draft release check-in'}</button>
    </form>` : '';
}

export function releaseStep(base, step, scope, live = false) {
  if (!step) return '';
  const open = live ? 'target="_blank" rel="noopener"' : '';
  const counts = `${step.drafts} ${step.drafts === 1 ? 'draft' : 'drafts'} · ${step.approved} approved`;
  return `<details class="release-step" data-step-key="${e(step.key)}">
    <summary>${e(step.label)} <span>· ${e(step.revision)}</span></summary>
    <div><p>${e(step.why)}</p>
      <div class="row"><a ${open} href="${e(step.href)}">${e(step.label)}</a>
        ${step.copyHref ? `<a ${open} href="${e(step.copyHref)}">${counts}</a>` : ''}
        ${step.source ? `<a ${open} href="${e(step.source)}">Writer handoff</a>` : ''}
      </div>
      ${releaseQuestion(base,step,scope,live)}
    </div></details>`;
}

function invitationAction(base, stage, note, open = '') {
  return ['copy', 'audience', 'placement'].includes(stage)
    ? `<a class="action" ${open} href="${base}/marketing/invitations/${e(note)}">Try new wording</a>` : '';
}

export function releaseHandoff(base, post, open = '') {
  if (post.reader_asset) return `<div class="row release-handoff"><a ${open}
    href="${base}/marketing/assets/${e(post.reader_asset)}/readers?mission=${e(post.discussion_id)}#team">Review audience responses</a></div>`;
  if (post.observation_note) return `<div class="row release-handoff">
    ${experimentAction(base, post.experiment, open)}
    ${post.author === 'Main Studio Agent' && post.kind === 'handoff' ? invitationAction(base, post.observation_stage, post.observation_note, open) : ''}
    ${post.note_revision ? `<a ${open} href="${base}/missions/${e(post.discussion_id)}">Review observation</a>`
      : `<a ${open} href="${base}/canvas?note=${e(post.observation_note)}">Reopen observation</a>`}
    <a ${open} href="${base}/missions/${e(post.original_check)}">Original check-in</a>
  </div>`;
  if (!post.launch_revision) return '';
  const id = e(post.launch_revision);
  const copy = post.review_copy || post.launch_copy;
  const discussion = post.review_copy ? '?mission=' + e(post.mission_id) + '#wording' : '';
  return `<div class="row release-handoff">
    ${post.rehearsal_path ? `<a ${open} href="${e(post.rehearsal_path)}#team-advice">Launch rehearsal · ${e(post.launch_label)}</a>`
      : post.kit_path ? `<a ${open} href="${e(post.kit_path)}#team-check">Teaser check · ${e(post.launch_label)}</a>` :
      `<a ${open} href="${base}/canvas?revision=${id}#lc-chat">${post.release_key ? 'Check current step' : 'Open version'} · ${e(post.launch_label)}</a>`}
    ${(!open || post.rehearsal_path) && post.check_lead ? `<a${open ? ' ' + open : ''} href="${base}/canvas?respond=${e(post.id)}#lc-chat">Answer in Canvas</a>` : ''}
    ${copy ? `<a ${open} href="${base}/marketing/assets/${e(copy)}/review${discussion}">Review wording</a>` : ''}
    </div>`;
}

export function planningEvidence(base, post) {
  if (!post.canvas_reference) return '';
  const { tests, label, view } = JSON.parse(post.canvas_reference);
  const results = view?.source === 'preview' ? view.ms === null ? 'Full preview' : (view.ms / 1000).toFixed(3) + ' s'
    : tests.length ? tests.map(test => (test.storyRun ?? test.profile) + ' ' + test.outcome).join(' · ') :
    'No browser checks supplied';
  return `<p class="muted">Planning reply · <a href="${base}/missions/${e(post.mission_id)}#canvas-evidence">${e(label)} · ${e(results)}</a></p>`;
}

export function workingChoice(base, working, action, revisionId, label) {
  return `<form method="post" data-working-choice action="${base}/canvas/working">
    <input type="hidden" name="expected" value="${e(working.key)}">
    <input type="hidden" name="revisionId" value="${e(revisionId)}">
    <input type="hidden" name="operation" value="${action}">
    <button class="quiet">${e(label)}</button></form>`;
}

export function momentPlayer(media, ms) {
  return `<div data-film-moment="${ms}">${media}
    <div class="row"><button class="quiet" type="button" data-jump disabled>Go to ${(ms / 1000).toFixed(3)} s</button>
      <button class="action" type="button" data-replay disabled>Replay with lead-in</button></div>
    <p class="muted" role="status"></p></div>`;
}

function comparisonPlayer(variant, role) {
  return `<iframe class="web-player" title="Play ${role.toLowerCase()} ${e(variant.label)}" src="${e(variant.src)}"
    sandbox="allow-scripts allow-pointer-lock" allow="fullscreen *; gamepad *" allowfullscreen referrerpolicy="no-referrer"></iframe>`;
}

function cuePlayback(changes, index) {
  if (!changes?.moves?.length) return '';
  return `<div class="row saved-cues" hidden>${changes.moves.map(({ name, starts }) =>
    `<button type="button" class="quiet" data-cue-start="${starts[index]}" disabled>Play from ${e(name.toLowerCase())} · ${(starts[index] / 1000).toFixed(3)} s</button>`).join('')}
    <span role="status"></span></div>`;
}

function comparisonVariant(base, variant, role, working, momentMs, screeningShown, playback, change, position) {
  const revision = `${base}/revisions/${e(variant.id)}`;
  const player = variant.videoAvailable && `<video class="review-video" aria-label="Watch ${role.toLowerCase()} ${e(variant.label)}" controls playsinline preload="metadata">
    <source src="${revision}/preview/media" type="${e(variant.media.type)}">
    ${captionTrack(variant.captions, revision + '/preview/captions')}
  </video>`;
  const displayName=position!=null&&variant.build?.cinematic?.placement?.trial&&role.startsWith('Moment ')
    ?variant.label.replace(/^[AB] · /u,''):variant.label;
  return `<section class="panel comparison-version"${position!=null?` id="play-${position}"`:''}>
    <h2>${role} <span class="${change ? 'cue-change' : 'muted'}">· ${e(change || displayName)}</span></h2>
    ${momentMs !== undefined ? (player ? momentPlayer(player, momentMs) : '<p>Video unavailable on this host.</p>') :
      screeningShown ? '' : variant.src ? comparisonPlayer(variant, role) : player || ''}
    ${player && !screeningShown && (momentMs !== undefined || !variant.src) ? playback : ''}
    ${change ? `<details><summary>Revision details and Canvas</summary><p>${e(variant.label)}</p>` : ''}
    <div class="row">
      ${variant.src ? `<a class="quiet" href="${revision}/play">Open player</a>` : ''}
      ${variant.videoAvailable ? `<a class="quiet" href="${revision}/preview">Open screening</a>` : ''}
      ${variant.url ? `<a class="quiet" href="${e(variant.url)}" target="_blank" rel="noreferrer">Open destination ↗</a>` : ''}
      <a class="quiet" href="${base}#revision-${e(variant.id)}">Revision evidence</a>
      ${working ? working.pinned && working.current.id === variant.id
        ? `<a href="${base}/canvas?revision=${e(variant.id)}">Open working version</a>`
        : workingChoice(base, working, 'keep', variant.id, 'Keep ' + role.toLowerCase() + ' on Canvas') : ''}
    </div>
    <p class="prose">${e(variant.notes)}</p>
    ${variant.build ? `<p class="muted">Web manifest SHA-256 <code class="preview-hash">${webBuildFingerprint(variant.build)}</code></p>` : ''}
    ${variant.build?.modelTrial ? modelTrialEvidence(base, variant.build.modelTrial) : ''}
    ${variant.media ? `<p class="muted">Preview SHA-256 <code class="preview-hash">${e(variant.media.sha256)}</code></p>` : ''}
    ${variant.nativeBuild ? `<p class="muted">${e([variant.nativeBuild.engine, variant.nativeBuild.version, variant.nativeBuild.platform]
      .filter(Boolean).join(' · '))}</p>` : ''}
    ${variant.mission ? `<p><a href="${base}/missions/${e(variant.mission.id)}">${e(variant.mission.title)}</a></p>` : ''}
    ${variant.models.length && !variant.build?.modelTrial ? `<details><summary>Recorded mission models</summary><ul class="artifact-list">
      ${variant.models.map(model => `<li>${e(model.specialist)} · ${e(model.provider)} ${e(model.name)}<br>
        <code>${e(model.digest)}</code></li>`).join('')}</ul></details>` : ''}
    ${change ? '</details>' : ''}
  </section>`;
}

function sceneAssignments(team) {
  if (!team) return '';
  return `<h4>${team.outline ? e(team.outline.title) : 'Parallel scene builders'}</h4>
    <ol class="artifact-list scene-assignments">${team.builders.map(({ ref, turn, note, elapsedMs, promptSha256 }, i) => `<li>
      <strong>${e(sceneRoles[i].label)} · ${e(sceneRoles[i].name)}</strong>
      ${note ? `<p>${e(note)}</p>` : ''}
      <p>${e(modelTrialProviders[ref.provider])} · ${e(ref.model)}${turn ? ` · ${(elapsedMs / 1000).toFixed(2)} s` : ''}</p>
      ${turn ? `<p>${e(turn.scene)}</p>
        <details><summary>Reveal solution and setback</summary>
          <p>${e(team.outline[sceneRoles[i].slot])}</p>
          <p><strong>Advance</strong> · ${e(turn.advance)}</p><p><strong>Mistake</strong> · ${e(turn.mistake)}</p>
          <p>${e(turn.setback)}</p></details>` : ''}
      <details><summary>Model${turn ? ' and prompt' : ''} fingerprints</summary>
        <p>Model <code class="preview-hash">${e(ref.digest)}</code></p>
        ${turn ? `<p>Prompt <code class="preview-hash">${e(promptSha256)}</code></p>` : ''}
      </details></li>`).join('')}</ol>`;
}

function modelTrialEvidence(base, trial) {
  return `${sceneAssignments(trial.sceneTeam)}<details><summary>${trial.sceneTeam ? 'Director · ' : ''}${e(modelTrialProviders[trial.provider])} · ${e(trial.model)} · ${(trial.elapsedMs / 1000).toFixed(2)} s ${trial.sceneTeam ? 'total' : 'generation'}</summary>
    <p>Model SHA-256 <code class="preview-hash">${e(trial.digest)}</code></p>
    <p>Prompt SHA-256 <code class="preview-hash">${e(trial.promptSha256)}</code></p>
    ${trial.slice ? `<p><a href="${base}/game-design/${e(trial.slice.designVersion)}">Game design · Version ${e(trial.slice.designVersion)}</a>
      · <a href="${base}/missions/${e(trial.slice.missionId)}">Source slice plan</a></p>` : ''}</details>`;
}

export function modelTrialPage(project, { brief, slice, models, permitted }) {
  const base = projectPath(project.id);
  const selectModels = options(Object.fromEntries(models.map(model => [model.id, model.label])));
  const title = slice ? 'Prototype the first playable slice' : 'Compare local models';
  const back = slice ? `${base}/missions/${e(slice.missionId)}` : `${base}#brief-${e(brief.id)}`;
  return layout(title, `
    <div class="hero"><a class="back" href="${back}">← ${slice ? 'Slice plan' : 'Project brief'}</a>
      <h1>${title}</h1><p>${e(project.title)}</p></div>
    <div class="detail-grid studio-grid"><section class="panel"><h2>${slice ? 'Shared build prompt' : 'Saved brief'}</h2>
      <p class="prose">${e(slice ? sliceTrialPrompt(slice) : brief.body)}</p></section>
    <section class="panel"><h2>Prototype trial</h2>
      ${models.length < 2 ? '<p>Configure two local trial models on the Studio host.</p>'
        : !permitted ? `<p><a href="${base}/missions?agents=1#scope">Allow Build for Local model prototype trial</a></p>`
        : `<form method="post" action="${base}/missions/model-trial">
          ${slice ? `<input type="hidden" name="sliceMissionId" value="${e(slice.missionId)}">`
            : `<input type="hidden" name="briefId" value="${e(brief.id)}">`}
          <label>Baseline model<select name="baseline" required><option value="">Choose a local model</option>${selectModels}</select></label>
          <label>Candidate model<select name="candidate" required><option value="">Choose a local model</option>${selectModels}</select></label>
          <p class="muted">Each model uses the same prompt to create a private single-file browser game.</p>
          <button class="action">Draft prototype trial</button></form>`}
    </section></div>`, 'studio');
}

function comparisonVideoExport(base, path, [baseline, candidate], { configured, scoped, sources, renders, canPin }) {
  const labels = Object.fromEntries(sources.map(source => [source.version_id, source.title + ' · ' + source.label]));
  const field = (name, role, variant) => `
    <label>${role} footage<select name="${name}Source" required>
      ${variant.media ? '<option value="preview">Saved revision preview</option>' : '<option value="">Choose a pinned video</option>'}
      ${options(labels)}</select></label>
    <label>${role} start (seconds)<input type="number" name="${name}Start" value="0" min="0" max="3600" step=".001" required></label>`;
  const haveFootage = (baseline.media || sources.length) && (candidate.media || sources.length);
  return `<section class="panel comparison-export"><h2>Comparison video</h2>
    ${configured ? !scoped ? `<p><a href="${base}/missions?agents=1#scope">Allow Render for the local FFmpeg worker</a></p>`
      : !haveFootage ? `<p><a href="/studio/library">Pin video footage</a> for each side to render the comparison.</p>`
      : `<details><summary>Draft MP4 export</summary><form method="post" action="${path}/render">
        ${input('title', 'Export title', 100)}
        <label>Layout<select name="format">${options(comparisonLayouts)}</select></label>
        <div class="detail-grid">${field('baseline', 'Baseline', baseline)}${field('candidate', 'Candidate', candidate)}</div>
        <label>Duration (seconds)<input type="number" name="duration" value="5" min=".5" max="30" step=".001" required></label>
        <label>Audio<select name="audio">${options(comparisonAudio)}</select></label>
        <button class="action">Draft comparison render</button>
      </form></details>` : ''}
    ${renders.length ? `<ul class="index">${renders.map(render => {
      const media = `${base}/content/renders/${e(render.id)}/preview`;
      return `<li><h3>${e(render.title)}</h3><p class="muted">${render.width} × ${render.height} · ${render.durationSeconds.toFixed(2)} s</p>
        <video class="review-video" controls playsinline preload="none" aria-label="${e(render.title)}" src="${media}"></video>
        <div class="row"><a class="quiet" href="${media}" download="comparison.mp4">Download MP4</a>
          <a class="quiet" href="${base}/missions/${e(render.mission_id)}">Render evidence</a>
          ${canPin ? `<form method="post" action="${path}/renders/${e(render.id)}/library">
            <button class="quiet">Save to Library</button></form>` : ''}</div></li>`;
    }).join('')}</ul>` : ''}</section>`;
}

function comparisonPlaytests(base, path, { configured, scope, runs }) {
  const scoped = scope?.agents.includes(browserQaSpecialist.id) && scope.actions.includes('test');
  return `<section class="panel" id="comparison-playtests"><h2>Shared browser playtest</h2>
    ${runs.length ? `<ul class="index">${runs.map(run => `<li>
      <a href="${base}/missions/${e(run.id)}">${run.state === 'draft' ? 'Review playtest mission' : 'Open playtest mission'}</a>
      <p>${e(browserQaProfiles[run.results[0]?.profile])}</p><ul>${run.results.map((result, index) => {
        const role = index === 0 ? 'Baseline' : 'Candidate';
        const outcome = result.state === 'completed' && result.outcome;
        return `<li>${role} · ${e(result.revisionLabel)} · ${e(outcome ? browserRetestResults[result.outcome] : runLabels[result.state] ?? 'Waiting to start')}
          ${outcome ? `<a href="${browserReportLink(base, result.revisionId, result.deliveryId)}">${role} report</a>` : ''}</li>`;
      }).join('')}</ul></li>`).join('')}</ul>` : ''}
    ${configured ? scoped ? `<details><summary>Draft the same checks for both revisions</summary>
      <form method="post" action="${path}/playtest">
        <input type="hidden" name="scopeId" value="${e(scope.id)}"><input type="hidden" name="requestId" value="${randomUUID()}">
        ${browserQaStepFields()}
        <button class="action">Draft comparison playtest</button>
      </form></details>` : `<p><a href="${base}/missions?agents=1#scope">Allow Test for the Browser Playtest Specialist</a>.</p>` : ''}
  </section>`;
}

function comparisonStartupChecks(base, path, [baseline, candidate], { platform, scope, runs }) {
  const eligible = [baseline, candidate].every(variant => desktopStartupTarget(variant.nativeBuild, platform, process.arch));
  if (!eligible && !runs.length) return '';
  const scoped = scope?.agents.includes(desktopStartupSpecialist.id) && scope.actions.includes('test');
  return `<section class="panel" id="comparison-startup"><h2>Shared desktop startup check</h2>
    ${runs.length ? `<ul class="index">${runs.map(run => {
      const mission = `${base}/missions/${e(run.id)}`;
      return `<li><a href="${mission}">${run.state === 'draft' ? 'Review startup mission' : 'Open startup mission'}</a>
        <p>Expected line <code class="preview-hash">${e(run.results[0]?.marker)}</code></p>
        <ul>${run.results.map((result, index) => {
          const role = index === 0 ? 'Baseline' : 'Candidate';
          const outcome = result.state === 'completed' && result.outcome;
          return `<li>${role} · ${e(outcome ? (outcome === 'passed' ? 'Passed' : 'Failed') : runLabels[result.state] ?? 'Waiting to start')}
            <a href="${mission}#task-${e(result.taskId)}">${role} startup evidence</a></li>`;
        }).join('')}</ul></li>`;
    }).join('')}</ul>` : ''}
    ${!eligible ? '' : scoped ? `<details><summary>Draft startup checks for both packages</summary>
      <form method="post" action="${path}/desktop-startup">
        <input type="hidden" name="scopeId" value="${e(scope.id)}"><input type="hidden" name="requestId" value="${randomUUID()}">
        <p>Both reviewed players must report this line and exit cleanly.</p>
        ${input('expectedLog', 'Expected startup log line', desktopStartupMarkerLimit)}
        <button class="action">Draft comparison startup check</button>
      </form></details>` : `<p><a href="${base}/missions?agents=1#scope">Allow Test for the local desktop startup tester</a>.</p>`}
    </section>`;
}

function outcomeUrl(base, revisionId, noteId) {
  return base + '/revisions/' + e(revisionId) + '/outcomes' + (noteId ? '?note=' + e(noteId) : '');
}

function outcomeVideo(src, scene, title) {
  const captions = scene.captions;
  return `<video class="review-video" aria-label="${e(title)}" src="${e(src + scene.clip)}" controls playsinline preload="metadata">
    ${captions ? `<track kind="captions" src="${e(src + captions.path)}" srclang="${e(captions.language)}" label="${e(captions.label)}" default>` : ''}
    </video>`;
}

function holdComparison(base, { note, before, after, hold }, baseline, candidate, experiment) {
  const ref = before.reference;
  const version = (title, variant, path) => {
    const timing = path.reference.mode === 'after' ? 'hold ' + path.reference.seconds + 's' : 'until cut';
    const cue = path.reference.mode === 'during' ? 'Choose while the shot plays. The next shot starts at the cut.' : outcomeTiming(path.reference);
    return `<button type="button" class="quiet" data-src="${e(variant.src)}" data-timing="${e(cue)}">${title} · ${timing}</button>`;
  };
  return `<section id="compare-outcomes" class="outcome-review hold-comparison" aria-label="Compare choice timing">
    <a href="${outcomeUrl(base, note.revision_id, note.brief_id)}">← Original direction and team</a>
    <h1>How long should the shot hold?</h1>
    <p class="prose">${e(observation(note))}</p>
    ${experiment?.crewTest ? `<a href="${originalCheck(base, experiment)}" target="_blank" rel="noopener">Return to your attempt ↗</a>` : ''}
    <p>In “${e(ref.from)}”, try <strong>${e(ref.action)}</strong>. Play again without choosing.
      Can you read the options in time? Listen for a pause that feels too long.</p>
    <div data-hold-player class="row">
      ${version('Original', baseline, before)}${version('Copy', candidate, after)}
    </div>
    <p role="status" data-hold-timing></p>
    <div data-hold-screen></div>
    ${hold.original || hold.latest ? `<div class="hold-responses"><strong>Reported on this path · ${ref.trigger === 'wait' ? 'Waited' : 'Chose “' + e(ref.action) + '”'}</strong>
      <p>Original · ${reactions[hold.original] ?? 'No linked response'}</p>
      <p>Copy · ${hold.latest ? reactions[hold.latest] + ' (latest)' : 'No matching response yet'}</p></div>` : ''}
    <div class="row"><a href="${base}/revisions/${e(baseline.id)}/first-choice?comparison=${e(hold.id)}">Original viewers</a>
      <a href="${base}/revisions/${e(candidate.id)}/first-choice?comparison=${e(hold.id)}">${hold.latest ? 'View copy responses' : 'Invite a viewer to the copy'} →</a></div>
    <p class="muted">The picture, sound and destinations match. Switching versions restarts the film. Your verdict stays private.</p>
    <script defer src="/film-outcome.js"></script>
  </section>`;
}

function outcomeComparison(base, { note, before, after, hold }, baseline, candidate, changes, experiment) {
  if (hold) return holdComparison(base, { note, before, after, hold }, baseline, candidate, experiment);
  const version = (title, variant, path) => `<article class="panel" data-outcome-clip><span class="eyebrow">${title} · ${e(variant.label)}</span>
    ${outcomeVideo(variant.src, path.to, title + ' outcome')}
    ${cuePlayback(changes, variant === baseline ? 0 : 1)}
    <h3>${e(outcomeLabel(path.reference))}</h3>
    <p>${e(outcomeTiming(path.reference))}</p>
    <a href="${base}/revisions/${e(variant.id)}/play">Play ${title.toLowerCase()} from the start</a></article>`;
  return `<section class="outcome-review" id="compare-outcomes" aria-label="Compare outcomes">
    <a href="${outcomeUrl(base, note.revision_id, note.brief_id)}">Original outcome note</a>
    <blockquote class="prose">${e(observation(note))}</blockquote>
    <div data-outcome-replay hidden>
      <button type="button" class="quiet">Replay baseline</button>
      <button type="button" class="quiet">Replay candidate</button>
      <span role="status"></span>
    </div>
    ${version('Baseline', baseline, before)}${version('Candidate', candidate, after)}
    <script defer src="/film-outcome.js"></script>
    <p>${before.to.sha256 === after.to.sha256 ? 'Both outcomes use the same video file.' : 'The outcome video files differ.'}
      ${before.reference.trigger !== after.reference.trigger ? 'The trigger changed. One version requires a choice and the other follows silence.' : ''}
      Play each film to check the transition in context.</p></section>`;
}

export function savedDirectionPanel(projectId, missionId, notes, { inline, copy, recut, prototype, workspace, crewResult }) {
  const base = projectPath(projectId);
  const link = (url, label) => `<a href="${url}" target="_blank" rel="noopener">${e(label)} ↗</a>`;
  const row = ({ noteId, revisionId, direction, contributor, optionIndex, result, latest, outcome, copyId, work, check, ms }) => {
    const note = e(noteId);
    const experiment = optionIndex === null;
    const path = outcome && outcomeUrl(base, revisionId, noteId);
    const start = contributor ?? 'Main Studio Agent';
    const actions = [];
    if (work) {
      const state = work.state === 'draft' ? 'Review draft' : !work.next ? 'Mission complete'
        : work.state === 'paused' ? 'Paused' : runLabels[work.next.status] ?? 'Next';
      actions.push(link(base + '/missions/' + e(work.id), state + (work.next ? ' · ' + work.next.specialist : '')));
    }
    if (latest && !check) actions.push(link(base + '/comparisons/' + e(latest.id),
      (latest.verdict ? 'Review verdict · ' : 'Compare · ') + latest.label));
    if (result?.movieId) actions.push(link(path + '&amp;candidate=' + e(result.movieId), 'Compare playable versions'));
    else if (result && outcome) actions.push(link(base + '/content/renders/' + e(result.renderId) + '/preview', 'Watch rendered scene'));
    else if (result) actions.push(link(base + '/canvas?revision=' + e(result.id), copyId ? 'Watch rendered cut' : 'Play new version'));
    if (copyId) actions.push(link(base + '/content/cuts/' + e(copyId), 'Reopen your copy'));
    if (prototype) actions.push(link(base + '/prototype/' + note, 'Revise this game'));
    if (experiment && workspace) actions.push(link(base + '/comparisons?experiment=' + note + '&amp;build=1#direction-build', 'Build and compare'));
    if (outcome) actions.push(link(path, 'Review saved path'));
    else if (recut && !copyId) actions.push(link(base + '/content?note=' + note, 'Direct two cuts'));
    else if (!prototype && !copyId) actions.push(link(base + '/canvas?note=' + note, 'Open saved note'));
    if (crewResult && !prototype && !recut && !outcome) actions.push(link(base + '#revisions', 'Add a revision'));
    if (experiment && !workspace && !outcome && (crewResult || !copyId && !recut)) {
      actions.push(link(base + '/comparisons?experiment=' + note, 'Compare a revision'));
    }
    const tools = `${experiment && copy && !copyId ? copyScreeningAction(base, { noteId, path: outcome }, null, true) : ''}
      ${outcome && result && !result.movieId ? '<p>Reopen the copy to try this scene in a new private movie.</p>' : ''}
      <div class="row">${actions.join(' ')}</div>`;
    return `<article tabindex="-1" data-saved-note="${note}">
      <p><strong>${check ? 'Your direction' + (ms === null ? '' : ' · ' + (ms / 1000).toFixed(3) + ' s') :
        'Started from ' + e(start)}${experiment ? '' : ' · Option ' + (optionIndex + 1)}</strong></p>
      <p class="prose">${e(direction)}</p>
      ${outcome ? `<p class="muted">${e(outcomeLabel(outcome))}</p>` : ''}
      ${check && latest ? `<p class="lc-repeat"><strong>${e(check.lead)}</strong> · ${e(check.instructions)}</p>
        <a class="action" target="_blank" rel="noopener" href="${base}/comparisons/${e(latest.id)}">
          ${latest.verdict ? 'Review verdict' : 'Compare'} · ${e(latest.label)} ↗</a>
        <details data-more-edits><summary>Versions and edits</summary>${tools}</details>` : tools}
    </article>`;
  };
  return `<section class="saved-directions" id="saved-directions" aria-label="Saved directions">
    <h3 tabindex="-1">Saved directions · ${e(notes[0].label)}</h3>
    ${(inline ? notes.slice(0, 3) : notes).map(row).join('')}
    ${inline && notes.length > 3 ? link(base + '/missions/' + e(missionId) + '#saved-directions', 'All saved directions') : ''}
  </section>`;
}

function copyScreeningAction(base, experiment, copyId, separate = false) {
  if (copyId) return `<a class="action" href="${base}/content/cuts/${e(copyId)}">Reopen your copy</a>`;
  return `<form method="post" action="${base}/content?note=${e(experiment.noteId)}"${separate ? ' target="_blank" rel="noopener"' : ''}>
    <input type="hidden" name="intent" value="copy">
    <button class="action">${experiment.path ? 'Copy the outcome timeline' : 'Copy the screened timeline'}</button>
    <p class="muted">Start with the clips, trims and sound from this screening. The original stays intact.</p>
  </form>`;
}

export function filmOutcomePage(project, { original, selected, src, note, viewer, candidate, scope, configured, recent, alternatives, pairs, discussions, sourceCut, desk, makeMovie, experiment, copyId }) {
  const base = projectPath(project.id);
  const url = outcomeUrl(base, original.revisionId);
  const current = outcomeUrl(base, original.revisionId, note?.brief_id);
  const completed = viewer && note && discussions?.find(item => item.replies?.length);
  const replies = completed?.replies;
  const last = replies?.at(-1);
  const optionsFromLead = last?.proposals;
  const recommended = optionsFromLead && optionsFromLead.options[optionsFromLead.recommendation - 1];
  const handoff = last && `<section class="viewer-advice" aria-label="Team response">
    <p class="cue-change">${e(last.specialist)} · ${last.proposals ? 'Recommendation' : 'Replay check'}</p>
    ${recommended ? `<h3>${e(recommended.title)}</h3>
      <p>${e(optionsFromLead.rationale)}</p><p class="muted">Tradeoff · ${e(recommended.tradeoff)}</p>` :
      `<p class="prose">${e(last.answer)}</p>`}
    <div class="row"><a href="${base}/missions/${completed.id}">${last.proposals ? 'Review both proposals' : 'Review the discussion'} →</a>
      ${replies.length > 1 ? `<details><summary>Specialist replies</summary>
        ${replies.slice(0, -1).map(r => `<p class="prose"><b>${e(r.specialist)}</b> · ${e(r.answer)}</p>`).join('')}
      </details>` : ''}</div>
  </section>`;
  const routes = (paths, key) => options(Object.fromEntries([...paths].map(([id, path]) => [id, outcomeLabel(path.reference)])), key);
  const ref = selected.reference;
  const field = (name, value) => `<input type="hidden" name="${name}" value="${e(value)}">`;
  const request = intent => field('intent', intent) + field('requestId', randomUUID());
  const suggestedHold = ref.mode !== 'after' ? 3 : ref.seconds === filmWaitLimit ? ref.seconds - 1 : ref.seconds + 1;
  const hold = note && ref.mode && !candidate && (!experiment || experiment.crewTest) ? `<details class="try-hold">
    <summary>Try a hold on a private copy</summary>
    <p>${e(ref.from)} · ${e(outcomeTiming(ref))}</p>
    <p>Show choices when the shot ends. Selecting one cuts immediately. Waiting keeps the same ending.</p>
    <form method="post" action="${current}">
      ${field('intent', 'hold')}${field('noteId', note.brief_id)}${field('route', ref.key)}${field('manifest', ref.manifest)}
      <label>Hold in seconds<input name="seconds" type="number" required min="2" max="${filmWaitLimit}" step="1"
        value="${suggestedHold}"></label>
      <button class="action">Compare timing</button>
    </form>
    <p class="muted">Uses “${e(original.label)}”. Your draft and original stay untouched. The same hold reopens its comparison.</p>
  </details>` : '';
  const review = note && `<section class="panel">
    <h2>Ask the team</h2>
    ${!configured ? '<p>Configure a local text model to ask the team. You can still edit and compare the film.</p>' :
      !canConsultSpecialists(scope) ? `<p><a href="${base}/missions?agents=1#scope">Allow Plan for Local specialist conversations</a></p>` :
      `<form action="${current}" method="post">
        ${request('ask')}${field('scopeId', scope.id)}
        <p>The Cinematics &amp; Editorial Lead assigns the work. Specialists read your note and the saved path. They cannot see or hear the clip.</p>
        <fieldset class="outcome-teams"><legend>What needs attention?</legend>
          ${Object.entries(outcomeTeams).map(([key, team]) => `<label><input type="radio" name="team" value="${key}" required>
            <span>${e(team.label)}<small>${team.roles.map(id => e(findSpecialist(id).name)).join(' → ')}</small>
              <small class="outcome-question">${e(team.question)}</small></span></label>`).join('')}
          <label class="sound-offset">Later cue in seconds<input name="delay" inputmode="decimal" value="0.200" maxlength="8"></label>
        </fieldset>
        <p>${e(reviewConstraint(ref))}</p>
        ${canPlanCanvasReply(scope) ? '<label class="check"><input type="checkbox" name="teamPlan" value="yes" checked>Ask the Main Studio Agent for two proposals</label>' : ''}
        <button class="action">${scope.mode === 'yolo' ? 'Send to team · Scoped YOLO' : 'Draft review mission'}</button>
      </form>`}
    ${discussions.filter(item => item !== completed).map(item => `<p><a href="${base}/missions/${e(item.id)}">Team discussion · ${e(item.goal)}</a></p>`).join('')}
    </section>`;
  const pathSide = makeMovie && endingSide(ref);
  const suggestedPath = pairedEndingPath(original, selected, candidate);
  const finish = pathSide ? `<details class="ending-movie" data-ending-movie>
    <summary>Save ending ${pathSide} as a movie</summary>
    ${makeMovie === 'ready' ? `<form action="${url}/movie" method="post" target="_blank" rel="noopener">
      ${field('route', ref.key)}${field('manifest', ref.manifest)}
      <p>Watch the opening and “${e(ref.action)}” without the controls. The ending fits inside the opening’s frame without cropping.</p>
      <label>Hold the last opening frame
        <input type="number" name="hold" min="0" max="240" step="1" required value="${ref.trigger === 'wait' ? ref.seconds * 24 : 0}">
      </label>
      <p class="muted">24 frames make one second. Use 0 for a straight cut. The picture holds in silence.</p>
      <div class="row">
        <button class="action" type="submit" name="format" value="mp4">Download MP4</button>
        <button class="quiet" type="submit" name="format" value="zip">Movie and story text ZIP</button>
      </div>
      <p class="muted">The ZIP includes the same film and optional on-screen lines and clues as WebVTT. Keep this tab open while your Studio computer makes the film.</p>
    </form>` : '<p>Enable local FFmpeg on the Studio host to join the clips into a movie.</p>'}
    </details>` : '';
  const side = desk?.direct && endingSide(ref);
  const redraft = side ? `<p data-ending-invite>
    <a class="action" href="${e(base + desk.path)}&amp;direct=${side}&amp;feedback=${e(note.brief_id)}" target="_blank" rel="noopener">Direct ending ${side} with this note ↗</a>
    <small>Opens a new storyboard draft beside your direction. The saved movie stays here.</small>
    </p>` : '';
  const compare = note && `<section class="panel">
    <h2>Revise and compare</h2>
    ${viewer ? '' : hold}
    ${experiment && (copyId || sourceCut?.canCopy) ? `${copyScreeningAction(base, experiment, copyId)}
      <p>Render the copy to try it in a new playable version. The saved draft stays as it is.</p>`
      : sourceCut ? `<p><a href="${cutPath(project.id, sourceCut.id)}#audio-cues" target="_blank" rel="noopener">Edit sound in ${e(sourceCut.title)} ↗</a></p>
      <p class="muted">This opens the current source cut. It may have changed. Cue time starts at the first frame of the outcome. Render the changed cut, then select it for this scene in the film draft.</p>` : ''}
    <p>Save a new private revision, then choose its corresponding path. The original stays available.</p>
    ${desk ? `<a class="quiet" href="${e(base + desk.path)}">${desk.frame !== undefined ?
      'Return to frame ' + desk.frame : 'Open take ' + desk.version}</a>` :
      `<a class="quiet" href="${base}/content/playable-film?outcome=${e(note.brief_id)}">Open current draft with note</a>`}
    ${alternatives.length ? `<form method="get" action="${url}">${field('note', note.brief_id)}
      <label>Other playable revision<select name="candidate" required>
        <option value="">Choose a revision</option>${options(Object.fromEntries(alternatives.map(item =>
          [item.id, item.label + ' · ' + item.id.slice(0, 8)])), candidate?.revisionId)}</select></label>
      <button class="quiet">Show its paths</button></form>` : ''}
    ${candidate ? `<form method="post" action="${current}&amp;candidate=${e(candidate.revisionId)}">
      ${request('compare')}${field('manifest', candidate.paths.values().next().value.reference.manifest)}
      <label>Path in ${e(candidate.label)}<select name="route" required><option value="">Choose the corresponding path</option>
        ${routes(candidate.paths, suggestedPath)}</select></label>
      ${suggestedPath ? `<p>The same ${ref.trigger === 'wait' ? 'timer result' : 'button choice'} is selected. Check it or choose a different path to compare.</p>` : ''}
      ${experiment ? field('experimentNoteId', experiment.noteId) : ''}
      ${area('criterion', 'What should improve?', comparisonLimits.criterion, experiment?.question ?? observation(note).slice(0, comparisonLimits.criterion))}
      <button class="action">Compare outcomes</button></form>` : ''}
    ${pairs.map(item => `<p><a href="${base}/comparisons/${e(item.id)}">${e(item.candidate_label)} · ${e(comparisonVerdicts[item.verdict] ?? 'Review comparison')}</a></p>`).join('')}
    </section>`;
  return layout('Review a film outcome', `<div class="hero guide-hero">
    <a class="back" href="${base}/revisions/${e(original.revisionId)}/play">← Play ${e(original.label)}</a>
    <h1>Review a film outcome</h1><div class="row"><a class="quiet" href="${base}/canvas">Project Canvas</a>
      <a class="quiet" href="${base}/revisions/${original.revisionId}/first-choice">${viewer ? 'Viewer responses' : 'First viewer'}</a></div>
    <p>${e(project.title)} · ${e(original.label)} · Private review</p></div>
    <div class="outcome-review">
      ${viewer ? `<div class="viewer-review"><section class="viewer-reaction">
        <p class="cue-change">Viewer response · ${reactions[viewer.reaction]}</p>
        <blockquote>“${e(viewer.observation)}”</blockquote>
        <p>${ref.trigger === 'wait' ? 'They reported waiting. Replay without touching the controls. Could you read both options before the cut?' :
          'They reported choosing an action. Replay it. What in the next shot tells you what changed?'}</p>
        ${note ? `<p class="prose"><b>Your direction</b> · ${e(observation(note))}</p>` : ''}
      </section>${handoff || ''}</div>${hold}` : ''}
      ${note || viewer ? `<div class="row"><h2>${e(outcomeLabel(ref))}</h2><a href="${url}">Review another path</a></div>` :
        `<details class="panel outcome-picker"><summary>Choose a path · ${e(outcomeLabel(ref))}</summary>
          <nav aria-label="Paths in the film">${[...original.paths].map(([key, item]) =>
            `<a href="${url}?route=${e(key)}"${key === ref.key ? ' aria-current="page"' : ''}>${e(outcomeLabel(item.reference))}</a>`).join('')}</nav>
        </details>`}
      <div class="detail-grid comparison-grid">
        <article><h3>Before · ${e(ref.from)}</h3>${outcomeVideo(src, selected.from, 'Before the choice')}</article>
        <article><h3>Outcome · ${e(ref.to)}</h3>${outcomeVideo(src, selected.to, 'Selected outcome')}</article>
      </div>
      <p><strong>${ref.trigger === 'wait' ? 'Leave the controls untouched' : 'Choose “' + e(ref.action) + '”'}</strong> · ${e(outcomeTiming(ref))}
        These clips play separately. Replay the full film to judge the cut.</p>
      ${finish}
      ${note ? `${experiment ? experimentSummary(base, experiment, true) : viewer ? '' : `<blockquote class="prose">${e(observation(note))}</blockquote>`}
        ${redraft}
        <div class="detail-grid comparison-grid">${experiment ? compare + review : review + compare}</div>` :
        `<form class="panel" method="post" action="${url}${viewer ? '?response=' + viewer.id : ''}">
          ${request('note')}${field('route', ref.key)}${field('manifest', ref.manifest)}
          ${area('observation', viewer ? 'What should the team try on this path?' : 'What did you notice? What should happen instead?', 900)}
          <p>${viewer ? 'Only your direction and the saved path go into the Canvas note. You can invite the team after saving.' :
            'Save a private Canvas note on ' + e(outcomeLabel(ref)) + '. You can ask specialists after saving.'}</p>
          <button class="action">${viewer ? 'Save my direction' : 'Save outcome note'}</button></form>`}
      ${recent.length ? `<h2>Recent notes on this revision</h2><ul class="index">${recent.map(item =>
        `<li><a href="${outcomeUrl(base, original.revisionId, item.id)}">${e(outcomeLabel(item.outcome))}</a>
          <p class="prose">${e(observation(item))}</p></li>`).join('')}</ul>` : ''}
    </div>`, 'studio');
}

function reviewForm(target, source = '') {
  return `<details><summary>Record review</summary><form method="post" action="${target}/review">
    ${source}${input('reviewer', 'Reviewer name', 100)}${area('evidence', 'Review evidence', 3000)}
    <label>Decision<select name="decision"><option value="changes">Request changes</option><option value="accepted">Accept revision</option></select></label>
    <button class="quiet">Record review</button></form></details>`;
}

export function campaignForm(path, brief, source = '') {
  return `<form method="post" action="${path}/brief">
    ${source}<input type="hidden" name="version" value="${e(brief?.version ?? 0)}">
    ${area('audience', 'Audience', 360, brief?.audience)}${area('positioning', 'Positioning', 600, brief?.positioning)}
    ${area('goal', 'Campaign goal', 360, brief?.goal)}<button class="quiet">Save brief</button>
  </form>`;
}

export function launchForm(path, brief, scope, selection, detail = '') {
  return `<form method="post" action="${path}/mission">
    <input type="hidden" name="version" value="${e(brief.version)}">
    <input type="hidden" name="scopeId" value="${e(scope.id)}">
    <input type="hidden" name="requestId" value="${randomUUID()}">
    ${selection}
    <p>The Marketing &amp; Audience Lead briefs the writers for social, store, press and newsletter copy. Each draft is saved for your approval.</p>
    ${detail}
    <button class="action" name="intent" value="launch-team">${scope.mode === 'yolo' ? 'Run launch team' : 'Draft launch team mission'}</button></form>`;
}

export function retestReleasePage(project, item, retest, source, next) {
  const base = projectPath(project.id);
  const history = base + '/workbench/' + e(item.id) + '#retests';
  const evidence = retest.check_id ? `${base}/canvas?check=${e(retest.check_id)}&amp;saved=${e(retest.id)}`
    : retest.kind === 'browser' ? browserReportLink(base, retest.revision_id, retest.report_id)
      : retest.mission_id ? `${base}/missions/${e(retest.mission_id)}#task-${e(retest.task_id)}` : history;
  return layout('Review for release', `<div class="hero">
    <a class="back" href="${history}">← Retest history</a>
    <h1>Review for release</h1>
    <p>${e(project.title)} · ${e(item.revision_label)} → ${e(next.variant.label)}</p></div>
    ${nextRevision(base, null, { ...next, retest: { ...source, evidence } })}`, 'studio');
}

function nextRevision(base, saved, { variant, listing, report, launch, draft, scope, configured, retest }, showObservations = true, teamTest) {
  const id = e(variant.id);
  const target = base + '/revisions/' + id;
  const campaign = base + '/marketing';
  const marketing = campaign + '?revision=' + id;
  const source = retest ? `<input type="hidden" name="retestId" value="${e(retest.retestId)}">
    <input type="hidden" name="retestFindingId" value="${e(retest.retestFindingId)}">` :
    `<input type="hidden" name="comparisonId" value="${e(saved.id)}">`;
  const selection = source + `<input type="hidden" name="revisionId" value="${id}">`;
  const { brief, mission } = launch;
  const { screening, decision, held } = listing;
  const film = variant.build?.playableFilm;
  const example = film ? 'For example, waiting changes what happens next. Leave the ending a surprise.'
    : variant.media && !variant.build ? 'Describe a moment the audience can see or hear. Avoid spoilers.'
      : 'Describe an action a player can take in this build and what makes it satisfying.';
  const advice = film ? 'Replay each choice. If a timer appears, let it run out once and check where you land.'
    : variant.build ? 'Try one complete turn, then restart. Check the result at the size your audience will use.'
      : variant.media ? 'Watch the full cut with sound, then mute it and check the captions.'
        : 'Open the reviewed version on its target platform. Record what you tested and what happened.';
  const summary = decision === 'accepted' ? 'Accepted' : decision === 'changes' ? 'Changes requested' : 'Awaiting review';
  const team = !brief ? campaignForm(campaign, brief, selection)
    : !configured ? '<p>Configure a local text model to run the launch team.</p>'
    : !canConsultSpecialists(scope) ? `<a href="${base}/missions?agents=1#scope">Allow Plan for Local specialist conversations</a>`
    : launchForm(campaign, brief, scope, selection,
      `<label>One detail the writers can share${retest ? '' : ' (optional)'}<textarea name="publicDetail" rows="2" maxlength="360"${retest ? ' required' : ''}></textarea></label>
       ${retest ? '<p>Use a sentence you would publish as written. The writers use your campaign brief and sentence. Leave out names, private feedback and test notes.</p>' : ''}
       <p class="muted">${example} Each writer pairs your sentence with a question. Your review stays private.</p>`);
  return `<section class="panel preferred" id="next-revision" aria-labelledby="preferred-label">
    <span class="eyebrow">${retest ? e(replyEvidence[retest.kind]) : 'Preferred ' + e(saved.verdict)} · ${id.slice(0, 8)} · ${summary}</span>
    <h2 id="preferred-label">Continue with ${e(variant.label)}</h2>
    ${retest ? `<p><a href="${retest.evidence}">Reopen the passing check</a> · This result covers one finding.${decision ? '' : ' Review the full version before accepting it.'}</p>`
      : showObservations ? `<p class="prose">${e(saved.observations)}</p>` : ''}
    <div class="detail-grid comparison-grid">
      <div><h3>Check this version</h3>
        <p>${advice}</p>
        <div class="row">${variant.src || variant.playable ? `<a class="quiet" href="${target}/play">Play this version</a>` : ''}
          ${variant.videoAvailable ? `<a class="quiet" href="${target}/preview">Watch this cut</a>` : ''}
          ${variant.build ? `<a class="quiet" href="${checksPath(base, id, screening)}">${film ? 'Film screening' : 'Browser QA'}</a>` : ''}
          <a href="${base}#revision-${id}">Revision evidence</a></div>
        ${report ? `<p>Latest ${e(report.profile)} check · ${e(report.outcome)} · ${e(report.passed)}/${e(report.total)}</p>` : ''}
        ${screening ? `<p>${pendingScreening(screening) || (screening.retest ? 'Original retest passed.' : 'Required screening passed.')}</p>` : ''}
        ${decision ? (decision === 'changes' ? '<p>Submit a revised version for another review.</p>' : '')
          : `<p>${retest ? '' : 'Your preference leaves acceptance open. '}A recorded review is final for this revision.</p>${reviewForm(target, source)}`}
      </div>
      <div><h3>Prepare the launch</h3>
        ${held || isPrivateIOSPackage(variant.nativeBuild) ? '' : `<p><a class="quiet" href="${target}/rehearsal${teamTest ? '?comparison=' + e(saved.id) : ''}">Rehearse this release</a></p>`}
        ${teamTest && !held && !isPrivateIOSPackage(variant.nativeBuild) ? `<p>Bring Marketing and the original team back to the ${e(teamTest.author)}’s check. Your notes stay private.</p>` : ''}
        ${mission ? `<p><a href="${base}/missions/${e(mission.id)}">Latest team mission · brief v${e(mission.version)}</a></p>` : ''}
        <a href="${marketing}#${launch.drafts || launch.approved ? 'release-copy' : 'draft-copy'}">Release copy · ${launch.drafts} ${launch.drafts === 1 ? 'draft' : 'drafts'} · ${launch.approved} approved</a>
        <details><summary>${brief ? (mission ? 'Brief the team again' : 'Brief the launch team') : 'Write the campaign brief'}</summary>
          ${brief ? `<p>Campaign brief v${e(brief.version)} · ${e(brief.audience)}</p>
            <p class="prose">${e(brief.positioning)}</p><p class="prose">${e(brief.goal)}</p><a href="${marketing}#campaign-brief">Edit campaign brief</a>`
            : '<p>Set the audience, promise and goal for this project. Then give the writers a detail from this specific version.</p>'}
          ${team}</details>
        ${held ? '<p>This revision is on moderation hold.</p>' : ''}
        ${isPrivateIOSPackage(variant.nativeBuild) ? '<p>Use a separate App Store Connect revision for distribution.</p>'
          : `<a class="quiet" href="${target}/listing-preview${draft ? '?savedDraft=yes' : ''}">${draft ? 'Open saved release draft' : 'Preview private listing'}</a>`}
      </div>
    </div>
  </section>`;
}

function comparisonCoach(base, path, guide, variants, verdict, inlineGame, changes) {
  const { evidence, frames, crew, reviews, scope } = guide;
  const film = evidence.kind === 'film';
  const roles = ['Original', 'Revision'];
  const times = [evidence.originalMs, evidence.candidateMs];
  const delta = evidence.shiftMs;
  const seconds = ms => (ms / 1000).toFixed(3) + ' s';
  const change = film ? {
    unique: delta ? `The marked picture moves ${seconds(Math.abs(delta))} ${delta < 0 ? 'earlier' : 'later'} in cut ${e(evidence.variant)}.`
      : 'The marked picture keeps its place on the timeline.',
    removed: 'The new cut leaves out the marked part of this clip.',
    repeated: 'The new cut uses this moment more than once. Check each occurrence.',
    unknown: 'There is no reliable match for this moment in the new cut.'
  }[evidence.match] : !evidence.tests ? 'Play both builds to check the first move.'
    : evidence.sameSteps ? `Both versions used the same ${evidence.tests[0].total}-step test.` : 'These playtests used different steps or devices.';
  const visuals = film ? variants.every(v => v.videoAvailable) : guide.canShowFrames && frames?.every(f => f.available);
  const current = reviews.find(r => r.current && r.reports.at(-1)?.answer);
  const lead = current?.reports.at(-1);
  const discussions = reviews.map(review => `<p><a href="${base}/missions/${e(review.id)}">${review.current ? 'Team discussion' : 'Earlier evidence'} · ${review.reports.at(-1)?.answer ? 'Complete' : e(review.state)}</a></p>`).join('');
  return `<section class="panel compare-coach" id="compare-coach">
    <div class="row"><h2>${film ? 'Review the timing' : 'Compare the playtests'}</h2>
      ${guide.noteId ? `<a href="${base}/canvas?note=${e(guide.noteId)}">Original note</a>` : ''}
      ${film || inlineGame ? '' : '<a href="#comparison-versions">Play both builds</a>'}
      <a href="${lead ? '#comparison-advice' : '#comparison-verdict'}">${verdict ? 'View verdict' : 'Record a preference'}</a></div>
    <p>${change}</p>
    ${visuals ? `<div data-compare-pair>
      <div class="compare-switch" hidden>${roles.map((role, i) => `<button type="button" class="quiet" aria-pressed="${!i}">${film ? 'Replay ' + role.toLowerCase() : role}</button>`).join('')}</div>
      ${inlineGame ? '<button class="quiet" data-compare-play type="button" hidden>Play here</button>' : ''}
      ${variants.map((variant, i) => {
        const url = base + '/revisions/' + e(variant.id) + '/preview';
        const test = evidence.tests?.[i];
        const detail = film ? times[i] === undefined ? 'Full cut' : 'Timeline · ' + seconds(times[i])
          : `${e(browserQaProfiles[test.profile])} · ${test.passed}/${test.total} · ${e(test.outcome)}`;
        return `<figure data-comparison-side>
          <figcaption><strong>${roles[i]}</strong> · ${film ? detail :
            `<a href="${browserReportLink(base, variant.id, frames[i].id)}">${detail}</a>`}</figcaption>
          ${film ? `<video controls playsinline preload="metadata" aria-label="${roles[i]} screening" data-time="${times[i] ?? 0}"
            src="${url}/media">${captionTrack(variant.captions, url + '/captions')}</video>${cuePlayback(changes, i)}` :
            `<a data-compare-frame href="${base}/workbench/browser-qa/${e(frames[i].id)}/screenshot"><img alt="${roles[i]} final playtest frame"
              src="${base}/workbench/browser-qa/${e(frames[i].id)}/screenshot"></a>
            ${inlineGame ? `<template>${comparisonPlayer(variant, roles[i])}</template>` : ''}`}
        </figure>`;
      }).join('')}<p role="status" class="muted"></p>
    </div><script src="/comparison-guide.js" defer></script>` : ''}
    <p class="muted">${film ? `${visuals ? 'Replay starts up to one second before each mark. ' : ''}${times[1] === undefined ? 'The revision starts from the beginning. ' : ''}Times follow the saved clip trims. Listen for where the sound falls against the picture.`
      : `${inlineGame ? 'Switching versions starts a fresh game. ' : visuals ? 'These are the final frames. ' : ''}${e(evidence.revisedPlan?.check ?? 'Try the same action in both games. Which response is easier to understand?')}`}</p>
    ${lead ? '' : discussions}
    ${!guide.configured || !canConsultSpecialists(scope) ? `<a href="${base}/missions?agents=1#scope">Set up local planning to ask the team</a>` :
      `<details class="compare-consult"${current ? '' : ' open'}><summary>Ask the team what to look for</summary>
        <p>${crew.map(e).join(' → ')}</p>
        <p class="muted">${film
          ? 'Each specialist uses your question and the saved timing to choose a playback exercise. You judge the picture and sound.'
          : 'The team uses your question, move descriptions and available test results. Play both builds to judge how the controls feel.'}</p>
        <form method="post" action="${path}/guide">
          <input type="hidden" name="requestId" value="${randomUUID()}"><input type="hidden" name="scopeId" value="${e(scope.id)}">
          <input type="hidden" name="signature" value="${e(guide.signature)}">
          <button class="action">${scope.mode === 'yolo' ? 'Start team discussion · Scoped YOLO' : 'Draft team discussion'}</button>
        </form></details>`}
    ${lead ? `<div class="compare-lesson" id="comparison-advice"><strong>${e(lead.specialist)}</strong><p class="prose">${e(lead.answer)}</p>
      <details><summary>How the team reached this advice</summary>
        ${current.reports.slice(0, -1).map(report => `<p><strong>${e(report.specialist)}</strong></p><p class="prose">${e(report.answer)}</p>`).join('')}
        ${discussions}
      </details></div>` : ''}
  </section>`;
}

function discussionUrl(base, comparison, revision, mission) {
  return `${base}/canvas?comparison=${e(comparison)}&amp;revision=${e(revision)}${mission ? '&amp;discussion=' + e(mission) + '#lc-chat' : ''}`;
}

function revisionDiscussion(base, path, saved, guide) {
  const { crew, scope, plans, evidence } = guide;
  const film = evidence.kind === 'film';
  const experiment = Boolean(guide.experimentNoteId);
  const paths = Boolean(guide.pathNoteId);
  const time = ms => !film || experiment || paths ? '' : ms === undefined ? ' · no matching time' : ' · ' + (ms / 1000).toFixed(3) + ' s';
  const preferred = ['baseline', 'candidate'].includes(saved.verdict);
  return `<details class="compare-consult${experiment || paths ? ' experiment-discussion' : ''}" id="revision-discussion"${plans.length || experiment || paths ? ' open' : ''}>
    <summary>${evidence.check ? 'Review with the test team' : paths ? 'Ask the team about this choice' : 'Plan another revision'}</summary>
    ${evidence.check ? `<p class="prose"><strong>${e(evidence.check.author)} · Original check</strong><br>${e(evidence.check.instructions)}</p>` : ''}
    <p>${evidence.check ? 'Choose the version you want to discuss. The team can suggest one edit and show you how to check whether you need it.' :
      paths ? 'The Editor can explain the cut. The Playability Specialist can suggest how to check whether viewers had time to decide.' :
      'Choose a version to review with the team. You can play it and ask a question on the same screen.'}</p>
    <nav class="row" aria-label="Discuss on Canvas">
      <a class="quiet" href="${discussionUrl(base, saved.id, saved.baseline_id)}">Discuss original on Canvas</a>
      <a class="quiet" href="${discussionUrl(base, saved.id, saved.candidate_id)}">Discuss revision on Canvas</a>
    </nav>
    ${plans.map(({ id, revisionId, recheckId }, i) => `<p><a href="${base}/missions/${e(id)}">${i ? 'Earlier discussion ' + i : 'Open latest discussion'}</a>
      ${revisionId ? ` · <a href="${recheckId ? base + '/canvas?recheck=' + e(recheckId) : discussionUrl(base, saved.id, revisionId, id)}">${recheckId ? 'Open original check' : 'Resume on Canvas'}</a>` : ''}</p>`).join('')}
    <p>${[crew.at(-1), ...crew.slice(0, -1), 'Main Studio Agent'].map(e).join(' → ')}</p>
    ${experiment || paths ? `${paths || evidence.check ? '' : '<p>Get a check you can try now and one edit to try on a copy.</p>'}
      <div class="experiment-sides">
        <p><strong>Original · ${e(saved.baseline_label)}</strong><br>${e(evidence.labels[0])}</p>
        <p><strong>Revision · ${e(saved.candidate_label)}</strong><br>${e(evidence.labels[1])}</p>
      </div>` :
      '<p>The lead assigns the work. The two specialists build on each other’s replies. Compare two ways forward and decide what to try.</p>'}
    ${!guide.configured || !canConsultSpecialists(scope) || !canPlanCanvasReply(scope)
      ? `<a href="${base}/missions?agents=1#scope">Set up Plan for Local specialist conversations and the Main Studio Agent</a>`
      : `<form method="post" action="${path}/plan">
        <input type="hidden" name="requestId" value="${randomUUID()}"><input type="hidden" name="scopeId" value="${e(scope.id)}">
        <input type="hidden" name="signature" value="${e(guide.signature)}">
        <label>Which version should the team work from?<select name="revisionId" required>
          ${preferred ? '' : '<option value="">Choose a starting point</option>'}
          <option data-side="baseline" value="${e(saved.baseline_id)}"${saved.verdict === 'baseline' ? ' selected' : ''}>Original · ${e(saved.baseline_label)}${time(evidence.originalMs)}</option>
          <option data-side="candidate" value="${e(saved.candidate_id)}"${saved.verdict === 'candidate' ? ' selected' : ''}>Revision · ${e(saved.candidate_label)}${time(evidence.candidateMs)}</option>
        </select></label>
        ${paths ? area('message', 'What do you want to learn?', specialistMessageLimit,
          'How could the timing change what the viewer understands? Give me one check for choosing and one for waiting.') :
          area('message', experiment ? 'What should the team know about your test?' : film ? 'What did you notice when you watched or listened? What should change?' :
          'What happened when you played? What should feel different?', specialistMessageLimit)}
        <p class="muted">${paths ? 'The team reads your question and the two saved paths and timings. They cannot watch the film. Viewer reports and your verdict stay private.' : experiment
          ? 'The team gets your message, criterion, check and saved evidence for this version, including available test steps or render settings. Only the Main Studio Agent gets the earlier idea after the team replies. Your verdict and notes stay private unless you include them in the message. Planning only.'
          : `The project conversation gets your message, the criterion, your starting point and ${film ? 'saved timing' : 'available test counts'}.
          Your verdict and private observations stay here. This step only plans.`}</p>
        <button class="action">${scope.mode === 'yolo' ? 'Start revision discussion · Scoped YOLO' : 'Draft revision discussion'}</button>
      </form>`}
  </details>`;
}

function earlierCueReview(base, { saved, fromMission, reviews }) {
  return `<details class="cue-history">
    <summary>Earlier verdict · ${e(cueVerdicts[saved.verdict])}</summary>
    <p><a href="${base}/comparisons/${saved.id}" target="_blank" rel="noopener">${e(saved.baseline_label.replace(/ · Marker$/u, ''))} ↗</a></p>
    ${saved.observations.split('\n').map(line => `<p>${e(line)}</p>`).join('')}
    ${fromMission ? `<p><a href="${base}/missions/${e(fromMission)}" target="_blank" rel="noopener">Original team discussion ↗</a></p>` : ''}
    ${reviews.map(review => `<p><a href="${base}/missions/${e(review.id)}" target="_blank" rel="noopener">Earlier team review · ${e(review.state)} ↗</a></p>`).join('')}
  </details>`;
}

function cueScreen(base, path, saved, pair, variants) {
  const { scope, event, visual, audio, soundName, earlier } = pair;
  const moment = storyEvent(variants[0].build.cinematic.kind, event).label;
  const notes = Object.entries(cueChecks).map(([name, label]) =>
    `<div class="cue-note"><label>${e(label)}<textarea id="cue-${name}" name="${name}" rows="2" maxlength="190" required placeholder="What helped or confused you?"></textarea></label>
      <div class="kept-move" hidden><input type="hidden" name="${name}Move" autocomplete="off">
        <span></span><button type="button" class="quiet" aria-label="Remove first move for ${e(label)}">Remove</button>
      </div></div>`).join('');
  const lines = saved.observations?.split('\n') ?? [];
  const reviewed = `<h2>${e(cueVerdicts[saved.verdict])}</h2>
    ${lines.map(line => {
      const title = Object.values(cueChecks).find(name => line.startsWith(name + ' · '));
      if (title) return `<p class="cue-result"><strong>${e(title)}</strong><br>${e(line.slice(title.length + 3))}</p>`;
      if (line.startsWith('Next check · ')) return `<p class="cue-check">${e(line)}</p>`;
      return `<p class="cue-reported">${e(line)}</p>`;
    }).join('')}
    ${pair.reviews.map((review, index) => `<p><a href="${base}/missions/${e(review.id)}">${index ? 'Earlier' : 'Latest'} team review · ${e(review.state)}</a></p>`).join('')}
    ${pair.response ? `<article id="team-review" class="first-response">
      <p class="cue-change">First play · ${pair.response.cue} · ${e(pair.response.exit)}</p>
      <h3>${e(pair.response.reaction)}</h3>
      ${pair.response.question ? `<p>${e(pair.response.question)}</p>` : ''}<p>“${e(pair.response.observation)}”</p>
      <p class="meta">${pair.response.move ? 'Game reported · ' + e(pair.response.move) : 'No move shared'}</p>
      <p>${e(pair.response.check)}</p>
    </article>` : ''}
    ${scope ? `<form method="post" action="${path}/return-team">
      <input type="hidden" name="requestId" value="${randomUUID()}"><input type="hidden" name="scopeId" value="${e(scope.id)}">
      ${pair.response ? `<label class="first-move"><input type="checkbox" autocomplete="off" name="firstPlayId" value="${pair.response.id}">
        Include this player response in the team review</label>` : ''}
      <label>Ask the transition team<textarea name="question" maxlength="600" rows="3" required>What do my four observations tell us? Explain one change worth trying and how to check it.</textarea></label>
      <p>Your notes, kept moves, verdict and cues go to the team.${earlier ? ' The team also gets the earlier verdict and what changed in the cut. Your earlier notes stay here.' : ''} It keeps your words and suggests where to place the marker and which sound to try. You can edit both labels.</p>
      <button class="action">${scope.mode === 'yolo' ? 'Run team review' : 'Draft team review'}</button>
    </form>` : `<p><a href="${base}/missions?agents=1#scope">Set up local planning</a> to discuss the results with the transition team.</p>`}`;
  return `<header class="cue-heading">
    <div class="row"><a href="${base}/comparisons">← Comparisons</a>
      <a href="${base}/canvas?revision=${e(pair.revisionId)}">${earlier ? 'Revised game' : 'Original game'}</a>
      ${pair.fromMission ? `<a href="${base}/missions/${e(pair.fromMission)}">Team discussion</a>` : ''}</div>
    <h1>${e(saved.baseline_label.replace(/ · Marker$/u, ''))}</h1>
    ${earlier ? `<p class="cue-change">${e(sceneChange(pair.recut))}</p>` : `<p>${e(saved.criterion)}</p>`}</header>
    <div class="detail-grid studio-grid cue-review" id="cue-screen" data-event="${e(event)}" data-moment="${e(moment)}">
      <section class="panel compare-coach">
      ${earlier ? `<div role="group" class="row cue-cuts" aria-label="Movie cut">
        <button class="quiet" type="button" data-cut="0" aria-pressed="true">Revised cut</button>
        <button class="quiet" type="button" data-cut="1" aria-pressed="false">Earlier cut</button>
      </div>` : ''}
      <div class="row">
        <button class="quiet" type="button" data-variant="0" aria-pressed="true">1 · Marker</button>
        <button class="quiet" type="button" data-variant="1" aria-pressed="false">2 · Sound</button>
        <button class="quiet" type="button" data-restart-cue>Restart</button>
      </div>
      <p data-hint="0">◆ ${e(visual.label)} · ${e(visual.anchor.replace('-', ' '))}</p>
      <p data-hint="1" hidden>${e(soundName)} · ${e(audio.label)}</p>
      <div data-cue-game></div>
      ${[...variants, ...(earlier?.variants ?? [])].map((variant, i) => `<template>${variant.src ? comparisonPlayer(variant, i % 2 ? 'sound' : 'marker') :
        '<p>The web player is unavailable on this host.</p>'}</template>`).join('')}
      <p data-cue-status role="status">Trigger ${e(moment)} and skip the movie. Restart and let it finish.</p>
      <div class="row"><button type="button" class="quiet" data-keep-move hidden>Keep first move</button>
        <a data-cue-write hidden>Write an observation ↓</a></div>
      <p class="meta">Switching ${earlier ? 'cuts or cues' : 'cues'} restarts the game. Your notes stay here. Try muting the video to check the caption.</p>
      </section>
      <section class="panel comparison-verdict" id="comparison-verdict">
        ${pair.firstPlayAvailable ? `<p><a href="${path}/first-play" target="_blank" rel="noopener">First play · Invite a player or read responses ↗</a></p>` : ''}
        ${pair.firstPlayAvailable ? `<p><a href="${path}/impressions" target="_blank" rel="noopener">Compare first impressions ↗</a></p>` : ''}
        ${earlier ? `${earlierCueReview(base, earlier)}<h2>Revised cut</h2><p class="cue-check">${e(sceneCheck(pair.recut))}</p>` : ''}
        ${saved.verdict ? reviewed : `<h2>What helped you?</h2>
        <p class="meta">If the game reports a move, check it before keeping it. Time includes pauses after the scene. Your notes and kept moves save with your verdict.</p>
        <a class="cue-back" href="#cue-screen">↑ Back to the game</a>
        <form method="post" action="${path}">${notes}
          <p data-move-check role="status" hidden></p>
          <label>Verdict<select name="verdict" required><option value="">Choose a verdict</option>${options(cueVerdicts)}</select></label>
          ${earlier ? '<button class="quiet" type="button" data-resume-cut hidden>Return to the revised cut to record your verdict ↑</button>' : ''}
          <button class="action" data-record-verdict>Record verdict</button></form>`}
      </section>
    </div>
    <script type="module" src="/cue-comparison.js"></script>`;
}

function highlightedEdit({ before, after }) {
  // Compare code points, and escape every fragment before highlighting.
  const versions = [Array.from(before), Array.from(after)];
  const [a, b] = versions;
  const shorter = Math.min(a.length, b.length);
  let start = 0, end = 0;
  while (start < shorter && a[start] === b[start]) start++;
  while (end < shorter - start && a.at(-1 - end) === b.at(-1 - end)) end++;
  return versions.map((text, i) => {
    const stop = text.length - end;
    const changed = e(text.slice(start, stop).join(''));
    return `<p>${i ? 'Revision' : 'Original'}<code>${e(text.slice(0, start).join(''))}${changed ? '<mark>' + changed + '</mark>' : ''}${e(text.slice(stop).join(''))}</code></p>`;
  }).join('');
}

function changeSummary(changes, outcome) {
  if (!changes) return '';
  const { lines, moves = [], patch } = changes;
  const time = ms => (ms / 1000).toFixed(3) + ' s';
  const timings = moves.map(({ name, starts: [a, b] }) =>
    `${e(name)} starts ${Math.abs(a - b)} ms ${b > a ? 'later' : 'earlier'} <span>· ${time(a)} → ${time(b)}</span>`);
  const [first, ...rest] = [...timings, ...lines.map(e)];
  return `<div class="saved-changes" data-saved-changes>
    <strong>${outcome ? 'Outcome edit' : 'Saved versions'} · Original → revision</strong>
    <p>${first}</p>
    ${rest.length ? `<details><summary>${patch ? 'Inspect the edit' : 'Compare settings'}</summary>
      ${rest.map(line => `<p>${line}</p>`).join('')}
      ${patch ? `<div class="experiment-sides">${highlightedEdit(patch)}</div>` : ''}
    </details>` : ''}
    ${moves.length && !changes.listening ? '<p class="muted">Listen from each cue, then replay the scene muted. Does the timing feel different?</p>' : ''}
  </div>`;
}

export function listeningPrompt(answer) {
  const [question, method] = answer.split('\nReplay check — ');
  return `<p data-listening-test>${e(question.replace(/^Listen for — /u, ''))}</p>
    ${method ? `<p class="muted">${e(method)}</p>` : ''}`;
}

function listeningReview(base, changes) {
  if (!changes?.listening) return '';
  const { specialist, answer, missionId } = changes.listening;
  const [{ name, starts: [from, to] }] = changes.moves;
  const time = ms => (ms / 1000).toFixed(3) + ' s';
  return `<div data-listening-review>
    <a href="${base}/missions/${e(missionId)}">${e(specialist)}</a>
    <span>${e(name)} · ${time(from)} → ${time(to)}</span>
    ${listeningPrompt(answer)}
    <div data-replay-from="${Math.max(0, Math.min(from, to) - 1000)}" hidden>
      <button type="button" class="quiet" aria-label="Replay original timing">▶ Original</button>
      <button type="button" class="quiet" aria-label="Replay revised timing">▶ Revision</button>
      <span role="status"></span>
    </div>
  </div>`;
}

function comparisonChoices(guide,placement) {
  if(placement)return {...comparisonVerdicts,baseline:'Prefer '+placement.labels[0],candidate:'Prefer '+placement.labels[1]};
  return guide ? { ...comparisonVerdicts, baseline: 'Prefer original', candidate: 'Prefer revision' } : comparisonVerdicts;
}

function nativeDownloads(target, evidence) {
  return `    ${evidence?.platform === 'android' && (evidence.jobId || evidence.kind === 'android-apk') ?
      `<a class="quiet" href="${target}/android-apk">Download private Android APK</a>` : ''}
    ${evidence?.kind === 'android-bundle' ?
      `<a class="quiet" href="${target}/android-bundle">Download private Android App Bundle</a>` : ''}
    ${hasRevisionPackage(evidence) ?
      `<a class="quiet" href="${target}/package">Download private package</a>` : ''}`.trim();
}

export function preferredExport(base, variant) {
  const target = base + '/revisions/' + e(variant.id);
  const native = nativeDownloads(target, variant.nativeBuild);
  const build = variant.playable && variant.build;
  const video = variant.videoAvailable && ['video/mp4', 'video/webm'].includes(variant.media?.type) && variant.media;
  const format = video && video.type.slice(6);
  const filename = 'GameBrain-' + e(variant.id);
  if (!native && !build && !video) return '';
  return `<section class="preferred-export" aria-label="Private export">
    <strong>${e(variant.label)}</strong> · ${e(variant.id.slice(0, 8))}
    <div class="row">
      ${build ? `<a class="action" href="${target}/play/export">Download ${build.playableFilm ? 'playable film' : 'browser game'} ZIP</a>
        ${build.provenance?.offlineHtml||canCarryMovie(build) ? `<a class="quiet" href="${target}/play/export?format=html">Download offline HTML</a>` : ''}` : ''}
      ${native}
      ${video ? `<a class="${build || native ? 'quiet' : 'action'}" download="${filename}.${format}" href="${target}/preview/media">Download ${build || native ? 'preview ' : ''}${format.toUpperCase()}</a>
        ${variant.captions ? `<a class="quiet" download="${filename}.vtt" href="${target}/preview/captions">Download captions · VTT</a>` : ''}` : ''}
    </div>
    <p class="muted">${build?.playableFilm ? 'Keep the player and media together. The ZIP includes every ending. ' :
      video && variant.captions ? 'Keep the video and its caption file together. ' : ''}Downloading leaves release approval unchanged.</p>
  </section>`;
}

const holdVerdicts = { ...comparisonVerdicts, baseline: 'Prefer original', candidate: 'Prefer copy' };

// The receipt is shared by regular and in-place saves. Download links
// point to the selected revision without starting replacement players.

export function comparisonReceipt(projectId, saved, { guide, experiment, next, discussion, edit, filmReviewPair, crewLink, crewVerdict, placement }) {
  const base = projectPath(projectId);
  const path = base + '/comparisons/' + e(saved.id);
  return {
    decision: `<p tabindex="-1" data-recorded><strong>${e((filmReviewPair?.hold ? holdVerdicts : comparisonChoices(guide || edit || crewLink,placement))[saved.verdict])}</strong></p>
      ${experiment || edit || crewLink ? `<p class="muted">Your private observations</p><p class="prose">${e(saved.observations)}</p>` : ''}
      ${crewVerdict ?? ''}
      ${next ? preferredExport(base, next.variant) : ''}
      ${next ? '<a href="#next-revision">Continue with preferred revision</a>'
        : `${experiment || edit || crewLink ? '' : '<p class="prose">' + e(saved.observations) + '</p>'}<p>No version was preferred. Check both revisions before choosing one for release.</p>`}
      ${discussion ? revisionDiscussion(base, path, saved, discussion) : ''}
      <div class="row"><a class="quiet" href="${base}/revisions/${e(saved.baseline_id)}/council">Baseline council</a>
      <a class="quiet" href="${base}/revisions/${e(saved.candidate_id)}/council">Candidate council</a></div>`,
    next: next ? nextRevision(base, saved, next, !experiment, discussion?.evidence?.check) : ''
  };
}

function comparisonPractice(base, saved, { experiment, guide, changes, filmReviewPair, moment, edit }, inlineGame) {
  const lesson = experiment?.lesson;
  const before = filmReviewPair?.before.reference;
  const after = filmReviewPair?.after.reference;
  const different = before && (before.trigger !== after.trigger || before.action !== after.action || before.fromId !== after.fromId);
  const timing = moment ?? (guide?.evidence.kind === 'film' ? guide.evidence : undefined);
  const time = ms => (ms / 1000).toFixed(3) + ' s';
  const cue = different ? 'The routes differ. Try the action shown for each version and check which transition you could anticipate.'
    : timing && !Number.isInteger(timing.candidateMs) ? 'Only the original has a mark. Find the same beat in the revision before comparing.'
    : Number.isInteger(timing?.originalMs) && timing.originalMs !== timing.candidateMs
      ? `Follow the same beat from ${time(timing.originalMs)} in the original to ${time(timing.candidateMs)} in the revision.` : '';
  const check = lesson?.compare ?? experiment?.repeat ?? guide?.evidence.revisedPlan?.check ?? saved.criterion;
  const note = (side, label, name, route, ms) => `<div>
    ${route ? `<p>${e(outcomeLabel(route))}</p>` : ''}
    <label><span><strong>${label}</strong>${Number.isInteger(ms) ? ' · ' + time(ms) : ''} · ${e(name)}</span>
      <textarea data-pass-note="${side}" rows="2" maxlength="600" autocomplete="off" placeholder="What did you notice?"></textarea>
    </label>
    <div class="row"><button class="quiet" type="button" data-try-side="${side}" hidden>${route ? 'Replay' : 'Try'} ${label.toLowerCase()}${filmReviewPair?.hold ? ' film' : route ? ' clip' : ''}</button>
      ${route ? `<a href="${base}/revisions/${e(saved[side + '_id'])}/play" target="_blank" rel="noopener">Play ${label.toLowerCase()} from start ↗</a>` : ''}
    </div>
  </div>`;
  return `<div class="pair-practice" data-pair-practice hidden>
    ${cue && !edit ? `<p>${e(cue)}</p>` : ''}
    ${edit || changes?.listening || different || (cue && !lesson) || (check === saved.criterion && experiment) ? '' :
      `<p>${experiment ? `<strong>${e(experiment.lead)}</strong> · ` : ''}${e(check)}</p>`}
    <details><summary>Take notes on both versions</summary>
      <p class="muted">Notes stay in this tab until you copy them into a verdict or team message.</p>
      ${inlineGame ? '<p>Switching versions restarts the game.</p>' : ''}
      <div class="pair-passes">${note('baseline', 'Original', saved.baseline_label, before, timing?.originalMs)}
        ${note('candidate', 'Revision', saved.candidate_label, after, timing?.candidateMs)}</div>
      ${lesson && !different ? `<p>${e(lesson.hint)}</p>` : ''}
      <button type="button" class="quiet" data-add-passes>Add notes to private verdict</button>
      <p role="status"></p>
    </details>
  </div>`;
}

export function comparisonPage(project, saved, [baseline, candidate], exportOptions) {
  const { moment, guide, cuePair, experiment, changes, edit, crewLink, crewPanel } = exportOptions;
  const inlineGame = guide?.evidence.kind === 'game' && guide.canShowFrames && guide.frames?.every(f => f.available)
    && Boolean(baseline.src && candidate.src);
  const inlineFilm = guide?.evidence.kind === 'film' && baseline.videoAvailable && candidate.videoAvailable;
  const {placement}=exportOptions;
  const verdicts = exportOptions.filmReviewPair?.hold ? holdVerdicts : comparisonChoices(guide || edit || crewLink,placement);
  const guided = experiment || guide || edit || exportOptions.filmReviewPair || crewLink;
  const receipt = saved.verdict && comparisonReceipt(project.id, saved, exportOptions);
  const base = projectPath(project.id);
  const path = `${base}/comparisons/${e(saved.id)}`;
  const replay = exportOptions.filmReviewPair ? '#compare-outcomes' : inlineGame || inlineFilm ? '#compare-coach' : '#comparison-versions';
  const decision = `<section class="panel comparison-verdict" id="comparison-verdict"><h2>Comparison verdict</h2>
      ${edit ? `<p>${moment ? 'If the line gives away the action, check whether it still matches the sound when you move it.' :
        'If you spot the hint sooner, check whether it also helps you choose the next move.'}
        <a href="${replay}">Review both versions ↑</a></p>` : ''}
      ${experiment ? `<p class="prose">${e(saved.criterion)}</p><a href="${replay}">Review both versions</a>` : ''}
      ${listeningReview(base, changes)}
      ${guided && !receipt ? comparisonPractice(base, saved, exportOptions, inlineGame) : ''}
      <div data-decision>${receipt ? receipt.decision : `<form method="post" action="${path}">
          ${guided ? `<input type="hidden" name="evidence" value="${e(crewLink?.revised_job ?? guide?.signature ?? 'none')}">` : ''}
          <label>Verdict<select name="verdict" required><option value="">Choose a verdict</option>${options(verdicts)}</select></label>
          ${area('observations', 'What did you observe?', comparisonLimits.observations)}
          <button class="action">Record verdict</button><p role="status"></p></form>`}</div>
      ${guided ? '<script defer src="/comparison-practice.js"></script>' : ''}
    </section>`;
  return layout(cuePair ? 'Compare gameplay cues' : 'Revision comparison', `
    ${placement?`<a class="back" href="${base}/workspace/${e(placement.workflow)}#play-moments">← Film and game crew · Compare in play</a>`:''}
    ${placement?.continuity?`<section class="panel"><h2>Check after watching and after Skip</h2>
      <p dir="auto">${e(placement.continuity)}</p>
      <p class="meta">For each cut, try the next action both ways. Record where the outcome became unclear.</p></section>`:''}
    ${crewPanel ? crewPanel + decision : exportOptions.filmReviewPair?.hold ? '' : cuePair ? cueScreen(base, path, saved, cuePair, [baseline, candidate]) : experiment ?
      `<div class="experiment-heading"><a class="back" href="${experiment.path ? outcomeUrl(base, baseline.id, experiment.noteId) : base + '/comparisons?experiment=' + e(experiment.noteId)}">← ${e(project.title)} · Experiment</a>
        <h1>Compare versions</h1></div>
      <section class="panel"><h2 class="prose">${e(saved.criterion)}</h2>
        ${experimentSummary(base, experiment, experiment.question !== saved.criterion)}
        ${experiment.sourceEdit ? `<details class="review"><summary>Inspect the specialist edit</summary>
          <p>These replacements went into the private build. Your workspace has its own history.</p>
          ${sourceReplacement(experiment.sourceEdit.change)}
          <a href="${base}/missions/${e(experiment.sourceEdit.missionId)}#task-${e(experiment.sourceEdit.testId)}">Review the preview and retest options</a>
        </details>` : ''}
        ${changeSummary(changes, experiment.path)}
        <div class="row"><a class="action" href="${replay}">Review both versions ↓</a>
        <a href="#comparison-verdict">${saved.verdict ? 'View verdict' : 'Your verdict'} ↓</a></div></section>`
      : edit ? `<header class="cue-heading edit-heading">
        <div class="row"><a href="${base}/comparisons/${edit.source}/impressions?review=${edit.review}#try-change">← Back to first impressions</a>
        <a href="#comparison-verdict">${saved.verdict ? 'View verdict' : 'Notes and verdict'} ↓</a></div>
        <h1>${moment ? 'Check the caption timing' : 'Check the hint position'}</h1>
        <p class="cue-change">${e(candidate.notes)}</p><p>${e(saved.criterion)}</p></header>`
      : placement?`<header class="experiment-heading">
        <h1>Compare in play</h1>
        <p class="prose">${e(saved.criterion)}</p>
        <div class="row">${placement.labels.map((label,i)=>`<a class="quiet" href="#play-${i}">${e(label)} ↓</a>`).join('')}
          <a class="quiet" href="#comparison-verdict">${saved.verdict?'Your verdict':'Choose after playing'} ↓</a></div>
      </header>`
      : `<div class="hero"><a class="back" href="${base}/comparisons">← Compare revisions</a><h1>Revision comparison</h1>
      <p>${e(project.title)}</p></div>
    <section class="panel"><h2>Shared criterion</h2><p class="prose">${e(saved.criterion)}</p></section>`}
    ${!edit && !cuePair && !crewPanel && baseline.videoAvailable && candidate.videoAvailable ? `<p>
      <a class="quiet" href="${path}/impressions" target="_blank" rel="noopener">Compare first impressions ↗</a></p>` : ''}
    ${guide ? comparisonCoach(base, path, guide, [baseline, candidate], saved.verdict, inlineGame, changes) + decision : ''}
    ${exportOptions.filmReviewPair ? '' : receipt?.next || (guided ? '<div data-next-revision hidden></div>' : '')}
    ${crewPanel ? '<details><summary>Full revisions and test results</summary>' : ''}
    ${exportOptions.filmReviewPair ? outcomeComparison(base, exportOptions.filmReviewPair, baseline, candidate, changes, experiment) +
      '<details><summary>Full revisions and test results</summary>' : ''}
    ${moment && !edit ? `<p>${moment.findingId ? `<a href="${base}/workbench/${e(moment.findingId)}#film-review">Return to the reported moment</a> · ` : ''}
      ${moment.candidateMs === undefined ? 'Only the original has a mark. Find the matching moment in the other cut.' :
        'Replay each cut from up to one second before its mark. Starting one pauses the other.'}</p>` : ''}
    ${moment || changes?.moves?.length ? '<script src="/film-moment.js" defer></script>' : ''}
    <div class="detail-grid comparison-grid${edit ? ' edit-versions' : ''}" id="comparison-versions">${[baseline, candidate].map((v, i) =>
      comparisonVariant(base, v, placement?.labels[i] ?? (edit ? (i ? 'Revision' : 'Original') : (i ? 'Candidate' : 'Baseline')), exportOptions.working,
        i ? moment?.candidateMs : moment?.originalMs, inlineFilm || inlineGame || cuePair || exportOptions.filmReviewPair?.hold,
        exportOptions.filmReviewPair ? '' : cuePlayback(changes, i), edit && (i ? edit.revision : edit.original), placement?i:null)).join('')}</div>
    ${edit && baseline.videoAvailable && candidate.videoAvailable ? `<p>Replay starts up to a second before each line. Starting one pauses the other.
      <a href="${path}/impressions" target="_blank" rel="noopener">Compare first impressions ↗</a></p>` : ''}
    ${exportOptions.guide?.evidence.kind === 'game' ? '<a href="#compare-coach">Back to the playtests and verdict</a>' : ''}
    ${(edit || placement) && !guide ? decision : ''}
    ${baseline.build && candidate.build && (exportOptions.playtest?.configured || exportOptions.playtest?.runs.length)
      ? comparisonPlaytests(base, path, exportOptions.playtest) : ''}
    ${exportOptions.startup ? comparisonStartupChecks(base, path, [baseline, candidate], exportOptions.startup) : ''}
    ${exportOptions.filmReviewPair || crewPanel ? '</details>' : ''}
    ${exportOptions.guide || cuePair || edit || crewPanel || placement ? '' : decision}
    ${exportOptions.filmReviewPair ? receipt?.next || '<div data-next-revision hidden></div>' : ''}
    ${exportOptions.configured || exportOptions.renders.length
      ? comparisonVideoExport(base, path, [baseline, candidate], exportOptions) : ''}`, 'studio');
}

function browserAssetEvidence(assets) {
  return `<ul class="artifact-list">${assets.map(asset => `<li><code>${e(asset.path)}</code> ·
    <a href="${assetPath(asset.asset_id)}#version-${e(asset.version_id)}">${e(asset.title)} · ${e(asset.label)}</a>
    ${asset.credit ? `<br>Credit ${e(asset.credit)}` : ''}${asset.rights ? `<br>Usage rights ${e(asset.rights)}` : ''}
    <br>SHA-256 <code class="preview-hash">${e(asset.sha256)}</code></li>`).join('')}</ul>`;
}

function releaseDetailsEditor(revision, target) {
  const details = revision.releaseDetails ?? {};
  if (revision.published) return revision.releaseDetails ? `<details><summary>Published release details</summary>
    ${releaseGuide(details)}</details>` : '';
  return `<details><summary>Release details</summary><form class="review" method="post" action="${target}/release-details">
    <p class="muted">These details become public with this revision and are locked when you publish it.</p>
    <label>Genre<select name="genre"><option value="">Unspecified</option>${options(releaseGenres, details.genre)}</select></label>
    <fieldset class="scope-actions"><legend>Platforms</legend>
      ${Object.entries(releasePlatforms).map(([key, label]) => `<label>
        <input type="checkbox" name="platform-${key}" value="yes"${details.platforms?.includes(key) ? ' checked' : ''}> ${e(label)}</label>`).join('')}
    </fieldset>
    ${Object.entries(releaseDetailFields).map(([key, label]) => `<label>${e(label)}
      <textarea name="${key}" rows="3" maxlength="${releaseDetailLimit}">${e(details[key])}</textarea></label>`).join('')}
    <button class="quiet">Save release details</button>
  </form></details>`;
}

function desktopStartupPanel(revision, path, target, platform, canRun, mappedWorker) {
  const checks = revision.desktopStartupChecks ?? [];
  const eligible = desktopStartupTarget(revision.buildEvidence, platform, process.arch);
  if (!checks.length && !eligible && !mappedWorker) return '';
  return `<details><summary>Desktop startup${checks.length ? ' · ' + (checks[0].outcome === 'passed' ? 'Passed' : 'Failed') : ''}</summary>
    ${checks.length ? `<ul class="artifact-list">${checks.map(check => `<li>
      <a href="${path}/missions/${e(check.missionId)}">${check.outcome === 'passed' ? 'Passed' : 'Failed'} startup check</a>
      · <code class="preview-hash">${e(check.marker)}</code>
      ${check.runtime ? ` · ${e(check.runtime.tool)}` : ''}
      ${check.worker ? ` · ${e(check.worker)}` : ''}
      ${check.reason ? `<p>${e(check.reason)}</p>` : ''}</li>`).join('')}</ul>` : ''}
    ${eligible && canRun ? `<form method="post" action="${target}/desktop-startup">
      <p>Run a temporary copy on this host. Test mode must log the expected line and exit within 30 seconds.</p>
      ${input('expectedLog', 'Expected startup log line', desktopStartupMarkerLimit)}
      <button class="action">Draft desktop startup check</button>
    </form>` : eligible ? `<a href="${path}/missions">Allow Test for the desktop startup tester in Missions</a>` : ''}
    ${mappedWorker ? `<form method="post" action="${target}/desktop-startup">
      <input type="hidden" name="location" value="worker">
      <p>Run a temporary copy on ${e(mappedWorker)}, which produced this package.</p>
      ${input('expectedLog', 'Expected worker startup line', desktopStartupMarkerLimit)}
      <button class="action">Draft worker startup check</button>
    </form>` : ''}
    </details>`;
}

function publishRevisionForm(revision, target, { choices, selected, releaseId, lastRestoreId }) {
  if (revision.decision !== 'accepted' || revision.held ||
      !(revision.url || revision.hasWebBuild || revision.hasHostedVideo || revision.buildEvidence?.hostedPackage)) return '';
  const primary = releaseTarget({ evidence: revision.buildEvidence, destination: revision.destination, url: revision.url });
  const options = choices.filter(option => option.id !== revision.id && option.label !== primary?.label);
  const grouping = options.length > 0 || (revision.current && selected.length > 0);
  if (revision.current && !grouping) return '';
  return `<form method="post" action="${target}/publish">
    <input type="hidden" name="expectedReleaseId" value="${e(releaseId ?? '')}">
    <input type="hidden" name="expectedRestoreId" value="${e(lastRestoreId)}">
    ${grouping ? `<input type="hidden" name="packageSelection" value="yes">
      <details${revision.current ? ' open' : ''}><summary>Additional release destinations</summary>
        ${options.length ? `<fieldset class="scope-actions"><legend>Accepted downloads and storefronts</legend>
          ${options.map(option => `<label><input type="checkbox" name="package-${e(option.id)}" value="yes"
            ${revision.current && selected.includes(option.id) ? 'checked' : ''}> ${e(option.label)} · ${e(option.revision)}</label>`).join('')}
        </fieldset>` : '<p>No additional destinations are currently available.</p>'}
      </details>` : ''}
    <button class="action">${revision.current ? 'Update release destinations' : `Publish ${e(revision.label)}`}</button>
    ${grouping ? `<button class="quiet" formmethod="get" formaction="${target}/listing-preview">Preview selected destinations</button>` : ''}
    </form>`;
}

function androidStartupPanel(revision, path, target, { configured, bundleConfigured, allowed }) {
  const bundle = revision.buildEvidence?.kind === 'android-bundle';
  if (!bundle && revision.buildEvidence?.kind !== 'android-apk') return '';
  if (bundle) configured = bundleConfigured;
  const checks = revision.androidStartupChecks ?? [];
  if (!configured && !checks.length) return '';
  return `<details><summary>Android startup${checks.length ? ` · ${checks[0].outcome === 'passed' ? 'Passed' : 'Failed'}` : ''}</summary>
    ${checks.length ? `<ul class="index">${checks.map(check => `<li>
      <a href="${path}/missions/${e(check.missionId)}#task-${e(check.taskId)}">${check.outcome === 'passed' ? 'Passed' : 'Failed'} startup check</a>
      · Android API ${e(check.device.api)} · ${e(check.device.abi)}
      ${check.findingId ? `<a href="${path}/workbench/${e(check.findingId)}">Open Workbench finding</a>` : ''}</li>`).join('')}</ul>` : ''}
    ${configured && allowed ? `<form method="post" action="${target}/android-startup">
      <p>${bundle
        ? 'Generate APK splits from this exact App Bundle, sign them with a temporary test key, and launch the app on the dedicated emulator. Studio removes the test installation afterward.'
        : 'Install and start this exact APK on the dedicated test emulator. Studio removes the test installation afterward.'}</p>
      <button class="action">Draft Android startup check</button></form>`
      : configured ? `<a href="${path}/missions">Allow Test for the Android Startup Specialist in Missions</a>` : ''}
  </details>`;
}

function googlePlayTestingPanel(revision, target, canCheck) {
  if (revision.buildEvidence?.kind !== 'android-bundle' || (!canCheck && !revision.googlePlayTests?.length)) return '';
  const checks = revision.googlePlayTests ?? [];
  return `<details><summary>Google Play testing</summary>
    ${checks.length ? `<ul class="index">${checks.map(check => `<li>
      <p><code>${e(check.track)}</code> · Version code ${e(check.version_code)} · Last verified
        ${sessionTime(check.checked_at)}</p>
      <p>Matched bundle SHA-256 <code class="preview-hash">${e(check.upload_sha256)}</code></p>
      ${check.opt_in_url ? `<a href="${e(check.opt_in_url)}" target="_blank" rel="noreferrer">Open tester opt-in link ↗</a>` : ''}</li>`).join('')}</ul>` : ''}
    ${canCheck ? `<form method="post" action="${target}/google-play-test">
      <label>Testing track identifier<input name="track" value="qa" maxlength="86" required autocapitalize="off" spellcheck="false"></label>
      <label>Tester opt-in link <span class="muted">optional</span><input name="optInUrl" type="url" maxlength="2048"></label>
      <p>Use <code>qa</code> for internal testing or the testing track identifier from Play Console. The check matches the published version and its uploaded bundle.</p>
      <button class="action">Verify Google Play testing</button>
    </form>` : ''}
  </details>`;
}

function revisionCard(revision, path, canRecordGameplay, desktopStartupPlatform, canRunDesktopStartup, downloads, mappedWorker, androidStartup,
  publicDialogueConfigured) {
  const target = `${path}/revisions/${encodeURIComponent(revision.id)}`;
  return `<article class="revision panel" id="revision-${e(revision.id)}">
    <header><h3>${e(revision.label)}</h3><span class="type">${e(revisionStatus(revision))}</span></header>
    <p class="prose">${e(revision.notes)}</p>
    ${revision.rating ? `<p class="muted">Player rating · ${e(ratingSummary(revision.rating))}</p>` : ''}
    ${revision.npcCount ? `<p class="muted">Live characters in private preview · ${e(revision.npcCount)}</p>` : ''}
    ${revision.mission_id ? `<p><a href="${path}/missions/${e(revision.mission_id)}">Mission evidence · ${e(revision.mission_title)}</a></p>` : ''}
    <div class="row"><a class="quiet" href="${path}/canvas?revision=${e(revision.id)}">Open on Canvas</a>
      <a class="quiet" href="${path}/finish?revision=${e(revision.id)}">Finish &amp; share</a>
      ${revision.hasWebBuild ? `<a class="quiet" href="${target}/play">Play web build</a>
      <a class="quiet" href="${target}/play/export">Download browser ZIP</a>
      ${revision.browserBuild?.offlineHtml ? `<a class="quiet" href="${target}/play/export?format=html">Download offline HTML</a>` : ''}
      <a class="quiet" href="${path}/workbench/browser-qa?revision=${e(revision.id)}">Browser QA</a>` : ''}
    ${revision.hasPreview ? `<a class="quiet" href="${target}/preview">Watch private preview</a>` : ''}
    ${revision.hasPlayableFilm ? `<a class="quiet" href="${target}/outcomes">Review outcomes</a>
      <a class="quiet" href="${target}/teaser">Opening-scene teaser</a>` : ''}
    ${nativeDownloads(target, revision.buildEvidence)}
    ${revision.url ? `<a rel="noreferrer" target="_blank" href="${e(revision.url)}">Open revision ↗</a>` : ''}
    ${isPrivateIOSPackage(revision.buildEvidence) ? '' : `<a class="quiet" href="${target}/listing-preview">Preview listing</a>`}
    ${revision.listing_draft_id ? `<a class="quiet" href="${target}/listing-preview?savedDraft=yes">Open saved release draft</a>
      <form action="${target}/discard-release-draft" method="post">
        <input type="hidden" name="expectedDraftId" value="${e(revision.listing_draft_id)}">
        <button class="quiet">Discard release draft</button>
      </form>` : ''}
    ${canRecordGameplay ? `<a class="quiet" href="${target}/gameplay">Gameplay footage</a>` : ''}
    <a class="quiet" href="${path}/marketing?revision=${e(revision.id)}#launch-team">Launch copy</a>
    <a class="quiet" href="${path}/workbench?revision=${e(revision.id)}">Findings</a>
    <a class="quiet" href="${target}/council">Review council</a></div>
    ${revision.buildEvidence ? buildEvidencePanel(revision.buildEvidence, revision) : ''}
    ${revision.walk_route?`<p><a href="${path}/places/floors/${e(revision.walk_route)}">Open the saved camera route</a></p>`:''}
    ${revision.opening_id ? `<p>Title Studio · <a href="${path}/titles/${e(revision.opening_id)}">Open the source title</a></p>` : ''}
    ${revision.browserBuild?.source === 'scan-game' ? `<p>Find the shot · WebGL 2
      ${revision.scan_walk ? ` · <a href="${path}/splats/${e(revision.scan_walk)}#scan-game">Open the source in Splat camera</a>` : ''}</p>`
      : revision.browserBuild?.source === 'environment' ? `<details><summary>Three.js ${e(revision.browserBuild.version)} build evidence</summary>
      <p>${revision.browserBuild.offlineHtml ? 'Single-file HTML' : 'Standard build'} · <a href="${path}/content/environment?timeline=${e(revision.browserBuild.environmentVersion)}">Main environment</a></p>
      <p>Environment kit SHA-256 <code class="preview-hash">${e(revision.browserBuild.kitSha256)}</code></p>
      <p>Weather SHA-256 <code class="preview-hash">${e(revision.browserBuild.profileSha256)}</code></p>
      ${revision.browserBuild.alternateWeather ? `<p><a href="${path}/content/environment?timeline=${e(revision.browserBuild.alternateWeather.versionId)}">Alternate weather</a>
        · SHA-256 <code class="preview-hash">${e(revision.browserBuild.alternateWeather.profileSha256)}</code></p>` : ''}</details>`
      : revision.browserBuild ? `<details><summary>${revision.browserBuild.tool === 'godot' || revision.browserBuild.godotWeb
      ? 'Godot' : e(revision.browserBuild.engine ?? 'Vite')} ${e(revision.browserBuild.version)} build evidence</summary>
      ${revision.browserBuild.networkBuild ? `<p>Build worker ${e(revision.browserBuild.networkBuild.worker)}</p>` : ''}
      ${revision.browserBuild.tool === 'godot' || revision.browserBuild.godotWeb
        ? `<p>${e((revision.browserBuild.godotWeb ?? revision.browserBuild).preset)} preset · ${e(revision.browserBuild.sourceFiles)} source files</p>
        <p>Passed smoke test <code>${e((revision.browserBuild.godotWeb ?? revision.browserBuild).smoke)}</code></p>` :
        `<p>${revision.browserBuild.node ? `Node ${e(revision.browserBuild.node)} · ` : ''}${e(revision.browserBuild.sourceFiles)} source files</p>`}
      <p>Source SHA-256 <code class="preview-hash">${e(revision.browserBuild.sourceSha256)}</code></p>
      ${revision.browserBuild.libraryAssets?.length ? browserAssetEvidence(revision.browserBuild.libraryAssets) : ''}</details>` : ''}
    ${revision.visit_source ? `<p><a href="${path}/workspace/${e(revision.visit_source)}">Open the saved character visit</a></p>` : ''}
    ${revision.level_version ? `<p><a href="${path}/levels/${e(revision.level_version)}">Open the source in Level Studio</a></p>` : ''}
    ${revision.encounter_version ? `<p><a href="${path}/encounters/${e(revision.encounter_version)}">Open the source in Encounter Studio</a></p>` : ''}
    ${revision.system_version ? `<p><a href="${path}/systems/${e(revision.system_version)}">Open the source rules in Systems lab</a></p>` : ''}
    ${revision.modelTrial ? modelTrialEvidence(path, revision.modelTrial) : ''}
    ${revision.filmScreening ? `<p>Film draft ${e(revision.filmScreening.version)} ·
      ${revision.filmScreening.retest
        ? (revision.filmScreening.passed ? 'Original finding retest passed' : 'The original finding retest is required for publication')
        : (revision.filmScreening.passed ? 'Screening passed' : 'A passing screening is required for publication')}.</p>` : ''}
    ${revision.editorTest ? editorTestPanel(revision.editorTest, path) : ''}
    ${desktopStartupPanel(revision, path, target, desktopStartupPlatform, canRunDesktopStartup, mappedWorker)}
    ${androidStartupPanel(revision, path, target, androidStartup)}
    ${googlePlayTestingPanel(revision, target, androidStartup.canCheckPlayTesting)}
    ${releaseDetailsEditor(revision, target)}
    ${revision.decision ? `<div class="review"><p class="muted">${e(revision.reviewer)} · ${e(revision.reviewed_at.slice(0, 10))}</p>
      <p class="prose">${e(revision.evidence)}</p></div>` : `
      ${reviewForm(target)}`}
    ${!revision.url && !revision.hasWebBuild && !revision.hasHostedVideo && !revision.buildEvidence?.hostedPackage && !isPrivateIOSPackage(revision.buildEvidence) ?
      `<details><summary>Add release destination</summary><form method="post" action="${target}/destination">
      <label>Destination type<select name="destination">${options(destinations, revision.destination)}</select></label>
      ${input('url', 'Destination URL', 2048, 'url')}<button class="quiet">Save destination</button></form></details>` : ''}
    ${revision.hasWebBuild && revision.decision === 'accepted' && (!revision.held || revision.web_download) ?
      `<form method="post" action="${target}/web-download">
        <input type="hidden" name="visibility" value="${revision.web_download ? 'private' : 'public'}">
        <button class="quiet">${revision.browserBuild?.offlineHtml
          ? (revision.web_download ? 'Remove public ZIP and HTML' : 'Offer ZIP and offline HTML on Discover')
          : (revision.web_download ? 'Remove public browser ZIP' : 'Offer browser ZIP on Discover')}</button>
      </form>` : ''}
    ${revision.publicDialogue || (publicDialogueConfigured && revision.npcCount && revision.hasWebBuild && revision.decision === 'accepted' && !revision.held) ?
      `<details><summary>Live characters on Discover</summary><form method="post" action="${target}/public-dialogue">
        <p>${revision.publicDialogue ? (publicDialogueConfigured ? 'Public dialogue is enabled for this revision while it is current on Discover.' :
          'This revision is opted in. Public dialogue is turned off on this host.') :
          'Players can talk to the characters pinned to this revision. The local model may repeat material from the selected character cards.'}</p>
        <input type="hidden" name="visibility" value="${revision.publicDialogue ? 'private' : 'public'}">
        <button class="quiet">${revision.publicDialogue ? 'Turn off public dialogue' : 'Enable public dialogue'}</button>
      </form></details>` : ''}
    ${revision.filmScreening && !revision.filmScreening.passed ? '' : publishRevisionForm(revision, target, downloads)}
  </article>`;
}

function automaticCouncilLink(base, status) {
  if (!status) return '';
  if (status.mission_id) return `<p><a href="${base}/missions/${e(status.mission_id)}">Open revision council mission</a></p>`;
  if (!status.active) return '<p class="muted">Automatic review was held after a scope change.</p>';
  return `<p class="muted">${e(status.message || 'Revision queued for automatic review.')}</p>`;
}

export function councilPage(project, source, runs, scope, automatic) {
  const base = projectPath(project.id);
  const { version, media, build } = source;
  const revision = `${base}/revisions/${e(version.id)}`;
  const expected = Object.keys(councilSeats).length;
  return layout('Review council', `<div class="hero"><a class="back" href="${base}#revision-${e(version.id)}">← Revision ${e(version.label)}</a>
    <h1>Review council</h1><p>${e(project.title)} · ${e(version.label)}</p>
    <div class="row">${media ? `<a class="quiet" href="${revision}/preview">Watch this cut</a>` : ''}
    ${build ? `<a class="quiet" href="${revision}/play">Play this build</a>` : ''}</div></div>
    <div class="detail-grid"><section class="panel"><h2>Council of Judges</h2>
      <p>Two judges read the same evidence independently. The Improvement Council compares their findings and proposes a retest. Acceptance remains a separate creator decision.</p>
      ${source.comparisons?.length ? `<p>Creator comparisons included in the next review</p>
        ${creatorComparisons(source.comparisons, base)}` : ''}
      ${source.desktopTests?.length ? `<h3>Recorded desktop startup checks</h3>${councilDesktopReports(source.desktopTests, base)}` : ''}
      ${canConveneCouncil(scope) ? `<form class="review" method="post" action="${revision}/council">
        ${area('observations', 'Playtest or screening observations', councilNotesLimit)}
        <p class="muted">Include what you saw, how to reproduce it and what you could verify.</p>
        <button class="action">${scope.mode === 'yolo' ? 'Start council review' : 'Draft council review'}</button></form>`
        : `<p><a href="${base}/missions?agents=1#scope">Allow Plan for the local review council</a></p>`}
    </section>
    <section class="panel"><h2>Council reports</h2>
      ${automaticCouncilLink(base, automatic)}
      ${runs.length ? `<ul class="index">${runs.map(run => `<li><a href="${base}/missions/${e(run.id)}">Council review</a>
        <p class="muted">${e(formatPostTime.format(new Date(run.created_at)))} · ${e(run.completed === expected ? 'Completed' : run.state)} · ${run.completed}/${expected} reports</p></li>`).join('')}</ul>`
        : '<p class="muted">This version has no council reports yet.</p>'}</section></div>`, 'studio');
}

function captionTrack(track, path, enabled = true) {
  return track ? `<track kind="captions" src="${path}" srclang="${e(track.language)}" label="${e(track.label)}"${track.burned || !enabled ? '' : ' default'}>` : '';
}

function captionDownload(track, path) {
  return track ? `<p><a class="quiet" href="${path}" download="captions.vtt">Download captions</a></p>` : '';
}

export function watchPage(entry, media, captions, campaign, viewer, linkedReport) {
  const path = releasePath(entry.id);
  return layout(`Watch ${entry.title}`, `
    <div class="hero${linkedReport ? ' feedback-screen' : ''}">
      ${releaseBack(campaignReleasePath(entry.id, campaign), 'Release and feedback', linkedReport && entry.id)}<h1>${e(entry.title)}</h1>
      <p>${e(entry.creator)} · ${e(entry.revision)}</p>
      ${entry.releaseDetails ? `<details><summary>Release details</summary>${releaseGuide(entry.releaseDetails)}</details>` : ''}</div>
    <section class="panel"><video class="review-video" aria-label="${e(entry.title)}" controls playsinline preload="metadata"
      data-release-experience="${path}/experience" data-campaign="${e(campaign)}">
      <source src="${path}/watch/media" type="${e(media.type)}">
      ${captionTrack(captions, `${path}/watch/captions`)}
      Your browser does not support embedded video.
    </video>
    ${linkedReport === 'pending' ? `<button type="button" class="quiet" data-return-moment="/community/feedback?release=${e(entry.id)}" hidden>Report this moment again</button>` : ''}
    <div data-film-feedback hidden>
      <button type="button" class="action" data-mark>Leave a note at this moment</button>
      <p role="status" data-receipt></p>
      <form hidden action="${path}/feedback" method="post" class="review">
        <input type="hidden" name="positionMs">
        ${campaign ? `<input type="hidden" name="campaign" value="${e(campaign)}">` : ''}
        <p role="status"></p>
        ${area('note', 'What did you notice here?', feedbackLimits.note)}
        <label>What would you change? (optional)<textarea name="expected" rows="2" maxlength="${feedbackLimits.expected}"></textarea></label>
        ${viewer ? '<label><input type="checkbox" name="updates" value="yes"> Receive private creator updates</label>' : ''}
        <div class="row"><button class="action">Send private note</button><button type="reset" class="quiet">Cancel</button></div>
      </form>
    </div>
    <p><a class="quiet" href="${path}/watch/media" download="film.mp4">Download video</a></p>
    ${captionDownload(captions, `${path}/watch/captions`)}</section><script src="/release-experience.js" defer></script>`, 'discovery');
}

export function previewPage(project, revisionId, label, media, captions) {
  const path = projectPath(project.id);
  const revision = `revision-${e(revisionId)}`;
  const preview = `${path}/revisions/${e(revisionId)}/preview`;
  return layout(`Preview ${label}`, `
    <div class="hero"><a class="back" href="${path}#${revision}">← ${e(project.title)}</a>
      <h1>Preview ${e(label)}</h1><p>Private Studio preview</p></div>
    <section class="panel">
      <video class="review-video" aria-label="${e(project.title)} ${e(label)}" controls playsinline preload="metadata">
        <source src="${preview}/media" type="${e(media.type)}">
        ${captionTrack(captions, `${preview}/captions`)}
        Your browser does not support embedded video.
      </video>
      ${captionDownload(captions, `${preview}/captions`)}
      <p><a href="${path}/revisions/${revisionId}/first-screening">First screening · Invite a viewer or read responses →</a></p>
      <p><a href="${path}/revisions/${revisionId}/review-copy">Offline screening · Download a copy or bring feedback back →</a></p>
      <details><summary>Preview file details</summary><p>${e(formatBytes.format(media.size))} bytes</p>
        <p>SHA-256 <code class="preview-hash">${e(media.sha256)}</code></p></details>
      <a class="quiet" href="${path}#${revision}">Return to revision review</a>
    </section>${findingCaptureForm(project.id, revisionId, 'video')}`, 'studio');
}

function gameplayTools(path, capture) {
  const bytesMiB = gameplayLimits.bytes / (1024 * 1024);
  return `<section class="panel gameplay-tools" data-gameplay-footage="${e(path)}"
    data-byte-limit="${gameplayLimits.bytes}" data-recording-seconds="${gameplayLimits.recordingSeconds}" data-capture-mode="${e(capture ?? '')}">
    <h2>Gameplay footage</h2>
    <div class="row">${capture ? `<button class="quiet" type="button" data-record hidden>${capture === 'window' ? 'Record game window' : 'Record gameplay'}</button>
      <button class="quiet" type="button" data-stop hidden>Stop recording</button>` : ''}
      ${capture === 'player' ? `<button class="quiet" type="button" data-camera-take hidden>Preview camera take</button>
        <a href="${e(path)}">Saved footage</a>` : ''}
      <label>Upload a clip<input type="file" accept=".mp4,.webm,video/mp4,video/webm" aria-describedby="gameplay-limits"></label>
      <button class="action" type="button" data-save disabled>Save to Library</button></div>
    <p class="muted" id="gameplay-limits">MP4 or WebM up to ${gameplayLimits.seconds} seconds and ${bytesMiB} MiB.</p>
    <p role="status"></p><video class="footage-preview" aria-label="Selected footage" controls playsinline preload="metadata" hidden></video>
    <script type="module" src="/gameplay.js"></script>
  </section>`;
}

export function gameplayPage(project, revision, clips, configured) {
  const base = projectPath(project.id);
  const path = `${base}/revisions/${e(revision.id)}/gameplay`;
  return layout('Gameplay footage', `
    <div class="hero"><a class="back" href="${base}#revision-${e(revision.id)}">← ${e(project.title)}</a>
      <h1>Gameplay footage</h1><p>${e(revision.label)}</p></div>
    ${configured ? gameplayTools(path, project.media === 'game' ? 'window' : undefined)
      : '<p class="panel">Enable the local FFmpeg worker to save gameplay footage.</p>'}
    ${clips.length ? `<section class="panel"><h2>Recent footage</h2><ul class="index">${clips.map(clip => `<li>
      <a href="${assetPath(clip.asset_id)}#version-${e(clip.version_id)}">${e(clip.title)}</a>
      <p class="muted">${clip.duration.toFixed(2)} s · <a href="${base}/review-rounds?source=clip-${e(clip.version_id)}">Review this recording</a>
        · <a href="${base}/playtest-trailers/new/${e(clip.version_id)}">Make a trailer</a></p></li>`).join('')}</ul></section>` : ''}`, 'studio');
}

function flightOutcome(result) {
  if (result.finished) return `${result.time.toFixed(2)} s · ${result.spare.toFixed(2)} s left`;
  return `Missed beacon ${result.missed} · ${result.closestMetres.toFixed(1)} m closest` +
    (result.extraSeconds !== undefined ? ` · needed ${result.extraSeconds.toFixed(2)} s more` : '');
}

export function flightReportPage({ course, runs, summary, chart, path = '', fingerprint, parent, configured, offline }) {
  const base = path.slice(0, -'/flight'.length);
  const current = summary.options.find(option => option.pace === course.pace);
  const replay = { gates: course.gates, bounds: course.bounds, tracks: runs.map(run => run.track) };
  const editable = configured && !offline;
  const content = `<div class="flight-report">
    ${offline ? '' : `<div class="row"><a href="${e(base)}/play">← Play this revision</a>
      <a href="${e(base)}/council">Review council</a>
      <a href="${e(path)}?format=html" download>Download replay</a></div>`}
    <header>
      <div><p class="kicker">GameBrain / Flight test</p><h1>${e(course.title)}</h1>
        <p>${course.gates.length} beacons · ${formatBytes.format(Math.round(course.distance))} m · ${current.label} · ${course.seconds} s limit</p></div>
      <div class="flight-count"><strong>${current.finishes} / ${runs.length}</strong>simulated finishes</div>
    </header>
    ${!offline && parent ? `<p class="flight-history">Time allowance changed from ${parent.seconds} s to ${course.seconds} s.
      <a href="${e(base.slice(0, base.lastIndexOf('/')))}/${e(parent.revisionId)}/flight">Compare with the ${flightPaces[parent.pace]} test</a></p>` : ''}
    <section class="flight-stage" aria-label="Course replay" data-replay="${e(JSON.stringify(replay))}">
      <div class="flight-plot">
        <div class="row"><h2>Flight paths</h2>
          ${runs.length === 4 ? `<select aria-label="Replay weather"><option value="0">Main weather</option>
            <option value="2">Alternate weather</option></select>` : '<span>Main weather</span>'}</div>
        ${chart ? `<img hidden alt="" src="data:image/png;base64,${chart.png}">` : ''}
        <canvas aria-label="North-up route with numbered beacons and two simulated flight paths"></canvas>
        <div class="flight-time">
          <button type="button" class="action">Replay</button>
          <input aria-label="Replay time in seconds" type="range" min="0" step=".01" max="${course.seconds}" value="0">
          <output></output>
        </div>
      </div>
      <div class="flight-scores">
        <h2>Run results</h2>
        ${runs.map(({ result, splits }, i) => `<details class="flight-score" data-run="${i}">
          <summary><span>${result.take} · ${result.steering}</span>
          <strong class="${result.finished ? '' : 'flight-miss'}">${e(flightOutcome(result))}</strong></summary>
          ${splits.length ? `<p>Beacon times in seconds</p><ol>${splits.map(time => `<li>${time.toFixed(2)}</li>`).join('')}</ol>` : '<p>No beacons reached.</p>'}
        </details>`).join('')}
      </div>
    </section>
    ${chart?.credits ? `<p class="flight-credit">${e(chart.credits)}</p>` : ''}
    <section class="flight-forecast"><h2>Time allowance</h2>
      <p>${e(summary.focus)} ${e(summary.advice)}</p>
      ${editable ? `<form method="post" action="${e(path)}"><input type="hidden" name="fingerprint" value="${e(fingerprint)}">` : ''}
      <div class="flight-options">${summary.options.map(option => `<div ${option === current ? 'class="flight-current"' : ''}>
        <h3>${option.label} · ${option.seconds} s</h3>
        <p>${option.finishes} of ${runs.length} finish${option.spare !== null ? ` · ${option.spare.toFixed(2)} s minimum spare` : ''}</p>
        ${option === current ? '<strong>Current limit</strong>' : editable ?
          `<button class="quiet" type="submit" name="pace" value="${option.pace}">Save ${option.label} revision</button>` : ''}
      </div>`).join('')}</div>
      ${editable ? `<label>New revision label<input name="label" value="${e(course.title + ' · timing pass')}" maxlength="80" required></label>
        <p>This rebuilds with the current Studio player and the same route and weather. Keep the original world pinned. The new revision stays private.</p></form>` : ''}
    </section>
    <footer>${e(summary.method)} Each pilot turns toward the next beacon. These runs test steering and timing only.
      Check graphics, input devices and difficulty with human players.
      <details><summary>Test fingerprints (SHA-256)</summary><p>Browser manifest · <code>${e(fingerprint)}</code></p>
        <p>Player rules · <code>${e(summary.flightRuleSha256)}</code></p>
        <p>Simulator · <code>${e(summary.simulatorSha256)}</code></p></details>
    </footer>
  </div>`;
  if (!offline) return layout('Flight test', content + '<script type="module" src="/environment/flight-replay.js"></script>', 'studio');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
    <title>${e(course.title)} · Flight test</title><style>${offline.stylesheet}</style></head>
    <body><main class="shell">${content}</main><script>${offline.script}</script></body></html>`;
}

function cameraCrewPanel({ path, scope, configured, proposal, blender }, projectId, build, gameplay) {
  const base = projectPath(projectId);
  if (!proposal) return `<details class="panel"><summary>Direct a three-shot sequence</summary>
    <p>The Film Director plans the action. The Blender Camera and Shots Specialist places the cameras. The Editor chooses the pace. Preview all three shots before recording.</p>
    ${!configured ? '<p>Configure a local text model to direct the camera crew.</p>' : !canConsultSpecialists(scope)
      ? `<a href="${base}/missions?agents=1#scope">Allow Plan for Local specialist conversations</a>` :
      `<form method="post" action="${e(path)}?direct=sequence">
        <input type="hidden" name="manifest" value="${webBuildFingerprint(build)}">
        <input type="hidden" name="scopeId" value="${e(scope.id)}">
        <input type="hidden" name="requestId" value="${randomUUID()}">
        <label>Direction<textarea name="direction" required maxlength="${specialistMessageLimit}" rows="3"
          placeholder="Start at launch, orbit the skyline at peak rain, then pull back as the sky clears."></textarea></label>
        <label>Frame<select name="frame"><option value="wide">Landscape · 16∶9</option><option value="tall">Portrait · 9∶16</option><option value="square">Square</option></select></label>
        <button class="action">${scope.mode === 'yolo' ? 'Run camera crew' : 'Draft camera mission'}</button>
        <p class="muted">${scope.mode === 'yolo' ? 'YOLO starts all three local assignments in order.' : 'Review the three assignments before they run.'} Recording is a separate step.</p>
      </form>`}
  </details>`;
  const { sequence, missionId, intents, goal } = proposal;
  return `<section class="panel" data-camera-sequence="${e(JSON.stringify(sequence))}">
    <a href="${base}/missions/${e(missionId)}">← Camera crew</a>
    <h2>Three shots · ${sequence.duration} s</h2><p>${e(goal)}</p>
    <ol>${sequence.shots.map(({ plan, alternate }, i) => `<li><strong>${e(intents[i])}</strong>
      <p class="muted">${{ travel: 'Fly through', orbit: 'Orbit', track: 'Track subject' }[plan.move]} · ${plan.duration} s · ${alternate ? 'Alternate' : 'Main'} weather from ${plan.cue} s</p></li>`).join('')}</ol>
    <div class="row">${gameplay ? '<button class="action" data-open-sequence disabled>Open in viewfinder</button>' : ''}
      <button class="quiet" data-save-sequence disabled>Download sequence</button>
      ${blender ? `<form method="post" action="${e(path)}/export?format=blender" target="_blank" rel="noopener">
        <input type="hidden" name="manifest" value="${webBuildFingerprint(build)}">
        <input type="hidden" name="plan" value="${e(JSON.stringify(sequence))}">
        <button class="quiet">Pin crew’s Blender scene</button></form>` : ''}
      ${build.provenance.offlineHtml ? `<a class="quiet" href="${e(path)}/export?format=camera-player&amp;sequence=${e(missionId)}">Offline world with sequence</a>` : ''}
      <a href="${e(path)}">New direction</a></div>
    <p class="muted">These downloads contain the crew’s original plan. For your changes, update the shot, then choose Camera export and Read plan from player.</p>
    <p role="status">${gameplay ? 'Waiting for the player. You can also open the sequence file offline.' : 'Open the sequence in the offline player. Enable gameplay footage for in-page recording.'}</p>
    <script type="module" src="/camera-crew.js"></script>
  </section>`;
}

export function rescueReportPage(data) {
  const content = rescueReport(data, e);
  if (!data.offline) return layout('Rescue chart', content + '<script type="module" src="/environment/rescue-chart.js"></script>', 'studio');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
    <title>Rescue chart · GameBrain</title><style>${data.offline.stylesheet}</style></head>
    <body><main class="shell">${content}</main><script>${data.offline.script}</script></body></html>`;
}

function playerBuildForm(path, target, platform, scope, build, label) {
  return `<form method="post" action="${e(path)}?direct=${target}">
    <input type="hidden" name="manifest" value="${webBuildFingerprint(build)}">
    <input type="hidden" name="platform" value="${e(platform)}">
    <input type="hidden" name="scopeId" value="${e(scope.id)}">
    <input type="hidden" name="requestId" value="${randomUUID()}">
    ${target === 'web' ? `<label>Test screen<select name="profile">
      ${Object.entries(browserQaProfiles).map(([id, name]) => `<option value="${id}">${e(name)}</option>`).join('')}
    </select></label>` : ''}
    <button>${scope.mode === 'yolo' ? 'Start' : 'Draft'} ${e(label)} build and test</button>
  </form>`;
}

function playerAndroidPanel({ path, android: { previous, configured, scope } }, projectId, build) {
  const base = projectPath(projectId);
  const checked = previous?.revisionId && previous.outcome === 'passed';
  const progress = previous && (previous.state === 'draft' ? 'Review draft' : previous.state === 'paused' ? 'Paused'
    : checked ? 'Startup passed' : ['completed', 'failed'].includes(previous.building) ? 'Needs attention' : 'Check build');
  return `<details class="panel"${previous ? ' open' : ''}><summary>Build an Android test APK</summary>
    ${previous ? `<div class="row">
      <a href="${base}/missions/${e(previous.id)}">Latest Android mission · ${progress}</a>
      ${checked ? `<a href="${base}#revision-${e(previous.revisionId)}">Review startup</a>
        <a class="action" href="${base}/revisions/${e(previous.revisionId)}/android-apk">Download private test APK</a>` : ''}
    </div>` : ''}
    <p>Godot builds this version in temporary storage. Studio checks the signature, game data and resource links,
      starts the APK on the dedicated emulator and removes the test installation. The download stays private.</p>
    ${!configured ? '<p>Use a Linux Studio host with local Godot, Android export templates, SDK tools and a running test emulator. The editable Godot project includes an Android preset.</p>'
      : !scope ? `<a href="${base}/missions?agents=1#scope">Allow Build and Test for the Local Godot worker</a>`
      : playerBuildForm(path, 'android', 'android', scope, build, 'Android')}
  </details>`;
}

function playerWebPanel({ path, web: { previous, configured, scope }, film }, projectId, build) {
  const base = projectPath(projectId);
  return `<details class="panel"${previous ? ' open' : ''}><summary id="web-game">Build for the Web with Godot</summary>
    ${previous ? `<div class="row">
      <a href="${base}/missions/${e(previous.id)}">Latest Web mission</a>
      ${previous.revisionId ? `<a class="action" href="${base}/revisions/${e(previous.revisionId)}/play">Play Web build</a>
        <a href="${browserReportLink(base, previous.revisionId, previous.report)}">Browser check · ${e(previous.outcome)}</a>` : ''}
    </div>` : ''}
    <p>Godot makes a private Web version. The browser specialist opens it and saves a frame.
      Keep this original for a faster start. Phone emulation runs on the Studio host.</p>
    ${film ? '<p>Includes the saved scenes. Keep this page open during conversion. Try a scene and skip it before sharing.</p>' : ''}
    ${!configured ? '<p>Use a Studio host with <code>GAMEBRAIN_LOCAL_GODOT=1</code>, Web export templates and <code>GAMEBRAIN_BROWSER_EXECUTABLE</code> set to Chrome or Chromium.</p>'
      : !scope ? `<a href="${base}/missions?agents=1#scope">Allow Build and Test for the Local Godot worker and Browser Playtest Specialist</a>`
      : playerBuildForm(path, 'web', 'web', scope, build, 'Web')}
  </details>`;
}

function playerDesktopPanel({ path, previous, platform, scope, film }, projectId, build) {
  const base = projectPath(projectId);
  const system = name => name === 'windows' ? 'Windows' : 'Linux';
  const checked = previous?.revisionId && previous.outcome === 'passed';
  const progress = previous && (previous.state === 'draft' ? 'Review draft'
    : previous.building === 'failed' || previous.testing === 'failed' ? 'Needs attention'
    : previous.state === 'paused' ? 'Paused' : previous.building === 'completed' ? 'Check startup' : 'Check build');
  return `<details class="panel"${previous ? ' open' : ''}><summary id="desktop-game">Build a desktop game${platform ? ' · ' + system(platform) : ''}</summary>
    ${previous ? `<div class="row">
      <a href="${base}/missions/${e(previous.id)}">Latest ${system(previous.platform)} mission${previous.revisionId ? '' : ' · ' + progress}</a>
      ${previous.revisionId ? `<a href="${base}#revision-${e(previous.revisionId)}">Review startup · ${e(previous.outcome)}</a>` : ''}
      ${checked ? `<a class="action" href="${base}/revisions/${e(previous.revisionId)}/package">Download ${system(previous.platform)} game</a>` : ''}
    </div>` : ''}
    ${film ? '<p><strong>Includes saved film scenes.</strong> Studio converts the clips on this host when you prepare the build and again when it runs. Keep this page open while preparing. Check the captions and try both watching and skipping before release.</p>' : ''}
    <p>Godot builds a temporary copy of this version. A second worker launches the package and checks the startup log.
      The new revision stays private until you publish it.</p>
    ${!platform ? '<p>Enable <code>GAMEBRAIN_LOCAL_GODOT=1</code> on a Windows or Linux Studio host with matching Godot 4 export templates.</p>'
      : !scope ? `<a href="${base}/missions?agents=1#scope">Allow Build and Test for the Local Godot worker and Local desktop startup tester</a>`
      : playerBuildForm(path, 'desktop', platform, scope, build, system(platform))}
  </details>`;
}

function editorDownloads(path, kind = '') {
  const exported = kind === 'rescue' || kind === 'flight';
  const suffix = kind ? ' ' + kind + ' project' : ' project';
  const link = (engine, label, version, channel = 'stable') => {
    const params = new URLSearchParams(exported ? { format: channel === 'preview' ? 'unreal-preview' : engine } : {});
    params.set('version', version);
    if (engine === 'unreal') params.set('channel', channel);
    const url = (exported ? path : path + '/' + engine) + '?' + params;
    return `<a class="quiet" href="${e(url)}">Download ${label}${suffix}</a>`;
  };
  const current = engine => editorTarget(engine).version;
  return `${link('unity', 'Unity', current('unity'))}
    ${link('unreal', 'Unreal ' + current('unreal'), current('unreal'))}
    <details class="engine-targets"><summary>Editor versions and earlier targets</summary>
      <p>Current targets include Unity ${current('unity')} and Unreal ${current('unreal')} stable. Open a copy in the matching editor to test it.</p>
      <div class="row">${previousUnityEditors.map(version => link('unity', 'Unity ' + version, version)).join('')}
        ${link('unreal', 'Unreal ' + previousEditors.unreal, previousEditors.unreal)}
        ${link('unreal', 'Unreal 5.9 Preview', legacyUnrealPreview, 'preview')}
        ${kind === 'fitting' || exported ? link('godot', 'Godot ' + previousEditors.godot, previousEditors.godot) : ''}
      </div></details>`;
}

function practicePaths({ projectId, revisionId, plan }) {
  const base = projectPath(projectId);
  const outcomes = outcomeUrl(base, revisionId);
  const cue = r => r.trigger === 'wait' ? 'Leave the controls untouched' : 'Choose “' + r.action + '”';
  const first = plan.paths[0];
  const { desk } = plan;
  const destination = ref => desk && ref.trigger === 'button' ? '' : ' → ' + ref.to;
  return `<section class="film-practice" aria-label="Try the paths" data-practice>
    ${desk ? `<h2>Try both endings</h2>
    <p>Watch once. Start over, skip the opening and choose differently. Can you still tell what’s at stake?</p>` :
    `<div class="row">${plan.creatorChoice ? `<a href="${base}/content/playable-film/stage/${plan.id}">Your rehearsal</a>` :
      `<a href="${base}/missions/${plan.id}">${e(plan.specialist)}</a>`} · Draft ${plan.version}
      ${plan.fromIdea ? `<a href="${base}/idea?view=interactive">Idea and team</a>` : ''}</div>`}
    <div class="practice-cue">
      <div role="status">
        <strong data-result>${first.mode === 'during' ? 'Choose while the shot plays' : first.mode === 'after' ? 'Choose on the last frame' : 'The film waits for you'}</strong>
        <p data-next>${desk ? 'Choose either action or let the timer run out.' : `${e(cue(first))} in ${e(first.from)}. Watch for ${e(first.to)}.`}</p>
      </div>
      <a class="quiet" data-note hidden>Note this path</a>
    </div>
    <details><summary>All paths · <span data-count>${plan.paths.length}</span></summary>
      <h2>${desk ? 'Saved movie' : 'Original plan'} · ${e(plan.title)}</h2>
      <p>Review a path’s clips or save a note for the team. ${plan.paths.some(r => r.trigger === 'wait') ?
        'A timer and a button can lead to the same picture. Try each separately with the timer enabled.' : 'Play again to try the other choices.'}</p>
      <ol>${plan.paths.map(ref => `<li data-path="${ref.key}" data-from="${ref.fromId}" data-to="${ref.toId}"
          data-result-label="${e((ref.trigger === 'wait' ? 'No input' : 'Chose “' + ref.action + '”') + destination(ref))}">
        <small><b>${e(ref.from)}</b><span hidden> · Tried</span></small>
        <a href="${outcomes}?route=${ref.key}">${e(cue(ref) + destination(ref))}</a></li>`).join('')}</ol>
    </details>
  </section><script type="module" src="/film-practice.js"></script>`;
}

export function playPage({ title, label, src, back, backLabel, build, crew, capture, download, playReview, desktopGame, webOrigin, offlineHtml, flightProjects, launchProject, storyProjects, flightReport, rescueReport: rescuePath, playableFilm, characters, gameplay, releaseDetails, liveDialogue, experience, publicWorld, publicCinematic, linkedRelease }) {
  const environment = publicWorld || (build?.provenance?.engine === 'three' && build.provenance.source === 'environment');
  const fitGame = environment || publicCinematic || build?.cinematic || build?.provenance?.source === 'street';
  const desk = capture?.plan?.desk;
  const player = `<iframe class="web-player" title="Play ${e(title)}" src="${e(src)}" sandbox="allow-scripts allow-pointer-lock"
      allow="fullscreen *; gamepad *" allowfullscreen referrerpolicy="no-referrer"${experience ?
        ` data-release-experience="${e(experience.endpoint)}" data-campaign="${e(experience.campaign)}"` : ''}></iframe>`;
  return layout(`Play ${title}`, `
    <div class="hero${fitGame ? ' world-player' : linkedRelease ? ' feedback-screen' : capture?.plan ? ' practice-title' : ''}">${fitGame ? '<div class="world-stage">' : ''}
      ${releaseBack(back, backLabel, linkedRelease)}
      ${capture?.plan ? `<h1>${e(label)}</h1>` : `<h1>${e(title)}</h1><p>${e(label)}</p>`}
      ${desk ? `<div data-source-desk>
        <a href="${e(projectPath(capture.projectId) + desk.path)}">${desk.frame !== undefined ?
          'Return to frame ' + desk.frame : 'Open take ' + desk.version}</a>
      </div>
      ${desk.changed ? `<p class="muted">${desk.changed === 'film' ?
        'Check the source films and their Library pins.' : 'The original approval is no longer current.'} This saved movie still plays.</p>` : ''}` : ''}
      ${capture && build?.storyPaths?.format === 'reading-v1' && !capture.plan ?
        `<a class="quiet" href="${projectPath(capture.projectId)}/revisions/${capture.revisionId}/first-reader">First reader</a>` : ''}
      ${capture && playableFilm && !capture.plan ? `<a class="quiet" href="${outcomeUrl(projectPath(capture.projectId), capture.revisionId)}">Review outcomes</a>
        <a class="quiet" href="${projectPath(capture.projectId)}/revisions/${capture.revisionId}/first-choice">First viewer</a>` : ''}
      ${capture?.outcome && capture.outcome.revision_id !== capture.revisionId ? `<a class="action" href="${outcomeUrl(
        projectPath(capture.projectId), capture.outcome.revision_id, capture.outcome.brief_id)}&amp;candidate=${e(capture.revisionId)}">Compare with original outcome</a>` : ''}
      ${liveDialogue ? '<p class="muted">This game offers AI character dialogue. Your messages are sent to the game host’s local model.</p>' : ''}
      ${fitGame ? player + '</div>' : ''}
      ${releaseDetails ? `<details><summary>Release details</summary>${releaseGuide(releaseDetails)}</details>` : ''}
      ${flightReport ? `<a class="action" href="${e(flightReport)}">Test flight balance</a>` : ''}
      ${rescuePath ? `<a class="action" href="${e(rescuePath)}">Test and edit rescue</a>` : ''}
      ${capture && playReview ? `<a class="quiet" href="${e(playReview)}">Offline playtest</a>` : ''}
      ${download && (offlineHtml || build?.provenance?.offlineHtml) ? `<a class="action" href="${e(download)}?format=html">Download offline HTML</a>` : ''}
      ${download && storyProjects ? `<section aria-label="Editable story project">
        <h2>Continue in another engine</h2>
        <p>Take this revision into Godot 4 with editable scenes, sounds and route tests. Story JSON includes the answers and button order for other engines.</p>
        <p>Want a film scene after a choice? Build the Godot project with its Web preset, then choose <strong>Add cinematics</strong> on that build in Canvas. Pick a decision or an ending without writing code.</p>
        <div class="row"><a class="quiet" href="${e(download)}?format=godot-story">Download Godot story project</a>
          <a class="quiet" href="${e(download)}?format=story-json">Download story JSON</a></div>
      </section>` : ''}
      ${download && launchProject ? `<section aria-label="Editable boat project">
        <h2>${rescuePath ? 'Continue in another engine' : 'Continue in Godot'}</h2>
        <p>Take the boat, water physics and saved weather into a private, editable project.${rescuePath ? ' The rescue chart and pickup rules follow this revision.' : ''}</p>
        <div class="row"><a class="quiet" href="${e(download)}?format=godot">Download Godot boat project</a>
          ${rescuePath ? editorDownloads(download, 'rescue') : ''}
        </div></section>` : ''}
      ${download && flightProjects ? `<section aria-label="Editable flight projects">
        <h2>Continue in another engine</h2>
        <p>These private projects include the verified route, environment and weather takes.</p>
        <div class="row">
          <a class="quiet" href="${e(download)}?format=godot">Download Godot flight project</a>
          ${editorDownloads(download, 'flight')}
        </div></section>` : ''}
      ${capture&&!capture.plan?.desk&&download&&canCarryMovie(build)?`<a class="quiet" href="${e(download)}?format=html">Download offline movie</a>`:''}
      ${download && !capture?.plan ? `<a class="quiet" href="${e(download)}">Download ${playableFilm ? 'playable film' : 'browser'} ZIP</a>` : ''}</div>
    ${capture && desktopGame ? playerDesktopPanel(desktopGame, capture.projectId, build) : ''}
    ${capture && desktopGame?.web ? playerWebPanel(desktopGame, capture.projectId, build) : ''}
    ${capture && webOrigin ? `<a class="quiet" href="${projectPath(capture.projectId)}/revisions/${e(webOrigin.id)}/play#web-game">Original game · ${e(webOrigin.label)}</a>` : ''}
    ${capture && desktopGame?.android ? playerAndroidPanel(desktopGame, capture.projectId, build) : ''}
    ${capture && crew ? cameraCrewPanel(crew, capture.projectId, build, gameplay) : ''}
    ${capture && environment ?
      `<details class="panel"><summary>Camera export · Blender and glTF</summary>
        <form method="post" action="${e(download)}?format=camera" data-camera-export>
          <input type="hidden" name="manifest" value="${webBuildFingerprint(build)}">
          <p>Choose a move in Film shot. Read the last prepared plan or paste one from the viewfinder. The export includes the animated camera in the original landscape coordinates.</p>
          ${gameplay ? '<button type="button" class="quiet" data-read-plan>Read plan from player</button>' : ''}
          <p role="status"></p>
          <label>Camera plan JSON<textarea rows="3" name="plan" required maxlength="8192" spellcheck="false"></textarea></label>
          <button class="action">Download camera animation</button>
          ${crew?.blender ? `<button class="quiet" formaction="${e(download)}?format=blender" formtarget="_blank">Pin Blender scene from three shots</button>
            <p class="muted">Opens the private .blend in a new tab with editable cameras, scenery and timeline cuts. Lighting and water approximate the forecast. Live effects and cloth stay in the player.</p>`
            : crew ? '<p class="muted">Set GAMEBRAIN_BLENDER on the Studio host to assemble three shots into a private Blender scene.</p>' : ''}
        </form></details>` : ''}
    ${capture && crew?.scenes?.length ? `<section class="panel"><h2>Pinned Blender sequences</h2>
      ${crew.scenes.map(scene => `<div class="row"><a href="${assetPath(scene.asset_id)}/versions/${e(scene.version_id)}/download">Download .blend · ${e(scene.label)}</a>
        <a class="quiet" href="${projectPath(capture.projectId)}/content/shots?sequence=${e(scene.version_id)}">Preview a cut</a></div>`).join('')}</section>` : ''}
    ${gameplay && !desk ? gameplayTools(gameplay, 'player') : ''}
    ${fitGame ? '' : capture?.plan ? `<div class="practice-stage${capture.plan.desk ? ' saved-movie' : ''}">${player}${practicePaths(capture)}</div>
      <div class="row"><a class="quiet" href="${outcomeUrl(projectPath(capture.projectId), capture.revisionId)}">Review outcomes</a>
        <a class="quiet" href="${projectPath(capture.projectId)}/revisions/${capture.revisionId}/first-choice">First viewer</a>
        ${capture.plan.desk && download && canCarryMovie(build) ? `<a class="quiet" href="${e(download)}?format=html">Download offline movie</a>` : ''}
        <a class="quiet" href="${e(download)}">Download playable film ZIP</a></div>` : player}
    ${gameplay && desk ? gameplayTools(gameplay, 'player') : ''}
    ${experience ? '<script src="/release-experience.js" defer></script>' : ''}
    ${characters ? `<section class="panel feedback"><h2>Live characters in this revision</h2>
      <p>${characters.characters.map(card => e(card.name) + ' · v' + e(card.version)).join(', ')}</p>
      <p class="muted">Local model ${e(characters.model)} · <code>${e(characters.digest.slice(0, 12))}</code></p></section>` : ''}
    ${build ? `<section class="panel feedback"><h2>Web build files</h2>
      <p>${e(formatBytes.format(build.bytes))} bytes in ${e(build.files.length)} ${build.files.length === 1 ? 'file' : 'files'}.</p>
      <details><summary>View SHA-256 hashes</summary><ul class="artifact-list">${build.files.map(file =>
        `<li>${e(file.path)} · <code>${e(file.sha256)}</code></li>`).join('')}</ul></details>
    </section>` : ''}
    ${capture ? findingCaptureForm(capture.projectId, capture.revisionId, 'game') : ''}`, build ? 'studio' : 'discovery');
}

function findingCaptureForm(projectId, revisionId, medium, clipId) {
  const path = projectPath(projectId);
  return `<section class="panel feedback finding-capture" id="capture-finding"><h2>Record a finding</h2>
    <form method="post" action="${path}/revisions/${e(revisionId)}/findings" enctype="multipart/form-data"
      data-capture-form data-image-limit="${maxScreenshotBytes}">
      <input type="hidden" name="id" value="${randomUUID()}"><input type="hidden" name="frameMs" value="">
      ${clipId ? `<input type="hidden" name="clipId" value="${e(clipId)}">` : ''}
      ${medium ? `<button type="button" class="quiet" data-capture hidden>${medium === 'video' ? 'Capture current video frame' : 'Capture current game view'}</button>` : ''}
      <label>Screenshot (optional)<input type="file" name="image" accept="image/png,image/jpeg,image/webp"></label>
      <p class="muted" role="status"></p><img class="library-preview" data-image-preview alt="Screenshot to attach" hidden>
      ${input('title', 'Finding title', findingLimits.title)}
      ${area('observed', 'What happened and how to reproduce it', findingLimits.observed)}
      ${area('expected', 'Expected result', findingLimits.expected)}
      <button class="action">Save to Workbench</button></form>
    ${medium ? '<script src="/workbench.js" defer></script>' : ''}</section>`;
}

export function workbenchPage(project, { revisions, revisionId, page, rows, hasOlder }) {
  const base = projectPath(project.id);
  const path = `${base}/workbench`;
  const selected = revisions.find(revision => revision.id === revisionId);
  const capture = selected ?? revisions[0];
  const pageUrl = number => `${path}?${new URLSearchParams({ revision: revisionId, page: number })}`;
  return layout('Workbench', `<div class="hero"><a class="back" href="${base}">← ${e(project.title)}</a>
    <h1>Workbench</h1><p>Playtest findings and retests</p>
    <p><a class="action" href="${base}/review-rounds">Revision rounds</a></p>
    <div class="row"><a class="quiet" href="${path}/source-review">Review project source</a>
      <a class="quiet" href="${path}/browser-qa">Browser QA</a>
      <a class="quiet" href="${path}/editor-checks">Editor regressions</a></div></div>
    <div class="detail-grid studio-grid"><section class="panel"><h2>Findings</h2>
      ${revisions.length ? `<form class="search feedback" method="get" action="${path}">
        <label>Revision<select name="revision">
          ${options(Object.fromEntries([['', 'All revisions'], ...revisions.map(item => [item.id, item.label])]), revisionId)}
        </select></label><button class="quiet">Filter</button></form>` : ''}
      ${rows.length ? `<ul class="index">${rows.map(row => `<li class="device-row"><div>
        <a href="${path}/${e(row.id)}">${e(row.title)}</a><p class="muted">${e(row.revision_label)}</p></div>
        <span class="type">${e(row.last_result?.startsWith('browser-') ? browserRetestResults[row.last_result.slice(8)]
          : row.last_result?.startsWith('desktop-') ? desktopRetestResults[row.last_result.slice(8)]
          : row.last_result?.startsWith('android-') ? androidRetestResults[row.last_result.slice(8)]
          : retestResults[row.last_result] ?? 'Awaiting retest')}</span></li>`).join('')}</ul>`
        : '<p class="muted">No findings on these revisions.</p>'}
      ${page > 1 || hasOlder ? `<nav class="row" aria-label="Workbench pages">
        ${page > 1 ? `<a href="${pageUrl(page - 1)}">Newer findings</a>` : ''}
        ${hasOlder ? `<a href="${pageUrl(page + 1)}">Older findings</a>` : ''}</nav>` : ''}
    </section><div>
      ${capture ? `<p>Recording against <a href="${base}#revision-${e(capture.id)}">${e(capture.label)}</a>.</p>
        ${findingCaptureForm(project.id, capture.id)}`
        : `<section class="panel"><p><a href="${base}#revisions">Add a revision</a> to record a finding.</p></section>`}
    </div></div>`, 'studio');
}

function editorRegressionGroup(path, checks, engine, scopeId, canPackage, canStartup) {
  const batchable = checks.filter(check => check.canRetest).length >= 2;
  const rows = `<ul class="index">${checks.map(check => `<li>
    <a href="${path}/${e(check.id)}">${e(editorNames[engine])} · ${e(check.evidence.suite)}</a>
    <p class="muted">${e(check.evidence.version)} · ${e(check.evidence.mode)} · ${e(check.evidence.failed)} failed</p>
    <time datetime="${e(new Date(check.created_at).toISOString())}">${e(formatPostTime.format(check.created_at))}</time>
    ${batchable && check.canRetest ? `<label><input type="checkbox" name="report-${e(check.id)}" value="yes"> Retest ${e(check.evidence.suite)}</label>` : ''}
    </li>`).join('')}</ul>`;
  return `<section class="panel"><h2>${e(editorNames[engine])}</h2>
    ${batchable ? `<form method="post" action="${path}/batch-retest">
      <input type="hidden" name="scopeId" value="${e(scopeId)}"><input type="hidden" name="requestId" value="${randomUUID()}">
      ${rows}${canPackage ? '<label><input type="checkbox" name="packDesktop" value="yes"> Package a desktop build if every retest passes</label>' : ''}
      ${canPackage && canStartup ? `<label>Expected desktop startup log line <span class="muted">Optional with packaging</span>
        <input name="startupLog" maxlength="${desktopStartupMarkerLimit}"></label>` : ''}
      <button class="action">Draft selected ${e(editorNames[engine])} retests</button></form>` : rows}
    </section>`;
}

export function editorRegressionPage(project, { failures, original, retests, scopeId, packageEngines = [], canStartup }) {
  const base = projectPath(project.id);
  const path = `${base}/workbench/editor-checks`;
  if (!original) return layout('Editor regressions', `<div class="hero">
    <a class="back" href="${base}/workbench">← Workbench</a><h1>Editor regressions</h1></div>
    ${failures.length ? Object.keys(editorNames).map(engine => {
      const checks = failures.filter(check => check.evidence.engine === engine);
      return checks.length ? editorRegressionGroup(path, checks, engine, scopeId, packageEngines.includes(engine), canStartup) : '';
    }).join('') : '<section class="panel"><p>No completed editor checks have recorded a failed suite.</p></section>'}`, 'studio');
  const { engine, suite, version, failures: cases, sourceSha256 } = original.evidence;
  const title = `${editorNames[engine]} · ${suite}`;
  return layout(title, `<div class="hero"><a class="back" href="${path}">← Editor regressions</a><h1>${e(title)}</h1>
    <p>${e(version)} · ${e(original.evidence.mode)}</p></div>
    <div class="detail-grid studio-grid"><section class="panel"><h2>Original failure</h2>
    <p><a href="${base}/missions/${e(original.mission_id)}#task-${e(original.task_id)}">Open original editor check</a></p>
    ${sourceSha256 ? `<p>Source SHA-256 <code class="preview-hash">${e(sourceSha256)}</code></p>` : ''}
    <ul>${cases.map(failure => `<li><code>${e(failure.name)}</code>${failure.message ? `<p>${e(failure.message)}</p>` : ''}</li>`).join('')}</ul>
    ${scopeId ? `<form method="post" action="${path}/${e(original.id)}/retest">
      <input type="hidden" name="scopeId" value="${e(scopeId)}"><input type="hidden" name="requestId" value="${randomUUID()}">
      <button class="action">Draft retest on current source</button></form>`
      : `<p><a href="${base}/missions?agents=1#scope">Allow the original editor Test worker in this workspace</a> to retest.</p>`}</section>
    <section class="panel"><h2>Retests</h2>${retests.length ? `<ul class="index">${retests.map(retest => `<li>
      <a href="${base}/missions/${e(retest.mission_id)}#task-${e(retest.task_id)}">Open retest</a>
      <p class="muted">${e(retest.outcome === 'passed' ? 'Passed' : retest.outcome === 'failed' ? 'Still failing' : retest.run_state === 'failed' ? 'Could not verify'
        : runLabels[retest.run_state] ?? ({ draft: 'Awaiting approval', ready: 'Waiting to start', paused: 'Paused' })[retest.state])}
        · <time datetime="${e(retest.created_at)}">${e(formatPostTime.format(new Date(retest.created_at)))}</time></p>
      <code class="preview-hash" title="Source SHA-256">${e(retest.source_sha256)}</code></li>`).join('')}</ul>`
      : '<p>No retests yet.</p>'}</section></div>`, 'studio');
}

export function browserReportLink(base, revisionId, reportId) {
  const query = new URLSearchParams({ revision: revisionId, report: reportId });
  return `${base}/workbench/browser-qa?${e(query)}#report-${e(reportId)}`;
}

function reportDiscussion(base, path, scope, review) {
  if (!review) return '';
  const { advice, reference, kind, checkId, original, configured, roles, lead, lesson, example } = review;
  const first = kind === 'first';
  const section = first ? 'first-review' : 'repeat-review';
  const check = kind === 'browser' ? browserReportLink(base, reference.revisionId, checkId) :
    base + '/workbench/' + e(original) + (kind === 'editorial' ? '#film-review' : '#retests');
  const ready = advice?.progress === 'completed' && advice.answer;
  return `<section class="review report-check" id="${section}">
    <h3>${first ? 'How can I check this report?' : 'What did the check miss?'}</h3>
    ${first ? advice ? '' : `<p>Try the reported action on <strong>${e(reference.label)}</strong> before changing anything. The team can help you decide what to look for.</p>`
      : `<p><a href="${check}">${e(reference.evidence)}</a> The issue came up again.</p>`}
    ${ready ? `<div class="report-recommendation"><strong>Main Studio Agent recommends</strong>
      <p class="prose">${e(advice.answer)}</p></div>` : `<p>${e(lesson)}</p>`}
    ${advice?.choices.map(choice => `<div class="report-choice">
      <strong>Your choice · ${e(choice.title)}</strong>
      <p class="muted">Assigned to ${e(choice.specialist)}</p>
      <p class="prose">${e(choice.goal)}</p>
      <a class="action" href="${base}/canvas?check=${e(choice.id)}" aria-label="Try on ${e(reference.label)} · ${e(choice.title)}">Try on ${e(reference.label)}</a>
      ${choice.followup ? `<a href="${base}/missions/${e(choice.followup)}">Review my observations with the team</a>` : ''}
      </div>`).join('') ?? ''}
    ${advice ? `<p><a class="quiet" href="${base}/missions/${e(advice.id)}${ready ? '#checks-' + e(advice.task) : ''}">${ready ? 'Compare both checks' : 'Open team discussion · ' + e(advice.state)}</a></p>` : ''}
    ${advice ? `<details><summary>Latest handoffs · ${e(reference.label)}</summary>
      ${advice.handoffs.map(step => `<div><a href="${base}/missions/${e(advice.id)}#task-${e(step.id)}">${e(step.specialist)}</a>
        ${step.state === 'completed' ? `<p class="prose">${e(step.answer)}</p>` : ` · ${e(step.state ?? 'Waiting')}`}</div>`).join('')}
      </details>` : ''}
    <details><summary>${advice ? 'Ask a new question' : 'Ask the team for two checks'}</summary>
      <p>${e(findSpecialist(lead).name)} → ${roles.map(id => e(findSpecialist(id).name)).join(' → ')} → Main Studio Agent</p>
      ${!configured ? '<p>Configure a local text model to ask the team.</p>' :
        !canConsultSpecialists(scope) || !canPlanCanvasReply(scope) ?
          `<a href="${base}/missions?agents=1#scope">Allow Plan for Local specialist conversations and the Main Studio Agent</a>` :
          `<form method="post" action="${path}/${section}">
            <input type="hidden" name="requestId" value="${randomUUID()}">
            <input type="hidden" name="scopeId" value="${e(scope.id)}">
            ${first ? `<input type="hidden" name="revisionId" value="${e(reference.revisionId)}">`
              : `<input type="hidden" name="checkId" value="${e(checkId)}">`}
            <label>Action to repeat<textarea name="actionToRepeat" maxlength="140" rows="2" placeholder="${e(review.action)}" required></textarea></label>
            ${first ? `<label>Detail to check<input name="detail" maxlength="60" required placeholder="${e(review.detail)}"></label>` : ''}
            <label>Your summary for the team${first ? ' (optional)' : ''}<textarea name="observation" maxlength="900" rows="3" placeholder="${e(example)}" ${first ? '' : 'required'}></textarea></label>
            <p class="muted">The team gets what you enter here, ${first ? 'the reported version and any marked time' : 'the check'} and project context. Leave out personal details. Private notes stay here.</p>
            <p>Review the draft in the project conversation before starting.</p>
            <button class="action">Draft team discussion</button>
          </form>`}
    </details></section>`;
}

function editorialReview(base, path, item, scope, { note, candidates, canEdit, preview, configured, pairs, advice, cues, proposal }, recheck) {
  const here = path + '/film-review';
  const field = (name, value) => `<input type="hidden" name="${name}" value="${e(value)}">`;
  const time = (note.frame_ms / 1000).toFixed(3);
  const source = base + '/revisions/' + e(note.revision_id) + '/preview';
  const review = preview && `<video class="review-video" aria-label="Reported cut" controls playsinline preload="metadata">
    <source src="${source}/media" type="${e(preview.media.type)}">${captionTrack(preview.captions, source + '/captions')}</video>`;
  return `<section class="panel" id="film-review">
    <div class="detail-grid comparison-grid">
      <div><h2>Reported moment · ${time} s</h2>
        ${review ? momentPlayer(review, note.frame_ms) : '<p>Preview unavailable on this host.</p>'}
        <p class="prose">${e(item.observed)}</p>
        ${note.followed ? `<a href="${base}/feedback/${e(note.followed)}/updates">Reply privately to the viewer</a>` : ''}
        ${recheck}
      </div>
      <div>
        <h2>Review with the film team</h2>
        ${advice?.length ? `<div class="review"><h3>Latest handoff</h3><p class="prose">${e(advice[0].goal)}</p>
          ${advice.map((row, i) => `<details${i === advice.length - 1 ? ' open' : ''}><summary>${e(row.specialist)}</summary>
          <p class="prose">${e(row.answer)}</p></details>`).join('')}<a href="${base}/missions/${e(advice[0].mission_id)}">Open team discussion</a></div>` : ''}
        ${proposal && !note.cut_id ? `<form method="post" action="${here}" class="review">
          ${field('intent', 'edit')}${field('missionId', advice[0].mission_id)}
          <h3>${e(cues.find(cue => cue.id === proposal.cueId)?.title)} · Proposed change</h3>
          <p>${e(proposal.timing)}</p><button class="action">Copy and move this cue</button></form>` : ''}
        <p>The Cinematics &amp; Editorial Lead briefs the Film Director, Editor and Sound Effects Designer. They receive your direction and the time. Describe what you see and hear.</p>
        ${!configured ? '<p>Configure a local text model for specialist advice.</p>' : !canConsultSpecialists(scope)
          ? `<a href="${base}/missions?agents=1#scope">Allow Plan for local specialists</a>` :
          `<form method="post" action="${here}" class="review">${field('intent', 'ask')}${field('scopeId', scope.id)}${field('requestId', randomUUID())}
            ${area('direction', 'Your direction for the team', 600)}
            ${cues.length && !note.cut_id ? `<details><summary>Try a different cue time</summary>
              <label>Sound in the released cut<select name="cue"><option value="">Discuss only</option>
                ${options(Object.fromEntries(cues.map(c => [c.id, c.title + ' · ' + (c.at_ms / 1000).toFixed(3) + ' s'])))}</select></label>
              <label>New start in seconds<input type="number" step="0.001" min="0" name="start" inputmode="decimal"></label>
              <p>Studio calculates the timing from the saved edit. You can apply it to a copy after the team replies.</p></details>` : ''}
            <p class="muted">The viewer’s text stays out of this discussion unless you include it. Review the mission before it runs.</p>
            <button class="action">Draft film team review</button></form>`}
        <div class="review"><h3>Try a change</h3>
          <p>Hold the picture steady and move a sound. Does it anticipate the action or make it feel like a response?</p>
          ${note.cut_id ? `<a class="quiet" href="${base}/content/cuts/${e(note.cut_id)}">Continue editing the copy</a>` : canEdit ?
            `<form method="post" action="${here}">${field('intent', 'edit')}<button class="quiet">Copy the released timeline</button></form>` :
            `<p>This video has no reusable timeline here. <a href="${base}/content">Prepare a new cut</a> to compare.</p>`}
        </div>
      </div>
    </div>
    <div class="review"><h2>Check the revision</h2>
      ${pairs.map(row => `<p><a href="${base}/comparisons/${e(row.id)}">${e(row.candidate_label)} · ${e(comparisonVerdicts[row.verdict] ?? 'Review comparison')}</a></p>`).join('')}
      ${!candidates.length ? '<p>Save a later video revision to compare this moment.</p>' :
        `<form method="post" action="${here}">${field('intent', 'compare')}${field('requestId', randomUUID())}
          <label>Revised cut<select name="candidate" required><option value="">Choose a later video</option>
            ${options(Object.fromEntries(candidates.map(v => [v.id, v.label + ' · ' + v.id.slice(0, 8)])))}</select></label>
          <label>Same moment in revised cut (seconds)<input name="candidateTime" type="number" inputmode="decimal" step="0.001" min="0" max="86399.999" value="${time}" required></label>
          <p class="muted">If you trimmed the opening, adjust this time to follow the same action.</p>
          ${area('criterion', 'What should improve?', comparisonLimits.criterion)}
          <button class="action">Compare these moments</button>
        </form>`}
    </div>
  </section><script src="/film-moment.js" defer></script>`;
}

export function findingPage(project, { item, noteCheck, missions, retests, candidates, baseline, desktopBaseline, androidBaseline }, scope, groups,
  { currentChecks, filmReview, canReproduce, reporter, report, reply, browserRevisions, chosenRevision, browserQaConfigured, browserRepair, browserRebuild, prototypeModels, repairSource,
    desktopRevisions, desktopRebuild, desktopCandidateRebuild, androidRevisions, androidRetestAvailable }) {
  const base = projectPath(project.id);
  const path = `${base}/workbench/${e(item.id)}`;
  const recheck = reportDiscussion(base, path, scope, report);
  return layout(item.title, `<div class="hero"><a class="back" href="${base}/workbench">← Workbench</a><h1>${e(item.title)}</h1>
    <p><a href="${base}/review-rounds${item.clip_id?'?source=clip-'+e(item.clip_id):item.frame_ms!==null?'?source=video-'+e(item.revision_id):''}">Start a revision round</a></p>
    <p>Observed on <a href="${base}#revision-${e(item.revision_id)}">${e(item.revision_label)}</a>
      ${item.frame_ms === null ? '' : ` · ${(item.frame_ms / 1000).toFixed(3)} seconds`}</p>
      ${noteCheck?`<p><a href="${base}/checks/${e(noteCheck.note_id)}?show=${e(noteCheck.id)}#result-${e(noteCheck.id)}">Original check</a> ·
        <a href="${base}/canvas?note=${e(noteCheck.note_id)}">Open original note${noteCheck.position_ms===null?'':' · marked at '+(noteCheck.position_ms/1000).toFixed(3)+' s'}</a></p>`:''}
      ${item.clip_id || item.frame_ms !== null ? `<a class="quiet" href="${base}/canvas?finding=${e(item.id)}">Reopen footage on Canvas</a>` :
        reporter ? `<a class="quiet" href="${base}/canvas?revision=${e(item.revision_id)}">Open reported version on Canvas</a>` : ''}</div>
    ${reporter ? `<details class="panel original-report"><summary>Audience report · ${e(feedbackKinds[reporter.kind])} · ${e(item.revision_label)}</summary>
      <p class="muted">Private · ${e(formatPostTime.format(new Date(reporter.created_at)))} · Kept separate from your summary and team conversation.</p>
      <p class="prose">${e(reporter.note)}</p>
      ${reporter.steps ? `<h3>Steps or location</h3><p class="prose">${e(reporter.steps)}</p>` : ''}
      ${reporter.expected ? `<h3>Audience expectation</h3><p class="prose">${e(reporter.expected)}</p>` : ''}</details>` : ''}
    ${reply?.previous ? `<p><a href="${base}/feedback/${e(reply.previous)}/updates">Earlier audience report</a></p>` : ''}
    ${reply?.results.length ? `<section class="panel feedback"><h2>Reporter’s results</h2>
      <p class="muted">These are the reporter’s observations. Your test history stays separate.</p>
      <ul class="index">${reply.results.map(result => `<li><h3>${e(result.label)} · ${result.report_id ? feedbackResults.persists : feedbackResults.fixed}</h3>
        ${result.report_id ? `<p>Check what changed on this version before asking the team to investigate.</p>
          <a class="quiet" href="${base}${result.finding_id ? '/workbench/' + e(result.finding_id) : '#feedback-' + e(result.report_id)}">
            ${result.finding_id ? 'Open the new finding' : 'Review the repeat report'}</a>` :
          `<a href="${base}/feedback/${e(reply.id)}/updates#result-${e(result.release_id)}">Open private result</a>`}</li>`).join('')}</ul>
    </section>` : ''}
    ${reply?.options.length ? `<section class="panel feedback">${checkedReplies(base + '/feedback/' + e(reply.id) + '/updates', reply.options)}</section>` : ''}
    ${filmReview ? editorialReview(base, path, item, scope, filmReview, recheck) : ''}
    <div class="detail-grid studio-grid"><section class="panel">
      ${item.image ? `<img class="library-preview" src="${path}/image" alt="Screenshot for ${e(item.title)}">
        <details><summary>Image provenance</summary><p>SHA-256 <code class="preview-hash">${e(item.image.sha256)}</code></p></details>` : ''}
      ${filmReview ? '' : `<div class="review"><h2>What happened</h2><p class="prose">${e(item.observed)}</p></div>${recheck}`}
      <div class="review"><h2>Expected result</h2><p class="prose">${e(item.expected)}</p></div>
      ${item.feedback_id ? `<p><a href="${base}#feedback-${e(item.feedback_id)}">Original audience feedback</a></p>` : ''}
      ${reply && !filmReview ? `<p><a href="${base}/feedback/${e(reply.id)}/updates">Reply privately to the reporter</a></p>` : ''}
      ${canReproduce ? `<div class="review"><h2>Check the reported build</h2>
        <p>Start where the player did. If a check fails for the same reason, save it here to replay those steps after the fix.</p>
        <a class="action" href="${base}/workbench/browser-qa?finding=${e(item.id)}&amp;reproduce=yes">Test the reported build</a></div>` : ''}
      ${baseline ? `<p><a href="${browserReportLink(base, baseline.revisionId, baseline.id)}">Original failed browser report</a></p>` : ''}
      ${baseline?.film ? `<p><a href="${base}/content/playable-film?finding=${e(item.id)}">Edit film draft for this finding</a></p>` : ''}
      ${desktopBaseline ? `<p><a href="${base}/missions/${e(desktopBaseline.missionId)}#task-${e(desktopBaseline.taskId)}">Original failed desktop report</a></p>` : ''}
      ${androidBaseline ? `<p><a href="${base}/missions/${e(androidBaseline.missionId)}#task-${e(androidBaseline.taskId)}">Original failed Android report</a></p>` : ''}
      <div class="review"><h2>Follow-up missions</h2>
        ${missions.length ? `<ul class="index">${missions.map(mission => `<li class="device-row">
          <a href="${base}/missions/${e(mission.id)}">${e(mission.title)}</a>
          <span class="type">${e(mission.browser_qa_outcome ? `QA ${mission.browser_qa_outcome}` : mission.complete ? 'Completed' : mission.state)}</span></li>`).join('')}</ul>`
          : '<p class="muted">No missions linked yet.</p>'}</div>
    </section><section class="panel"><h2>Draft a follow-up</h2>
      ${prototypeModels?.length ? `<details open id="prototype-repair"><summary>Repair generated game</summary>
        <form class="review" method="post" action="${path}/prototype-repair">
          <input type="hidden" name="requestId" value="${randomUUID()}">
          <input type="hidden" name="scopeId" value="${e(scope.id)}">
          ${repairSource ? `<input type="hidden" name="repairFrom" value="${e(repairSource.id)}">
            <p>Starting from <a href="${base}/canvas?revision=${e(repairSource.revisionId)}">${e(repairSource.label ?? item.revision_label)}</a>.
            <a href="${browserReportLink(base, repairSource.revisionId, repairSource.id)}">${repairSource.passed} of ${repairSource.total} steps passed</a>.</p>
            ${repairSource.firstFailed ? `<p>First unfinished step <code>${e(browserQaStep(repairSource.firstFailed))}</code></p>` : ''}
            ${repairSource.id !== baseline.id ? `<a href="${path}#prototype-repair">Start from the original instead</a>` : ''}` : ''}
          <p>Each attempt changes one snippet in a private copy and replays the original steps. If a change breaks earlier steps, the developer goes back to the version that got further.</p>
          <label>Repair model<select name="model">${options(Object.fromEntries(prototypeModels.map(model => [model.id, model.label])))}</select></label>
          ${area('objective', 'What should change?', 800, 'Fix the recorded failure while preserving gameplay and controls.')}
          <label>Attempt limit<select name="attempts">${options(repairAttempts, '2')}</select></label>
          <label>Time to start repairs after queuing<select name="minutes">${options(repairMinutes, '15')}</select></label>
          <button class="action">${scope.mode === 'yolo' ? 'Start scoped prototype repair' : 'Draft prototype repair'}</button>
        </form></details>` : ''}
      ${browserRepair ? `<details><summary>Browser repair loop</summary>
        <form class="review" method="post" action="${path}/browser-repair">
          <input type="hidden" name="requestId" value="${randomUUID()}">
          <input type="hidden" name="scopeId" value="${e(scope.id)}">
          <p>Source Review, ${e(browserRepair.label)} and Browser Playtest will build private candidates from a staged copy and repeat the original failed check. You can review each candidate before publishing.</p>
          ${browserRepair.mapped ? '<p>Approve the mission to let Studio send each proposed replacement to the original worker for a staged build.</p>' : ''}
          ${input('file', 'Browser source file', 300)}
          ${area('question', 'Repair objective', sourceReviewLimits.question, 'Fix the recorded failure while preserving the rest of the experience.')}
          <label>Attempt limit<select name="attempts">${options(repairAttempts, '2')}</select></label>
          <label>Time to start another attempt<select name="minutes">${options(repairMinutes, '15')}</select></label>
          <button class="action">${scope.mode === 'yolo' ? 'Start scoped browser repair' : 'Draft browser repair'}</button>
        </form></details>` : ''}
      <p><a href="${base}/workbench/source-review?finding=${e(item.id)}">Review project source for this finding</a></p>
      ${scope ? `<form class="review" method="post" action="${path}/mission">
        <label>Specialist role<select name="specialist">${roleOptions(groups)}</select></label>
        <label>Worker<select name="agentId">${options(Object.fromEntries(scope.agents.map(agent => [agent, agent])))}</select></label>
        <label>Action<select name="action">${options(Object.fromEntries(scope.actions.map(action => [action, actionLabels[action]])), 'test')}</select></label>
        ${area('instructions', 'Follow-up instructions', 520, 'Investigate the finding and record how to verify the expected behavior.')}
        <button class="action">Draft mission</button></form>`
        : `<p><a href="${base}/missions?agents=1#scope">Configure mission scope</a></p>`}
    </section></div>
    <section class="panel feedback" id="retests"><h2>Retests</h2>
      ${chosenRevision && baseline?.film ? `<p><a href="${base}/revisions/${e(chosenRevision.id)}/play">Play ${e(chosenRevision.label)}</a></p>` : ''}
      ${browserRebuild ? `<form method="post" action="${path}/browser-rebuild">
        <input type="hidden" name="scopeId" value="${e(scope.id)}"><input type="hidden" name="requestId" value="${randomUUID()}">
        <p>Review the current ${e(browserRebuild.engine)} source snapshot for the original ${e(browserRebuild.platform)} build worker.
          The new export will replay the saved steps using ${e(browserQaProfiles[baseline.profile])}.</p>
        <button class="action">Draft rebuild and retest</button></form>` : ''}
      ${baseline && browserQaConfigured && browserRevisions.length
        && scope?.agents.includes(browserQaSpecialist.id) && scope.actions.includes('test') ? `
        <form method="post" action="${path}/browser-retest">
          <label for="finding-browser-revision">Browser revision</label>
          <select id="finding-browser-revision" name="revisionId">${options(Object.fromEntries(browserRevisions.map(candidate => [candidate.id, candidate.label])), chosenRevision?.id)}</select>
          <p>${baseline.film ? 'Replay the original film check and screen every branch' : 'Replay the original steps'} using ${e(browserQaProfiles[baseline.profile])}.</p>
          <button class="action">${baseline.film ? 'Draft playable film retest' : 'Draft browser retest'}</button></form>` : ''}
      ${desktopRevisions.length && scope?.agents.includes(desktopStartupSpecialist.id) && scope.actions.includes('test') ? `
        <form method="post" action="${path}/desktop-retest">
          <input type="hidden" name="scopeId" value="${e(scope.id)}"><input type="hidden" name="requestId" value="${randomUUID()}">
          <label>Desktop revision<select name="revisionId">${options(Object.fromEntries(desktopRevisions.map(candidate => [candidate.id, candidate.label])))}</select></label>
          <p>Replay the original startup assertion on this saved package.</p>
          <button class="action">Draft desktop retest</button></form>` : ''}
      ${desktopCandidateRebuild ? `<form method="post" action="${path}/desktop-candidate-rebuild">
        <input type="hidden" name="scopeId" value="${e(scope.id)}"><input type="hidden" name="requestId" value="${randomUUID()}">
        <p>Test the revised source across ${e(desktopCandidateRebuild.map(platform => releasePlatforms[platform]).join(' and '))}.
          Rebuild every candidate package and replay the original startup assertion.</p>
        <button class="action">Draft candidate rebuild and retest</button></form>` : ''}
      ${desktopRebuild ? `<form method="post" action="${path}/desktop-rebuild">
        <input type="hidden" name="scopeId" value="${e(scope.id)}"><input type="hidden" name="requestId" value="${randomUUID()}">
        <p>Review the current ${e(desktopBaseline.engine)} source on ${e(desktopRebuild.name)} and replay the original startup check on the rebuilt
          ${e(desktopBaseline.platform)} ${e(desktopBaseline.architecture)} package.</p>
        <button class="action">Draft worker rebuild and retest</button></form>` : ''}
      ${androidRevisions?.length ? `<form method="post" action="${path}/android-retest">
        <input type="hidden" name="scopeId" value="${e(scope.id)}"><input type="hidden" name="requestId" value="${randomUUID()}">
        <label>Android revision<select name="revisionId">${options(Object.fromEntries(androidRevisions.map(candidate => [candidate.id, candidate.label])))}</select></label>
        <p>Replay startup on ${e(androidBaseline.device.serial)} · Android API ${e(androidBaseline.device.api)} · ${e(androidBaseline.device.abi)}.</p>
        <button class="action">Draft Android retest</button></form>`
        : androidBaseline && androidRetestAvailable ? `<p><a href="${base}#revisions">Attach a later signed ${androidBaseline.target.bundle ? 'App Bundle' : 'APK'}</a> with the same
          app ID and signing certificate and support for the original emulator.</p>` : ''}
      ${candidates.length && !desktopBaseline ? `<p><a href="${base}/workbench/browser-qa?finding=${e(item.id)}">Run browser QA for this finding</a></p>` : ''}
      ${retests.length ? `<ul class="index">${retests.map(retest => `<li class="device-row"><div>
        <a href="${base}#revision-${e(retest.revision_id)}">${e(retest.label)}</a><p class="prose">${e(retest.notes)}</p>
        ${retest.check_id ? `<a href="${base}/canvas?check=${e(retest.check_id)}&amp;saved=${e(retest.id)}">Reopen creator retest</a>` : ''}
        ${retest.kind === 'browser' ? `<a href="${browserReportLink(base, retest.revision_id, retest.report_id)}">Open retest report</a>
          ${item.feedback_id && retest.result === 'passed' ? `<a class="quiet" href="${base}/revisions/${e(retest.revision_id)}/play">Play the tested build</a>` : ''}` : ''}
        ${currentChecks.some(row => row.id === retest.id && row.revision_id === retest.revision_id && row.kind === retest.kind)
          ? `<div class="reply-actions"><a href="${e(retestReleasePath(base, {
            retestFindingId: item.id, revisionId: retest.revision_id, retestId: retest.id
          }))}">Review for release</a></div>` : ''}
        ${retest.kind === 'desktop' || retest.kind === 'android' ? `<a href="${base}/missions/${e(retest.mission_id)}#task-${e(retest.task_id)}">Open ${retest.kind === 'desktop' ? 'desktop' : 'Android'} retest report</a>` : ''}</div>
        <span class="type">${e(({ desktop: desktopRetestResults, browser: browserRetestResults, android: androidRetestResults }[retest.kind] ?? retestResults)[retest.result])}</span></li>`).join('')}</ul>` : '<p class="muted">No retest recorded yet.</p>'}
      ${candidates.length ? `<form method="post" action="${path}/retest">
        <label>Retested revision<select name="revisionId">${options(Object.fromEntries(candidates.map(candidate => [candidate.id, candidate.label])))}</select></label>
        <label>Result<select name="result">${options(retestResults, 'failed')}</select></label>
        ${area('notes', 'Retest observations', 1400)}<button class="quiet">Record retest</button></form>`
        : `<p><a href="${base}#revisions">Add a later revision</a> before recording a retest.</p>`}
    </section>`, 'studio');
}

function browserQaStepFields({ optional = false, stepsField = 'plan', previewLead = false, replay, cinema } = {}) {
  return `<label>Browser profile<select name="profile">${options(browserQaProfiles, replay?.profile)}</select></label>
    ${previewLead ? `<fieldset><legend>Let the QA Lead run the check</legend>
      <p>Write one action per line. Use “twice” or “3 times” to repeat it, up to 14 actions in total. Use the names on the controls. The lead can recognize a unique button or menu by name. Studio checks your exact result after the last action.</p>
      <label>What should the player do?<textarea name="previewObjective" rows="2" maxlength="${qaObjectiveLimit}" placeholder="Click the Pulse button twice."></textarea></label>
      ${cinema ? '' : `<label>Check for<select name="previewOutcome">${options(previewResults, 'text')}</select></label>
      <label>Exact expected result<input name="previewExpected" maxlength="200" placeholder="Relay online."></label>`}
      <details><summary>Wait for game startup</summary>
        <label>Startup console message<input name="previewReady" maxlength="200"></label></details>
      <p class="muted">Studio runs the plan under this mission. You can pause dispatch between tasks.</p>
    </fieldset><p>Or leave the scenario blank and write your own steps.</p>` : ''}
    ${cinema && previewLead ? '<details><summary>Write manual steps instead</summary>' : ''}
    ${optional ? `<label>Playtest steps<textarea name="${stepsField}" maxlength="${browserQaPlanLimit}" rows="4"></textarea></label>` : area(stepsField, 'Playtest steps', browserQaPlanLimit, replay?.plan)}
    ${replay ? '<details><summary>How to write playtest steps</summary>' : ''}
    <p class="muted">Write one step per line. Use a CSS selector or an accessible name such as <code>tap role=button[name="Charge"]</code> on the phone profile.
      Check exact visible text with <code>expect visible text="Signal restored"</code> or check that it is hidden with <code>expect hidden text="Signal restored"</code>.
      On a phone, <code>expect touch #action</code> checks that the control is on screen, at least 44 × 44 CSS pixels and reachable at its center.</p>
    <details><summary>More steps</summary>
      <p>Use <code>click</code>, <code>press</code>, <code>select</code>, <code>expect text</code> or <code>expect value</code>.
        Add a value after <code> | </code>, as in <code>expect text #status | Signal restored.</code></p>
      <p>Send input to a canvas with <code>tap #canvas | 20,32</code> or <code>press #canvas | Enter</code>.
        Check a rendered CSS pixel with <code>expect pixel #canvas | 20,32,#22aa66</code>. Add a final number from 0 to 32 for color tolerance.
        Use <code>expect log | Signal restored.</code> to match a game console message after the previous input or during startup.</p>
      ${cinema ? '' : '<p>On an unbound browser export, finish with <code>expect event | gate.open</code> to check that the game first calls this name after the last input. This rehearsal runs without footage.</p>'}</details>${replay || (cinema && previewLead) ? '</details>' : ''}`;
}

export const storyClipField = `<label class="idea-story story-clip">Footage to keep<select name="storyClip">
  <option value="opening">Opening move · hide the ending</option>
  <option value="full">Whole game · reveal all answers</option>
</select></label>`;

function exitVerdict(trial, prior) {
  if (!prior) return trial.problem ? 'Check failed' : 'Passed';
  if (prior.problem) return trial.problem ? 'Still failing' : 'Fixed';
  return trial.problem ? 'Regressed' : 'Still passes';
}

function exitReport(base, revisionId, reportId, check) {
  const prior = check.baseline;
  return `<section class="exit-report">
    <h4>First move after ${e(check.event)}</h4>
    ${prior ? `<p>Changed · ${e(prior.change)}<br>Compared with <a href="${browserReportLink(base, prior.revisionId, prior.id)}">${e(prior.label)} · earlier check</a></p>` : ''}
    <p>${e(returnMove(check.action))} → ${e(returnGoal(check.expected))}</p>
    <div>${check.trials.map((trial, i) => `<div><strong>${trial.skip ? 'Skip' : 'Watch'} · ${exitVerdict(trial, prior?.trials[i])}</strong>
      ${prior ? `<p class="meta">Before · ${e(prior.trials[i].problem || 'Passed')} ${e(prior.trials[i].color || '')}</p>` : ''}
      <p>${e(trial.problem || (trial.skip ? 'Skipped the clip and reached the result.' : 'Played to the end and reached the result.'))}</p>
      ${trial.color ? `<p>Observed pixel <code>${e(trial.color)}</code></p>` : ''}</div>`).join('')}</div>
    <p>${check.trials.some(trial => trial.problem)
      ? 'Repeat the move by hand before editing the scene. Check that the game returned control.'
      : 'Both paths worked. Can a new player tell what to do without being told?'}</p>
    <a href="${base}/canvas?revision=${e(revisionId)}">Play this game</a> ·
    <a href="${base}/workbench/browser-qa/${e(reportId)}/first-play">Invite a first-time player</a> ·
    <a href="${base}/revisions/${e(revisionId)}/cinematics?returnReport=${e(reportId)}#return-to-play">Review with the transition team</a> ·
    <a href="${base}/workbench/browser-qa/${e(reportId)}/retest">Improve and retest</a>
  </section>`;
}

export function exitRetestPage(project, { before, later, scope, configured, preview }) {
  const base = projectPath(project.id);
  const { check, route, original, report, trigger } = before;
  const qa = base + '/workbench/browser-qa';
  const ready = configured && canRunBrowserQa(scope);
  const scopeLink = configured ? `<a href="${base}/missions?agents=1#scope">Allow browser playtesting</a>`
    : 'Enable browser playtesting on this host.';
  const regressed = check.trials.find(trial => trial.problem);
  const advice = !regressed ? 'Both paths worked. Try a new cut to see if they still do.'
    : regressed.problem.includes('already visible') ? 'Pick a result that appears only after the move. A new check on Canvas can rule out a misleading test.'
    : check.trials.every(trial => trial.problem) ? 'Replay the original first. Check when the scene starts and what the next move changes.'
    : `Only ${regressed.skip ? 'Skip' : 'Watch'} failed. Try the move by hand on both paths. Does the game give control back at the same point?`;
  return layout('Improve and retest', `<div class="exit-retest"><section class="stage-heading">
    <a class="back" href="${browserReportLink(base, original.id, report.id)}">← ${e(original.label)} · earlier check</a>
    <h1>Improve and retest</h1>
    <p>At <strong>${e(check.event)}</strong> watch or skip, then try <strong>${e(returnMove(check.action))}</strong>.
      Look for <strong>${e(returnGoal(check.expected))}</strong>.</p>
    <p>${check.trials.map(trial => `<strong${trial.problem ? ' class="failed-exit"' : ''}>${trial.skip ? 'Skip' : 'Watch'}</strong> · ${e(trial.problem || 'Passed')}`).join('<br>')}</p>
    <details><summary>Same inputs · ${e(browserQaProfiles[route.profile])}</summary><ol>
      ${trigger.steps.map(step => `<li><code>${e(browserQaStep(step))}</code></li>`).join('')}
    </ol></details>
  </section><div class="detail-grid studio-grid">
    <section class="panel">
      ${preview ? `<h2>Bring back the scenes</h2>
        <p><a href="${browserReportLink(base, preview.id, preview.preview.id)}">${e(preview.label)}</a> reached this event with the original inputs.
        Save a private version with all ${original.build.cinematic.cues.length} original scene assignments, captions and cues. Then test both exits.</p>
        ${ready ? `<form method="post" action="${qa}/${e(report.id)}/retest">
          <input type="hidden" name="previewId" value="${e(preview.preview.id)}">
          <input type="hidden" name="manifestSha256" value="${e(preview.preview.manifestSha256)}">
          <input type="hidden" name="scopeId" value="${e(scope.id)}">
          <label>New game revision<input required maxlength="80" name="label" value="${e(original.label.slice(0, 53).toWellFormed())} · Repair ${e(preview.id.slice(0, 7))}"></label>
          <button class="action">Save with original scenes</button>
        </form>` : scopeLink}` : `<h2>Choose what to change</h2>
        <p>${advice} <a href="${base}/canvas?revision=${e(original.id)}">Open original on Canvas</a></p>
        <div class="repair-choice"><a href="${base}/workbench/source-review?cinematic=${e(trigger.revisionId)}&amp;repairExit=${e(report.id)}">Ask the source specialist</a>
          <p>Check for frozen controls or lost progress.</p></div>
        <div class="repair-choice"><a href="${base}/revisions/${e(original.id)}/cinematics?retryExit=${e(report.id)}">Try another cut</a>
          <p>Adjust the shot length or captions.</p></div>`}
    </section>
    <section class="panel"><h2>Replay both paths</h2>
      ${!later.length ? '<p>Your next cut or corrected game will appear here. Keep the other scenes unchanged for a fair comparison.</p>' :
        later.map(item => `<section id="game-${e(item.id)}"><h3>${e(item.label)}</h3>
        <p>Changed · ${e(item.change)} · <a href="${base}/canvas?revision=${e(item.id)}">Play first</a></p>
        ${ready ? `<form class="row" method="post" action="${qa}">
          <input type="hidden" name="intent" value="cinematic-return">
          <input type="hidden" name="baselineId" value="${e(report.id)}">
          <input type="hidden" name="revisionId" value="${e(item.id)}">
          <input type="hidden" name="manifestSha256" value="${e(item.manifestSha256)}">
          <input type="hidden" name="scopeId" value="${e(scope.id)}">
          <input type="hidden" name="requestId" value="${randomUUID()}">
          <button class="action">Draft same check</button>
          ${scope.mode === 'yolo' ? '<button name="start" value="yes">Start check · Scoped YOLO</button>' : ''}
        </form>` : scopeLink}</section>`).join('')}
    </section></div></div>`, 'studio');
}

function playtestFootage(base, report, scope, canRecord, canPin) {
  const path = `${base}/workbench/browser-qa/${e(report.id)}`;
  const source = report.recorded_from ? `<p><a href="${browserReportLink(base, report.revisionId, report.recorded_from)}">Original playtest</a></p>` : '';
  if (report.clip) {
    const { media, width, height, durationSeconds } = report.clip;
    return `${source}<video class="footage-preview" aria-label="Recorded playtest" src="${path}/clip" controls playsinline muted preload="none"></video>
      <p>${report.opening ? 'Private opening move' : 'Private gameplay'} · ${width} × ${height} · ${durationSeconds.toFixed(2)} s · Silent</p>
      <div class="row"><a href="${path}/clip" download="playtest.mp4">Download MP4</a>
      ${report.clip_version ? `<a href="${assetPath(report.clip_asset)}#version-${e(report.clip_version)}">Pinned in Library</a>
        <form method="post" action="${path}/cut"><input type="hidden" name="versionId" value="${e(report.clip_version)}">
          <button class="quiet">Open as editable cut</button></form>
        <a href="${base}/marketing/announcement?trailer=${e(report.clip_version)}">Use as announcement trailer</a>`
        : canPin ? `<form method="post" action="${path}/pin"><input type="hidden" name="sha256" value="${e(media.sha256)}">
          <button class="action">Pin clip to Library</button></form>` : ''}</div>`;
  }
  const warning = report.recordingError ? `<p class="notice">${e(report.recordingError)}</p>` : '';
  if (!canRecord || report.storyRun === 'setbacks' || report.opening || !report.steps?.length || report.outcome !== 'passed' ||
      !Object.keys(availableRecordingPauses(report.steps)).length) return source + warning;
  return `${source}${warning}<form method="post" action="${path}/record">
    <input type="hidden" name="requestId" value="${randomUUID()}"><input type="hidden" name="scopeId" value="${e(scope.id)}">
    <p>Replay the same checks and keep a silent MP4 of the game view on a pass, up to 25 seconds. Extra time between moves can affect gameplay.${report.storyRun === 'victory' ? ' This replay shows every answer and the ending.' : ''}</p>
    <label>Pause before each input<select name="pauseMs">${options(availableRecordingPauses(report.steps), '700')}</select></label>
    <button class="quiet">${scope.mode === 'yolo' ? 'Queue recording' : 'Draft recording mission'}</button></form>`;
}

function storyLayoutHelp(base, report) {
  if (report.storyRun !== 'victory' || report.firstFailed?.operation !== 'expect touch') return '';
  const number = 1 + report.steps.slice(0, report.passed).filter(step => step.operation === 'tap').length;
  return `<p><a href="${base}/revisions/${e(report.revisionId)}/story#decision-${number}">Edit decision ${number}</a>
    Try a shorter clue or button label, then test the saved revision.</p>`;
}

function storyRunTitle(run) {
  if (run === 'delivery') return 'Perfect delivery';
  if (run === 'restart') return 'Missed gates and restart';
  if (run === 'victory') return 'Winning route';
  if (run === 'setbacks') return 'Mistakes and recovery';
  return '';
}

function runSummary(result, story) {
  return `<p>${e(result.reason)} ${result.moves} ${result.moves === 1 ? 'move' : 'moves'}${result.attempts > 1 ? ' across two attempts' : ''}
    ${story ? ` · ${result.setbacks} ${result.setbacks === 1 ? 'setback' : 'setbacks'}` : ''}</p>
    <strong>${result.replay ? 'Replay ' + e(result.replay) : 'No QA verdict'}</strong>`;
}

function playtestEvidence(evidence) {
  if (!evidence) return '';
  return `<details><summary>Moves shared with the team</summary>
    <p>${e(evidence.revision)} · ${e(evidence.player)} · ${e(browserQaProfiles[evidence.profile])}</p>
    <p>${e(evidence.objective)} Goal · ${e(evidence.goal)}</p>
    ${evidence.attempts.map((moves, index) => `<h4>Attempt ${index + 1}</h4>
      ${moves.length ? `<ol class="player-moves">${moves.map(move => `<li><strong>${e(move.picked)}</strong>
        <span>${[move.before, move.after].filter(Boolean).map(e).join(' → ')}</span>
        ${move.consequence ? `<p>${e(move.consequence)}</p>` : ''}</li>`).join('')}</ol>` : '<p>No moves made</p>'}`).join('')}
    <p>${e(evidence.result.reason)} · ${evidence.result.replay ? 'Replay ' + e(evidence.result.replay) : 'No QA verdict'}</p>
  </details>`;
}

export function improvePlaytestPage(project, { run, scope, story, courier, editable, eligible, models, candidates }) {
  const base = projectPath(project.id);
  const path = `${base}/workbench/browser-qa/${e(run.id)}/improve`;
  const { player, revisionLabel, revisionId, profile, manifestSha256 } = run.plan;
  const suggestion = suggestImprovement(run, story);
  const automatic = scope?.mode === 'yolo';
  const inputs = () => `<input type="hidden" name="requestId" value="${randomUUID()}">
    <input type="hidden" name="manifestSha256" value="${e(manifestSha256)}">
    <input type="hidden" name="scopeId" value="${e(scope.id)}">`;
  return layout('Improve from playtest', `<div class="hero">
    <a class="back" href="${base}/missions/${e(run.missionId)}#task-${e(run.taskId)}">← Player mission</a>
    <h1>Improve from playtest</h1><p>${e(project.title)} · ${e(revisionLabel)}</p>
  </div><div class="detail-grid studio-grid"><section class="panel">
    <h2>What happened</h2>
    <p>${e(player.ref.model)} · ${e(browserQaProfiles[profile])}</p>
    ${runSummary(playtestResult(run.trace, run.replay), player.story)}
    <p class="notice">${e(suggestion.focus)}</p>
    <p>${e(player.objective)} Up to ${player.moves} moves${player.retry ? ' per attempt with one restart' : ''}.</p>
    ${playtestEvidence(playerEvidence(run))}
    <div class="row"><a href="${base}/canvas?revision=${e(revisionId)}">Play this version</a>
    <a href="${canvasQuestionLink(base, 'handoff', run.taskId)}">Ask the playability team</a></div>
    <p>The team can review the moves, setbacks and result. A single agent’s choices may differ from a human player’s.</p>
    ${eligible && candidates.length ? `<form class="review" method="post" action="${path}">${inputs()}
      <h3>Test a later version</h3>
      <p>Keep the same goal, local player, controls and move limit. The player starts fresh.</p>
      <label>Later version<select name="revisionId">${options(Object.fromEntries(candidates.map(item => [item.id, item.label])), candidates[0].id)}</select></label>
      <button class="quiet" name="action" value="repeat">${automatic ? 'Queue comparison run' : 'Review comparison run'}</button></form>` : ''}
  </section><section class="panel"><h2>Try one change</h2>
    ${models.length ? `<form method="post" action="${path}">${inputs()}
      <p>The Gameplay Designer and Playability Specialist will review this run. The developer will change a private copy of the tested version.</p>
      <label>Change<select name="target">${options(courier ? courierTargets : editTargets(story, true), courier ? 'gates' : suggestion.target)}</select></label>
      ${area('direction', 'Your direction', 700, courier ? 'Try a different six-gate route. Start with two gentle lane changes and finish with a sharp turn.' : suggestion.direction)}
      <label>Developer<select name="model">${options(Object.fromEntries(models.map(item => [item.id, item.label])), player.ref.id)}</select></label>
      ${story ? '<p>If the developer copies the original exactly, it gets one more try.</p>' : ''}
      <p>${story ? 'Check both endings' : courier ? 'Check two misses, restart and delivery' : 'Check the first move and restart'} in phone emulation, then give the original player the same challenge with no memory of this run. Compare the outcomes before choosing a working version.</p>
      <button class="action" name="action" value="edit">${automatic ? 'Queue revision and retest' : 'Review revision and retest'}</button>
    </form>` : !editable ? `<p>For imported games, send the run to the team, build the change in the source project and save a later browser revision to repeat the challenge.</p>
      <a href="${base}">Open project</a>` :
      `<p>Enable the local player, specialist conversations and a developer model. Allow Plan, Build and Test in <a href="${base}/missions">project scope</a>.</p>`}
    <p class="muted">The original build, pinned version and release stay as they are. Canvas follows the latest revision unless you pin one.</p>
  </section></div>`, 'studio');
}

function playtestComparison(project, task, before, plan) {
  const trace = task.player_trace && JSON.parse(task.player_trace);
  return `<section class="review"><h4>Compare player runs</h4>
    <div class="run-comparison"><div><a href="${project}/missions/${e(before.missionId)}">Original · ${e(before.label)}</a>
    ${runSummary(before, plan.player.story)}</div>
    <div>${trace ? `<a href="${project}/canvas?revision=${e(plan.revisionId)}">New · ${e(plan.revisionLabel)}</a>
      ${runSummary(playtestResult(trace, task.browser_qa_outcome), plan.player.story)}` :
      '<p>New run · No result yet</p>'}</div></div>
    <p class="muted">Same player and goal. The new run starts with an empty history.</p>
  </section>`;
}

function playerAttempt(player, trace, image) {
  const history = moves => `<ol class="player-moves">${moves.map(move => `<li><strong>${e(move.picked)}</strong>
    ${move.status ? `<span>${e(move.status)}</span>` : ''}
    ${move.feedback ? `<p>${e(move.feedback)}</p>` : ''}
    <details><summary>What the player saw</summary>
      <p class="prose">${e(move.screen.join('\n'))}</p><p>${move.options.map(e).join(' · ')}</p>
    </details></li>`).join('')}</ol>`;
  return `<p>${e(player.ref.model)} · ${player.retry ? `One restart after defeat · Up to ${player.moves} moves per attempt` : `Up to ${player.moves} moves`} · Three minutes total</p>
    ${player.control ? `<p>${player.control === 'arrows' ? 'Arrow keys and Space' : 'Color targets'} · ${player.ref.id === '@vision' ? 'Local vision model receives game frames' : 'Local model receives measured colors and positions'}</p>` : ''}
    <p>${e(player.objective)} Look for <strong>${e(player.goalText)}</strong> ${player.pixel ? 'within 12 per channel at pixel' : 'on'} <code>${e(player.goalId)}</code>.</p>
    <details><summary>Approved model digest</summary><code class="preview-hash">${e(player.ref.digest)}</code></details>
    ${trace?.sheet ? `<a href="${image}"><img class="player-sheet" src="${image}" alt="Open game frames and moves in order"></a>` : ''}
    ${trace?.first ? `<details><summary>First attempt · Out of chances in ${trace.first.length} moves</summary>${history(trace.first)}</details>` : ''}
    ${trace ? `<h4>${trace.first ? 'Second attempt · ' : ''}${e(trace.reason)} ${trace.moves.length} of ${player.moves} moves</h4>${history(trace.moves)}` : ''}`;
}

export function browserQaPage(project, { candidates, selected, finding, reproduce, previousReplay, filmRetest, reports, configured, canvasConfigured, scope, canRecord, canPin, storyFingerprint, trialReports = [], trialPanel, testSetup, courier, three, playerFingerprint, playerModels = [], visionPlayer, retestFindings = [] }) {
  const models = !storyFingerprint && visionPlayer ? [...playerModels, { id: '@vision', label: 'Vision · ' + visionPlayer }] : playerModels;
  const base = projectPath(project.id);
  const path = `${base}/workbench/browser-qa`;
  const back = finding ? `${base}/workbench/${e(finding.id)}` : `${base}/workbench`;
  const findingField = finding ? `<input type="hidden" name="finding" value="${e(finding.id)}">` : '';
  const planFields = finding ? `<input type="hidden" name="findingId" value="${e(finding.id)}">
    ${reproduce ? '<input type="hidden" name="reproduce" value="yes">' : ''}` : '';
  const scoped = scope?.agents.includes(browserQaSpecialist.id) && scope.actions.includes('test');
  const canPlan = configured && canPlanBrowserQa(scope, specialistConsultant.id);
  return layout('Browser QA', `<div class="hero"><a class="back" href="${back}">← ${finding ? 'Finding' : 'Workbench'}</a>
    <h1>Browser QA</h1>${reproduce ? `<p>Reproduce <a href="${back}">${e(finding.title)}</a> on the reported build.</p>`
      : finding ? `<p>Retest <a href="${back}">${e(finding.title)}</a> on a later revision.</p>` : '<p>Playtest a saved browser revision.</p>'}</div>
    ${selected ? `<div class="detail-grid studio-grid"><section class="panel"><h2>Saved revision</h2>
      ${reproduce ? `<h3>${e(selected.label)}</h3>
        <p class="prose">${e(finding.observed)}</p><h3>Expected result</h3><p class="prose">${e(finding.expected)}</p>
        <p>Describe a repeatable check in your own words. The QA Lead receives your objective and the inspected build. The player's note stays here.</p>`
        : `<form method="get" action="${path}">${findingField}<label>Revision<select name="revision">${options(Object.fromEntries(candidates.map(item => [item.id, item.label])), selected.id)}</select></label>
        <button class="quiet">Open revision checks</button></form>`}
      ${playerFingerprint ? `<section id="agent-player" class="review">
        <h3>Let an agent play</h3>
        <p>Follow a local model’s choices in the mission. A fresh browser must repeat the win for a pass.</p>
        ${canPlan && models.length ? `<form method="post" action="${path}">
          <input type="hidden" name="requestId" value="${randomUUID()}">
          <input type="hidden" name="scopeId" value="${e(scope.id)}">
          <input type="hidden" name="revisionId" value="${e(selected.id)}">
          <input type="hidden" name="manifestSha256" value="${e(playerFingerprint)}">
          ${storyFingerprint ? '<p>Reach “COMPLETE” with at least one chance left. The player gets no answer key.</p>' : `
            <label>Controls<select name="control">
              ${playerModels.length ? '<option value="buttons">Text buttons with IDs</option>' : ''}
              <option value="targets">Canvas · Tap color targets</option>
              <option value="arrows">Canvas · Arrow keys and Space</option>
            </select></label>
            <p>Canvas players track colored regions on the largest game canvas. ${visionPlayer ? 'Choose Vision to send that frame to your local vision model.' : 'The model receives colors and positions.'} Keys require a focusable canvas.</p>
            <label>Player objective<input name="objective" required maxlength="300" placeholder="Row to the third buoy"${courier ? ' value="Choose Left, Center or Right to match the gold ring on each screen. Fly all six gates."' : three ? ' value="Follow the visible goal using the three game buttons. Avoid restarting."' : ''}></label>
            <label>Status element ID or canvas pixel<input name="goalId" required maxlength="81" placeholder="#score or 20,30"${courier ? ' value="#status"' : three ? ' value="#result"' : ''}></label>
            <label>Exact winning text or pixel color<input name="goalText" required maxlength="160" placeholder="3 or #22aa66"${courier ? ' value="DELIVERED"' : three ? ' value="Won"' : ''}></label>
            <details><summary>How to set a pixel goal</summary><p>Measure x,y in CSS pixels from the top left of the canvas. Choose a spot that changes when you win. Use a six-digit hex color. Each RGB channel can differ by up to 12.</p></details>`}
          <label>Local player<select name="model">${options(Object.fromEntries(models.map(item => [item.id, item.label])), models[0].id)}</select></label>
          <label>Play on<select name="profile">${options(browserQaProfiles, 'phone')}</select></label>
          <label>Moves per attempt · Three minutes total<select name="limit">${options(moveLimits, '7')}</select></label>
          ${storyFingerprint ? '<label class="idea-check"><input type="checkbox" name="retry" value="yes">Try once more after defeat and remember earlier choices</label>' : ''}
          ${canRecord ? '<label class="idea-check"><input type="checkbox" name="record" value="yes">Save a private clip if the replay passes</label>' : ''}
          <button class="action" name="intent" value="player">${scope.mode === 'yolo' ? 'Queue agent playtest' : 'Review agent playtest'}</button>
        </form>` : `<p>${!configured || !models.length ? 'Configure a local player model and Chrome or Chromium on the Studio host.' :
          `Allow Plan for local specialist conversations and Test for browser playtesting in <a href="${base}/missions">project scope</a>.`}</p>`}
      </section>` : ''}
      ${storyFingerprint ? `<section id="story-checks" class="review">
        <h3>Test both endings</h3>
        ${trialPanel ?? ''}
        <p>Lose both chances and restart. Recover from a mistake at each decision. A fresh run checks every clue, both buttons and the victory text.</p>
        ${configured && scoped ? `<form method="post" action="${path}">
          <input type="hidden" name="requestId" value="${randomUUID()}">
          <input type="hidden" name="scopeId" value="${e(scope.id)}">
          <input type="hidden" name="revisionId" value="${e(selected.id)}">
          <input type="hidden" name="manifestSha256" value="${e(storyFingerprint)}">
          <label>Playtest on<select name="profile">${options(browserQaProfiles, 'phone')}</select></label>
          ${canRecord ? `<label class="idea-check"><input type="checkbox" name="record" value="yes">Save a private clip on a win</label>${storyClipField}` : ''}
          <button class="action" name="intent" value="story">${scope.mode === 'yolo' ? 'Queue both playtests' : 'Review both playtests'}</button>
        </form>` : configured && testSetup ? productionPermissions(base, path, testSetup, {
          storyTest: { revisionId: selected.id, manifest: storyFingerprint }
        }) : `<p>${configured ? `Allow Test for Browser Playtest in <a href="${base}/missions">project scope</a>.` :
          'Set GAMEBRAIN_BROWSER_EXECUTABLE to Chrome or Chromium on the Studio host.'}</p>`}
      </section>` : ''}
      ${reports.length ? `<h3>Playtest reports</h3><ul class="index">${reports.map(report => `<li class="panel revision" id="report-${e(report.id)}">
        <h4>${storyRunTitle(report.storyRun ?? report.courierRun) || (report.cinematicReturn ? 'Return to play' : report.film ? 'Playable film QA' : 'QA')} ${e(report.outcome)} · ${report.passed} of ${report.total} ${report.cinematicReturn ? 'exits' : report.film ? 'scene and choice checks' : 'steps'}</h4>
        ${trialReports.includes(report.id) ? '<a href="#kept-check">Review this decision with the crew</a>' : ''}
        ${report.cinematicReturn ? exitReport(base, report.revisionId, report.id, report.cinematicReturn) : ''}
        <p class="muted">${e(browserQaProfiles[report.profile])} · Chromium ${e(report.browserVersion)}</p>
        ${report.playerModel ? `<p>Independent replay · <a href="${base}/missions/${e(report.mission_id)}">See ${e(report.playerModel.model)}’s choices</a></p>` : ''}
        ${playtestFootage(base, report, scope, canRecord && scoped, canPin)}
        ${report.firstFailed ? `<p>First unfinished step <code>${e(browserQaStep(report.firstFailed))}</code></p>` : ''}
        ${report.observedOption ? `<p>The menu showed <strong>${e(report.observedOption)}</strong>. The check expected value <strong>${e(report.firstFailed?.value)}</strong>.</p>` : ''}
        ${report.observedText !== undefined ? `<p>Observed text <code>${e(JSON.stringify(report.observedText))}</code></p>` : ''}
        ${report.layoutProblem ? `<p>${e(report.layoutProblem)}</p>` : ''}
        ${storyLayoutHelp(base, report)}
        ${report.storyRun || report.courierRun || report.playerModel ? `<details><summary>Review decisions and checks · contains answers</summary>
          <ol>${report.steps.slice(0, report.passed + 1).map(step => `<li><code>${e(browserQaStep(step))}</code></li>`).join('')}</ol>
        </details>` : ''}
        ${report.film?.originalCheck ? `<p>Original film check</p><p class="prose">${e(report.film.originalCheck)}</p>` : ''}
        ${report.film?.failure ? `<p>First unfinished check: ${e(report.film.failure)}</p>` : ''}
        ${report.film?.coverage.length ? `<details><summary>Checked scenes and choices</summary><ul>
          ${report.film.coverage.map(check => `<li>${e(check.scene)}${check.withoutInput
            ? ` · No input · ${check.mode === 'after' ? 'Hold for' : 'Last'} ${e(check.seconds)} seconds → ${e(check.target)}`
            : check.choice ? ` · ${e(check.choice)} → ${e(check.target)}` : ''}</li>`).join('')}
          </ul></details>` : ''}
        ${report.pixels?.length ? `<details><summary>Measured canvas pixels</summary><ul>
          ${report.pixels.map(pixel => `<li>Step ${e(pixel.step)} · <code>${e(pixel.color)}</code></li>`).join('')}
          </ul></details>` : ''}
        <details><summary>Final frame${report.cinematicReturn ? ' · ' + e(report.cinematicReturn.frame) : ''}</summary><img class="library-preview" loading="lazy" src="${path}/${e(report.id)}/screenshot" alt="Final frame from this browser playtest"></details>
        <div class="row"><a href="${base}/missions/${e(report.mission_id)}">Open mission</a>
          ${report.finding_id ? `<a href="${base}/workbench/${e(report.finding_id)}">Open finding</a>` : report.outcome === 'failed' && !report.cinematicReturn ?
            `<form method="post" action="${path}/${e(report.id)}/finding">
              ${report.reported_finding_id ? `<p>Does this match the <a href="${base}/workbench/${e(report.reported_finding_id)}">player's report</a>?
                Saving sets this as the original check for future retests.</p>` : ''}
              <button class="quiet">${report.reported_finding_id ? 'Use this failure for retests' : 'Save as Workbench finding'}</button></form>` : ''}</div>
      </li>`).join('')}</ul>` : '<p>No recorded browser playtests for this revision.</p>'}
    </section><section class="panel"><h2>Draft a playtest</h2>
      ${previousReplay && scoped && configured ? `<div class="review">
        <h3>Compare with the earlier test</h3>
        <p>The last <a href="${browserReportLink(base, selected.id, previousReplay.id)}">replay on this build</a> ${e(previousReplay.outcome)}.
        The reporter still saw a problem. Check the device and what they did differently.</p>
        <p>${previousReplay.film ? 'The screening uses the earlier browser profile. Try the same choice and check where it leads.' :
          'The earlier steps and browser profile are filled in below. Edit them to match the report.'}
        ${canPlan && !previousReplay.film ? 'You can also ask the QA Lead for a new plan.' : ''}</p></div>` : ''}
      ${configured && scoped && selected.playable_film && (!finding || reproduce) ? `<form class="review" method="post" action="${path}">
        ${planFields}
        <input type="hidden" name="revisionId" value="${e(selected.id)}">
        <label>Film screening profile<select name="profile">${options(browserQaProfiles, previousReplay?.film ? previousReplay.profile : 'phone')}</select></label>
        <p>Verify that each scene plays, its saved captions load and each choice opens the intended scene. Test timed choices again without input.</p>
        <button class="action" name="intent" value="film">Review playable film checks</button></form>` : ''}
      ${canPlan && !filmRetest ? `<form method="post" action="${path}">
        <input type="hidden" name="revisionId" value="${e(selected.id)}">
        ${planFields}
        <label>Planning profile<select name="profile">${options(browserQaProfiles, previousReplay?.profile)}</select></label>
        ${area('objective', 'What should the QA Lead check?', qaObjectiveLimit)}
        <p>GameBrain opens the saved build to identify visible controls. The QA Lead proposes steps for you to review before running the test.</p>
        <button class="action" name="intent" value="plan">Ask the QA Lead to plan</button>
        ${canvasConfigured ? `<details><summary>Plan from a canvas screenshot</summary>
          <label>Expected startup console message (optional)<input name="readyLog" maxlength="200"></label>
          <button class="quiet" name="intent" value="visual-plan">Draft canvas planning mission</button>
        </details>` : ''}</form>
        <h3>${previousReplay?.plan ? 'Review the earlier steps' : 'Write your own steps'}</h3>` : ''}
      ${!configured ? '<p>Set the Chromium or Chrome executable on the Studio host to enable browser playtesting.</p>'
        : !scoped ? `<p><a href="${base}/missions?agents=1#scope">Allow Test for the Browser Playtest Specialist</a>.</p>`
        : filmRetest ? `<form method="post" action="${back}/browser-retest">
          <input type="hidden" name="revisionId" value="${e(selected.id)}">
          <button class="action">Draft playable film retest</button></form>`
        : `<form method="post" action="${path}"><input type="hidden" name="revisionId" value="${e(selected.id)}">
          ${planFields}
          ${browserQaStepFields({ replay: previousReplay })}
          <button class="action">Review playtest mission</button></form>`}
    </section></div>
    ${configured && scoped && retestFindings.length > 1 ? `<section class="panel feedback"><h2>Retest several findings</h2>
      <form method="post" action="${path}">
        <input type="hidden" name="revisionId" value="${e(selected.id)}">
        <input type="hidden" name="batchId" value="${randomUUID()}">
        <input type="hidden" name="scopeId" value="${e(scope.id)}">
        <fieldset class="scope-actions"><legend>Replay on ${e(selected.label)}</legend>
          ${retestFindings.map(item => `<label><input type="checkbox" name="retest-${e(item.id)}" value="yes">
            <span><strong>${e(item.title)}</strong> · ${e(item.revision_label)}<br>${e(item.expected)}</span></label>`).join('')}
        </fieldset>
        <p class="muted">Choose 2–${maxMissionTasks} findings. Each retest uses the saved steps and browser profile.</p>
        <button class="action" name="intent" value="retest-batch">${scope.mode === 'yolo' ? 'Start browser retests' : 'Draft browser retests'}</button>
      </form></section>` : ''}` : '<section class="panel"><p>Attach a playable browser build to a revision to run browser QA.</p></section>'}`, 'studio');
}

function canvasEditContext(base, plan) {
  const { fromMission, fromTask, selected } = plan;
  const heading = canvasAssignmentTitle(selected.tasks);
  return `<div class="review"><h3>${e(heading)}</h3>
    ${heading === selected.title ? '' : `<p class="muted prose">Agent suggestion · ${e(selected.title)}</p>`}
    <p class="prose">${e(selected.goal)}</p>
    <p class="muted prose">${e(selected.tradeoff)}</p>
    <ul>${selected.tasks.map(task => `<li class="prose">${e(task.instructions)}</li>`).join('')}</ul>
    <a href="${base}/missions/${e(fromMission)}#task-${e(fromTask)}">Original Canvas proposal</a></div>`;
}

function sourcePicker(scope, tools) {
  return `<details class="source-picker" hidden data-limit="${sourceReviewLimits.files}">
    <summary>Browse project files</summary>
    <p class="muted">Choose by name and size. Drafting a review checks the selected files.</p>
    <strong tabindex="-1"></strong><p class="muted" role="status"></p>
    <input type="search" hidden aria-label="Filter this folder" placeholder="Filter this folder">
    <div class="source-list"></div>
  </details>
  <fieldset hidden class="scope-actions source-team"><legend>Team edit</legend>
    <label><input type="checkbox" name="sourceTeam" value="yes"> Split the edit across specialists</label>
    <div hidden>
      ${tools?.coordinator && canPlanCanvasReply(scope) ? `<label><input type="checkbox" name="sourceLead" value="yes"> Let the Main Studio Agent assign the team</label>
        <div class="source-shortlist" hidden>
          <p>Shortlist two to six files, up to 12 KiB total. The lead reads these files after authorization, picks two to four and writes a brief for each specialist.</p>
          <button class="quiet" type="button">Suggest gameplay files</button>
          <p class="muted" role="status">Suggestions use names and sizes only. Clear the list to get suggestions. Remove anything private before you start.</p>
        </div>` : '<p class="muted">Enable local planning and allow Plan for the Main Studio Agent to delegate file assignments.</p>'}
      <p class="manual-briefs">Choose two to four files, one per line, up to 12 KiB each. Give each specialist one file and a brief. They share your goal and work in pairs on the same local model.</p>
      <p class="muted">The QA &amp; Playtest Lead reviews the proposed changes together in a fresh session. Run a playtest to check actual behavior.</p>
      <p class="assignment-hint" role="status"></p>
      <div class="assignments"></div>
      <template><fieldset class="review"><legend></legend>
        <input type="hidden">
        <label>Specialist<select required><option value="">Choose a specialist</option>
          ${specialistTeams.map(({ name, specialists }) => `<optgroup label="${e(name)}">${specialists.map(role =>
            `<option value="${e(role.id)}">${e(role.name)}</option>`).join('')}</optgroup>`).join('')}
        </select></label>
        <label>File brief<textarea rows="2" required maxlength="350" placeholder="What should change in this file?"></textarea></label>
      </fieldset></template>
    </div>
  </fieldset><script defer src="/source-picker.js"></script>`;
}

export function sourceReviewPage(project, scoped, configured, finding, plan, scope, tools, cinema) {
  const scopeId = scope?.id;
  const base = projectPath(project.id);
  const workbench = `${base}/workbench`;
  if (cinema) return layout(cinema.repair ? 'Repair the return to play' : 'Connect a game event', `<section class="stage-heading">
    <a class="back" href="${base}/revisions/${e(cinema.revisionId)}/cinematics">← ${e(cinema.label)} · Game cinematics</a>
    ${cinema.repair ? `<h1>Repair the return to play</h1>
    <p>${e(cinema.repair.attempts)} · <a href="${workbench}/browser-qa/${e(cinema.repair.id)}/retest">Earlier check</a></p>` : `<h1>Connect a game event</h1>
    <p>Describe what earns the scene. The source specialist will look for the moment the game changes state and propose an edit.</p>`}
    </section>
    ${!configured ? '<p>Set up native Codex and a local Ollama model with <code>GAMEBRAIN_CODEX_REVIEW_MODEL</code> on the Studio host. You can also connect an event by hand in Game cinematics.</p>'
      : !scoped ? `<a href="${base}/missions?agents=1#scope">Allow Plan for the Project Source Review Specialist in the game’s source workspace</a>`
      : `<form class="detail-grid studio-grid cinematic-source" method="post" action="${workbench}/source-review">
        <section class="panel">
          <input type="hidden" name="cinematic" value="${e(cinema.revisionId)}">
          <input type="hidden" name="fingerprint" value="${e(cinema.fingerprint)}">
          <input type="hidden" name="scopeId" value="${e(scopeId)}">
          <input type="hidden" name="requestId" value="${randomUUID()}">
          ${cinema.repair ? `<input type="hidden" name="repairExit" value="${e(cinema.repair.id)}">
          <h2>Brief for the source specialist</h2>
          <p>${e(cinema.repair.question)}</p>` : `<h2>When should the scene play?</h2>
          <label>Moment in the game<textarea name="moment" required rows="3" maxlength="220"
            placeholder="When the third pulse restores the signal on channel 7. A missed pulse should never start the scene."></textarea></label>
          <label>New event name<input name="eventName" value="scene.start" required maxlength="64" autocapitalize="off" spellcheck="false"></label>
          <p class="meta">This name travels with the game. Use a short label like <code>signal.restored</code>. Leave out private details.</p>`}
          <h2>Where is the rule?</h2>
          ${cinema.repair ? `<p>Choose the file that restores control. Compare it with the
          <a href="${base}/missions/${e(cinema.repair.missionId)}">earlier event mission</a>.
          The specialist reads your selected workspace file. It may lack edits that were only tried in a preview.</p>` :
          '<p>Choose the file that updates the score, objective or scene. Confirm the project folder belongs to this game.</p>'}
          <details><summary>Project folder</summary><code>${e(scope.workspace)}</code></details>
          <label>Gameplay file<textarea name="paths" data-single required rows="2" maxlength="${sourceReviewLimits.pathList}" placeholder="src/game.js"></textarea></label>
          ${sourcePicker(scope, tools)}
          <p class="meta">Use a UTF-8 file up to 12 KiB. Only select files you want the team to read.</p>
        </section>
        <section class="panel"><h2>Test the handoff</h2>
          <p>The game should hold controls and sound during the clip and resume after watching or skipping. Without a clip it should keep playing.</p>
          <p>Review the proposal first, or include a build below. Both routes leave the working source and the original revision in place.</p>
          <button class="action">${cinema.repair ? 'Draft repair proposal' : 'Draft event proposal'}</button>
          ${combinedPreview(scope, tools, cinema)}
          <p>When the event check passes, attach a pinned cut to the new build. Test the first move after both exits before deciding whether to apply the source edit.</p>
        </section></form>`}`, 'studio');
  if (plan) return layout('Propose a code change', `<div class="hero"><a class="back" href="${base}/canvas">← Live Canvas</a>
    <h1>Propose a code change</h1><p>Choose a project file or split the work across specialists. Review the edits first or build a private preview.</p></div>
    <div class="detail-grid studio-grid"><section class="panel"><h2>Chosen option</h2>${canvasEditContext(base, plan)}
      <p class="muted prose">Planning focus · ${e(plan.canvasReplyPlan.focus)}</p></section>
    <section class="panel"><h2>Change to try</h2>
      ${!configured ? '<p>Configure native Codex and a local Ollama model with <code>GAMEBRAIN_CODEX_REVIEW_MODEL</code> on the Studio host.</p>'
        : !scoped ? `<a href="${base}/missions?agents=1#scope">Allow Plan for the Project Source Review Specialist</a>`
        : `<form method="post" action="${workbench}/source-review">
          <input type="hidden" name="fromMission" value="${e(plan.fromMission)}"><input type="hidden" name="fromTask" value="${e(plan.fromTask)}">
          <input type="hidden" name="option" value="${plan.option}"><input type="hidden" name="scopeId" value="${e(scopeId)}">
          <input type="hidden" name="requestId" value="${randomUUID()}">
          <label>Project file<textarea name="paths" data-single rows="2" required maxlength="${sourceReviewLimits.pathList}" placeholder="src/game.js"></textarea></label>
          ${sourcePicker(scope, tools)}
          <p class="muted">Use a relative path with forward slashes. The file must be UTF-8 text up to 12 KiB.</p>
          ${area('question', 'What should change and how will you check it?', sourceReviewLimits.question, plan.selected.goal)}
          <p>Each specialist reads their file, the option, planning focus and recorded project decisions. This review leaves the workspace unchanged.</p>
          <button class="action">Draft source review</button>
          ${combinedPreview(scope, tools)}</form>`}
    </section></div>`, 'studio');
  const back = finding ? `${workbench}/${e(finding.id)}` : workbench;
  return layout('Source review', `<div class="hero"><a class="back" href="${back}">← ${finding ? 'Finding' : 'Workbench'}</a>
    <h1>Source review</h1><p>Ask a local specialist to read selected project files and propose a check for a later build.</p>
    ${finding ? `<p><a href="${back}">${e(finding.title)}</a> · Observed on ${e(finding.revision_label)}</p>` : ''}</div>
    <section class="panel"><h2>Choose the files to review</h2>
    ${!configured ? '<p>Configure Codex and an installed Ollama text model on the Studio host.</p>'
      : !scoped ? `<p><a href="${base}/missions?agents=1#scope">Allow Plan for the Project Source Review Specialist</a>.</p>`
      : `<form method="post" action="${workbench}/source-review">
        ${finding ? `<input type="hidden" name="findingId" value="${e(finding.id)}">` : ''}
        <input type="hidden" name="scopeId" value="${e(scopeId)}">
        <input type="hidden" name="requestId" value="${randomUUID()}">
        ${area('paths', 'Relative paths, one per line', sourceReviewLimits.pathList)}
        ${sourcePicker(scope, tools)}
        <p class="muted">For a single review, select up to ${sourceReviewLimits.files} UTF-8 project files and 12 KiB in total. Use slashes between folders.</p>
        ${area('question', 'Review question', sourceReviewLimits.question, finding ? 'What in these files could explain the finding, and how should we verify it?' : '')}
        <fieldset class="scope-actions"><legend>Optional follow-up</legend>
          <label><input type="checkbox" name="proposeChange" value="yes"> Propose one edit to the selected file</label></fieldset>
        <button class="action">Review mission draft</button>
        ${combinedPreview(scope, tools)}</form>`}</section>`, 'studio');
}

export function gameDesignPage(project, { current, selected }, { editing, canPlan }) {
  const path = projectPath(project.id) + '/game-design';
  const design = selected?.design ?? {};
  const active = selected?.version === current?.version;
  const lenses = (design.lenses ?? []).map(id => gameDesignLenses[id]);
  return layout('Game Design Document', `
    <div class="hero"><a class="back" href="${projectPath(project.id)}#canvas">← Canvas</a>
      <h1>Game Design Document</h1><p>${e(project.title)}${selected ? ` · Version ${selected.version}${active ? ' · Current' : ''}` : ''}</p>
      <a class="quiet" href="${projectPath(project.id)}/content/project-genie">Project Genie playthroughs</a>
      ${selected ? `<nav class="row" aria-label="Game design versions">
        ${selected.version > 1 ? `<a href="${path}/${selected.version - 1}">Previous version</a>` : ''}
        ${!active ? `<a href="${path}/${selected.version + 1}">Next version</a>` : ''}
        ${editing ? `<a href="${path}/${selected.version}">Read saved version</a>` : `<a href="${path}">Edit current design</a>`}
        <a href="${path}/${selected.version}/download">Download Markdown</a>
      </nav>` : ''}
    </div>
    ${editing ? `<section class="panel"><h2>${current ? 'Edit design' : 'Start the design'}</h2>
      <form method="post" action="${path}">
        <input type="hidden" name="previous" value="${current?.version ?? 0}">
        <fieldset class="scope-actions"><legend>Design lenses</legend>
          ${Object.entries(gameDesignLenses).map(([key, label]) => `<label>
            <input type="checkbox" name="lens-${key}" value="yes"${design.lenses?.includes(key) ? ' checked' : ''}> ${e(label)}</label>`).join('')}
        </fieldset>
        ${gameDesignFields.map(field => `<div>
          <label for="gdd-${field.key}">${e(field.label)}${field.required ? '' : ' (optional)'}</label>
          <textarea id="gdd-${field.key}" name="${field.key}" rows="3" maxlength="${field.max}"
            aria-describedby="gdd-help-${field.key}"${field.required ? ' required' : ''}>${e(design[field.key] ?? '')}</textarea>
          <p id="gdd-help-${field.key}" class="muted">${e(field.hint)}</p>
        </div>`).join('')}
        <button class="action">${current ? 'Save new design version' : 'Save game design'}</button>
      </form></section>` : `<section class="panel" aria-label="Saved game design">
        ${lenses.length ? `<p class="muted">${e(lenses.join(' · '))}</p>` : ''}
        ${gameDesignFields.filter(({ key }) => design[key]).map(({ key, label }) =>
          `<h2>${e(label)}</h2><p class="prose">${e(design[key])}</p>`).join('')}
      </section>`}
    ${selected && active ? `<section class="panel"><h2>Plan the first playable slice</h2>
      ${canPlan ? `<p>The Gameplay Designer scopes one buildable loop. The Playability Specialist turns that handoff into a check.</p>
        <form method="post" action="${path}/${selected.version}/plan"><button class="quiet">Draft first playable slice plan</button></form>`
        : `<p><a href="${projectPath(project.id)}/missions">Allow Plan for Local specialist conversations</a> to draft the slice.</p>`}
    </section>` : ''}`, 'studio');
}

function decisionEntry(decision) {
  return `<strong>${e(decision.title)}</strong> · ${e(decisionOutcomes[decision.outcome])}
    <p class="prose">${e(decision.direction)}</p><p class="muted prose">${e(decision.rationale)}</p>`;
}

function sourceNotes(reply) {
  // Keep the entire proposal available for judgment. Offer a short list of
  // complete, intact lines as optional starting points for the owner's text.
  const parts = reply.body.split(/\r?\n/u).map(line => line.trim())
    .filter(line => line && line.length <= decisionLimits.direction).slice(0, 12);
  const defaults = reply.cues ? 'Film · ' + reply.cues.film + '\nPlay · ' + reply.cues.play : '';
  return `<input type="hidden" name="digest" value="${e(reply.digest)}">
    ${parts.length || defaults ? `<div data-excerpts hidden>
      <label>${reply.fromShot?'Start from the note':'Start from the reply'}<select data-passage>
        ${defaults ? `<option value="${e(defaults)}">My film cue and player action</option>` : ''}
        ${parts.map(part => `<option value="${e(part)}">${e(part)}</option>`).join('')}
      </select></label>
      <button class="quiet" type="button" data-add-passage>Add to direction</button>
      <span role="status"></span>
    </div><script type="module" src="/reply-decision.js"></script>` : ''}`;
}

function relatedMeeting(base, source) {
  return source.room ? `<a data-meeting-source href="${base}/workspace/${e(source.room)}?room=${e(source.missionId)}#speaker-${e(source.taskId)}">Studio conversation</a>` : '';
}

function replyDecision(project, reply) {
  const base = projectPath(project.id);
  const path = base + '/decisions';
  return layout('Decision from a reply', `<div class="hero">${relatedMeeting(base, reply) || `<a class="back" href="${base}/canvas">← Live Canvas</a>`}
    <h1>Decide what to carry forward</h1>
    <p>${e(project.title)} · <a href="${path}">Project decisions</a></p></div>
    <div class="detail-grid studio-grid reply-decision">
      <section class="panel">
        <h2>${e(reply.author)}</h2>
        <a href="${base}/missions/${e(reply.missionId)}#task-${e(reply.taskId)}">Open original reply${reply.label ? ' · ' + e(reply.label) : ''}</a>
        ${reply.question ? `<details><summary>Your original question</summary><p class="prose">${e(reply.question)}</p></details>` : ''}
        <div class="prose decision-excerpt" role="region" aria-label="Original proposal" tabindex="0">${e(reply.body)}</div>
        ${reply.current.length ? `<h3>Already recorded from this reply</h3>
          <ul>${reply.current.map(d => `<li>${e(d.title)} · ${e(decisionOutcomes[d.outcome])}</li>`).join('')}</ul>
          <a href="${path}">Revise a decision</a>` : ''}
      </section>
      <section class="panel"><h2>Your decision</h2>
        <p>New specialists can use your latest ${decisionLimits.context} decisions, including ideas you rejected.
          They get what you save below. Saving won’t start a mission.</p>
        ${decisionForm(path + '?reply=' + e(reply.taskId), null, reply)}
      </section>
    </div>`, 'studio');
}

function reviewDecision(project, review) {
  const base = projectPath(project.id), path = base + '/decisions';
  const { id, a, b, current } = review;
  const play = (side, edit) => {
    const name = side + ' · v' + edit.version;
    if (edit.at === null) return `<p>${name} · This frame was cut.</p>`;
    const url = `/studio/library/assets/${e(edit.asset)}/versions/${e(edit.print)}/preview`;
    const time = Math.ceil(edit.at * 1e6 / review.fps) / 1e6;
    return `<div data-edit-preview>
      <p><span data-time="${time}">Replay ${side}</span> v${edit.version} · Edit frame ${edit.at}</p>
      <video preload="metadata" controls playsinline aria-label="${name} from edit frame ${edit.at}"
        src="${url}#t=${time}"></video></div>`;
  };
  const verdict = review.choice === 'retry' ? 'Try again' : 'Preferred ' + review.choice;
  const frames = review.start + 1 === review.end ? 'frame ' + review.start : 'frames ' + review.start + '–' + (review.end - 1);
  return layout('Decision from an edit', `<div class="hero edit-decision-heading">
    <a class="back" href="${base}/content/recordings/${e(b.id)}#review-${e(id)}">← Back to this review</a>
    <h1>${current ? 'Your decision for this edit' : 'What should the crew remember?'}</h1>
    <p>${e(project.title)} · <a href="${path}">Project decisions</a></p></div>
    <div class="detail-grid studio-grid reply-decision" data-edit-decision>
      <section class="panel">
        <h2>Your private review</h2>
        <p>${e(verdict)} · ${e(review.kind)} · Source ${frames}</p>
        <p class="prose decision-excerpt">${e(review.reason)}</p>
        <details data-compare-edits><summary>Compare A and B at source frame ${review.cue ?? review.start}</summary>
          <div class="edit-previews">${play('A', a)}${play('B', b)}</div>
        </details>
        <p class="muted">The crew won’t get this note or the movies.${current ? '' : ' If this was a one-time fix, you’re done.'}</p>
      </section>
      <section class="panel"><h2>${current ? 'Current project decision' : 'For this project'}</h2>
        ${current ? `${decisionEntry(current)}
          <p><a href="${path}?saved=${e(current.id)}#decision-${e(current.id)}">Open or revise this decision</a></p>
          ${review.recent ? `<p>Included in your recent decisions. Ask the <a href="${base}/team/editor">Editor</a>
            or <a href="${base}/team/sound-effects-designer">Sound Effects Designer</a> how to test the rule. Blind recording reviews stay independent.</p>
            ${frameDelay(current)?`<details data-delay-tip><summary>How do I check the gap?</summary>
              <p>Ask either specialist “Give me the approved frame count and one quick check.” If you have several timing rules, name the one you mean.</p>
              <p>For a target frame, give the starting position too. Read picture and sound on the same edit timeline. The crew can’t see or hear this recording.</p>
            </details>`:''}` :
            `<p>This decision is outside the latest ${decisionLimits.context}. New specialist questions won’t include it automatically.</p>`}` : `
          <p>Write a rule, like “Let the clue appear before the chime.” Future crew tasks can use every field below.</p>
          <details><summary>Who will see this?</summary>
            <p>Lead reviews and specialist tasks can include your latest ${decisionLimits.context} decisions, even rejected ideas. Blind recording reviews leave them out. Saving won’t start a mission.</p>
          </details>
          ${decisionForm(path + '?review=' + e(id), null, null, review.digest)}`}
      </section>
    </div><script src="/edit-playback.js" defer></script>`, 'studio');
}

function shotDecision(project, shot) {
  const base = projectPath(project.id), path = base + '/decisions';
  const {current, token, newer, others} = shot;
  const record = path + '?shot=' + token;
  return layout('Directing rule', `<div class="hero">
    <a class="back" href="${base}${e(shot.path)}">← ${shot.take?'Take log':'Match shots'} · ${e(shot.label)}</a>
    <h1>Directing rule</h1>
    <p>${e(project.title)} · <a href="${path}">Project decisions</a></p></div>
    <div class="detail-grid studio-grid reply-decision" data-shot-rule>
      <section class="panel">
        <h2>Private note</h2>
        <p>${e(shot.label)} · ${e(shot.intent)} · Decision ${shot.revision}</p>
        <p class="prose" dir="auto">${e(shot.note)||'No written note.'}</p>
        ${newer?`<p>A later decision exists. <a href="${path}?shot=${newer}">Check the latest →</a></p>`:''}
        ${others.length?`<details><summary>Other notes on this ${shot.take?'shot':'asset'} · ${others.length}</summary>
          <ol class="index">${others.map(n=>`<li><a href="${path}?shot=${n.token}">${e(n.label)}</a>
            <p class="prose" dir="auto">${e(n.note)}</p></li>`).join('')}</ol></details>`:''}
      </section>
      <section class="panel">
        ${current?`<h2>Your decision</h2>${decisionEntry(current)}
          <a href="${path}?saved=${current.id}#decision-${current.id}">Open or revise this decision</a>
          <p>${shot.recent?'In the latest '+decisionLimits.context+' crew decisions.':'Outside the latest '+decisionLimits.context+' crew decisions.'}</p>`:
          `<h2>What should the crew learn?</h2>
          <p>When does it apply? Try “Keep the cuffs dry until the storm starts.” Leave a one-off fix in the note.</p>
          <p>New crew tasks can use these four fields from your latest ${decisionLimits.context} decisions, even rejected ideas. Saving won’t start a job.</p>
          ${decisionForm(record, null, {body:shot.note,digest:shot.digest,fromShot:true})}`}
      </section></div>`, 'studio');
}

function decisionOrigin(base, origin) {
  if (!origin) return '';
  if (origin.shot) return origin.unavailable ? '<p class="muted">The original shot note changed or is unavailable.</p>'
    : `<p><a href="${base}/decisions?shot=${e(origin.shot)}">Original shot note · ${e(origin.label)}</a></p>`;
  if (origin.review) return origin.unavailable ? '<p class="muted">The original edit review changed or is unavailable.</p>'
    : `<p><a href="${base}/decisions?review=${e(origin.review)}">Original edit review · source frame ${origin.cue}</a></p>`;
  if (origin.unavailable) return '<p class="muted">The original reply changed or is unavailable.</p>';
  return `<p><a href="${base}/missions/${e(origin.missionId)}#task-${e(origin.taskId)}">Original reply · ${e(origin.author)}${origin.label ? ' · ' + e(origin.label) : ''}</a>${origin.room ? ' · ' + relatedMeeting(base, origin) : ''}</p>`;
}

function decisionForm(path, decision, reply, reviewDigest) {
  return `<form method="post" action="${path}">
    <input type="hidden" name="id" value="${randomUUID()}">
    ${decision ? `<input type="hidden" name="supersedes" value="${e(decision.id)}">` : ''}
    <label>Decision title<input name="title" maxlength="${decisionLimits.title}" value="${e(decision?.title ?? '')}" required></label>
    <label>Outcome<select name="outcome" required><option value="">Choose an outcome</option>${options(decisionOutcomes, decision?.outcome)}</select></label>
    ${reviewDigest ? `<input type="hidden" name="digest" value="${e(reviewDigest)}">` : ''}
    ${reply ? sourceNotes(reply) : ''}
    ${area('direction', 'Direction or option', decisionLimits.direction, decision?.direction)}
    ${area('rationale', 'Reason for deciding', decisionLimits.rationale, decision?.rationale)}
    <button class="${decision ? 'quiet' : 'action'}">${decision ? 'Save new version' : 'Record decision'}</button>
  </form>`;
}

function canvasQuestionLink(path, kind, postId) {
  return `${path}/conversation/question/${kind}/${e(postId)}`;
}

function canvasReplyPlanLink(path, postId) {
  return `${path}/conversation/plan/${e(postId)}`;
}

export { e, projectPath, layout, captionTrack, findingCaptureForm, formatPostTime, missionProgress, canvasQuestionLink, canvasReplyPlanLink };

function teamComparison(scope, selected) {
  const actions = scope.actions.filter(action => action !== 'plan');
  return actions.length ? `<label class="canvas-plan-focus">Mission comparison<select name="compareAction">
    <option value="">Let the Main Studio Agent choose both options</option>
    ${actions.map(action => `<option value="${e(action)}"${action === selected ? ' selected' : ''}>${e(actionLabels[action])} now or plan first</option>`).join('')}
  </select><small>When comparing an action with a plan, you can name the planner. End your focus with a sentence like “Ask the Editor to plan a silent viewing.” Use the full role name.</small></label>` : '';
}

function teamAdvice(back, { source, team }, selectedId) {
  const path = `${back}/missions/${e(team.missionId)}`;
  return `<details open class="canvas-advice"><summary>Team replies · ${team.replies.length}</summary>
    <p class="prose"><strong>Your question</strong><br>${e(team.question)}</p>
    <details><summary>Source post · ${e(source.author)}</summary>
      ${source.previousQuestion ? `<p class="muted prose">${e(source.previousQuestion)}</p>` : ''}
      <p class="prose">${e(source.body)}</p>
      ${source.excerpt ? '<p>Source post excerpt</p>' : ''}
    </details>
    <ol class="index">${team.replies.map(reply => `<li${reply.postId === selectedId ? ' aria-current="true"' : ''}>
      <a href="${path}#task-${e(reply.postId)}">${e(reply.author)}${reply.excerpt ? ' · Read full reply' : ''}</a>
      <p class="prose">${e(reply.body)}${reply.excerpt ? '…' : ''}</p></li>`).join('')}</ol>
    <a href="${path}">Open Canvas question</a></details>`;
}

export function canvasReplyPlanPage(project, source, scope, group, clients, review) {
  const back = projectPath(project.id);
  const path = canvasReplyPlanLink(back, source.postId);
  const form = review?.fields;
  const id = 'main-studio-agent';
  const lead = clients?.[id];
  const models = questionModels(lead ? { [id]: lead } : {}, back, review, e);
  const together = form?.teamPlan === 'yes';
  const single = adviceExcerpt(source.body, specialistMessageLimit);
  const selected = group?.team.replies.find(reply => reply.postId === source.postId);
  const original = back + '/missions/' + e(source.missionId) + '#task-' + e(source.postId);
  return layout('Plan from this reply', `<div class="hero"><a class="back" href="${back}#conversation">← Project conversation</a>
    <h1>Plan from this reply</h1></div><div class="detail-grid studio-grid">
    <section class="panel">${group ? teamAdvice(back, group, source.postId) : `<h2>${e(source.author)}’s reply</h2>
      ${source.previousQuestion ? `<p class="muted prose">${e(source.previousQuestion)}</p>` : ''}
      <p class="prose">${e(single.body)}</p>
      <a href="${original}">${single.excerpt ? 'Excerpt · Read full reply' : 'Open original handoff'}</a>`}
      ${selected && selected.body !== single.body ? `<details><summary>When using only ${e(source.author)}</summary>
        <p class="prose">${e(single.body)}</p>
        <a href="${original}">${single.excerpt ? 'Excerpt · Read full reply' : 'Open original handoff'}</a></details>` : ''}
    </section><section class="panel"><h2>Mission options</h2>
      ${scope ? `<form method="post" action="${path}">
        <input type="hidden" name="scopeId" value="${e(scope.id)}">
        <input type="hidden" name="requestId" value="${e(form?.requestId ?? randomUUID())}">
        ${group ? `<fieldset class="scope-actions"><legend>Advice to use</legend>
          <label><input type="radio" name="teamPlan" value="no"${!together ? ' checked' : ''}>Only ${e(source.author)}</label>
          <label><input type="radio" name="teamPlan" value="yes"${together ? ' checked' : ''}>Compare all ${group.team.replies.length} replies</label>
        </fieldset>` : ''}
        ${teamComparison(scope, form?.compareAction)}
        <label>Planning focus <span class="muted">optional</span><textarea name="focus" maxlength="${debriefQuestionLimit}" rows="3">${e(form?.focus ?? '')}</textarea></label>
        ${models.notice}
        <p>The Main Studio Agent${models.label(id)} will propose two options using assignments in the current scope. Your chosen mission starts as a separate draft.</p>
        <button class="action">${scope.mode === 'yolo' ? 'Request mission options' : 'Draft planning review'}</button>
      </form>` : `<a href="${back}/missions?agents=1#scope">Allow Plan for the Main Studio Agent in Missions</a>`}
    </section></div>`, 'studio');
}

export function canvasQuestionPage(project, source, scope, guideId, configured = true, clients, review) {
  const back = projectPath(project.id);
  const path = canvasQuestionLink(back, source.kind, source.postId);
  const guide = guideId && creativeGuides[guideId];
  const form = review?.fields;
  const models = questionModels(clients, back, review, e);
  const chosen = id => form?.['role-' + id] === 'yes';
  const gamePlan = guideId === 'game' && project.media === 'game' && source.canvasReference?.source !== 'Canvas note';
  const selected = role => guide ? guide.team.some(([id]) => id === role.id)
    : role.id === source.roleId || (source.playtest && role.id === 'gameplay-designer');
  const recipients = roles => roles.filter(role => !guide || !selected(role)).map(role => `<label><input type="checkbox" name="role-${e(role.id)}" value="yes"${(form ? chosen(role.id) : selected(role)) ? ' checked' : ''}>
    ${e(role.name)}${models.label(role.id)}</label>`).join('');
  const title = guide ? 'Plan with the team' : 'Ask specialists';
  const ready = scope && (!guide || configured);
  const team = guide && ready ? `<fieldset class="scope-actions guide-team"><legend>Suggested team</legend>
    ${guide.team.map(([id, task]) => `<label><input type="checkbox" form="guided-question" name="role-${id}" value="yes"${!form || chosen(id) ? ' checked' : ''}>
      <span><strong>${e(findSpecialist(id).name)}${models.label(id)}</strong><small>${task}</small></span></label>`).join('')}</fieldset>` : '';
  return layout(title, `<div class="hero${guide ? ' guide-hero' : ''}">${guide ? `<a class="back" href="${back}/canvas">← ${e(project.title)} · Canvas</a>` :
      `<a class="back" href="${back}#conversation">← Project conversation</a>`}
    <h1>${title}</h1>
    ${guide ? `<nav class="row" aria-label="Explore this brief">${Object.entries(creativeGuides).map(([id, item]) =>
      id === guideId ? `<strong aria-current="page">${item.name}</strong>` :
        `<a class="quiet" href="${path}?guide=${id}">${item.name}</a>`).join('')}</nav>
      <p>Switching resets the question and team. Your project format stays the same.</p>` : ''}
    </div><div class="detail-grid ${guide ? 'guided-plan' : 'studio-grid'}">
    <section class="panel">${guide ? '<h2>Your brief</h2>' : `<h2>Source post</h2><p><strong>${e(source.author)}</strong></p>`}
      ${source.previousQuestion ? `<p class="muted prose">${e(source.previousQuestion)}</p>` : ''}
      <p class="prose">${e(source.body)}</p>
      ${guide ? `${team}<h2>${guide.title}</h2><p>${guide.lesson}</p>
        <p>${guideId === 'audience' ? `<a href="${back}/marketing#campaign-brief">View campaign brief</a>` :
          guideId === 'interactive' ? `<a href="${back}/content/playable-film">Open playable films</a>` :
          guideId === 'film' ? `<a href="${back}/content/storyboards?brief=${e(source.postId)}">Storyboard this idea</a>` :
            project.media === 'game' ? `<a href="${back}/prototype/${e(source.postId)}">Build a prototype</a>` :
              '<a href="/studio/idea">Start a game project</a>'}</p>` : ''}
      ${playtestEvidence(source.playtest)}
      ${source.missionId ? `<a href="${back}/missions/${e(source.missionId)}#task-${e(source.postId)}">Open original handoff</a>` : ''}
    </section><section class="panel"><h2>Question for the team</h2>
      ${guide && !ready ? `<p class="prose">${e(guide.question)}</p>
        ${guide.team.map(([id, task]) => `<p><strong>${e(findSpecialist(id).name)}</strong> · ${task}</p>`).join('')}` : ''}
      ${ready ? `<form method="post" action="${path}"${guide ? ' id="guided-question"' : ''}>
        <input type="hidden" name="scopeId" value="${e(scope.id)}">
        <input type="hidden" name="requestId" value="${e(form?.requestId ?? randomUUID())}">
        ${area('question', 'Your question', specialistMessageLimit, form?.question ?? guide?.question ?? (source.playtest ?
          'Which choice or stopping point deserves attention? Recommend one change and a way to test it without making the game easier.' : ''))}
        ${guide ? `<input type="hidden" name="guide" value="${e(guideId)}">` : ''}
        ${guide ? `<details${form ? ' open' : ''}><summary>Invite other specialists</summary>` : ''}
        <fieldset class="scope-actions"><legend>Project leadership</legend>${recipients(studioLeadership)}</fieldset>
        <div class="canvas-roles">${specialistTeams.map(team => `<details${[team.lead, ...team.specialists].some(role => form ? chosen(role.id) : !guide && selected(role)) ? ' open' : ''}>
          <summary>${e(team.name)}</summary><div class="scope-actions">${recipients([team.lead, ...team.specialists])}</div></details>`).join('')}</div>
        ${guide ? `</details>
          <fieldset class="scope-actions"><legend>How the team works</legend>
            <label><input type="checkbox" name="delegate" value="${guideId}"${(form ? form.delegate === guideId : guideId === 'audience') ? ' checked' : ''}>Let the ${e(findSpecialist(guide.lead).name)} assign the work${models.label(guide.lead)}</label>
            <small>This adds the lead automatically. Choose up to ${guidedCrewLimit} other specialists. Each gets an assignment in the order shown. After the first, each also sees up to ${specialistMessageLimit.toLocaleString('en-US')} characters of the previous reply. Leave unchecked for independent replies.</small>
          </fieldset>` : ''}
        ${canPlanCanvasReply(scope) ? `<fieldset class="scope-actions"><legend>After the team replies</legend>
          <label><input type="checkbox" name="teamPlan" value="yes"${(form ? form.teamPlan === 'yes' : guide) ? ' checked' : ''}>Ask the Main Studio Agent to compare replies${models.label('main-studio-agent')}</label>
          <small>Choose 2 to ${maxMissionTasks - 1} people${guide ? ' for independent replies or 2 to ' + guidedCrewLimit + ' with a lead' : ''}. Once everyone replies, the agent weighs their advice and proposes two missions. You choose which to draft.</small>
        </fieldset><label class="canvas-plan-focus">Planning focus for the Main Studio Agent (optional)
          <textarea name="focus" rows="3" maxlength="${debriefQuestionLimit}" placeholder="Compare a quick playtest with a deeper change to the scene.">${e(form?.focus ?? guide?.focus)}</textarea>
        </label>${guideId === 'audience' ? '<p class="muted">Keep both suggested specialists and the planning focus to get two editable campaign ideas. Let the agent choose both options. Nothing is posted.</p>' :
          guideId === 'interactive' ? '<p class="muted">Keep the suggested focus and let the agent choose both options to get an editable opening with two paths. You choose the footage.</p>' :
          guideId === 'film' || gamePlan ? `<p class="muted">Keep the suggested specialists and focus. Let the agent propose both options, then choose and run one plan to get ${guideId === 'film' ? 'two editable shots. You choose the footage.' : 'a first move to try. You can edit it before building.'}</p>` : ''}${teamComparison(scope, form?.compareAction)}` : `<p><a href="${back}/missions?agents=1#scope">Allow Plan for the Main Studio Agent</a> to compare replies and propose two missions.</p>`}
        ${models.notice}
        <p>${scope.mode === 'yolo' ? 'Scoped YOLO starts the selected replies. Replies appear in the shared project conversation.'
          : 'Review and approve the question before the selected specialists reply in the shared project conversation.'}</p>
        <button class="action">${scope.mode === 'yolo' ? 'Send Canvas question' : 'Draft Canvas question'}</button>
      </form>` : `${guide && !configured ? '<p>Start the local text model on your Studio host to get specialist replies. You can still plan the scene yourself.</p>' : ''}
        ${!scope ? `<a href="${back}/missions?agents=1#scope">Allow Plan for Local specialist conversations in Missions</a>` : ''}`}
    </section></div>`, 'studio');
}

export function projectDecisionsPage({ project, page, hasOlder, decisions, reply, review, shot }) {
  if (shot) return shotDecision(project, shot);
  if (review) return reviewDecision(project, review);
  if (reply) return replyDecision(project, reply);
  const back = projectPath(project.id);
  const path = back + '/decisions';
  return layout('Project decisions', `<div class="hero"><a class="back" href="${back}#canvas">← ${e(project.title)}</a>
    <h1>Project decisions</h1><p>Studio includes up to ${decisionLimits.context} recent current decisions in new lead reviews and local specialist work.</p>
    <a href="${back}/bible">Story bible</a></div>
    <div class="detail-grid studio-grid"><section class="panel"><h2>Decision history</h2>
      ${decisions.length ? `<ol class="index">${decisions.map(item => `<li class="review" id="decision-${e(item.id)}">
        ${decisionEntry(item)}${decisionOrigin(back, item.origin)}<p class="muted">${utcTime(item.created_at)} · ${item.replaced_by ? 'Superseded' : 'Current'}${item.prior_title ? ` · Revises ${e(item.prior_title)}` : ''}</p>
        ${!item.replaced_by && item.outcome === 'accepted' ? `<p><a href="${back}/content/sounds/design?decision=${e(item.id)}">Design sound for this decision</a> · <a href="${back}/bible?decision=${e(item.id)}#choose">Add to story bible</a></p>` : ''}
        ${pairOfCues(item) ? `<p><a href="${back}/team/${panelArtist}?panel=${e(item.id)}#board-question">Ask for Film and Play panels</a></p>` : ''}
        ${item.replaced_by ? '' : `<details><summary>Revise ${e(item.title)}</summary>${decisionForm(path, item)}</details>`}</li>`).join('')}</ol>` : '<p>Record the first decision for this project.</p>'}
      ${page > 1 || hasOlder ? `<nav class="row" aria-label="Decision history pages">
        ${page > 1 ? `<a href="${path}?page=${page - 1}">Newer decisions</a>` : ''}
        ${hasOlder ? `<a href="${path}?page=${page + 1}">Older decisions</a>` : ''}</nav>` : ''}
    </section><section class="panel" id="new-decision"><h2>Record a decision</h2>${decisionForm(path)}</section></div>`, 'studio');
}

function workingHistoryPanel(path, history) {
  if (!history.length) return '';
  const link = (id, label) => `<a href="${path}/canvas?revision=${e(id)}">${e(label)}</a>`;
  return `<details class="review" id="working-history"><summary>Recent working versions</summary>
    <p class="muted">Private Canvas choices across your devices. Public releases and engine files stay unchanged.</p>
    <ol>${history.map(change => `<li><time datetime="${e(change.created_at)}">${e(formatPostTime.format(new Date(change.created_at)))}</time>
      · ${({ keep: 'Kept', restore: 'Restored', follow: 'Followed latest' })[change.action]}
      ${link(change.revision_id, change.label)}${change.from_id !== change.revision_id ? ' · Previously ' + link(change.from_id, change.from_label) : ''}</li>`).join('')}</ol>
    </details>`;
}

export function filmBriefLinks(path, post, attrs = '') {
  if (post.kind !== 'brief' || post.note_revision) return '';
  return `<a ${attrs} href="${path}/content/storyboards?brief=${e(post.id)}">Storyboard this brief</a>
    <a ${attrs} href="${path}/content#new-cut">Start a cut</a>`;
}

function projectCanvas(path, conversation, missions, revision, { workingHistory, pinned, leadReviewConfigured, roundtableConfigured, reviewModels, modelTrialConfigured, toolSuggestionScopeId, productionScopeId, gameProject, filmProject, voice,
  canConveneGodotWeb, canConveneBrowserPlaytest, canConveneBrowserRepair, canConveneDesktopStartup, canConveneGodotDesktop, canConveneAndroid,
  roundtableCuts, releaseRoundtable, hasFilmScreeningDraft }) {
  const { recent, page, hasOlder } = conversation;
  return `<section id="canvas"><h2>Canvas</h2><div class="detail-grid studio-grid">
    <section class="panel" aria-labelledby="conversation"><h3 id="conversation">Project conversation</h3>
      ${conversation.team?.panel ?? ''}
      ${conversation.rehearsal ?? ''}
      ${conversation.guestReview?.panel ?? ''}
      ${conversation.releaseStep ?? ''}
      <p class="canvas-team"><a href="${path}/team">Open the studio team directory</a></p>
      <p><a href="${path}/decisions">Project decisions</a> · <a href="${path}/bible">Story bible</a></p>
      ${gameProject ? `<p><a href="${path}/game-design">Game Design Document</a></p>` : ''}
      <details class="review"><summary>Project roundtable participants</summary>
        <ul><li>You</li>${roundtableTeam.map(role => `<li>${e(role.name)}</li>`).join('')}</ul>
        ${roundtableConfigured ? '' : `<p><a href="${path}/missions?agents=1#scope">Set roundtable permissions</a></p>`}
      </details>
      ${page > 1 || hasOlder ? `<nav class="row" aria-label="Conversation pages">
        ${hasOlder ? `<a href="${path}?chat=${page + 1}#conversation">Older posts</a>` : ''}
        ${page > 1 ? `<a href="${path}?chat=${page - 1}#conversation">Newer posts</a>` : ''}</nav>` : ''}
      ${recent.length ? `<ol class="conversation-posts" tabindex="0" aria-label="Conversation history">${recent.map(post => {
        const handoff = post.kind === 'handoff';
        return `<li id="${e(post.kind)}-${e(post.id)}"><header class="row">
          <strong>${e(post.author)}</strong><time datetime="${e(post.created_at)}">${e(formatPostTime.format(new Date(post.created_at)))}</time></header>
          ${replyService(post,e)}
          ${post.role_id ? `<a href="${path}/team/${e(post.role_id)}#message-${e(post.message_id)}">Shared specialist reply</a>`
            : handoff ? `<a href="${path}/missions/${e(post.mission_id)}#task-${e(post.id)}">Mission handoff · ${e(post.mission_title)}</a>` : ''}
          ${post.canvas_recipients ? `<p class="muted">Asked ${e(JSON.parse(post.canvas_recipients).join(', '))}</p>` : ''}
          ${post.canvas_question_mission ? `<a href="${path}/missions/${e(post.canvas_question_mission)}">Open Canvas question</a>` : ''}
          ${questionContext(path, post)}
          ${post.note_revision ? `<a href="${path}/canvas?note=${e(post.id)}">Reopen ${e(post.note_label)}${post.note_ms === null ? '' : ' at ' + (post.note_ms / 1000).toFixed(3) + ' s'}</a>` : ''}
          ${post.film_note ? `<a href="${outcomeUrl(path, post.note_revision, post.id)}">Review outcome</a>` : ''}
          ${planningEvidence(path, post)}
          ${releaseHandoff(path, post)}
          <p class="prose">${e(post.note_revision ? post.body.slice(post.body.indexOf('\n') + 1) : post.body)}</p>
          ${post.kind === 'question' ? '' : `<a class="quiet" href="${canvasQuestionLink(path, post.kind, post.id)}">${handoff ? 'Ask about this reply' : 'Ask specialists about this brief'}</a>`}
          ${handoff && !post.lead_proposal ? `<a class="quiet" href="${canvasReplyPlanLink(path, post.id)}">Plan from this reply</a>` : ''}
          ${post.lead_proposal ? `<details><summary>Compare mission options</summary>
            ${post.handoff_hold ? `<p class="notice">${e(post.handoff_hold)}</p>` : ''}
            ${proposalCard(JSON.parse(post.lead_proposal), `${path}/missions`, post.mission_id, post.id, post.proposal_missions, false, post.canvas_option, post.comparison_id,
              post.canvas_reference && JSON.parse(post.canvas_reference), post.can_rehearse_option)}
          </details>` : ''}
          ${post.kind !== 'brief' ? '' : `<div class="row"><a href="${path}/missions?brief=${e(post.id)}#new-mission">Draft a mission from this brief</a>
            ${post.automatic_tool_search_mission ? `<a href="${path}/missions/${e(post.automatic_tool_search_mission)}">Open automatic tool search plan</a>` : ''}
            ${gameProject && !post.note_revision ? `<a href="${path}/prototype/${e(post.id)}">Build prototype</a>` : ''}
            ${filmProject ? filmBriefLinks(path, post) : ''}
            ${post.canRecut ? `<a href="${path}/content?note=${e(post.id)}">Revise this moment</a>` : ''}
            ${gameProject && post.canRevise ? `<a href="${path}/prototype/${e(post.id)}">Revise this game</a>` : ''}
            ${modelTrialConfigured ? `<a href="${path}/missions/model-trial?brief=${e(post.id)}">Compare local models</a>` : ''}
            ${toolSuggestionScopeId ? `<form method="post" action="${path}/tools/suggest">
              <input type="hidden" name="briefId" value="${e(post.id)}">
              <input type="hidden" name="scopeId" value="${e(toolSuggestionScopeId)}">
              <input type="hidden" name="toolRequestId" value="${randomUUID()}">
              <button class="quiet">Suggest tool searches</button></form>` : ''}
            ${leadReviewConfigured ? `<form method="post" action="${path}/missions/lead-review" class="row">
              <input type="hidden" name="briefId" value="${e(post.id)}">
              ${reviewModels?`<input type="hidden" name="expectedScopeId" value="${e(reviewModels.scopeId)}">${projectLeadModels(reviewModels,roundtableConfigured,path,e)}`:''}
              ${roundtableConfigured ? '<button class="quiet" name="group" value="roundtable">Convene project roundtable</button>' : ''}
              <button class="quiet">Ask studio leads</button></form>` : ''}
            </div>`}
          ${post.kind === 'brief' && productionScopeId ? `<details><summary>Production roundtable</summary>
            <p class="muted">The leads propose options and start one recommended mission under Scoped YOLO. It uses your configured build or test commands. Any release still needs review.</p>
            <form method="post" action="${path}/missions/lead-review">
              <input type="hidden" name="briefId" value="${e(post.id)}">
              <input type="hidden" name="expectedScopeId" value="${e(productionScopeId)}">
              <input type="hidden" name="requestId" value="${randomUUID()}">
              ${canConveneGodotWeb ? '<label>Godot Web preset<input name="godotPreset" value="Web" maxlength="100"></label>' : ''}
              ${canConveneBrowserPlaytest ? `<details><summary>Playtest the browser build</summary>
                <p class="muted">Add steps to run against the finished Vite or Godot Web export. Studio saves the outcome and a private revision. Leave the steps empty to start a build without a playtest.</p>
                ${browserQaStepFields({ optional: true })}
                ${canConveneBrowserRepair ? `<details><summary>Try a staged repair on failure</summary>
                  <p class="muted">Choose one project source file. A failed playtest can start the staged repair and replay your exact steps.</p>
                  <label>Repair source file<input name="repairFile" maxlength="300" placeholder="src/game.js"></label>
                  <label>Attempt limit<select name="attempts">${options(repairAttempts, '2')}</select></label>
                  <label>Time to start another attempt<select name="minutes">${options(repairMinutes, '15')}</select></label>
                </details>` : ''}</details>` : ''}
              ${canConveneDesktopStartup ? `<details><summary>Check the desktop build</summary>
                <p class="muted">Enter a startup log line to check the packaged player on its build host. Use one test type per roundtable.</p>
                <label>Expected desktop startup line<input name="startupLog" maxlength="${desktopStartupMarkerLimit}"></label>
                ${canConveneGodotDesktop ? '<label>Godot desktop preset<input name="godotDesktopPreset" maxlength="100" placeholder="Default for this host"></label>' : ''}
              </details>` : ''}
              ${canConveneAndroid ? `<details><summary>Check the Android build</summary>
                <p class="muted">Run the verified debug APK on the configured emulator. Use one test type per roundtable.</p>
                <label>Godot Android preset<input name="godotAndroidPreset" maxlength="100" placeholder="Android"></label>
                <label>Expected Android startup line<input name="androidLog" maxlength="${packageCheckLogLimit}"></label>
              </details>` : ''}
              ${roundtableCuts.length ? `<details><summary>Render a saved cut</summary>
                <label>Content Studio cut<select name="filmCutId"><option value="">Choose a cut</option>
                  ${roundtableCuts.map(cut => `<option value="${e(cut.id)}">${e(cut.title)}</option>`).join('')}
                </select></label>
              </details>` : ''}
              <button class="quiet" name="group" value="production-roundtable">Convene and run the recommendation</button>
            </form></details>` : ''}
          ${post.kind === 'brief' && releaseRoundtable ? `<details><summary>Release candidate roundtable</summary>
            <form method="post" action="${path}/missions/lead-review">
              <input type="hidden" name="briefId" value="${e(post.id)}">
              <input type="hidden" name="expectedScopeId" value="${e(releaseRoundtable.scopeId)}">
              <input type="hidden" name="requestId" value="${randomUUID()}">
              <fieldset class="scope-actions"><legend>Mapped workers</legend>
                ${releaseRoundtable.workers.map(worker => `<label><input type="checkbox" name="target-${e(worker.id)}" value="yes"> ${e(worker.name)}</label>`).join('')}
              </fieldset>
              <label>Expected desktop startup line <span class="muted">Optional</span><input name="startupLog" maxlength="${desktopStartupMarkerLimit}"></label>
              <p>The leads review one candidate using the selected workers and their shared source. ${releaseRoundtable.mode === 'yolo'
                ? 'Scoped YOLO starts the recommendation after the review.' : 'Choose and approve an option after the review.'}</p>
              <button class="quiet" name="group" value="release-candidate-roundtable">${releaseRoundtable.mode === 'yolo'
                ? 'Convene and run the release candidate' : 'Draft release candidate roundtable'}</button>
            </form></details>` : ''}</li>`;
      }).join('')}</ol>` : '<p class="muted">Post a brief to give the project a starting point.</p>'}
      <form method="post" action="${path}/conversation" class="conversation-composer">
        <input type="hidden" name="id" value="${randomUUID()}">
        ${area('brief', 'Brief or direction', briefLimit)}
        ${voice ? voiceDraft('brief') : ''}
        <button class="action">Post to project</button></form>
      ${leadReviewConfigured ? '' : `<p><a href="${path}/missions?agents=1#scope">Configure studio lead review</a></p>`}
    </section>
    <aside class="canvas-side" aria-label="Project work">
      <section class="panel" id="working-version"><h3>${pinned ? 'Working version' : 'Latest revision'}</h3>
        ${revision ? `<p><strong>${e(revision.label)}</strong> · ${e(revisionStatus(revision))}</p>
          ${automaticCouncilLink(path, revision.automaticCouncil)}
          ${revision.hasWebBuild ? `<p><a href="${path}/revisions/${e(revision.id)}/play">${pinned ? 'Play working version' : 'Play latest web build'}</a></p>` : ''}
          ${revision.hasPreview ? `<p><a href="${path}/revisions/${e(revision.id)}/preview">Watch private preview</a></p>` : ''}
          ${revision.url ? `<p><a rel="noreferrer" target="_blank" href="${e(revision.url)}">${pinned ? 'Open working version' : 'Open latest revision'} ↗</a></p>` : ''}` : '<p class="muted">Add a build, cut or deliverable for review.</p>'}
        ${workingHistoryPanel(path, workingHistory)}
        <p><a href="#revisions">Manage revisions</a></p>
        ${hasFilmScreeningDraft ? `<p><a href="${path}/content/playable-film#screen-saved-film">Screen saved film</a></p>` : ''}</section>
      <section class="panel"><h3>Missions</h3>
        ${missions.length ? `<ul class="canvas-missions">${missions.slice(0, 5).map(mission => `<li>
          <a href="${path}/missions/${e(mission.id)}">${e(mission.title)}</a>
          <p class="muted">${e(missionProgress(mission))}</p></li>`).join('')}</ul>` : '<p class="muted">There are no missions yet.</p>'}
        <p><a href="${path}/missions">Open mission queue</a></p></section>
    </aside></div></section>`;
}

function audienceFeedbackRow(base, item) {
  const id = e(item.id);
  const timed = item.position_ms != null;
  const time = timed ? (item.position_ms / 1000).toFixed(3) + ' s' : '';
  const observed = [item.note, item.steps && `Steps or location:\n${item.steps}`].filter(Boolean).join('\n\n');
  return `<li class="feedback-row" id="feedback-${id}">
    <span class="type">${e(item.label)} · ${e(feedbackKinds[item.kind])}${timed ? ' · ' + time : ''}</span>
    <div class="review"><p class="prose">${e(item.note)}</p>
      ${item.previous_report ? `<p>Repeat report · <a href="${base}#feedback-${e(item.previous_report)}">Earlier feedback</a></p>` : ''}
      ${item.answered_at ? `<p class="notice">Reporter on ${e(item.answered_revision)} · ${item.repeat_report
        ? `<a href="${base}#feedback-${e(item.repeat_report)}">Still happens</a>` : feedbackResults.fixed}</p>` : ''}
      ${item.steps ? `<div><h3>Steps or location</h3><p class="prose">${e(item.steps)}</p></div>` : ''}
      ${item.expected ? `<div><h3>Audience expectation</h3><p class="prose">${e(item.expected)}</p></div>` : ''}
      ${item.followed ? `<p><a href="${base}/feedback/${id}/updates">Open private feedback thread</a></p>` : ''}
      ${item.finding_id ? `<a href="${base}/workbench/${e(item.finding_id)}">Open Workbench finding</a>` :
        `<details><summary>${timed ? 'Review this moment' : 'Save as Workbench finding'}</summary><form class="review" method="post" action="${base}/feedback/${id}/finding">
          ${timed ? `<label>Finding title<input name="title" value="Film review at ${time}" maxlength="${findingLimits.title}" required></label>` : input('title', 'Finding title', findingLimits.title)}
          ${observed.length > findingLimits.observed ? '<p class="muted">The original is longer than this summary. Edit the summary to keep the details needed for a retest.</p>' : ''}
          ${area('observed', 'Reported behavior', findingLimits.observed, observed.slice(0, findingLimits.observed))}
          ${area('expected', 'Expected result', findingLimits.expected, item.expected || (timed ? 'Check the moment against the original and a revised cut.' : ''))}
          <button class="action">Save finding</button></form></details>`}
    </div></li>`;
}

export function releaseHistoryPage({ project, currentId, lastRestoreId, releases, restorations, number, hasNext }) {
  const projectUrl = projectPath(project.id);
  const path = `${projectUrl}/release-history`;
  return layout('Release history', `<div class="hero"><a class="back" href="${projectUrl}">← ${e(project.title)}</a>
    <h1>Release history</h1><p>Restore a prior Discover listing with its original links, destinations and feedback.</p>
    ${currentId ? '' : '<p>Publish a current release to restore a previous one.</p>'}</div>
    <section class="stack" aria-label="Published releases">
      ${releases.map(item => {
        const current = item.id === currentId;
        const unavailable = item.targets.some(target => target.held || target.withdrawn_at);
        const status = item.withdrawn_at ? 'Withdrawn' : item.held ? 'On moderation hold' : unavailable ? 'Destination unavailable' : '';
        return `<article class="revision panel" id="release-${e(item.id)}">
          <header><h2>${e(item.label)}</h2>${current ? '<span class="type">Current in Discover</span>' : ''}</header>
          <p>Published ${utcTime(item.created_at)}${status ? ` · ${status}` : ''}</p>
          ${item.targets.length ? `<ul>${item.targets.map(target => `<li>${e(target.label)}${target.withdrawn_at ? ' · Withdrawn' : target.held ? ' · On moderation hold' : ''}</li>`).join('')}</ul>` : ''}
          ${currentId && !item.withdrawn_at && !item.held ? `<a href="${releasePath(item.id)}">View original release ↗</a>` : ''}
          ${currentId && !current && !status ? `<details><summary>Restore ${e(item.label)}</summary>
            <form method="post" action="${path}">
              <input type="hidden" name="releaseId" value="${e(item.id)}">
              <input type="hidden" name="expectedReleaseId" value="${e(currentId)}">
              <input type="hidden" name="expectedRestoreId" value="${e(lastRestoreId)}">
              <label>Restoration reason<textarea name="reason" rows="3" maxlength="1000" required></textarea></label>
              <button class="action">Restore this release</button>
            </form></details>` : ''}
        </article>`;
      }).join('') || '<p>No published releases on this page.</p>'}
      ${number > 1 || hasNext ? `<nav class="row" aria-label="Release history pages">
        ${number > 1 ? `<a href="${path}?page=${number - 1}">Previous</a>` : ''}
        <span>Page ${number}</span>${hasNext ? `<a href="${path}?page=${number + 1}">Next</a>` : ''}</nav>` : ''}
    </section>
    ${restorations.length ? `<section class="panel"><h2>Recent restorations</h2><ul class="index">
      ${restorations.map(item => `<li><strong>${e(item.to_label)}</strong> restored from ${e(item.from_label)} · ${utcTime(item.created_at)}
        <p>${e(item.reason)}</p></li>`).join('')}</ul></section>` : ''}`, 'studio');
}

export function projectPage({ project, idea, productionOrigin, productionPlan, workingTitle, creatorProfileId, revisions, workingHistory = [], listing, feedback, listedTargets, lastRestoreId }, missions, conversation,
  { canImportPreview, canImportWeb, canUploadWeb, canImportAndroidApk, canImportAndroidBundle, canCheckApple, canCheckIPA, canCheckPlay, canCheckPlayTesting, godotBuilds = [], selectedNativeBuild, browserBuilds = [], selectedBrowserBuild,
    editorTests = [], selectedEditorTest, portableResults = [], selectedPortableResult, npcCards = [], publicDialogueConfigured, libraryAssets = [], referenceUses = [], filmRenders = [], leadReviewConfigured, roundtableConfigured, reviewModels,
    modelTrialConfigured, toolSuggestionScopeId, gameplayConfigured, desktopStartupPlatform, canRunDesktopStartup, androidStartupConfigured, voice,
    androidBundleStartupAvailable, canRunAndroidStartup,
    productionScopeId, releaseRoundtable, canConveneGodotWeb, canConveneBrowserPlaytest,
    canConveneBrowserRepair, canConveneDesktopStartup, canConveneGodotDesktop, canConveneAndroid, roundtableCuts = [], networkStartupWorkers,
    hasFilmScreeningDraft, homeArt, activity, pieceSaves, dispatch, play, watch } = {}) {
  const path = projectPath(project.id);
  const completed = missions.filter(mission => mission.tasks > 0 && mission.tasks === mission.completed);
  const availableRenders = filmRenders.filter(render => !render.revision_id);
  const pinned = workingHistory.length > 0 && workingHistory[0].action !== 'follow';
  const workingRevision = pinned ? revisions.find(item => item.id === workingHistory[0].revision_id) : revisions[0];
  const nativeSelected = godotBuilds.some(build => build.id === selectedNativeBuild);
  const portableSelected = portableResults.find(run => run.id === selectedPortableResult);
  const testedReport = portableSelected?.evidence.testedEditor?.id;
  const destination = portableSelected?.evidence.godotAndroid?.bundle ? 'store' : nativeSelected || portableSelected?.evidence.artifacts.length ? 'download'
    : project.media === 'film' && !browserBuilds.some(build => build.id === selectedBrowserBuild) ? 'watch' : 'browser';
  const choices = revisions.filter(item => item.decision === 'accepted' && !item.held).flatMap(item => {
    const target = releaseTarget({ evidence: item.buildEvidence, destination: item.destination, url: item.url });
    return target ? [{ id: item.id, revision: item.label, ...target }] : [];
  });
  const downloads = { choices, selected: listedTargets, releaseId: listing?.release_id, lastRestoreId };
  return layout(project.title, `
    ${projectEntrance({ project, media:mediaTypes[project.media], path, idea, productionOrigin, productionPlan, workingTitle, conversation,
      workingRevision, pinned, homeArt, activity, pieceSaves, dispatch, play, watch, listing, restore:lastRestoreId,
      creator:'/studio'+creatorPath(creatorProfileId), history:revisions.some(item=>item.published),
      release:listing&&releasePath(listing.release_id) },e)}
    ${projectCanvas(path, conversation, missions, workingRevision, { workingHistory, pinned, leadReviewConfigured, roundtableConfigured, reviewModels, modelTrialConfigured, toolSuggestionScopeId, productionScopeId,
      gameProject: project.media === 'game', filmProject: project.media === 'film', voice,
      canConveneGodotWeb, canConveneBrowserPlaytest, canConveneBrowserRepair, canConveneDesktopStartup, canConveneGodotDesktop, canConveneAndroid,
      roundtableCuts, releaseRoundtable, hasFilmScreeningDraft })}
    <section class="panel project-assets" id="project-assets"><h2>Project assets</h2>
      ${libraryAssets.some(item=>item.kind==='video')?`<a href="${path}/content/footage">Find a video and its cuts →</a>`:''}
      ${libraryAssets.length ? `<ul class="index">${libraryAssets.map(item => `<li class="device-row"><div>
        <a href="${assetPath(item.id)}#version-${e(item.version_id)}">${e(item.title)}</a>
        <p class="muted">${e(item.label)} · ${e(item.filename)}</p>
        ${item.kind==='video'?`<a href="${path}/content/recordings?source=${e(item.version_id)}">Edit recording</a>
          <a href="${path}/content/frame-notes/${e(item.version_id)}">Frame notes</a>`:''}
        ${['video','image'].includes(item.kind)&&/\.(?:png|jpe?g|mp4|webm)$/iu.test(item.filename)?
          `<a href="${path}/content/frames?source=${e(item.version_id)}">Panels and sprites</a>`:''}
        ${item.kind==='video'&&/\.mp4$/iu.test(item.filename)&&item.size<=96*1024*1024?
          `<a href="${path}/content/details/titles?clip=${e(item.version_id)}">Titles and captions</a>`:''}
        ${stageUse(path,item.filename,item.version_id,null,item.size,item.tool)}
        ${referenceUseLinks(path,referenceUses,item.version_id)}</div>
        <form method="post" action="${path}/assets"><input type="hidden" name="versionId" value="${e(item.version_id)}">
          <button class="quiet" aria-label="Unpin ${e(item.title)} ${e(item.label)}">Unpin</button></form></li>`).join('')}</ul>` : ''}
      <a href="/studio/library">Browse Library</a>
      <a href="${path}/content/moves">Camera moves</a>
      <a href="${path}/content/references">Shot references</a>
      <a href="${path}/content/recordings">Edit recordings</a>
      <a href="${path}/cels">Cel Studio</a>
      <a href="${path}/multiplane">Multiplane Studio</a>
      <a href="${path}/content/frames">Panels and sprites</a>
      <a href="${path}/content/tripo">Generate a 3D model</a>
      <a href="${path}/content/frames/animate">Light table</a>
    </section>
    <div class="detail-grid studio-grid" id="revisions"><section><div class="row"><h2>Revisions</h2>
      ${revisions.length >= 2 ? `<a class="quiet" href="${path}/comparisons">Compare revisions</a>` : ''}</div>
      ${revisions.length ? revisions.map(revision => revisionCard(revision, path, gameplayConfigured && (project.media === 'game' || revision.hasWebBuild),
        desktopStartupPlatform, canRunDesktopStartup, downloads, networkStartupWorkers?.get(revision.id),
        { configured: androidStartupConfigured, bundleConfigured: androidBundleStartupAvailable, allowed: canRunAndroidStartup,
          canCheckPlayTesting }, publicDialogueConfigured)).join('')
        : '<p class="empty">This project has no revisions yet.</p>'}
    </section><section class="panel"><h2>Add a revision</h2>
      ${canUploadWeb ? `<details><summary>Upload a browser build</summary>
        <form method="post" action="${path}/web-import" enctype="multipart/form-data">
          ${input('label', 'Revision label', 80)}
          <label>Browser export<input type="file" name="build" accept=".html,.zip" required></label>
          <p class="muted">Choose a self-contained HTML file or a ZIP with index.html at the top of its export folder. Use relative links to bundled assets.</p>
          ${area('notes', 'Revision notes', 2400)}
          <button class="action">Upload to review queue</button>
        </form></details>` : ''}
      <form method="post" action="${path}/revisions">${input('label', 'Revision label', 80)}
      <label>Destination type<select name="destination">${options(destinations, destination)}</select></label>
      <label>Destination URL<input name="url" type="url" maxlength="2048"></label>${area('notes', 'Revision notes', 2400)}
      ${canImportAndroidApk ? `<details><summary>Attach a signed Android release APK</summary>
        <label>APK file<input name="androidApkFile" maxlength="1024" placeholder="release/game.apk"></label>
        <label>Godot release receipt<input name="androidApkReceiptFile" maxlength="1024" placeholder="release/godot-android-release.json"></label>
        <label>Expected APK application ID<input name="apkApplicationId" maxlength="200" placeholder="com.example.game" autocapitalize="off" spellcheck="false"></label>
        <label>APK signing certificate SHA-256<input name="apkSigningCertificate" maxlength="95" autocapitalize="off" spellcheck="false"></label>
        <p>Choose Download and leave the destination URL empty. Enter the APK file or its Godot receipt, with the expected signing certificate. A receipt supplies the APK filename and application ID.</p>
        <label>Steam OBB files <span class="muted">Optional</span><textarea name="apkSteamObbFiles" maxlength="4096" rows="2"></textarea></label>
        <p class="muted">Enter one relative OBB path per line. SteamPipe keeps them with this revision’s APK. Discover serves the APK directly.</p>
      </details>` : ''}
      ${canImportAndroidBundle ? `<details><summary>Attach a signed Android App Bundle</summary>
        <label>AAB file<input name="androidBundleFile" maxlength="1024" placeholder="release/game.aab"></label>
        <label>Godot App Bundle receipt<input name="androidBundleReceiptFile" maxlength="1024" placeholder="release/godot-android-bundle.json"></label>
        <label>Expected Android package name<input name="androidApplicationId" maxlength="200" placeholder="com.example.game"></label>
        <label>Upload certificate SHA-256<input name="androidUploadCertificate" maxlength="95" autocapitalize="off" spellcheck="false"></label>
        <p>Choose View storefront. Enter the AAB file or its Godot receipt, with the expected upload certificate. A receipt supplies the bundle filename and package name. You can add the storefront URL later.</p>
      </details>` : ''}
      ${canCheckApple ? `<details><summary>Verify an iOS build in App Store Connect</summary>
        <label>Apple release channel<select name="iosChannel"><option value="">Choose a channel</option>${options(iosChannels)}</select></label>
        <label>iOS bundle ID<input name="iosBundleId" maxlength="200" placeholder="com.example.game" autocapitalize="off" spellcheck="false"></label>
        <label>iOS version<input name="iosVersion" maxlength="40" placeholder="1.0.0"></label>
        <label>iOS build number<input name="iosBuildNumber" maxlength="40" placeholder="42"></label>
        ${canCheckIPA ? `<label>Signed IPA file <span class="muted">optional</span><input name="iosIPAFile" maxlength="1024" aria-describedby="ios-ipa-help" spellcheck="false"></label>
          <p id="ios-ipa-help">Use a path in the configured IPA folder to match its SHA-256 to the completed Apple upload.</p>` : ''}
        <p>Choose View storefront. Use the exact version and build number shown in App Store Connect. Add the public TestFlight or App Store URL now or after reviewing the build.</p>
      </details>` : ''}
      ${canImportPreview ? `<details><summary>Attach a private video preview</summary>
        <label>Preview file<input name="previewFile" maxlength="2048" aria-describedby="preview-file-help"></label>
        <p id="preview-file-help">Enter an MP4 or WebM path relative to the host preview source folder. You can add a release URL later.</p>
      </details>` : ''}
      ${availableRenders.length ? `<label>Finished video render<select name="filmRenderId">
        <option value="">Choose a render</option>${options(Object.fromEntries(availableRenders.map(render => [render.id,
          `${render.title} · ${cutFormats[render.format] ?? promoFormats[render.format]} · ${formatPostTime.format(render.created_at)}`])))}</select></label>
        <fieldset class="scope-actions"><legend>Optional video hosting</legend>
          <label><input type="checkbox" name="hostVideo" value="yes"> Host this finished video on Discover after acceptance and publication</label>
        </fieldset>
        <p class="muted">For hosted video, choose Watch and leave the destination URL empty.</p>` : ''}
      ${browserBuilds.length ? `<label>Completed browser build<select name="browserBuildId">
        <option value="">Choose a build</option>${options(Object.fromEntries(browserBuilds.map(build => [build.id,
          `${build.title} · ${build.model ?? `${build.engine ?? (build.tool === 'godot' ? 'Godot' : 'Vite')} ${build.version}`} · ${formatPostTime.format(build.created_at)}`])), selectedBrowserBuild)}</select></label>
        <p class="muted">Choose Play in browser and leave Destination URL empty.</p>` : ''}
      ${canImportWeb ? `<details><summary>Attach a playable web build</summary>
        <label>Web build folder<input name="webBuildFolder" maxlength="1024" aria-describedby="web-build-help"></label>
        <p id="web-build-help">Use the folder path relative to the configured source directory. Choose Play in browser and leave Destination URL empty.</p>
      </details>` : ''}
      ${npcCards.length && (canImportWeb || browserBuilds.length) ? `<details><summary>Live characters in the private preview</summary>
        <fieldset class="scope-actions"><legend>Character versions</legend>
          ${npcCards.map(card => `<label><input type="checkbox" name="npc-${e(card.id)}" value="${e(card.version)}">
            ${e(card.name)} · v${e(card.version)}</label>`).join('')}
        </fieldset><p class="muted">Choose up to eight cards and attach a browser build. The revision keeps these versions for its private preview.</p>
      </details>` : ''}
      <details${nativeSelected ? ' open' : ''}><summary>Attach local build evidence</summary>
        ${godotBuilds.length ? `<label>Completed Godot build<select name="nativeBuildId">
          <option value="">Choose a build</option>${options(Object.fromEntries(godotBuilds.map(build => [build.id,
          `${build.title} · Task ${build.position} · ${formatPostTime.format(build.created_at)}`])), selectedNativeBuild)}</select></label>` : ''}
        <label>Godot build folder<input name="buildDirectory" maxlength="2048" aria-describedby="build-directory-help"></label>
        <p id="build-directory-help">Enter the absolute path to the folder containing <code>gamebrain-release.json</code>.</p>
      </details>
      ${editorTests.length ? `<label>Editor test evidence<select name="editorTestId">
        <option value="">Choose a test run</option>${options(Object.fromEntries(editorTests.map(test => [test.id,
          `${editorNames[test.evidence.engine]} ${test.evidence.version} · ${test.title} · ${formatPostTime.format(test.created_at)}`])), testedReport ?? selectedEditorTest)}</select></label>` : ''}
      ${portableResults.length ? `<label>Portable pipeline result<select name="portableResultId">
        <option value="">Choose a completed test or build</option>${options(Object.fromEntries(portableResults.map(run => [run.id,
          run.mission_title + ' · ' + run.evidence.version + ' · ' + (run.evidence.iosSimulator ? 'iOS Simulator' : run.evidence.iosArchive ?
            'Unsigned iOS device archive' : run.evidence.godotAndroid ? (run.evidence.godotAndroid.apk ? 'Signed Android APK' : 'Signed Android App Bundle')
              : run.evidence.platform) + ' · ' + run.action])), selectedPortableResult)}</select></label>` : ''}
      ${portableResults.some(run => isPrivateIOSPackage(run.evidence)) ? '<p class="muted">To save an iOS package privately, choose Download and leave the URL empty.</p>' : ''}
      ${portableResults.some(run => run.evidence.godotAndroid) ? '<p class="muted">Choose Download with no URL for a mapped APK. Choose View storefront for an App Bundle to keep its file private.</p>' : ''}
      ${canCheckPlay && (canImportAndroidBundle || portableResults.some(run => run.evidence.godotAndroid?.bundle)) ?
        `<fieldset class="scope-actions"><legend>Google Play publication</legend>
          <label><input type="checkbox" name="verifyGooglePlay" value="yes"> Verify the production release before publishing on Discover</label>
        </fieldset>` : ''}
      ${godotBuilds.length || portableResults.some(run => run.evidence.artifacts.length && !run.evidence.godotAndroid && !isPrivateIOSPackage(run.evidence)) ? `<fieldset class="scope-actions"><legend>Optional package hosting</legend>
        <label><input type="checkbox" name="hostedPackage" value="yes"> Offer the reviewed package on Discover after publication</label>
      </fieldset><p class="muted">Choose a completed portable build or Godot desktop build, select Download, and leave the destination URL empty.</p>` : ''}
      ${completed.length ? `<label>Completed mission<select name="missionId">
        <option value="">No mission linked</option>${options(Object.fromEntries(completed.map(mission => [mission.id, mission.title])))}
      </select></label>` : ''}
      <button class="action">Add to review queue</button></form>
    </section></div><section class="panel feedback" id="audience-feedback"><h2>Audience feedback</h2>
      ${feedback.length ? `<ul class="index">${feedback.map(item => audienceFeedbackRow(path, item)).join('')}</ul>` :
        '<p class="muted">Feedback on published revisions appears here.</p>'}
    </section>`, 'studio');
}

const cutPath = (projectId, cutId) => `${projectPath(projectId)}/content/cuts/${encodeURIComponent(cutId)}`;
const storyboardPath = (projectId, id, version) => `${projectPath(projectId)}/content/storyboards${id ? `/${e(id)}` : ''}${version ? `/${e(version)}` : ''}`;
const clipSeconds = milliseconds => milliseconds / 1000;

export function projectFootagePage(project,files,access){
  return layout('Project footage',footagePage(projectPath(project.id),files,access,e),'studio');
}

export function roughCutPage(project,model){
  return layout('Make a rough cut',assemblyPage(projectPath(project.id),model,e,options(cutFormats,model.saved?.format)),'studio');
}

export function contentPage(project,shelf,access) {
  const path=projectPath(project.id);
  const create=`<form method="post" action="${path}/content/cuts">
    ${input('title','Cut title',100)}
    <label>Frame format<select name="format">${options(cutFormats)}</select></label>
    <button class="action">Create cut</button></form>`;
  return layout('Content Studio',studioShelf(path,project,shelf,access,create,e),'studio');
}

function storyboardSequenceFields(board = {}) {
  return `<label>Sequence title<input name="title" maxlength="100" value="${e(board.title)}" required></label>
    <label>Frame format<select name="format">${options(cutFormats, board.format)}</select></label>
    ${area('intent', 'What should this sequence communicate?', 1400, board.intent)}`;
}

function draftShotFields(shot, i) {
  return `<label>Shot name<input name="title${i}" maxlength="80" value="${e(shot.title)}" required></label>
    ${area('picture' + i, 'Framing and action', 380, shot.picture)}
    <label>Sound or transition notes<textarea name="notes${i}" maxlength="240" rows="3">${e(shot.notes)}</textarea></label>`;
}

export function directorPage(view){
  return layout('Director sequences',directorContent(view,e),'studio');
}

export function storyboardListPage(project, boards, brief, plan) {
  const base = projectPath(project.id);
  const path = storyboardPath(project.id);
  return layout('Storyboards', `<div class="hero"><a class="back" href="${base}/content">← Content Studio</a>
      <h1>Storyboards</h1><p>${e(project.title)}</p>
      <a href="${base}/manuscript/screenplays">Screenplays</a> ·
      <a href="${base}/manuscript/find" target="_blank" rel="noopener">Find in this story ↗</a> ·
      <a href="${base}/content/director">Review a Director sequence</a> ·
      <a href="${base}/content/matches#production">Shoot progress</a></div>
    <div class="detail-grid studio-grid"><section class="panel"><h2>Sequences</h2>
      ${boards.length ? `<ul class="index">${boards.map(board => `<li><a href="${path}/${e(board.id)}">${e(board.title)}</a>
        <p class="muted">${board.shots.length} ${board.shots.length === 1 ? 'shot' : 'shots'} · Version ${board.version}</p></li>`).join('')}</ul>`
        : '<p class="muted">No sequences yet.</p>'}
      ${brief ? `<h3>Private Canvas brief</h3><p class="prose">${e(brief.body)}</p>
        <p class="muted">The artist and editor will receive this brief when you request a review. You can give each sequence its own direction.</p>` : ''}</section>
    <section class="panel" id="new-sequence"><h2>New sequence</h2>
      ${plan ? `<p>From <a href="${base}/missions/${e(plan.id)}">${e(plan.specialist)} · ${e(plan.title)}</a></p>
        <p>Adjust both shots before saving. Add footage later. Existing sequences stay intact.</p>` : ''}
      <form method="post" action="${path}${plan ? '?fromPlan=' + e(plan.id) : ''}">
      ${brief ? `<input type="hidden" name="sourceBriefId" value="${e(brief.id)}">` : ''}
      <input type="hidden" name="requestId" value="${randomUUID()}">${storyboardSequenceFields(plan ? { title: plan.title, intent: plan.goal } : brief ? {
        title: project.title.length <= 100 ? project.title : '', intent: brief.body.length <= 1400 ? brief.body : ''
      } : undefined)}
      ${plan ? `<input type="hidden" name="planDigest" value="${e(plan.digest)}">
        ${plan.handoff.shots.map((shot, i) => `<fieldset><legend>Shot ${i + 1}</legend>
          ${draftShotFields(shot, i)}
        </fieldset>`).join('')}` : ''}
      <button class="action">Create storyboard</button></form></section></div>`, 'studio');
}

function storyboardShotFields(stills, footage, shot = {}) {
  const mediaOptions = (items, selected) => {
    const values = Object.fromEntries(items.map(item => [item.id, `${item.title} · ${item.label}`]));
    if (selected && !Object.hasOwn(values, selected.id)) values[selected.id] = `${selected.title} · ${selected.label} · pin required`;
    return options(values, selected?.id);
  };
  const times = shot.video ? { start_ms: shot.video.start, end_ms: shot.video.end } : undefined;
  return `<label>Shot name<input name="title" maxlength="80" value="${e(shot.title)}" required></label>
    ${area('picture', 'Framing and action', 380, shot.picture)}
    <label>Sound or transition notes<textarea name="notes" maxlength="240" rows="2">${e(shot.notes)}</textarea></label>
    <label>Still reference<select name="stillId"><option value="">No still</option>${mediaOptions(stills, shot.still)}</select></label>
    <label>Footage version<select name="videoId"><option value="">No footage yet</option>${mediaOptions(footage, shot.video)}</select></label>
    ${trimFields(times)}`;
}

function storyboardReviews(projectId, version, reviews) {
  if (!reviews.length) return '';
  const [latest, ...earlier] = reviews;
  const path = review => projectPath(projectId) + '/missions/' + e(review.id);
  const status = review => review.state !== 'ready' ? review.state :
    review.artist_state === 'completed' ? (review.editor_state || 'Waiting for editor') : (review.artist_state || 'Ready');
  function reply(key, name) {
    const answer = latest[key + '_answer'];
    return `<p><a href="${path(latest)}#task-${e(latest[key + '_id'])}">${name}</a></p>
      ${answer ? `<p class="prose">${e(answer)}</p>` : `<p class="muted">${e(latest[key + '_state'] ?? 'Waiting for review')}</p>`}`;
  }
  return `<section id="storyboard-review"><h3>Artist and editor · Version ${version}</h3>
    <p class="muted">The editor uses the artist’s reading of the shot plan to suggest cuts and continuity checks.</p>
    <p><a href="${path(latest)}">Open review · ${e(status(latest))}</a></p>
    ${reply('artist', 'Storyboard Artist')}${reply('editor', 'Editor')}
    ${earlier.length ? `<details><summary>Earlier reviews of this version</summary><ul>${earlier.map(item =>
      `<li><a href="${path(item)}">${e(item.created_at.slice(0, 16).replace('T', ' '))} UTC · ${e(status(item))}</a></li>`).join('')}</ul></details>` : ''}
  </section>`;
}

function rehearsalFootage(index, video, footage) {
  if (!video && !footage.length) return '';
  const unavailable = video && !footage.some(item => item.id === video.id);
  return `<label>Footage for shot ${index + 1}<select name="take${index}" data-take>
    ${!video ? '<option value="" selected>Animated stand-in</option>' : ''}
    ${unavailable ? `<option value="${e(video.id)}" selected>${e(video.title)} · pin required</option>` : ''}
    ${footage.map(item => `<option value="${e(item.id)}" data-src="${assetPath(item.asset_id)}/versions/${e(item.id)}/preview"${item.id === video?.id ? ' selected' : ''}>${e(item.title)} · ${e(item.label)}</option>`).join('')}
    </select></label>
    <div class="stage-trim"${video ? '' : ' hidden'}>
      <label>In (seconds)<input type="number" min="0" max="3599.9" step="0.001" name="in${index}" data-in value="${video ? video.start / 1000 : 0}"></label>
      <label>Out (seconds)<input type="number" min="0.1" max="3600" step="0.001" name="out${index}" data-out value="${video ? video.end / 1000 : 1}"></label>
    </div><p data-duration></p>`;
}

export function stageTeamForm(saved, complete) {
  return `<form method="post" action="${saved}/stage-team">
    <button class="quiet">${complete ? 'Ask the team for a shorter cut' : 'Draft artist and editor suggestions'}</button>
    <p class="muted">They read the saved shot descriptions and notes. They can’t see or hear the clips.</p></form>`;
}

function extendRehearsal(base,board,starter){
  if (!starter && (!board.rehearsal || board.shots.length !== 2 ||
      board.shots.some(shot => !shot.standIn || shot.video || shot.still))) return '';
  // A saved rehearsal doesn't have editable text fields. Only pass the
  // directions and names to the new desk, never a board or an asset record.
  const {title,format,intent,shots}=board;
  const saved=starter ? null : {title,format,intent,
    shots:shots.map(({title,picture,notes})=>({title,picture,notes}))};
  return `<form class="stage-extend" method="post" action="${base}/story-lab/short/pair"
      data-extend-cut="${e(JSON.stringify(saved))}" target="_blank" rel="noopener" hidden>
    <button class="quiet" aria-describedby="third-shot">Add a third shot ↗</button>
    <p id="third-shot">Open a separate film draft with your current words, frame shape and timing.
      The stand-ins, camera moves and sound presets stay here.</p>
    <p role="status"></p>
  </form>`;
}

export function rehearsalPage(project, board, { crew = '', team, renders, latest, scope, configured, setup, textConfigured, cut, footage = [], starter }) {
  const base = projectPath(project.id);
  const saved = storyboardPath(project.id, board.id, board.version);
  const path = starter?.path ?? saved + '/rehearse';
  const missing = board.shots.flatMap((shot, i) => shot.video ? [] : [{ ...shot, index: i }]);
  const title = starter ? `<div class="stage-heading"><a class="back" href="${starter.home}">← ${e(project.title)} · Your idea</a>
    <h1>${starter.cue ? 'Cut the opening' : 'Try a two-shot cut'}</h1></div>` : `<div class="stage-heading"><a class="back" href="${saved}">← ${e(board.title)} · v${board.version}</a>
    <h1>Rehearse the timing</h1></div>`;
  if (!board.shots.length) return layout(board.title, title + `<a href="${storyboardPath(project.id, board.id)}">Add a shot to rehearse.</a>`, 'studio');
  const complete = !missing.length;
  const experiment = timingExperiment(board, team);
  const canSuggest = !complete || board.shots.some(({ video }) => video.end - video.start >= 200);
  const hasTiming = !starter && missing.some(shot => shot.standIn);
  const compareTeam = hasTiming && team;
  const differences = [];
  const baseline = starter?.cue ? 'Play first cut' : starter ? 'Play example' : complete || hasTiming ? 'Saved v' + board.version :
    team ? 'Team timing' : 'Original timing';
  const permitted = configured && canRenderCut(scope);
  const tall = board.format === 'portrait';
  const labels = { scene: 'Stand-in', move: 'Camera', seconds: 'Length', sound: 'Sound', cue: 'Sound starts' };
  const settings = board.shots.map(({ title, picture, notes, video, standIn }, index) => {
    const n = missing.findIndex(shot => shot.index === index);
    const key = 'shot' + (index + 1);
    const defaults = { scene: n % 2 ? 'rail' : 'beacon', move: n % 2 ? 'still' : 'push',
      seconds: '4', sound: n % 2 ? 'train' : 'bell', cue: n % 2 ? 'start' : 'middle' };
    const suggested = team && !video && { ...team.artist.picks[key], ...team.editor.picks[key] };
    const pick = standIn ?? (compareTeam ? defaults : suggested || defaults);
    if (compareTeam && suggested) {
      for (const field of ['seconds', 'sound', 'cue', 'scene', 'move']) {
        const map = stageOptions[field];
        if (map[pick[field]] === map[suggested[field]] || (field === 'cue' && suggested.sound === 'silence')) continue;
        differences.push('Shot ' + (index + 1) + ' · ' + map[pick[field]] + ' → ' + map[suggested[field]]);
      }
    }
    return `<fieldset data-shot="${index}"><legend>Shot ${index + 1}${starter ? '' : ' · ' + e(title)}</legend>
      ${starter ? '' : `<p data-saved-direction>${e(picture)}</p>${notes ? `<p class="muted">${e(notes)}</p>` : ''}`}
      ${rehearsalFootage(index, video, footage)}
      ${video ? '' : `<div class="stage-fields">${Object.entries(stageOptions).map(([field, values]) =>
        `<label>${labels[field]}<select name="${field}${index}" data-field="${field}"${compareTeam ?
          ` data-team="${e(suggested[field])}"` : ''}>${options(values, String(pick[field]))}</select></label>`).join('')}</div>`}
      <button class="quiet" type="button" data-audition hidden>Try shot ${index + 1}</button>
      ${starter ? draftShotFields(board.shots[index], index) : ''}</fieldset>`;
  }).join('');
  const current = !starter && latest === board.version;
  const action = starter ? `<button form="stage-settings" class="action">Save private storyboard</button>` : !current ? `<a href="${storyboardPath(project.id, board.id)}/${latest}/rehearse">Open the current rehearsal · v${latest}</a>`
    : complete ? (cut ? `<a class="action" href="${cutPath(project.id, cut.cut_id)}">Open rough cut</a>`
      : `<form method="post" action="${saved}/rough-cut"><button class="action">Create rough cut</button></form>`)
    : !configured ? '<p>Preview in this browser. To save footage, enable local FFmpeg and set GAMEBRAIN_BROWSER_EXECUTABLE to Chromium on the Studio host.</p>'
    : !permitted ? productionPermissions(base, path + '?access=1', setup, { stage: true })
    : `<div class="stage-save"><button class="action" form="stage-settings">${scope.mode === 'yolo' ? 'Render stand-ins now' : 'Draft render mission'}</button>
        <p class="muted">Only stand-ins render here. Review the private MP4 before attaching it.</p></div>`;
  return layout('Rehearse the timing', `${title}
    <div class="stage-layout"><section class="stage-monitor">
      <div class="stage-screen ${tall ? 'tall' : 'wide'}">
        ${starter?.cue || board.rehearsal ? '<span class="stage-slate" data-stand-in>Stand-in</span>' : ''}
        <video hidden playsinline preload="metadata" aria-label="Selected Library footage"></video>
        <canvas width="${tall ? 720 : 1280}" height="${tall ? 1280 : 720}" aria-label="Animated stand-ins for the empty shots"></canvas>
      </div>
      <div class="stage-time"><span data-scene></span><span data-clock></span></div>
      <input data-seek aria-label="Rehearsal position in seconds" type="range" min="0" step="0.001" value="0">
      <div class="stage-strip" aria-label="Jump to a shot" role="group">${board.shots.map(({ title, video }, i) =>
        `<button type="button" aria-label="Shot ${i + 1} · ${e(title)}" data-jump="${i}" data-kind="${video ? 'clip' : 'stand-in'}">${i + 1}</button>`).join('')}</div>
      ${experiment ? `<div class="stage-proposal" data-trim="${experiment.index}" data-start="${experiment.start}" data-end="${experiment.end}">
        <p><strong>Shot ${experiment.index + 1}</strong> · ${experiment.edge === 'start' ? 'Start' : 'Cut away'} at ${experiment[experiment.edge] / 1000} s
          <span class="muted">(${experiment.delta / 1000} s ${experiment.edge === 'start' ? 'later' : 'sooner'})</span></p>
        <div class="row"><button class="quiet" type="button" data-compare>Play team trim</button>
          <button class="quiet" type="button" data-apply>Try in my edit</button></div></div>` : ''}
      <div class="stage-note"><p data-change hidden></p>
        ${starter?.cue || board.rehearsal ? `<p class="stage-direction" data-follow-shot dir="auto">${e(board.shots[0].picture)}</p>` : ''}
        ${starter?.cue ? `<p><strong>Cinematics &amp; Editorial Lead</strong> · ${e(starter.cue)}</p>` : starter ?
        '<p><strong>Night Mail</strong> · Listen for the train before you see it. Try silence on shot 1. Does the cut surprise you?</p>' : team ? `${compareTeam ? `<p><strong>Team</strong> · ${e(differences[0] ?? 'Same visible and audible settings')}</p>` : ''}
        <p><strong>Editor</strong> · ${e(team.editor.reason)}</p>
        <details><summary>Storyboard Artist &amp; handoff</summary><p>${e(team.artist.reason)}</p>
        ${differences.slice(1).map(line => `<p>${e(line)}</p>`).join('')}
        <a href="${base}/missions/${e(team.id)}">Read both assignments</a></details>`
        : complete ? '<p><strong>Try this</strong> · Shorten a hold. Does the next cut land before you understand the action?</p>'
        : '<p><strong>Try this</strong> · Move the first sound later. Does it announce the change or follow it?</p>'}</div>
      <div class="row stage-controls"><button type="button" class="quiet" data-original disabled>${baseline}</button>
        ${compareTeam ? '<button type="button" class="quiet" data-team-play hidden>Play team</button>' : ''}
        <button type="button" class="action" data-edit disabled>Play my edit</button>
        <button type="button" class="quiet" data-pause disabled>Pause</button></div>
      <div class="stage-decision">
        ${compareTeam ? '<button class="quiet" type="button" data-team-try hidden>Try team settings</button>' : ''}
        <p class="muted" data-status role="status">Play the whole sequence or choose a shot to start there.</p>
        ${current && missing.length === board.shots.length ?
          '<button form="stage-settings" name="intent" value="timing" class="quiet">Save timing as a new version</button>' : ''}
      </div>
      <div data-next>${action}</div>
      ${current && footage.length ? `<div class="stage-save" data-save hidden>
        <button class="action" form="stage-settings" formaction="${saved}/takes">Save footage as new version</button>
        <p class="muted">Saves the takes and trims together. Existing cuts stay intact. Stand-ins remain a rehearsal until rendered.</p></div>` : ''}
      ${renders.length ? `<details class="stage-history"><summary>Private previews (${renders.length})</summary>${renders.map(render =>
        `<p><a href="${base}/content/renders/${e(render.id)}/storyboard">Review ${render.durationSeconds} s · ${e(new Date(render.created_at).toISOString().slice(0, 19).replace('T', ' '))} UTC</a></p>`).join('')}</details>` : ''}
      </section>
      <section class="stage-inspector"><h2>${board.shots.length} ${board.shots.length === 1 ? 'shot' : 'shots'} · ${complete ? 'All footage' : missing.length + ' to stage'}</h2>
      ${starter?.cue ? `<p>Try the lead’s two alternatives back to back. These silent stand-ins show the timing. The words below the picture follow each shot.</p>
        <p>Adjust the camera, sound or length. Check the directions before saving a private storyboard. Your book and release plan stay as they are.</p>` :
        starter ? `<details><summary>Your private brief</summary><p class="prose">${e(starter.idea.body)}</p></details>
        <p>Choose stand-ins to try your timing. Write the pictures you want to film below each one. Save the shots and sound cues together. You can add footage later.</p>` :
        `<p>${complete ? 'Compare another take or adjust a trim in context.' : 'Try one of six animated scenes wherever footage is missing.'}
        The rehearsal plays your trims with sound. Check precise timing in the rendered cut.</p>`}
      ${crew}
      ${!current || !canSuggest ? '' : textConfigured && canConsultSpecialists(scope) ? stageTeamForm(saved, complete)
        : `<details data-team-access><summary>Work with the Storyboard Artist and Editor</summary>
          <p>${textConfigured ? '' : 'Configure a local text model. '}<a href="${base}/missions?agents=1#scope">Allow Plan for Local specialist conversations</a>
          to get timing suggestions.</p></details>`}
      <form id="stage-settings" method="post" action="${path}"${starter ? ' data-draft' : ` data-version="${board.version}"`}>
        <button type="submit" hidden disabled></button>
        <input type="hidden" name="requestId" value="${randomUUID()}"><input type="hidden" name="scopeId" value="${e(scope?.id ?? '')}">
        <button class="quiet" type="button" data-reset hidden>Restore ${complete || hasTiming ? 'saved' : team ? 'team' : 'original'} settings</button>
        ${settings}${starter ? `<input type="hidden" name="briefId" value="${starter.idea.brief_id}">
          ${storyboardSequenceFields(board)}<button class="action">Save private storyboard</button>` : ''}</form>
      ${extendRehearsal(base,board,starter)}
      </section></div>
    <script type="module" src="/stage-player.js"></script>
    ${crew ? '<script type="module" src="/rehearsal-crew.js"></script>' : ''}`, 'studio');
}

export function storyboardPage(project, { selected, versions, cut, stills, footage, sourceBrief }, { editing, canPlan, canPreview, reviews = [], change, beat, street, director, chapterFilm }) {
  const base = storyboardPath(project.id);
  const path = storyboardPath(project.id, selected.id);
  const saved = storyboardPath(project.id, selected.id, selected.version);
  const expected = `<input type="hidden" name="expected" value="${selected.version}">`;
  const shotCommand = (shotPath, command, label) => `<form method="post" action="${shotPath}/${command}">${expected}
    <button class="quiet">${label}</button></form>`;
  const allFootage = selected.shots.length && selected.shots.every(shot => shot.video);
  return layout(selected.title, `<div class="hero"><a class="back" href="${base}">← Storyboards</a><h1>${e(selected.title)}</h1>
      <a href="${projectPath(project.id)}/manuscript/find" target="_blank" rel="noopener">Find in this story ↗</a>
      <a href="${projectPath(project.id)}/content/register">Asset register</a>
      <a href="${projectPath(project.id)}/content/matches/${selected.id}/${selected.version}">Match shots</a>
      ${selected.shots.length?`<a href="${projectPath(project.id)}/content/matches/${selected.id}/${selected.version}#shoot">Shoot progress</a>`:''}
      ${street?`<p><a href="${projectPath(project.id)}/street/${street.street}#film">Street set · v${street.version}</a> · Camera directions on board v1, filmed shots on v2</p>`:''}
      ${beat?`<p><a href="${projectPath(project.id)}/story-lab/${beat.take}">Story lab · Source take ${beat.version}</a> · First staged on board v1</p>`:''}
      <p>${e(cutFormats[selected.format])} · Version ${selected.version}</p><p class="prose">${e(selected.intent)}</p>
      ${sourceBrief ? `<details><summary>Original Canvas brief</summary><p class="prose">${e(sourceBrief.body)}</p></details>` : ''}
      ${originNote(projectPath(project.id),change)}
      ${selected.sourcePlanId ? `<a href="${projectPath(project.id)}/missions/${e(selected.sourcePlanId)}">Original two-shot plan</a>` : ''}
      ${selected.shots.length ? `<div class="row"><a class="action" href="${saved}/rehearse">${allFootage ? 'Rehearse the sequence' : 'Rehearse missing shots'}</a>
        <span>${allFootage ? 'Try a new take or a shorter cut.' : 'Try motion and sound alongside your clips.'}</span></div>` : ''}
      ${editing ? '' : `<p><a href="${path}">Edit latest version</a></p>`}</div>
    ${chapterFilm?chapterFilmPanel(projectPath(project.id),selected,chapterFilm,e):''}
    ${director?directorPanel(director,path,e):''}
    <div class="detail-grid studio-grid"><section><h2>Shots</h2>
      ${selected.shots.length ? `<ol class="mission-steps">${selected.shots.map((shot, index) => {
        const shotPath = `${path}/shots/${e(shot.id)}`;
        const stillPath = shot.still && `${assetPath(shot.still.asset_id)}/versions/${e(shot.still.id)}/preview`;
        const blenderQuery = new URLSearchParams({ boardId: selected.id, boardVersion: selected.version, shotId: shot.id });
        return `<li class="panel" id="shot-${e(shot.id)}"><h3>${e(shot.title)}</h3>
          <p><a href="${projectPath(project.id)}/bible?focus=board/${e(selected.id)}/${selected.version}/${e(shot.id)}#choose">Add a story fact for this shot</a>
            · <a href="${projectPath(project.id)}/bible/check?medium=film&amp;target=board/${e(selected.id)}/${selected.version}/${e(shot.id)}">Check continuity</a></p>
          ${canPreview && stillPath ? `<img class="art-reference${chapterFilm?' ms-board-art':''}" src="${stillPath}" loading="lazy" alt="${e(shot.picture)}">` : ''}
          <p class="prose">${e(shot.picture)}</p>${shot.notes ? `<p class="prose">${e(shot.notes)}</p>` : ''}
          ${shot.video ? `<p><a href="${assetPath(shot.video.asset_id)}#version-${e(shot.video.id)}">${e(shot.video.title)} · ${e(shot.video.label)}</a>
            · ${clipSeconds(shot.video.start)}–${clipSeconds(shot.video.end)} s</p>` : '<p class="muted">Footage needed</p>'}
          <p><a href="${projectPath(project.id)}/content/moves">Rehearse a camera move</a> ·
            <a data-shot-set href="${projectPath(project.id)}/content/references?board=${selected.id}&amp;version=${selected.version}&amp;shot=${e(shot.id)}">Shot references</a> ·
            <a href="${projectPath(project.id)}/content/takes/${selected.id}/${selected.version}/${e(shot.id)}">Take log</a> ·
            <a href="${projectPath(project.id)}/content/shots?${e(blenderQuery.toString())}">Render in Blender</a></p>
          ${editing ? `<details><summary>Edit ${e(shot.title)}</summary><form method="post" action="${shotPath}/save">${expected}
            ${storyboardShotFields(stills, footage, shot)}<button class="action">Save shot</button></form></details>
            <div class="row">${index ? shotCommand(shotPath, 'up', 'Move earlier') : ''}
              ${index < selected.shots.length - 1 ? shotCommand(shotPath, 'down', 'Move later') : ''}
              ${shotCommand(shotPath, 'remove', 'Remove shot')}</div>` : ''}</li>`;
      }).join('')}</ol>` : '<p class="empty">No shots yet.</p>'}
      ${editing && selected.shots.length < maxStoryboardShots ? `<section class="panel"><h3>Add a shot</h3>
        <form method="post" action="${path}/shots">${expected}${storyboardShotFields(stills, footage)}
          <button class="action">Add shot</button></form></section>` : ''}</section>
    <section class="panel" id="sequence-actions"><h2>Sequence actions</h2>
      ${cut ? `<p><a class="action" href="${cutPath(project.id, cut.cut_id)}">Open rough cut</a></p>` : allFootage
        ? `<form method="post" action="${saved}/rough-cut"><button class="action">Create rough cut</button></form>`
        : '<p>Add footage to every shot to create a rough cut.</p>'}
      ${canPlan && selected.shots.length ? `<form method="post" action="${saved}/review"><button class="quiet">Draft artist and editor review</button></form>` : ''}
      ${storyboardReviews(project.id, selected.version, reviews)}
      ${editing ? `<details><summary>Edit sequence</summary><form method="post" action="${path}/sequence">${expected}
        ${storyboardSequenceFields(selected)}<button class="quiet">Save sequence</button></form></details>` : ''}
      <h3>Version history</h3><ul class="index">${versions.map(({ version }) => `<li><a href="${path}/${version}"${version === selected.version ? ' aria-current="page"' : ''}>Version ${version}</a></li>`).join('')}</ul>
      </section></div>`, 'studio');
}

function timingNote({ timing }, next) {
  if (!timing || timing.next !== next) return '';
  return ` <small>· No input · ${timing.mode === 'after' ? 'Hold for' : 'Last'} ${e(timing.seconds)} seconds</small>`;
}

function filmTeamPanel(projectId, draft, team) {
  const base = projectPath(projectId);
  const { recent, scope, configured } = team;
  const ready = draft.title && draft.opening && draft.scenes.length >= 3 && draft.scenes.every(s => s.label && s.renderId);
  return `<details class="panel feedback" id="film-team"${recent.length ? ' open' : ''}>
    <summary>Ask the film team for two playable versions</summary>
    <p>The Screenwriter writes actions. The Film Director independently writes lines the viewer can say. The Creative Director compares both versions and recommends one.
      Rehearse both with the same footage before saving your pick.</p>
    ${!ready ? '<p>Save a film title, an opening and at least three named scenes with finished renders. Leave choices blank if you like.</p>'
      : !configured ? '<p>Configure a local text model to work with the film team.</p>'
      : !canConsultSpecialists(scope) ? `<a href="${base}/missions?agents=1#scope">Allow Plan for Local specialist conversations</a>`
      : `<form method="post" action="${base}/content/playable-film/paths" data-film-team>
        <p class="muted">Uses saved draft ${e(draft.version)}. The team reads scene names, choices, render titles and up to 180 characters of captions per scene. It cannot see or hear the clips.</p>
        <input type="hidden" name="version" value="${e(draft.version)}">
        <input type="hidden" name="requestId" value="${randomUUID()}">
        <input type="hidden" name="scopeId" value="${e(scope.id)}">
        ${draft.scenes.some(s => s.timing) ? '<input type="hidden" name="lock" value="yes"><p>Timed choices keep their saved destinations and timing. The team can rewrite the labels.</p>'
          : draft.scenes.some(s => s.choices.length) ? `<label class="check"><input type="checkbox" name="lock" value="yes">
          Keep my saved destinations and write new choice labels only</label>`
          : '<p>To lock the story structure, fill in the destinations below and save. The team can write the labels.</p>'}
        <label>What should the viewer decide?<textarea name="direction" rows="3" required maxlength="${specialistMessageLimit}"
          placeholder="Let the viewer choose between sending a warning and keeping the station hidden."></textarea></label>
        <p role="status" hidden>Save your scene edits before asking the film team.</p>
        <button class="action">${scope.mode === 'yolo' ? 'Start film team' : 'Draft film team mission'}</button>
      </form>`}
    ${recent.length ? `<h3>Plans for draft ${e(draft.version)}</h3><ul class="artifact-list">${recent.map(({ id, goal }) =>
      `<li><a href="${base}/missions/${e(id)}">${e(goal)}</a></li>`).join('')}</ul>` : ''}
  </details>`;
}

export function filmPathsPage(projectId, { missionId, goal, version, locked, A, B, recommend, reason }) {
  const base = projectPath(projectId);
  const film = base + '/content/playable-film';
  const labels = new Map(A.graph.scenes.map((scene, i) => [scene.id, (i + 1) + ' · ' + scene.label]));
  const option = (key, role, { graph, name, note }) => {
    const query = '?mission=' + e(missionId) + '&amp;option=' + key;
    return `<article class="panel film-option">
      <span class="eyebrow">${key} · ${role}</span><h2>${e(name)}</h2><p>${e(note)}</p>
      <div class="row"><a class="action" href="${film}/rehearse${query}" target="_blank" rel="noopener">Rehearse ${key}</a>
        <a class="quiet" href="${film}${query}">Edit ${key}</a></div>
      <ol class="film-routes">${graph.scenes.map(scene => `<li>
        <strong>${e(labels.get(scene.id))}</strong> ${scene.id === graph.opening ? '<small>Opening</small>' : ''}
        ${!scene.choices.length ? '<small>Ending</small>' : scene.choices.map(c =>
          `<p>${e(c.label)} <span>→ ${e(labels.get(c.next))}</span>${timingNote(scene, c.next)}</p>`).join('')}</li>`).join('')}</ol>
    </article>`;
  };
  return layout('Compare film choices', `
    <div class="hero edit-hero"><a class="back" href="${base}/missions/${e(missionId)}">← Film team mission</a>
      <h1>${e(A.graph.title)}</h1><p class="prose">${e(goal)}</p>
      <p><strong>Creative Director’s pick · ${recommend}</strong> ${e(reason)}</p>
      <p>${locked ? 'Destinations locked.' : 'The team chose the destinations.'} Check that each action fits its footage.</p>
      <p>Rehearsals open in a new tab. Editing a proposal leaves <a href="${film}">draft ${version}</a> unchanged until you save.</p></div>
    <div class="detail-grid edit-options">${option('A', 'Screenwriter', A)}${option('B', 'Film Director', B)}</div>`, 'studio');
}

function openingPaths(direction) {
  return `<ol class="film-routes">${direction.choices.map(({ action, outcome }, i) =>
    `<li><strong>${e(action)}</strong> → ${e(outcome)}${direction.waitChoice === i + 1 ? ' <small>· Also without input</small>' : ''}</li>`).join('')}</ol>
    ${!direction.waitChoice && direction.mode === 'during'
      ? '<p>Both paths need a decision. To show choices while the scene plays, pick a path for viewers who do nothing. Otherwise the film will pause.</p>' : ''}`;
}

function filmDirection(project, direction, graph) {
  const missions = project + '/missions';
  const opening = graph?.scenes.find(scene => scene.id === graph.opening);
  const labels = new Map(graph?.scenes.map(scene => [scene.id, scene.label]));
  const timing = opening?.timing;
  const matches = opening && opening.label === direction.opening && opening.choices.length === 2 &&
    direction.choices.every(({ action, outcome }, i) => opening.choices.some(c =>
      c.label === action && labels.get(c.next) === outcome && (timing?.next === c.next) === (direction.waitChoice === i + 1))) &&
    (!timing || timing.mode === direction.mode);
  return `<section class="panel film-direction">
    <div><span class="eyebrow">${direction.choiceId ? 'Your opening' : 'Chosen plan · ' + e(direction.title)}</span><h2>${e(direction.opening)}</h2>
    ${direction.brief.length > 240 ? `<details><summary>Original brief${direction.excerpt ? ' (excerpt)' : ''}</summary><p class="prose">${e(direction.brief)}</p></details>`
      : `<p class="prose">${e(direction.brief)}${direction.excerpt ? ' … (excerpt)' : ''}</p>`}
    <div class="row">${direction.choiceId ? `<a href="${project}/idea?view=interactive">Idea and team</a>` :
      `<a href="${missions}/${e(direction.missionId)}">Chosen mission</a>
      <a href="${missions}/${e(direction.fromMission)}#task-${e(direction.fromTask)}">Team discussion</a>`}
      <a href="${project}/content/playable-film/stage/${e(openingId(direction))}">Rehearse without footage</a></div></div>
    <div>${openingPaths(direction)}
    ${graph ? `<p>${matches ? 'The saved opening, choices and destination names match the plan.' :
      'The saved opening, paths or timing differ from the plan. Check your edits before screening.'}</p>` : ''}
    <p class="muted">${direction.waitChoice
      ? (direction.mode === 'during' ? 'Offer the choices while the shot plays. ' : 'Hold the last frame while viewers decide. ') +
        'Try one run without touching the controls. ' : 'Try both paths. '}Watch the clips to confirm each outcome.</p></div></section>`;
}

export function playableFilmPage(project, draft, renders, available, finding, incomingRender, screeningScope, team, plan, fromPlan, outcome, checkNote, placements) {
  const path = projectPath(project.id) + '/content';
  const action = path + '/playable-film' + (checkNote ? '?checkNote=' + e(checkNote.brief_id) : outcome ? '?outcome=' + e(outcome.brief_id)
    : fromPlan ? '?fromPlan=' + e(openingId(fromPlan)) : finding ? '?finding=' + e(finding.id) : '');
  const direction = fromPlan ?? draft?.direction;
  const seed = id => ({ id, label: '', renderId: '', choices: [] });
  const scenes = draft ? draft.scenes.map(scene => ({ ...scene })) : ['s1', 's2', 's3'].map(seed);
  if (fromPlan && !draft) {
    scenes[0].label = fromPlan.opening;
    scenes[0].choices = fromPlan.choices.map(({ action, outcome }, i) => {
      scenes[i + 1].label = outcome;
      return { label: action, next: scenes[i + 1].id };
    });
    if (fromPlan.waitChoice) scenes[0].timing = { next: scenes[fromPlan.waitChoice].id, mode: fromPlan.mode, seconds: 5 };
  }
  if (placements) for (const scene of scenes) scene.renderId = placements[Number(scene.id.slice(1)) - 1];
  let incomingMessage, placeRender, replacement;
  if (incomingRender) {
    const existing = scenes.find(scene => scene.renderId === incomingRender.id);
    const nextId = Array.from({ length: filmSceneLimit }, (_, index) => `s${index + 1}`).find(id => !scenes.some(scene => scene.id === id));
    if (existing) incomingMessage = `This render is already selected in ${existing.label || 'a scene'}.`;
    else if (!draft) {
      scenes[0] = { ...scenes[0], label: incomingRender.title, renderId: incomingRender.id };
      incomingMessage = 'Review the prefilled opening scene and save the draft when ready.';
    } else if (scenes.length && scenes.every(scene => scene.renderId)) {
      placeRender = replacement = incomingRender;
      incomingMessage = `Try “${incomingRender.title}” in an existing scene. Its choices and timer stay in place. Save the draft to rehearse the paths again.`;
    } else if (direction && scenes.some(scene => !scene.renderId)) {
      placeRender = incomingRender;
      incomingMessage = `Choose a scene for “${incomingRender.title}” below, then save the draft.`;
    } else if (nextId) {
      scenes.push({ ...seed(nextId), label: incomingRender.title, renderId: incomingRender.id });
      incomingMessage = 'Review the added scene and save the draft when ready.';
    } else incomingMessage = 'The film has 16 scenes. Choose an existing scene to use this render.';
  }
  const sceneNames = Object.fromEntries(scenes.map(({ id, label }, index) => [id, label || 'Untitled scene ' + (index + 1)]));
  const renderNames = Object.fromEntries(renders.map(render => [render.id, render.title + ' · ' + formatPostTime.format(new Date(render.created_at))]));
  const needsFootage = scenes.some(scene => !scene.renderId);
  const recordings = Object.fromEntries(renders.filter(render => render.stageShots?.length === 1)
    .map(render => [render.id, render.stageShots[0]]));
  const audible = Object.values(recordings).some(shot => shot.sound !== 'silence');
  const row = scene => {
    const prefix = 'scene-' + scene.id;
    return `<fieldset class="panel" data-film-scene="${e(scene.id)}"><legend data-scene-legend>${e(sceneNames[scene.id] || 'New scene')}</legend>
      <label>Scene title<input name="${prefix}-label" value="${e(scene.label)}" maxlength="100" data-scene-title></label>
      <label>Finished render<select name="${prefix}-render"><option value="">Choose a render</option>${options(renderNames, scene.renderId)}</select></label>
      ${audible ? `<div class="film-sound">
        <button type="button" class="quiet" hidden data-audition>Compare sound</button>
        <button type="button" class="quiet" hidden data-undo-sound>Undo sound change</button>
        <p role="status"></p></div>` : ''}
      ${replacement && scene.renderId ? `<div class="film-retake">
        <button class="quiet" type="button" data-replace-render="${e(replacement.id)}" hidden>Try this cut here</button>
        <p class="muted" role="status"></p>
        <details><summary>Compare footage</summary>
          <p>Saved footage</p><video class="review-video" controls playsinline preload="none" src="${path}/renders/${e(scene.renderId)}/preview"></video>
          <p>Incoming cut · ${replacement.durationSeconds.toFixed(2)} s</p><video class="review-video" controls playsinline preload="none" src="${path}/renders/${e(replacement.id)}/preview"></video>
        </details></div>` : ''}
      ${placeRender && !scene.renderId ? `<button type="button" class="quiet" data-place-render="${e(placeRender.id)}" hidden>Use “${e(placeRender.title)}” here</button>` : ''}
      <details${scene.choices.length ? ' open' : ''}><summary>Choices after this scene</summary>
        <p class="muted">Leave the choices empty for an ending.</p>
        ${Array.from({ length: filmChoiceLimit }, (_, index) => {
          const item = scene.choices[index];
          return `<div class="detail-grid">
            <label>Choice ${index + 1}<input name="${prefix}-choice-${index}" value="${e(item?.label)}" maxlength="100" data-choice-label></label>
            <label>Goes to<select name="${prefix}-target-${index}" data-scene-target>
              <option value="">Choose a scene</option>${options(sceneNames, item?.next)}</select></label></div>`;
        }).join('')}
        <label>If the viewer does nothing<select name="${prefix}-wait" data-wait>
          <option value="">Wait for a decision</option>
          ${Array.from({ length: filmChoiceLimit }, (_, i) => `<option value="${i + 1}"${scene.timing && scene.choices[i]?.next === scene.timing.next ? ' selected' : ''}>Choice ${i + 1}</option>`).join('')}
        </select></label>
        <div data-timing${scene.timing ? '' : ' hidden'}>
          <label>When to show choices<select name="${prefix}-timing">
            ${options({ after: 'Hold the last frame', during: 'Keep the scene moving' }, scene.timing?.mode ?? 'after')}</select></label>
          <label>Decision time in seconds<input name="${prefix}-seconds" type="number" min="2" max="${filmWaitLimit}" step="1" value="${e(scene.timing?.seconds ?? 5)}"></label>
          <p class="muted" data-timing-help></p>
        </div>
      </details><button type="button" class="quiet" data-remove-scene disabled>Remove scene</button></fieldset>`;
  };
  return layout('Playable film', `
    <div class="hero${direction ? ' guide-hero' : ''}"><a class="back" href="${finding ? `${projectPath(project.id)}/workbench/${e(finding.id)}` : path}">← ${finding ? 'Workbench finding' : 'Content Studio'}</a><h1>Playable film</h1>
      ${direction && available ? '<a class="quiet" href="#film-scenes">Edit scenes ↓</a>' : ''}
      ${finding ? `<p>Expected on the next revision</p><p class="prose">${e(finding.failure)}</p>`
        : direction ? '' : '<p>Choose finished renders and decide what the viewer can do when each scene ends.</p>'}
      ${available && incomingMessage ? `<p>${e(incomingMessage)}</p>` : ''}
      ${plan ? `<p>Editing proposal ${plan.key} · ${e(plan.name)}. Save to replace the choices in draft ${draft.version}.
        <a href="${path}/playable-film/paths?mission=${e(plan.missionId)}">Compare both versions</a></p>`
      : fromPlan ? `<p>${draft ? `Showing your saved scenes. Saving will attach this plan to draft ${draft.version} for comparison. Your existing names, footage and timing are yours to edit.`
        : 'Review the suggested opening and two paths below. You can save before choosing footage.'}</p>`
      : !draft && renders.length && available ? '<p>Want the film team to write the choices? Save at least three named scenes with renders and pick an opening first.</p>' : ''}</div>
    ${outcome ? `<section class="panel outcome-review">
      <a href="${outcomeUrl(projectPath(project.id), outcome.revision_id, outcome.brief_id)}">Return to original outcome</a>
      <h2>${e(outcomeLabel(outcome.filmOutcome))}</h2>
      ${outcome.experiment ? experimentSummary(projectPath(project.id), outcome.experiment, true) :
        `<blockquote class="prose">${e(observation(outcome))}</blockquote>`}
      <p>You’re editing the current draft. Its scenes may have changed since this note. Check the destination before replacing footage.
        Create a private revision to compare with the original.</p></section>` : ''}
    ${checkNote ? `<section class="panel outcome-review">
      <a href="${projectPath(project.id)}/canvas?check=${e(checkNote.teamCheck.id)}">Return to the original team check</a>
      <h2>Change to try</h2>
      <blockquote class="prose">${e(checkNote.body.slice(checkNote.body.indexOf('\n') + 1))}</blockquote>
      <p>This is the current draft. Its choices may have changed since the report. Check the destination of each choice before saving.
        Create a private revision to try the same check again.</p></section>` : ''}
    ${direction ? filmDirection(projectPath(project.id), direction, draft) : ''}
    ${placements ? '<p class="notice">Rehearsal renders are selected in empty scenes. Existing footage and choices are unchanged. Review before saving.</p>' : ''}
    ${available && team ? filmTeamPanel(project.id, draft, team) : ''}
    ${!available ? '<p>Playable film storage is unavailable on this host.</p>' :
      !renders.length && !direction && !draft ? `<p><a href="${path}">Render a cut</a> before creating the playable film.</p>` :
      `<form method="post" action="${action}" data-film-editor data-scene-limit="${filmSceneLimit}">
        <input type="hidden" name="version" value="${draft?.version ?? 0}">
        ${!renders.length ? `<p>Save your paths, then <a href="${path}">render your scenes</a> before screening.</p>` : ''}
        ${direction && !fromPlan ? '<label class="check"><input type="checkbox" name="detachPlan" value="yes">Remove the plan link on save. Keep my film.</label>' : ''}
        <section class="panel detail-grid">
          <label>Film title<input name="title" value="${e(draft?.title ?? project.title)}" maxlength="100"></label>
          <label>Opening scene<select name="opening" data-scene-target><option value="">Choose the opening</option>
            ${options(sceneNames, draft?.opening ?? scenes[0].id)}</select></label>
        </section>
        <div class="detail-grid" id="film-scenes" data-film-scenes>${scenes.map(row).join('')}</div>
        <template data-scene-template>${row(seed('new'))}</template>
        <button type="button" class="quiet" data-add-scene disabled>Add scene</button>
        <section class="panel">
          ${renders.length ? `<label>Revision label<input name="revision" maxlength="80" placeholder="First playable cut"></label>
          <label>Review notes<textarea name="notes" maxlength="2400" rows="3"></textarea></label>` : ''}
          <div class="row"><button name="intent" value="save" class="quiet">Save draft</button>
            ${draft && !plan && !fromPlan && !needsFootage && !incomingRender ? `<a href="${path}/playable-film/rehearse?version=${draft.version}" target="_blank" rel="noopener"
              aria-label="Rehearse saved draft in a new tab">Rehearse saved draft</a>` : ''}
            ${renders.length ? '<button name="intent" value="review" class="action">Create private revision</button>' : ''}</div>
        </section>
      </form><script defer src="/playable-film-form.js"></script>
      ${audible ? `<div hidden data-sound-source="${path}/playable-film/sound" data-recordings="${e(JSON.stringify(recordings))}"></div>
        <script type="module" src="/film-sound-editor.js"></script>` : ''}`}
    ${available && draft && !needsFootage && !incomingRender && !plan && !fromPlan && screeningScope !== undefined ? `
      <section class="panel" id="screen-saved-film"><h2>${finding ? 'Retest saved film' : 'Screen saved film'}</h2>
        ${canScreenFilm(screeningScope) ? `<p>${finding
          ? `Assemble draft ${e(draft.version)} and replay the original check using ${e(browserQaProfiles[finding.profile])}.`
          : `Assemble and test the saved scenes and choices from draft ${e(draft.version)}.`}</p>
          <form method="post" action="${path}/playable-film/screen${finding ? '?finding=' + e(finding.id) : ''}">
            <input type="hidden" name="version" value="${e(draft.version)}">
            <input type="hidden" name="requestId" value="${randomUUID()}">
            <input type="hidden" name="scopeId" value="${e(screeningScope.id)}">
            ${input('revisionLabel', 'Screening revision label', 80)}
            ${finding ? '' : `<label>Screening profile<select name="profile">${options(browserQaProfiles, 'phone')}</select></label>`}
            <button class="action">${finding
              ? (screeningScope.mode === 'yolo' ? 'Build and retest saved film' : 'Draft screening retest')
              : (screeningScope.mode === 'yolo' ? 'Build and screen saved film' : 'Draft screening mission')}</button>
          </form>` : `<p><a href="${projectPath(project.id)}/missions?agents=1#scope">Allow Build for Film Assembly and Test for Browser Playtest</a>.</p>`}
      </section>` : ''}`, 'studio');
}

export function filmRehearsalPage(projectId, film, plan) {
  return layout('Rehearse playable film', `
    <div class="hero"><a class="back" href="${projectPath(projectId)}/content/playable-film">← Back to film draft</a>
      <h1>${e(film.title)}</h1>${plan ? `<p>Rehearsing ${plan.key} · ${e(plan.name)}.
        <a href="${projectPath(projectId)}/content/playable-film/paths?mission=${e(plan.missionId)}">Compare both versions</a></p>`
        : '<p>Private rehearsal of the saved draft.</p>'}</div>
    ${filmPlayerBody(film, '/playable-film-player.js')}`, 'studio');
}

export function playableTeaserPage(project, revisionId, label, source, renders, scope, configured, canPin, openingHash) {
  const projectUrl = projectPath(project.id);
  const revisionUrl = `${projectUrl}/revisions/${revisionId}`;
  const path = revisionUrl + '/teaser';
  return layout('Opening-scene teaser', `
    <div class="hero"><a class="back" href="${projectUrl}#revision-${e(revisionId)}">← Revision review</a>
      <h1>Opening-scene teaser</h1><p>${e(label)} · ${e(source.scene)}</p>
      <a href="${revisionUrl}/play">Play the source revision</a></div>
    <section class="panel"><h2>Choose an excerpt</h2>
      ${!configured ? '<p>Enable the local FFmpeg worker to render an excerpt.</p>'
        : !canRenderCut(scope) ? `<p><a href="${projectUrl}/missions?agents=1#scope">Allow Render for the local FFmpeg worker</a>.</p>`
        : `<form method="post" action="${path}">
          <input type="hidden" name="scopeId" value="${e(scope.id)}">
          <input type="hidden" name="requestId" value="${randomUUID()}">
          <input type="hidden" name="source" value="${e(source.manifestSha256)}">
          ${input('title', 'Teaser title', 100)}
          <label>Format<select name="format">${options(teaserFormats, 'portrait')}</select></label>
          <div class="detail-grid">
            <label>Start in seconds<input type="number" name="start" min="0" step="0.001" value="0" required></label>
            <label>End in seconds<input type="number" name="end" min="0.1" step="0.001" required></label>
          </div>
          <button class="action">${scope.mode === 'yolo' ? 'Render teaser' : 'Draft teaser mission'}</button>
        </form>`}
    </section>
    ${renders.length ? `<section class="feedback"><h2>Rendered teasers</h2>${renders.map(render => `
      <article class="panel" id="teaser-${e(render.id)}">
        <h3>${e(render.title)}</h3>
        <p>${e(render.width)} × ${e(render.height)} · ${e(render.durationSeconds.toFixed(2))} seconds</p>
        <video class="review-video" controls playsinline preload="metadata" src="${projectUrl}/content/renders/${e(render.id)}/preview"></video>
        ${openingCheck(render.format)}
        <div class="row"><a href="${projectUrl}/missions/${e(render.mission_id)}">Render evidence</a>
          ${canPin ? `<form method="post" action="${path}/${e(render.id)}/press">
            <button class="action">Draft press asset from teaser</button></form>` : ''}</div>
      </article>`).join('')}</section>${openingScript(openingHash)}` : ''}`, 'studio');
}

function voiceLabels(voices) {
  return Object.fromEntries(voices.map(voice => [`${voice.provider}:${voice.id}`, `${voice.name} · ${voiceProviders[voice.provider]}`]));
}

export function voiceTakesPage(project, voices, takes, scope, references = [], canRecord) {
  const base = projectPath(project.id);
  const path = `${base}/content/voice`;
  const enabled = scope?.agents.includes(voiceSpecialist.id) && scope.actions.includes('render');
  return layout('Voice takes', `
    <div class="hero"><a class="back" href="${base}/content">← Content Studio</a><h1>Voice takes</h1>
      <p>Review spoken lines and pin the takes you want to use in a cut.</p>
      <a class="quiet" href="${path}/auditions">Voice auditions</a>
      ${canRecord ? `<a class="action" href="${base}/content/record-voice">Record voice</a>` : ''}</div>
    <section class="panel"><h2>Draft a take</h2>
      ${!voices.length ? '<p>Enable a local voice with Kokoro or eSpeak NG, or configure ElevenLabs on the Studio host.</p>'
        : !enabled ? `<p><a href="${base}/missions?agents=1#scope">Allow Render for the Voice and Narration Specialist</a>.</p>`
        : `<form method="post" action="${path}">
          ${input('title', 'Take title', 100)}
          <label>Voice<select name="voice">${options(voiceLabels(voices))}</select></label>
          ${references.length ? `<label>Library script<select name="referenceId">
            ${options(Object.fromEntries([['', 'Enter a script'], ...references.map(version => [version.id, `${version.title} · ${version.label}`])]))}</select></label>
            <label>Script<textarea name="script" maxlength="${voiceScriptLimit}" rows="3"></textarea></label>
            <p class="muted">Choose a saved script or enter the spoken lines. Review the exact text before rendering.</p>`
            : area('script', 'Script', voiceScriptLimit)}
          <button class="action">Review voice mission</button>
        </form>`}
    </section>
    ${takes.length ? `<section class="feedback"><h2>Finished takes</h2>${takes.map(take => `
      <article class="revision panel"><h3>${e(take.title)}</h3>
        <p class="muted">${e(take.voice.name)} · ${e(voiceProviders[take.voice.provider])} · ${take.durationSeconds.toFixed(2)} seconds</p>
        ${take.scriptSource ? `<p><a href="${assetPath(take.scriptSource.assetId)}#version-${e(take.scriptSource.id)}">${e(take.scriptSource.title)} · ${e(take.scriptSource.label)}</a></p>` : ''}
        ${take.scriptHandoff ? `<p><a href="${base}/missions/${e(take.mission_id)}#task-${e(take.scriptHandoff.taskId)}">Open Screenwriter script</a>
          · SHA-256 <code class="preview-hash">${e(take.scriptHandoff.sha256)}</code></p>` : ''}
        <audio class="library-audio" controls preload="none" src="${path}/${e(take.id)}/preview" aria-label="${e(take.title)}"></audio>
        <div class="row"><a class="quiet" href="${base}/missions/${e(take.mission_id)}">Open voice mission</a>
          <form method="post" action="${path}/${e(take.id)}/library"><button class="quiet">Pin take to Library</button></form></div>
      </article>`).join('')}</section>` : ''}`, 'studio');
}

export function storyboardRenderPage(project, render, { source, board, unchanged, attached, trims, trialPanel, replay }) {
  const base = `${projectPath(project.id)}/content`;
  if (render.animatic) {
    const destination = storyboardPath(project.id, board.id, board.version) + '#sequence-actions';
    return layout('Review stand-ins', `<div class="stage-heading"><a class="back" href="${storyboardPath(project.id, source.id, source.version)}/rehearse">← Rehearsal · v${source.version}</a>
      <h1>${e(source.title)}</h1></div>
      <div class="stage-layout"><video class="review-video" controls playsinline preload="metadata" src="${base}/renders/${e(render.id)}/preview"></video>
        <section class="panel">${trialPanel ?? ''}${replay ? '<script type="module" src="/replay-render.js"></script>' : ''}
        <h2>Stand-ins · ${render.durationSeconds} seconds</h2>
        ${trims.map(({ start, end, title }, i) => `<p><strong>${clipSeconds(start)}–${clipSeconds(end)} s · ${e(title)}</strong><br>${e(stageSummary(render.animatic.shots[i]))}</p>`).join('')}
        ${attached ? `<p><a class="action" href="${destination}">Open the updated sequence</a></p>` :
          !unchanged ? `<p>The storyboard changed. <a href="${destination}">Review the current sequence</a> before making new footage.</p>` :
          `<form method="post" action="${base}/renders/${e(render.id)}/storyboard">
          <input type="hidden" name="expected" value="${board.version}"><p>Pin one MP4 to Library and fill only the empty shots in a new storyboard version. The next step is an editable rough cut.</p>
          <button class="action">Use these stand-ins</button></form>`}</section></div>`, 'studio');
  }
  const destination = `${storyboardPath(project.id, board.id, board.version)}#shot-${e(render.storyboard.shotId)}`;
  return layout('Review storyboard render', `
    <div class="hero"><a class="back" href="${base}/shots">← Blender shots</a><h1>${e(source.shot.title)}</h1>
      <p><a href="${storyboardPath(project.id, source.board.id, source.board.version)}#shot-${e(source.shot.id)}">Source storyboard · Version ${source.board.version}</a></p>
      <p class="prose">${e(source.shot.picture)}</p></div>
    <section class="panel"><h2>Finished render</h2>
      <p>${e(render.blender.scene)} · ${e(render.blender.camera)} · Frames ${render.blender.startFrame}–${render.blender.endFrame}</p>
      <video class="review-video" controls playsinline preload="metadata" src="${base}/renders/${e(render.id)}/preview"></video>
      ${attached ? `<p><a href="${destination}">Open shot with this footage</a></p>`
        : !unchanged ? '<p>The shot or frame format has changed. Pin the render to Library to use it in the updated storyboard.</p>'
        : render.durationSeconds < 0.1 ? '<p>Render at least 0.1 seconds for a storyboard clip.</p>'
        : `<form method="post" action="${base}/renders/${e(render.id)}/storyboard">
          <input type="hidden" name="expected" value="${board.version}">
          <p>This saves a new version of ${e(board.title)} with the full render selected for this shot.</p>
          <button class="action">Use render as shot footage</button></form>`}
    </section>`, 'studio');
}

function filmMissionCard({ film, endFrame, format }, task, path) {
  const quality = filmQualities[film.quality], score = film.score;
  const complete = task.run_state === 'completed';
  const active = ['queued','sending','starting','running'].includes(task.run_state);
  const count = complete ? endFrame : task.film_frames ?? 0;
  return `<p>${e(quality.label)} · ${filmDimensions(film.quality, format).join(' × ')} · ${quality.samples} samples · ${endFrame / 24} s · 24 fps</p>
    <p>Cameras start at frames ${film.starts.join(', ')}. ${score
      ? `Music from <a href="${assetPath(score.asset_id)}#version-${e(score.version_id)}">${e(score.title)} · ${e(score.label)}</a> at ${score.offsetMs / 1000} s, ${score.level}% level.` : 'Silent stereo.'}</p>
    ${active ? `<div data-film-progress="${e(path)}?filmProgress=${e(task.id)}">
      <progress aria-label="Verified frames" value="${count}" max="${endFrame}"></progress>
      <span role="status">${count} of ${endFrame} frames verified</span>
      <a href="${e(path)}">Refresh mission</a></div><script type="module" src="/film-progress.js"></script>` : ''}`;
}

function fullFilmForm(base, sequence, scope, format, scores) {
  const quality = Object.fromEntries(Object.entries(filmQualities).map(([key, value]) =>
    [key, `${value.label} · ${filmDimensions(key, format).join(' × ')} · ${value.samples} samples`]));
  return `<details class="panel"><summary>Render the full film · ${sequence.frames / 24} seconds</summary>
    <form method="post" action="${base}/content/shots" class="review">
      <input type="hidden" name="renderFilm" value="yes">
      <input type="hidden" name="versionId" value="${e(sequence.version_id)}">
      <input type="hidden" name="requestId" value="${randomUUID()}">
      <input type="hidden" name="scopeId" value="${e(scope.id)}">
      <label>Film title<input name="title" value="Three shots" maxlength="100" required></label>
      <label>Picture quality<select name="quality">${options(quality)}</select></label>
      <p>All ${sequence.frames} frames render on the Studio CPU. Try a motion study first. Full HD can take hours. You can leave this page and return to the mission.</p>
      ${scores.length ? `<label>Score<select name="scoreId">${options({ '': 'Silent stereo', ...Object.fromEntries(scores.map(track =>
        [track.version_id, `${track.title} · ${track.label}`])) })}</select></label>
        <label>Start in the music (seconds)<input type="number" name="offset" min="0" max="3600" value="0" step=".001"></label>
        <label>Music level (%)<input type="number" name="level" min="1" max="100" value="85"></label>
        <p class="muted">Choose music with at least ${sequence.frames / 24} seconds left after the start. The mix fades in and out.</p>`
        : '<p>The film will be silent. Pin a WAV or MP3 to this project to add a score.</p>'}
      <button class="action">${scope.mode === 'yolo' ? 'Run full film render' : 'Draft full film mission'}</button>
    </form></details>`;
}

export function blenderShotsPage(project, sources, renders, scope, followup, sequence, scores = [], lesson, rehearsal) {
  const format = { wide: 'landscape', tall: 'portrait', square: 'square' }[sequence?.frame];
  const base = projectPath(project.id);
  const enabled = scope?.agents.includes(blenderSpecialist.id) && scope.actions.includes('render');
  const source = followup && storyboardPath(project.id, followup.board.id, followup.board.version);
  return layout('Blender shots', `
    <div class="hero"><a class="back" href="${source ? `${source}#shot-${e(followup.shot.id)}` : `${base}/content`}">← ${source ? 'Storyboard shot' : 'Content Studio'}</a><h1>${source ? e(followup.shot.title) : 'Blender shots'}</h1>
    ${source ? `<p>Storyboard · Version ${followup.board.version} · ${e(cutFormats[followup.board.format])}</p>
      <p class="prose">${e(followup.shot.picture)}</p>` : '<p>Render a camera and frame range from a pinned Blender file.</p>'}
      <p><a href="${base}/content/moves">Rehearse a camera move</a></p></div>
    ${sequence ? `<section class="panel"><h2>Three cameras · ${sequence.frames / 24} s</h2>
      <p>${e(blenderFormats[format])} · 24 fps · Frames 1–${sequence.frames}</p>
      <p>Cameras start at frames 1, ${sequence.second_start} and ${sequence.third_start}.${enabled ? ' The preview below spans the first cut.' : ''}</p>
      <div class="row"><a class="action" href="${assetPath(sequence.asset_id)}/versions/${e(sequence.version_id)}/download">Download editable .blend</a>
      <a href="${base}/revisions/${e(sequence.revision_id)}/play">Return to the world</a></div></section>` : ''}
    ${rehearsal ? `<section class="panel"><h2>The Second Bell · ${rehearsal.side === 'off' ? 'Without music' : 'Score ' + e(rehearsal.side)}</h2>
      <p>At frame 54 the bell rings and Mina turns. Look for the moment she commits. Can you read her eyes before her shoulders move?</p>
      <p>FilmCamera follows the film. Try PlayCamera on the same frames for the other lens. These previews use the film timing and render the picture only.</p>
      <p><a href="${rehearsalPath(project.id, rehearsal.camera_message, rehearsal.score_mission)}#library-${e(rehearsal.side)}">Return to the rehearsal</a>
        · <a href="${assetPath(rehearsal.mix_asset)}#version-${e(rehearsal.mix_version)}">Listen to the six-second mix</a></p></section>` : ''}
    ${sequence && enabled ? fullFilmForm(base, sequence, scope, format, scores) : ''}
    ${lesson?.mission ? `<p><a href="${base}/missions/${e(lesson.mission)}">Resume Last Train · Practice framing</a></p>` :
      lesson?.available && enabled ? `<details class="panel engine-study"${!sources.length ? ' open' : ''}>
        <summary>Practice framing with Last Train</summary>
        <p>A suitcase is left behind as a train pulls away. Can you show what time it is without losing sight of the case?</p>
        <p>Blender will make a private, editable station scene and pin it to this project. Start with four frames. Mark frame 4 and ask the camera crew about the clock.</p>
        <form action="${base}/content/shots/practice" method="post">
          <input type="hidden" name="scopeId" value="${scope.id}">
          <button class="action">${scope.mode === 'yolo' ? 'Create scene and render now' : 'Create scene and draft render'}</button>
        </form></details>` : ''}
    <section class="panel"><h2>Draft a shot</h2>
      ${!enabled ? `<p><a href="${base}/missions?agents=1#scope">Allow Render for the Blender Camera and Shots Specialist</a>.</p>`
        : sources.length ? `<form class="review" method="post" action="${base}/content/shots">
          ${source ? `<input type="hidden" name="boardId" value="${e(followup.board.id)}">
            <input type="hidden" name="boardVersion" value="${followup.board.version}">
            <input type="hidden" name="shotId" value="${e(followup.shot.id)}">` : sequence
            ? '<label>Shot title<input name="title" maxlength="100" value="First cut" required></label>' : rehearsal
            ? '<label>Shot title<input name="title" maxlength="100" value="The Second Bell · The turn" required></label>'
            : input('title', 'Shot title', 100)}
          <label>Pinned Blender version<select name="versionId">${options(Object.fromEntries(sources.map(source =>
            [source.version_id, `${source.title} · ${source.label}`])), sequence?.version_id ?? rehearsal?.scene_version)}</select></label>
          <label>Scene name (optional)<input name="scene" maxlength="128" placeholder="Use the saved scene"></label>
          <label>Camera name (optional)<input name="camera" maxlength="128" placeholder="Use the scene camera"${rehearsal ? ' value="FilmCamera"' : ''}></label>
          <label><input type="checkbox" name="timelineCameras" value="yes"${sequence ? ' checked' : ''}> Follow timeline camera cuts (leave camera name blank)</label>
          ${source ? '' : `<label>Frame format<select name="format">${options(blenderFormats, format)}</select></label>`}
          <label>First frame<input name="startFrame" type="number" min="1" max="9999" step="1" value="${sequence ? sequence.second_start - 12 : rehearsal ? 54 : 1}" required></label>
          <label>Last frame<input name="endFrame" type="number" min="1" max="9999" step="1" value="${sequence ? sequence.second_start + 11 : rehearsal ? 77 : 24}" required></label>
          <p class="muted">Use a packed scene and up to ${maxBlenderFrames} frames. The CPU preview has at least eight minutes to run. Longer shots can run for up to 49 minutes.</p>
          <button class="action">Draft render mission</button></form>`
        : '<p>Pin an exact .blend version from the <a href="/studio/library?kind=model">Library</a>.</p>'}
    </section>
    ${renders.length ? `<section class="feedback"><h2>Finished shots</h2>
      ${renders.map(render => `<article class="panel revision" id="render-${e(render.id)}"><h3>${e(render.title)}</h3>
        ${render.blender.film ? `<p>Full film · ${render.width} × ${render.height} · ${render.durationSeconds} s · ${e(render.blender.film.score?.title ?? 'Silent stereo')}</p>` : ''}
        <p class="muted">${e(render.blender.scene)} · ${e(render.blender.camera)} · Frames ${render.blender.startFrame}–${render.blender.endFrame} · Blender ${e(render.blender.version)}</p>
        ${render.blender.cuts?.length > 1 ? `<p>${render.blender.cuts.map(cut => `Frame ${cut.frame} · ${e(cut.camera)}`).join(' → ')}</p>` : ''}
        <video class="review-video" controls playsinline preload="none" src="${base}/content/renders/${e(render.id)}/preview"></video>
        <div class="row"><a class="quiet" href="${base}/missions/${e(render.mission_id)}">Render mission</a>
        <a class="action" href="${base}/content/renders/${e(render.id)}/direction">Direct this shot</a>
        ${render.storyboard ? `<a class="quiet" href="${base}/content/renders/${e(render.id)}/storyboard">Review for storyboard</a>` : ''}
        <a class="quiet" href="${base}#${render.revision_id ? `revision-${e(render.revision_id)}` : 'revisions'}">${render.revision_id ? 'Open revision' : 'Add to revision queue'}</a>
        ${render.blender.film ? `<a class="quiet" download="gamebrain-film.mp4" href="${base}/content/renders/${e(render.id)}/preview">Download MP4</a>
          <form method="post" action="${base}/content/renders/${e(render.id)}/library">
            <input type="hidden" name="sha256" value="${e(render.preview.sha256)}">
            <button class="quiet">Pin film to Library</button>
            <button class="quiet" name="next" value="trailer">Pin and open trailer draft</button>
          </form>` : `<form method="post" action="${base}/content/renders/${e(render.id)}/library"><button class="quiet">Pin shot to Library</button></form>`}</div>
      </article>`).join('')}</section>` : ''}`, 'studio');
}

function blenderSourceLink(source) {
  return `<a href="${assetPath(source.asset_id)}#version-${e(source.version_id)}">${e(source.title)} · ${e(source.label)}</a>`;
}

export function blenderModelsPage(project, sources, models, scope, motions = []) {
  const base = projectPath(project.id);
  const path = `${base}/content/models`;
  const enabled = scope?.agents.includes(blenderModelSpecialist.id) && scope.actions.includes('build');
  return layout('Blender models', `<div class="hero"><a class="back" href="${base}/content">← Content Studio</a>
    <h1>Blender models</h1><p>Export a collection from a pinned Blender version as one portable GLB.</p></div>
    <div class="detail-grid studio-grid"><section class="panel"><h2>Draft a model export</h2>
      ${!enabled ? `<p><a href="${base}/missions?agents=1#scope">Allow Build for the Blender Build Specialist</a>.</p>`
        : sources.length ? `<form method="post" action="${path}">
          ${input('title', 'Model title', 100)}
          <label>Pinned Blender version<select name="versionId" required>${options(Object.fromEntries(sources.map(source =>
            [source.version_id, `${source.title} · ${source.label}`])))}</select></label>
          <label>Scene name (optional)<input name="scene" maxlength="128" placeholder="Saved active scene"></label>
          ${input('collection', 'Collection name', 128)}
          <div class="scope-actions"><label><input type="checkbox" value="yes" name="animations" checked> Export supported animation</label></div>
          <p class="muted">Pack external assets and include the model’s parents and armatures in the collection.</p>
          ${motions.length ? `<details><summary>Retarget a SOMA motion</summary><div class="panel">
            <label for="retarget-motion-version">Pinned motion</label><select id="retarget-motion-version" name="motionVersionId">
              <option value="">Choose a motion</option>${options(Object.fromEntries(motions.map(motion =>
                [motion.id, `${motion.title} · ${motion.motion_tool}`])))}</select>
            <label>Target armature<input name="targetArmature" maxlength="128"></label>
            <label>Bone map<textarea name="boneMap" maxlength="16000" rows="4" placeholder="Hips = Pelvis"></textarea></label>
            <p class="muted">Enter one source and target bone pair per line. Use a skinned armature without constraints or drivers, and map target bones that inherit parent rotation.</p>
            <label>Source travel bone<input name="sourceRoot" maxlength="128" placeholder="Hips"></label>
            <label>Target root bone<input name="targetRoot" maxlength="128"></label>
            <label>Root travel scale<input type="number" name="travelScale" min="0" max="4" step="0.001" placeholder="1"></label>
            <p class="muted">Use 1 to keep root travel in meters on a parentless target bone. Set 0 and leave both travel bones blank to export in place.</p>
          </div></details>` : `<p><a href="${base}/content/motion">Import a SOMA motion for retargeting</a></p>`}
          <button class="action">Draft Blender model export</button></form>`
          : '<p><a href="/studio/library">Pin a packed .blend version from Library</a>.</p>'}
    </section><section class="panel"><h2>Finished exports</h2>
      ${models.length ? `<ul class="index">${models.map(model => `<li class="project-row" id="model-${e(model.id)}"><div>
        <h3>${e(model.title)}</h3><p class="muted">${e(model.blender.scene)} · ${e(model.blender.collection)} · Blender ${e(model.blender.version)}</p>
        <p>${formatBytes.format(model.blender.meshes)} ${model.blender.meshes === 1 ? 'mesh' : 'meshes'} ·
          ${formatBytes.format(model.blender.triangles)} ${model.blender.triangles === 1 ? 'triangle' : 'triangles'} ·
          ${formatBytes.format(model.blender.animations)} ${model.blender.animations === 1 ? 'animation' : 'animations'}</p>
        <p>Blender source ${blenderSourceLink(model.source)}</p>
        ${model.motion ? `<p>Motion source ${blenderSourceLink(model.motion)} · ${e(model.blender.motion.name)}</p>` : ''}</div>
        <div class="row"><a class="quiet" href="${path}/${e(model.id)}/download">Download GLB</a>
          <a class="quiet" href="${base}/missions/${e(model.mission_id)}">Build mission</a>
          <form method="post" action="${path}/${e(model.id)}/library"><button class="quiet">Pin model to Library</button></form></div></li>`).join('')}</ul>`
        : '<p class="muted">Completed model exports appear here.</p>'}
    </section></div>`, 'studio');
}

function trimFields(clip = { start_ms: 0, end_ms: 1000 }) {
  return `<label>Start (seconds)<input type="number" name="start" min="0" max="3600" step="0.001" value="${clipSeconds(clip.start_ms)}" required></label>
    <label>End (seconds)<input type="number" name="end" min="0.1" max="3600" step="0.001" value="${clipSeconds(clip.end_ms)}" required></label>`;
}

function shotSource(base,source,clip,span,rate) {
  if(!source)return '';
  const {board,version,shot,number,title,take,logged,mark,review,slate,revision,latest,set,start,end}=source;
  const log=base+'/content/takes/'+board+'/'+logged+'/'+shot;
  const timing=clip.start_ms===start&&clip.end_ms===end?'':` · Original trim ${clipSeconds(start)}–${clipSeconds(end)} s`;
  // Mirror the rounded picture boundaries used by screenedMoment.
  const time=Math.round(span.first*1000/rate)+mark-clip.start_ms;
  const cue=mark==null?'':mark<clip.start_ms||mark>=clip.end_ms?' · Mark outside this trim':
    time>=Math.round(span.until*1000/rate)?` · Mark past the last frame at ${rate} fps`:
      ` · Mark at ${clipSeconds(time)} s in cut · ${rate} fps`;
  return `<div data-shot-source>
    <a href="${base}/content/storyboards/${board}/${version}#shot-${e(shot)}">Shot ${number} · <bdi>${e(title)}</bdi> · Board v${version}</a>
    ${take?` · <a href="${e(log)}#${review?'decision-'+review:'take-'+take}">${e(slate)}${revision?' · Decision '+revision:''}</a>
      ${source.stage==='test'?' · Motion test':''}${source.decision?' · '+takeLabels[source.decision]:' · Unreviewed'}${latest>revision?' · Newer review available':''}`:''}
    ${set?` · <a href="${base}/content/references/${set}#review">Original references</a>`:''}
    ${timing||cue?`<br><small class="muted">${(timing+cue).slice(3)}</small>`:''}
  </div>`;
}

function cutClips(base,path,clips,sources,rate){
  const clock=editClock(clips,rate);
  return clips.map((clip,index)=>{
    const origin=shotSource(base,sources?.get(clip.id),clip,clock.shots[index],rate);
    return cutClip(clip,index,clips.length,path,origin);
  }).join('');
}

function cutClip(clip, index, count, path, origin) {
  const action = `${path}/clips/${e(clip.id)}`;
  return `<li class="panel revision"><h3><a href="${assetPath(clip.asset_id)}#version-${e(clip.version_id)}">${e(clip.title)}</a></h3>
    ${origin}<p class="muted">${e(clip.label)} · ${clipSeconds(clip.start_ms)}–${clipSeconds(clip.end_ms)} seconds</p>
    <form class="row" method="post">
      <button class="quiet" formaction="${action}/up" ${index === 0 ? 'disabled' : ''}>Move up</button>
      <button class="quiet" formaction="${action}/down" ${index === count - 1 ? 'disabled' : ''}>Move down</button>
      <button class="quiet" formaction="${action}/remove">Remove clip</button>
    </form>
    <details><summary>Edit trim</summary><form method="post" action="${action}/trim">
      ${trimFields(clip)}<button class="quiet">Save trim</button></form></details></li>`;
}

function audioCueForm(path, audioOptions, cue) {
  const time = (name, label, value, min = 0) =>
    `<label>${label}<input type="number" name="${name}" min="${min}" max="3600" step="0.001" value="${clipSeconds(value)}" required></label>`;
  const action = cue ? path + '/' + e(cue.id) + '/save' : path;
  return `<form method="post" action="${action}">
    <label>Audio version<select name="versionId">${options(audioOptions, cue?.version_id)}</select></label>
    <label>Type<select name="kind">${options(audioCueKinds, cue?.kind)}</select></label>
    ${time('at', 'Position in cut (seconds)', cue?.at_ms ?? 0)}
    ${time('start', 'Start in source (seconds)', cue?.start_ms ?? 0)}
    ${time('end', 'End in source (seconds)', cue?.end_ms ?? 1000, 0.1)}
    <label>Level (%)<input type="number" name="level" min="1" max="100" step="1" value="${cue?.level ?? 30}" required></label>
    ${time('fadeIn', 'Fade in (seconds)', cue?.fade_in_ms ?? 0)}
    ${time('fadeOut', 'Fade out (seconds)', cue?.fade_out_ms ?? 0)}
    <button class="quiet">${cue ? 'Save cue' : 'Add cue'}</button>
  </form>`;
}

function audioCueEvidence(cue) {
  return `${e(audioCueKinds[cue.kind])} · <a href="${assetPath(cue.asset_id)}#version-${e(cue.version_id)}">${e(cue.title)} · ${e(cue.label)}</a>
    <p class="muted">At ${clipSeconds(cue.at_ms)} s · Source ${clipSeconds(cue.start_ms)}–${clipSeconds(cue.end_ms)} s · Level ${cue.level}% ·
      Fades ${clipSeconds(cue.fade_in_ms)} s in / ${clipSeconds(cue.fade_out_ms)} s out</p>`;
}

export function tripoModelsPage(project, ready, models, scope) {
  const base = projectPath(project.id);
  const path = base + '/content/tripo';
  const enabled = scope?.agents.includes(tripoSpecialist.id) && scope.actions.includes('build');
  return layout('Generate a 3D model', `<div class="hero"><a class="back" href="${base}/content">← Content Studio</a>
    <h1>Generate a 3D model</h1><p>Use Tripo to make a textured GLB for this project.</p></div>
    <div class="detail-grid studio-grid"><section class="panel"><h2>New Tripo request</h2>
      ${!ready ? '<p>Configure an owner-only Tripo API key file on the Studio host.</p>'
        : !enabled ? `<p><a href="${base}/missions?agents=1#scope">Allow Build for the Tripo specialist</a>.</p>`
        : `<form method="post" action="${path}">
          ${input('title', 'Model title', 100)}
          ${area('prompt', 'Model prompt', tripoPromptLimit)}
          <label>Target triangle count<select name="faceLimit">${options(tripoFaceLimits, '50000')}</select></label>
          <p class="muted">Describe the shape, material, style and scale. Tripo H3.5 Preview generates one model with standard PBR textures.</p>
          <button class="action">Review Tripo mission</button></form>`}
    </section><section class="panel"><h2>Generated models</h2>
      ${models.length ? `<ul class="index">${models.map(model => `<li class="project-row" id="model-${e(model.id)}">
        <div><h3>${e(model.title)}</h3><p class="muted">${formatBytes.format(model.counts.triangles)} triangles ·
          ${formatBytes.format(model.counts.images)} embedded images · ${e(model.version)}</p></div>
        <div class="row"><a class="quiet" href="${path}/${e(model.id)}/download">Download GLB</a>
          <a class="quiet" href="${base}/missions/${e(model.mission_id)}">Build mission</a>
          <form method="post" action="${path}/${e(model.id)}/library"><button class="quiet">Pin model to Library</button></form></div>
      </li>`).join('')}</ul>` : '<p class="empty">No generated models yet.</p>'}
    </section></div>`, 'studio');
}

export function flowMediaPage(project, ready, imports) {
  const base = projectPath(project.id);
  return layout('Google Flow media', `<div class="hero"><a class="back" href="${base}/content">← Content Studio</a>
    <h1>Google Flow media</h1>
    <p>Bring downloaded Flow footage, stills and audio into ${e(project.title)}.</p>
    <a class="quiet" href="https://labs.google/fx/tools/flow" rel="noreferrer" target="_blank">Open Google Flow ↗</a></div>
    <div class="detail-grid studio-grid"><section class="panel"><h2>Import into Library</h2>
      ${ready ? `<form method="post" enctype="multipart/form-data" action="${base}/content/flow">
        ${input('title', 'Asset title', 120)}
        <label>Flow media<input type="file" name="media" accept=".mp4,.jpg,.jpeg,.wav" required></label>
        <label>Takeout metadata (optional)<input type="file" name="metadata" accept=".json"></label>
        <p class="muted">Choose an MP4, JPEG or WAV up to 128 MiB. If you used Takeout, select the matching <code>_metadata.json</code> file up to 256 KiB.</p>
        <label>Credit (optional)<input name="credit" maxlength="200"></label>
        <label>Usage rights (optional)<input name="rights" maxlength="400"></label>
        <button class="action">Import and pin</button>
      </form>` : '<p>Install FFmpeg on the Studio host to import Flow media.</p>'}
    </section><section><h2>Imported media</h2>
      ${imports.length ? `<ul class="index">${imports.map(item => `<li class="project-row" id="flow-${e(item.id)}">
        <div><h3><a href="${assetPath(item.asset_id)}#version-${e(item.id)}">${e(item.title)}</a></h3><p class="muted">${e(item.filename)}</p></div>
        ${item.metadata_asset ? `<a href="${assetPath(item.metadata_asset)}#version-${e(item.metadata_version)}">Flow metadata</a>` : ''}
      </li>`).join('')}</ul>` : '<p class="empty">No Flow media imported yet.</p>'}
      <p><a href="${base}/content">Open cuts in Content Studio</a></p>
    </section></div>`, 'studio');
}

export function earthCamerasPage(project, ready, cameras) {
  const base = projectPath(project.id);
  const path = base + '/content/earth-camera';
  return layout('Google Earth cameras', `<div class="hero"><a class="back" href="${base}/content">← Content Studio</a>
    <h1>Google Earth cameras</h1>
    <p>Convert an Earth Studio camera and its track points to a metric Blender scene for ${e(project.title)}.</p>
    <p>Use the tracking file for the shot. Don’t reconstruct models or copy textures from Google Earth imagery.
      Build the ground from <a href="${base}/content/terrain">separate elevation data</a> and use
      <a href="${base}/content/city">your own building footprints or an original district</a>. Check the rights for each layer.</p>
    <div class="row"><a class="quiet" href="https://earth.google.com/studio/docs/advanced-features/3d-camera-export/" rel="noreferrer" target="_blank">Earth Studio export guide ↗</a>
    <a class="quiet" href="https://about.google/brand-resource-center/products-and-services/geo-guidelines/" rel="noreferrer" target="_blank">Google’s usage guidelines ↗</a></div></div>
    <div class="detail-grid studio-grid"><section class="panel earth-desk" data-earth-preview>
      <h2>Check the shot</h2>
      <p class="muted">Export 3D Tracking Data as JSON in Earth Studio. Include the camera and your track points. Choose Global coordinates or use a Local origin with its geographic position.</p>
      ${ready?`<form method="post" enctype="multipart/form-data" action="${path}">`:''}
        <label>3D tracking JSON<input type="file" data-earth-file${ready?' name="tracking" required':''} accept=".json"></label>
        <p class="muted">Up to 12 MiB. The preview stays on this device.${ready?' The file goes to Studio when you create the Blender scene.':''}</p>
        <p role="status" data-earth-status></p>
        <section class="earth-monitor" data-earth-monitor hidden aria-label="Shot preview">
          <h3 data-earth-type></h3><p data-earth-anchor></p>
          <canvas width="640" height="354" data-earth-map role="img" aria-label="Overhead camera path in teal, facing north up. The selected track point is gold."></canvas>
          <label><span data-earth-clock></span><input type="range" min="1" max="1" data-earth-frame aria-label="Camera frame"></label>
          <p data-earth-height></p><p data-earth-detail></p>
          <div data-earth-target hidden>
            <label>Track point<select data-earth-point></select></label>
            <canvas width="640" height="360" role="img" aria-label="Selected point projected onto the film frame" data-earth-view></canvas>
            <p data-earth-distance></p><p data-earth-count></p>
            <button type="button" class="quiet" data-earth-best>Best framing</button>
            <p>Find the frame closest to center. Buildings and terrain can still hide this point.</p>
          </div>
        </section>
        ${ready?`${input('title', 'Scene title', 100)}
        <label>Credit (optional)<input name="credit" maxlength="200"></label>
        <label>Usage rights (optional)<input name="rights" maxlength="400"></label>
        <button class="action">Create Blender scene and pin</button>
      </form>`:'<p>Configure native Blender on the Studio host to import Earth Studio cameras.</p>'}
      <script type="module" src="/earth-preview.mjs"></script>
    </section><section><h2>Camera scenes</h2>
      ${cameras.length ? `<ul class="index">${cameras.map(camera => `<li class="project-row" id="earth-${e(camera.id)}">
        <div><h3><a href="${assetPath(camera.asset_id)}#version-${e(camera.id)}">${e(camera.title)}</a></h3>
          <p class="muted">${formatBytes.format(camera.frames)} frames at ${e(camera.rate)} fps · ${formatBytes.format(camera.track_points)} track points</p></div>
        <div class="row"><a class="quiet" href="${assetPath(camera.asset_id)}/versions/${e(camera.id)}/download">Download Blender scene</a>
          <a href="${base}/content/terrain?camera=${e(camera.id)}">Build terrain for this camera</a>
          <a href="${base}/content/terrain?source=usgs&amp;camera=${e(camera.id)}">Download USGS terrain for this camera</a>
          <a href="${base}/content/terrain?source=copernicus&amp;camera=${e(camera.id)}">Download Copernicus terrain for this camera</a>
          <a href="${base}/content/terrain?source=etopo&amp;camera=${e(camera.id)}">Download NOAA coastal relief for this camera</a>
          <a href="${assetPath(camera.source_asset)}#version-${e(camera.source_version)}">Original tracking JSON</a></div>
      </li>`).join('')}</ul>` : '<p class="empty">No Earth Studio cameras imported yet.</p>'}
    </section></div>`, 'studio');
}

export function terrainPage(project, ready, cameras, tiles, selected, source, recipe = null, region = []) {
  const base = projectPath(project.id);
  const path = base + '/content/terrain';
  const generated = source === 'procedural';
  const usgs = source === 'usgs';
  const copernicus = source === 'copernicus';
  const etopo = source === 'etopo';
  const downloaded = usgs || copernicus || etopo;
  const providers = { 'usgs-3dep': 'USGS 3DEP · ', 'copernicus-glo30': 'Copernicus GLO-30 · ', 'copernicus-glo90': 'Copernicus GLO-90 · ',
    'noaa-etopo-2022': 'NOAA ETOPO · ' };
  const cameraOptions = Object.fromEntries(cameras.map(camera => [camera.id, camera.title]));
  const cameraQuery = selected ? '&amp;camera=' + e(encodeURIComponent(selected)) : '';
  const activeTab = 'aria-current="page"';
  const cameraUnavailable = selected && !Object.hasOwn(cameraOptions, selected);
  const coordinates = selected ? null : recipe?.anchor;
  const grid = recipe?.grid;
  const span = grid && grid.metersPerSample * (grid.columns - 1);
  const generator = recipe?.source.generator;
  const decimal = (value, fallback = '') => e(value === undefined ? fallback : value.toFixed(9).replace(/\.?0+$/u, ''));
  const regionLink = new URLSearchParams();
  if (region.length > 1) {
    regionLink.set('terrain', region[0].id);
    for (const tile of region.slice(1)) regionLink.append('companion', tile.id);
  }
  return layout('Geographic terrain', `<div class="hero"><a class="back" href="${base}/content">← Content Studio</a>
    <h1>Geographic terrain</h1><p>Build editable landscapes from real elevation or a terrain seed.</p>
    <div class="row"><a class="quiet" href="${base}/content/earth-camera">Google Earth cameras</a>
      <a class="quiet" href="https://apps.nationalmap.gov/downloader/" rel="noreferrer" target="_blank">USGS elevation data ↗</a></div></div>
    ${regionLink.size ? `<section class="panel" id="terrain-region"><h2>Terrain region pinned</h2>
      <p>${region.length} editable terrain scenes and engine kits are in the project Library.</p>
      <div class="row"><a class="action" href="${base}/content/environment?${e(regionLink.toString())}">Use region in Weather and water</a>
        <a href="${base}/content/city?${e(new URLSearchParams(region.map(tile => ['region', tile.id])).toString())}">Build city across this region</a></div>
    </section>` : ''}
    <div class="detail-grid studio-grid"><section class="panel"><h2>Build terrain</h2>
      <nav class="row" aria-label="Terrain source">
        <a href="${path}?source=elevation${cameraQuery}" ${source === 'elevation' ? activeTab : ''}>Import elevation</a>
        <a href="${path}?source=usgs${cameraQuery}" ${usgs ? activeTab : ''}>Download USGS elevation</a>
        <a href="${path}?source=copernicus${cameraQuery}" ${copernicus ? activeTab : ''}>Download Copernicus elevation</a>
        <a href="${path}?source=etopo${cameraQuery}" ${etopo ? activeTab : ''}>Download NOAA coastal relief</a>
        <a href="${path}?source=procedural${cameraQuery}" ${generated ? activeTab : ''}>Generate terrain</a>
      </nav>
      ${ready ? `<form method="post" enctype="multipart/form-data" action="${path}?source=${e(source)}${cameraQuery}">
        ${input('title', 'Terrain title', 100)}
        ${generated ? '<input type="hidden" name="mode" value="procedural">' : usgs ? `
          <input type="hidden" name="mode" value="usgs">
          <p class="muted">Studio sends the selected bounds to the USGS 3D Elevation Program for the contiguous United States and pins the returned GeoTIFF.</p>` : copernicus ? `
          <input type="hidden" name="mode" value="copernicus">
          <label>Copernicus dataset<select name="dataset">${options(copernicusOptions, 'glo30')}</select></label>
          <p class="muted">Download the public geocells that cover your region. Copernicus measures the surface, including roofs and vegetation. Use GLO-90 if the 30 m tiles are unavailable.</p>` : etopo ? `
          <input type="hidden" name="mode" value="etopo">
          <p class="muted">Build land and seafloor from NOAA ETOPO 2022. Studio requests the selected extent on a 15-arc-second grid, roughly 460 m north to south.</p>` : `
          <label>Elevation GeoTIFF<input type="file" name="elevation" accept=".tif,.tiff" required></label>
          <p class="muted">Use a georeferenced elevation raster in metres, up to 64 MiB.</p>`}
        <label>Earth Studio camera<select name="cameraVersion">
          <option value="">Use coordinates below</option>${cameras.map(camera=>
            `<option value="${e(camera.id)}" data-tracking="${assetPath(camera.source_asset)}/versions/${e(encodeURIComponent(camera.source_version))}/download"${camera.id===selected?' selected':''}>${e(camera.title)}</option>`).join('')}
          ${cameraUnavailable ? `<option selected value="${e(selected)}">Saved camera unavailable</option>` : ''}</select></label>
        ${cameraUnavailable ? '<p class="error">Pin the camera scene and its tracking JSON to use this camera.</p>' : ''}
        <div class="row"><label>Origin latitude<input type="number" name="latitude" step="any" min="-89.99" max="89.99" value="${decimal(coordinates?.latitude)}"></label>
          <label>Origin longitude<input type="number" name="longitude" step="any" min="-180" max="180" value="${decimal(coordinates?.longitude)}"></label></div>
        <p class="muted">${generated ? 'Use a camera or coordinates to place the landscape. Leave both blank for a fictional landscape at 0°, 0°.'
          : 'Leave latitude and longitude blank to use the selected camera’s ground origin.'}</p>
        <div class="row"><label>West edge (m)<input name="west" type="number" step="any" value="${decimal(grid?.westMeters, -500)}" required></label>
          <label>South edge (m)<input name="south" type="number" step="any" value="${decimal(grid?.southMeters, -500)}" required></label></div>
        <div class="row"><label>Tile width (m)<input name="span" type="number" min="16" max="20000" step="any" value="${decimal(span, 1000)}" required></label>
          <label>Grid size<select name="samples">${options(terrainGridSizes, String(grid?.columns ?? 129))}</select></label></div>
        <div class="row"><label>Tile columns<select name="tileColumns">${options(terrainRegionSizes, '1')}</select></label>
          <label>Tile rows<select name="tileRows">${options(terrainRegionSizes, '1')}</select></label></div>
        <p class="muted">A region extends east and north from the west and south edges. One column and one row build a single tile.</p>
        ${cameras.length?`<details class="flight-placement" data-flight-plan hidden>
          <summary>Place terrain under the shot</summary>
          <p>Check the area beneath the camera. The map uses your pinned tracking file. It does not request elevation or show what the lens can see.</p>
          <div data-flight-controls hidden>
            <p data-flight-origin></p>
            <label data-flight-markers>Focus<select data-flight-point></select></label>
            <canvas width="640" height="390" role="img" aria-label="Terrain grid with the flight in teal and selected landmark in gold, north up" data-flight-map></canvas>
            <label><span data-flight-clock></span><input data-flight-frame type="range" min="1" max="1" aria-label="Camera frame"></label>
            <p data-flight-where></p><p data-flight-check></p>
            <p data-flight-report></p>
            <div class="row">
              <button class="quiet" type="button" data-flight-center>Center on frame</button>
              <button class="quiet" type="button" data-flight-fit>Fit whole flight</button>
              <button class="quiet" type="button" data-flight-undo hidden>Undo placement</button>
            </div>
            <p>Center keeps tile width. Fit adjusts it for the whole flight and your focus. Review the west and south edges above.</p>
            <p class="error" data-flight-conflict hidden>Clear the manual latitude and longitude before using the camera origin.</p>
          </div>
          <p role="status" data-flight-note></p>
        </details>
        <script type="module" src="/terrain-framing.mjs"></script>`:''}
        ${generated ? `<div class="row"><label>Landform<select name="landform">${options(terrainLandforms, generator?.landform ?? 'coast')}</select></label>
          <label>Terrain seed<input name="seed" type="number" value="${e(generator?.seed ?? 31415)}" min="0" max="4294967295" step="1" required></label></div>
        <div class="row"><label>Landform scale (m)<input name="scale" type="number" value="${decimal(generator?.scaleMeters, 570)}" min="32" max="40000" step="any" required></label>
          <label>Base elevation (m)<input name="elevationBase" type="number" value="${decimal(generator?.baseElevationMeters, 12)}" min="-1000" max="6000" step="any" required></label>
          <label>Relief (m)<input name="relief" type="number" value="${decimal(generator?.reliefMeters, 80)}" min="1" max="3000" step="any" required></label></div>
        <label>Generated terrain usage rights<input name="rights" maxlength="400" value="${e(recipe?.source.rights ?? 'Original project geometry')}" required></label>` : `
        <div class="row">${downloaded ? `<p>Source elevation datum · ${usgs ? 'NAVD88' : 'EGM2008'}</p>` :
          '<label>Source vertical datum<input name="verticalDatum" placeholder="NAVD88" maxlength="100" required></label>'}
          <label>Vertical offset (m)<input name="verticalOffset" type="number" value="0" step="0.001" min="-1000" max="1000" required></label></div>
        <p class="muted">Studio adds the offset to source heights. Enter a measured correction when matching a different reference surface.</p>
        <div class="row"><label>Heightmap minimum (m)<input name="heightMin" type="number" step="0.001"></label>
          <label>Heightmap maximum (m)<input name="heightMax" type="number" step="0.001"></label></div>
        <p class="muted">Leave both blank to use one heightmap range across the selected region. Set both to match an existing tile.</p>
        ${downloaded ? '' : `${input('credit', 'Elevation credit', 200)}
          ${input('rights', 'Elevation usage rights', 400)}
          <label>Elevation source URL (optional)<input name="sourceUrl" type="url" maxlength="2048"></label>`}`}
        <button class="action">${generated ? 'Generate terrain and pin' : usgs ? 'Download USGS terrain and pin' :
          copernicus ? 'Download Copernicus terrain and pin' : etopo ? 'Download NOAA relief and pin' : 'Build terrain and pin'}</button>
      </form>` : '<p>Configure native Blender and Python with Rasterio on the Studio host.</p>'}
    </section><section><h2>Terrain tiles</h2>
      ${tiles.length ? `<ul class="index">${tiles.map(tile => `<li class="project-row" id="terrain-${e(tile.id)}">
        <div><h3><a href="${assetPath(tile.asset_id)}#version-${e(tile.id)}">${e(tile.title)}</a></h3>
          <p class="muted">${e(tile.receipt.grid.rows)} × ${e(tile.receipt.grid.columns)} samples · ${tile.receipt.source.generator ?
            `${e(terrainLandforms[tile.receipt.source.generator.landform])} · Seed ${e(tile.receipt.source.generator.seed)}` :
            `${e(providers[tile.receipt.source.provider] ?? '')}${e(tile.receipt.source.verticalDatum)}`}</p></div>
        <div class="row">
          <a class="quiet" href="${assetPath(tile.asset_id)}/versions/${e(tile.id)}/download">Download Blender terrain</a>
          <a href="${assetPath(tile.kit_asset)}/versions/${e(tile.kit_version)}/download">Download terrain kit</a>
          <a href="${base}/content/city?terrain=${e(tile.id)}">Build city on this terrain</a>
          <a href="${base}/content/environment?terrain=${e(tile.id)}">Use terrain in a weather scene</a>
          <a href="${base}/scout?site=tile-${e(tile.id)}">Scout this terrain</a>
          ${tile.receipt.source.kind === 'procedural' ? `<a href="${path}?source=procedural&amp;tile=${e(tile.id)}">Reuse terrain recipe</a>` : ''}
          ${tile.receipt.camera ? `<a href="${assetPath(tile.receipt.camera.sceneAsset)}#version-${e(tile.receipt.camera.sceneVersion)}">Source camera</a>` : ''}
        </div></li>`).join('')}</ul>` : '<p class="empty">No terrain imported yet.</p>'}
    </section></div>`, 'studio');
}

function courseEditor(path, draft) {
  const bounds = flightBounds(draft.geography);
  if (!bounds) return '<p>Rebuild the environment with a flight map to design a time trial.</p>';
  return `<fieldset class="environment-keyframes" data-course-editor data-bounds="${e(JSON.stringify(bounds))}"
      data-map="${draft.geography?.flightMap ? path + '/' + e(draft.id) + '/course-map' : ''}">
    <legend>Gameplay</legend>
    <label><input type="checkbox" name="flightGame" value="yes"> Add a flight time trial</label>
    <div hidden data-course-settings>
      <label>Course title<input name="courseTitle" maxlength="60" value="Sky Relay"></label>
      <label>Time allowance<select name="coursePace"><option value="easy">Relaxed</option>
        <option value="normal" selected>Standard</option><option value="expert">Expert</option></select></label>
      <p>Fly through the numbered beacons in order. Weather affects steering. Players can leave the trial to explore.</p>
      <p class="muted">North is up. Tap the map to add a checkpoint or edit its east and north coordinates in metres from launch.</p>
      <canvas width="820" height="440" aria-label="Flight route with numbered checkpoints"></canvas>
      <p class="muted" data-map-note></p>
      <p role="status" data-course-summary></p>
      <div class="row"><button type="button" class="quiet" data-course-clear>Clear route</button>
        <button type="button" class="quiet" data-course-reset>Starter circuit</button></div>
      <div data-course-points></div>
      <button type="button" class="quiet" data-course-add>Add checkpoint</button>
      <input type="hidden" name="courseGates" value="${e(JSON.stringify(starterGates(bounds)))}">
    </div>
  </fieldset>`;
}

function weatherDirection(base, draft, scope) {
  if (!scope) return `<p><a href="${base}/missions?agents=1#scope">Allow Plan for Local specialist conversations</a> to direct a weather pass.</p>`;
  return `<form method="post" action="${base}/content/environment/${e(draft.id)}/direct">
    <input type="hidden" name="scopeId" value="${e(scope.id)}">
    <input type="hidden" name="requestId" value="${randomUUID()}">
    <h3>Direct a weather pass</h3>
    <p>Weather, Wind and Water will score a new ${e(draft.profile.keyframes.at(-1).at)} s timeline for the saved version of <strong>${e(draft.title)}</strong>. Save any edits first.</p>
    <label>What should happen?
      <textarea name="direction" rows="2" maxlength="${specialistMessageLimit}" required placeholder="Start glassy. Hide the skyline in a sudden squall halfway through, then let the swell linger."></textarea>
    </label>
    <button class="action">${scope.mode === 'yolo' ? 'Run weather pass' : 'Draft weather mission'}</button>
    <p class="muted">${scope.mode === 'yolo' ? 'YOLO runs the three local specialists immediately.' : 'Review the three assignments before running.'} You decide whether to save the result.</p>
  </form>`;
}

export function environmentPage(project, configured, drafts, draft, tiles, terrain, cities, district, companions = [], browserReady = false, fits = [], { preview, scope } = {}) {
  const base = projectPath(project.id);
  const path = base + '/content/environment';
  const fittedOperator = draft?.profile?.garment?.sceneVersion;
  const fittingChoices = Object.fromEntries(fits.filter(run => run.sources_pinned && liveFittingInputs(run.receipt.generation))
    .map(run => [run.id, run.title]));
  if (fittedOperator && !Object.hasOwn(fittingChoices, fittedOperator)) fittingChoices[fittedOperator] = 'Unavailable pinned fitting';
  const placement = terrain ? null : draft?.geography?.placement;
  const source = terrain?.id ?? placement?.terrainVersion;
  const selectedCity = district?.id ?? placement?.cityVersion;
  const districts = [...cities];
  if (selectedCity && !districts.some(city => city.id === selectedCity)) {
    districts.unshift(district ?? { id: selectedCity, title: draft.geography.city.title, terrain_version: source,
      receipt: { streets: draft.geography.city.streets,
        companions: draft.geography.city.chunks ? draft.geography.landscape.neighbors : [] } });
  }
  const cityRecord = city => typeof city.receipt === 'string' ? JSON.parse(city.receipt) : city.receipt;
  const cityTiles = city => cityRecord(city)?.companions ?? [];
  const choices = [...tiles];
  if (source && !choices.some(tile => tile.id === source)) {
    choices.unshift(terrain ? { ...terrain, receipt: JSON.stringify(terrain.receipt) }
      : { id: source, title: draft.geography.terrain.title });
  }
  const knownTerrain = new Set(choices.map(tile => tile.id));
  const adjacent = companions.length ? companions.map(tile => ({ ...tile, sceneVersion: tile.id, receipt: JSON.stringify(tile.receipt) }))
    : draft?.geography?.landscape?.neighbors ?? [];
  for (const neighbor of adjacent) {
    if (!knownTerrain.has(neighbor.sceneVersion)) {
      choices.push({ id: neighbor.sceneVersion, title: neighbor.title, receipt: neighbor.receipt });
      knownTerrain.add(neighbor.sceneVersion);
    }
  }
  for (const city of districts) {
    if (city.terrain_receipt && !knownTerrain.has(city.terrain_version)) {
      choices.push({ id: city.terrain_version, title: city.terrain_title, receipt: city.terrain_receipt });
      knownTerrain.add(city.terrain_version);
    }
    for (const tile of cityTiles(city)) {
      if (!knownTerrain.has(tile.sceneVersion)) {
        choices.push({ id: tile.sceneVersion, title: tile.title, receipt: tile.grid && tile.heightmap && JSON.stringify(tile) });
        knownTerrain.add(tile.sceneVersion);
      }
    }
  }
  const location = value => Number.isFinite(value) ? value.toFixed(9).replace(/\.?0+$/u, '') || '0' : '';
  const selectedNeighbors = new Set(adjacent.map(tile => tile.sceneVersion));
  const terrainChoices = choices.map(tile => {
    const receipt = tile.receipt ? JSON.parse(tile.receipt) : null;
    const hint = receipt ? { grid: receipt.grid, min: receipt.heightmap.elevationMinimumMeters,
      max: receipt.heightmap.elevationMaximumMeters } : null;
    return { ...tile, hint };
  });
  const terrainOrder = [...terrainChoices].sort((a, b) =>
    (b.hint?.grid.southMeters ?? -Infinity) - (a.hint?.grid.southMeters ?? -Infinity) ||
    (a.hint?.grid.westMeters ?? Infinity) - (b.hint?.grid.westMeters ?? Infinity) || a.title.localeCompare(b.title));
  return layout('Weather and water', `<div class="hero"><a class="back" href="${base}/content">← Content Studio</a>
    <h1>Weather and water</h1><p>Set how wind, rain, visibility and water change over a scene.</p><p><a href="${base}/landscape">Shape a landscape in 3D →</a></p></div>
    ${preview ? `<section class="panel"><h2>Weather pass · Unsaved</h2>
      <p class="prose">${e(preview.goal)}</p>
      <details><summary>Read the three handoffs</summary>
        ${preview.notes.map(({ specialist, note }) => `<p><strong>${e(specialist)}</strong> · ${e(note)}</p>`).join('')}
      </details>
      <p>Compare with <a href="${path}?timeline=${e(draft.id)}">${e(preview.timeline.title)}</a>. Edit the new timeline and save it to build a separate kit.
        <a href="${base}/missions/${e(preview.missionId)}">Open mission</a></p>
    </section>` : draft && configured ? `<section class="panel"><h2>Saved environment</h2>
      ${terrain ? '' : weatherDirection(base, draft, scope)}
      <h3>Export saved version</h3>
      <div class="row">${editorDownloads(path + '/' + draft.id)}${fittedOperator
        ? `<a class="quiet" href="${assetPath(draft.kit_asset)}/versions/${e(draft.kit_version)}/download">Download Godot fitting environment</a>`
        : ''}
      </div>
      ${browserReady ? `<form method="post" action="${path}/${e(draft.id)}/browser">
        <label>Browser revision label<input name="label" maxlength="80" value="${e(draft.title.slice(0, 62))} · Three.js" required></label>
        ${courseEditor(path, draft)}
        ${draft.geography?.regionalWater ? `<label>Boat activity<select name="atSea">
          <option value="">Board later</option><option value="yes">Start at the helm</option>
          <option value="rescue">Coastal rescue</option></select></label>
          <p class="muted">Coastal rescue places up to three moored crews along clear channels. Edit the route in the private player.</p>`
        : `<label><input type="checkbox" name="atSea" value="yes"> ${draft.geography ? 'Start at the helm' : 'Start with a sea rescue'}</label>
          ${draft.geography ? '<p class="muted">Enable water across connected terrain when saving a timeline to unlock coastal rescue.</p>' : ''}`}
        <p class="muted">${draft.geography ? 'Pilot the launch in navigable water around the mapped starting point. Allow at least 5 m of open water and 30 cm of depth.'
    : 'Recover three drifting crews in open water. The boat and rafts respond to this timeline.'} Choose one starting activity. The boat is also available while exploring.</p>
        <label>Alternate weather<select name="alternateVersion">
          <option value="">Only this take</option>
          ${drafts.filter(item => item.id !== draft.id && item.profile.keyframes.at(-1).at === draft.profile.keyframes.at(-1).at)
            .map(item => `<option value="${e(item.id)}">${e(item.title)} · ${item.id.slice(0, 8)}</option>`).join('')}
        </select></label>
        <p class="muted">Compare two takes in the same world. Only weather keyframes from the second timeline travel with the build. Both timelines must have the same duration.</p>
        <label>Build format<select name="portable">
          <option value="no">Standard · Separate files</option>
          <option value="yes">Offline · Single HTML file</option>
        </select></label>
        <p class="muted">The offline edition packs the player, scenery and credits into one file. Open it in a WebGL 2 browser. The revision stays private until you publish it.</p>
        <button class="action">Build Three.js revision</button>
      </form>` : ''}</section>` : ''}
    <div class="detail-grid studio-grid environment-grid">
      <section class="panel environment-preview" data-environment-preview><h2>Timeline preview</h2>
        ${preview ? `<div class="scope-actions" role="group" aria-label="Preview version" data-original="${e(JSON.stringify(preview.timeline.profile))}">
          <label><input type="radio" name="previewVersion" value="pass" checked>Weather pass</label>
          <label><input type="radio" name="previewVersion" value="source">Saved original</label>
        </div>` : ''}
        <canvas width="760" height="390" role="img" aria-label="Weather preview with waves, passing gusts in shoreline reeds, and rain">Weather conditions are shown below.</canvas>
        <p class="muted" data-conditions></p>
        <div class="row"><button class="quiet" type="button" data-play>Play preview</button></div>
        <label>Timeline position in seconds<input type="range" min="0" max="50" step="0.01" value="0"></label>
        ${preview ? `<div data-score hidden>
          <p class="muted">Rain, wind and waves · Each row uses the same scale for both versions. The dotted line shows the other version.</p>
          <canvas width="760" height="234" role="img" aria-label="Rain, wind speed and wave height across the scene"></canvas>
          <h3>Jump to a beat in your pass</h3><div class="row" data-beats></div>
        </div>` : ''}
        <p role="status" class="error" data-preview-status></p>
      </section>
      <section class="panel"><h2>${preview ? 'Edit weather pass' : 'Environment timeline'}</h2>
        <form method="post" action="${path}">
          <label>Environment title<input name="title" maxlength="100" value="${e(draft?.title ?? 'Breakwater storm')}" required></label>
          <fieldset class="environment-keyframes" data-keyframe-editor hidden>
            <legend>Weather keyframes</legend>
            <label>Keyframe<select data-keyframes aria-label="Keyframe"></select></label>
            <div class="environment-fields">
              ${[['at', 'Time (s)'], ['windEast', 'Wind east (m/s)'], ['windNorth', 'Wind north (m/s)'], ['gust', 'Gust (m/s)'],
                ['rain', 'Rain (mm/h)'], ['visibility', 'Visibility (m)'], ['waveHeight', 'Wave height (m)'],
                ['currentEast', 'Current east (m/s)'], ['currentNorth', 'Current north (m/s)']].map(([field, label]) =>
              `<label>${label}<input type="number" step="any" data-keyframe-field="${field}"></label>`).join('')}
            </div>
            <div class="row"><button class="quiet" type="button" data-add-keyframe>Add keyframe</button>
              <button class="quiet" type="button" data-remove-keyframe>Remove keyframe</button></div>
            <p role="status" class="error" data-keyframe-status></p>
          </fieldset>
          <fieldset class="environment-keyframes" data-storm-editor hidden>
            <legend>Storm sky</legend>
            <label><input type="checkbox" data-storm-enabled> Volumetric clouds</label>
            <div class="environment-fields">
              <label>Cloud base above still water (m)<input type="number" min="140" max="5000" step="any" data-storm-field="base"></label>
              <label>Cloud depth (m)<input type="number" min="80" max="3000" step="any" data-storm-field="depth"></label>
              <label>Clear-weather cloud cover (%)<input type="number" min="0" max="100" step="any" data-storm-field="clearCoverage"></label>
            </div>
            <label><input type="checkbox" data-storm-thunder> Lightning and thunder</label>
            <p role="status" class="error" data-storm-status></p>
          </fieldset>
          <fieldset class="environment-keyframes" data-cloth-editor hidden>
            <legend>Live cloth</legend>
            <label><input type="checkbox" data-cloth-enabled> Wear a rain cape</label>
            <div class="environment-fields">
              <label>Cape fabric<select data-cloth-field="material">${options(clothMaterials)}</select></label>
              <label>Cape width (m)<input type="number" min="0.58" max="1.30" step="any" data-cloth-field="width"></label>
              <label>Cape length (m)<input type="number" min="0.48" max="1.15" step="any" data-cloth-field="length"></label>
            </div>
            <p class="muted">Inspect the cape in the Godot project or Three.js player.</p>
            <p role="status" class="error" data-cloth-status></p>
          </fieldset>
          ${Object.keys(fittingChoices).length ? `<label>Fitted buoy operator<select name="garmentVersion" data-garment-operator>
            <option value="">Use the standard buoy setup</option>${options(fittingChoices, fittedOperator)}</select></label>` : ''}
          <details open data-environment-json><summary>Timeline JSON</summary>
            <label class="sr-only" for="environment-json">Timeline JSON</label>
            <textarea id="environment-json" name="timeline" class="environment-json" rows="15" maxlength="${environmentSourceLimit}" spellcheck="false" required>${e(JSON.stringify(draft?.profile ?? environmentDefaults, null, 2))}</textarea>
          </details>
          <fieldset class="environment-keyframes">
            <legend>Geographic terrain</legend>
            ${districts.length ? `<label for="weather-city">City district</label><select id="weather-city" name="cityVersion">
              <option value="">Terrain only</option>
              ${districts.map(city => `<option value="${e(city.id)}" data-terrain-version="${e(city.terrain_version)}"
                data-city-tiles="${e(cityTiles(city).map(tile => tile.sceneVersion).join(' '))}"${cityRecord(city)?.streets ? ' data-paved' : ''}${city.id === selectedCity ? ' selected' : ''}>${e(city.title)}</option>`).join('')}
            </select>
            <label for="city-traffic">Street traffic</label>
            <select id="city-traffic" name="traffic" aria-describedby="traffic-note">${options(trafficModes, placement?.traffic ?? 'off')}</select>
            <p id="traffic-note" class="muted">Choose a paved district. Cars circle dry blocks, brake for turns and slow down in rain. Light traffic adds two cars per loop. Rush hour adds six.</p>` : ''}
            <label for="weather-terrain">Source terrain tile</label><select id="weather-terrain" name="terrainVersion">
              <option value="">Breakwater demonstration</option>
              ${terrainChoices.map(tile => `<option value="${e(tile.id)}"${tile.id === source ? ' selected' : ''}${tile.hint ?
                ` data-terrain="${e(JSON.stringify(tile.hint))}"` : ''}>${e(tile.title)}</option>`).join('')}
            </select>
            <p class="muted" data-terrain-extent></p><p class="muted" role="status" data-city-selection></p>
            ${choices.length > 1 ? `<details${adjacent.length ? ' open' : ''}><summary>Extend the landscape</summary>
              <p class="muted">Select up to ${maxLandscapeTiles - 1} adjoining tiles. The full selection must form a rectangle with matching heights along every shared edge.</p>
              <div class="scope-actions landscape-options" role="group" aria-label="Companion terrain tiles">
                ${terrainOrder.map(tile => `<label>
                  <input type="checkbox" name="${companionFieldPrefix}${e(tile.id)}" value="yes" data-landscape-tile="${e(tile.id)}"
                    ${selectedNeighbors.has(tile.id) ? 'checked' : ''}>
                  <span>${e(tile.title)}${tile.hint ? `<small class="muted">East ${e(location(tile.hint.grid.westMeters))} m · North ${e(location(tile.hint.grid.southMeters))} m</small>` : ''}</span>
                </label>`).join('')}
              </div>
            </details>` : ''}
            <div class="environment-fields">
              <label>Still-water elevation (m Up)<input name="waterUp" type="number" step="any" value="${e(location(placement?.up ?? district?.receipt.source.generation?.generator.water ?? 0))}"></label>
              <label>Water patch width (m)<input name="waterSpan" type="number" step="any" value="${e(location(placement?.span ?? 96))}"></label>
              <label>Launch east (m)<input name="launchEast" type="number" step="any" value="${e(location(placement?.east))}"></label>
              <label>Launch north (m)<input name="launchNorth" type="number" step="any" value="${e(location(placement?.north))}"></label>
            </div>
            ${choices.length ? `<label><input type="checkbox" name="regionalWater" value="yes"${placement?.regionalWater ? ' checked' : ''}> Extend water across connected terrain</label>
              <p class="muted">Follow the shoreline from your launch across adjoining tiles. Patch width still sets the area for detailed coastal waves. Unity and Unreal projects include regional water source for Editor testing.</p>
              <label><input type="checkbox" name="coastalWaves" value="yes"${placement?.coastalWaves ? ' checked' : ''}> Depth-aware coastal waves</label>
              <p class="muted">The export uses seabed depth to shorten waves and limit their height in shallow water. With either water option, boat wakes in Three.js and Godot reflect off mapped banks. The timeline preview shows the offshore wave settings.</p>
              <label><input type="checkbox" name="woodland" value="yes"${placement?.woodland ? ' checked' : ''}> Generate wind-reactive woodland</label>` : ''}
            <p class="muted">Use the terrain’s shared east, north and Up coordinates. Leave both launch coordinates empty to find a point with enough water. The timeline’s waterLevel adds an offset to still water.</p>
          </fieldset>
          <details><summary>Field units</summary>
            <p>Use seconds for <code>at</code>, metres per second for wind, gust and current, millimetres per hour for rain, and metres for visibility, water level and wave height. East and north are positive. Wave height is the baseline peak-to-trough height before wind chop.</p>
          </details>
          ${configured ? '<button class="action">Save environment and build kit</button>' : '<p>Configure Studio Library to save and export environments.</p>'}
        </form>
      </section>
    </div>
    <section class="panel"><h2>Recent environments</h2>
      ${drafts.length ? `<ul class="index">${drafts.map(entry => `<li class="project-row">
        <div><h3>${e(entry.title)}</h3><p class="muted">${e(entry.profile.keyframes.length)} keyframes · ${e(entry.profile.keyframes.at(-1).at)} s
          ${entry.geography ? ` · ${e(entry.geography.city?.title ?? entry.geography.terrain.title)}` : ''}
          ${entry.geography?.landscape ? ` · ${entry.geography.landscape.neighbors.length + 1} terrain tiles` : ''}
          ${entry.geography?.foliage ? ` · ${e(entry.geography.foliage.count)} trees and shrubs` : ''}
          ${entry.geography?.traffic ? ` · ${e(entry.geography.traffic.count)} cars on ${e(entry.geography.traffic.routes.length)} loops` : ''}</p></div>
        <div class="row"><a class="quiet" href="${path}?timeline=${e(entry.id)}">Load timeline</a>
          <a class="quiet" href="${assetPath(entry.asset_id)}/versions/${e(entry.id)}/download">Download JSON</a>
          <a href="${assetPath(entry.kit_asset)}/versions/${e(entry.kit_version)}/download">Download Godot project</a></div>
      </li>`).join('')}</ul>` : '<p class="empty">No environments saved yet.</p>'}
    </section><script type="module" src="/environment/preview.js"></script>
      <script type="module" src="/environment/flight-editor.js"></script>`, 'studio');
}

export function nedoPage(project, configured, runs, { recipes, garmentAssets, scope, simulations = [], liveBuilds, fittingExports } = {}) {
  const base = projectPath(project.id);
  const path = base + '/content/deformation';
  const scoped = scope?.agents.includes(nedoSpecialist.id) && scope.actions.includes('build');
  const mayBuild = scope?.agents.includes(browserBuildSpecialist.id) && scope.actions.includes('build');
  const sources = options(Object.fromEntries((garmentAssets ?? []).map(asset => [asset.version_id, `${asset.title} · ${asset.label}`])));
  function runtimeNote(runtime) {
    if (!runtime) return '';
    if (runtime.status === 'ready') return '<p class="muted">Animated glTF included</p>';
    const reason = runtime.reason === 'clip-budget' ? 'The clip exceeds the morph export budget.'
      : runtime.reason === 'package-budget' ? 'The animated asset exceeds the kit size budget.'
      : 'The animated glTF export could not be verified.';
    return `<p class="muted">${reason} The Blender scene and Alembic cache are available.</p>`;
  }
  return layout('Cloth and deformation', `<div class="hero"><a class="back" href="${base}/content">← Content Studio</a>
    <h1>Cloth and deformation</h1><p>Generate or import a NeDO simulation for a film or game project.</p>
    <div class="row"><a class="quiet" href="https://github.com/zhojyu/nedo#inference" rel="noreferrer" target="_blank">NeDO inference guide ↗</a></div></div>
    <div class="detail-grid studio-grid"><div>
    ${garmentAssets ? `<section class="panel"><h2>Simulate from Library assets</h2>
      ${garmentAssets.length < 2 ? '<p>Pin a posed garment GLB and an animated body proxy GLB to this project.</p>'
        : !scoped ? `<p><a href="${base}/missions?agents=1#scope">Allow Build for the Cloth and Deformation Specialist</a>.</p>`
        : `<form method="post" action="${path}/generate-assets">
          <input type="hidden" name="scopeId" value="${e(scope.id)}"><input type="hidden" name="requestId" value="${randomUUID()}">
          ${input('title', 'Garment simulation title', 100)}
          <label>Posed garment<select name="garmentVersion" required><option value="">Choose a static garment</option>${sources}</select></label>
          <label>Animated collider<select name="colliderVersion" required><option value="">Choose a closed body proxy</option>${sources}</select></label>
          <p class="muted">Use the same scale and origin for both models. Pose the garment around the collider at the first sampled frame.</p>
          <div class="row">
            <label>Collider start frame (30 fps)<input name="firstFrame" type="number" min="0" max="108000" step="1" value="0" required></label>
            <label>Frame intervals<input name="frames" type="number" min="1" max="120" step="1" value="30" required></label>
            <label>Upper attachment band (%)<input name="anchor" type="number" min="0" max="20" step="1" value="0" required></label>
          </div>
          <p class="muted">Use an upper band to fasten the garment to the moving collider. Leave it at zero for a loose drape.</p>
          ${input('credit', 'Garment simulation credit', 200)}
          ${input('rights', 'Garment simulation usage rights', 400)}
          <button class="action">${scope.mode === 'yolo' ? 'Start garment simulation' : 'Draft garment simulation'}</button>
        </form>`}</section>` : ''}
    <section class="panel"><h2>Run a simulation from a recipe</h2>
      ${!recipes ? '<p>Configure the local NeDO solver and Blender on the Studio host.</p>'
        : !recipes.length ? '<p>Add a NeDO recipe for this project on the Studio host.</p>'
        : !scoped ? `<p><a href="${base}/missions?agents=1#scope">Allow Build for the Cloth and Deformation Specialist</a>.</p>`
        : `<form method="post" action="${path}/generate">
          <input type="hidden" name="scopeId" value="${e(scope.id)}"><input type="hidden" name="requestId" value="${randomUUID()}">
          ${input('title', 'Simulation title', 100)}
          <label>NeDO recipe<select name="recipe" required><option value="">Choose a project recipe</option>
            ${options(Object.fromEntries(recipes.map(recipe => [recipe, recipe])))}</select></label>
          ${input('credit', 'Simulation source credit', 200)}
          ${input('rights', 'Simulation usage rights', 400)}
          <button class="action">${scope.mode === 'yolo' ? 'Start NeDO simulation' : 'Draft NeDO simulation'}</button></form>`}
    </section><section class="panel"><h2>Import a simulation</h2>
      ${!configured ? '<p>Configure Blender 4.4 or later with Alembic on the Studio host.</p>'
        : `<form method="post" enctype="multipart/form-data" action="${path}">
          ${input('title', 'Deformation title', 100)}
          <label>NeDO rollout<input type="file" name="rollout" accept=".npz" required></label>
          <label>Solver measurements<input type="file" name="metrics" accept=".jsonl" required></label>
          <label>Textured garment GLB<input type="file" name="surface" accept=".glb"></label>
          <p class="muted">Optional. Match the rollout’s first pose and triangle layout to keep its authored UVs and materials.</p>
          <p class="muted">Use rollout.npz and metrics.jsonl from the same completed run. Upload up to 112 MiB and 256 KiB respectively.</p>
          ${input('credit', 'Source credit', 200)}
          ${input('rights', 'Usage rights', 400)}
          <button class="action">Import and pin in Library</button>
        </form>`}
    </section></div><div>${simulations.length ? `<section><h2>Simulation results</h2><ul class="index">${simulations.map(result => {
      const download = path + '/' + e(result.id);
      const { sourceFrames, durationSeconds, measurements, surface } = result.receipt;
      return `<li class="project-row"><div><h3>${e(result.input.title)}</h3>
        <p>${e(sourceFrames)} samples · ${e(durationSeconds.toFixed(3))} s · ${e(measurements.checkpoints)} solver checkpoints</p>
        ${surface ? `<p>Authored surface · ${e(surface.uvLayers.length)} UV maps · ${e(surface.materials.length)} materials</p>` : ''}
        ${runtimeNote(result.receipt.runtime)}
        ${measurements.bodyMaxDepthMm === undefined ? '' : `<p>Maximum reported collider penetration ${e(measurements.bodyMaxDepthMm.toFixed(3))} mm</p>`}
        <a href="${base}/missions/${e(result.mission_id)}">Source NeDO mission</a></div>
        <div class="row"><a href="${download}/blend">Download simulation scene</a>
        <a href="${download}/cache">Download simulation kit</a>
        <form method="post" action="${download}/library"><button class="action">Pin simulation in Library</button></form></div></li>`;
    }).join('')}</ul></section>` : ''}<section><h2>Deformation caches</h2>
      ${runs.length ? `<ul class="index">${runs.map(run => {
        const { measurements, sourceFrames, durationSeconds, components, surface } = run.receipt;
        const hasFitting = run.sources_pinned && liveFittingInputs(run.receipt.generation);
        return `<li class="project-row" id="nedo-${e(run.id)}">
        <div><h3><a href="${assetPath(run.asset_id)}#version-${e(run.id)}">${e(run.title)}</a></h3>
          <p class="muted">${e(sourceFrames)} samples · ${e(durationSeconds.toFixed(3))} s · ${e(components)} mesh components</p>
          ${surface ? `<p class="muted">Authored surface · ${e(surface.uvLayers.length)} UV maps · ${e(surface.materials.length)} materials</p>` : ''}
          ${runtimeNote(run.receipt.runtime)}
          <p class="muted">${e(measurements.checkpoints)} solver checkpoints${measurements.bodyMaxDepthMm === undefined ? ''
            : ` · ${e(measurements.bodyMaxDepthMm.toFixed(3))} mm maximum reported collider penetration`}</p></div>
        <div class="row"><a class="quiet" href="${assetPath(run.asset_id)}/versions/${e(run.id)}/download">Download Blender scene</a>
          <a href="${assetPath(run.kit_asset)}/versions/${e(run.kit_version)}/download">Download deformation kit</a>
          ${run.runtime_pinned ? `<a href="${assetPath(run.runtime_asset)}#version-${e(run.runtime_version)}">Open animated glTF</a>
            ${mayBuild ? `<a href="${base}/missions/browser-assets?asset=${e(run.runtime_version)}">Use in browser build</a>` : ''}`
            : run.sources_pinned && run.receipt.runtime?.status === 'ready' ?
              `<form method="post" action="${path}/${e(run.id)}/runtime"><button class="quiet">Pin animated glTF</button></form>` : ''}
          ${fittingExports && hasFitting ? `<a href="${path}/${e(run.id)}/godot">Download Godot fitting project</a>
            ${editorDownloads(path + '/' + run.id, 'fitting')}` : ''}
          ${liveBuilds && hasFitting ?
            `<form method="post" action="${path}/${e(run.id)}/live">
              <label>Revision label<input name="label" maxlength="80" value="${e(run.title.slice(0, 65))} · live fitting" required></label>
              <button class="quiet">Build live fitting</button></form>` : ''}</div></li>`;
      }).join('')}</ul>` : '<p class="empty">No deformation caches imported yet.</p>'}
    </section></div></div>`, 'studio');
}

function districtFields(recipe, floorHeight) {
  const field = (key, label, min, max) => `<label>${label}<input name="${key}" type="number" min="${min}" max="${max}"
    value="${e(recipe[key])}" required></label>`;
  return `<label>Layout<select name="style">${options(districtStyles, recipe.style)}</select></label>
    <p class="muted">Allow 64 m per village block, 84 m for courtyards or 100 m downtown.</p>
    <label>Streets<select name="streets">${options(streetModes, recipe.streets ?? 'none')}</select></label>
    <p class="muted">Each stretch between junctions must clear the same water and grade checks as a building site.</p>
    <div class="row">${field('columns', 'Block columns', 1, 20)}${field('rows', 'Block rows', 1, 20)}</div>
    <div class="row">${field('seed', 'Seed', 0, 4294967295)}
      <label>Floor height (m)<input name="floorHeight" type="number" min="2" max="8" step="0.001" value="${e(floorHeight)}" required></label></div>
    <div class="row">${field('water', 'Water level (m Up)', -15000, 12000)}${field('grade', 'Maximum grade (%)', 1, 100)}</div>
    <p class="muted">Sites touching water or steep ground stay empty. Match the water level to your weather scene.</p>
    <div class="row">${field('east', 'East position (%)', 0, 100)}${field('north', 'North position (%)', 0, 100)}</div>
    <p class="muted">50 and 50 centers the plan. 0 and 0 moves it to the southwest corner.</p>
    <button class="action" name="operation" value="preview">Preview district</button>`;
}

function districtMap({ relief, lots, streets, area: { width, depth, west, south } }) {
  const colors = ['#2b6596','#42877d','#538f78','#6a9a79','#86a479','#a2b482','#c0c88d'];
  const layers = colors.map(() => '');
  for (const [j, row] of relief.entries()) {
    for (let i = 0; i < row.length;) {
      const start = i, code = row[i++];
      while (row[i] === code) i++;
      layers[code] += `M${start} ${j}h${i - start}v1H${start}Z`;
    }
  }
  const roofs = ['','',''];
  let shadow = '';
  const round = n => Math.round(n * 10) / 10;
  for (const { rings, floors } of lots) {
    const path = d => rings.map(ring => 'M' + ring.slice(0,-1).map(([x,y]) =>
      `${round(x - west + d)} ${round(south + depth - y + d)}`).join('L') + 'Z').join('');
    shadow += path(Math.min(9, 1 + floors * .45));
    roofs[floors > 10 ? 2 : floors > 3 ? 1 : 0] += path(0);
  }
  const points = streets?.nodes.map(([x,y]) => `${round(x - west)} ${round(south + depth - y)}`);
  const roads = streets?.links.map(([a,b]) => `M${points[a]}L${points[b]}`).join('');
  return `<svg viewBox="0 0 ${width} ${depth}" role="img" aria-label="District plan with ${lots.length} buildings, north up">
    <g shape-rendering="crispEdges" transform="scale(${width / relief[0].length} ${depth / relief.length})">
      ${layers.map((d,i) => d && `<path fill="${colors[i]}" d="${d}"/>`).join('')}</g>
    ${roads ? `<g fill="none" stroke-linecap="square"><path stroke="#d0cab9" stroke-width="${streets.width}" d="${roads}"/>
      <path stroke="#263746" stroke-width="${streets.width * .75}" d="${roads}"/></g>` : ''}
    <g fill-rule="evenodd"><path fill="#0c2638" opacity=".55" d="${shadow}"/>
    ${roofs.map((d,i) => d && `<path stroke="#283b44" stroke-width=".9" fill="${['#ffefc1','#ffb668','#ec6541'][i]}" d="${d}"/>`).join('')}</g></svg>`;
}

function districtPreview(path, preview) {
  const { input, key, area, summary, streets } = preview;
  const { generator, terrainVersion, companionVersions, title, floorHeight } = input;
  const { version, ...settings } = generator;
  const fields = { title, terrainVersion, floorHeight, ...settings, previewKey: key,
    ...Object.fromEntries(companionVersions.map(id => [companionFieldPrefix + id, 'yes'])) };
  return `<section id="district-preview" class="detail-grid panel">
    <div class="district-map">${districtMap(preview)}</div>
    <div><p class="eyebrow">${e(districtStyles[generator.style])} · Seed ${generator.seed}</p>
      <h2>${e(title)}</h2><p>${summary.buildings} buildings · ${area.width} × ${area.depth} m · North up</p>
      <p class="muted">Cream roofs mark 1–3 floors, orange 4–10 and red 11 or more. Blue marks water at ${generator.water} m.</p>
      <p>${summary.parks} open blocks · ${summary.water} sites excluded for water · ${summary.steep} for steep terrain</p>
      ${streets ? `<p>${streets.links.length} paved segments · ${streets.width} m wide · ${streets.blocked.water} blocked by water · ${streets.blocked.steep} by grade</p>` : ''}
      ${summary.buildings ? `<p>Tallest building · ${summary.tallestFloors} floors · ${Number((floorHeight * summary.tallestFloors).toFixed(3))} m</p>
        <form method="post" action="${path}" enctype="multipart/form-data">
          ${Object.entries(fields).map(([name,value]) => `<input type="hidden" name="${e(name)}" value="${e(value)}">`).join('')}
          <button class="action" name="operation" value="generate">Build this plan and pin</button>
        </form>` : '<p>No suitable sites. Move the plan or adjust the grade and water level.</p>'}
      <a href="#district-settings">Change the plan</a></div></section>`;
}

export function cityPage(project, ready, tiles, districts, selected, region = [], { generate, preview, reuse } = {}) {
  const base = projectPath(project.id);
  const path = base + '/content/city';
  const choices = Object.fromEntries(tiles.map(tile => [tile.id, tile.title]));
  const query = new URLSearchParams(region.map(tile => ['region', tile.id]));
  if (selected) query.set('terrain', selected);
  if (!generate) query.set('source', 'procedural');
  const plan = preview?.input.generator ?? reuse?.source.generation.generator ?? cityDefaults;
  return layout('City districts', `<div class="hero"><a class="back" href="${base}/content">← Content Studio</a>
    <h1>City districts</h1><p>Generate a fictional neighborhood or bring your own building footprints to a pinned landscape.</p>
    <div class="row"><a class="quiet" href="${path}?${e(query.toString())}#district-settings">${generate ? 'Import footprints' : 'Generate a district'}</a>
      <a class="quiet" href="${base}/content/terrain">Geographic terrain</a>
      <a class="quiet" href="${base}/street">Build a playable street</a>
      <a class="quiet" href="${base}/scout">Location scout</a>
      <a class="quiet" href="https://docs.overturemaps.org/getting-data/" rel="noreferrer" target="_blank">Get Overture building data ↗</a></div></div>
    ${preview ? districtPreview(path, preview) : ''}
    <div class="detail-grid studio-grid"><section id="district-settings" class="panel"><h2>${generate ? 'Generate a district' : 'Build a district'}</h2>
      ${!ready ? '<p>Configure native Blender and Python with Shapely on the Studio host.</p>'
        : !tiles.length ? `<p><a href="${base}/content/terrain">Pin a terrain scene and its kit</a> to build a district.</p>`
          : `<form method="post" enctype="multipart/form-data" action="${path}${generate ? '#district-preview' : ''}">
            <label>District title<input name="title" maxlength="100" value="${e(preview?.input.title ?? reuse?.title)}" required></label>
            ${region.length ? `<input type="hidden" name="terrainVersion" value="${e(region[0].id)}">
              ${region.slice(1).map(tile => `<input type="hidden" name="${companionFieldPrefix}${e(tile.id)}" value="yes">`).join('')}
              <details><summary>Source terrain · ${region.length} ${region.length === 1 ? 'tile' : 'tiles'}</summary>
                <ul>${region.map(tile => `<li>${e(tile.title)}</li>`).join('')}</ul></details>` : `<label>Terrain tile<select name="terrainVersion" required>
              <option value="">Choose a pinned tile</option>${options(choices, selected)}</select></label>
            ${selected && !Object.hasOwn(choices, selected) ? '<p class="error">Pin both files for the selected terrain tile.</p>' : ''}`}
            ${generate ? districtFields(plan, preview?.input.floorHeight ?? reuse?.floorHeight ?? 3) : `<label>Building footprints<input type="file" name="footprints" accept=".geojson,.json" required></label>
            <p class="muted">Upload a WGS84 GeoJSON FeatureCollection with up to 4,000 Polygon or MultiPolygon footprints.</p>
            <div class="row">
              <label>Typical floor height (m)<input name="floorHeight" type="number" min="2" max="8" step="0.001" value="3" required></label>
              <label>Unspecified building height (m)<input name="fallbackHeight" type="number" min="2" max="100" step="0.001" value="9" required></label>
            </div>
            <p class="muted">Studio uses reported heights first, then floor counts, then the unspecified height. The city receipt records the basis for each building.</p>
            ${input('credit', 'Footprint credit', 200)}
            ${input('rights', 'Footprint usage rights', 400)}
            <label>Source release (optional)<input name="sourceRelease" maxlength="100"></label>
            <label>Footprint source URL (optional)<input name="sourceUrl" type="url" maxlength="2048"></label>
            <button class="action">Build city and pin</button>`}
          </form>`}
    </section><section><h2>Districts</h2>
      ${districts.length ? `<ul class="index">${districts.map(district => `<li class="project-row" id="city-${e(district.id)}">
        <div><h3><a href="${assetPath(district.asset_id)}#version-${e(district.id)}">${e(district.title)}</a></h3>
          <p class="muted">${e(district.receipt.summary.placed)} buildings · ${district.receipt.source.generation ?
            `Fictional · ${e(districtStyles[district.receipt.source.generation.generator.style])} · Seed ${e(district.receipt.source.generation.generator.seed)}${district.receipt.streets ? ` · ${district.receipt.streets.segments} paved segments` : ''}` :
            `${e(district.receipt.summary.reported)} reported heights · ${e(district.receipt.summary.floors + district.receipt.summary.fallback)} estimated · ${e(district.receipt.summary.skipped)} skipped`}</p></div>
        <div class="row">
          ${district.receipt.source.generation ? `<a class="quiet" href="${path}?reuse=${e(district.id)}#district-settings">Reuse district recipe</a>` : ''}
          <a class="quiet" href="${assetPath(district.asset_id)}/versions/${e(district.id)}/download">Download Blender district</a>
          <a href="${assetPath(district.kit_asset)}/versions/${e(district.kit_version)}/download">Download city kit</a>
          <a href="${base}/content/environment?city=${e(district.id)}">Use district in a weather scene</a>
          <a href="${base}/scout?site=city-${e(district.id)}">Scout this district</a>
          ${district.receipt.companions ? `<a href="${path}?${e(new URLSearchParams([district.receipt.terrain, ...district.receipt.companions]
            .map(tile => ['region', tile.sceneVersion])).toString())}">Use the same terrain region</a>` :
            `<a href="${assetPath(district.receipt.terrain.sceneAsset)}#version-${e(district.receipt.terrain.sceneVersion)}">Source terrain</a>`}
        </div></li>`).join('')}</ul>` : '<p class="empty">No city districts built yet.</p>'}
    </section></div>`, 'studio');
}

export function geniePlaythroughPage(project, ready, playthroughs, { ready: previewReady, scope, captures }) {
  const base = projectPath(project.id);
  const path = base + '/content/project-genie';
  return layout('Project Genie playthroughs', `<div class="hero"><a class="back" href="${base}/content">← Content Studio</a>
    <h1>Project Genie playthroughs</h1>
    <p>Keep playthrough footage and its Experience link with ${e(project.title)}.</p>
    <a class="quiet" href="https://labs.google/fx/projectgenie" rel="noreferrer" target="_blank">Open Project Genie ↗</a></div>
    <div class="detail-grid studio-grid"><section class="panel"><h2>Import a playthrough</h2>
      ${ready ? `<form method="post" enctype="multipart/form-data" action="${path}">
        ${input('title', 'Playthrough title', 120)}
        <label>Playthrough video<input type="file" name="media" accept=".mp4,.webm" required></label>
        <p class="muted">Download the playthrough after exploring in Project Genie, then choose the MP4 or WebM up to 128 MiB.</p>
        <label>Experience share link (optional)<input type="url" name="source" maxlength="2048"></label>
        <label>Credit (optional)<input name="credit" maxlength="200"></label>
        <label>Usage rights (optional)<input name="rights" maxlength="400"></label>
        <button class="action">Import and pin playthrough</button>
      </form>` : '<p>Install FFmpeg on the Studio host to import Project Genie playthroughs.</p>'}
    </section><section><h2>Private playthroughs</h2>
      ${playthroughs.length ? `<ul class="index">${playthroughs.map(item => `<li class="project-row" id="genie-${e(item.id)}">
        <div><h3><a href="${assetPath(item.asset_id)}#version-${e(item.id)}">${e(item.title)}</a></h3><p class="muted">${e(item.filename)}</p></div>
        ${item.source ? `<a class="quiet" href="${e(item.source)}" rel="noreferrer" target="_blank">Open Experience ↗</a>` : ''}
      </li>`).join('')}</ul>` : '<p class="empty">No playthroughs imported yet.</p>'}
      <p><a href="${base}/content">Open cuts in Content Studio</a></p>
    </section></div>
    <div class="detail-grid studio-grid"><section class="panel"><h2>Generate a Genie 4 world preview</h2>
      ${!previewReady ? '<p>Configure a paid-tier Gemini API key, FFmpeg and FFprobe on the Studio host.</p>'
        : !(scope?.agents.includes(genieSpecialist.id) && scope.actions.includes('render'))
          ? `<p><a href="${base}/missions?agents=1#scope">Allow Render for the Genie World Prototyping Specialist</a>.</p>`
          : `<form method="post" action="${path}/preview">
            ${input('title', 'World preview title', 100)}
            ${area('prompt', 'World description', geniePromptLimit)}
            <label>Camera movement<select name="direction">${options(genieDirections)}</select></label>
            <p class="muted">Review the scene before authorizing one billable session. Studio records ${geniePreviewSeconds} seconds of picture and stereo audio.</p>
            <button class="action">Draft Genie world preview</button></form>`}
      </section><section><h2>Generated previews</h2>
      ${captures.length ? `<ul class="index">${captures.map(capture => `<li class="panel" id="genie-preview-${e(capture.id)}">
        <h3>${e(capture.title)}</h3>
        <video src="${path}/preview/${e(capture.id)}/video" controls playsinline preload="metadata" style="width:100%" aria-label="${e(capture.title)}"></video>
        <div class="row"><a href="${base}/missions/${e(capture.mission_id)}">Source mission</a>
          <form method="post" action="${path}/preview/${e(capture.id)}/library"><button class="quiet">Pin preview to Library</button></form></div>
      </li>`).join('')}</ul>` : '<p class="empty">No generated previews yet.</p>'}</section></div>`, 'studio');
}

export function capturePerformancePage(project,detector,host,library,performances=[],order=null){
  return layout('Capture a performance',poseDesk(e,project,detector,host,library,performances,order),'studio');
}

export function somaMotionPage(project, ready, motions) {
  const base = projectPath(project.id);
  const path = base + '/content/motion';
  const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
  return layout('Motion capture', `<div class="hero"><a class="back" href="${base}/content">← Content Studio</a>
    <h1>Motion capture</h1><p>Bring Kimodo and MotionBricks clips into Blender for ${e(project.title)}.</p>
    <div class="row"><a class="action" href="${path}/perform">Capture a performance</a>
      <a class="quiet" href="${path}/generate">Generate motion with Kimodo</a>
      <a class="quiet" href="${path}/transition">Generate a MotionBricks transition</a>
      <a class="quiet" href="https://research.nvidia.com/labs/sil/projects/kimodo/docs/user_guide/output_formats.html" rel="noreferrer" target="_blank">Kimodo BVH export ↗</a>
      <a class="quiet" href="https://github.com/NVlabs/motionbricks" rel="noreferrer" target="_blank">MotionBricks ↗</a></div></div>
    <div class="detail-grid studio-grid"><section class="panel"><h2>Import SOMA motion</h2>
      ${ready ? `<form method="post" enctype="multipart/form-data" action="${path}">
        ${input('title', 'Motion title', 100)}
        <label for="soma-motion-source">Motion source</label>
        <select id="soma-motion-source" name="tool" required><option value="">Choose a tool</option>${options(somaTools)}</select>
        <label>SOMA BVH clip<input type="file" name="clip" accept=".bvh" required></label>
        <p class="muted">Choose a SOMA BVH exported in centimeters, up to 12 MiB. For a Kimodo T-pose export, use <code>--bvh --bvh_standard_tpose</code>.</p>
        <label>Credit (optional)<input name="credit" maxlength="200"></label>
        <label>Usage rights (optional)<input name="rights" maxlength="400"></label>
        <button class="action">Create Blender motion and pin</button>
      </form>` : '<p>Configure native Blender on the Studio host to import SOMA motion.</p>'}
    </section><section><h2>Project motion clips</h2>
      ${motions.length ? `<ul class="index">${motions.map(motion => `<li class="project-row" id="motion-${e(motion.id)}">
        <div><h3><a href="${assetPath(motion.asset_id)}#version-${e(motion.id)}">${e(motion.title)}</a></h3>
          <p class="muted">${e(motion.motion_tool)} · ${number.format(motion.frames)} frames at ${number.format(1 / motion.frame_time)} fps · ${number.format(motion.joints)} joints</p></div>
        <div class="row"><a class="quiet" href="${assetPath(motion.asset_id)}/versions/${e(motion.id)}/download">Download Blender motion</a>
          <a href="${assetPath(motion.source_asset)}#version-${e(motion.source_version)}">Original BVH</a></div>
      </li>`).join('')}</ul>` : '<p class="empty">No motion clips imported yet.</p>'}
    </section></div>`, 'studio');
}

function generatedSomaMotions(base, path, results, empty) {
  if (!results.length) return `<p class="empty">${e(empty)}</p>`;
  const anchor = path.endsWith('/generate') ? 'kimodo' : 'motionbricks';
  return `<ul class="index">${results.map(motion => `<li class="project-row" id="${anchor}-${e(motion.id)}">
    <div><h3>${e(motion.title)}</h3><p class="muted">${formatBytes.format(motion.blender.frames)} frames
      ${motion.seed === undefined ? '' : ` · Seed ${e(motion.seed)}`}</p></div>
    <div class="row"><a class="quiet" href="${path}/${e(motion.id)}/blend">Download Blender motion</a>
      <a href="${path}/${e(motion.id)}/bvh">Download BVH</a>
      <a href="${base}/missions/${e(motion.mission_id)}">Generation mission</a>
      <form method="post" action="${path}/${e(motion.id)}/library"><button class="quiet">Pin motion to Library</button></form></div>
  </li>`).join('')}</ul>`;
}

export function kimodoGenerationPage(project, configured, scope, motions) {
  const base = projectPath(project.id);
  const path = base + '/content/motion/generate';
  const enabled = scope?.agents.includes(kimodoSpecialist.id) && scope.actions.includes('build');
  return layout('Generate motion with Kimodo', `<div class="hero"><a class="back" href="${base}/content/motion">← Motion capture</a>
    <h1>Generate motion with Kimodo</h1><p>${e(kimodoModel)} · Local SOMA animation</p></div>
    <div class="detail-grid studio-grid"><section class="panel"><h2>Draft a generation</h2>
      ${!configured ? '<p>Configure Kimodo and Blender on the Studio host to generate motion.</p>'
        : !enabled ? `<p><a href="${base}/missions?agents=1#scope">Allow Build for the Kimodo Motion Specialist</a>.</p>`
          : `<form method="post" action="${path}">
            ${input('title', 'Motion title', 100)}
            ${area('prompt', 'Motion prompt', kimodoPromptLimit)}
            <label>Durations in seconds<input name="durations" value="3" maxlength="50" required></label>
            <p class="muted">Separate beats with periods. Enter one shared duration or one per beat, separated by spaces. Each beat can last 0.5 to 10 seconds. The full clip can last up to 20 seconds.</p>
            <label>Seed<input type="number" name="seed" value="1" min="0" max="4294967295" step="1" required></label>
            <button class="action">Draft Kimodo motion mission</button></form>`}
    </section><section><h2>Generated motion</h2>
      ${generatedSomaMotions(base, path, motions, 'No Kimodo motion generated yet.')}
    </section></div>`, 'studio');
}

export function motionbricksTransitionPage(project, ready, scope, clips, results) {
  const base = projectPath(project.id);
  const path = base + '/content/motion/transition';
  const enabled = scope?.agents.includes(motionbricksSpecialist.id) && scope.actions.includes('build');
  const clipOptions = clips.map(clip => {
    const last = Math.floor(((clip.frames - 1) * clip.frameTime + 0.000001) * 1000) / 1000;
    return `<option value="${e(clip.scene_id)}">${e(clip.title)} · ${e(last)} s</option>`;
  }).join('');
  return layout('MotionBricks transitions', `<div class="hero"><a class="back" href="${base}/content/motion">← Motion capture</a>
    <h1>MotionBricks transitions</h1><p>${e(motionbricksModel)} · Local transition from two SOMA poses</p></div>
    <div class="detail-grid studio-grid"><section class="panel"><h2>Choose the start and target poses</h2>
      ${!ready ? '<p>Configure the MotionBricks CUDA runtime, SOMA assets and Blender on the Studio host.</p>'
        : !enabled ? `<p><a href="${base}/missions?agents=1#scope">Allow Build for the MotionBricks Transition Specialist</a>.</p>`
          : !clips.length ? `<p><a href="${base}/content/motion">Import and pin a full SOMA BVH and its Blender motion</a>.</p>`
          : `<form method="post" action="${path}">
            ${input('title', 'Transition title', 100)}
            <label>Start clip<select name="startClip" required><option value="">Choose a clip</option>${clipOptions}</select></label>
            <label>Start time in seconds<input name="startSeconds" type="number" min="0.1" step="0.001" required></label>
            <label>Target clip<select name="targetClip" required><option value="">Choose a clip</option>${clipOptions}</select></label>
            <label>Target time in seconds<input name="targetSeconds" type="number" min="0" step="0.001" required></label>
            <p class="muted">You can use the same clip twice. Leave 0.1 seconds before the start time and after the target time. Both poses use their source clips’ coordinates.</p>
            <button class="action">Draft MotionBricks transition</button></form>`}
    </section><section><h2>Generated transitions</h2>
      ${generatedSomaMotions(base, path, results, 'No MotionBricks transitions generated yet.')}
    </section></div>`, 'studio');
}

export function higgsfieldShotsPage(project, ready, shots, scope) {
  const base = projectPath(project.id);
  const path = base + '/content/higgsfield';
  const enabled = scope?.agents.includes(higgsfieldSpecialist.id) && scope.actions.includes('render');
  return layout('Higgsfield shots', `<div class="hero"><a class="back" href="${base}/content">← Content Studio</a>
    <h1>Higgsfield shots</h1><p>Review video before adding it to the project Library and using it in a cut.</p>
    <a class="quiet" href="${base}/content/shots">Rehearse a shot in Blender</a></div>
    ${!ready ? '<p>Configure the Higgsfield API key, FFmpeg and ffprobe on the Studio host.</p>'
      : !enabled ? `<p><a href="${base}/missions?agents=1#scope">Allow Render for the Cinematic Shot Specialist (Higgsfield)</a>.</p>`
        : `<div class="detail-grid studio-grid"><section class="panel"><h2>Generate a shot</h2>
          <form method="post" action="${path}">
            ${input('title', 'Shot title', 100)}
            ${area('prompt', 'Shot prompt', shotPromptLimit)}
            <label>Duration in seconds<input name="duration" type="number" min="4" max="30" value="5" required></label>
            <label>Resolution<select name="resolution">${options(shotResolutions, '720p')}</select></label>
            <label>Aspect ratio<select name="ratio">${options(shotRatios, '16:9')}</select></label>
            <label><input type="checkbox" name="audio" value="yes"> Generate audio</label>
            <p>Seedance 2.5 uses credits for one reviewed request.</p>
            <button class="action">Review generation</button>
          </form></section><section class="panel"><h2>Import an existing shot</h2>
          <form method="post" action="${path}">
            ${input('title', 'Shot title', 100)}
            ${input('existingId', 'Higgsfield API request ID', 36)}
            <p>Use a request ID accessible to the configured API key. Studio checks the existing request and saves its video when ready.</p>
            <button class="action">Review import</button>
          </form></section></div>`}
    <section><h2>Shots ready for review</h2>
      ${shots.length ? `<ul class="mission-steps">${shots.map(shot => `<li class="panel">
        <h3>${e(shot.title)}</h3><p class="muted">${shot.width} × ${shot.height} · ${shot.durationSeconds.toFixed(2)} s · ${shot.hasAudio ? 'With audio' : 'Silent'}</p>
        <video class="review-video" controls playsinline preload="metadata" aria-label="${e(shot.title)}"
          src="${path}/${e(shot.id)}/preview"></video>
        <div class="row"><a class="quiet" href="${base}/missions/${e(shot.mission_id)}">Shot mission</a>
          <form method="post" action="${path}/${e(shot.id)}/library"><button class="quiet">Pin shot to Library</button></form></div>
      </li>`).join('')}</ul>` : '<p class="empty">No shots ready for review yet.</p>'}
    </section>`, 'studio');
}

export function materialsPage(project, pinned, { results, plan } = {}) {
  const base = projectPath(project.id);
  const path = base + '/content/materials';
  const thumb = asset => asset.preview
    ? `<img loading="lazy" alt="${e(asset.name)} material preview" width="192" height="192" src="${path}/preview/${e(asset.id)}">`
    : '<span class="muted">Open the source for a preview</span>';
  const credit = asset => `<span class="muted">${e(asset.credit)}</span>
    <a href="${e(asset.source)}" target="_blank" rel="noreferrer">Poly Haven ↗</a>`;
  const search = (query, number, text) => `<form method="post" action="${path}/search#textures">
    <input type="hidden" name="query" value="${e(query)}"><input type="hidden" name="page" value="${number}">
    <button class="quiet">${e(text)}</button></form>`;
  const mapChoice = map => `<label><input type="checkbox" name="map-${e(map.key)}" value="yes"${map.key === 'Diffuse' ? ' checked' : ''}>
    <span><strong>${e(map.title)}</strong><span class="muted">${e(map.space)} · ${(map.size / 1048576).toFixed(2)} MiB</span></span></label>`;
  return layout('Poly Haven materials', `<section class="stage-heading">
    <a class="back" href="${base}/content">← Content Studio</a><h1>Poly Haven materials</h1>
    <p>Find a surface for ${e(project.title)}. Search terms stay on your Studio host. Poly Haven receives catalog, preview and file requests.</p>
    <form class="material-search" method="post" action="${path}/search#textures">
      <label>Find textures<input name="query" type="search" value="${e(results?.query ?? '')}" maxlength="90" placeholder="Weathered concrete, brass, wood…"></label>
      <input type="hidden" name="page" value="1"><button class="action">Search Poly Haven</button>
    </form>
    <div class="row">${search('concrete floor', 1, 'Concrete floors')}${search('wood planks', 1, 'Wood planks')}${search('corrugated', 1, 'Corrugated metal')}</div>
    </section>
    ${results ? `<section id="textures"><h2>${results.total} matching texture${results.total === 1 ? '' : 's'}</h2>
      ${results.items.length ? `<ul class="material-shelf">${results.items.map(asset => `<li>
        ${thumb(asset)}<h3>${e(asset.name)}</h3>${credit(asset)}
        <form method="post" action="${path}/inspect#choose"><input type="hidden" name="id" value="${e(asset.id)}">
          <button class="quiet" aria-label="Review maps for ${e(asset.name)}">Review maps</button></form>
        </li>`).join('')}</ul>` : '<p class="empty">Try one material or surface, such as stone.</p>'}
      <nav class="row" aria-label="Material results">${results.page > 1 ? search(results.query, results.page - 1, 'Previous') : ''}
        ${results.more ? search(results.query, results.page + 1, 'Next') : ''}</nav></section>` : ''}
    ${plan ? `<section class="panel material-plan" id="choose">
      <div>${thumb(plan.asset)}<h2>${e(plan.asset.name)}</h2>${credit(plan.asset)}
        ${plan.asset.dimensions ? `<p>Surface size · ${plan.asset.dimensions.map(mm => mm / 1000).join(' × ')} m</p>` : ''}</div>
      <form method="post" action="${path}/import">
        <input type="hidden" name="id" value="${e(plan.asset.id)}"><input type="hidden" name="digest" value="${e(plan.digest)}">
        <fieldset><legend>1K PNG maps</legend>
          <p>Start with base color. Roughness controls reflections. A normal map adds relief without adding geometry. Choose the normal format your renderer expects.</p>
          <div class="material-options">${plan.maps.map(mapChoice).join('')}</div></fieldset>
        <p class="muted">Use sRGB for color and non-color data for the other maps. Up to 24 MiB per import.</p>
        <button class="action">Pin selected maps to Library</button>
      </form></section>` : ''}
    <section class="material-pins"><h2>Recent materials in this project</h2>
    ${pinned.length ? `<ul class="mission-steps">${pinned.map(map => `<li id="map-${e(map.id)}" class="panel">
      <a href="${assetPath(map.asset_id)}#version-${e(map.id)}">${e(map.title)}</a>
      <span class="muted">${e(map.label)} · ${e(map.credit)}</span>
      <div class="row"><a href="${assetPath(map.asset_id)}/versions/${e(map.id)}/download">Download PNG</a>
        ${project.media === 'game' ? `<a href="${base}/missions/browser-assets?asset=${e(map.id)}">Use in browser build</a>` : ''}
        ${project.media === 'game' && map.filename.endsWith('_diff_1k.png')
          ? `<a href="${base}/missions/browser-assets?asset=${e(map.id)}&amp;surface=station">Try on Weather Signal</a>` : ''}</div>
      </li>`).join('')}</ul>` : '<p>No Poly Haven maps pinned yet.</p>'}
    <div class="row"><a href="${base}/team/free-asset-scout">Ask the Free Asset Scout</a>
      <a href="${base}/team/texture-and-materials-artist">Talk to the Texture and Materials Artist</a></div>
    <p class="muted">Powered by <a href="https://polyhaven.com/our-api" target="_blank" rel="noreferrer">Poly Haven</a> ·
      <a href="https://polyhaven.com/license" target="_blank" rel="noreferrer">CC0 assets and usage terms ↗</a></p></section>`, 'studio');
}

const exampleSounds = {
  bell: { title: 'Last Train · platform bell', prompt: 'a small brass bell', durationMs: 2500, seed: 21 },
  signal: { title: 'Distant signal', prompt: 'a bright large bronze bell tolling, one strong strike with a long hum',
    durationMs: 2400, seed: 72 },
  answer: { title: 'The water answers', prompt: 'a single deep bronze church bell in D, dark and distant, one strike',
    durationMs: 2400, seed: 127 },
  rain: { title: 'Under the canopy', prompt: 'rain on a tin roof', durationMs: 4000, seed: 8 },
  switch: { title: 'Power restored', prompt: 'a small mechanical toggle switch', durationMs: 350, seed: 17 }
};

export function soundEffectsPage(project, ready, cues, scope, { example, source, selected, missionDispatch }) {
  const base = projectPath(project.id);
  const path = base + '/content/sounds';
  const enabled = scope?.agents.includes(soundSpecialist.id) && scope.actions.includes('render');
  const initial = source ?? (Object.hasOwn(exampleSounds, example) ? exampleSounds[example] : undefined);
  const seed = source ? (source.seed + 1) % 1000000 : initial?.seed ?? 21;
  const heard = selected ? [selected, ...cues.filter(cue => cue.id !== selected.id)] : cues;
  return layout('Sound effects', `<div class="hero"><a class="back" href="${base}/content">← Content Studio</a>
    <h1>Sound effects</h1><p>Describe one sound. The Sound Effects Designer makes a private WAV with Earshot on this computer.</p>
    <div class="row"><a class="quiet" href="${path}/edit">Sound edit</a><a class="quiet" href="${path}/design">Compare two sounds</a>
      <a href="${base}/team/sound-effects-designer">Talk with the Sound Effects Designer</a></div></div>
    <div class="detail-grid studio-grid"><section class="panel" id="brief"><h2>${source ? 'Try another take' : 'Direct a sound'}</h2>
      ${!ready ? `<p>Set <code>GAMEBRAIN_EARSHOT</code> to the local Earshot 1.0.0 executable on the Studio host.</p>
          <a href="https://github.com/Leonxlnx/earshot/tree/7a7f7c5c70d4a763a1eca4b3666af7c77e313f97" target="_blank" rel="noreferrer">Earshot setup ↗</a>`
        : !enabled ? `<p><a href="${base}/missions?agents=1#scope">Allow Render for the Sound Effects Designer</a> in this project.</p>`
        : `<p class="muted">Start with a sound or write your own.</p>
          <nav class="row" aria-label="Example sounds"><a class="quiet" href="${path}?example=bell#brief">Platform bell</a>
            <a class="quiet" href="${path}?example=rain#brief">Roof rain</a><a class="quiet" href="${path}?example=switch#brief">Switch</a>
            <a class="quiet" href="${path}?example=signal#brief">Distant signal</a>
            <a class="quiet" href="${path}?example=answer#brief">The water answers</a></nav>
          ${['signal','answer'].includes(example) && !source ?
            '<p class="muted">Try two short strikes of Distant signal. Leave a beat, then bring in The water answers. What does the longer pause tell you?</p>' : ''}
          <form method="post" action="${path}">
            <input type="hidden" name="scopeId" value="${e(scope.id)}">
            <input type="hidden" name="requestId" value="${randomUUID()}">
            <label>Cue name<input name="title" maxlength="90" value="${e(initial?.title)}" required></label>
            <label>What makes the sound?<input name="prompt" maxlength="${soundPromptLimit}" placeholder="A brass bell rings once" value="${e(initial?.prompt)}" required></label>
            <div class="row"><label>Length in seconds<input name="seconds" type="number" min="0.1" max="10" step="0.001" required value="${(initial?.durationMs ?? 1500) / 1000}"></label>
            <label>Seed<input name="seed" type="number" min="0" max="999999" step="1" value="${seed}" required></label></div>
            <p class="muted">Change the seed to try a variation. A single strike can finish early or ring past the requested length.</p>
            <button class="action">${scope.mode === 'mission' ? 'Review sound mission' : missionDispatch ? 'Make sound locally' : 'Queue sound for later'}</button>
          </form>`}</section>
    <section><h2>Listen to the takes</h2>
      ${heard.length ? `<ul class="mission-steps">${heard.map(cue => `<li class="panel" id="take-${e(cue.id)}">
        <h3>${e(cue.title)}</h3><p>${e(cue.prompt)}</p>
        <audio class="library-audio" controls preload="none" src="${path}/${e(cue.id)}/preview" aria-label="${e(cue.title)} · seed ${cue.seed}"></audio>
        <p>${cue.approximate ? 'Closest guess' : 'Earshot match'} · <code>${e(cue.sound)}</code> · seed ${cue.seed}</p>
        ${cue.missing.length ? `<p>Unmatched words · ${e(cue.missing.join(', '))}</p>` : ''}
        ${cue.checksPassed ? '' : '<p>Earshot flagged this take. Listen for clicks or rough edges before using it.</p>'}
        <p class="muted">${cue.durationSeconds.toFixed(3)} s${cue.durationIgnored || Math.abs(cue.durationSeconds * 1000 - cue.durationMs) > 1
          ? ` · requested ${cue.durationMs / 1000} s` : ''} · peak ${cue.peakDbfs} dBFS at ${cue.peakSeconds.toFixed(3)} s</p>
        <div class="row"><form method="post" action="${path}/${e(cue.id)}/library"><button class="action">Pin WAV to Library</button></form>
          ${ready && enabled ? `<a class="quiet" href="${path}?from=${e(cue.id)}#brief">Try another take</a>` : ''}
          <a href="${base}/missions/${e(cue.mission_id)}">Sound mission</a></div>
      </li>`).join('')}</ul>` : '<p class="empty">Your first take will stay here for review. Pin it to use it in a cut or game.</p>'}
      <p class="muted">${project.media === 'game' ? 'Play the action twice, once muted. Does the image still tell you what changed?'
        : 'Try the same cue just before the cut and right on it. Does the sound make you anticipate the next shot?'}</p>
    </section></div>`, 'studio');
}

export function musicPage(project, ready, cues, scope) {
  const base = projectPath(project.id);
  const path = base + '/content/music';
  const enabled = scope?.agents.includes(musicSpecialist.id) && scope.actions.includes('render');
  return layout('Generate music', `<div class="hero"><a class="back" href="${base}/content">← Content Studio</a>
    <h1>Generate music</h1><p>Audition Google Lyria music before pinning it to the project Library.</p></div>
    <div class="detail-grid studio-grid"><section class="panel"><h2>New music request</h2>
      ${!ready ? '<p>Configure the Gemini API key, FFmpeg and FFprobe on the Studio host.</p>'
        : !enabled ? `<p><a href="${base}/missions?agents=1#scope">Allow Render for the Music and Score Specialist</a>.</p>`
        : `<form method="post" action="${path}">
          <label>Music title<input name="title" maxlength="100" required></label>
          ${area('prompt', 'Music prompt', musicPromptLimit)}
          <p class="muted">Describe the mood, instruments and approximate length. Google Lyria 3.5 generates one MP3 per approved request.</p>
          <button class="action">Review music mission</button>
        </form>`}</section>
    <section><h2>Generated music</h2>
      ${cues.length ? `<ul class="mission-steps">${cues.map(cue => `<li class="panel">
        <h3>${e(cue.title)}</h3><p class="muted">Google · ${e(cue.model)} · ${cue.durationSeconds.toFixed(2)} s</p>
        <audio class="library-audio" controls preload="none" src="${path}/${e(cue.id)}/preview" aria-label="${e(cue.title)}"></audio>
        <div class="row"><a class="quiet" href="${base}/missions/${e(cue.mission_id)}">Open music mission</a>
        <form method="post" action="${path}/${e(cue.id)}/library"><button class="quiet">Pin music to Library</button></form></div>
      </li>`).join('')}</ul>` : '<p class="empty">No generated music yet.</p>'}
    </section></div>`, 'studio');
}

function directingForm({ base, path, clips, music, captions, narration, canTranscribe, canInspectShots, automatic, scopeId, sourceHash, review, experiment }) {
  return !clips.length ? '' : sourceHash ? `<p>The Film Director and Editor each assemble a private preview using clip names, light, frame changes and sound levels. Both cuts keep the clip audio.</p>
        <form method="post" action="${path}/direct">
          <input type="hidden" name="scopeId" value="${e(scopeId)}"><input type="hidden" name="requestId" value="${randomUUID()}">
          <input type="hidden" name="sourceHash" value="${e(sourceHash)}">
          ${review ? `<input type="hidden" name="noteId" value="${e(review.noteId)}">` : ''}
          ${captions || (narration && canTranscribe) ? `<label>Time both edits to<select name="timing">
            <option value="">Free pacing · leave voice and captions here</option>
            ${captions ? `<option value="captions">Saved captions · ${e(captions.label)}${narration ? ' + voice' : ''}</option>` : ''}
            ${narration && canTranscribe ? `<option value="speech">Voice take · ${e(narration.title)} · time with local Whisper</option>` : ''}
          </select></label>
          <p class="muted">Timed cuts pair shots with lines and keep the same captions${narration ? ' and voice take' : ''} in both versions. The longer of the take and the last caption sets the length, including protected sections. Short shots may need cutaways.</p>` :
          '<p class="muted">Save captions or select a narration take with local Whisper configured to match shots to spoken lines.</p>'}
          ${canInspectShots ? `<label class="inspect-frames"><input type="checkbox" name="inspect" value="frames">
            Have the Storyboard Artist inspect the shots</label>
            <p class="muted">Save one private still per shot and describe it with the local vision model. Up to 32 frames. Review the pictures and notes with both cuts.</p>`
            : '<p class="muted">Configure a local Ollama vision model to include frame descriptions.</p>'}
          ${music.length ? `<label>Music across both edits<select name="musicId">
            <option value="">Source audio only</option>${music.map(c => `<option value="${e(c.id)}">${e(c.title)} · ${c.start_ms / 1000}–${c.end_ms / 1000} s · ${c.level}%</option>`).join('')}
          </select></label><p class="muted">Your chosen excerpt starts at zero and fades out when the music or edit ends, whichever comes first.</p>` : ''}
          <details><summary>Protect the opening or ending</summary>
            <p>Keep these parts of your first and last clips intact in both edits. Leave at least 0.2 seconds for the team.</p>
            <label>Opening in seconds<input type="number" name="opening" min="0" step="0.001" value="0"></label>
            <label>Ending in seconds<input type="number" name="ending" min="0" step="0.001" value="0"></label>
          </details>
          <label>Editing direction<textarea required maxlength="1800" name="direction" rows="3"
            placeholder="Build from stillness to a burst of motion. Try a shorter, faster opening for the second cut.">${review ? e(experiment?.edit === 'pacing' ? experiment.change : review.text) : ''}</textarea></label>
          <button class="action">${automatic ? 'Start both cuts · YOLO' : 'Draft editing mission'}</button>
        </form>` : `<p>Configure a local model and FFmpeg, then <a href="${base}/missions?agents=1#scope">allow Plan for Local specialist conversations and Render for the local FFmpeg worker</a>.</p>`;
}

function markedScreening(base, review, showNote = true) {
  if (!review) return '';
  const { board, positionMs, moment } = review;
  return `<p><a href="${base}/canvas?note=${e(review.noteId)}">Reopen ${e(review.label)} · ${(positionMs / 1000).toFixed(3)} s</a>
      · Clip ${moment.clip} at ${(moment.sourceMs / 1000).toFixed(3)} s in the original file</p>
    ${showNote ? `<blockquote class="prose">${e(review.text)}</blockquote>` : ''}
    ${board ? `<details><summary>Storyboard · ${e(board.title)}</summary>
      <p>${e(board.intent)}</p><p>${e(board.picture)}</p><p>${e(board.notes)}</p>
      <a href="${base}/content/storyboards/${e(board.id)}/${board.version}">Version ${board.version}</a></details>` : ''}`;
}

export function screeningEditPage(project, source, settings) {
  const { cut, clips, audioCues, captions, narration, review } = source;
  const base = projectPath(project.id);
  return layout('Revise this moment', `
    <div class="${settings.experiment ? 'experiment-heading' : 'hero'}"><a class="back" href="${base}/canvas?note=${e(review.noteId)}">← Canvas</a>
      <h1>Revise this moment</h1>${markedScreening(base, review, !settings.experiment?.direction)}</div>
    ${!settings.experiment ? `<section class="panel" data-copy-mark>
      ${source.viewer?`<a href="${base}/revisions/${e(review.revisionId)}/first-screening?response=${e(review.noteId)}">Return to the viewer’s mark</a>`:
        `<a href="${base}/canvas?studioWork=retest.${e(review.noteId)}">Plan a retest with the crew</a>`}
      <h2>Try one change privately</h2>
      ${copyScreeningAction(base, review, settings.copyId)}
    </section>` : ''}
    ${settings.experiment ? `<section class="panel film-direction">${experimentSummary(base, settings.experiment, true)}
      <div><h2>Edit picture, sound or captions</h2>
      ${copyScreeningAction(base, settings.experiment, settings.copyId)}
      <div class="row">${experimentAction(base, settings.experiment, '', 'Compare an existing cut')}</div></div></section>` : ''}
    <section class="panel feedback"><h2>Direct two cuts</h2>
      <p>Compare how the moment feels with different pacing. Both specialists receive your original note, its timing and any matching storyboard cue. Use the direction below to tell them what to try.</p>
      <p class="muted">If a free-paced second cut repeats the first or fails validation, the Editor gets one more chance to choose a different trim.</p>
      <details><summary>Footage from the screening</summary>${editTimeline(clips)}</details>
      <p class="muted">The team starts from the saved clips and trims. It cannot hear the soundtrack. Separate effects stay with the original. Choose any music, voice or caption timing to carry over below.</p>
      ${directingForm({ ...settings, base, path: cutPath(project.id, cut.id), clips, captions, narration, review,
        music: audioCues.filter(c => c.kind === 'music') })}</section>`, 'studio');
}

function editTimeline(clips) {
  return `<ol>${clips.map(clip => `<li>${e(clip.title)} · ${e(clip.label)} · ${clip.start_ms / 1000}–${clip.end_ms / 1000} s</li>`).join('')}</ol>`;
}

function shotStrip({ plan, clips }, source) {
  const names = [...(source.openingMs ? ['Opening'] : []),
    ...plan.shots.map(({ number, part }) => `Shot ${number} · ${part}`), ...(source.endingMs ? ['Ending'] : [])];
  let at = 0;
  return clips.map((clip, i) => {
    const start = at;
    at += clip.end_ms - clip.start_ms;
    return `<span data-time="${start / 1000}">${e(names[i])}</span>`;
  }).join('');
}

function shotSheet(path, sheet, choices = []) {
  if (!sheet?.length) return '';
  return `<section class="feedback"><h2>${sheet[0].subject ? 'Storyboard Artist’s shot list' : 'Sampled shots'}</h2>
    <p>${sheet[0].subject ? 'Each note describes one frame. Check it against the picture.' : 'The artist’s notes are unavailable. You can still choose shots from the frames.'}
       Sound levels come from the source clip before mixing.</p>
    <form method="post" action="${path}/shots"><ol class="shot-sheet">${sheet.map(shot => {
      const used = choices.filter(c => c.plan.shots.some(item => item.number === shot.number)).map(c => c.variant);
      const image = `${path}/frames/${shot.number}`;
      return `<li class="panel"><div class="row"><strong>Shot ${shot.number}</strong>
        ${choices.length ? `<span>${used.length ? 'Used in ' + used.join(' + ') : 'Unused'}</span>` : ''}</div>
        <a href="${image}"><img loading="lazy" src="${image}" alt="Inspect frame for shot ${shot.number}"></a>
        ${shot.subject ? `<p>${e(shot.subject)}</p>` : ''}<p class="muted">${e(shot.title)} · ${shot.start_ms / 1000}–${shot.end_ms / 1000} s</p>
        ${shot.sound ? `<p class="muted">${shot.sound.rmsDb} dBFS RMS · ${shot.sound.peakDb} dBFS peak</p>` : ''}
        <label class="inspect-frames"><input type="checkbox" name="shot-${shot.number}" value="${e(shot.frame.image.sha256)}">Select shot ${shot.number}</label>
      </li>`;
    }).join('')}</ol>
      <p>Collect full shots in source order with their original sound. Selecting the same shots again reopens your edits.</p>
      <button class="action">Open selected shots as B-roll</button></form></section>`;
}

export function editShotPage(projectId, missionId, sheet) {
  const base = projectPath(projectId);
  return layout('Contact sheet', `<div class="hero edit-hero"><a class="back" href="${base}/missions/${e(missionId)}">← Editing mission</a>
    <h1>Contact sheet</h1></div>${shotSheet(`${base}/content/edits/${e(missionId)}`, sheet)}`, 'studio');
}

export function editComparisonPage(projectId, { missionId, source, goal, choices, sheet }) {
  const base = projectPath(projectId);
  return layout('Compare cuts', `
    <div class="hero edit-hero"><a class="back" href="${base}/missions/${e(missionId)}">← Editing mission</a>
      <h1>Compare cuts</h1>
      ${markedScreening(base, source.review)}
      <p><strong>Editor’s pick · ${e(choices[1].plan.preferred)}</strong> · ${e(choices[1].plan.reason)}</p>
      <details><summary>Editing direction</summary><p class="prose">${e(goal)}</p></details></div>
    ${source.sync?.model ? '<p>Check the words and timing from Whisper. You can correct the captions in either editable cut.</p>' : ''}
    ${source.review ? '<p>Save either preview as a private revision to compare with the original on Canvas. If you later publish it, viewers can watch this MP4.</p>' : ''}
    <div class="detail-grid edit-options">${choices.map(({ title, plan, variant, renderId, preview, duration, clips, audioCues, narration, captions, revisionId }, i) => `
      <section class="panel"><p class="muted">${i ? 'Editor' : 'Film Director'} · ${duration.toFixed(2)} s</p>
        <h2>${e(title)}</h2>
        <video class="review-video" aria-label="Preview ${variant}" controls playsinline preload="metadata" src="${base}/content/renders/${e(renderId)}/preview">
          ${captionTrack(captions, `${base}/content/renders/${e(renderId)}/captions`)}</video>
        ${plan.lines ? `<button type="button" hidden class="quiet switch-cut">Switch to ${i ? 'A' : 'B'} at this moment</button>
          <p class="muted">${narration ? `Voice · ${e(narration.title)} · ${e(narration.label)}` : 'Saved caption timing'}</p>
          <div class="line-matches">${plan.lines.map(line => `<span data-time="${line.start / 1000}">${line.start / 1000} s · Shot ${plan.matches[line.key]} · ${e(line.text)}</span>`).join('')}</div>
          ${captionDownload(captions, `${base}/content/renders/${e(renderId)}/captions`)}` : ''}
        <p class="shot-strip">${shotStrip({ plan, clips }, source)}</p>
        ${audioCues.map(cue => `<p class="muted">Music · ${e(cue.title)} · ${(cue.end_ms - cue.start_ms) / 1000} s</p>`).join('')}
        ${i ? '' : `<p>${e(plan.reason)}</p>`}
        <form class="row" method="post" action="${base}/content/edits/${e(missionId)}/${variant}">
          <input type="hidden" name="renderId" value="${e(renderId)}">
          <input type="hidden" name="sha256" value="${e(preview.sha256)}">
          ${source.review ? (revisionId ? `<a class="action" href="${base}/canvas?revision=${e(revisionId)}">Review ${variant} on Canvas</a>` :
            `<button class="action" name="intent" value="screen">Save ${variant} for private review</button>`) : ''}
          <button class="${source.review ? 'quiet' : 'action'}">Open ${variant} as editable cut</button>
          <a class="quiet" download="GameBrain-${variant}.mp4" href="${base}/content/renders/${e(renderId)}/preview">Download MP4</a>
        </form><details><summary>Source timings · ${clips.length} clips</summary>${editTimeline(clips)}</details>
      </section>`).join('')}</div>
      <p class="feedback">Each option opens as a separate timeline with source audio. Opening it again keeps your changes.
      <a href="${cutPath(projectId, source.cutId)}">${source.review ? 'Current timeline' : 'Original'} · ${e(source.title)}</a></p>
      ${shotSheet(`${base}/content/edits/${e(missionId)}`, sheet, choices)}
      <script src="/edit-playback.js" defer></script>`, 'studio');
}

export function transcriptPage(projectId, { input, missionId, track, render }) {
  const base = projectPath(projectId);
  const path = `${base}/content/transcripts/${e(missionId)}`;
  const seconds = ms => (ms / 1000).toFixed(3);
  const time = (index, key, title, ms) => `<label>${title}<input type="number" inputmode="decimal" min="0" step="0.001"
    name="${key}-${index}" max="${seconds(input.durationMs)}" value="${seconds(ms)}" required></label>`;
  return layout('Review dialogue', `
    <div class="hero edit-hero"><a class="back" href="${cutPath(projectId, input.cutId)}">← ${e(input.title)}</a>
      <h1>Review dialogue</h1><p>${track.cues.length} captions · ${seconds(input.durationMs)} seconds ·
      <a href="${base}/missions/${e(missionId)}">Transcription mission</a></p></div>
    <form class="transcript" method="post" action="${path}/save">
      <input type="hidden" name="sourceHash" value="${e(input.preview.sha256)}">
      <input type="hidden" name="originalTrack" value="${e(track.sha256)}">
      <section class="transcript-player">
        <video controls playsinline preload="metadata" class="review-video" aria-label="${e(input.title)}"
          src="${base}/content/renders/${e(input.renderId)}/preview"></video>
        <p class="muted">Listen for names, pauses and missed words. Times are in seconds. Clear a line to omit it.</p>
        <p role="status"></p>
      </section>
      <div><ol class="transcript-lines">${track.cues.map((cue, i) => `
        <li><div><button class="quiet" type="button" data-replay hidden>Play ${i + 1}</button>
          ${time(i + 1, 'start', 'In', cue.start)}${time(i + 1, 'end', 'Out', cue.end)}</div>
          <textarea name="line-${i + 1}" aria-label="Caption ${i + 1}" rows="2" maxlength="${captionTextLimit}">${e(cue.text)}</textarea>
          <button class="quiet" type="button" data-insert hidden>Add line after ${i + 1}</button></li>`).join('')}
      </ol>
      <section class="panel"><h2>Keep this version</h2>
        <label>Track label<input name="label" maxlength="80" value="${e(track.label)}" required></label>
        <label>Language tag<input name="language" maxlength="35" value="${e(track.language)}" required></label>
        <button class="quiet" formaction="${path}/download">Download edited WebVTT</button>
        <label>Revision name<input name="revision" maxlength="80" value="${e(input.title.slice(0, 55))} · ${e(missionId.slice(0, 6))} · captions" required></label>
        <p class="muted">Save this MP4 and your captions together. ${render.revision_id ? 'Studio keeps a separate copy for this revision. ' : ''}
          Your cut, earlier versions and public releases stay unchanged.</p>
        <button class="action">Save private revision</button>
      </section></div>
    </form><script src="/transcript.js" defer></script>`, 'studio');
}

function directionCueReview(base, path, review, experiment, clips, cues, scopeId, automatic) {
  if (!review || (!cues.length && !review.proposal)) return '';
  const { proposal, replies, missionId, current, matches, complete, rendered } = review;
  const sound = replies?.at(-1);
  const seconds = ms => (ms / 1000).toFixed(3);
  const duration = clips.reduce((sum, clip) => sum + clip.end_ms - clip.start_ms, 0);
  const selected = cues.find(c => c.id === proposal?.cueId);
  const history = proposal ? `<div>
    <p class="eyebrow">Team review · ${e(selected?.title ?? 'Previous cue')}</p>
    <h2>${seconds(proposal.from)} s → ${seconds(proposal.to)} s</h2>
    ${complete ? `<strong>${e(sound.specialist)}</strong>${listeningPrompt(sound.answer)}` : ''}
    ${!current && !matches ? '<p>The copy has changed. Ask for a fresh review before using this timing.</p>'
      : !complete ? `<p>${replies.filter(r => r.answer).length} of ${replies.length} replies. Open the mission to check progress.</p>`
      : matches ? `<p>This copy matches the reviewed timing. ${rendered ? '<a href="#screening-copy">Compare the new version</a>'
        : '<a href="#render-copy">Render the copy</a> to hear both versions.'}</p>`
      : `<form method="post" action="${path}/cue-review">
          <input type="hidden" name="missionId" value="${e(missionId)}">
          <button class="action" name="intent" value="apply">Use reviewed timing on this copy</button>
        </form>`}
    <details><summary>Timing and earlier handoffs</summary><p>${e(proposal.timing)}</p>
      ${replies.slice(0, -1).filter(reply => reply.answer).map(reply =>
        `<p><strong>${e(reply.specialist)}</strong></p><p class="prose">${e(reply.answer)}</p>`).join('')}</details>
    <a href="${base}/missions/${e(missionId)}">Open timing mission</a>
  </div>` : '';
  return `<section class="panel film-direction" id="cue-review" aria-label="Sound timing">
    ${history}
    ${cues.length ? `<div><h2>${proposal ? 'Try another timing' : 'When should the sound land?'}</h2>
      <p>Moving a sound earlier can hint at what comes next. Moving it later can give the picture the first word.</p>
      ${review.canAsk ? `<p class="muted">Time from the start of this ${experiment.path ? 'scene' : 'copy'}. The local team gets your brief and a description of the timing. They can’t see or hear the cut.</p>
      ${cues.map(cue => {
        const last = duration - (cue.end_ms - cue.start_ms);
        const start = cue.at_ms >= 100 ? cue.at_ms - 100 : Math.min(last, cue.at_ms + 100);
        return `<details><summary>${e(audioCueKinds[cue.kind])} · ${e(cue.title)} at ${seconds(cue.at_ms)} s</summary>
          ${last > 0 ? `<form method="post" action="${path}/cue-review">
            <input type="hidden" name="requestId" value="${randomUUID()}">
            <input type="hidden" name="scopeId" value="${e(scopeId)}">
            <input type="hidden" name="snapshot" value="${e(review.snapshot)}">
            <input type="hidden" name="cue" value="${e(cue.id)}">
            <label>New start in seconds · up to ${seconds(last)}<input name="start" inputmode="decimal" value="${seconds(start === cue.at_ms ? 0 : start)}" required></label>
            ${area('direction', 'Brief for the director, editor and sound designer', 600, 'How would this change what the audience notices first?')}
            <button class="action" name="intent" value="ask">${automatic ? 'Ask the film team · YOLO' : 'Draft a timing review'}</button>
          </form>` : '<p>Trim this cue to leave room to move it.</p>'}</details>`;
      }).join('')}` : `<a href="${base}/missions?agents=1#scope">Set up local specialist planning</a>`}
    </div>` : ''}
  </section>`;
}

export function productionPermissions(base, path, setup, { game = false, browserAvailable, plan, stage = false, storyTest } = {}) {
  const settings = `<a href="${base}/missions?agents=1#scope">Review project permissions</a>`;
  const action = storyTest ? 'Test' : game ? 'Build' : 'Render';
  const worker = storyTest ? 'Browser Playtest Specialist' : game ? 'Local model prototype trial' : 'Local FFmpeg worker';
  if (!setup) return `<p>Allow ${action} for ${worker} in Missions.</p>${settings}`;
  if (setup.pending) return `<p>Finish <a href="${base}/missions/${e(setup.pending.id)}">${e(setup.pending.title)}</a> before changing the project’s permissions here. A change could interrupt work or invalidate a draft.</p>${settings}`;
  return `<form class="production-access" method="post" action="${path}">
    <input type="hidden" name="scopeId" value="${e(setup.scopeId)}">
    <input type="hidden" name="mode" value="${setup.mode}">
    ${plan ? `<input type="hidden" name="planDigest" value="${e(plan.digest)}">` : ''}
    ${storyTest ? `<input type="hidden" name="revisionId" value="${e(storyTest.revisionId)}">
      <input type="hidden" name="manifestSha256" value="${e(storyTest.manifest)}">` : ''}
    <h2>${storyTest ? 'Ready to test the saved game?' : game ? 'Ready to try the first move?' : stage ? 'Ready to make footage?' : 'Ready to watch the cut?'}</h2>
    <p>Allow ${action} for <strong>${worker}</strong> in this project. ${storyTest ?
      'The worker can run local browser checks on saved games. Build stays off.' : game
      ? 'The developer can build private browser games from your direction.'
      : 'The worker can turn animated stand-ins, clips, trims and audio into private MP4 previews.'}</p>
    ${game && browserAvailable ? `<label class="idea-check"><input type="checkbox" name="phone" value="yes">
      <span>Also allow Test for the Browser Playtest Specialist. You can then check the controls in a phone-sized browser.</span></label>` : ''}
    <p class="muted">${setup.scopeId ? 'Your planning team and workspace stay the same.' : 'Studio will use a private project folder.'}
      These permissions stay in effect until you change them in Missions. Saving starts no work.</p>
    ${setup.mode === 'yolo' ? `<label class="idea-check"><input type="checkbox" required name="automatic" value="yes">
      <span>Keep Scoped YOLO. Future missions using these permissions can run automatically.</span></label>` :
      '<p>Review each mission before it runs.</p>'}
    <div class="row"><button class="action" name="allow" value="${storyTest ? 'storyTest' : game ? 'game' : 'film'}">Allow ${action} for this project</button>${settings}</div>
  </form>`;
}

function listenToCut(path, render, trials, scopeId, automatic, canCompare) {
  if (!trials.length && !render?.audioCues?.length) return '';
  return `<section id="listening" class="panel feedback"><h2>Listening room</h2>
    ${trials.length ? `<ul class="index">${trials.map(({ id, cueTrial, audioCues }) => `<li>
      <a href="${path}/listen?render=${e(id)}">Compare A and B · ${e(audioCues.find(cue => cue.id === cueTrial.cueId)?.title)}</a>
      <span class="muted">${clipSeconds(cueTrial.from)} s → ${clipSeconds(cueTrial.to)} s</span>
    </li>`).join('')}</ul>` : ''}
    ${canCompare && scopeId ? `<details><summary>Try a different cue time</summary>
      <form method="post" action="${path}/listen">
        <input type="hidden" name="intent" value="render"><input type="hidden" name="requestId" value="${randomUUID()}">
        <input type="hidden" name="scopeId" value="${e(scopeId)}"><input type="hidden" name="renderId" value="${e(render.id)}">
        <input type="hidden" name="sha256" value="${e(render.preview.sha256)}">
        <p>Use the latest render as A. Try one change in B without moving anything on your timeline.</p>
        <label>Sound to move<select name="cue">${render.audioCues.map(cue =>
          `<option value="${e(cue.id)}">${e(cue.title)} · ${clipSeconds(cue.at_ms)} s · ${clipSeconds(cue.end_ms - cue.start_ms)} s long</option>`).join('')}</select></label>
        <label>Start in B (seconds)<input type="number" name="start" min="0" max="${e(render.durationSeconds)}"
          step="0.001" inputmode="decimal" required></label>
        <p class="muted">Keep the whole sound inside the cut. A quarter second moves the cue by six frames at 24 fps.</p>
        <button class="quiet">${automatic ? 'Render take B now' : 'Draft take B'}</button>
      </form></details>` : '<p>Render the current timeline with a sound cue to try another timing.</p>'}
  </section>`;
}

export function playableDetailPage(view){
  return layout(view.reopen==='titles'?'Titles and captions':view.artwork?'Pin artwork':view.film?'Reframe a shot':'Playable details',playablePage(view,e),'studio');
}

export function bloodshotPage(p,saved,plan,stamp,preview,rooms){
  return layout('Edit in Bloodshot',bloodshotContent(p,saved,plan,stamp,e,preview,rooms),'studio');
}

export function recutPage(p,id,model){
  return layout('Try another order',recutPageBody(projectPath(p),id,model,e),'studio');
}

export function joinPage(p,id,model){
  return layout('Shape the cuts',joinContent(p,id,model,e),'studio');
}

export function cutPage(project, { cut, clipSources, feedback, script, trims, scene, landscape, opening, highlight, experiment, cueReview, storyboard, clips, sources, audioSources, narration, audioCues, captions, sourceFrameRate,
  cueTrials = [], canCompare, screening, screenedMark, changedTiming, filmCueHash, filmedDialogue, bloodshot }, renders,
  { voices = [], references = [], briefs = [], scopeId, canPinTrailer, edits = [], sourceHash, automatic, canInspectShots, renderAccess,
    transcripts = [], canTranscribe, canRecord, canUseInGame } = {}) {
  const path = cutPath(project.id, cut.id);
  const useInGame = render => `${canUseInGame?`<a class="quiet" href="${path}/cinematic?render=${e(render.id)}">Use in game</a>`:''}
    <a class="quiet" href="${projectPath(project.id)}/content/scenes?render=${e(render.id)}">Add to a scene set</a>`;
  const base = projectPath(project.id);
  const [latest, ...earlier] = renders;
  const editRate = latest?.frameRate ?? defaultEditRate(clips,sourceFrameRate);
  const speechForm = render => `${canTranscribe ? `<form method="post" action="${path}/transcribe">
    <input type="hidden" name="requestId" value="${randomUUID()}">
    <input type="hidden" name="scopeId" value="${e(scopeId)}">
    <input type="hidden" name="renderId" value="${e(render.id)}">
    <input type="hidden" name="sha256" value="${e(render.preview.sha256)}">
    <button class="quiet">${automatic ? 'Transcribe dialogue · YOLO' : 'Draft transcription mission'}</button>
    <p class="muted">Use local Whisper to time the words in this mix. Review the captions before saving a private revision.</p>
  </form>` : ''}
    ${transcripts.filter(t => t.renderId === render.id).map(t => `<p><a href="${base}/${t.status === 'completed' ?
      'content/transcripts/' : 'missions/'}${e(t.id)}">${t.status === 'completed' ? 'Review dialogue' : 'Transcription mission'} · ${e(formatPostTime.format(new Date(t.created_at)))}</a></p>`).join('')}`;
  const trailerForm = render => `<p><a class="quiet" href="${path}/trailers/${e(render.id)}">Create trailers and Shorts</a></p>` +
    (canPinTrailer ? `<form method="post" action="${path}/trailer">
    <input type="hidden" name="renderId" value="${e(render.id)}">
    <input type="hidden" name="sha256" value="${e(render.preview.sha256)}">
    <button class="quiet">Pin and use as announcement trailer</button>
    <p class="muted">Keep this MP4 in Library and preview it in Marketing${render.captions ? ' with its ' + e(render.captions.label) + ' captions' : ''}. The saved announcement stays unchanged.</p>
  </form>` : '');
  const audioOptions = Object.fromEntries(audioSources.map(audio => [audio.version_id, `${audio.title} · ${audio.label}`]));
  const narrationOptions = { '': 'No narration', ...audioOptions };
  if (narration && !narrationOptions[narration.version_id]) {
    narrationOptions[narration.version_id] = `${narration.title} · ${narration.label}`;
  }
  const cuePath = path + '/audio-cues';
  const music = audioCues.filter(c => c.kind === 'music');
  return layout(cut.title, `
    <div class="${experiment ? 'experiment-heading' : 'hero'}"><a class="back" href="${base}/content">← Content Studio</a><h1>${e(cut.title)}</h1>
      <p>${e(cutFormats[cut.format])}</p>
      ${script ? `<a href="${base}/manuscript/screenplays?script=${e(script.script)}&amp;sequence=1#cuts">From screenplay v${script.version} · Original sequence</a>` : ''}
      ${opening ? `<a href="${base}/titles/${e(opening.id)}#motion=${e(opening.move)}-${e(opening.seconds)}">Source title · Opening ${opening.number}</a>` : ''}
      ${landscape ? `<a href="${base}/landscape/${e(landscape.id)}">Source landscape · v${landscape.version}</a>` : ''}
      ${scene ? `<a href="${base}/actors/${e(scene.take)}/stage/${e(scene.id)}">Source scene · Scene ${scene.number}</a>` : ''}
      ${highlight ? `<a href="${base}/encounters/${e(highlight.take)}/runs/${e(highlight.run)}/clips/${e(highlight.id)}">Source highlight · Clip ${highlight.number}</a>` : ''}
      ${storyboard ? `<a href="${storyboardPath(project.id, storyboard.id, storyboard.version)}">Source storyboard · Version ${storyboard.version}</a>` : ''}</div>
    ${screenedMark?`<section class="panel" data-screened-mark data-guide-clear>
      <h2>Review copy</h2>
      <p>Original screening · <bdi>${e(screenedMark.label)}</bdi> · ${(screenedMark.ms/1000).toFixed(3)} s · Shot ${screenedMark.clip}</p>
      <div class="row">
        ${bloodshot&&screenedMark.focus?`<a class="action" data-edit-mark
          href="${path}/bloodshot?rate=${screenedMark.focus.rate}#shot-${screenedMark.clip-1}-${screenedMark.focus.offset}-${screenedMark.stamp}">Edit at frame ${screenedMark.focus.frame}</a>`:''}
        <a href="${base}/canvas?note=${e(screenedMark.id)}">Replay original mark</a>
        <a href="${base}/content?note=${e(screenedMark.id)}">Direction &amp; alternate cuts</a>
      </div>
    </section>`:''}
    ${experiment ? `<section class="panel film-direction" id="screening-copy">
      ${experimentSummary(base, experiment, true)}
      <div><h2>${experiment.path ? 'Edit the outcome' : 'Edit a copy of the screening'}</h2>
      <nav class="row" aria-label="Edit this copy"><a href="#timeline">Picture</a><a href="#audio-cues">Sound</a>
        ${cueReview && audioCues.length ? '<a href="#cue-review">Review sound timing</a>' : ''}
        <a href="#narration">Narration</a><a href="#captions">Captions</a></nav>
      ${experiment.path ? `<p>Render this copy, then replace the scene in a new playable version. Every path into this scene will use the new clip. Your working draft stays intact.</p>
        ${cueReview && !cueReview.rendered ? '' : experiment.assembled ? `<a class="action" href="${outcomeUrl(base, experiment.revisionId, experiment.noteId)}&amp;candidate=${e(experiment.assembled)}">Compare playable versions</a>`
          : latest ? `<form method="post" action="${outcomeUrl(base, experiment.revisionId, experiment.noteId)}">
            <input type="hidden" name="intent" value="replace"><input type="hidden" name="renderId" value="${e(latest.id)}">
            <button class="action">Try the latest render in a private movie</button></form>` : ''}
        <p><a href="${base}/content/playable-film?outcome=${e(experiment.noteId)}">Open the working draft with this note</a></p>`
        : `<p>Change one thing and render a private revision. Watch for the same moment in your edit.</p>
          ${latest?.revision_id && (!cueReview || cueReview.rendered) ? `<a class="action" href="${base}/canvas?revision=${e(latest.revision_id)}">Compare the new cut</a>` : ''}`}
      <div class="row">${experimentAction(base, experiment, '', experiment.path ? 'Return to the viewer path' : 'Compare an existing cut')}</div>
      </div></section>` : ''}
    ${directionCueReview(base, path, cueReview, experiment, clips, audioCues, scopeId, automatic)}
    ${feedback ? `<section class="panel"><h2>Revising the moment at ${(feedback.frame_ms / 1000).toFixed(3)} s</h2>
      <p>This copy started with the released cut. Change one thing, then render to save a private revision.</p>
      <a class="quiet" href="${base}/workbench/${e(feedback.finding_id)}#film-review">${latest?.revision_id ? 'Compare the new cut' : 'Return to the note and team'}</a></section>` : ''}
    <div class="detail-grid studio-grid"><section id="timeline"><h2>Timeline</h2>
      ${joinLinks(project.id,cut.id,clips.length,trims,e)}
      ${bloodshot&&clips.length?`<p><a data-bs-open href="${path}/bloodshot?rate=${editRate}">Edit in Bloodshot →</a> · Check the shots and take an editable copy</p>`:''}
      ${clips.length ? `<ol class="mission-steps">${cutClips(base,path,clips,clipSources,editRate)}</ol>
        ${renderAccess ? `<section id="render-copy">${renderAccess.configured
          ? productionPermissions(base, path + '/render?access=1', renderAccess.setup)
          : '<p>Enable the local FFmpeg worker and Studio media storage to render a private preview.</p>'}</section>` :
          `<form method="post" id="render-copy" action="${path}/render">
            <label>Output frame rate<select name="frameRate">${options(cutFrameRates, String(editRate))}</select></label>
            ${sourceFrameRate ? `<p>Source timing · ${e(sourceFrameRate)} fps</p>` :
              !latest?.frameRate&&editRate===24?'<p>The trims line up at 24 fps. Change the output rate if needed.</p>':''}
            <p class="muted">Match your source for a frame-by-frame review. Cuts land on the nearest picture frame. Sound cues keep their times.</p>
            <button class="action">Draft render mission</button></form>`}`
        : '<p class="empty">Add your first video clip.</p>'}
    </section><section class="panel"><h2>Add a clip</h2>
      ${sources.length ? `<form method="post" action="${path}/clips">
        <label>Library version<select name="versionId">${options(Object.fromEntries(sources.map(source =>
          [source.id, `${source.title} · ${source.label}`])))}</select></label>
        ${trimFields()}<button class="quiet">Add clip</button></form>`
        : '<p>Pin an MP4 or WebM version to this project from the <a href="/studio/library">Library</a>.</p>'}
    </section></div>
    ${clips.length || edits.length ? `<section class="panel feedback"><h2>Direct two cuts</h2>
      ${directingForm({ base, path, clips, music, captions, narration, canTranscribe, canInspectShots, automatic, scopeId, sourceHash })}
      ${edits.length ? `<h3>Recent editing missions</h3><ul>${edits.map(edit =>
        `<li><a href="${base}/missions/${e(edit.id)}">${e(edit.goal.slice(0, 110))}</a></li>`).join('')}</ul>` : ''}
    </section>` : ''}
    <section class="panel feedback" id="narration"><h2>Narration</h2>
      ${canRecord ? `<a class="quiet" href="${path}/record-voice">Record voice for this cut</a>` : ''}
      ${narration ? `<p>Selected take <a href="${assetPath(narration.asset_id)}#version-${e(narration.version_id)}">${e(narration.title)} · ${e(narration.label)}</a></p>` : ''}
      ${audioSources.length || narration ? `<p>The take starts at the beginning of the cut. Clip audio plays at 30% while narration is enabled.</p>
      <form method="post" action="${path}/narration"><label>Audio version<select name="versionId">
        ${options(narrationOptions, narration?.version_id)}</select></label>
        <button class="quiet">Save narration</button></form>`
        : `<p>Pin an MP3 or WAV from the Library, or <a href="${base}/content/voice">create a voice take</a>.</p>`}
      ${voices.length && references.length ? `<details><summary>Record a script and render this cut</summary>
        <form method="post" action="${path}/narrated-render">
          <input type="hidden" name="scopeId" value="${e(scopeId)}">
          <input type="hidden" name="requestId" value="${randomUUID()}">
          <label>Library script<select name="referenceId">${options(Object.fromEntries(references.map(version =>
            [version.id, `${version.title} · ${version.label}`])))}</select></label>
          <label>Voice<select name="voice">${options(voiceLabels(voices))}</select></label>
          <p>Review the saved timeline and the new voice take together in one mission.</p>
          <button class="action">Draft narrated cut</button>
        </form></details>` : ''}
      ${briefs.length ? `<details><summary>Write and narrate from a Canvas brief</summary>
        <form method="post" action="${path}/narrated-render">
          <input type="hidden" name="scopeId" value="${e(scopeId)}">
          <input type="hidden" name="requestId" value="${randomUUID()}">
          <label>Canvas brief<select name="briefId">${options(Object.fromEntries(briefs.map(brief =>
            [brief.id, brief.body.replace(/\s+/gu, ' ').slice(0, 100)])))}</select></label>
          <label>Local voice<select name="voice">${options(voiceLabels(voices.filter(isLocalVoice)))}</select></label>
          <p>The Screenwriter drafts the spoken lines. The selected voice records them locally, then FFmpeg renders the reviewed cut.</p>
          <button class="action">Draft brief-to-cut mission</button>
        </form></details>` : ''}
    </section>
    <section class="panel feedback" id="audio-cues"><h2>Music and sound effects</h2>
      <p><a href="${base}/content/sounds">Make a sound effect</a></p>
      <p><a href="${base}/content/music">Generate music</a></p>
      ${audioCues.length ? `<ol class="mission-steps">${audioCues.map(cue => `<li>
        ${audioCueEvidence(cue)}<details><summary>Edit cue</summary>
          ${audioCueForm(cuePath, { [cue.version_id]: `${cue.title} · ${cue.label}`, ...audioOptions }, cue)}
          <form method="post" action="${cuePath}/${e(cue.id)}/remove"><button class="quiet">Remove cue</button></form>
        </details></li>`).join('')}</ol>` : ''}
      ${!audioSources.length ? '<p>Pin an MP3 or WAV version from the <a href="/studio/library">Library</a>.</p>'
        : audioCues.length < maxAudioCues ? `<details><summary>Add an audio cue</summary>${audioCueForm(cuePath, audioOptions)}</details>` : ''}
    </section>
    <section class="panel feedback" id="captions"><h2>Captions</h2>
      ${captions ? `<p>Saved captions · ${e(captions.label)} ·
        <a href="${path}/captions?format=vtt&amp;track=${e(captions.sha256)}" download="captions.vtt">Download WebVTT</a> ·
        <a href="${path}/captions?format=srt&amp;track=${e(captions.sha256)}" download="captions.srt">Download SRT</a></p>` : ''}
      ${filmCuePicker(clips,filmCueHash,filmedDialogue,e)}
      <form method="post" action="${path}/captions">
        <label>Track label<input name="label" maxlength="80" value="${e(captions?.label ?? 'English')}" required></label>
        <label>Language tag<input name="language" maxlength="35" value="${e(captions?.language ?? 'en')}" required></label>
        ${area('cues', 'Caption cues', captionTextLimit, captions ? captionText(captions.cues) : '')}
        <p class="muted">Use WebVTT timestamps followed by caption text on the next line. Leave a blank line between cues.</p>
        <p><code>00:00.000 --&gt; 00:02.500</code></p>
        <button class="quiet">Save captions</button>
        ${filmedDialogue?.text?`<p data-caption-save role="status" tabindex="-1"></p>
          <a hidden data-recheck href="${path}#captions" target="_blank" rel="noopener">Check current captions in a new tab ↗</a>`:''}
      </form>
      ${captions ? `<form method="post" action="${path}/captions"><input type="hidden" name="clear" value="yes">
        <button class="quiet">Clear caption track</button></form>` : ''}
    </section>
    ${listenToCut(path, latest, cueTrials, scopeId, automatic, canCompare && !renderAccess)}
    ${latest ? `<section id="screening" class="panel feedback"><h2>Latest verified render</h2>
      ${changedTiming ? `<p><strong>This movie predates your timing change.</strong>
        <a href="#render-copy">Render the current cut</a> before using your new timing in a game or screening.</p>` : ''}
      <video class="review-video" controls playsinline preload="metadata" src="${base}/content/renders/${e(latest.id)}/preview">
        ${captionTrack(latest.captions, `${base}/content/renders/${e(latest.id)}/captions`)}</video>
      ${captionDownload(latest.captions, `${base}/content/renders/${e(latest.id)}/captions`)}
      <p>${latest.width} × ${latest.height} · ${latest.durationSeconds.toFixed(2)} seconds · ${latest.clipCount} clip${latest.clipCount === 1 ? '' : 's'}
        ${latest.frameCount ? ` · ${e(latest.frameCount)} frames at ${e(latest.frameRate)} fps` : ''}</p>
      ${!changedTiming?cutScreening(base,path,cut.title,renders.length,screening,e):''}
      ${latest.narration ? `<p class="muted">Narration · ${e(latest.narration.title)} · ${e(latest.narration.label)}</p>` : ''}
      ${latest.generatedNarration ? `<p><a href="${base}/missions/${e(latest.mission_id)}#task-${e(latest.generatedNarration.taskId)}">Open narration task</a></p>` : ''}
      ${latest.audioCues?.length ? `<p class="muted">Music and sound effects · ${latest.audioCues.length} cue${latest.audioCues.length===1?'':'s'}</p>` : ''}
      <div class="row"><a class="quiet" href="${base}/missions/${e(latest.mission_id)}">Render mission</a>
      <a class="quiet" href="${base}/content/playable-film?render=${e(latest.id)}">Use in playable film</a>
      ${useInGame(latest)}
      <a class="quiet" href="${base}#${latest.revision_id ? `revision-${e(latest.revision_id)}` : 'revisions'}">${latest.revision_id ? 'Open revision' : 'Add to revision queue'}</a></div>
      ${speechForm(latest)}${trailerForm(latest)}
      ${!canTranscribe ? `<details><summary>Set up local dialogue captions</summary>
        <p>On the Studio host, set <code>GAMEBRAIN_WHISPER_PYTHON</code> to a Python executable with faster-whisper installed
          and <code>GAMEBRAIN_WHISPER_MODEL</code> to a local Whisper model folder in CTranslate2 format.
          Use absolute paths, enable the local FFmpeg worker and restart Studio. Allow Render for that worker in the project scope.</p>
        <p>You can still enter timed text under Captions.</p></details>` : ''}
      ${earlier.length ? `<details><summary>Earlier renders</summary><ul class="index">${earlier.map(render =>
        `<li><a href="${base}/content/renders/${e(render.id)}/preview">${e(formatPostTime.format(render.created_at))}</a>
          ${render.frameCount ? ` · ${e(render.frameCount)} frames at ${e(render.frameRate)} fps` : ''}
          ${useInGame(render)}${speechForm(render)}${trailerForm(render)}</li>`).join('')}</ul></details>` : ''}
    </section>` : ''}`, 'studio');
}

function copyFields(asset = {}) {
  return `<label>Channel<select name="channel">${options(marketingChannels, asset.channel)}</select></label>
    <label>Copy title<input name="title" maxlength="100" value="${e(asset.title)}" required></label>
    ${area('copy', 'Marketing copy', marketingCopyLimit, asset.copy)}`;
}

export function invitationPage(project, item) {
  const base = projectPath(project.id);
  return layout('Try new wording', `<section class="copy-review invitation-start">
    <a class="back" href="${base}/missions/${e(item.missionId)}">← Team observation</a>
    <h1>Try new wording <span> / ${e(item.label)}</span></h1>
    <div class="copy-detail"><h3>Marketing &amp; Audience Lead · Main Studio Agent</h3>
      <p>${e(item.experiment.change)} ${e(item.experiment.question)}</p></div>
    <form method="post" class="panel">
      ${item.kit ? `<span class="eyebrow">Approved ${e(marketingChannels[item.channel])}</span>
        <h2>${e(item.title)}</h2><p class="prose">${e(item.copy)}</p>
        <p>The original kit stays intact. Compare both invitations against the same clip.</p>` :
        `<label>Channel<select name="channel">${options(marketingChannels, 'social')}</select></label>
        <label>Title<input name="title" required maxlength="100" value="${e(project.title)}"></label>
        <label>Starting invitation (optional)<textarea name="copy" rows="3" maxlength="${marketingCopyLimit}"></textarea></label>
        <p>Leave it blank to start with your confirmed sentence.</p>`}
      <label>One sentence you can confirm<textarea name="publicDetail" rows="2" maxlength="360" required>${e(item.detail || '')}</textarea></label>
      <p class="muted">Use a detail you would share with your audience. You can edit the new draft yourself or ask the team to review it.</p>
      <button class="action">Create private draft</button>
    </form></section>`, 'studio');
}

function invitationComparison(base, item, asset) {
  const rehearsal = `${base}/revisions/${e(item.revisionId)}/rehearsal`;
  const query = new URLSearchParams();
  if (item.comparisonId) query.set('comparison', item.comparisonId);
  if (item.kitId) query.set('kit', item.kitId);
  return `<div class="invitation-compare" data-invitation>
    <div class="row" role="group" aria-label="Compare invitations" hidden>
      <button type="button" data-version="a" aria-pressed="false">A · Original</button>
      <button type="button" data-version="b" aria-pressed="true">B · ${asset.retired_at ? 'Retired' : asset.approved_at ? 'Approved' : 'Draft'}</button>
    </div>
    <div aria-live="polite">
      <div data-invitation-a><h3>${e(item.title)}</h3><p class="prose">${e(item.copy)}</p></div>
      <div data-invitation-b hidden><h3>${e(asset.title)}</h3><p class="prose">${e(asset.copy)}</p></div>
    </div>
    <p class="muted"><strong>Marketing</strong> · ${e(item.experiment.change)} ${e(item.experiment.question)}</p>
    <div class="row">
      ${asset.approved_at || item.held ? '' : '<button type="button" class="quiet" data-back-to-draft hidden>Back to edits ↓</button>'}
      <a href="${base}/missions/${e(item.missionId)}">Team observation${item.ms === null ? '' : ' · ' + (item.ms / 1000).toFixed(3) + ' s'}</a>
      ${!item.held && query.size ? `<a href="${rehearsal}?${e(query.toString())}">Original rehearsal</a>` : ''}</div>
  </div>`;
}

export function copyReviewPage(project, { asset, siblings, review, previous, invitation }, variant, scope, configured) {
  const base = projectPath(project.id);
  const path = base + '/marketing';
  const route = id => `${path}/assets/${e(id)}/review`;
  const revision = `${base}/revisions/${e(variant.id)}`;
  const team = copyTeam(asset.kind, asset.channel);
  const current = review && review.version === String(asset.version);
  const heading = marketingChannels[asset.channel];
  const context = asset.public_detail || (current && review.detail);
  const status = asset.retired_at ? 'Retired' : asset.approved_at ? 'Approved' : 'Draft';
  const available = configured && canConsultSpecialists(scope);
  const offer = current && !asset.approved_at && !invitation?.held && review.suggestion;
  const unchanged = invitation && sameInvitation(asset, invitation);
  const player = invitation?.held ? '<p>Recheck the release and original approvals to resume this comparison.</p>'
    : invitation?.kit ? `<video class="review-video" aria-label="Original teaser" controls playsinline preload="metadata"
        src="${revision}/rehearsal/clip?kit=${e(invitation.kitId)}"></video>`
    : variant.src ? comparisonPlayer(variant, 'Release')
    : variant.videoAvailable ? `<video class="review-video" aria-label="Watch ${e(variant.label)}" controls playsinline preload="metadata">
        <source src="${revision}/preview/media" type="${e(variant.media.type)}">
        ${captionTrack(variant.captions, revision + '/preview/captions')}</video>`
      : '<p>Open this version on its target platform. Check the version name before you try it.</p>';
  return layout(`Review ${heading}`, `<div class="copy-review">
    <header><a class="back" href="${path}?revision=${e(variant.id)}#asset-${e(asset.id)}">← Release copy</a>
      <h1>${e(project.title)} <span> / ${e(variant.label)}</span></h1>
      ${siblings.length > 1 ? `<nav class="row" aria-label="Copy from this mission">${siblings.map(s =>
        `<a href="${route(s.id)}"${asset.id === s.id ? ' aria-current="page"' : ''}>${e(marketingChannels[s.channel])}${s.approved_at ? ' · Approved' : ''}</a>`).join('')}</nav>` : ''}
    </header>
    <div class="copy-pair">
      <section aria-label="Version to check">
        ${player}
        ${invitation ? invitationComparison(base, invitation, asset) : ''}
        <div class="row copy-links">
          ${variant.src ? `<a href="${revision}/play" target="_blank" rel="noreferrer">Open player ↗</a>` : ''}
          ${variant.videoAvailable ? `<a href="${revision}/preview" target="_blank" rel="noreferrer">Open screening ↗</a>` : ''}
          ${variant.url ? `<a href="${e(variant.url)}" target="_blank" rel="noreferrer">Open destination ↗</a>` : ''}
          <a href="${base}#revision-${e(variant.id)}" target="_blank" rel="noreferrer">Evidence · ${e(variant.id.slice(0, 8))} ↗</a>
        </div>
        ${context ? `<div class="copy-detail"><h3>Confirmed detail</h3><p class="prose">${e(context)}</p></div>` : ''}
        <p class="muted">${e(team.check)}</p>
      </section>
      <section id="wording" class="panel" aria-label="Review wording">
        ${previous ? `<div class="copy-detail" aria-label="Previous message">
          <a href="${path}/launch#placement-${e(previous.placement_id)}">Previous placement</a>
          <h3>${e(previous.title)}</h3><p class="prose">${e(previous.copy)}</p>
          <h3>${e(previous.specialist)}</h3><p class="prose">${e(previous.answer)}</p>
        </div>` : ''}
        <span class="eyebrow">${status} v${e(asset.version)}${asset.specialist ? ' · ' + e(asset.specialist) : ''}</span>
        <h2>${e(heading)}</h2>
        ${review ? `<div class="copy-advice">
          <a href="${base}/missions/${e(review.id)}">${current ? 'Team review' : 'Earlier review'} · v${e(review.version)}</a>
          ${current && review.answer ? `<h3>${e(team.role)}</h3><p class="prose">${e(review.answer)}</p>` : ''}
          ${offer ? `<h3>${e(team.writer)} · suggestion</h3><p class="prose" id="suggestion">${e(offer)}</p>
            <button type="button" class="quiet" id="try-wording" hidden>Try this wording</button>` : ''}
          ${current && !review.suggestion ? '<p>Open the mission to see the team’s progress or authorize a waiting review.</p>' : ''}
        </div>` : ''}
        ${asset.approved_at || invitation?.held ? `<h3>${e(asset.title)}</h3><p class="prose">${e(asset.copy)}</p>
          ${invitation && asset.approved_at ? `<p><a class="action" href="${path}/assets/${e(asset.id)}/readers">
            ${asset.retired_at || invitation.held ? 'Review private responses' : 'Test both invitations'}</a></p>` : ''}
          ${invitation?.kit && !asset.retired_at && !invitation.held ? `<form method="post" action="${route(asset.id)}">
            <input type="hidden" name="version" value="${e(asset.version)}">
            <button class="action" name="intent" value="pair">Rehearse with this wording</button>
            <p class="muted">Save a separate kit with the same clip. Your original kit stays intact.</p></form>` : ''}
          ${asset.retired_at || invitation?.held ? '' : `<a class="quiet" href="${path}/launch?copy=${e(asset.id)}#plan-copy">Plan a launch placement</a>`}`
        : `<form id="copy-editor" method="post" action="${route(asset.id)}">
          <input type="hidden" name="version" value="${e(asset.version)}">
          <input type="hidden" name="channel" value="${e(asset.channel)}">
          <label>Title<input name="title" maxlength="100" required value="${e(asset.title)}"></label>
          <label>Audience copy<textarea name="copy" rows="5" maxlength="${marketingCopyLimit}" required>${e(asset.copy)}</textarea></label>
          <div class="row"><button class="action" name="intent" value="save">Save draft</button>
            <button class="quiet" name="intent" value="approve"${unchanged ? ' disabled data-unchanged' : ''}>Approve saved copy</button>
            <button class="quiet" type="reset" hidden>Undo edits</button>
            ${invitation ? '<button class="quiet" type="button" data-preview-draft hidden>Compare above ↑</button>' : ''}</div>
          <p class="muted" role="status">${unchanged ? 'Save a change before approving. ' : ''}Approval adds this copy to the share kit. Nothing is posted.</p>
          <div class="copy-team"><h3>Get a second opinion</h3>
            <p>The ${e(team.role)} flags wording to check. The ${e(team.writer)} suggests a new question. Both read the text only.</p>
            ${available ? `<input type="hidden" name="scopeId" value="${e(scope.id)}"><input type="hidden" name="requestId" value="${randomUUID()}">
              ${asset.public_detail ? '' : `<label>One sentence you can confirm<textarea name="publicDetail" maxlength="360" rows="2">${e(context || '')}</textarea></label>`}
              <button class="quiet" name="intent" value="ask">${scope.mode === 'yolo' ? 'Run copy review' : 'Draft copy review'}</button>`
              : configured ? `<a href="${base}/missions?agents=1#scope">Allow Plan for local specialists</a>` : '<p>Connect a local text model to ask the team.</p>'}
          </div>
        </form>`}
      </section>
    </div></div><script src="/copy-review.js" defer></script>`, 'studio');
}

function marketingAsset(asset, path, link) {
  const target = `${path}/assets/${e(asset.id)}`;
  const status = asset.retired_at ? 'Retired' : asset.approved_at ? 'Approved' : 'Draft';
  return `<article class="revision panel" id="asset-${e(asset.id)}">
    <header><h3>${e(asset.title)}</h3><span class="type">${status}</span></header>
    <p class="muted">${e(asset.revision)} · ${e(marketingChannels[asset.channel])}</p>
    ${asset.invitation_note ? `<a class="quiet" href="${target}/review">Compare invitations</a>` :
      asset.approved_at ? '' : `<a class="quiet" href="${target}/review">Check copy against this version</a>`}
    ${asset.mission_id ? `<p><a href="${link}/missions/${e(asset.mission_id)}#task-${e(asset.source_task_id)}">Source · ${e(asset.specialist)}</a></p>` : ''}
    ${asset.public_detail && !asset.approved_at ? `<div class="review">
      <strong>Your detail for the writers</strong><p class="prose">${e(asset.public_detail)}</p>
      <p class="muted">Check the draft below for extra promises, spoilers or a release date you haven’t confirmed.</p></div>` : ''}
    <p class="prose">${e(asset.copy)}</p>
    ${asset.approved_at ? (asset.retired_at ? '' : `<div class="row"><a class="quiet" href="${path}/launch?copy=${e(asset.id)}#plan-copy">Plan a launch placement</a>
      <form method="post" action="${target}/retire"><button class="quiet">Remove from share kit</button></form></div>`) :
    asset.invitation_note ? '' : `<details><summary>Edit copy</summary><form method="post" action="${target}/save">
      <input type="hidden" name="version" value="${e(asset.version)}">${copyFields(asset)}
      <button class="quiet">Save draft</button></form></details>
    <form method="post" action="${target}/approve"><input type="hidden" name="version" value="${e(asset.version)}">
      <button class="action">Approve saved copy</button></form>`}
    </article>`;
}

function pressAsset(asset, path) {
  const target = `${path}/media/${e(asset.id)}`;
  const status = asset.retired_at ? 'Removed' : !asset.pinned ? 'Unpinned' : asset.approved_at ? 'Approved' : 'Draft';
  return `<article class="revision panel" id="media-${e(asset.id)}">
    <header><h3>${e(asset.title)} · ${e(asset.label)}</h3><span class="type">${status}</span></header>
    <p>${e(asset.revision)} · <a href="${assetPath(asset.asset_id)}#version-${e(asset.version_id)}">Review Library version</a></p>
    ${asset.credit ? `<p>Credit · ${e(asset.credit)}</p>` : ''}
    ${asset.rights ? `<p>Usage rights · ${e(asset.rights)}</p>` : ''}
    <p>SHA-256 <code class="preview-hash">${e(asset.sha256)}</code></p>
    ${asset.retired_at ? '' : `<div class="row">
      ${asset.pinned && !asset.approved_at ? `<form method="post" action="${target}/approve"><button class="action">Approve press asset</button></form>` : ''}
      <form method="post" action="${target}/retire"><button class="quiet">${asset.approved_at ? 'Remove from press kit' : 'Discard draft'}</button></form>
    </div>`}
  </article>`;
}

export function steamReviewPage(data) {
  return layout('Steam review',steamReviewContent(data,e),'studio');
}

export function steamKitPage(project, revisions, { canCheckInstall, candidates, checks }) {
  const base = projectPath(project.id);
  const path = `${base}/marketing`;
  const fields = Object.entries(steamDepotTargets).map(([target, { platform, name }]) => {
    const builds = revisions.filter(revision => revision.platform === platform &&
      (platform !== 'linux' || (steamRevisionArchitecture(revision.evidence) === 'arm64') === (target === 'linuxArm64')));
    if (!builds.length) return '';
    return `<fieldset class="panel"><legend>${name} depot</legend>
      <label>Accepted ${name} revision<select name="${target}Revision"><option value="">Skip ${name}</option>
        ${builds.map(({ id, label, evidence }) => evidence.kind === 'android-apk'
          ? `<option value="${e(id)}">${e(label)} · Version ${e(evidence.versionCode)} · Signed APK</option>`
          : `<option value="${e(id)}">${e(label)} · ${e(evidence.engine)} ·
          ${e(steamRevisionArchitecture(evidence))} ·
          ${evidence.jobId ? 'mission export' : 'folder required'}</option>`).join('')}</select></label>
      <label>${name} depot ID<input name="${target}Depot" inputmode="numeric" pattern="[1-9][0-9]{0,9}" maxlength="10"></label>
      ${platform !== 'android' && builds.some(revision => !revision.evidence.jobId) ? `<label>Original ${name} build folder (for revisions without a mission export)
        <input name="${target}Folder" maxlength="2048" autocomplete="off" spellcheck="false"></label>` : ''}
      ${platform === 'android' ? '<p class="muted">Use the Android depot and launch option in Steamworks for Steam Frame.</p>' : ''}
    </fieldset>`;
  }).join('');
  return layout(`${project.title} SteamPipe kit`, `
    <div class="hero"><a class="back" href="${path}">← Marketing</a><h1>SteamPipe preview kit</h1>
      ${project.media==='game'?`<a class="quiet" href="${path}/steam/review">Steam review</a>`:''}</div>
    <section class="panel"><p>Download the accepted game files, depot scripts and file checksums for a SteamPipe preview.
      Use the app and depot IDs assigned in Steamworks.</p>
      ${fields ? `<form method="post" action="${path}/steam">
        <label>Steam app ID<input name="appId" inputmode="numeric" pattern="[1-9][0-9]{0,9}" maxlength="10" required></label>
        ${fields}<button class="action">Download preview kit</button></form>` :
      `<p><a href="${projectPath(project.id)}#revisions">Accept a verified build revision</a> to prepare a depot.</p>`}
      <p class="muted">GameBrain prepares the ZIP locally. The scripts enable SteamPipe preview mode for your review in Steamworks.</p>
    </section>
    <section class="panel feedback" id="install-checks"><h2>Check a Steam installation</h2>
      ${!canCheckInstall ? '<p>Set the Steam library folder on the Studio host to enable install checks.</p>'
        : !candidates.length ? `<p><a href="${base}#revisions">Accept a recorded build revision</a> to check its installed files.</p>`
        : `<form method="post" action="${path}/steam/install">
          <label>Accepted build revision<select name="revisionId">${options(Object.fromEntries(candidates.map(revision =>
            [revision.id, revision.label + ' · ' + steamInstallPlatforms[revision.platform]])))}</select></label>
          <label>Installed Steam app ID<input name="appId" inputmode="numeric" maxlength="10" required></label>
          <label>Expected Steam build ID<input name="buildId" inputmode="numeric" maxlength="10" required></label>
          <label>Installed depot ID<input name="depotId" inputmode="numeric" maxlength="10" required></label>
          <label>Expected depot manifest ID (optional)<input name="expectedManifest" inputmode="numeric" maxlength="20"></label>
          <label>Expected Steam branch<input name="branch" value="public" maxlength="80" required></label>
          <p>Install the selected branch in Steam first. Studio reads its local manifest and compares the files recorded on the accepted revision.</p>
          <button class="action">Verify installed build</button>
        </form>`}
      ${checks.length ? `<h3>Recorded install checks</h3><ul class="index">${checks.map(check => `<li class="panel">
        <h4><a href="${base}#revision-${e(check.revision_id)}">${e(check.label)}</a></h4>
        <p>${e(steamInstallPlatforms[check.platform])} · ${e(check.files)} reviewed files matched · <time datetime="${e(check.checked_at)}">${e(check.checked_at.slice(0, 10))}</time></p>
        <p>App <code>${e(check.app_id)}</code> · Build <code>${e(check.build_id)}</code> · Branch <code>${e(check.branch)}</code></p>
        <p>Depot <code>${e(check.depot_id)}</code> · Manifest <code>${e(check.depot_manifest)}</code></p>
      </li>`).join('')}</ul>` : ''}
    </section>`);
}

export function marketingPage({ project, brief, revisions, assets, media, availableMedia, prelaunchRevisions, releases }, source,
  { scope, launchRevision, campaignLinks = [], announcementCampaigns = [], audiencePlan, audienceDraft, teaserKits = [] } = {}) {
  const link = projectPath(project.id);
  const path = `${link}/marketing`;
  const selected = launchRevision && revisions.find(item => item.id === launchRevision);
  const revisionOptions = Object.fromEntries(revisions.map(revision => [revision.id, revision.label]));
  return layout(`${project.title} Marketing`, `
    <div class="hero"><a class="back" href="${link}">← ${e(project.title)}</a><h1>Marketing</h1>
      <a class="quiet" href="${link}/production/audience">First audience</a>
      <a class="quiet" href="${link}/content/launch-clips">Launch clips</a>
      <a class="quiet" href="${path}/announcement">Project announcement</a>
      <a class="quiet" href="${path}/launch">Launch plan</a>
      <a class="quiet" href="${path}/audience">Audience activity</a>
      ${project.media==='game'?`<a class="quiet" href="${path}/steam/review">Steam review</a>`:''}
      <a class="quiet" href="${path}/steam">SteamPipe kit</a></div>
    ${selected ? `<div class="panel"><div class="row"><h2>${e(selected.label)} · ${e(selected.id.slice(0, 8))}</h2>
      <a href="${link}#revision-${e(selected.id)}">Revision evidence</a>
      ${isPrivateIOSPackage(selected.buildEvidence) ? '' : `<a href="${link}/revisions/${e(selected.id)}/rehearsal">Rehearse this release</a>`}
      ${isPrivateIOSPackage(selected.buildEvidence) ? '' :
        `<a href="${link}/revisions/${e(selected.id)}/listing-preview${selected.hasDraft ? '?savedDraft=yes' : ''}">${selected.hasDraft ? 'Open saved release draft' : 'Preview private listing'}</a>`}
      <a href="${path}">All revisions</a></div>
      <p>Copy, press assets and kits below belong to this revision. The campaign brief is shared across the project.</p></div>` : ''}
    ${teaserKits.length ? `<section class="panel feedback" id="teaser-kits"><h2>Saved teaser kits</h2>
      <p>Match a ZIP by the code in its filename. Reopen the original pairing to check the clip, words and private timing review.</p>
      ${teaserKits.map(kit => `<p><a href="${momentPath(link, kit.revision_id, kit.moment)}/${kit.render_id}/kit?saved=${kit.id}">
        ${e(kit.clip)} · ${e(marketingChannels[kit.channel])} · ${e(kit.revision)} · ${kit.release_id ? 'Release' : 'Prelaunch'}</a>
        <br><code class="preview-hash">${kit.id}</code></p>`).join('')}
    </section>` : ''}
    <div class="detail-grid studio-grid">
      <section class="panel" id="campaign-brief"><h2>Campaign brief</h2>
        ${audienceDraft?`<p>From <a href="${projectPath(audienceDraft.owner)}/production/${audienceDraft.plan}/${audienceDraft.piece}/audience?draft=${audienceDraft.id}#campaign">First audience · Draft ${audienceDraft.version}</a></p>`:''}
        ${audiencePlan ? `<p>From <a href="${link}/missions/${e(audiencePlan.id)}">your audience plan</a>.
          Saving keeps this brief private. No one is contacted.</p>
          ${brief ? `<h3>Team suggestion</h3><p>${e(audiencePlan.brief.audience)}</p>
            <p>${e(audiencePlan.brief.positioning)}</p><p>${e(audiencePlan.brief.goal)}</p>
            <h3>Your saved brief</h3><p>Copy any ideas you want to keep into the fields below.</p>` :
            '<p>Review the suggested audience, pitch and test before saving. Audience interest is still a guess.</p>'}` : ''}
        ${campaignForm(path, brief ?? audiencePlan?.brief, selected ? `<input type="hidden" name="revisionId" value="${e(selected.id)}">` : '')}
        ${brief && !selected ? `<form class="review" method="post" action="${path}/mission"><button class="quiet">Draft a marketing mission</button></form>` : ''}
      </section>
      <section class="panel" id="draft-copy"><h2>Draft release copy</h2>
        ${revisions.length ? `<form method="post" action="${path}/assets">
          <label>Revision<select name="revisionId">${options(revisionOptions, launchRevision)}</select></label>
          ${source ? `<input type="hidden" name="sourceTaskId" value="${e(source.id)}">
            <p>Review the draft from <a href="${link}/missions/${e(source.mission_id)}#task-${e(source.id)}">${e(source.specialist)}</a> before saving.</p>` : ''}
          ${copyFields({ copy: source?.answer.slice(0, marketingCopyLimit) })}<button class="action">Save copy for review</button></form>` :
        `<p><a href="${link}#revisions">Add a revision</a> to prepare its release copy.</p>`}
      </section>
    </div>
    <section class="panel feedback" id="launch-team"><h2>Launch team</h2>
      ${brief && revisions.length ? canConsultSpecialists(scope) ? launchForm(path, brief, scope,
        `<label>Launch revision<select name="revisionId">${options(revisionOptions, launchRevision)}</select></label>`)
        : `<p><a href="${link}/missions?agents=1#scope">Allow Plan for Local specialist conversations</a> to convene the launch team.</p>`
        : `<p>Save a campaign brief and a revision for release copy. You can <a href="${link}/production/audience">test your audience idea</a> with the team now.</p>`}
    </section>
    <section id="prelaunch-kits" class="panel feedback"><h2>Prelaunch press kits</h2>
      ${prelaunchRevisions.length ? `<form method="get" action="${path}/prelaunch/export">
        <label for="prelaunch-revision">Prelaunch revision</label>
        <select id="prelaunch-revision" name="revision" required><option value="">Choose a revision</option>${options(Object.fromEntries(prelaunchRevisions.map(revision =>
          [revision.id, revision.label])), launchRevision)}</select>
        ${announcementCampaigns.length ? `<label for="press-announcement-campaign">Announcement campaign (optional)</label>
          <select id="press-announcement-campaign" name="campaign"><option value="">Direct announcement link</option>
          ${options(Object.fromEntries(announcementCampaigns.map(item => [item.id, item.label])))}</select>` : ''}
        <button class="quiet">Download prelaunch press kit ZIP</button></form>`
        : '<p>Approve copy, press assets or cover art on an unreleased revision to prepare its kit.</p>'}
    </section>
    <section id="share-kits" class="panel feedback"><h2>Share kits</h2>
      ${releases.length ? `<ul class="index">${releases.map(release => {
        const exportPath = `${path}/releases/${e(release.id)}/export`;
        const campaigns = campaignLinks.filter(campaign => campaign.release_id === release.id);
        return `<li class="project-row" id="share-${e(release.id)}"><div><h3><a href="${releasePath(release.id)}">${e(release.revision)}</a></h3>
          ${release.hasCover ? '<p class="muted">The press kit includes the published cover.</p>' : ''}
          <div class="row"><a href="${exportPath}?format=zip">Download press kit ZIP</a>
          ${release.hasCopy ? `<a href="${exportPath}">Download release copy</a><a href="${exportPath}?format=json">Export copy as JSON</a>` : ''}</div>
          ${campaigns.length ? `<details><summary>Export with a campaign link</summary><form method="get" action="${exportPath}">
            <label>Campaign<select name="campaign">${options(Object.fromEntries(campaigns.map(item => [item.id, item.label])))}</select></label>
            <button class="quiet" name="format" value="zip">Download campaign press kit ZIP</button>
            ${release.hasCopy ? '<button class="quiet" name="format" value="txt">Download campaign copy</button><button class="quiet" name="format" value="json">Export campaign copy as JSON</button>' : ''}
          </form></details>` : ''}</div></li>`;
      }).join('')}</ul>` : '<p>Publish a revision with cover art, approved copy or press assets to download its kit.</p>'}
    </section>
    <section class="panel feedback" id="press-assets"><h2>Press assets</h2>
      ${revisions.length && availableMedia.length ? `<form method="post" action="${path}/media">
        <label>Press asset revision<select name="revisionId">${options(revisionOptions, launchRevision)}</select></label>
        <label>Pinned media or document<select name="versionId">${options(Object.fromEntries(availableMedia.map(version =>
          [version.id, `${version.title} · ${version.label}`])))}</select></label>
        <button class="quiet">Draft press asset</button></form>`
        : `<p>Add a revision and pin an image, audio file, video, or document from the <a href="/studio/library">Library</a>.</p>`}
      ${media.map(asset => pressAsset(asset, path)).join('')}
    </section>
    <section class="feedback" id="release-copy"><h2>Release copy</h2>
      ${assets.length ? assets.map(asset => marketingAsset(asset, path, link)).join('') : '<p>No release copy saved yet.</p>'}
    </section>`, 'studio');
}

export function announcementPage(item, origin, { viewer, following, showTrailer, campaign }) {
  const path = announcementPath(item.id);
  const sharedPath = announcementCampaignPath(item.id, campaign);
  return layout(item.title, `
    <div class="hero"${campaign ? ` data-announcement-activity="${path}/activity" data-campaign="${e(campaign)}"` : ''}>
      <a class="back" href="/">← Discover</a><h1>${e(item.title)}</h1>
      <p><a href="${creatorPath(item.creator_id)}">${e(item.creator)}</a> · ${e(mediaTypes[item.media])}${!item.has_released ? ' · Coming soon' : ''}</p></div>
    <div class="detail-grid"><section class="panel"><h2>About the project</h2>
      <p class="prose">${e(item.pitch)}</p>
      ${item.window && !item.has_released ? `<p>Target release window · ${e(item.window)}</p>` : ''}
      ${showTrailer && item.trailer ? `<h3>Trailer</h3><video class="review-video" controls playsinline preload="metadata"
        aria-label="Project trailer" src="${path}/trailer/${e(item.trailer.id)}">${captionTrack(item.trailer.track, `${path}/trailer/${e(item.trailer.id)}/captions`)}</video>
        ${item.trailer.credit ? `<p>Credit · ${e(item.trailer.credit)}</p>` : ''}` : ''}
      ${item.release_id ? `<p><a class="action" href="${releasePath(item.release_id)}">View current release</a></p>` : ''}</section>
    <section class="panel"><h2>Follow this project</h2><p>Find its announcements and releases in your Following feed.</p>
      ${viewer ? projectFollowForm(item.id, following, { campaign }) :
        `<a class="quiet" href="/community?${e(new URLSearchParams({ returnTo: sharedPath }))}">Sign in to follow project</a>`}
      <label>Announcement link<input readonly value="${e(origin + sharedPath)}"></label>
    </section></div>
    ${campaign ? '<script src="/release-activity.js" defer></script>' : ''}`, 'discovery');
}

export function announcementEditPage({ project, version, draft, published, followers }, origin, trailers, trailer, incomingTrack) {
  const marketing = `${projectPath(project.id)}/marketing`;
  const path = `${marketing}/announcement`;
  const publicPath = announcementPath(project.id);
  const teaser = trailers.find(item => item.version_id === draft?.trailerId);
  const incoming = trailer && trailers.find(item => item.version_id === trailer);
  const incomingChange = incoming && incoming.version_id !== draft?.trailerId;
  const preview = (asset, track, label) => `<figure class="announcement-preview">
    <figcaption><strong>${e(asset.title)}</strong><br>${e(asset.label)}
      ${track ? `<br>Captions · ${e(track.label)} (${e(track.language)})` : ''}</figcaption>
    <video class="review-video" controls playsinline preload="metadata" aria-label="${label}"
      src="${assetPath(asset.asset_id)}/versions/${e(asset.version_id)}/preview">${track ? captionTrack(track,
        `${projectPath(project.id)}/${track.playtest ? 'playtest-trailers' : 'content/renders'}/${e(track.renderId)}/captions`) : ''}</video></figure>`;
  const trailerMissing = draft?.trailerId && !teaser;
  const differs = JSON.stringify(draft) !== JSON.stringify(published);
  const versionInput = `<input type="hidden" name="version" value="${e(version)}">`;
  return layout(`${project.title} announcement`, `
    <div class="hero"><a class="back" href="${marketing}">← Marketing</a><h1>Project announcement</h1>
      <p>${e(project.title)} · ${formatBytes.format(followers)} ${followers === 1 ? 'project follower' : 'project followers'}</p>
      ${published ? `<a href="${publicPath}">View published announcement</a>
        <a href="${marketing}/audience#announcement-campaigns">Announcement campaigns</a>` : ''}</div>
    <div class="detail-grid studio-grid"><section class="panel"><h2>Edit announcement</h2>
      <form method="post" action="${path}/save">${versionInput}
        ${area('pitch', 'Public pitch', announcementLimits.pitch, draft?.pitch)}
        <label>Target release window (optional)<input name="window" maxlength="${announcementLimits.window}" value="${e(draft?.window)}"></label>
        <label>Pinned trailer (optional)<select name="trailerId"><option value="">No trailer</option>
          ${options(Object.fromEntries(trailers.map(item => [item.version_id, `${item.title} · ${item.label}`])), trailer || draft?.trailerId)}</select></label>
        ${incomingChange ? `<p class="notice">Preview from Library. If you select another trailer, save the draft to review it.</p>
          ${preview(incoming, incomingTrack, 'Incoming trailer')}` : ''}
        <button class="action">Save announcement draft</button></form></section>
    <section class="panel"><h2>Review saved announcement</h2>
      ${draft ? `<p class="prose">${e(draft.pitch)}</p>${draft.window ? `<p>Target release window · ${e(draft.window)}</p>` : ''}
        ${teaser ? `${preview(teaser, draft.trailerTrack, 'Draft trailer')}
          ${teaser.credit ? `<p>Credit · ${e(teaser.credit)}</p>` : ''}
          ${teaser.rights ? `<p>Usage rights · ${e(teaser.rights)}</p>` : ''}` : ''}
        ${trailerMissing ? '<p>Pin the selected trailer again or save a new trailer selection.</p>' : ''}
        ${!incomingChange && !trailerMissing && (!published || differs) ? `<form method="post" action="${path}/publish">${versionInput}
          <button class="action">${published ? 'Publish announcement update' : 'Publish announcement'}</button></form>` : ''}`
        : '<p>Save a draft to review the public pitch and trailer.</p>'}
      ${published ? `<div class="review"><label>Published announcement link<input readonly value="${e(origin + publicPath)}"></label>
        <form method="post" action="${path}/withdraw">${versionInput}<button class="quiet">Withdraw announcement</button></form></div>` : ''}
    </section></div>`, 'studio');
}

function releaseActivityCounts(visits, clicks) {
  return `${formatBytes.format(visits)} ${visits === 1 ? 'visit' : 'visits'} ·
    ${formatBytes.format(clicks)} destination ${clicks === 1 ? 'click' : 'clicks'}`;
}

function hostedExperienceCounts({ starts, completions }) {
  return starts > 0 ? `<p>Hosted player · ${formatBytes.format(starts)} ${starts === 1 ? 'start' : 'starts'}
    · ${formatBytes.format(completions)} ${completions === 1 ? 'completion' : 'completions'}</p>` : '';
}

function steamReportSummary(report) {
  return `<time datetime="${e(report.first_day)}">${e(report.first_day)}</time> to
    <time datetime="${e(report.last_day)}">${e(report.last_day)}</time> · ${steamMetricEntries(report)
      .map(([label, value]) => `${e(label)} ${formatBytes.format(value)}`).join(' · ')}`;
}

function steamReportForm(base, campaignId, targetId, report) {
  return `<form method="post" action="${base}/audience/steam-report">
    <input type="hidden" name="campaignId" value="${e(campaignId)}">
    <input type="hidden" name="targetId" value="${e(targetId)}">
    ${report ? `<input type="hidden" name="reportId" value="${e(report.id)}">
      <input type="hidden" name="version" value="${e(report.version)}">` : ''}
    <label>First report date<input type="date" name="firstDay" value="${e(report?.first_day)}" required></label>
    <label>Last report date<input type="date" name="lastDay" value="${e(report?.last_day)}" required></label>
    ${Object.entries(steamMetrics).map(([key, label]) => `<label>${e(label)}<input type="number" min="0" step="1"
      name="${key}" value="${e(report?.[key])}"></label>`).join('')}
    <button class="quiet">${report ? 'Update Steamworks results' : 'Save Steamworks results'}</button></form>`;
}

function steamCampaignResults(base, link, archived) {
  return link.steamDestinations.map(target => {
    const reports = link.steamReports.filter(row => row.target_id === target.targetId);
    return `<section class="review"><h4>Steamworks · App ${e(target.appId)}</h4>
      ${archived || !target.available ? '' : `<label>Steam campaign link<input readonly value="${e(steamCampaignUrl(target.url, link.id))}"></label>`}
      <details><summary>Record Steamworks results</summary>
        <p>In Steamworks UTM Analytics, filter to this app, source “gamebrain,” medium “release,” and the campaign below. Use the same dates here. Leave unreported counts blank.</p>
        <label>Steamworks campaign filter<input readonly value="${e(steamCampaignTag(link.id))}"></label>
        ${steamReportForm(base, link.id, target.targetId)}</details>
      ${reports.length ? `<ul class="index">${reports.map(report => `<li id="steam-report-${e(report.id)}">
        <p>${steamReportSummary(report)}</p><p class="muted">Recorded from Steamworks on
          <time datetime="${e(report.recorded_at)}">${formatUtc.format(new Date(report.recorded_at))} UTC</time></p>
        <details><summary>Update report</summary>${steamReportForm(base, link.id, target.targetId, report)}</details>
      </li>`).join('')}</ul>` : ''}</section>`;
  }).join('');
}

function placementTeam(item, base, path, scope) {
  const team = item.followUp;
  const request = item.release_available && canConsultSpecialists(scope) ? `<form method="post" action="${path}/follow-up">
    <input type="hidden" name="requestId" value="${randomUUID()}">
    <input type="hidden" name="scopeId" value="${e(scope.id)}">
    <button class="action">${scope.mode === 'yolo' ? 'Run follow-up team' : 'Draft follow-up copy'}</button></form>` : '';
  if (!team) return request;
  return `<section class="placement-team">
    <h4>Latest follow-up</h4>
    <p class="meta">${formatUtc.format(new Date(team.captured))} UTC · ${releaseActivityCounts(team.visits, team.clicks)}</p>
    ${team.advice ? `<p><strong>${e(team.specialist)}</strong></p><p class="prose">${e(team.advice)}</p>` : ''}
    <div class="reply-actions">
      ${team.copy_id ? `<a href="${base}/assets/${e(team.copy_id)}/review">${team.approved_at ? 'Read approved follow-up' : 'Review draft'} · ${e(team.writer)}</a>` : ''}
      <a href="${projectPath(item.project_id)}/missions/${e(team.id)}">${team.state === 'draft' ? 'Review team assignment' : 'Open team handoffs'}</a>
    </div>
    ${request ? `<details><summary>Ask again with current results</summary>${request}</details>` : ''}
  </section>`;
}

function launchPlacement(item, releases, base, origin, activity, scope, previousPlan) {
  const path = `${base}/launch/${e(item.id)}`;
  const available = item.release_available && !item.retired_at && !item.cancelled_at && (!item.kit_id || item.kit_available);
  const closed = item.delivered_at || item.cancelled_at;
  const choices = item.campaign_id || item.retired_at ? [] : releases.filter(release => release.revision_id === item.revision_id &&
    (!item.follow_up_release_id || release.id === item.follow_up_release_id));
  let status = 'Awaiting publication';
  if (item.cancelled_at) status = 'Cancelled';
  else if (item.delivered_at) status = 'Delivery recorded';
  else if (available) status = 'Ready to share';
  else if (item.retired_at || item.campaign_id) status = 'Handoff unavailable';
  else if (choices.length) status = 'Ready to prepare';
  const campaign = item.campaign_id && campaignReleasePath(item.release_id, item.campaign_id);

  return `<article class="revision panel" id="placement-${e(item.id)}">
    <header><h3>${e(item.destination)}</h3><span class="type">${status}</span></header>
    <p>Target date <time datetime="${e(item.target_day)}">${e(item.target_day)}</time> · ${e(item.revision)} · ${e(marketingChannels[item.channel])}</p>
    ${item.kit_id ? `<p class="meta">Teaser · ${item.start_ms / 1000}–${item.end_ms / 1000} s · Kit ${e(item.kit_id.slice(0, 8))}</p>
      ${!item.kit_available ? '<p>Check the original video approval and Library pin before sharing.</p>' : ''}` : ''}
    ${item.previous_placement_id ? `<p><a href="${previousPlan}#placement-${e(item.previous_placement_id)}">Previous placement</a></p>` : ''}
    <details><summary>Review ${e(item.title)}</summary><p class="prose">${e(item.copy)}</p>
      <p><a href="${base}#asset-${e(item.asset_id)}">Open approved copy</a></p></details>
    ${!closed && choices.length ? `<form method="post" action="${path}/prepare">
      <label>Published release<select name="releaseId">${options(Object.fromEntries(choices.map(release =>
        [release.id, `${release.revision} · ${formatUtc.format(new Date(release.created_at))} UTC · ${release.id.slice(0, 8)}`])))}</select></label>
      ${item.availablePress?.length ? `<details><summary>Select press assets</summary>
        <fieldset class="scope-actions"><legend>Include in this placement</legend>
          ${item.availablePress.map(version => `<label><input type="checkbox" name="press-${e(version.id)}" value="yes">
            ${e(version.title)} · ${e(version.label)}</label>`).join('')}
        </fieldset></details>` : ''}
      <button class="action">Prepare release handoff</button></form>` : ''}
    ${available ? `<label>Tracked release URL<input readonly value="${e(origin + campaign)}"></label>
      <div class="row"><a href="${path}/copy">Download placement copy</a>
        ${item.press_versions === null ? `<a href="${base}/releases/${e(item.release_id)}/export?format=zip&amp;campaign=${e(item.campaign_id)}">Download campaign press kit</a>`
          : item.pressReady ? `<a href="${path}/press">Download placement kit</a>` : ''}</div>
      ${item.pressCount && !item.pressReady ? '<p>A selected press asset is unavailable.</p>' : ''}` : ''}
    ${campaign ? `<p class="meta">Release ${e(item.release_id.slice(0, 8))}</p><p>${activity ? `${releaseActivityCounts(activity.visits, activity.clicks)} · ` : ''}
      <a href="${base}/audience#campaign-${e(item.campaign_id)}">View campaign activity</a></p>` : ''}
    ${activity ? hostedExperienceCounts(activity) : ''}
    ${item.delivered_at ? `<p>Recorded <time datetime="${e(item.delivered_at)}">${formatUtc.format(new Date(item.delivered_at))} UTC</time></p>
      <p class="prose">${e(item.receipt)}</p>
      ${placementTeam(item, base, path, scope)}
      <form method="post" action="${base}/audience/analysis">
        <input type="hidden" name="releaseId" value="${e(item.release_id)}">
        <input type="hidden" name="campaignId" value="${e(item.campaign_id)}">
        <button class="quiet">Draft placement analysis</button>
      </form>` : ''}
    ${!closed ? `<div class="review">
      ${campaign ? `<form method="post" action="${path}/deliver">
        ${area('receipt', 'Posting URL or delivery reference', launchPlacementLimits.receipt)}
        <button class="action">Record delivery</button></form>` : ''}
      <details><summary>Reschedule or cancel</summary>
        <form method="post" action="${path}/reschedule">
          <input type="hidden" name="expectedDay" value="${e(item.target_day)}">
          <label>New target date<input type="date" name="day" value="${e(item.target_day)}" required></label>
          <button class="quiet">Save target date</button></form>
        <form method="post" action="${path}/cancel"><button class="quiet">Cancel placement</button></form>
      </details></div>` : ''}
    </article>`;
}

function launchTeaser({ release, delivery, rehearsal, startMs, endMs, kit, clipUrl }, selected) {
  const destination = release.hasHostedVideo ? 'Watch film' : release.hasWebBuild ? 'Play in browser' :
    delivery.destination.platform || delivery.destination.type;
  const targets = [...(delivery.downloads ?? []), ...(delivery.storefronts ?? [])];
  return `<video class="review-video" aria-label="Approved campaign teaser" controls playsinline preload="metadata"
      src="${e(clipUrl)}"></video>
    <p class="meta">${startMs / 1000}–${endMs / 1000} s · ${e(selected.revision)}</p>
    <h3>${e(release.title)} · ${e(destination)}</h3>
    <p class="meta">Published ${formatUtc.format(new Date(release.created_at))} UTC
      ${targets.map(item => `<br>${e(item.platform)} · ${e(item.revision)}`).join('')}</p>
    <details><summary>Release details</summary>
      <p>Release ${e(release.id.slice(0, 8))} · Revision ${e(selected.revision_id.slice(0, 8))}</p>
      <p>Kit ${e(kit.id.slice(0, 8))} · Message ${e(selected.id.slice(0, 8))}</p></details>
    <div class="reply-actions"><a href="${e(rehearsal)}">Compare with the original</a></div>`;
}

export function launchPlanPage({ project, placements, approvedCopy, releases, copyId, teaser }, origin, activityByCampaign, scope) {
  const base = `${projectPath(project.id)}/marketing`;
  const selected = approvedCopy.find(item => item.id === copyId);
  if (copyId !== null && !selected) {
    return layout(`${project.title} launch plan`, `<section class="panel" id="plan-copy">
      <h1>This link needs one active approved message</h1>
      <p>Check the wording in Marketing or choose another message from this project.</p>
      <div class="row"><a href="${base}#release-copy">Review approved copy</a>
        <a href="${base}/launch">Open full launch plan</a></div></section>`, 'studio');
  }
  const plan = selected ? `${base}/launch` : '';
  return layout(`${project.title} launch plan`, `
    <div class="launch-heading"><a class="back" href="${base}">← Marketing</a>
      <div><h1>Launch plan</h1><a class="quiet" href="${base}/audience">Audience activity</a></div></div>
    <div class="launch-plan">
    <section class="panel" id="plan-copy"><h2>${teaser ? 'Check your teaser' : 'Plan a placement'}</h2>
      ${teaser && placements.length ? '<a class="back" href="#placements">See placements for this kit ↓</a>' : ''}
      ${teaser ? launchTeaser(teaser, selected) : ''}
      ${selected ? `<p class="meta">${teaser ? '' : `${e(selected.revision)} · Revision ${e(selected.revision_id.slice(0, 8))} · Message ${e(selected.id.slice(0, 8))} · `}${e(marketingChannels[selected.channel])}</p>
        <h3>${e(selected.title)}</h3><p class="prose">${e(selected.copy)}</p>
        <div class="reply-actions">${!teaser && placements.length ? '<a href="#placements">See placements for this message</a>' : ''}
          <a href="${plan}">Open full launch plan</a></div>` : ''}
      ${approvedCopy.length ? `<form method="post" action="${base}/launch${teaser ? '/kit/' + e(teaser.kit.id) : ''}">
        <input type="hidden" name="requestId" value="${randomUUID()}">
        ${teaser ? `<input type="hidden" name="review" value="${teaser.review}">` : ''}
        ${selected ? `<input type="hidden" name="assetId" value="${e(selected.id)}">`
          : `<label>Approved copy<select name="assetId" required>
            ${approvedCopy.length > 1 ? '<option value="">Choose a message</option>' : ''}
            ${options(Object.fromEntries(approvedCopy.map(item =>
              [item.id, `${item.revision} · ${marketingChannels[item.channel]} · ${item.title} · ${item.id.slice(0, 8)}`])))}</select></label>`}
        ${input('destination', 'Channel or destination', launchPlacementLimits.destination)}
        ${input('day', 'Target date', 10, 'date')}
        ${teaser ? `<p>Prepare one MP4, the approved words and a tracked link to this release. You decide when to post.</p>
          <button class="action">Prepare this placement</button>`
          : `<p>Prepare the handoff when its revision is published. Post through your chosen channel, then record the delivery here.</p>
            <button class="action">Add placement</button>`}</form>`
        : `<p><a href="${base}#release-copy">Approve release copy</a> to plan a placement.</p>`}</section>
    <section class="feedback" id="placements"><h2>${teaser ? 'Placements for this kit' : selected ? 'Placements for this message' : 'Placements'}</h2>
      ${selected && placements.some(item => item.delivered_at) ? '<p>Visits count browsers per day. A click alone cannot tell you whether someone played or watched.</p>' : ''}
      ${placements.length ? placements.map(item => launchPlacement(item, releases, base, origin, activityByCampaign.get(item.campaign_id), scope, plan)).join('')
        : teaser ? '<p>After you prepare a placement, download the ZIP and check it before posting. Return here to record the delivery and review the response with your team.</p>'
          : '<p>No placements planned yet.</p>'}</section></div>`, 'studio');
}

export function audiencePage({ project, releases, links }, origin, announcement, scope) {
  const base = `${projectPath(project.id)}/marketing`;
  const status = release => release.withdrawn_at ? 'Withdrawn' : release.held ? 'Moderation hold' : '';
  const available = releases.filter(release => !status(release));
  const announcementOptions = Object.fromEntries(announcement.links.map(link => [link.id, link.label]));
  const counts = ({ visits, destinations, clicks = destinations.reduce((total, row) => total + row.clicks, 0) }) =>
    releaseActivityCounts(visits ?? 0, clicks);
  const breakdown = (rows, label) => rows.length ? `<details><summary>Clicks by destination</summary>
    <ul class="index">${rows.map(row => `<li>${e(row.label)}${row.revision === label ? '' : ` · ${e(row.revision)}`}
      · ${formatBytes.format(row.clicks)} ${row.clicks === 1 ? 'click' : 'clicks'}</li>`).join('')}</ul></details>` : '';
  const analysis = (releaseId, campaignId) => `<form method="post" action="${base}/audience/analysis">
    <input type="hidden" name="releaseId" value="${e(releaseId)}">
    ${campaignId ? `<input type="hidden" name="campaignId" value="${e(campaignId)}">` : ''}
    <button class="quiet">Draft campaign analysis</button></form>`;
  return layout('Audience activity', `
    <div class="hero"><a class="back" href="${base}">← Marketing</a><h1>Audience activity</h1>
      <p>Release totals count one reported visit and one open per browser each UTC day. Each destination has its own unique click count. Hosted player reports follow the campaign used at the start.</p>
      <a class="quiet" href="${projectPath(project.id)}#audience-feedback">Read audience feedback</a></div>
    <section class="panel feedback" id="announcement-campaigns"><h2>Announcement campaigns</h2>
      ${announcement.active ? `<form method="post" action="${base}/audience/announcement">
        ${input('label', 'Announcement campaign name', 80)}<button class="quiet">Create announcement link</button></form>`
        : `<p>${announcement.links.length ? 'Prelaunch activity has closed.' :
          `<a href="${base}/announcement">Publish a prelaunch announcement</a> to start tracking its campaigns.`}</p>`}
      ${announcement.links.length ? `<p>Visits count the first campaign visit per browser each UTC day. First-time follows are credited to the campaign link used to follow.</p>
        <ul class="index">${announcement.links.map(link => `<li class="project-row" id="announcement-campaign-${e(link.id)}"><div>
          <h3>${e(link.label)}</h3><p>${formatBytes.format(link.visits)} ${link.visits === 1 ? 'visit' : 'visits'}
            · ${formatBytes.format(link.follows)} first-time ${link.follows === 1 ? 'follow' : 'follows'}</p>
          ${announcement.active ? `<label>Announcement campaign URL<input readonly
            value="${e(origin + announcementCampaignPath(project.id, link.id))}"></label>` : ''}</div></li>`).join('')}</ul>` : ''}
    </section>
    ${announcement.links.length ? `<section class="panel feedback" id="announcement-review"><h2>Review announcement results</h2>
      ${canConsultSpecialists(scope) ? `<form method="post" action="${base}/audience/announcement-review">
        <input type="hidden" name="requestId" value="${randomUUID()}">
        <input type="hidden" name="scopeId" value="${e(scope.id)}">
        <label for="announcement-review-campaign">Campaign to review</label>
        <select id="announcement-review-campaign" name="campaignId" required>${options(announcementOptions)}</select>
        ${announcement.links.length > 1 ? `<label for="announcement-review-comparison">Compare with (optional)</label>
          <select id="announcement-review-comparison" name="comparisonId"><option value="">No comparison</option>
            ${options(announcementOptions)}</select>` : ''}
        ${area('question', 'Question for the marketing team (optional)', announcementLimits.reviewQuestion)}
        <button class="action">${scope.mode === 'yolo' ? 'Run announcement review' : 'Draft announcement review'}</button>
      </form>` : `<p><a href="${projectPath(project.id)}/missions?agents=1#scope">Allow Plan for local specialists</a> to review the saved counts.</p>`}
    </section>` : ''}
    <div class="detail-grid studio-grid"><section class="panel"><h2>Releases</h2>
      ${releases.length ? `<ul class="index">${releases.map(release => `<li class="project-row"><div>
        <h3>${status(release) ? e(release.label) : `<a href="${releasePath(release.id)}">${e(release.label)}</a>`}</h3>
        <p>${counts(release)} · ${formatBytes.format(release.notes)} feedback notes</p>
        ${hostedExperienceCounts(release)}
        ${breakdown(release.destinations, release.label)}
        ${analysis(release.id)}
        ${status(release) ? `<p class="muted">${e(status(release))}</p>` : ''}</div></li>`).join('')}</ul>`
        : '<p>Publish a revision to start measuring release activity.</p>'}</section>
    <section class="panel"><h2>Create campaign link</h2>
      ${available.length ? `<form method="post" action="${base}/audience">
        <label>Published release<select name="releaseId">${options(Object.fromEntries(available.map(item => [item.id, item.label])))}</select></label>
        ${input('label', 'Campaign link name', 80)}<button class="quiet">Create link</button></form>` : '<p>Campaign links are available for published releases.</p>'}</section></div>
    <section class="panel feedback"><h2>Campaign links</h2>
      ${links.length ? `<ul class="index">${links.map(link => {
        const release = releases.find(item => item.id === link.release_id);
        return `<li class="project-row" id="campaign-${e(link.id)}"><div><h3>${e(link.label)}</h3>
          <p>${e(release.label)} · ${counts(link)}</p>
          ${hostedExperienceCounts(link)}
          ${breakdown(link.destinations, release.label)}
          ${analysis(link.release_id, link.id)}
          ${status(release) ? `<p class="muted">${e(status(release))}</p>`
            : `<label>Campaign URL<input readonly value="${e(origin + campaignReleasePath(link.release_id, link.id))}"></label>`}
          ${steamCampaignResults(base, link, Boolean(status(release)))}
        </div></li>`;
      }).join('')}</ul>` : '<p>Create a link for a specific channel or outreach effort.</p>'}
    </section>`, 'studio');
}

function missionProgress(mission) {
  const state = mission.prototype_result === 2 ? 'Needs attention' : mission.prototype_result === 1 ? 'Phone check failed'
    : mission.prototype_result === 3 ? 'Retest passed' : mission.prototype_result === 4 ? 'Retest failed'
    : mission.tasks && mission.completed === mission.tasks ? 'Completed'
    : mission.roundtable_paused && mission.state === 'ready' ? 'Held by roundtable'
      : ({ draft: 'Draft', ready: 'Ready', paused: 'Paused' }[mission.state] ?? mission.state);
  return `${state} · ${mission.completed} of ${mission.tasks} tasks complete`;
}

export function missionIndex(project, missions, scope, discovered = null, brief = null,
  { canBuildAndroid, canBuildGodotWeb, godotConfigured, godotDesktopPlatform, canCheckAndroid, portableEngineConfigured, canBuildUnity, canBuildUnreal,
    stagedEditors = [], networkBuildOptions = [], browserQaConfigured, desktopStartupPlatform } = {}) {
  const path = `${projectPath(project.id)}/missions`;
  const pipelineChoices = Object.fromEntries(Object.entries(portablePlans).filter(([, actions]) => actions.every(action => scope?.actions.includes(action)))
    .map(([key]) => [key, { 'test-build': 'Test then build', test: 'Test', build: 'Build' }[key]]));
  const portableChoices = portableEngineConfigured && scope?.agents.includes(portableSpecialist.id) ? pipelineChoices : {};
  const portableBrowserCheck = portableChoices.build && browserQaConfigured && canRunBrowserQa(scope);
  const portableDesktopCheck = portableChoices.build && desktopStartupPlatform && canRunDesktopStartup(scope);
  return layout(`${project.title} missions`, `
    <div class="hero"><a class="back" href="${projectPath(project.id)}">← ${e(project.title)}</a>
      <h1>Missions</h1><p>Plan a sequence of specialist tasks and follow their reports through to revision review.</p>
      <p><a href="${projectPath(project.id)}/responsibilities">Crew responsibilities</a> · <a href="${projectPath(project.id)}/crew-review">Check crew choices</a></p>
      ${scope?.agents.includes(browserBuildSpecialist.id) && scope.actions.includes('build') ? `<a class="quiet" href="${path}/browser-assets">Build with Library assets</a>` : ''}
    </div>
    <div class="detail-grid studio-grid"><section><h2>Project missions</h2>
      ${missions.length ? `<ul class="index">${missions.map(mission => `<li class="project-row"><div>
        <h3><a href="${path}/${e(mission.id)}">${e(mission.title)}</a></h3>
        <p class="muted">${e(missionProgress(mission))}</p></div></li>`).join('')}</ul>`
        : '<p class="empty">Draft a mission to plan the work and assign specialists.</p>'}
    </section><section class="panel" id="new-mission"><h2>New mission</h2>
      <form method="post" action="${path}">${input('title', 'Mission title', 120)}
        ${brief ? `<input type="hidden" name="briefId" value="${e(brief.id)}">` : ''}
        ${area('goal', 'Goal and acceptance criteria', briefLimit, brief?.body)}<button class="action">Create draft</button></form>
    </section></div>
    ${canBuildGodotWeb && scope?.agents.includes(godotSpecialist.id) && scope.actions.includes('build') ? `
      <section class="panel feedback"><h2>Godot Web build</h2>
        <form method="post" action="${path}/godot-web">
          <label>Web export preset<input name="preset" value="Web" maxlength="100" required></label>
          <button class="action">Draft Godot Web build</button>
        </form>
      </section>` : ''}
    ${godotDesktopPlatform && scope?.agents.includes(godotSpecialist.id) && ['build', 'test'].every(action => scope.actions.includes(action)) ? `
      <section class="panel feedback"><h2>Godot desktop check</h2>
        <form method="post" action="${path}/godot-desktop-check">
          <label>Desktop export preset<input name="preset" value="${godotDesktopPlatform === 'windows' ? 'Windows Desktop' : 'Linux Desktop'}" maxlength="100" required></label>
          ${input('expectedLog', 'Expected packaged log line', packageCheckLogLimit)}
          <p class="muted">Use the exact line the packaged game should record during startup.</p>
          <button class="action">Draft Godot desktop check</button>
        </form>
      </section>` : ''}
    ${canCheckAndroid && scope?.agents.includes(godotSpecialist.id) && ['build', 'test'].every(action => scope.actions.includes(action)) ? `
      <section class="panel feedback"><h2>Godot Android check</h2>
        <form method="post" action="${path}/godot-android-check">
          <label>Android export preset<input name="preset" value="Android" maxlength="100" required></label>
          ${input('expectedLog', 'Expected Android log line', packageCheckLogLimit)}
          <p class="muted">Use the exact line the debug APK should record during startup on the test emulator.</p>
          <button class="action">Draft Godot Android check</button>
        </form>
      </section>` : ''}
    ${canBuildAndroid && scope?.agents.includes(godotSpecialist.id) && scope.actions.includes('build') ? `
      <section class="panel feedback"><h2>Android build</h2>
        <p>Export and test a signed debug APK on the configured Android emulator.</p>
        <form method="post" action="${path}/godot-android">
          <label>Godot Android export preset<input name="preset" value="Android" maxlength="100" required></label>
          <button class="action">Draft Godot Android build</button>
        </form></section>` : ''}
    ${godotConfigured && scope?.agents.includes(godotSpecialist.id) && scope.actions.includes('improve') ? `
      <section class="panel feedback"><h2>Move a Godot scene node</h2>
        <form method="post" action="${path}/godot-scene">
          <label>Scene file<input name="scene" placeholder="levels/relay.tscn" maxlength="240" required></label>
          <label>Node path inside the scene<input name="node" placeholder="Props/Beacon" maxlength="240" required></label>
          <label>New local position<input name="position" placeholder="12, -3 or 12, -3, 5" maxlength="80" required></label>
          <p class="muted">Use two coordinates for a Node2D or three for a Node3D. Enter a period for the scene root.</p>
          <button class="action">Draft scene placement</button>
        </form></section>` : ''}
    ${stagedEditors.filter(engine => scope?.agents.includes('gamebrain-' + engine) && scope.actions.includes('test')).map(engine => `
      <section class="panel feedback"><h2>${editorNames[engine]} editor check</h2>
        <p>Run the configured suite on a staged project copy.</p>
        <form method="post" action="${path}/editor-check"><input type="hidden" name="engine" value="${e(engine)}">
          <button class="action">Draft ${editorNames[engine]} editor check</button></form></section>`).join('')}
    ${canBuildUnity && scope?.agents.includes(unityBuildSpecialist.id) && scope.actions.includes('build') ? `
      <section class="panel feedback"><h2>Unity desktop build</h2>
        <p>Use the project's editor version and build settings to package an x86-64 player for this Studio host.</p>
        <form method="post" action="${path}/unity-desktop"><button class="action">Draft Unity desktop build</button></form>
      </section>` : ''}
    ${canBuildUnreal && scope?.agents.includes(unrealBuildSpecialist.id) && scope.actions.includes('build') ? `
      <section class="panel feedback"><h2>Unreal desktop build</h2>
        <p>Cook and package the project with the recorded Unreal version for this desktop host.</p>
        <form method="post" action="${path}/unreal-desktop"><button class="action">Draft Unreal desktop build</button></form>
      </section>` : ''}
    ${networkBuildOptions.length && Object.keys(pipelineChoices).length ? `
      <section class="panel feedback"><h2>Mapped worker pipeline</h2>
        <form method="post" action="${path}/network-build">
          <label>Build worker<select name="worker">${options(Object.fromEntries(networkBuildOptions.map(worker => [worker.id, worker.name])))}</select></label>
          ${pipelineChoices.test ? `<label>Worker pipeline actions<select name="plan">${options(pipelineChoices, 'build')}</select></label>
            <p>Test requires a portable pipeline with a test profile on the mapped worker.</p>` : ''}
          <button class="action">${pipelineChoices.test ? 'Draft mapped pipeline' : 'Draft network build'}</button>
        </form>
      </section>` : ''}
    ${networkBuildOptions.length > 1 && pipelineChoices['test-build'] ? `
      <section class="panel feedback"><h2>Multiplatform release candidate</h2>
        <form method="post" action="${path}/network-matrix">
          <input type="hidden" name="scopeId" value="${e(scope.id)}">
          <input type="hidden" name="requestId" value="${randomUUID()}">
          <fieldset class="scope-actions"><legend>Mapped workers</legend>
            ${networkBuildOptions.map(worker => `<label><input type="checkbox" name="target-${e(worker.id)}" value="yes"> ${e(worker.name)}</label>`).join('')}
          </fieldset>
          <p>Select up to eight targets. Every worker must pass its source test before any export starts.</p>
          <label>Expected packaged startup line <span class="muted">Optional</span><input name="startupLog" maxlength="${desktopStartupMarkerLimit}"></label>
          <p class="muted">This line applies to desktop packages. Every selected desktop worker must have a launcher.</p>
          <button class="action">Draft release candidate</button>
        </form>
      </section>` : ''}
    ${Object.keys(portableChoices).length ? `<section class="panel feedback"><h2>Portable engine pipeline</h2>
      <form method="post" action="${path}/portable-engine">
        <label>Pipeline actions<select name="plan">${options(portableChoices)}</select></label>
        ${portableBrowserCheck || portableDesktopCheck ? `<details><summary>Check the finished package</summary>
          <p class="muted">Include Build and choose one check to save the tested package as a private revision.</p>
          ${portableBrowserCheck ? browserQaStepFields({ optional: true, stepsField: 'playtestSteps' }) : ''}
          ${portableDesktopCheck ? `<label>Expected desktop startup line<input name="startupLog" maxlength="${desktopStartupMarkerLimit}"></label>` : ''}
        </details>` : ''}
        <button class="action">Draft portable pipeline</button>
      </form></section>` : ''}
    <section class="panel feedback" id="scope"><h2>Execution scope</h2>
      <p class="muted">Use dedicated OpenBot agents or an enabled local worker for this workspace.
        Scoped YOLO starts tasks when their mission is marked ready. Both modes retain any approval OpenBot asks for.</p>
      <p><a href="${path}?agents=1#scope">Check available specialists</a></p>
      ${discovered ? `<p class="notice">${discovered.length
        ? discovered.map(agent => `${e(agent.name)} (${e(agent.id)})`).join(', ')
        : 'No configured specialists are available.'}</p>` : ''}
      <form method="post" action="${path}/scope">
        <label>Workspace directory<input name="workspace" maxlength="1024" value="${e(scope?.workspace)}" required></label>
        <label>Specialist and worker IDs <span class="muted">Separated by commas</span>
          <input name="agents" maxlength="4128" value="${e(scope?.agents.join(', '))}" required></label>
        <label>Execution mode<select name="mode">${options(modes, scope?.mode ?? 'mission')}</select></label>
        <fieldset class="scope-actions"><legend>Allowed actions</legend>
          ${productionActions.map(action => `<label><input type="checkbox" name="allow-${action}" value="yes"
            ${scope?.actions.includes(action) ? 'checked' : ''}> ${e(actionLabels[action])}</label>`).join('')}
        </fieldset>
        <label><input type="checkbox" name="automaticCouncil" value="yes" ${scope?.automaticCouncil ? 'checked' : ''}>
          Review new revisions automatically</label>
        <p class="muted">Allow Plan for the local review council. Mission approval prepares a draft. Scoped YOLO starts the review.</p>
        <label><input type="checkbox" name="automaticToolSearch" value="yes" ${scope?.automaticToolSearch ? 'checked' : ''}>
          Suggest tool searches for new Canvas briefs</label>
        <p class="muted">Allow Plan for Local specialist conversations. Mission approval prepares a draft. Scoped YOLO starts the local specialist.</p>
        <button class="quiet">Save execution scope</button>
      </form>
    </section>`, 'studio');
}

export function browserAssetsPage(project, assets, scope, selected, surface, control) {
  const base = `${projectPath(project.id)}/missions`;
  const enabled = scope?.agents.includes(browserBuildSpecialist.id) && scope.actions.includes('build');
  const labels = Object.fromEntries(assets.map(asset => [asset.version_id, `${asset.title} · ${asset.label} · ${asset.filename}`]));
  const selectedAsset = assets.find(asset => asset.version_id === selected);
  const stationIcon = control != null ? stationControlPath(control, selectedAsset) : undefined;
  if (stationIcon && (surface || project.media !== 'game')) throw new StudioError('Choose a game and one control.');
  const weatherCue = selectedAsset?.filename === 'earshot-cue.wav';
  const suggestedPath = selectedAsset?.filename === 'deformation.glb' ? 'models/deformation.glb' : weatherCue ? 'signal.wav' : '';
  const rows = surface ?? [{ version: selected, path: stationIcon ?? suggestedPath }];
  const shortcuts = Object.fromEntries(Object.entries(stationControls).map(([slot, name]) => ['controls/' + slot + '.png', name]));
  const row = index => `<fieldset><legend>Library asset</legend>
    <label>Pinned asset version<select name="asset-${index}" required><option value="">Choose a version</option>${options(labels, rows[index]?.version)}</select></label>
    ${stationIcon ? `<label data-control-slot hidden>Weather Signal control
      <select><option value="">Custom path</option>${options(shortcuts, rows[index]?.path)}</select></label>` : ''}
    <label>Path inside ${browserAssetDirectory}<input name="path-${index}" maxlength="${browserAssetPathLimit}" value="${e(rows[index]?.path)}" placeholder="models/beacon.glb" required></label>
    ${index === 0 ? '' : '<button class="quiet" type="button" data-remove-asset>Remove this asset</button>'}</fieldset>`;
  return layout('Browser build assets', `<div class="hero"><a class="back" href="${base}">← Missions</a><h1>Browser build assets</h1>
    <p>Use exact Library versions in the browser build for ${e(project.title)}.</p></div>
    <section class="panel feedback">
      ${!enabled ? `<p><a href="${base}?agents=1#scope">Allow Build for the Vite Browser Build Specialist</a>.</p>`
        : !assets.length ? '<p><a href="/studio/library">Pin a supported model, image, audio, video, or font from Library.</a></p>'
          : `<form method="post" action="${base}/browser-assets" class="browser-asset-bindings">
            <input type="hidden" name="scopeId" value="${e(scope.id)}">
            ${stationIcon ? `<p>Weather Signal shows each PNG at 24 px beside its label. Check the shape at phone size. Try sending three pulses on channel 7, then reset the station.</p>
              <p>The control paths work with the current Weather Signal example. For another game, enter the paths it uses.</p>
              <details><summary>Control paths</summary><ul>${Object.entries(shortcuts).map(([path, name]) =>
                `<li>${e(name)} · <code>${e(path)}</code></li>`).join('')}</ul></details>` : ''}
            ${weatherCue ? '<p>Weather Signal plays <code>signal.wav</code> when the station comes back online. For your own game, use its expected filename.</p>' : ''}
            ${surface ? '<p>Weather Signal uses these maps on the station platform. Only unambiguous companion maps from the same material are preselected. Review each version before building.</p>' : ''}
            <p>Use the path your game expects. The files become part of the build and can be downloaded after publication.</p>
            <div data-asset-rows>${rows.map((_, index) => row(index)).join('')}</div>
            <template data-asset-template>${row('new')}</template>
            <div class="row"><button class="quiet" type="button" data-add-asset hidden>Add another asset</button>
              <button class="action">Draft browser build</button></div></form><script src="/browser-asset-form.js" defer></script>`}
    </section>`, 'studio');
}

const runLabels = {
  sending: 'Waiting for receipt', queued: 'Queued', starting: 'Starting', running: 'Running', completed: 'Completed',
  failed: 'Failed', interrupted: 'Interrupted', cancelled: 'Cancelled', uncertain: 'Delivery unconfirmed',
  'needs-evidence': 'Handoff report missing', 'closed-unconfirmed': 'Unconfirmed delivery closed'
};

export function charactersPage(project, cards, available) {
  const base = projectPath(project.id);
  const path = base + '/characters';
  const editor = card => `<form method="post" action="${path}${card ? '/' + e(card.id) : ''}">
    <input type="hidden" name="version" value="${card?.version ?? 0}">
    ${card ? '' : `<label>Character ID<input name="id" maxlength="32" pattern="[a-z](?:[a-z0-9]|-){0,31}" placeholder="relay-keeper" required></label>`}
    <label>Character name<input name="name" maxlength="80" required value="${e(card?.name)}"></label>
    ${area('persona', 'Persona and voice', 960, card?.persona)}
    ${area('canon', 'Facts the character knows', 1500, card?.canon)}
    <label>Greeting<input name="greeting" maxlength="420" required value="${e(card?.greeting)}"></label>
    <label>Fallback line<input name="fallback" maxlength="420" required value="${e(card?.fallback)}"></label>
    <button class="action">${card ? 'Save character' : 'Create character'}</button></form>`;
  return layout('Live characters', `<div class="hero"><a class="back" href="${base}/team">← Team</a><h1>Live characters</h1>
    <p>Define who the character is, what they know, and what they say when the local model is unavailable.</p>
    <p><a class="action" href="${base}/casting">Cast a character</a> · <a class="quiet" href="${base}/auditions">Test two characters</a> · Bring a scene idea to the team and try two ways to play it.</p>
    ${available ? `<a class="quiet" href="${base}#revisions">Choose characters for a revision</a>` :
      '<p class="muted">Enable a local text model and live dialogue on the Studio host to playtest these cards.</p>'}</div>
    <div class="detail-grid studio-grid">
      <section><h2>Project characters</h2>
        ${cards.length ? cards.map(card => `<details class="panel"><summary>${e(card.name)} · v${card.version} · <code>${e(card.id)}</code></summary>
          <p><a class="quiet" href="${path}/${e(card.id)}/studio">Character studio</a> · Design a look and try a four-second performance.</p>
          <p><a class="quiet" href="${base}/casting?card=${e(card.id)}">Direct a conversation</a> · Keep the saved name and opening line.</p>
          ${editor(card)}
          <p class="muted">Rehearse a saved line from version ${card.version} with the voice team.</p>
          <div class="row">${['greeting', 'fallback'].map(line => `<a class="quiet"
            href="${base}/content/voice/auditions?cardId=${e(card.id)}&amp;cardVersion=${card.version}&amp;cardLine=${line}">Audition ${line}</a>`).join('')}</div>
        </details>`).join('') : '<p class="empty">No saved characters.</p>'}
      </section><section class="panel"><h2>New character</h2>${editor(null)}</section>
    </div>`, 'studio');
}

export function specialistDirectory(project, query, context) {
  return layout('Studio team',studioTeam(project,query,context,e),'studio');
}

function traceWorksheet(role,sheet) {
  const {columns,rows,tag}=sheet.trace;
  return `<details hidden id="skill-check" class="panel" data-role="${e(role.id)}">
    <summary>${e(sheet.title)}</summary>
    <p class="trace-setup">${e(sheet.help)}</p>
    <div class="trace-compare">
      <div>
        <table class="trace-fields">
          <caption class="sr-only">${e(sheet.title)}</caption>
          <thead><tr><th scope="col">Observation</th>${columns.map(c=>`<th scope="col">${e(c)}</th>`).join('')}</tr></thead>
          <tbody>${rows.map(([name],i)=>`<tr>
            <th scope="row">${e(name)}</th>
            ${columns.map((_,j)=>{
              const [key,full]=sheet.fields[i*2+j];
              return `<td><input name="${key}" aria-label="${e(full)}" autocomplete="off" spellcheck="false"
                maxlength="${tag?20:12}" inputmode="${tag?'text':'numeric'}" autocapitalize="off"></td>`;
            }).join('')}
          </tr>`).join('')}</tbody>
        </table>
        <div class="row"><button type="button" class="action" data-measure>Compare<span class="sr-only"> observations</span></button>
          <button type="button" class="quiet" data-clear>Clear fields</button></div>
      </div>
      <div class="skill-result" role="status" aria-live="polite"></div>
    </div>
    <p class="muted">Your entries stay on this page. Nothing is sent or saved.</p>
  </details>`;
}

function skillWorksheet(role) {
  const sheet = checkSheet(role.id);
  if (!sheet) return '';
  if (sheet.trace) return traceWorksheet(role,sheet);
  return `<details hidden id="skill-check" class="panel" data-role="${e(role.id)}">
    <summary>${e(sheet.title)}</summary>
    <p>${e(sheet.help)}</p>
    ${sheet.examples ? `<details data-check-examples><summary>Try an example</summary>
      <p>${e(sheet.examples.note)}</p>
      <div class="row">${sheet.examples.sets.map(([label],i)=>
        `<button type="button" class="quiet" data-sample="${i}" aria-pressed="false">${e(label)}</button>`).join('')}</div>
      <p class="muted" role="status">These use invented numbers. Clear your own values before trying an example.</p>
    </details>` : ''}
    <div class="skill-measures">
      ${sheet.fields.map(([key,label,example,hint])=>`<label>${e(label)}
        <input name="${e(key)}" autocomplete="off" maxlength="240" placeholder="e.g. ${e(example)}">
        ${hint ? `<small>${e(hint)}</small>` : ''}</label>`).join('')}
    </div>
    <div class="row"><button type="button" class="action" data-measure>Calculate</button>
      <button type="button" class="quiet" data-clear>Clear fields</button></div>
    <div class="skill-result" role="status" aria-live="polite"></div>
    ${role.id==='multiplayer-engineer' ? '<div data-bell></div>' : ''}
    ${role.id==='film-delivery-specialist' ? '<div data-delivery-listen></div>' : ''}
    <p class="muted">Calculate here without sending a message. Changing a value leaves saved replies and the project untouched.</p>
  </details>`;
}

function specialistSkillPanel(base, role) {
  const skill = roleSkill(role.id);
  const next = findSpecialist(skill.peerId);
  const reference = skillReference(role.id);
  return `<details class="panel installed-skill" id="installed-skill">
    <summary>Installed skill · ${e(skill.title)}</summary>
    <p class="muted">Version ${e(skill.pin.version)} · New questions use this method automatically. Your brief and guides take priority.</p>
    <p><strong>When to ask</strong> · ${e(skill.when.replace(/^Use when /u, 'Ask when '))}</p>
    ${practicePage(role.id, e, { conversation: true })}
    ${skillExercises(skill, e)}
    <div class="skill-columns"><div>
      <h3 id="skill-inputs">What to bring</h3><p>${e(skill.inputs)}</p>
      <h3>How it works</h3><ol>${skill.steps.map(step=>`<li>${e(step)}</li>`).join('')}</ol>
      ${skill.fixedCues ? `<h3>When film and play cues are fixed</h3><p>${e(skill.fixedCues)}</p>` : ''}
      <h3>Example</h3><p>${e(skill.example)}</p>
    </div><div>
      <h3>What to check</h3><p>${e(skill.check)}</p>
      ${skill.firstChecks ? `${[skill.firstChecks,skill.relatedChecks].filter(Boolean).map(method=>
        `<h3>${method.steps?'Another situation':'Two ways to start'}</h3>
        <p>${e(method.scope)}</p>
        ${method.steps?`<ol>${method.steps.map(step=>`<li>${e(step)}</li>`).join('')}</ol>`:''}
        <ul>${method.options.map(({title,test})=>`<li><strong>${e(title)}</strong> · ${e(test)}</li>`).join('')}</ul>`).join('')}
        <p class="muted">For a matching first question, your specialist can choose one of these tests. You can ask for a different approach in a follow-up.</p>` : ''}
      ${skill.relatedChecks ? relatedPractice(role.id,e) : ''}
      <h3>If it goes wrong</h3><p>${e(skill.recovery)}</p>
      <h3>Limits</h3><p>${e(skill.limit)}</p>
    </div></div>
    <div class="review"><h3>Suggested handoff</h3><p>${e(skill.handoff)}</p>
      ${next ? `<a href="${base}/team/${e(next.id)}#skill-inputs">See how ${e(next.name)} would use it →</a>` : ''}
      ${next ? `<p><a href="${base}/workspace/lineups?pair=${e(role.id)}">Draft, review, revise with ${e(next.name)} →</a></p>` : ''}
    </div>
    ${reference ? `<details class="review skill-source"><summary>Local reference · ${e(reference.title)}</summary>
      <p>${e(reference.note)}</p><p class="muted">These examples are for reading. Check settings against your project version.
        <a href="${e(reference.source)}" target="_blank" rel="noreferrer">Original source · ${e(reference.license)} ↗</a></p>
      ${reference.pages.map(page=>`<details><summary>${e(page.file)}</summary><pre class="prose">${e(page.text)}</pre></details>`).join('')}
    </details>` : ''}
  </details>`;
}

function specialistGuidePanel(path, { active, available }) {
  const choices = available.filter(version => !active.some(guide => guide.id === version.id));
  return `<details class="panel" id="specialist-guides"${active.length ? ' open' : ''}><summary>Specialist guides</summary>
    <p>Add up to three pinned Markdown or text versions totaling 4 KiB. New questions, named assignments and leadership reviews use these exact versions.</p>
    ${active.length ? `<ul>${active.map(guide => `<li class="row">
      <a href="${assetPath(guide.assetId)}#version-${e(guide.id)}">${e(guide.title)} · ${e(guide.label)}</a>
      ${guide.pinned ? '' : '<span class="error">Pin required</span>'}
      <form method="post" action="${path}/guides"><input type="hidden" name="versionId" value="${e(guide.id)}">
        <button class="quiet" name="operation" value="remove" aria-label="Remove ${e(guide.title)} ${e(guide.label)}">Remove</button></form></li>`).join('')}</ul>` : ''}
    ${choices.length ? `<form method="post" action="${path}/guides">
      <label>Guide version<select name="versionId" required><option value="">Choose a pinned document</option>
        ${choices.map(version => `<option value="${e(version.id)}">${e(version.title)} · ${e(version.label)}</option>`).join('')}</select></label>
      <button class="quiet" name="operation" value="add">Add guide</button></form>` : '<a href="/studio/library">Open Library to pin a document</a>'}
  </details>`;
}

export function providerPage(project,context) {
  return layout('Providers & models',providerContent(project,context,specialistModelName,e,utcTime),'studio');
}

function specialistModelPanel(path, selection) {
  const { selected, options: available, stamp, requiresChoice, work, roleId, historyPage } = selection;
  const base=path.slice(0,path.lastIndexOf('/team/'));
  const providers=base+'/providers';
  const label=selection.configuredLocalModel?localDefaultName(selection.configuredLocalModel):'Studio default';
  if (!available.length && !selected && !work?.total && !work?.opened) {
    return selection.configuredLocalModel&&!requiresChoice?
      `<p class="panel muted" id="specialist-model">${e(label)} · <a href="${providers}">Providers &amp; models</a></p>`:'';
  }
  const choices = { '': requiresChoice?'Unassigned':label, ...Object.fromEntries(available.map(model => [model.id, specialistModelName(model)])) };
  const missing=selected && !available.some(m=>m.id===selected.id && m.provider===selected.provider && m.model===selected.model);
  if (missing) choices[selected.id] = `${specialistModelName(selected)} · unavailable`;
  const online=available.some(m=>clientName(m.provider));
  return `<details class="panel" id="specialist-model"${selected || work?.opened || work?.total ? ' open' : ''}>
    <summary>Specialist model</summary>
    ${savedModelTasks(base,work,available,new Map([[roleId,selected]]),specialistModelName,e,utcTime,
      {rolePath:path+'?page='+historyPage+'&amp;'})}
    ${selected ? `<p>${e(specialistModelName(selected))}${missing?' · unavailable':''}</p><p class="muted">${clientName(selected.provider)?'Connection fingerprint':'Model SHA-256'} <code class="preview-hash">${e(selected.digest).replace(/([a-f0-9]{16})(?=[a-f0-9])/giu, '$1<wbr>')}</code></p>` : ''}
    <form method="post" action="${path}/model">
      ${stamp?`<input type="hidden" name="stamp" value="${e(stamp)}">`:''}
      <label>Text model<select name="modelId">${options(choices, selected?.id ?? '')}</select></label>
      <p class="muted">New questions and planning assignments use this selection. <a href="${providers}">Providers &amp; models</a></p>
      ${online?`<details${clientName(selected?.provider)?' open':''}><summary>What a subscription receives</summary><p>${privacy}</p></details>
        <label class="provider-consent"><input type="checkbox" name="allow" value="yes">For a subscription only. ${consent}</label>`:''}
      <button class="quiet">Save specialist model</button>
    </form></details>`;
}

export function toolSearchPage(project, recent, selected, canPlan, suggestion) {
  const base = projectPath(project.id);
  const path = `${base}/tools`;
  const resultList = selected && `<ul class="index">${selected.results.map(repo => `<li>
    <a href="${e(repo.url)}" rel="noreferrer" target="_blank">${e(repo.name)}</a>
    <p class="muted">${e([repo.language, repo.license ? 'License label ' + repo.license : 'License label unavailable',
      repo.pushedAt && 'Last push ' + repo.pushedAt.slice(0, 10)].filter(Boolean).join(' · '))}</p>
    ${repo.description ? `<p class="prose">${e(repo.description)}</p>` : ''}
    ${canPlan ? `<label><input type="checkbox" name="repo-${e(repo.id)}" value="yes"> Compare ${e(repo.name)}</label>` : ''}</li>`).join('')}</ul>`;
  return layout('Project tools', `<div class="hero"><a class="back" href="${base}">← ${e(project.title)}</a><h1>Project tools</h1></div>
    <div class="detail-grid studio-grid"><section class="panel"><h2>Search public GitHub repositories</h2>
      ${suggestion ? `<p class="prose">${e(suggestion.reason)}</p>
        <p><a href="${base}/missions/${e(suggestion.missionId)}">Open the tool search plan</a></p>` : ''}
      <form method="post" action="${path}"><input type="hidden" name="id" value="${randomUUID()}">
        <label>Public search keywords<input name="keywords" maxlength="${toolQueryLimit}" value="${e(suggestion?.keywords ?? '')}" required></label>
        <p class="muted">GitHub receives the keywords you enter here.</p>
        <button class="action">Find tools</button></form></section>
    <section class="panel"><h2>Saved searches</h2>
      ${recent.length ? `<ul class="index">${recent.map(search => `<li><a href="${path}/${e(search.id)}">${e(search.query)}</a></li>`).join('')}</ul>`
        : '<p class="muted">No searches yet.</p>'}</section></div>
    ${selected ? `<section class="panel feedback"><h2>${e(selected.query)}</h2>
      ${selected.incomplete ? '<p class="notice">GitHub returned partial results.</p>' : ''}
      ${!selected.results.length ? '<p>No matching public repositories were returned.</p>' : canPlan
        ? `<form method="post" action="${path}/${e(selected.id)}/review">${resultList}
          <p class="muted">Choose up to ${toolCandidateLimit}. The Tool Research Specialist and Independent Evidence Reviewer use this question inside Studio.</p>
          ${area('question', 'Tool evaluation question', toolQuestionLimit)}
          <button class="action">Draft tool review</button></form>`
        : `${resultList}<p><a href="${base}/missions?agents=1#scope">Allow Plan for local specialists to compare tools</a></p>`}
    </section>` : ''}`, 'studio');
}

function releaseLink(release) {
  if (!release) return '';
  return `<p>Release reference · <a target="_blank" rel="noreferrer" href="${e(release.source)}">${e(release.label)} ↗</a>
    · checked ${e(release.checked)}. Use the version in your project. This reference only confirms availability.</p>`;
}

function issueReader(path, trackers, performance) {
  if (!trackers?.length) return '';
  return `<details class="issue-reader" data-tracker="${path}">
    <summary>Find a public GitHub issue</summary>
    <p>GitHub receives the repository and your public keywords or issue number. Leave project details out.</p>
    <label>Repository<select data-issue-source>
      ${trackers.map(({key,name,note}) => `<option value="${e(key)}"${note ? ` data-note="${e(note)}"` : ''}>${e(name)} · ${note ? 'Project search' : 'Engine'}</option>`).join('')}
    </select></label>
    <div data-issue-repo hidden>
      <p></p>
      <button type="button" class="quiet">Add repository for Open Source Scout</button>
    </div>
    <div class="issue-entry">
      <label>Public keywords<input data-keywords maxlength="86" autocomplete="off"${performance ? ' value="glTF animation bake"' : ' placeholder="animation import"'}></label>
      <button type="button" class="quiet" data-issue-search>Search issues</button>
    </div>
    <label hidden data-issue-results>Matching reports<select></select></label>
    <div class="issue-entry">
      <label>Issue number<input data-number maxlength="9" inputmode="numeric" autocomplete="off"></label>
      <button type="button" class="quiet" data-issue-read>Read discussion</button>
    </div>
    <div data-issue-discussion hidden>
      <p data-issue-title></p>
      <label>Report or reply<select data-issue-post></select></label>
      <a target="_blank" rel="noreferrer" data-issue-link>Open on GitHub ↗</a>
      <p data-issue-target></p>
      <label>Choose an excerpt<textarea rows="5" maxlength="2400" data-issue-text></textarea></label>
      <p>Select a passage or edit the text. Remove personal details before briefing the Forum Researcher.</p>
      <button type="button" class="quiet" data-issue-cut>Keep the first 450 characters</button>
      <button type="button" class="quiet" data-issue-add>Add to forum notes</button>
    </div>
    <p role="status"></p>
  </details>`;
}

function controlPanel(path, roleId) {
  const guide = controlReference(roleId);
  if (!guide) return '';
  const planner = findSpecialist(guide.roleId);
  const camera = planner.id === 'cutaway-and-sequence-planner';
  return `<details data-control-reference>
    <summary>${camera ? 'Switch cameras on a cut' : 'Give control back after a cut'}</summary>
    <div class="control-lesson"><div>
      <p><strong>${camera ? 'Compare two frames' : 'Try this on a copy'}</strong></p>
      <p data-control-trial>${e(guide.trial)}</p>
      <button type="button" class="quiet" data-control-question>Add test to question</button>
      <p role="status" data-control-status></p>
    </div>
    ${guide.source ? `<div data-guide-page><a href="${e(guide.source)}" target="_blank" rel="noreferrer">${e(guide.label)} ↗</a>
      ${guide.host ? `<p>Only the public page is requested from ${e(guide.host)}. Your question stays here.</p>
        <button class="quiet" type="button" data-read-control="${path}/control">Check the reference</button>
        <p role="status"></p>
        <button class="quiet" type="button" data-add-control hidden>Add to manual notes</button>`
      : '<p>Check this page in your browser. Paste one useful passage, its link and the date in the manual notes.</p>'}</div>`
    : '<p>Use your engine’s manual or a local input trace. Remove private details before adding the excerpt.</p>'}
    </div>
    <label class="extra-reader"><input type="checkbox" name="handoff" value="yes"> Include the ${e(planner.name)}</label>
    <p>${camera ? 'The planner' : 'The designer'} proposes a test independently. The specialist compares it with the source reports.</p>
  </details>`;
}

function deliveryGuide(base,role,invite) {
  const {product,guide,docs,checks}=deliveryReference(role);
  const label = key => key === 'deck' ? 'Steam Deck' : key[0].toUpperCase() + key.slice(1);
  return `<details data-delivery-guide="${e(role.id)}" class="study-evidence"${invite?' hidden':''}>
    <summary>${e(product)} · Reference and tests</summary>
    <div data-guide-page>
      <a target="_blank" rel="noreferrer" href="${e(docs)}">${e(guide)} ↗</a>
      <p>Check a note against ${e(new URL(docs).hostname)}. Your project details stay in Studio.</p>
      <button class="quiet" type="button" data-read-delivery="${base}/team/${e(role.id)}/delivery">Check guide</button>
      <p role="status"></p>
      <button class="quiet" type="button" data-add-delivery hidden>Add note to sources</button>
    </div>
    <label>Focus for this study
      <select name="deliveryCheck"${invite?' disabled':''}>
        <option value="">Let the specialist choose</option>
        ${Object.keys(checks).map(key=>`<option value="${e(key)}">${e(label(key))}</option>`).join('')}
      </select>
    </label>
    <ul aria-label="Checks you can try" aria-live="polite">${Object.entries(checks).map(([key,line])=>
      `<li data-check-key="${e(key)}"><strong>${e(label(key))}</strong> ${e(line)}</li>`).join('')}</ul>
  </details>`;
}

function researchPanel(base, role, scope, performance, trackers, crew) {
  const engine = researchReference(role);
  const delivery = deliveryReference(role);
  if (!engine) return '';
  const feed = releaseSource(role.id);
  const timing = timingReference(role.id);
  const focus = performance && frameFinding(performance.measurement);
  const release = releaseReference(engine.product ?? role.name.replace(/ Specialist$/u, ''));
  const path = base + '/team/' + role.id;
  const excerpt = (key, label) => `<div>
    ${['reddit', 'forum'].includes(key) ? `<details><summary>${key === 'reddit' ? 'Extract text from Reddit JSON' : 'Read a public forum thread'}</summary>
      ${key === 'forum' && engine.forum ? `<label>Public topic number<input inputmode="numeric" data-topic maxlength="9"></label>
        <p>Only this number goes to ${e(new URL(engine.forum).hostname)}. Review up to 20 posts before adding an excerpt.</p>
        <button class="quiet" type="button" data-fetch-topic="${path}/topic">Load public posts</button>` : ''}
      <label>Public thread saved on this device<input type="file" accept=".json" data-thread="${key}"></label>
      <select aria-label="Choose ${key} post" hidden></select>
      <button class="quiet" type="button" data-excerpt hidden>Add excerpt</button><p role="status"></p></details>` : ''}
    <label>${e(label)}<textarea name="${key}" rows="3" maxlength="800" placeholder="Source, date and relevant excerpt"></textarea></label></div>`;
  const releaseReader = (channel, title) => `<div data-public-release>
        <button class="quiet" type="button" data-release-check="${path}/release${channel}">${e(title)}</button>
        <p class="muted">Studio contacts ${e(feed.host)} for this public release only. Your project details stay here.</p>
        <p role="status"></p>
        <a data-release-link target="_blank" rel="noreferrer" hidden></a>
        <button class="quiet" type="button" data-add-release hidden>Add release to notes</button>
      </div>`;
  const references = `    ${releaseLink(release)}
    <p>Bring a version and at least one source. Each researcher reads their own excerpt. The specialist compares findings, a fixes specialist designs a reversible test and an independent reviewer checks the claims.</p>
    <div class="row">${engine.docs ? `<a target="_blank" rel="noreferrer" href="${e(engine.docs)}">${delivery ? e(delivery.guide) : role.id === 'brutal-specialist' ? 'Integration guide' : 'Documentation'} ↗</a>` : ''}
      ${feed ? `<a target="_blank" rel="noreferrer" href="${e(feed.url)}">${e(feed.label)} ↗</a>` : ''}
      ${engine.forum ? `<a target="_blank" rel="noreferrer" href="${e(engine.forum)}">Engine forum ↗</a>` : ''}
      <a target="_blank" rel="noreferrer" href="https://www.reddit.com/search/">Reddit ↗</a>
      <a target="_blank" rel="noopener" href="${base}/tools">Search GitHub ↗</a></div>`;
  return `<details class="panel engine-study" id="research"${performance || crew ? ' open' : ''}>
    <summary>Investigate a problem with the team</summary>
    ${delivery ? `<p>Bring a build or export and the setup where you noticed the problem. The team will suggest a check.
      Leave out credentials, confidential partner materials and private device identifiers.</p>` : ''}
    ${crew ? `<div class="study-evidence">
      <strong>From your crew request${crew.label ? ' · '+e(crew.label) : ''}</strong>
      <p>Check your question and add a source. The lead’s suggestion stays separate.</p>
      ${crew.brief.length>600 ? '<p>Choose one problem from this longer brief.</p><p class="prose">'+e(crew.brief)+'</p>' : ''}
      <div class="row"><a href="${base}/missions/${e(crew.missionId)}#task-${e(crew.taskId)}">Project Lead’s suggestion</a>
        <a href="${path}#research">Start a blank study</a></div>
    </div>` : ''}
    ${performance ? `<div class="study-evidence">
      <strong>Frame ${e(focus.frame)} · ${e(focus.label)}</strong>
      <p>${e(focus.comparison)}</p>
      <details><summary>Full reading · silent host test</summary>
        <p>${e(performance.evidence)}</p>
        <div class="row"><a href="${base}/missions/${e(performance.id)}">Review the frames</a>
          <a href="${path}#research">Start without these results</a></div>
      </details>
    </div><details><summary>More sources and team roles</summary>` : ''}
    ${crew && canConsultSpecialists(scope) ? '' : references}
    ${performance ? '</details>' : ''}
    ${canConsultSpecialists(scope) ? `<form action="${path}/research${performance ? '?performance=' + e(performance.id) : crew ? '?crewSource='+e(crew.taskId) : ''}" method="post">
      <input type="hidden" name="requestId" value="${randomUUID()}"><input type="hidden" name="scopeId" value="${scope.id}">
      <div class="research-fields">
        ${role.id === 'custom-engine-specialist' ? '<label>Engine name<input name="engineName" maxlength="80" required></label>' : ''}
        <label>${delivery ? e(delivery.label) : e(engine.product ?? 'Engine')+' version'}<input name="version" maxlength="80" value="${e(performance?.version ?? crew?.version ?? '')}" required${release ? ' list="release-versions"' : ''}></label>
        ${release ? `<datalist id="release-versions"><option value="${e(release.version)}">${e(release.label)}</option></datalist>` : ''}
        ${role.id === 'unreal-specialist' ? `<label>Unreal project target<select name="editorChannel">
          <option value="">Any channel</option><option value="stable">Stable</option><option value="preview">Preview</option></select></label>` : ''}
        <label>${performance || delivery ? 'Target setup' : 'Target platform'}<input name="target" placeholder="${delivery ? 'Device or player and build' : 'Windows, Linux, macOS…'}" maxlength="100" value="${e(performance?.target ?? crew?.target ?? '')}" required></label>
      </div>
      ${area('problem', performance ? 'Your question for the team' : 'What happened and what did you expect?', 600, performance?.problem ?? (crew?.brief.length<=600 ? crew.brief : ''))}
      ${crew ? references : ''}
      ${performance || delivery ? '' : `<label>Invite a delivery specialist
        <select name="delivery"><option value="">Use the engine team alone</option>
          ${deliveryRoles.map(person => `<option value="${person.id}">${e(person.name)}</option>`).join('')}</select></label>
        <p class="muted">Optional. This person reads the same notes and suggests a platform or playback check before the engine team replies.</p>
        ${deliveryRoles.map(person=>deliveryGuide(base,person,true)).join('')}`}
      ${performance ? '' : delivery ? deliveryGuide(base,role,false) : controlPanel(path, role.id)}
      ${timing ? `<details data-timing-reference${performance ? ' open' : ''}>
        <summary>Animation timing reference</summary>
        <a target="_blank" rel="noreferrer" href="${e(timing.source)}">${e(timing.label)} ↗</a>
        <p>Studio only requests this page from ${e(timing.host)}. Your question and results stay here.</p>
        <button class="quiet" type="button" data-read-timing="${path}/timing">Check timing reference</button>
        <p role="status"></p>
        <button class="quiet" type="button" data-add-timing hidden>Add timing note to sources</button>
      </details>` : ''}
      ${performance ? `${excerpt('docs', researchSources.docs[0])}
        <details><summary>Include other public sources</summary>` : ''}
      ${feed?.host ? releaseReader('', feed.host === 'Unity' ? 'Check latest Unity LTS' : 'Check latest GitHub release') : ''}
      ${feed?.host === 'Unity' ? `<details><summary>Compare the Unity beta</summary>
        <p>Check a preview separately. This keeps your project version and LTS notes intact.</p>
        ${releaseReader('?channel=beta', 'Check latest Unity beta')}</details>` : ''}
      ${issueReader(path, trackers, performance)}
      <p>Include public material you can share. Remove credentials and personal details. Links stay as text. The team works from the excerpts you send.</p>
      <div class="research-fields">${Object.entries(researchSources).map(([key, [label]]) => performance && key === 'docs' ? '' : excerpt(key, label)).join('')}</div>
      ${performance ? '</details><p>Include at least one source. Only send material you can share. The team gets these notes and the silent measurements.</p>' : ''}
      <button class="action">${scope.mode === 'yolo' ? 'Ask the research team now' : 'Draft research for approval'}</button>
    </form><script type="module" src="/research-excerpts.js"></script>` :
    `<p><a href="${base}/missions?agents=1#scope">Allow Plan for local specialist conversations</a></p>`}
  </details>`;
}

export function specialistOpinionPage(project, role, scope, preview) {
  return layout('Second opinion', opinionPreview(projectPath(project.id), project.title, role, scope, preview, e), 'studio');
}

function listenToMotif(path,message) {
  const pair=motifPlayback(message.body,message.answer,message.skill_inputs);
  if(!pair)return '';
  const base=path+'/'+e(message.id)+'/motif/';
  return `<div class="motif-pair">
    ${['A','B'].map((side,i)=>{
      const name=(i?'Return':'First')+' · '+instruments[pair[side].instrument].title;
      const url=base+side;
      return `<div class="motif-take"><strong>${e(name)}</strong>
        <audio controls preload="none" aria-label="Play ${e(name)}" src="${url}.wav"></audio>
        <div class="row"><a href="${url}.wav" download="motif-${side}.wav" aria-label="Download ${e(name)} WAV">WAV</a>
          <a href="${url}.mid" download="motif-${side}.mid" aria-label="Download ${e(name)} MIDI">MIDI</a></div>
      </div>`;
    }).join('')}
  </div><p class="muted">The two takes use the same notes. Speak over the gap. The WAV keeps the Studio sound. Edit the MIDI in a music app to try a different instrument or extend the rest.</p>`;
}

export function specialistConversationPage(project, role, history, scope, guides, modelSelection, voice, performance, trackers, crew, roundDraft, assignments) {
  const base = projectPath(project.id);
  const path = `${base}/team/${e(role.id)}`;
  const voiceRole = ['voice-specialist', 'narrator', 'dialogue-performance-director', 'audio-performance-lead'].includes(role.id);
  const musicRole = ['score-composer', 'music-specialist', 'audio-performance-lead'].includes(role.id);
  return layout(role.name, `
    <div class="hero rp-person"><a class="back" href="${base}/team">← Studio team</a><h1>${e(role.name)}</h1>
      <p>${e(role.team)} · ${e(project.title)}</p><p>${e(role.focus)}</p><div class="row">
      <a class="primary" data-individual href="${base}/workspace?solo=${e(role.id)}">Give an individual assignment</a>
      <a class="quiet" href="${base}/workspace?person=${e(role.id)}">Workflows with this person</a>
      <a class="quiet" href="${base}#conversation">Project conversation</a>
      ${voiceRole ? `<a class="quiet" href="${base}/content/voice">Voice takes</a>` : ''}
      ${['game-systems-lead','crafting-designer','game-economy-designer','progression-designer','gameplay-systems-engineer',
        'mechanics-designer','playability-specialist'].includes(role.id)?`<a class="quiet" href="${base}/systems">Systems lab</a>`:''}
      ${[toolResearchRoleId, 'open-source-scout'].includes(role.id) ? `<a class="quiet" href="${base}/tools">Project tools</a>` : ''}
      ${shotRoles.includes(role.id) ? `<a class="quiet" href="${base}/content/shots">Direct a Blender shot</a>` : ''}
      ${castCrew.some(seat => seat.member.id === role.id) ? `<a class="quiet" href="${base}/casting">Casting room</a>` : ''}
      ${['casting-director', 'character-development-specialist', 'fashion-and-costume-designer', 'makeup-designer',
        'npc-writer', 'npc-behavior-engineer', 'animator', 'rigging-specialist', 'lip-sync-timing-specialist',
        'lip-sync-implementation-specialist'].includes(role.id) ? `<a class="quiet" href="${base}/characters">Character studio</a>` : ''}
      ${['voice-specialist', 'dialogue-performance-director', 'audio-performance-lead', 'casting-director'].includes(role.id) ? `<a class="quiet" href="${base}/content/voice/auditions">Voice auditions</a>` : ''}
      ${['icon-artist', 'menu-and-hud-specialist', 'art-assets-lead'].includes(role.id) ? `<a class="quiet" href="${base}/art-direction/icons">Icon workshop</a>` : ''}
      ${['free-asset-scout', 'texture-and-materials-artist'].includes(role.id) ? `<a class="quiet" href="${base}/content/materials">Poly Haven materials</a>
        <a href="https://polyhaven.com/textures" target="_blank" rel="noreferrer">Poly Haven textures ↗</a>` : ''}
      ${['supervising-sound-editor','dialogue-editor','adr-supervisor','foley-artist','spatial-audio-designer','audio-mixer'].includes(role.id)?`<a class="quiet" href="${base}/content/sounds/edit">Open Sound edit</a>`:''}
      ${role.id === 'sound-effects-designer' ? `<a class="quiet" href="${base}/content/sounds/design">Compare two sounds</a>` : ''}
      ${role.id === 'sound-effects-designer' ? '<a href="https://github.com/Leonxlnx/earshot/tree/main/skills/earshot" target="_blank" rel="noreferrer">Earshot guide ↗</a>' : ''}
      ${['sound-effects-designer', 'audio-performance-lead'].includes(role.id) ? `<a class="quiet" href="${base}/content/sounds">Sound effects</a>` : ''}
      ${musicRole ? `<a class="quiet" href="${base}/content/score">Compose a score sketch</a><a class="quiet" href="${base}/content/music">Generate music</a>` : ''}
      ${['3d-modeler', 'art-assets-lead'].includes(role.id) ? `<a class="quiet" href="${base}/content/tripo">Generate a 3D model</a>` : ''}</div></div>
    ${rolePathPanel(role,base,project.media,e)}
    ${assignmentHistory(assignments,base,path,e)}
    ${researchPanel(base, role, scope, performance, trackers, crew)}
    ${specialty(role.id)?`<details class="panel" data-specialty>
      <summary>What this person can deliver</summary>
      <p>With this person’s usual brief, expect the following, a practical check and a next step. An editor or custom assignment can call for a different format.</p>
      <dl>${specialty(role.id).map(([,label,,guide])=>`<dt><strong>${e(label)}</strong></dt><dd>${e(guide)}</dd>`).join('')}</dl>
    </details>`:''}
    ${specialistSkillPanel(base, role)}
    ${studyPanel(base,role.id,e,canConsultSpecialists(scope))}
    ${skillWorksheet(role)}
    ${screenPractice(role.id)}
    ${spareSeat(role.id)?`<div class="panel" data-spare-role="${e(role.id)}">
      <a href="${path}/spare-set" target="_blank" rel="noopener">The Spare Set · Watch or play</a>
      <p class="muted">Try a 14-second scene in a new tab. Finish once to prepare a practice question for this crew.</p>
      <p id="spare-return" role="status" hidden></p></div>`:''}
    <script type="module" src="/skill-sheet.mjs"></script>
    ${guides ? specialistGuidePanel(path, guides) : ''}
    ${modelSelection ? specialistModelPanel(path, modelSelection) : ''}
    <section class="panel" aria-labelledby="specialist-conversation"><h2 id="specialist-conversation">Conversation</h2>
      ${history.page > 1 || history.hasOlder ? `<nav class="row" aria-label="Conversation pages">
        ${history.hasOlder ? `<a href="${path}?page=${history.page + 1}">Older messages</a>` : ''}
        ${history.page > 1 ? `<a href="${path}?page=${history.page - 1}">Newer messages</a>` : ''}</nav>` : ''}
      ${history.messages.length ? `<ol class="conversation-posts" aria-label="Specialist conversation history" tabindex="0">
        ${history.messages.map(message => {
          const anchor = `message-${e(message.id)}`;
          const finished = message.run_state === 'completed' && message.answer;
          const stale = message.scope_id && message.scope_id !== scope?.id;
          const status = message.run_state ? runLabels[message.run_state]
            : message.state === 'draft' ? 'Awaiting approval' : message.state === 'paused' ? 'Paused' : 'Waiting for the specialist';
          return `<li id="${anchor}"><header class="row"><strong>You</strong>
            <time datetime="${e(message.created_at)}">${e(formatPostTime.format(new Date(message.created_at)))}</time></header>
            <p class="prose">${e(message.body)}</p>
            ${message.model_name?`<p class="muted">Assigned to ${e(specialistModelName({provider:message.model_provider,model:message.model_name}))}</p>`:''}
            ${opinionContext(base, message, e)}
            ${finished ? `<div class="review"><strong>${e(role.name)}</strong><p class="prose">${e(message.answer)}</p>
              ${role.id==='score-composer' && message.skill_inputs ? listenToMotif(path,message) : ''}
              ${role.id==='trailer-and-shorts-producer' && message.skill_inputs ? '<p class="muted">Studio counted the frames from this request. Check the starting number and usable footage.</p>' : ''}
              ${message.skill_inputs && checkSheet(role.id) ? `<button type="button" hidden class="quiet" data-review-values="${e(message.skill_inputs)}">Check or change these numbers</button>` : ''}
              ${message.max_words ? `<p class="muted">${replyWords(message.answer)} of ${e(message.max_words)} ${message.max_words===1?'word':'words'}</p>` : ''}
              ${message.panel_id ? `<p><a class="action" href="${path}/${e(message.id)}/camera">Try both cameras in 3D</a></p>` : ''}
              ${canConsultSpecialists(scope) ? opinionLink(base, role, message, e) : ''}
              ${message.shared_at === null ? `<form method="post" action="${path}/${e(message.id)}/share">
                <button class="quiet">Share reply to Canvas</button></form>`
              : `<a href="${base}#conversation">Shared to Canvas</a>`}</div>`
            : `<p class="muted">${stale ? 'Project scope changed' : e(status)}</p>
              ${message.last_error || message.answer ? `<p class="error">${e(message.last_error || message.answer)}</p>` : ''}`}
            <a href="${base}/missions/${e(message.mission_id)}">${message.state === 'draft' ? 'Review and authorize' : 'Open mission'}</a></li>`;
        }).join('')}</ol>` : '<p class="muted">Ask about this project to start the conversation.</p>'}
      ${history.messages.some(message => (message.state === 'ready' && !message.run_state)
        || ['sending', 'queued', 'starting', 'running'].includes(message.run_state))
        ? `<p><a class="quiet" href="${path}">Refresh replies</a></p>` : ''}
      ${canConsultSpecialists(scope) ? `<form id="ask-specialist" class="conversation-composer" method="post" action="${path}">
        <input type="hidden" name="id" value="${randomUUID()}">
        ${clientName(modelSelection?.selected?.provider)?`<input type="hidden" name="connection" value="${e(modelSelection.selected.digest)}">
          <p class="provider-destination">This question goes to ${e(specialistModelName(modelSelection.selected))}. <a href="#specialist-model">Change</a></p>`:''}
        ${history.panels?.length ? `<div id="board-question">
          <label>Two storyboard panels<select name="panel">
            <option value="">Automatic for a pair request</option>
            <option value="open">Open reply</option>
            ${options(Object.fromEntries(history.panels.map(item=>[item.id,item.title])),history.selected?.id)}
          </select></label>
          <details><summary>Review the available cue lines</summary>
            ${history.panels.map(item=>`<p><strong>${e(item.title)}</strong></p><p class="prose">${e(item.direction)}</p>`).join('')}
          </details>
          <p class="muted">Choose a decision or ask for “one panel each for Film and Play”. You set both triggers. The artist chooses framing, focus and movement. Choose Open reply for other advice.</p>
        </div>` : ''}
        ${history.offerMotif ? `<details data-motif-draft>
          <summary>Hear one melody on two instruments</summary>
          <p>Start with two to five notes. Give the scene a turn and leave a gap for speech. The local composer can play both versions and give you WAV and MIDI files.</p>
          <p><q>Write a three-note motif for an empty station, then make it feel welcoming as the lights come on. Leave space for dialogue.</q></p>
          <button class="quiet" type="button" hidden>Try this question</button>
          <p class="muted" role="status">Edit the scene before sending. Specific pitches or instruments will get a written reply.</p>
        </details>` : ''}
        ${role.id==='community-lead'?'<p>Start with “Player report” to give the model only a symptom category and possible tests. Studio keeps your full message in the private project. Leave names, links and original clips out.</p>':''}
        ${roundDraft?`<p>Draft from your <a href="${base}/review-rounds/${e(roundDraft.id)}">revision round</a>. Edit it before sending.</p>`:''}
        ${area('message', `Message for ${e(role.name)}`, specialistMessageLimit, roundDraft?roundDraft.body:history.selected
          ? 'Give one panel each for Film and Play. Keep my triggers and show me two ways to frame the moment.' : '')}
        <p class="muted">For a short reply, end with a separate sentence like “Under 35 words.”</p>
        ${voice ? voiceDraft('message') : ''}
        <button class="action">${scope.mode === 'yolo' ? 'Ask specialist' : 'Draft question for approval'}</button>
      </form>` : `<p><a href="${base}/missions?agents=1#scope">Allow Plan for local specialist conversations</a></p>`}
    </section>`, 'studio');
}

function tuningChanges({ file, before, after }) {
  return `<div class="review"><h4>Exact tuning changes</h4><p><code>${e(file)}</code></p>
    <ul>${Object.keys(after).filter(name => before[name] !== after[name]).map(name =>
      `<li>${e(name)} · ${e(before[name])} → ${e(after[name])}</li>`).join('')}</ul></div>`;
}

function pipelineNote(agent, action) {
  return agent === portableSpecialist.id && action === 'build'
    ? '<p class="muted">This worker builds the existing source. Any code changes need a separate task.</p>' : '';
}

function replayDirection(base, comparisonId, missionId, taskId, reference, change, requestId, inline, member, optionIndex) {
  const ordinary = optionIndex !== undefined;
  const label = ordinary ? 'Edit direction for option ' + (optionIndex + 1) :
    member ? 'Use or adjust this edit · ' + member.author : 'Use or adjust the lead’s edit';
  const anchor = `direction-${e(taskId)}-${member ? 'specialist' : '1'}`;
  const target = inline ? 'target="_blank" rel="noopener" ' + (member && !member.agreed ? 'data-replay-craft' :
    optionIndex === 1 ? 'data-replay-alternative' : 'data-replay-edit') : '';
  return `<details class="replay-edit${inline ? '' : ' compare-consult'}"${inline ? '' : ` id="${anchor}" open`}>
    <summary>${e(label)}</summary>
    <form method="post" ${target} action="${base}/comparisons/${e(comparisonId)}/direction">
      <input type="hidden" name="fromMission" value="${e(missionId)}"><input type="hidden" name="fromTask" value="${e(taskId)}">
      <input type="hidden" name="option" value="${optionIndex ?? 1}"><input type="hidden" name="requestId" value="${e(requestId)}">
      ${member ? `<input type="hidden" name="contributorTask" value="${e(member.postId)}">` : ''}
      ${area('brief', 'Direction for the next revision', reference.playable ? 900 : noteLimit, change)}
      <p class="muted">Save your wording on ${e(reference.label)}. ${ordinary ? '' : 'The check travels with it. '}You decide when to build or render.</p>
      <button type="submit" class="action">${inline ? 'Save direction' : 'Save direction and continue'}</button>${inline ? '<p role="status"></p>' : ''}
    </form></details>`;
}

function specialistIdea(member) {
  return `<dl class="replay-alternative"><dt>${e(member.author)} · ${member.prepared ? 'Selected from Studio’s suggestions' : 'Original idea'}</dt>
    <dd>${e(member.change)}</dd><dt>Possible downside</dt><dd>${e(member.tradeoff)}</dd></dl>`;
}

function compareContribution(member, change, tradeoff) {
  if (member.change !== change) return specialistIdea(member);
  return (member.prepared ? `<p class="muted">${e(member.author)} chose from Studio’s suggestions.</p>` : '') +
    (member.tradeoff === tradeoff ? '' : `<p>${e(member.author)} · Another risk · ${e(member.tradeoff)}</p>`);
}

// A matching edit gets one form and retains the specialist's authorship.
// Keep the decision close to the check. The full meeting stays expandable.
function returningReview(base, { id, goal, tasks, source }, proposal, lesson, replies, requestId, craftId) {
  const { comparisonId, canvasReference: ref } = source;
  const lead = tasks.at(-1);
  const [check, edit] = proposal.options;
  const change = proposedEdit(edit, ref.repeat);
  const member = proposal.contribution;
  const agreed = member && change === member.change;
  const first = proposal.recommendation === 1;
  const handoff = tasks.slice(2, -2).map((task, i) => `<div class="craft-review" data-craft-review>
      <strong>${e(task.specialist)} → ${e(tasks[i + 3].specialist)}</strong>
      <p class="prose">${e(task.answer)}</p></div>`).join('');
  const practice = `<dl><dt>${e(check.tasks[0].specialist)} · Check both versions</dt>
      <dd>${e(check.tasks[0].instructions)}</dd></dl>
    <a class="${first ? 'action' : 'quiet'}" target="_blank" rel="noopener" href="${base}/canvas?recheck=${e(id)}">Try this check on Canvas ↗</a>`;
  const copy = `<dl><dt>${agreed ? e(member.author) + ' and ' + e(lead.specialist) + ' agree' : 'Proposed edit from ' + e(lead.specialist)}</dt>
      <dd>${e(change)}</dd><dt>Possible downside</dt><dd>${e(edit.tradeoff)}</dd></dl>
    ${proposal.prepared ? '<p class="muted">The lead chose from Studio’s suggestions.</p>' : ''}
    ${replayDirection(base, comparisonId, id, lead.id, ref, change, requestId, true, agreed ? { ...member, agreed } : undefined)}
    ${member ? compareContribution(member, change, edit.tradeoff) : ''}
    ${member && !agreed ? replayDirection(base, comparisonId, id, lead.id, ref, member.change, craftId, true, member) : ''}`;
  return `<section class="replay-decision returning-review" aria-label="Team review" data-team-reply="${e(id)}">
    <p class="replay-source">${e(ref.label)}${ref.playable ? ' · ' + e(ref.repeat) : ''}${Number.isInteger(ref.view.ms) ? ' · ' + (ref.view.ms / 1000).toFixed(3) + ' s' : ''}</p>
    <h3>${e(lead.specialist)} · ${first ? 'Check first' : 'Try one edit on a copy'}</h3>
    ${first ? practice : copy}
    ${handoff}
    ${first ? copy : practice}
    <p class="replay-source">The team worked from text. You judge the result.</p>
    <details><summary>Team handoffs</summary>
      <blockquote class="prose">${e(goal)}</blockquote>
      <p>${e(ref.selectedEvidence ?? ref.repeat)}</p>
      ${source.earlierSuggestion && source.ideaStatus !== 'absent' ? `<p>${source.ideaStatus === 'tried' ?
        'You tried' : 'Earlier idea · unverified'} · ${e(source.earlierSuggestion)}</p>` : ''}
      ${replies}<p><strong>${e(lead.specialist)}</strong></p><p>${e(lesson)}</p>
      <a target="_blank" rel="noopener" href="${base}/missions/${e(id)}">Open team mission ↗</a>
    </details>
  </section>`;
}

// The report belongs to the creator. The facts belong to the frozen
// version. Only the proposal and the choice of check come from the team.
export function replayEvidence(base, reference) {
  const render = reference.render;
  return (render ? `<p class="replay-facts"><strong>Render settings</strong> · ${e(render.summary)}</p>` : '') +
    (reference.tests ?? []).map(test => `<p class="replay-facts">
      <a target="_blank" rel="noopener" href="${browserReportLink(base, reference.revisionId, test.id)}">${test.profile === 'phone' ? 'Phone emulation' : 'Desktop'} report ↗</a>
      · ${test.outcome === 'passed' ? 'Passed' : 'Failed'} · ${e(test.passed)} ${test.passed === 1 ? 'step' : 'steps'} completed${test.sequence ? '<br>' + e(test.sequence) : ''}</p>`).join('');
}

export function replayDecision(base, { id, goal, state, tasks, source }, inline = true, requestId, craftId) {
  const { canvasReference: reference } = source;
  const path = base + '/missions/' + e(id);
  const next = tasks.find(task => task.run_state !== 'completed');
  const done = tasks.filter(task => task.run_state === 'completed').length;
  const last = tasks.at(-1);
  const proposal = !next && last?.lead_proposal && JSON.parse(last.lead_proposal);
  const progress = state === 'draft' ? 'Awaiting approval' : state === 'paused' ? 'Paused' :
    next ? (runLabels[next.run_state] ?? 'Next') + ' · ' + next.specialist : 'Open the mission to review the replies';
  const replies = tasks.slice(0, -1).filter(task => task.run_state === 'completed' && task.answer).map(task =>
    `<p><strong>${e(task.specialist)}</strong></p><p class="prose">${e(task.answer)}</p>`).join('');
  const pending = `<p class="replay-progress" role="status">${done}/${tasks.length} replies · ${e(progress)}</p>${replies}`;
  if (!source.experimentNoteId) {
    return `<section class="replay-decision" aria-label="Team review" data-team-reply="${e(id)}"${proposal ? ' data-discussion-done' : ''}>
      <blockquote class="prose">${e(goal)}</blockquote>
      ${proposal ? `<p><strong>${e(last.specialist)} · Two ways forward</strong></p>
        ${source.pathNoteId ? `<p class="prose">${e(proposal.rationale)}</p>` : ''}
        ${proposal.options.map((option, i) => `<p><strong>${proposal.recommendation === i + 1 ? 'Recommended · ' : ''}${e(option.title)}</strong></p>
          <p>${e(option.goal)}</p><p class="muted">${e(option.tradeoff)}</p>
          ${replayDirection(base, source.comparisonId, id, last.id, reference, option.goal + '\n' + option.tasks[0].instructions,
            i ? craftId : requestId, true, undefined, i)}`).join('')}
        <details><summary>Team handoffs</summary>${replies}</details>` : pending}
      <a target="_blank" rel="noopener" href="${path}">${state === 'draft' ? 'Review draft' : 'Open team mission'} ↗</a></section>`;
  }
  const check = proposal && proposal.options[0].tasks[0].instructions;
  const lesson = proposal && replayLesson(reference, check, proposal.recommendation);
  if (inline && lesson && reference.returningRoles) {
    return returningReview(base, { id, goal, tasks, source }, proposal, lesson, replies, requestId, craftId);
  }
  const mark = reference.view?.ms;
  const selected = Number.isInteger(mark) ? 'Your review mark · ' + (mark / 1000).toFixed(3) + ' s'
    : reference.selectedEvidence ?? reference.repeat;
  const facts = reference.recordedChanges ?? [];
  const edit = proposal && proposal.options[1];
  const change = edit && proposedEdit(edit, reference.repeat);
  const member = proposal?.contribution;
  const agreed = member && change === member.change;
  const recommendEdit = proposal?.recommendation === 2;
  return `<section class="replay-decision" aria-label="Team review" data-team-reply="${e(id)}">
    <p><strong>${source.recheckMissionId ? 'You reported' : 'You asked'}</strong></p>
    <blockquote class="prose">${e(goal)}</blockquote>
    ${source.earlierSuggestion ? `<p class="muted">${source.ideaStatus === 'tried' ? 'You tried the earlier idea' :
      source.ideaStatus === 'absent' ? 'You left the earlier idea out' : 'Earlier idea · unverified'}${source.recheckMissionId && inline ?
        '' : ' · ' + e(source.earlierSuggestion)}</p>` : ''}
    <p><strong>Saved version</strong> · ${e(reference.label)} · ${e(selected)}</p>
    ${inline ? '' : replayEvidence(base, reference) + `<p class="muted">${e(replayLimit(reference))}</p>`}
    ${facts.length && (!inline || source.recheckMissionId) ? `<p class="replay-facts">${facts.map(e).join(' ')}</p>` : ''}
    ${lesson ? `<p><strong>${e(last.specialist)} suggests ${recommendEdit ? 'one edit on a copy' : 'checking again first'}</strong></p>
      <p>${e(lesson)}</p>
      ${proposal.prepared ? '<p class="muted">The lead chose from Studio’s suggested experiments.</p>' : ''}
      <dl><dt>${e(proposal.options[0].tasks[0].specialist)} · Check both versions</dt><dd>${e(check)}</dd></dl>
      <p class="muted replay-source">The team worked from text. Check any details it assumed.</p>
      <dl><dt>${agreed ? e(member.author) + ' and ' + e(last.specialist) + ' agree' : e(last.specialist) + ' · Proposed edit'}</dt><dd>${e(change)}</dd>
      <dt>Possible downside</dt><dd>${e(edit.tradeoff)}</dd></dl>
      ${inline ? replayDirection(base, source.comparisonId, id, last.id, reference, change, requestId, true) :
        `<a href="#direction-${e(last.id)}-1">Use or adjust the lead’s edit</a>`}
      ${member ? `${compareContribution(member, change, edit.tradeoff)}
        ${inline ? replayDirection(base, source.comparisonId, id, last.id, reference, member.change, craftId, true, member) :
          `<a href="#direction-${e(last.id)}-specialist">Use or adjust this edit · ${e(member.author)}</a>`}` : ''}` :
      pending}
    ${inline && lesson && !source.recheckMissionId ? `<a target="_blank" rel="noopener" href="${base}/canvas?recheck=${e(id)}">Try this check on Canvas ↗</a>
      <details><summary>Team handoffs</summary>${replies}</details>` : ''}
    ${inline ? `<a target="_blank" rel="noopener" href="${path}">${e(tasks[0].specialist)} · ${lesson ? 'Read the handoffs' : 'Open team mission'} ↗</a>` : ''}
  </section>`;
}

export function proposalCard(proposal, missionsPath, sourceMission, taskId, linkedMissions, inline = false, canEdit = false, comparisonId, reference, canRehearse = false) {
  const revisiting = comparisonId && reference?.repeat;
  if (proposal.experiment || revisiting) canEdit = false;
  const path = `${missionsPath}/${e(sourceMission)}/tasks/${e(taskId)}/proposal`;
  const missionIds = linkedMissions ? JSON.parse(linkedMissions) : {};
  const headings = proposal.options.map(option => canEdit ? canvasAssignmentTitle(option.tasks) : option.title);
  const sameAction = headings[0] === headings[1];
  const cards = proposal.options.map((option, index) => {
    const recommendation = index + 1 === proposal.recommendation ? '<span class="type">Recommended</span>' : '';
    const heading = (sameAction ? 'Option ' + (index + 1) + ' · ' : '') + headings[index];
    const suggestion = headings[index] === option.title ? '' : `<p class="muted prose">Agent suggestion · ${e(option.title)}</p>`;
    const work = proposal.experiment ? `<p class="prose">${e(option.goal)}</p><p class="muted prose">${e(option.tradeoff)}</p>
      <p>Plan with ${e(option.tasks[0].specialist)}</p>` :
      `${suggestion}<p class="prose">${e(option.goal)}</p><p class="muted prose">${e(option.tradeoff)}</p>
      ${option.filmOpening ? openingPaths(option.filmOpening) : ''}
      ${option.briefCue ? '<p class="muted">The opening quote comes from your brief. Check the team’s question for unsupported details.</p>' : ''}
      <ol>${option.tasks.map(task => `<li><strong>${e(task.specialist)} · ${e(actionLabels[task.action])}</strong>
        <p class="prose">${e(task.instructions)}</p>${pipelineNote(task.agentId, task.action)}</li>`).join('')}</ol>`;
    const anchor = `direction-${e(taskId)}-${index}`;
    const member = revisiting && index === 1 && proposal.contribution;
    const base = missionsPath.slice(0, -'/missions'.length);
    const direction = !comparisonId ? '' : revisiting && index === 0
      ? `<p><a class="action" href="${missionsPath.slice(0, -'/missions'.length)}/canvas?recheck=${e(sourceMission)}"${inline ? ' target="_blank" rel="noopener"' : ''}>Try this check on Canvas${inline ? ' ↗' : ''}</a></p>`
      : inline
      ? `<p><a href="${missionsPath}/${e(sourceMission)}#${anchor}" target="_blank" rel="noopener">Edit direction for Canvas ↗</a></p>
        ${member ? `<a href="${missionsPath}/${e(sourceMission)}#direction-${e(taskId)}-specialist" target="_blank" rel="noopener">Edit direction from ${e(member.author)} ↗</a>` : ''}`
      : revisiting ? replayDirection(base, comparisonId, sourceMission, taskId, reference, proposedEdit(option, reference.repeat), randomUUID(), false)
        + (member ? compareContribution(member, proposedEdit(option, reference.repeat), option.tradeoff)
          + replayDirection(base, comparisonId, sourceMission, taskId, reference, member.change, randomUUID(), false, member) : '')
      : `<details class="compare-consult" id="${anchor}"><summary>Use this direction</summary>
        <form method="post" action="${missionsPath.slice(0, -'/missions'.length)}/comparisons/${e(comparisonId)}/direction">
          <input type="hidden" name="fromMission" value="${e(sourceMission)}"><input type="hidden" name="fromTask" value="${e(taskId)}">
          <input type="hidden" name="option" value="${index}"><input type="hidden" name="requestId" value="${randomUUID()}">
          ${area('brief', 'Direction for the next revision', reference?.playable ? 900 : noteLimit, option.goal + '\n' + option.tasks[0].instructions)}
          <p class="muted">Save a note on the version you chose for this discussion. You can review the next edit before building it.</p>
          <button class="action">Post direction on Canvas</button>
        </form></details>`;
    const body = `${work}${direction}
      ${canRehearse ? tryOption(base,sourceMission,taskId,index,option,e) : ''}
      ${missionIds[index] ? `<p><a class="quiet"${inline ? ' target="_blank" rel="noopener"' : ''} href="${missionsPath}/${e(missionIds[index])}">Open mission</a></p>`
        : `<form method="post" action="${path}"${inline ? ' data-proposal' : ''}><input type="hidden" name="option" value="${index}">
          <button class="quiet">Draft this mission</button></form>`}
      ${canEdit && !comparisonId ? `<p><a ${inline ? 'target="_blank" rel="noopener"' : ''} href="${missionsPath.slice(0, -'/missions'.length)}/workbench/source-review?fromMission=${e(sourceMission)}&amp;fromTask=${e(taskId)}&amp;option=${index}">Propose a code change</a></p>` : ''}`;
    return inline ? `<details data-option="${index}"><summary>${e(heading)}${recommendation}</summary>${body}</details>`
      : `<section class="panel revision"><h4>${e(heading)}</h4>${recommendation}${body}</section>`;
  });
  if (proposal.experiment && !inline) return `<div class="review" id="checks-${e(taskId)}">
    <h3>Compare both checks</h3><p class="prose">${e(proposal.rationale)}</p>
    <div class="experiment-options">${cards.join('')}</div></div>`;
  const guidance = revisiting
    ? '<p class="muted">The team worked from text. Try the check yourself before deciding what caused the result.</p>' : '';
  const compare = canRehearse ? compareOptions(missionsPath.slice(0, -'/missions'.length),sourceMission,taskId,proposal.options,e) : '';
  return `<div class="${inline ? 'lc-proposals' : 'review'}">${guidance}${compare}${cards.join('')}</div>`;
}

function councilRatings(ratings) {
  return `<div class="review"><h4>Judge’s reading</h4><dl class="review-evidence">
    ${Object.entries(ratings).map(([key, rating]) => `<dt>${e(councilRubric[key])}</dt>
      <dd><strong>${rating.score ? `${rating.score}/5` : 'Unrated'}</strong> · ${e(councilBases[rating.basis])}
        <p class="prose">${e(rating.observation)}</p></dd>`).join('')}</dl></div>`;
}

function creatorComparisons(comparisons, base) {
  return `<ul class="index">${comparisons.map(comparison => `<li>
    <a href="${base}/comparisons/${e(comparison.id)}">${e(comparison.baseline.label)} and ${e(comparison.candidate.label)}</a>
    <p class="muted">${e(comparisonVerdicts[comparison.verdict])}</p>
    <p class="prose">${e(comparison.observations)}</p></li>`).join('')}</ul>`;
}

function councilDesktopReports(checks, base) {
  return `<ul class="artifact-list">${checks.map(check => `<li>
    <a href="${base}/missions/${e(check.missionId)}#task-${e(check.taskId)}">${check.outcome === 'passed' ? 'Passed' : 'Failed'} startup report</a>
    · ${e(releasePlatforms[check.platform] ?? check.platform)} ${e(check.architecture)}
    ${check.worker ? ` · ${e(check.worker)}` : ''}
    <div>Expected log line <code class="preview-hash">${e(check.marker)}</code></div>
  </li>`).join('')}</ul>`;
}

function councilComparison(packet,tasks) {
  const readings=tasks.slice(0,2).map(task=>({
    seat:JSON.parse(task.input).council?.seat,
    ratings:task.run_state==='completed' && task.council_judgment && JSON.parse(task.council_judgment)
  }));
  const pairs=councilScorePairs(packet,readings);
  if (!pairs) return '';
  const count=state=>Object.values(pairs).filter(p=>p.relation===state).length;
  const differences=count('different');
  return `<details class="review"><summary>Compare the judges · ${differences===1?'1 score differs':differences?differences+' scores differ':count('equal')?'Shared scores match':'No paired ratings'}</summary>
    <p>These scores come from the saved readings for this revision. Unrated means the judge needed more evidence.</p>
    <ul>${Object.entries(pairs).map(([key,pair])=>`<li>${e(councilScoreLine(key,pair))}</li>`).join('')}</ul>
    <p class="muted">Matching numbers can have different reasons. Read both observations before deciding.</p>
  </details>`;
}

function councilEvidence(packet, base) {
  return `<details class="review"><summary>Saved evidence for revision ${e(packet.revision.label)}</summary>
    ${packet.observations ? `<p class="prose">${e(packet.observations)}</p>`
      : `<p>Automatic review of recorded evidence</p>${packet.revisionNotes ? `<p class="prose">Revision notes · ${e(packet.revisionNotes)}</p>` : ''}`}
    <ul class="artifact-list">${packet.artifacts.map(artifact => `<li>${e(artifact.kind)}${artifact.verifiedNow ? ' · bytes checked' : ''}
      ${artifact.sha256 ? `<code>${e(artifact.sha256)}</code>` : ''}</li>`).join('')}</ul>
    ${packet.creatorComparisons?.length ? `<h4>Creator comparisons</h4>${creatorComparisons(packet.creatorComparisons, base)}` : ''}
    ${packet.flightSimulationUnavailable ? `<p>Simulation unavailable. ${e(packet.flightSimulationUnavailable)}</p>` : ''}
    ${packet.rescueSimulationUnavailable ? `<p>Simulation unavailable. ${e(packet.rescueSimulationUnavailable)}</p>` : ''}
    ${packet.rescueSimulation ? `<h4>Simulated rescue runs</h4>
      <p>${e(packet.rescueSimulation.method)}</p>
      <ul>${packet.rescueSimulation.results.map(run => `<li>${e(run.take)} · ${e(run.steering)} · ${e(rescueOutcome(run))} · ${run.passes} missed passes</li>`).join('')}</ul>
      <p>${e(packet.rescueSimulation.advice)}</p>
      <a href="${base}/revisions/${e(packet.revision.id)}/rescue">Replay and tune rescue</a>` : ''}
    ${packet.flightSimulation ? `<h4>Simulated flight runs</h4>
      <p>${e(packet.flightSimulation.method)}</p>
      <ul>${packet.flightSimulation.results.map(run => `<li>${e(run.take)} · ${e(run.steering)} · ${e(flightOutcome(run))}</li>`).join('')}</ul>
      <p>${e(packet.flightSimulation.advice)}</p>
      <a href="${base}/revisions/${e(packet.revision.id)}/flight">Replay flight test</a>` : ''}
    ${packet.qa?.desktopStartup?.length ? `<h4>Desktop startup checks</h4>${councilDesktopReports(packet.qa.desktopStartup, base)}` : ''}
    ${packet.qa?.browser?.length ? `<ul>${packet.qa.browser.map(check => `<li>Browser QA ${e(check.outcome)} · ${check.passed} of ${check.total} steps</li>`).join('')}</ul>` : ''}</details>`;
}

function sourceReplacement(change, restore = false) {
  if (change.changes) return `<div class="review"><h4>${restore ? 'Undo team edit' : 'Team proposal'} · ${change.changes.length} files</h4>
    ${change.diagnosis ? `<h5>QA lead selected ${e(change.team[change.diagnosis.index].path)}</h5>
      <details><summary>Read the lead’s suggestion</summary><p class="prose">${e(change.diagnosis.guidance)}</p></details>` : ''}
    <h5>QA &amp; Playtest Lead · Advisory review</h5><p class="prose">${e(change.review)}</p>
    <p class="muted">Times show local requests from the start of the team task. The model may queue them.</p>
    ${change.changes.map((edit, i) => `<h5>${e(findSpecialist(change.team[i].roleId).name)} · ${change.diagnosis && change.diagnosis.index !== i
      ? 'Kept from previous preview' : e(edit.startedMs) + '–' + e(edit.finishedMs) + ' ms'}</h5>
      ${edit.attempts === 2 && (!change.diagnosis || change.diagnosis.index === i) ? '<p>The first suggestion would have emptied the file. This is the corrected proposal.</p>' : ''}
      <p class="prose">${e(edit.summary)}</p>${sourceReplacement(edit, restore)}`).join('')}</div>`;
  const [currentHash, targetHash] = restore ? [change.resultHash, change.file.sha256] : [change.file.sha256, change.resultHash];
  const [current, target] = restore ? [change.after, change.before] : [change.before, change.after];
  return `<div class="review"><h4>${restore ? 'Restore the original source' : 'Exact source replacement'}</h4>
    <p><code>${e(change.file.path)}</code> · Line ${e(change.line)}</p>
    <details><summary>File digests</summary><p>Expected <code class="preview-hash">${e(currentHash)}</code></p>
      <p>Proposed <code class="preview-hash">${e(targetHash)}</code></p></details>
    <h5>${restore ? 'Applied text' : 'Original'}</h5>${current ? `<pre class="source-snippet"><code>${e(current)}</code></pre>` : '<p>The edit removed text here.</p>'}
    <h5>${restore ? 'Text to restore' : 'Replacement'}</h5>${target ? `<pre class="source-snippet"><code>${e(target)}</code></pre>` : '<p>Remove the original text.</p>'}
    ${restore ? '' : `<p class="prose">Suggested playtest · ${e(change.check)}</p>`}</div>`;
}

function packagedCheckCard(task, assignment, mission, path, scope, { godotDesktopRepairPlatform, canRepairAndroid }) {
  const plan = assignment.godotPackage ?? assignment.godotDesktop;
  const { workspace } = assignment;
  const repairBuild = assignment.packageRepairBuild ?? assignment.desktopRepairBuild;
  const android = plan.platform === 'android';
  const canRepair = android ? canRepairAndroid : plan.platform === godotDesktopRepairPlatform;
  const title = android ? 'Android' : 'Desktop';
  const result = task.desktop_check && JSON.parse(task.desktop_check);
  const canDraft = result?.outcome === 'failed' && canRepair && !assignment.roundtableDesktopRevision && !assignment.playerGame &&
    scope?.workspace === workspace && [sourceSpecialist.id, godotSpecialist.id].every(id => scope.agents.includes(id)) &&
    ['plan', 'build', 'test'].every(action => scope.actions.includes(action));
  const project = projectPath(mission.project_id);
  return `<div class="review"><h4>Packaged ${android ? 'Android' : 'desktop'} check</h4>
    ${assignment.playerGame ? `<p>Source game · <a href="${project}/revisions/${e(assignment.playerGame.revisionId)}/play">${e(assignment.playerGame.revisionLabel)}</a></p>
      <p>Browser SHA-256 <code class="preview-hash">${e(assignment.playerGame.manifest)}</code></p>` : ''}
    <p>${e(plan.preset)} · smoke test <code>${e(plan.script)}</code></p>
    ${repairBuild ? `<p>Baseline Godot version <code>${e(repairBuild.expectedVersion)}</code></p>` : ''}
    ${plan.expectedVersion ? `<p>Godot version <code>${e(plan.expectedVersion)}</code></p>` : ''}
    ${plan.sourceSha256 ? `<p>Source SHA-256 <code class="preview-hash">${e(plan.sourceSha256)}</code></p>` : ''}
    ${plan.plannedEmulator ? `<p>Emulator ${e(plan.plannedEmulator.serial)} · API ${e(plan.plannedEmulator.api)} · ${e(plan.plannedEmulator.abi)}</p>` : ''}
    ${plan.playerApplicationId ? `<p>Private debug APK · <code class="preview-hash">${e(plan.playerApplicationId)}</code></p>` : ''}
    <p>Preset SHA-256 <code class="preview-hash">${e(plan.presetHash)}</code></p>
    <p>Settings SHA-256 <code class="preview-hash">${e(plan.settingsHash)}</code></p>
    <p>Startup marker <code>${e(plan.startupMarker)}</code></p>
    <p>Expected log line <code>${e(plan.expectedLog)}</code></p>
    ${plan.headlessXrOff ? '<p>XR is disabled for the headless build check.</p>' : ''}
    ${result ? `<p>Godot ${e(result.version)} · ${e(result.outcome)}</p>
      ${result.android ? `<p>Android API ${e(result.android.api)} · ${e(result.android.abi)} · ${e(result.android.applicationId)}</p>` : ''}
      <p>Original source SHA-256 <code class="preview-hash">${e(result.sourceSha256)}</code></p>
      ${result.stagedChange ? `<p>Candidate source SHA-256 <code class="preview-hash">${e(result.candidateSha256)}</code></p>` : ''}
      <details><summary>View packaged log</summary><p class="prose">${e(result.log)}</p></details>` : ''}
    ${task.android_roundtable_revision ? `<a class="quiet" href="${project}#revision-${e(task.android_roundtable_revision)}">Open checked Android revision</a>` : ''}
    ${assignment.playerGame && task.android_roundtable_revision && result?.outcome === 'passed'
      ? `<a class="action" href="${project}/revisions/${e(task.android_roundtable_revision)}/android-apk">Download private test APK</a>` : ''}
    ${result?.outcome === 'passed' && mission.complete && !assignment.roundtableDesktopRevision && !assignment.roundtableAndroidRevision
      ? `<a class="quiet" href="${project}?nativeBuild=${e(task.delivery_id)}#revisions">Use ${android ? 'Android' : 'desktop'} build in a revision</a>` : ''}
    ${canDraft ? `<details><summary>${title} repair loop</summary><form class="review" method="post" action="${path}/tasks/${e(task.id)}/${android ? 'android' : 'desktop'}-repair">
      <input type="hidden" name="requestId" value="${randomUUID()}"><input type="hidden" name="scopeId" value="${e(scope.id)}">
      ${input('file', 'Godot gameplay source file', 300)}
      ${area('question', 'Repair objective', sourceReviewLimits.question, 'Fix the recorded failure while preserving the rest of the experience.')}
      <label>Attempt limit<select name="attempts">${options(repairAttempts, '2')}</select></label>
      <label>Time to start another attempt<select name="minutes">${options(repairMinutes, '15')}</select></label>
      <button class="action">${scope.mode === 'yolo' ? 'Start scoped' : 'Draft'} ${android ? 'Android' : 'desktop'} repair</button>
    </form></details>` : ''}
  </div>`;
}

function editorCheckCard(task, assignment, mission, path, scope, engines, testedBuildEngines) {
  const result = task.editor_check && JSON.parse(task.editor_check);
  const { engine, suite, version, baseline } = assignment.editorCheck;
  const name = editorNames[engine];
  const canDraft = !assignment.researchTrial && result?.outcome === 'failed' && engines.includes(engine) && scope?.workspace === assignment.workspace &&
    scope.agents.includes(sourceSpecialist.id) && scope.agents.includes(task.agent_id) && ['plan', 'test'].every(action => scope.actions.includes(action));
  const project = projectPath(mission.project_id);
  const buildWorker = engine === 'unity' ? unityBuildSpecialist : unrealBuildSpecialist;
  const canBuild = testedBuildEngines.includes(engine) && scope?.workspace === assignment.workspace &&
    scope.agents.includes(buildWorker.id) && scope.actions.includes('build');
  const batchPassed = !mission.editorRetestOutcomes || mission.editorRetestOutcomes.passed === mission.editorRetestOutcomes.total;
  const trialPassed = !mission.researchTrial || mission.tasks.every(t => t.editor_outcome === 'passed');
  const canDraftBuild = canBuild && (!mission.editorRetestOutcomes || task.position === 1) &&
    (!mission.editorBatchBuild || ['failed', 'interrupted', 'cancelled'].includes(mission.editorBatchBuild.run_state));
  const regressionId = assignment.editorRetest?.reportId ||
    (result?.outcome === 'failed' && task.run_state === 'completed' && !assignment.editorRepairBuild && !assignment.researchTrial && task.delivery_id);
  return `<div class="review"><h4>${name} editor check</h4>
    <p>${baseline ? 'Replay ' : ''}${e(suite)} · ${e(version)}</p>
    ${assignment.editorCheck.sourceSha256 ? `<p>Reviewed source SHA-256 <code class="preview-hash">${e(assignment.editorCheck.sourceSha256)}</code></p>` : ''}
    ${result ? `<p>${e(result.suite)} · ${e(result.version)} · ${e(result.passed)} passed · ${e(result.failed)} failed</p>
      ${result.failures.length ? `<ul>${result.failures.map(failure =>
        `<li><code>${e(failure.name)}</code>${failure.message ? `<p>${e(failure.message)}</p>` : ''}</li>`).join('')}</ul>` : ''}` : ''}
    ${regressionId ? `<p><a href="${project}/workbench/editor-checks/${e(regressionId)}">Open editor regression</a></p>` : ''}
    ${result?.outcome === 'passed' && trialPassed && (mission.editorRetestOutcomes ? batchPassed : mission.complete) ?
      `<a class="quiet" href="${project}?editorTest=${e(task.delivery_id)}#revisions">Use editor report in a revision</a>
        ${canDraftBuild ? `<form method="post" action="${path}/tasks/${e(task.id)}/editor-build">
          <button class="action">Draft desktop build from tested source</button></form>` : ''}` : ''}
    ${canDraft ? `<details><summary>Editor repair loop</summary><form method="post" action="${path}/tasks/${e(task.id)}/editor-repair">
      <input type="hidden" name="requestId" value="${randomUUID()}"><input type="hidden" name="scopeId" value="${e(scope.id)}">
      ${input('file', 'Gameplay source file', 300)}
      ${area('question', 'Repair objective', sourceReviewLimits.question, 'Fix the recorded failures while preserving the original test suite.')}
      <label>Attempt limit<select name="attempts">${options(repairAttempts, '2')}</select></label>
      <label>Time to start another attempt<select name="minutes">${options(repairMinutes, '15')}</select></label>
      <button class="action">${scope.mode === 'yolo' ? 'Start scoped' : 'Draft'} editor repair</button></form></details>` : ''}
  </div>`;
}

function androidStartupCard(task, plan, project) {
  const { device, target } = plan;
  const report = task.android_startup && JSON.parse(task.android_startup);
  return `<div class="review"><h4>Android startup check</h4>
    <p><a href="${project}#revision-${e(plan.revisionId)}">Checked revision</a> · <code>${e(target.applicationId)}</code></p>
    <p>${e(device.serial)} · Android API ${e(device.api)} · ${e(device.abi)}</p>
    <p>System image <code class="preview-hash">${e(device.fingerprint)}</code></p>
    <p>${target.bundle ? 'App Bundle' : 'APK'} SHA-256 <code class="preview-hash">${e((target.bundle ?? target.apk).sha256)}</code></p>
    ${plan.bundleSpec ? `<p>Bundletool ${e(plan.bundleSpec.version)} · Temporary test signing</p>
      <p>Emulator specification SHA-256 <code class="preview-hash">${e(plan.bundleSpec.sha256)}</code></p>` : ''}
    ${report ? `<p>${report.outcome === 'passed' ? 'Passed · App process stayed alive' : `Failed · ${e(report.reason)}`}</p>
      ${report.apkSetSha256 ? `<p>${e(report.splitCount)} APK splits · Derived APK set SHA-256 <code class="preview-hash">${e(report.apkSetSha256)}</code></p>` : ''}
      ${report.launcher ? `<p>Launcher <code>${e(report.launcher)}</code></p>` : ''}` : ''}
    ${task.android_startup_finding ? `<a href="${project}/workbench/${e(task.android_startup_finding)}">Open Workbench finding</a>` : ''}
  </div>`;
}

function desktopStartupCard(task, plan, project, missionPath) {
  const result = task.desktop_startup && JSON.parse(task.desktop_startup);
  const launcher = plan.target?.path ?? result?.launcher;
  const runtime = plan.target?.runtimeStartup ?? plan.expectedTarget?.runtimeStartup;
  const packageSha256 = plan.packageSha256 ?? result?.packageSha256;
  return `<div class="review"><h4>Desktop startup check</h4>
    ${launcher ? `<p><a href="${project}#revision-${e(plan.revisionId)}">Checked revision</a> · <code>${e(launcher)}</code></p>` :
      '<p>Check the startup target from the preceding build.</p>'}
    ${runtime ? runtimeStartupDetails(runtime) : ''}
    ${packageSha256 ? `<p>Package SHA-256 <code class="preview-hash">${e(packageSha256)}</code></p>` : ''}
    ${plan.expectedTarget ? `<p>Startup target ${e([plan.expectedTarget.platform, plan.expectedTarget.architecture, plan.expectedTarget.profile].filter(Boolean).join(' · '))}</p>` : ''}
    <p>Expected log line <code class="preview-hash">${e(plan.marker)}</code></p>
    ${result ? `<p>${result.outcome === 'passed' ? 'Passed' : 'Failed'} · ${result.observed ? 'Expected line observed' : 'Expected line absent'}
      ${result.worker ? ` · ${e(result.worker)}` : ''}
      ${result.exitCode === null ? '' : ` · Exit code ${e(result.exitCode)}`}</p>
      ${result.log ? `<details><summary>Startup log excerpt</summary><pre class="prose">${e(result.log)}</pre></details>` : ''}
      ${task.player_desktop_revision && result.outcome === 'passed' ? `<a class="action" href="${project}/revisions/${e(task.player_desktop_revision)}/package">Download private game</a>` : ''}
      ${task.desktop_finding_id ? `<a href="${project}/workbench/${e(task.desktop_finding_id)}">Open Workbench finding</a>`
        : task.run_state === 'completed' && result.outcome === 'failed' ? `<form method="post" action="${missionPath}/tasks/${e(task.id)}/desktop-finding">
          <button class="quiet">Save as Workbench finding</button></form>` : ''}` : ''}
  </div>`;
}

function runtimeStartupDetails({ tool, entry, args, sha256 }) {
  return `<p>Registered runtime <code>${e(tool)}</code> · Package entry <code>${e(entry)}</code></p>
    <pre class="prose">${e(JSON.stringify(args))}</pre><p>Runtime SHA-256 <code class="preview-hash">${e(sha256)}</code></p>`;
}

function mappedEditorReceipt({ passed, warnings, reportSha256, testsSha256 }) {
  return `<details class="review"><summary>Verified editor test receipt</summary>
    <p>${e(passed)} passed · ${e(warnings)} with warnings</p>
    <p>Report SHA-256 <code class="preview-hash">${e(reportSha256)}</code></p>
    <p>Executed test set SHA-256 <code class="preview-hash">${e(testsSha256)}</code></p></details>`;
}

function controlCheckPanel(index, mission, scope) {
  const { controlOffer: offer, controlTrial: check, id } = mission;
  if (!offer && !check) return '';
  const heading = '<h2>Does Skip also turn the character?</h2>';
  const suggestion = (offer || check).initialProposal;
  const proposal = suggestion ? `<details><summary>Compare with the original proposal</summary>
    <p class="prose">${e(suggestion)}</p><p>The Studio sample compares three approaches independently of your project code.</p></details>` : '';
  if (check?.unavailable || offer?.unavailable) {
    return `<section class="review engine-study">${heading}<p>The sample or original handoff changed. Ask the Godot specialist for a new investigation.</p></section>`;
  }
  const sample = '<p>One button ends the film and turns the player. A turn should happen only on the next press. ' +
    'Studio simulates Space and gamepad A in a temporary Godot project. Your scene and physical devices stay out of this test.</p>';
  if (offer) {
    const route = index + '/' + e(id);
    return `<section class="review engine-study" id="control-check">${heading}${sample}${proposal}
      ${offer.latest ? `<p><a href="${index}/${e(offer.latest)}#control-check">Open the latest test</a></p>` : ''}
      <p>See what happens when you hold Skip and when you release and press again between frames. Three specialists will review the results.</p>
      ${offer.connected && offer.allowed ? `<form action="${route}/check-controls" method="post">
        <input type="hidden" name="requestId" value="${randomUUID()}"><input type="hidden" name="scopeId" value="${scope.id}">
        <input type="hidden" name="key" value="${e(offer.key)}">
        <button class="action">${scope.mode === 'yolo' ? 'Run the Godot sample now' : 'Draft a Godot input test'}</button>
      </form>` : offer.connected ? `<a href="${index}?agents=1#scope">Allow Godot tests and local specialist planning</a>`
        : '<p>Connect the local Godot worker to run the sample here.</p>'}
      <form action="${route}/control-kit" method="post">
        <input type="hidden" name="key" value="${e(offer.key)}">
        <button>Download the sample · ZIP</button>
      </form></section>`;
  }
  const result = check.result;
  const explain = {
    poll: 'A held button still reads as down after the film accepts Skip.',
    wait: 'A quick release can fall between two frames.',
    event: 'The film takes Skip. Gameplay listens for the next press.'
  };
  const matched = result?.counts.event === 4;
  const methods = Object.entries(inputMethods);
  return `<section class="review engine-study" id="control-check">${heading}
    ${result ? `<p class="control-finding">${matched
        ? 'In this sample, unhandled events kept Skip separate from the turn on all four tries.'
        : 'Even unhandled events missed the target in this sample. Check the traces before changing the scene.'}</p>
      <p>Godot on ${result.platform === 'windows' ? 'Windows' : 'Linux'} · Simulated keyboard and gamepad · One skip per trial</p>
      <div class="control-readings">${methods.map(([key, name]) => `<section>
        <h3>${e(name)} <strong>${result.counts[key]}/4</strong></h3><p>${e(explain[key])}</p>
      </section>`).join('')}</div>
      <details><summary>See all four input traces</summary>
        <p>Each score counts trials with exactly one turn on the fresh press. In a rapid trial the button went up and down between frames. Early means the game moved before that new press.</p>
        <div class="control-readings">${methods.map(([key, name]) => `<section>
          <h3>${e(name)}</h3>
          <dl>${result.results.map(row => `<div><dt>${row.device === 'keyboard' ? 'Space' : 'Pad A'} · ${row.rapid ? 'Rapid' : 'Regular'}</dt>
            <dd>${e(row[key])}</dd></div>`).join('')}</dl>
        </section>`).join('')}</div>
        <p>Godot ${e(result.version)} · 60 simulated frames per second. Verify the real scene and physical controls separately.</p>
      </details>` : sample}
    ${proposal}
    ${mission.complete && result ? `<p><a href="${index}/${e(id)}/second-bell">Try Watch &amp; play in The Second Bell</a></p>
      <p>Mark a wait or a turn to get advice from the crew. The browser exercise leaves the Godot scores unchanged.</p>
      ${check.latestDebrief ? `<p><a href="${index}/${e(check.latestDebrief)}">Open the latest crew debrief</a></p>` : ''}` : ''}
    <a href="${index}/${e(check.sourceId)}#control-check">Original investigation and sample files</a></section>`;
}

function repeatPanel(index, id, scope, offer) {
  const { key, focus, history, connected } = offer;
  const canRepeat = connected && canConsultSpecialists(scope) &&
    scope.actions.includes('test') && scope.agents.includes(godotSpecialist.id);
  return `<section class="review engine-study" id="repeat"><h2>Does it happen again?</h2>
    ${history.length ? `<ul class="index">${history.map((run,i) => `<li>
      <a href="${index}/${e(run.id)}">${i ? 'Earlier repeat' : 'Latest repeat'} · ${e(run.id.slice(0,8))}</a>
      · ${run.finished ? 'completed' : e(run.state)}</li>`).join('')}</ul>` : ''}
    ${key ? `<p>Frame ${e(focus.frame)} · ${e(focus.label)} · ${e(focus.comparison)}</p>
      <p>Studio will compare all 96 frames with a fresh Godot import at both rates. The Test Engineer will review the differences.
        The Cinematics lead will suggest what to replay. The recording stays out of the test.</p>
      ${canRepeat ? `<form action="${index}/${e(id)}/repeat-import" method="post">
        <input type="hidden" name="requestId" value="${randomUUID()}"><input type="hidden" name="scopeId" value="${scope.id}">
        <input type="hidden" name="key" value="${e(key)}">
        <button class="action">${scope.mode === 'yolo' ? 'Repeat the Godot test now' : 'Draft a fresh Godot test'}</button>
      </form>` : connected ? `<a href="${index}?agents=1#scope">Allow Godot tests and local specialist planning for this project</a>`
        : '<p>Connect a local Godot worker to repeat this test.</p>'}`
      : '<p>The original result or the current pins could not be verified. Return to the saved performance for a new test.</p>'}
  </section>`;
}

function repeatReadings(index, studyId, comparison, shapes) {
  const format = ([open,width]) => e(open) + '%' + (shapes ? ' / ' + e(width) + '%' : '');
  return `<div class="repeat-reading">
    <h3>Two passes at the same frame</h3>
    <p>First run · Godot ${e(comparison.version)}. Compare the same instant on each pass.
      Numbers show mouth opening${shapes ? ' / width' : ''}, rounded to whole percentages.</p>
    <table aria-label="Mouth movement across two runs">
      <thead><tr><th scope="col">Frame</th><th scope="col">Both<br>24 fps</th>
        <th scope="col">First<br>30 fps</th><th scope="col">Repeat<br>30 fps</th></tr></thead>
      <tbody>${comparison.neighborhood.map(({ frame, source, before, after }) => `<tr>
        <th scope="row">${e(frame)}</th><td>${format(source)}</td><td>${format(before)}</td><td>${format(after)}</td>
      </tr>`).join('')}</tbody>
    </table>
    <a href="${index}/${e(studyId)}#repeat">Back to the investigation</a>
  </div>`;
}

function syncSummary(projectId, { id, cardId, take, target, version, mark, testing, measurement, question, unavailable, comparison, studyId }) {
  const base = projectPath(projectId);
  const role = findSpecialist(target);
  const view = base + '/characters/' + e(cardId) + '/studio?take=' + e(take);
  const research = `<a href="${base}/team/${e(target)}#research">Research with ${e(role.name)}</a>`;
  const targetName = `${e(role.name)} · Target ${e(version)}`;
  if (measurement && mark) {
    const { peak, selected, shapes, changed } = measurement;
    const inspect = frame => view + '&amp;review=' + e(id) + '&amp;mark=' + e(frame) + '#screen-test';
    const cell = (value, prior) => value === prior ? e(value) + '%' : `<strong>${e(value)}%</strong>`;
    const readout = ({ frame, source, resampled }, name) => `<tbody>
      <tr><th scope="rowgroup" colspan="3">${name} · frame ${e(frame)}</th></tr>
      <tr><th scope="row">Opening</th><td>${e(source[0])}%</td><td>${cell(resampled[0],source[0])}</td></tr>
      ${shapes ? `<tr><th scope="row">Width</th><td>${e(source[1])}%</td><td>${cell(resampled[1],source[1])}</td></tr>` : ''}
    </tbody>`;
    const another = peak && peak.frame !== mark.frame;
    return `<section class="panel feedback cast-result">
      <h2>${comparison ? e(repeatFinding(comparison)) : changed ? `${e(changed)} of 96 frames changed at 30 fps` : 'Both rates matched the take'}</h2>
      <p>Godot matched all 96 frames at 24 fps. ${comparison ?
        (changed ? `At 30 fps, ${e(changed)} differed from the original. ` : 'At 30 fps, all 96 also matched. ') : ''}The test used a silent copy.</p>
      <table aria-label="Godot import comparison">
        <thead><tr><th scope="col">Lip movement</th><th scope="col">24 fps</th><th scope="col">30 fps</th></tr></thead>
        ${readout(selected,'Team mark')}
        ${another ? readout(peak,'Largest change') : ''}
      </table>
      ${question ? `<p class="cast-question"><strong>Cinematics &amp; Editorial Lead</strong><br>${e(question)}</p>` : ''}
      <div class="row">
        ${comparison?.first && ![peak?.frame, mark.frame].includes(comparison.first) ?
          `<a class="quiet" href="${inspect(comparison.first)}">First difference between runs · frame ${e(comparison.first)}</a>` : ''}
        ${another ? `<a class="action" href="${inspect(peak.frame)}">Inspect frame ${e(peak.frame)} · Largest change</a>` : ''}
        <a class="${another ? 'quiet' : 'action'}" href="${inspect(mark.frame)}">Check frame ${e(mark.frame)} · ${e(mark.label)}</a>
        ${question && !studyId ? `<a href="${base}/team/${e(target)}?performance=${e(id)}#research">Investigate with ${e(role.name)}</a>` : ''}
      </div>
      ${comparison ? repeatReadings(base + '/missions', studyId, comparison, measurement.shapes) : ''}
      <details><summary>What did Godot test?</summary>
        <p>${targetName}<br>Studio host · Godot ${e(measurement.version)}</p>
        <p>The worker imported the same model at two rates and measured the mouth at the original frame times.
          Opening and width are rounded to whole percentages. Compare with sound in the saved take.</p>
        ${question ? '' : research}
      </details>
    </section>`;
  }
  return `<section class="panel feedback">
    <h2>Check the saved performance</h2>
    <p>${targetName} · 96 frames at 24 fps</p>
    <p>${unavailable ? 'The saved result could not be verified. Reopen the take and run a fresh test.' :
      testing ? 'This review needs a silent Godot test on the Studio host. The Test Engineer and Cinematics lead can review the result once it passes.' :
      'The team has timing data only. Open the original take and replay the same second in the target tool.'}</p>
    <div class="row">
      ${mark ? `<a class="action" href="${view}&amp;mark=${e(mark.frame)}#screen-test">Check frame ${e(mark.frame)} · ${e(mark.label)}</a>` :
        `<a href="${view}#screen-test">Open performance</a>`}
      ${research}
    </div>
  </section>`;
}

function castingSummary(projectId, mission) {
  const { brief, name, cardId, cardVersion, greeting } = mission.casting;
  const path = projectPath(projectId) + '/casting';
  return `<section class="panel feedback">
    <h2>Casting call${name ? ' · ' + e(name) : ''}${cardId ? ' · v' + cardVersion : ''}</h2>
    <p dir="auto">${e(brief)}</p>
    ${greeting ? `<p>Opening line to keep</p><blockquote dir="auto">${e(greeting)}</blockquote>` : ''}
    <p>The team reads the brief, supplied name and opening line, any assigned specialist guides and each earlier handoff.
      Your private card notes and recordings stay outside the conversation.</p>
    <div class="row">
    ${mission.complete ? `<a class="action" href="${path}/${e(mission.id)}">Rehearse the conversation</a>` :
      '<p class="muted">Rehearse both replies and choose whether to save a design once the team finishes.</p>'}
    <a href="${path}?again=${e(mission.id)}">Change the casting brief</a></div>
  </section>`;
}

function radioTeamSummary(projectId, mission) {
  const { clue, answer, cutId, renderId } = mission.radioTeam;
  const editor = cutPath(projectId, cutId) + '/radio?render=' + e(renderId) + '&amp;team=' + e(mission.id);
  return `<section class="radio-summary">
    <h2>Write a playable clue</h2>
    <p>${e(clue)}</p><p>Intended answer · <strong>${e(answer)}</strong></p>
    <p>The team reads your description. Check the proposal against the film before you build.</p>
    <a class="quiet" href="${editor}">${mission.complete ? 'Review and edit team draft' : 'Open the scene'}</a>
  </section>`;
}

function radioBuildSummary(projectId, mission) {
  const { story, cutId, renderId, scene, check, saved, revisionId } = mission.radioFilm;
  const path = cutPath(projectId, cutId);
  const revision = projectPath(projectId) + '/revisions/' + e(revisionId);
  return `<section class="radio-summary">
    <h2>${e(story.question)}</h2>
    <p>${e(story.clue)}</p>
    <p class="muted">${scene.durationSeconds.toFixed(2)} seconds · ${scene.captions ? 'With captions' : 'No captions'} ·
      ${check ? e(browserQaProfiles[check.profile]) : 'Manual playtest'}</p>
    <details><summary>Review the three channels and exact clip</summary>
      <dl>${story.routes.map(({ channel, label, reply }, i) => `<dt>Channel ${channel} · ${e(label)}
        ${i === story.route ? ' · Beacon unlocked' : ' · Try again'}</dt><dd>${e(reply)}</dd>`).join('')}
        <dt>After three pulses</dt><dd>${e(story.ending)}</dd>
      </dl>
      <p>MP4 SHA-256 <code class="preview-hash">${e(scene.preview.sha256)}</code></p>
    </details>
    <div class="row">
      ${saved ? `<a class="action" href="${revision}/play">Play radio game</a>
        <a class="quiet" href="${revision}/play/export?format=html">Download offline game</a>` : ''}
      <a class="quiet" href="${path}/radio?render=${e(renderId)}&amp;from=${e(mission.id)}">Review cut and edit a copy</a>
      ${mission.radioFilm.teamId ? `<a href="${projectPath(projectId)}/missions/${e(mission.radioFilm.teamId)}">Original team draft</a>` : ''}
    </div>
  </section>`;
}

function filmScreeningEvidence(source, revisionId, project) {
  const { graph, renders, revisionLabel, version } = source;
  const scenes = new Map(graph.scenes.map(scene => [scene.id, scene.label]));
  const sourceRenders = new Map(renders.map(render => [render.id, render]));
  return `<details class="review"><summary>Saved playable film · Draft ${e(version)}</summary>
    <p>${e(revisionLabel)} · Opening scene ${e(scenes.get(graph.opening))}</p>
    ${graph.direction ? filmDirection(project, graph.direction, graph) : ''}
    <ul class="index">${graph.scenes.map(scene => {
      const render = sourceRenders.get(scene.renderId);
      return `<li><strong>${e(scene.label)}</strong> · <a href="${project}/content/renders/${e(render.id)}/preview">${e(render.title)}</a>
        ${render.captions ? ` · ${e(render.captions.label)} captions` : ''}
        ${scene.choices.length ? `<ul>${scene.choices.map(choice => `<li>${e(choice.label)} → ${e(scenes.get(choice.next))}${timingNote(scene, choice.next)}</li>`).join('')}</ul>`
          : '<p>Ending</p>'}</li>`;
    }).join('')}</ul>
    <p>Screening source SHA-256 <code class="preview-hash">${e(filmScreeningIdentity(source).sourceSha256)}</code></p>
  </details>
  ${revisionId ? `<a class="quiet" href="${project}#revision-${e(revisionId)}">Open screening revision</a>` : ''}`;
}

function webBuilders(scope, tools) {
  return [
    [browserBuildSpecialist.id, 'Vite', tools?.vite],
    [portableSpecialist.id, 'Portable browser export', tools?.portable],
    [godotSpecialist.id, 'Godot Web', tools?.godot]
  ].filter(([id, , enabled]) => enabled && scope?.agents.includes(id));
}

function builderFields(builders, label) {
  return `<label>${label}<select name="builder">${builders.map(([id, name]) => `<option value="${id}">${name}</option>`).join('')}</select></label>
    ${builders.some(([id]) => id === godotSpecialist.id) ? '<label class="preview-preset">Godot Web preset<input name="preset" value="Web" maxlength="100"></label>' : ''}`;
}

function previewFields(scope, tools, cinema) {
  const builders = webBuilders(scope, tools);
  if (!builders.length || !scope.actions.includes('build')) return '';
  if (cinema?.repair) {
    const { playtest } = cinema.repair;
    if (!tools.qa || !canRunBrowserQa(scope)) return '';
    return `${builderFields(builders, 'Preview builder')}
      <p>QA will repeat the original event check on ${e(browserQaProfiles[playtest.profile])} before you bring back the scenes.</p>
      <ol>${playtest.steps.map(step => `<li><code>${e(browserQaStep(step))}</code></li>`).join('')}</ol>`;
  }
  return `${builderFields(builders, 'Preview builder')}
    <p class="portable-hint">Portable exports must declare the edited file and all files needed to build.</p>
    ${tools.qa && canRunBrowserQa(scope) ? `<details${cinema ? ' open' : ''}><summary>Check the preview automatically (optional)</summary>
      ${cinema ? `<p>Describe the steps to reach the moment. Studio will check that the game first calls ${cinema.eventName ? `<code>${e(cinema.eventName)}</code>` : 'your event'} after the last input. This runs without a clip. Leave the steps empty to build only.</p>
        ${cinema.eventName ? `<input type="hidden" name="eventCheck" value="${e(cinema.eventName)}">` : ''}` : ''}
      ${browserQaStepFields({ cinema, optional: true, previewLead: tools.coordinator && canPlanBrowserQa(scope, specialistConsultant.id) })}
      ${tools.canRepair && scope.actions.includes('plan') && scope.agents.includes(sourceSpecialist.id) ? `
        <label>After a failed playtest<select name="previewRetries"><option value="">Stop and show the result</option>
          <option value="1">Allow 1 repair</option><option value="2">Allow 2 repairs</option><option value="3">Allow 3 repairs</option></select></label>
        <label>Time to start repairs after authorization<select name="previewMinutes">${options(repairMinutes, '15')}</select></label>
        <p class="muted">Repairs can run generated code in the same trusted build. Each attempt changes one assignment in a private copy and repeats your steps. Applying edits to the project needs separate approval.</p>` : ''}
    </details>` : ''}`;
}

function combinedPreview(scope, tools, cinema) {
  const fields = previewFields(scope, tools, cinema);
  if (!fields) return '<p class="muted">To include a playable preview, allow Build for a local Vite, portable web or Godot Web worker.</p>';
  return `<details class="review source-preview"><summary>Propose and build in one mission</summary>
    <div class="preview-options">
      <p>The builder tries the proposed edits together on a staged copy. The working files and live release stay unchanged.</p>
      ${fields}
      <p><strong>Only use trusted projects.</strong> Local tools can execute generated code with the host account’s permissions before you see the edit. To inspect it first, use the review button above.</p>
      <button class="quiet" name="previewAction" value="draft">Draft edit and preview</button>
      ${scope.mode === 'yolo' ? '<button class="action" name="previewAction" value="start">Start edit and preview · Scoped YOLO</button>' : ''}
    </div></details>`;
}

function sourcePreviewForm(path, task, scope, tools) {
  const cinema = JSON.parse(task.input).sourceReview?.cinematic;
  const fields = previewFields(scope, tools, cinema);
  if (!fields || scope.workspace !== task.proposal_workspace) {
    return `<p>To try the change on a staged copy, allow Build for a local Vite, portable web or Godot Web worker in the original workspace.</p>`;
  }
  return `<details class="review source-preview"><summary>Preview without applying</summary>
    <form method="post" action="${path}/tasks/${e(task.id)}/source-preview">
      <input type="hidden" name="scopeId" value="${e(scope.id)}"><input type="hidden" name="requestId" value="${randomUUID()}">
      ${cinema?.repair ? `<input type="hidden" name="repairExit" value="${e(cinema.repair.id)}">` : ''}
      <p>Review the exact edit and build configuration before starting. Project tools run locally on staged source.</p>
      ${fields}
      <button class="action">Draft playable preview</button>
    </form></details>`;
}

function taskCard(task, mission, path, scope, { previousCrew, canSaveDocuments, documents, previewTools, canRetestProposal, canRetestMappedGodot, canRetestGodotRepair, godotDesktopRepairPlatform, canRepairAndroid,
  editorRepairEngines, testedBuildEngines }) {
  const edit = task.input ? JSON.parse(task.input) : null;
  const delegated = task.delegated_task && JSON.parse(task.delegated_task);
  function handoffLink(taskId){
    const original=mission.catchUp?.ordered&&mission.catchUp.people.find(person=>person.id===taskId);
    const page=original&&original.mission!==mission.id?project+'/missions/'+e(original.mission):'';
    return page+'#task-'+e(taskId);
  }
  const patch = task.prototype_change && JSON.parse(task.prototype_change);
  const source = edit?.modelTrial?.edit ?? edit?.modelTrial?.patch;
  const proposal = task.tuning_proposal ? JSON.parse(task.tuning_proposal) : null;
  const qaProposal = task.browser_qa_proposal ? JSON.parse(task.browser_qa_proposal) : null;
  const suggestedSearches = task.run_state === 'completed' && task.tool_search_plan ? JSON.parse(task.tool_search_plan) : [];
  const sourceChange = task.source_change ? JSON.parse(task.source_change) : null;
  const allowSourceChange = scope?.agents.includes(sourceSpecialist.id) && scope.actions.includes('improve');
  const staged = edit?.previewCycle && sourceChange && mission.tasks.find(step => step.position === task.position + 1);
  const passingRepair = staged ? mission.tasks.some(step => step.run_state === 'completed' && step.browser_qa_outcome === 'passed' &&
    JSON.parse(step.input).browserQa.revisionId === JSON.parse(staged.input).sourcePreview.revisionId)
    : mission.tasks.some(step => step.position === task.position + (mission.desktopRepair || mission.androidRepair || mission.editorRepair ? 1 : 2) &&
      step.run_state === 'completed' && (step.browser_qa_outcome ?? step.desktop_outcome ?? step.editor_outcome) === 'passed');
  const allowBrowserBuild = scope?.agents.includes(browserBuildSpecialist.id) && scope.actions.includes('build');
  const repairBuilder = mission.browserRepair && mission.tasks.find(step => step.position === task.position + 1)?.agent_id;
  const canVerifyRepair = allowSourceChange && passingRepair && canRunBrowserQa(scope) && scope.actions.includes('build') &&
    scope.agents.includes(repairBuilder) && (repairBuilder === godotSpecialist.id ? canRetestGodotRepair : canRetestProposal);
  const mappedGodot = mission.mappedGodotCandidate;
  const allowCandidate = mission.sourceBrowserFinding && canRunBrowserQa(scope) && scope.workspace === task.proposal_workspace &&
    (mappedGodot ? canRetestMappedGodot && scope.actions.includes('build') && scope.agents.includes(mappedGodot)
      : canRetestProposal && allowBrowserBuild);
  const project = projectPath(mission.project_id);
  const awaitingReport = (mission.previewStatus?.live || mission.production?.live) && (task.run_state !== 'completed' || (edit?.previewCycle && sourceChange && !passingRepair));
  const feedback = edit?.sourceReview?.correction?.feedback;
  const previewBuilder = edit?.browserQa?.source === 'source-preview' && task.run_state === 'completed' && task.browser_qa_outcome === 'passed' &&
    mission.tasks.find(step => step.action === 'build' && JSON.parse(step.input)?.sourcePreview?.revisionId === edit.browserQa.revisionId)?.agent_id;
  const applyPreview = previewBuilder && allowSourceChange && previewTools?.canRepair && previewTools.qa && canRunBrowserQa(scope) &&
    scope.workspace === edit.workspace && scope.actions.includes('build') && scope.agents.includes(previewBuilder) &&
    ({ [browserBuildSpecialist.id]: previewTools.vite, [godotSpecialist.id]: previewTools.godot, [portableSpecialist.id]: previewTools.portable })[previewBuilder];
  return `<li class="panel revision" id="task-${e(task.id)}"${awaitingReport ? ' data-awaiting-report' : ''}><header><h3>${e(task.specialist)}</h3>
      <span class="type">${e(mission.previewStatus && task.browser_qa_outcome === 'failed' ? 'Check failed' : runLabels[task.run_state] ?? 'Waiting to start')}</span></header>
    <p class="muted">${e(actionLabels[task.action])} · ${e(task.agent_id)}</p>
    ${delegated ? `<p class="prose"><a href="${handoffLink(edit.launchLead ?? edit.canvasQuestion.leadTask)}">${e(delegated.lead)}</a> · ${e(delegated.assignment)}</p>
      ${delegated.previous ? `<details><summary>From ${e(delegated.previous.author)}${delegated.previous.excerpt ? ' · Excerpt' : ''}</summary>
        <p class="prose">${e(delegated.previous.text)}</p><a href="${handoffLink(edit.canvasQuestion.previousTask)}">Open original handoff</a></details>` : ''}`
      : `<p class="prose">${e(task.instructions)}</p>`}
    ${edit?.previewCycle && task.action === 'build' ? `<p><strong>${edit.previewCycle.index ? 'Repair ' + e(edit.previewCycle.index) : 'Initial preview'}</strong>
      · Up to ${e(edit.previewCycle.retries)} repairs may start within ${e(edit.previewCycle.minutes)} minutes of authorization. Each repeats the original playtest.</p>` : ''}
    ${feedback ? `<p>Previous check · ${e(feedback.passed)} of ${e(feedback.total)} steps passed.</p>
      <p class="prose">${e(feedback.firstFailed ?? feedback.error ?? 'Check the previous report.')}</p>
      ${feedback.observedText !== undefined ? `<p class="prose"><strong>Game showed</strong> ${e(feedback.observedText || '(empty)')}</p>` : ''}` : ''}
    ${mission.proposal ? pipelineNote(task.agent_id, task.action) : ''}
    ${suggestedSearches.length ? `<ul class="index">${suggestedSearches.map(({ keywords }, index) => `<li>
      <a href="${project}/tools?from=${e(mission.id)}&amp;option=${index + 1}">Review keywords for ${e(keywords)}</a></li>`).join('')}</ul>` : ''}
    ${edit?.godotDesktop || edit?.godotPackage ? packagedCheckCard(task, edit, mission, path, scope, { godotDesktopRepairPlatform, canRepairAndroid }) : ''}
    ${edit?.editorCheck ? editorCheckCard(task, edit, mission, path, scope, editorRepairEngines, testedBuildEngines) : ''}
    ${edit?.desktopStartup ? desktopStartupCard(task, edit.desktopStartup, project, path) : ''}
    ${edit?.androidStartup ? androidStartupCard(task, edit.androidStartup, project) : ''}
    ${edit?.roundtableRecipes?.[0]?.input.releaseCandidate ? `<details><summary>Reviewed release candidate inputs</summary>
      <p>Shared source SHA-256 <code class="preview-hash">${e(edit.roundtableRecipes[0].input.releaseCandidate.plans[0].portable.inputs.contentSha256)}</code></p>
      <ul class="index">${edit.roundtableRecipes[0].input.releaseCandidate.plans.map(({ portable, networkBuild }) => `
        <li>${e(networkBuild.agentId.replace(/^gamebrain-worker-/u, ''))} · ${e(portable.engine)} ${e(portable.version)} ·
          ${e(portable.webExport ? 'Web' : [portable.platform, portable.godotAndroid?.format, portable.godotDesktop?.architecture].filter(Boolean).join(' '))}
          ${portable.editorTest ? ` · ${e(portable.editorTest.mode)} · <code>${e(portable.editorTest.suite)}</code>` : ''}</li>`).join('')}</ul>
    </details>` : ''}
    ${edit?.godotWeb ? `<div class="review"><h4>Godot export recipe</h4>
      ${edit.playerGame ? `<p>Source game · <a href="${project}/revisions/${e(edit.playerGame.revisionId)}/play">${e(edit.playerGame.revisionLabel)}</a></p>
        <p>Browser SHA-256 <code class="preview-hash">${e(edit.playerGame.manifest)}</code></p>` : ''}
      ${edit.repairBuild?.expectedVersion ? `<p>Baseline Godot version <code>${e(edit.repairBuild.expectedVersion)}</code></p>` : ''}
      ${edit.godotWeb.expectedVersion ? `<p>Godot <code>${e(edit.godotWeb.expectedVersion)}</code></p>
        <p>Source SHA-256 <code class="preview-hash">${e(edit.godotWeb.sourceSha256)}</code></p>` : ''}
      <p>${e(edit.godotWeb.preset)} preset · smoke test <code>${e(edit.godotWeb.script)}</code></p>
      <p>Preset SHA-256 <code class="preview-hash">${e(edit.godotWeb.presetHash)}</code></p>
      <p>Settings SHA-256 <code class="preview-hash">${e(edit.godotWeb.settingsHash)}</code></p></div>` : ''}
    ${edit?.viteBuild ? `<div class="review"><h4>Vite build recipe</h4><p>Vite ${e(edit.viteBuild.version)} · Node ${e(edit.viteBuild.node)}</p>
      <p>Source SHA-256 <code class="preview-hash">${e(edit.viteBuild.sourceSha256)}</code></p>
      <p>Vite launcher SHA-256 <code class="preview-hash">${e(edit.viteBuild.cliSha256)}</code></p></div>` : ''}
    ${edit?.comparisonVideo ? `<div class="review"><h4>Approved video sources</h4>
      <p>${e(comparisonLayouts[edit.comparisonVideo.format])} · ${clipSeconds(edit.comparisonVideo.durationMs)} s ·
        ${e(comparisonAudio[edit.comparisonVideo.audio])}</p>
      <ul class="artifact-list">${edit.comparisonVideo.sources.map(source => `<li>
        <strong>${e(source.label)}</strong> · Start ${clipSeconds(source.startMs)} s<br>
        ${source.asset ? `<a href="${assetPath(source.asset.asset_id)}#version-${e(source.asset.version_id)}">${e(source.asset.title)} · ${e(source.asset.label)}</a>`
          : `<a href="${project}/revisions/${e(source.revisionId)}/preview">Saved revision preview</a>`}<br>
        SHA-256 <code>${e((source.asset ?? source.preview).sha256)}</code></li>`).join('')}</ul>
      <a href="${project}/comparisons/${e(edit.comparisonVideo.id)}">Open comparison</a></div>` : ''}
    ${source ? `<div class="review"><h4>${source.target ? 'Canvas edit · ' + e(source.label) : `Repair ${edit.repair.attempt} · index.html`}</h4>
      <p><a href="${project}/canvas?revision=${e(source.revisionId)}">Play source revision</a>
        ${source.reportId ? ` · <a href="${browserReportLink(project, source.revisionId, source.reportId)}">Failed test</a>` : ''}</p>
      <p class="muted">Source SHA-256 <code class="preview-hash">${e(source.document.files[0].sha256)}</code></p>
      ${patch ? `<details${source.target && !patch.line ? ' open' : ''}><summary>${patch.line ? (patch.sourceName ? 'Inspect game logic on line ' : 'Inspect replacement on line ') + e(patch.line) : 'Compare story change'}</summary>
        <h4>Before</h4><pre class="prose">${e(patch.before)}</pre>
        <h4>After</h4><pre class="prose">${e(patch.after)}</pre>
        <p>Result SHA-256 <code class="preview-hash">${e(patch.resultHash)}</code></p></details>` : ''}
      </div>` : ''}
    ${edit?.modelTrial?.decisions ? `<details class="review"><summary>Your three decisions</summary>
      <p>Studio keeps these clues, moves and sounds. The team supplies the setbacks and ending.</p>
      <ol>${edit.modelTrial.decisions.map(turn => `<li><p class="prose">${e(turn.scene)}</p>
        <p>Advance · ${e(turn.advance)}<br>Lose a chance · ${e(turn.mistake)}<br>Sound · ${e(storySounds[turn.sound])}</p></li>`).join('')}</ol>
    </details>` : ''}
    ${task.model_trial_result ? modelTrialEvidence(project, JSON.parse(task.model_trial_result)) : edit?.modelTrial ? `
      ${sceneAssignments(edit.modelTrial.sceneTeam)}
      <p>${edit.modelTrial.sceneTeam ? 'Director · ' : ''}${e(modelTrialProviders[edit.modelTrial.provider])} · ${e(edit.modelTrial.model)}</p>
      <p class="muted">Model SHA-256 <code class="preview-hash">${e(edit.modelTrial.digest)}</code></p>
      <p class="muted">${edit.prototype?.team ? 'Base prompt before both handoffs' : source ? 'Prompt before adding verified source' : 'Prompt'} SHA-256 <code class="preview-hash">${e(edit.modelTrial.promptSha256)}</code></p>` : ''}
    ${edit?.portable ? `<details><summary>Review pipeline commands and inputs</summary>
      ${edit.networkBuild ? `<p>Worker workspace <code>${e(edit.networkBuild.key)}</code> · ${e(edit.networkBuild.origin)}</p>` : ''}
      <p>${task.action === 'build' && edit.portable.webExport ? 'Browser export · Build host ' : 'Target platform '}${e(releasePlatforms[edit.portable.platform] ?? edit.portable.platform)}</p>
      ${edit.portable.godotWeb ? `<p>Godot Web preset ${e(edit.portable.godotWeb.preset)}</p>` : ''}
      ${edit.portable.godotDesktop ? `<p>Godot desktop preset ${e(edit.portable.godotDesktop.preset)} · ${e(edit.portable.godotDesktop.architecture)}</p>
        <p>Headless startup${edit.portable.godotDesktop.headlessXrOff ? ' with XR disabled' : ''} must report <code>${e(edit.portable.godotDesktop.startupMarker)}</code>.</p>` : ''}
      ${edit.portable.godotAndroid ? `<p>Signed Android ${edit.portable.godotAndroid.format === 'apk' ? 'APK' : 'App Bundle'} · Preset <code>${e(edit.portable.godotAndroid.preset)}</code> · <code>${e(edit.portable.godotAndroid.applicationId)}</code></p>
        <p>Signing certificate SHA-256 <code class="preview-hash">${e(edit.portable.godotAndroid.certificateSha256)}</code></p>` : ''}
      ${edit.portable.iosSimulator ? `<p>iOS Simulator · ${e(edit.portable.iosSimulator.device.name)} · iOS ${e(edit.portable.iosSimulator.runtime.version)} · ${e(edit.portable.iosSimulator.architecture)}</p>
        <p>Shared scheme <code>${e(edit.portable.iosSimulator.scheme)}</code> · Bundle <code>${e(edit.portable.iosSimulator.bundleId)}</code></p>` : ''}
      ${edit.portable.iosSimulator?.simulatorTests ? `<p>Required iOS Simulator playtests</p><ul>${edit.portable.iosSimulator.simulatorTests.map(test => `<li><code>${e(test)}</code></li>`).join('')}</ul>` : ''}
      ${edit.portable.iosArchive ? `<p>Unsigned iOS device archive · ${e(edit.portable.iosArchive.architecture)} · Device SDK ${e(edit.portable.iosArchive.sdk)}</p>
        <p>Shared scheme <code>${e(edit.portable.iosArchive.scheme)}</code> · Bundle <code>${e(edit.portable.iosArchive.bundleId)}</code></p>` : ''}
      ${edit.portable.godotIOS ? `<p>Godot preset <code>${e(edit.portable.godotIOS.preset)}</code> · Xcode ${e(edit.portable.iosArchive.version)}</p>
        <p>iOS template SHA-256 <code class="preview-hash">${e(edit.portable.godotIOS.template.sha256)}</code></p>` : ''}
      ${edit.portable.godotDesktop?.macOS ? `<p>Godot macOS preset <code>${e(edit.portable.godotDesktop.preset)}</code> · ${e(edit.portable.godotDesktop.architecture)} · Ad hoc signing</p>
        <p>macOS template SHA-256 <code class="preview-hash">${e(edit.portable.godotDesktop.macOS.template.sha256)}</code></p>` : ''}
      <p>${e(edit.portable.inputs.count)} declared files · SHA-256 <code>${e(edit.portable.inputs.sha256)}</code></p>
      ${edit.networkMatrix ? `<p>Shared source content SHA-256 <code class="preview-hash">${e(edit.portable.inputs.contentSha256)}</code></p>` : ''}
      ${edit.editorBatchBuild ? `<p>Reviewed editor source SHA-256 <code class="preview-hash">${e(edit.editorBatchBuild.sourceSha256)}</code></p>` : ''}
      ${edit.portable.testedEditor ? `<p>Tested source SHA-256 <code class="preview-hash">${e(edit.portable.testedEditor.reference.candidateSha256)}</code></p>
        <p><a href="${project}/missions/${e(edit.portable.testedEditor.reference.missionId)}">Open passing editor check</a></p>` : ''}
      ${edit.portable.unrealDesktop ? `<p>Unreal ${e(edit.portable.version)} · Build.version SHA-256
        <code>${e(edit.portable.unrealDesktop.versionSha256)}</code></p>` : ''}
      ${edit.portable.editorTest ? `<p>Required editor suite <code>${e(edit.portable.editorTest.suite)}</code> · ${e(edit.portable.editorTest.mode)}</p>` : ''}
      ${task.action === 'build' && edit.portable.desktopLauncher ? `<p>Desktop launcher <code>${e(edit.portable.desktopLauncher)}</code></p>` : ''}
      ${task.action === 'build' && edit.portable.runtimeStartup ? runtimeStartupDetails(edit.portable.runtimeStartup) : ''}
      <details><summary>Declared source paths</summary><ul class="artifact-list">
        ${edit.portable.inputPaths.map(name => `<li><code>${e(name)}</code></li>`).join('')}</ul></details>
      <ol class="artifact-list">${[edit.portable.probe, ...edit.portable.commands[task.action]].filter(Boolean).map(command => `<li>
        <code>${e(edit.portable.selectedTools[command.tool].path)}</code>
        <pre class="prose">${e(JSON.stringify(command.args))}</pre>
        ${command.line ? `<p>Expected output <code>${e(command.line)}</code></p>` : ''}</li>`).join('')}</ol></details>
      ${task.action === 'build' && task.run_state === 'completed' && mission.complete && !edit.roundtableDesktopRevision && !edit.portable.webExport ? `<p><a class="quiet"
        href="${project}?portableResult=${e(task.delivery_id)}#revisions">${edit.portable.testedEditor || edit.editorBatchBuild ? 'Use tested build in a revision' : 'Use build in a revision'}</a></p>` : ''}` : ''}
    ${task.attention_count > 0 ? `<p class="notice">OpenBot has ${e(task.attention_count)} pending request(s) for this agent.
      Open the agent in OpenBot to review them.</p>` : ''}
    ${task.run_state==='completed'&&mission.scope_id?`<p class="muted"><a href="${project}/crew-review/${e(task.id)}">Review the crew choice</a></p>`:''}
    ${task.last_error ? `<p class="error">${e(task.last_error)}</p>` : ''}
    ${task.network_editor_test ? mappedEditorReceipt(JSON.parse(task.network_editor_test)) : ''}
    ${edit?.specialistModel && !edit.artInspection ? `<details class="review"><summary>${e(specialistModelName(edit.specialistModel))}</summary>
      <p>${clientName(edit.specialistModel.provider) ? 'Connection fingerprint' : 'Model SHA-256'} <code class="preview-hash">${e(edit.specialistModel.digest)}</code></p></details>`
      : task.local_model && !edit?.modelTrial ? `<p class="muted">${e(task.model_provider)} local model ${e(task.local_model)} · <code>${e(task.model_digest.slice(0, 12))}</code></p>` : ''}
    ${task.council_judgment ? councilRatings(JSON.parse(task.council_judgment))
      : task.answer ? `<div class="review"><h4>Specialist report</h4><p class="prose">${e(task.answer)}</p>
        ${mission.canvasQuestion && task.run_state === 'completed' ? `<div class="row">
          ${previousCrew && previousCrew.posts.some(post=>post.id===task.id) ? `<a href="${path}/clarify/${e(task.id)}">Clarify with this crew</a>` : ''}
          <a href="${canvasQuestionLink(project, 'handoff', task.id)}">Ask about this reply</a>
          <a href="${canvasReplyPlanLink(project, task.id)}">Plan from this reply</a></div>` : ''}</div>` : ''}
    ${task.lead_proposal && task.run_state === 'completed' && edit?.canvasTeamReview?.experiment
      ? `<details open><summary>Compare the checks with your question</summary>
        <p class="prose">${e(mission.goal)}</p>
        <p>${e(mission.canvasQuestion.source.body)}</p>
        <p class="muted">Try one check on this version. Can you tell the two explanations apart before changing anything?</p></details>`
      : task.lead_proposal && task.run_state === 'completed' && edit?.canvasTeamReview && mission.canvasQuestion?.delegate
      ? `<details open><summary>Check both plans against your brief${mission.canvasQuestion.source.excerpt ? ' · Excerpt' : ''}</summary>
        <p class="prose">${e(mission.canvasQuestion.source.body)}</p>
        <p class="muted">Did the team change a choice, a cue or an outcome you wanted to keep?</p></details>` : ''}
    ${task.lead_proposal && task.run_state === 'completed'
      ? proposalCard(JSON.parse(task.lead_proposal), `${project}/missions`, mission.id, task.id, task.proposal_missions, false, edit?.canvasTeamReview || edit?.canvasReplyRequest,
        edit?.canvasTeamReview?.comparisonId, edit?.leadReview?.canvasReference, edit?.leadReview?.intentReview) : ''}
    ${edit?.qaPlanning?.previewGoal ? `<div class="review"><h4>QA Lead scenario</h4>
      <ol>${edit.qaPlanning.previewGoal.requests.map(({ action, count }) => `<li>${e(action)}${count > 1 ? ' × ' + e(count) : ''}</li>`).join('')}</ol>
      <p>${e(browserQaProfiles[edit.qaPlanning.profile])} · ${e(previewResults[edit.qaPlanning.previewGoal.operation.slice('expect '.length)])}</p>
      <p>Expected result <strong>${e(edit.qaPlanning.previewGoal.value)}</strong></p>
      <p>The test runs automatically. Repairs and rebuilds repeat the same steps.</p></div>`
    : qaProposal && task.run_state === 'completed' ? `<div class="review"><h4>Proposed browser playtest</h4>
        <p>${e(edit.qaPlanning.revisionLabel)} · ${e(browserQaProfiles[qaProposal.profile])}</p>
        <p>Build SHA-256 <code class="preview-hash">${e(edit.qaPlanning.manifestSha256)}</code></p>
        <ol>${qaProposal.steps.map(step => `<li><code>${e(browserQaStep(step))}</code></li>`).join('')}</ol>
        <form method="post" action="${path}/tasks/${e(task.id)}/qa-playtest"><button class="quiet">Draft this playtest</button></form></div>` : ''}
    ${proposal && task.run_state === 'completed' ? `${tuningChanges(proposal)}
      <form method="post" action="${path}/tasks/${e(task.id)}/tuning"><button class="quiet">Draft tuning edit</button></form>` : ''}
    ${edit?.tuning ? `${tuningChanges(edit.tuning)}<p><a href="${projectPath(mission.project_id)}/missions/${e(edit.sourceMission)}#task-${e(edit.sourceTask)}">Source tuning proposal</a></p>` : ''}
    ${edit?.canvasEdit ? canvasEditContext(project, edit.canvasEdit) : ''}
    ${edit?.sourceCoordination ? `<div class="review"><h4>Team assignment plan</h4>
      <p>The lead can read only the shortlisted project files below. Each specialist receives one selected file. The lead can stop if the goal does not need two edits.</p>
      ${edit.sourceCoordination.previewGoal ? '<p>The lead compares each file with your planned actions and exact result. If two changes cannot be quoted exactly, the lead may write broader briefs for files it marked for editing. Check the report for skipped files.</p>' : ''}
      <ul>${edit.sourceCoordination.files.map(file => `<li><code>${e(file.path)}</code> · ${formatBytes.format(file.bytes)} bytes</li>`).join('')}</ul></div>` : ''}
    ${edit?.sourceReview ? `<div class="review"><h4>${edit.sourceReview.coordinate ? 'File shortlist' : 'Selected source files'}</h4>
      ${edit.sourceReview.cinematic ? `<p>Connect <code>${e(edit.sourceReview.cinematic.eventName)}</code> · <a href="${project}/revisions/${e(edit.sourceReview.cinematic.revisionId)}/cinematics">Original game · ${e(edit.sourceReview.cinematic.label)}</a></p>` : ''}
      <p>Local Ollama model ${e(edit.sourceReview.model)} · <code>${e(edit.sourceReview.digest.slice(0, 12))}</code></p>
      ${edit.sourceReview.team ? `<h5>File assignments</h5><ol>${edit.sourceReview.team.map(member =>
        `<li><strong>${e(findSpecialist(member.roleId).name)}</strong> · <code>${e(member.path)}</code><p class="prose">${e(member.instruction)}</p></li>`).join('')}</ol>
        <p>One proposal per file, followed by a separate QA &amp; Playtest Lead review.</p>` : ''}
      <ul class="artifact-list">${edit.sourceReview.files.map(file => `<li>${e(file.path)} · ${formatBytes.format(file.bytes)} bytes
        <code class="preview-hash">${e(file.sha256)}</code></li>`).join('')}</ul>
      <p>${edit.sourceReview.repair ? 'Codex proposes a replacement for this attempt against the original file.'
        : edit.buildProposal ? 'This mission sends the proposed edit directly to the local builder. Build tools may execute generated code with host permissions before you see it. Applying the edit to your project is separate.'
        : edit.sourceReview.coordinate ? 'Only files assigned by the lead go to specialists. The QA &amp; Playtest Lead reviews their edits together.'
        : edit.sourceReview.team ? 'Review the full set before you build or apply it.'
        : edit.sourceReview.proposeChange ? 'Codex will read this file and propose an exact replacement for separate approval.'
        : 'Codex will read these exact file versions through the local model and return a report.'}</p></div>` : ''}
    ${sourceChange && task.run_state === 'completed' ? `${sourceReplacement(sourceChange)}
      ${!mission.directionBuild && !edit?.repair && (!edit?.previewCycle || passingRepair) ? sourcePreviewForm(path, task, scope, previewTools) : ''}
      ${canVerifyRepair ? `<form method="post" action="${path}/tasks/${e(task.id)}/apply-browser-repair">
        <button class="action">Draft apply and retest</button></form>` : ''}
      ${allowCandidate && !sourceChange.changes && !edit?.previewCycle ? `<form method="post" action="${path}/tasks/${e(task.id)}/browser-candidate">
        <button class="quiet">${mappedGodot ? 'Build and retest on Godot worker' : 'Build and retest proposal'}</button></form>` : ''}
      ${mission.directionBuild ? '<p>A passing preview lets you draft a separate apply and retest mission.</p>'
        : edit?.previewCycle && !passingRepair ? '<p>Only a proposal that passes this playtest can be applied.</p>'
        : edit?.repair && !passingRepair ? '' : allowSourceChange ? `<form method="post" action="${path}/tasks/${e(task.id)}/source-change"><button class="quiet">Draft apply mission</button></form>`
        : `<p><a href="${projectPath(mission.project_id)}/missions#scope">Allow Improve for the Project Source Review Specialist</a>.</p>`}` : ''}
    ${edit?.sourceChange ? `${sourceReplacement(edit.sourceChange, Boolean(edit.sourceRestore))}
      ${edit.browserApply ? `<p>Confirm the working source against the passing repair, then rebuild and replay the original checks.</p>
        <p><a href="${project}#revision-${e(edit.browserApply.candidateRevisionId)}">Passing staged revision</a></p>` : ''}
      ${edit.sourceRestore ? `<p><a href="${project}/missions/${e(edit.sourceRestore.missionId)}#task-${e(edit.sourceRestore.taskId)}">Originally applied edit</a></p>`
        : `<p><a href="${project}/missions/${e(edit.sourceMission)}#task-${e(edit.sourceTask)}">Source change proposal</a></p>`}` : ''}
    ${(task.applied_source || task.applied_files) && task.run_state === 'completed' && edit?.sourceChange && !edit.sourceRestore &&
      allowSourceChange && scope.workspace === task.proposal_workspace ? `<details><summary>Undo this edit</summary>
      <form method="post" action="${path}/tasks/${e(task.id)}/undo-source">
        <label>Undo reason<textarea name="reason" rows="2" maxlength="300" required></textarea></label>
        <button class="quiet">Draft undo mission</button></form></details>` : ''}
    ${task.applied_source && task.run_state === 'completed' && allowBrowserBuild && !edit?.browserApply ? `<form method="post" action="${path}/tasks/${e(task.id)}/browser-build">
      <button class="quiet">Draft browser build</button></form>` : ''}
    ${edit?.browserSource ? `<div class="review"><h4>Build from this source edit</h4>
      ${(edit.browserSource.files ?? [edit.browserSource.file]).map(file => `<p><code>${e(file.path)}</code></p>
        <p>SHA-256 <code class="preview-hash">${e(file.sha256)}</code></p>`).join('')}
      <a href="${project}/missions/${e(edit.browserSource.missionId)}#task-${e(edit.browserSource.taskId)}">Open completed source edit</a></div>` : ''}
    ${edit?.browserCandidate ? `${edit.browserCandidate.change ? sourceReplacement(edit.browserCandidate.change)
      : edit.browserCandidate.reviewedTeam ? '<p>Build all assigned files together. A missing replacement stops the preview.</p>'
      : `<p>Use the source specialist’s proposed change to <code>${e(edit.browserCandidate.reviewedFile.path)}</code>. Without a valid replacement the build stops.</p>`}
      <p>The replacement applies to the staged build copy. <a href="${project}/missions/${e(edit.browserCandidate.missionId)}#task-${e(edit.browserCandidate.taskId)}">Open the source proposal</a>.</p>` : ''}
    ${edit?.browserAssets?.assets.length ? `<div class="review"><h4>Library assets in this build</h4>
      ${browserAssetEvidence(edit.browserAssets.assets)}</div>` : ''}
    ${edit?.filmScreening ? filmScreeningEvidence(edit.filmScreening, task.film_screening_revision, project) : ''}
    ${edit?.sourcePreview && !mission.directionBuild && task.run_state === 'completed' ? '<p>Return to the source proposal to draft a separate apply mission.</p>' : ''}
    ${task.browser_build && mission.complete && !edit?.sourcePreview && !edit?.prototype && !edit?.repairBuild && !edit?.roundtableRevision && !edit?.appliedRevision && !edit?.browserRebuild ? edit?.browserCandidate
      ? `<a class="quiet" href="${project}#revision-${e(mission.id)}">Open candidate revision</a>`
      : `<a class="quiet" href="${project}?browserBuild=${e(task.delivery_id)}#revisions">Use build in a revision</a>` : ''}
    ${edit?.qaPlanning?.modelRef && task.run_state !== 'completed' ? `<p>Canvas vision model ${e(edit.qaPlanning.modelRef.model)} ·
      <code>${e(edit.qaPlanning.modelRef.digest.slice(0, 12))}</code></p>` : ''}
    ${edit?.clueReview?.kind === 'writing' ? `<div class="review"><h4>Writing review</h4>
      <p>The editor reads the full game including the answers, checks the setting and looks for clues that give away a move. Suggestions stay private.</p>
      ${edit.clueReview.direction ? `<details><summary>Owner direction for this review</summary><p class="prose">${e(edit.clueReview.direction)}</p></details>` : ''}
      ${task.run_state === 'completed' ? `<a href="${projectPath(mission.project_id)}/revisions/${e(edit.clueReview.revisionId)}/story?writing=${e(mission.id)}#writing">Review the wording in Edit decisions</a>` : ''}
    </div>` : edit?.clueReview ? `<div class="review"><h4>Blind clue review</h4>
      <p>The reader gets the objective and each scene, then sees both orders of the moves. Studio checks the picks against the saved answers and compares the sound labels. This task leaves the game unchanged.</p>
      ${task.run_state === 'completed' ? `<a href="${projectPath(mission.project_id)}/revisions/${e(edit.clueReview.revisionId)}/story?review=${e(mission.id)}#clues">See findings and edit decisions</a>` : ''}
    </div>` : ''}
    ${edit?.artInspection ? `<p>Local vision model ${e(edit.artInspection.modelRef.model)} ·
      <code>${e(edit.artInspection.modelRef.digest.slice(0, 12))}</code></p>
      <p>Image SHA-256 <code class="preview-hash">${e(edit.artInspection.image.sha256)}</code></p>` : ''}
    ${edit?.browserQa ? `<div class="review"><h4>${storyRunTitle(edit.browserQa.storyRun ?? edit.browserQa.courierRun) || (edit.browserQa.inspect ? 'Browser inspection' : edit.browserQa.film ? 'Playable film checks' : 'Browser playtest steps')}</h4>
      <p>${e(edit.browserQa.revisionLabel)} · ${e(browserQaProfiles[edit.browserQa.profile])}</p>
      ${edit.browserQa.player ? playerAttempt(edit.browserQa.player, task.player_trace && JSON.parse(task.player_trace),
        `${project}/workbench/browser-qa/${e(task.delivery_id ?? '')}/inspection`) : ''}
      ${edit.playerRequest?.before ? playtestComparison(project, task, edit.playerRequest.before, edit.browserQa) : ''}
      ${task.player_trace && task.run_state === 'completed' ? `<p><a class="action" href="${project}/workbench/browser-qa/${e(task.delivery_id)}/improve">Improve from this run</a></p>` : ''}
      ${edit.browserQa.film ? '<p>Check scene playback, caption loading, choice destinations and ending restart controls.</p>' : ''}
      ${edit.browserQa.cinematicReturn ? `${task.browser_qa_return
        ? exitReport(project, edit.browserQa.revisionId, task.delivery_id, JSON.parse(task.browser_qa_return))
        : `${edit.browserQa.cinematicReturn.baseline ? `<p>Repeat the check from ${e(edit.browserQa.cinematicReturn.baseline.label)} · Changed ${e(edit.browserQa.cinematicReturn.baseline.change)}</p>` : ''}
          <p>Watch ${e(edit.browserQa.cinematicReturn.event)} once and skip it once. In both games, try
          <strong>${e(returnMove(edit.browserQa.cinematicReturn.action))}</strong>. Look for a new result
          <strong>${e(returnGoal(edit.browserQa.cinematicReturn.expected))}</strong>.</p>`}
        <details><summary>Replay steps</summary><ol>${edit.browserQa.cinematicReturn.route.map(step => `<li><code>${e(browserQaStep(step))}</code></li>`).join('')}
        <li>Watch / Skip</li><li><code>${e(browserQaStep(edit.browserQa.cinematicReturn.action))}</code></li>
        <li><code>${e(browserQaStep(edit.browserQa.cinematicReturn.expected))}</code></li></ol></details>` : ''}
      ${edit.browserQa.originalFilmCheck ? `<p>Original film check</p><p class="prose">${e(edit.browserQa.originalFilmCheck)}</p>` : ''}
      ${task.browser_qa_manifest || edit.browserQa.manifestSha256 ? `<p>Build SHA-256 <code class="preview-hash">${e(task.browser_qa_manifest ?? edit.browserQa.manifestSha256)}</code></p>`
        : '<p>The playtest uses the verified export from the Build task.</p>'}
      ${edit.browserQa.baselineReport ? `<p><a href="${browserReportLink(project, edit.browserQa.baselineRevision, edit.browserQa.baselineReport)}">Original failed browser report</a></p>` : ''}
      ${edit.browserQa.previewReportId ? `<p><a href="${browserReportLink(project, edit.browserQa.previewRevisionId, edit.browserQa.previewReportId)}">Passing preview report</a></p>` : ''}
      ${edit.browserQa.findingId ? `<p><a href="${project}/workbench/${e(edit.browserQa.findingId)}">Source Workbench finding</a></p>` : ''}
      ${edit.browserQa.reportedFindingId ? `<p>Testing the original build for a <a href="${project}/workbench/${e(edit.browserQa.reportedFindingId)}">player report</a>.
        ${task.browser_qa_outcome === 'failed' && !task.browser_finding_id ? 'Open the report to decide whether this failure matches.' : ''}</p>` : ''}
      ${edit.browserQa.readyLog ? `<p>Expected startup message <code>${e(edit.browserQa.readyLog)}</code></p>` : ''}
      ${edit.browserQa.opening ? '<p>Record the opening move. Hold the first two clues for 3.5 seconds each. Stop before the second move and save the private silent clip only after checking the ending.</p>' :
        edit.browserQa.record && edit.browserQa.storyRun ? '<p>Record the winning route only. Hold each decision and the ending for 3.5 seconds, or 1.8 seconds for six decisions. Save a private silent MP4 on a pass. Limit 25 seconds.</p>' :
        edit.browserQa.record ? `<p>Capture this game view only. Pause ${(edit.browserQa.pauseMs ?? 700) / 1000} seconds before each input, hold the ending for ${Math.max(1100, edit.browserQa.pauseMs ?? 700) / 1000} seconds and save a private silent MP4 on a pass. Limit 25 seconds.</p>
        ${edit.browserQa.recordOf ? `<p><a href="${browserReportLink(project, edit.browserQa.revisionId, edit.browserQa.recordOf)}">Original playtest</a></p>` : ''}` : ''}
      ${task.browser_qa_frame ? `<a href="${project}/workbench/browser-qa/${e(task.delivery_id)}/inspection">Open captured canvas frame</a>` : ''}
      ${task.browser_qa_controls ? `<details><summary>Observed controls and status displays</summary>
        <ul>${JSON.parse(task.browser_qa_controls).map(control => `<li><code>${e(control.selector)}</code>
          ${e(control.label ?? control.text ?? control.kind)}</li>`).join('')}</ul></details>` : ''}
      ${edit.browserQa.steps ? `<ol>${edit.browserQa.steps.map(step => `<li><code>${e(browserQaStep(step))}</code></li>`).join('')}</ol>` : ''}
      ${edit.prototypeOnFailure ? `<p>On failure, the same local model may start up to ${edit.prototypeOnFailure.attempts} repairs within ${edit.prototypeOnFailure.minutes} minutes of queuing. Each changes one snippet in a private copy and reruns this test. No source workspace edits.</p>` : ''}
      ${edit.roundtableRepair ? `<p>Staged repair on failure · <code>${e(edit.roundtableRepair.settings.file)}</code> · Up to ${e(edit.roundtableRepair.settings.attempts)} attempts</p>` : ''}
      ${task.browser_qa_outcome ? `<a class="quiet" href="${browserReportLink(project, edit.browserQa.revisionId, task.delivery_id)}">${task.browser_qa_clip ? 'Watch playtest and review report' : 'Open browser QA report'}</a>
        ${mission.previewStatus ? '' : checkedEventLink(project, task)}
        ${edit.browserQa.source === 'player-web' ? `<a class="action" href="${project}/revisions/${e(edit.browserQa.revisionId)}/play">Play Web build</a>` : ''}
        ${['applied-repair', 'applied-preview'].includes(edit.browserQa.source) ? `<a class="quiet" href="${project}#revision-${e(edit.browserQa.revisionId)}">Open rebuilt revision</a>` : ''}
        ${edit.browserQa.source === 'applied-preview' && task.run_state === 'completed' && task.browser_qa_outcome === 'passed' ? `
          <p>This rebuild passed the preview checks. Review the game before accepting it for release.</p>
          <div class="row"><a class="quiet" href="${project}/revisions/${e(edit.browserQa.revisionId)}/council">Ask the review council</a>
            <a class="quiet" href="${project}/revisions/${e(edit.browserQa.revisionId)}/listing-preview">Preview listing</a>
            <a class="quiet" href="${project}/marketing?revision=${e(edit.browserQa.revisionId)}#launch-team">Prepare launch copy</a></div>` : ''}
        ${applyPreview ? `<form method="post" action="${path}/tasks/${e(task.id)}/apply-preview">
          <p>After approval, Studio writes these edits to your project, rebuilds it and repeats these steps. The revision stays private.</p>
          <button class="action">Draft apply and retest</button></form>` : ''}
        ${task.browser_finding_id ? `<a class="quiet" href="${project}/workbench/${e(task.browser_finding_id)}">Open finding</a>` : ''}
        ${task.roundtable_repair_id ? `<a class="quiet" href="${project}/missions/${e(task.roundtable_repair_id)}">Open browser repair mission</a>` : ''}
        ${edit.previewCycle ? `<a class="quiet" href="${project}/canvas?revision=${e(edit.browserQa.revisionId)}">Play this attempt</a>` : ''}
        ${edit.repair || ['roundtable', 'portable-retest', 'portable-pipeline', 'direction-build'].includes(edit.browserQa.source) ? `<a class="quiet" href="${project}#revision-${e(edit.browserQa.revisionId)}">Open candidate revision</a>` : ''}` : ''}</div>` : ''}
    ${edit?.promo && task.run_state === 'completed' && edit.format ? `<a href="${cutPath(mission.project_id, edit.promo.cutId)}/trailers/${e(edit.promo.renderId)}#promo-${e(task.delivery_id)}">Review ${e(promoFormats[edit.format])}</a>` : ''}
    ${edit?.stageShots ? `<div class="review"><h4>${e(edit.title)}</h4>
      <ol>${edit.stageShots.map(shot => `<li>${e(stageSummary(shot))}</li>`).join('')}</ol></div>` : ''}
    ${edit?.animatic ? `<div class="review"><h4>Animated stand-ins · ${e(edit.format)}</h4>
      <ol>${edit.animatic.shots.map(shot => `<li>${e(stageSummary(shot))}</li>`).join('')}</ol>
      ${task.run_state === 'completed' ? `<a class="action" href="${project}/content/renders/${e(task.delivery_id)}/storyboard">Review stand-ins</a>` : ''}</div>` : ''}
    ${edit?.playableTeaser ? `<div class="review"><h4>${edit.playableTeaser.source.moment ? 'Scene teaser' : 'Opening-scene excerpt'}</h4>
      <p>${e(edit.playableTeaser.source.scene)} · ${clipSeconds(edit.playableTeaser.startMs)}–${clipSeconds(edit.playableTeaser.endMs)} seconds · ${e(teaserFormats[edit.format])}</p>
      ${edit.playableTeaser.framing ? `<p>${edit.playableTeaser.framing === 'fill' ? 'Crop to fill · ' + e(edit.playableTeaser.focus) + '%' : 'Keep the whole frame'}</p>` : ''}
      <p>Source clip SHA-256 <code class="preview-hash">${e(edit.playableTeaser.source.file.sha256)}</code></p>
      <a href="${edit.playableTeaser.source.moment ? momentPath(project, edit.playableTeaser.revisionId, edit.playableTeaser.source.moment)
        : project + '/revisions/' + e(edit.playableTeaser.revisionId) + '/teaser'}${task.run_state === 'completed' ? '#teaser-' + e(task.delivery_id) : ''}">
        ${task.run_state === 'completed' ? 'Review rendered teaser' : 'Open teaser source'}</a></div>` : ''}
    ${edit?.cutId ? `<div class="review"><h4>Render recipe</h4><p>${e(cutFormats[edit.format])}</p>
      ${edit.frameRate ? `<p>${editClock(edit.clips,edit.frameRate).frames} frames at ${e(edit.frameRate)} fps</p>` : ''}
      ${edit.cueTrial ? `<p>Private take B · Move the cue from ${clipSeconds(edit.cueTrial.from)} s to ${clipSeconds(edit.cueTrial.to)} s.
        Keep the picture and timeline unchanged.</p>
        ${task.run_state === 'completed' ? `<a class="action" href="${cutPath(mission.project_id, edit.cutId)}/listen?render=${e(task.delivery_id)}">Listen to A and B</a>` : ''}` : ''}
      <ol>${edit.clips.map(clip => `<li>${e(clip.title)} · ${e(clip.label)} · ${clipSeconds(clip.start_ms)}–${clipSeconds(clip.end_ms)} seconds</li>`).join('')}</ol>
      ${edit.narration ? `<p>Narration · <a href="${assetPath(edit.narration.asset_id)}#version-${e(edit.narration.version_id)}">${e(edit.narration.title)} · ${e(edit.narration.label)}</a></p>` : ''}
      ${edit.narratedCut ? `<p><a href="#task-${e(edit.narratedCut.voiceTaskId)}">Narration from the preceding voice task</a></p>` : ''}
      ${edit.audioCues?.length ? `<h5>Music and sound effects</h5><ol>${edit.audioCues.map(cue => `<li>
        ${audioCueEvidence(cue)}<p>SHA-256 <code class="preview-hash">${e(cue.sha256)}</code></p></li>`).join('')}</ol>` : ''}
      ${edit.captions ? `<details><summary>Review caption track · ${e(edit.captions.label)}</summary>
        <p class="prose">${e(captionText(edit.captions.cues))}</p>
        <p>SHA-256 <code class="preview-hash">${e(edit.captions.sha256)}</code></p></details>` : ''}
      ${task.film_roundtable_revision ? `<a href="${project}#revision-${e(task.film_roundtable_revision)}">Open rendered revision</a>` : ''}
      <a href="${cutPath(mission.project_id, edit.cutId)}">Open cut and renders</a></div>` : ''}
    ${edit?.voiceTake ? `<div class="review"><h4>Voice take</h4>
      <p>${e(edit.voiceTake.name)} · ${e(voiceProviders[edit.voiceTake.provider])} · <code>${e(edit.voiceTake.id)}</code> · ${e(edit.voiceTake.model)}</p>
      ${edit.voiceTake.scriptSource ? `<p>Library script · <a href="${assetPath(edit.voiceTake.scriptSource.assetId)}#version-${e(edit.voiceTake.scriptSource.id)}">${e(edit.voiceTake.scriptSource.title)} · ${e(edit.voiceTake.scriptSource.label)}</a></p>
        <p>SHA-256 <code class="preview-hash">${e(edit.voiceTake.scriptSource.sha256)}</code></p>` : ''}
      ${edit.narratedCut?.scriptTaskId ? `<p><a href="#task-${e(edit.narratedCut.scriptTaskId)}">Spoken lines from the Screenwriter task</a></p>`
        : `<p class="muted">${[...edit.voiceTake.script].length} characters</p><p class="prose">${e(edit.voiceTake.script)}</p>`}
      ${task.run_state === 'completed' && task.delivery_id ? `<div class="row">
        <a href="${projectPath(mission.project_id)}/content/voice/${e(task.delivery_id)}/preview">Play finished take</a>
        <form method="post" action="${projectPath(mission.project_id)}/content/voice/${e(task.delivery_id)}/library"><button class="quiet">Pin take to Library</button></form>
      </div>` : ''}
      <a href="${projectPath(mission.project_id)}/content/voice">Open voice takes</a></div>` : ''}
    ${edit?.soundCue ? `<div class="review"><h4>Sound effect</h4>
      <p>${e(edit.soundCue.title)} · ${e(edit.soundCue.tool)} · seed ${edit.soundCue.seed} · requested ${edit.soundCue.durationMs / 1000} s</p>
      <p class="prose">${e(edit.soundCue.prompt)}</p>
      ${task.run_state === 'completed' && task.delivery_id
        ? `<a href="${project}/content/sounds?take=${e(task.delivery_id)}#take-${e(task.delivery_id)}">Listen and pin to Library</a>`
        : `<a href="${project}/content/sounds">Open sound effects</a>`}</div>` : ''}
    ${edit?.musicCue ? `<div class="review"><h4>Music generation</h4>
      <p>Google · <code>${e(edit.musicCue.model)}</code></p><p class="prose">${e(edit.musicCue.prompt)}</p>
      <a href="${project}/content/music">${task.run_state === 'completed' ? 'Listen and pin to Library' : 'Open music requests'}</a></div>` : ''}
    ${edit?.tripoModel ? `<div class="review"><h4>Tripo model generation</h4>
      <p><code>${e(edit.tripoModel.version)}</code> · ${e(formatBytes.format(Number(edit.tripoModel.faceLimit)))} target triangles · Standard PBR</p>
      <p class="prose">${e(edit.tripoModel.prompt)}</p>
      ${task.tripo_task ? `<p>Task ID <code>${e(task.tripo_task)}</code>
        ${task.tripo_credits != null ? ` · ${e(task.tripo_credits)} credits used` : ''}</p>` : ''}
      <a href="${project}/content/tripo">${task.run_state === 'completed' ? 'Download and pin to Library' : 'Open Tripo models'}</a></div>` : ''}
    ${edit?.sorceressImage ? `<div class="review"><h4>Sorceress image generation</h4>
      <p>Z-Image · ${e(edit.sorceressImage.ratio)} · Quoted ${e(edit.sorceressImage.credits)} credits</p>
      <p class="prose">${e(edit.sorceressImage.prompt)}</p>
      ${task.sorceress_job ? `<p>Provider job <code>${e(task.sorceress_job)}</code></p>` : ''}
      <a href="${project}/art-direction/generate">${task.run_state === 'completed' ? 'Inspect the result and pin for review' : 'Open art generation'}</a></div>` : ''}
    ${edit?.googleImage ? `<div class="review"><h4>Google image generation</h4>
      <p>${e(googleImageModel)} · ${e(edit.googleImage.ratio)} · 1K PNG</p>
      <p class="prose">${e(edit.googleImage.prompt)}</p>
      ${task.google_image_receipt ? `<p>Provider interaction <code>${e(task.google_image_receipt)}</code></p>` : ''}
      <a href="${project}/art-direction/generate">${task.run_state === 'completed' ? 'Inspect the result and pin for review' : 'Open art generation'}</a></div>` : ''}
    ${edit?.geniePreview ? `<div class="review"><h4>Genie world preview</h4>
      <p>${e(edit.geniePreview.model)} · ${e(edit.geniePreview.seconds)} seconds of recorded footage · ${e(genieDirections[edit.geniePreview.direction])}</p>
      <p class="prose">${e(edit.geniePreview.prompt)}</p>
      <a href="${project}/content/project-genie${task.run_state === 'completed' ? '#genie-preview-' + e(task.delivery_id) : ''}">Open Project Genie</a></div>` : ''}
    ${edit?.higgsfieldShot ? `<div class="review"><h4>${edit.higgsfieldShot.existingId ? 'Import Higgsfield shot' : 'Generate Higgsfield shot'}</h4>
      ${edit.higgsfieldShot.existingId ? `<p>Existing request <code>${e(edit.higgsfieldShot.existingId)}</code></p>` : `
        <p><code>${e(edit.higgsfieldShot.model)}</code> · ${e(edit.higgsfieldShot.duration)} s · ${e(edit.higgsfieldShot.resolution)}
          · ${e(edit.higgsfieldShot.ratio)} · ${edit.higgsfieldShot.audio ? 'Generate audio' : 'Silent'}</p>
        <p class="prose">${e(edit.higgsfieldShot.prompt)}</p>
        ${task.higgsfield_request ? `<p>Request ID <code>${e(task.higgsfield_request)}</code></p>` : ''}`}
      <a href="${project}/content/higgsfield">${task.run_state === 'completed' ? 'Watch and pin to Library' : 'Open Higgsfield shots'}</a></div>` : ''}
    ${edit?.blenderShot ? `<div class="review"><h4>${edit.blenderShot.film ? 'Full Blender film' : 'Blender shot'}</h4>
      <p><a href="${assetPath(edit.blenderShot.source.asset_id)}#version-${e(edit.blenderShot.source.version_id)}">${e(edit.blenderShot.source.title)} · ${e(edit.blenderShot.source.label)}</a></p>
      <p>${e(edit.blenderShot.scene || 'Saved scene')} · ${edit.blenderShot.timelineCameras ? 'Timeline cameras' : e(edit.blenderShot.camera || 'Scene camera')}
        · Frames ${edit.blenderShot.startFrame}–${edit.blenderShot.endFrame} · ${e(blenderFormats[edit.blenderShot.format])}</p>
      ${edit.blenderShot.film ? filmMissionCard(edit.blenderShot, task, path) : ''}
      <a href="${projectPath(mission.project_id)}/content/shots${task.run_state === 'completed' ? '#render-' + e(task.delivery_id) : ''}">${edit.blenderShot.film && task.run_state === 'completed' ? 'Watch the film' : 'Open Blender shots'}</a>
      ${edit.blenderShot.storyboard && task.run_state === 'completed' ? `<a href="${projectPath(mission.project_id)}/content/renders/${e(task.delivery_id)}/storyboard">Review for storyboard</a>` : ''}</div>` : ''}
    ${edit?.blenderModel ? `<div class="review"><h4>Blender model</h4>
      <p>${blenderSourceLink(edit.blenderModel.source)}</p>
      <p>Source SHA-256 <code class="preview-hash">${e(edit.blenderModel.source.sha256)}</code></p>
      <p>${e(edit.blenderModel.scene || 'Saved active scene')} · ${e(edit.blenderModel.collection)} · ${edit.blenderModel.animations ? 'Include animation' : 'Static export'}</p>
      ${edit.blenderModel.motion ? `<h5>Reviewed motion</h5><p>${blenderSourceLink(edit.blenderModel.motion.source)} · ${e(edit.blenderModel.motion.source.provider)}</p>
        <p>Motion SHA-256 <code class="preview-hash">${e(edit.blenderModel.motion.source.sha256)}</code></p>
        <p>Target armature ${e(edit.blenderModel.motion.armature)}</p>
        <p>${edit.blenderModel.motion.travel ? `${e(edit.blenderModel.motion.travel.sourceRoot)} → ${e(edit.blenderModel.motion.travel.targetRoot)} · ${e(edit.blenderModel.motion.travel.scale)}× root travel` : 'In-place animation'}</p>
        <details><summary>Bone map</summary><ul>${edit.blenderModel.motion.mapping.map(([source, target]) => `<li>${e(source)} → ${e(target)}</li>`).join('')}</ul></details>` : ''}
      <a href="${projectPath(mission.project_id)}/content/models">Open Blender models</a></div>` : ''}
    ${edit?.kimodoMotion ? `<div class="review"><h4>Reviewed Kimodo motion</h4>
      <p class="prose">${e(edit.kimodoMotion.prompt)}</p>
      <p>${e(edit.kimodoMotion.model)} · Durations ${e(edit.kimodoMotion.durations)} s · ${e(edit.kimodoMotion.frames)} frames · Seed ${e(edit.kimodoMotion.seed)}</p>
      <a href="${projectPath(mission.project_id)}/content/motion/generate">${task.run_state === 'completed' ? 'Review generated motion' : 'Open Kimodo generation'}</a></div>` : ''}
    ${edit?.motionbricksTransition ? `<div class="review"><h4>Reviewed MotionBricks transition</h4>
      <p>${e(edit.motionbricksTransition.model)}</p>
      <ul>${['start', 'target'].map(side => {
        const pose = edit.motionbricksTransition[side];
        return `<li>${side === 'start' ? 'Start' : 'Target'} at ${e(pose.seconds)} s
          <a href="${assetPath(pose.clip.asset_id)}#version-${e(pose.clip.version_id)}">${e(pose.clip.title)} BVH</a></li>`;
      }).join('')}</ul>
      <a href="${projectPath(mission.project_id)}/content/motion/transition">${task.run_state === 'completed' ? 'Review generated transition' : 'Open MotionBricks transitions'}</a></div>` : ''}
    ${edit?.nedoSimulation ? `<div class="review"><h4>Reviewed NeDO inputs</h4>
      <p>${e(edit.nedoSimulation.source.assets ? 'Library garment and collider' : edit.nedoSimulation.source.recipe)} · ${e(edit.nedoSimulation.credit)} · ${e(edit.nedoSimulation.rights)}</p>
      ${edit.nedoSimulation.source.assets ? `<ul>${[['Garment', edit.nedoSimulation.source.assets.garment], ['Collider', edit.nedoSimulation.source.assets.collider]].map(([role, source]) =>
        `<li>${role} · ${e(source.title)} · version <code>${e(source.id)}</code>${source.credit ? ` · ${e(source.credit)}` : ''}${source.rights ? ` · ${e(source.rights)}` : ''}</li>`).join('')}</ul>
        <p>Start frame ${e(edit.nedoSimulation.source.assets.firstFrame)} · ${e(edit.nedoSimulation.source.assets.frames)} intervals at 30 fps · upper band ${e(edit.nedoSimulation.source.assets.anchor)}%</p>` : ''}
      <p>Checkpoint SHA-256 <code class="preview-hash">${e(edit.nedoSimulation.source.checkpoint)}</code></p>
      <p>Solver source SHA-256 <code class="preview-hash">${e(edit.nedoSimulation.source.solver)}</code></p>
      <details><summary>Source files</summary><ul>${edit.nedoSimulation.source.files.map(file =>
        `<li>${e(file.path)} <code class="preview-hash">${e(file.sha256)}</code></li>`).join('')}</ul></details>
      <a href="${project}/content/deformation">${task.run_state === 'completed' ? 'Review generated simulation' : 'Open Cloth and deformation'}</a></div>` : ''}
    ${task.answer && task.action === 'prepare-marketing' && task.run_state === 'completed' ?
      `<a href="${projectPath(mission.project_id)}/marketing?source=${e(task.id)}#draft-copy">Use report as marketing draft</a>` : ''}
    ${task.launch_copy_id ? `<a href="${project}/marketing?revision=${e(edit.specialistWork.launch.revision.id)}#asset-${e(task.launch_copy_id)}">Review ${e(marketingChannels[edit.specialistWork.launch.channel])}</a>` : ''}
    ${edit?.specialistWork?.reference ? `<div class="review"><h4>Reviewed Library reference</h4>
      <a href="${assetPath(edit.specialistWork.reference.assetId)}#version-${e(edit.specialistWork.reference.id)}">${e(edit.specialistWork.reference.title)} · ${e(edit.specialistWork.reference.label)}</a>
      <p>SHA-256 <code class="preview-hash">${e(edit.specialistWork.reference.sha256)}</code></p></div>` : ''}
    ${edit?.specialistWork?.artReview ? `<details class="review"><summary>Source image review · ${e(edit.specialistWork.artReview.specialist)}</summary>
      <p class="prose">${e(edit.specialistWork.artReview.answer)}</p>
      <a href="${project}/missions/${e(edit.specialistWork.artReview.missionId)}#task-${e(edit.specialistWork.artReview.taskId)}">Open specialist review</a>
    </details>` : ''}
    ${edit?.specialistSkill ? `<details class="review"><summary>Assigned skill · ${e(edit.specialistSkill.id)} · v${e(edit.specialistSkill.version)}</summary>
      <p>SHA-256 <code class="preview-hash">${e(edit.specialistSkill.sha256)}</code></p></details>` : ''}
    ${edit?.specialistGuides?.length ? `<div class="review"><h4>Specialist guide versions</h4><ul>
      ${edit.specialistGuides.map(guide => `<li>
        <a href="${assetPath(guide.assetId)}#version-${e(guide.id)}">${e(guide.title)} · ${e(guide.label)}</a>
        <p>SHA-256 <code class="preview-hash">${e(guide.sha256)}</code></p></li>`).join('')}</ul></div>` : ''}
    ${task.handoff_version_id ? `<p><a href="${assetPath(task.handoff_asset_id)}#version-${e(task.handoff_version_id)}">Open saved Library handoff</a></p>`
      : canSaveDocuments && edit?.specialistWork && task.run_state === 'completed' && task.answer
      ? `<details class="review"><summary>Save handoff to Library</summary><form method="post" action="${path}/tasks/${e(task.id)}/library">
        ${documents.length ? `<label>Document<select name="assetId">${options(Object.fromEntries([['', 'New document'], ...documents.map(document => [document.id, document.title])]))}</select></label>` : ''}
        <label>New document title<input name="title" maxlength="120"></label>
        ${input('label', 'Version label', 80)}
        <button class="quiet">Save and pin version</button></form></details>` : ''}
    ${task.run_state === 'needs-evidence' ? `<form method="post" action="${path}/tasks/${e(task.id)}/handoff">
      ${area('report', 'Confirmed handoff report', 2800)}<button class="quiet">Record handoff evidence</button></form>` : ''}
    ${task.run_state === 'uncertain' ? `<form method="post" action="${path}/tasks/${e(task.id)}/close">
      <button class="quiet">Close after checking OpenBot</button></form>` : ''}
    ${mission.state === 'draft' && !mission.leadBrief && !mission.cameraCrew && !mission.filmPaths && !mission.weatherPass && !mission.promo && !mission.clueReview && !mission.editScan && !mission.transcription && !mission.canvasQuestion && !mission.teaserReview && !mission.invitationReview && !mission.copyReview && !mission.releaseCheckIn && !mission.releaseObservation && !mission.announcementReview && !mission.scorePlan && !mission.effectPlan && !mission.effectReview && !mission.engineStudy && !mission.researchTrial && !mission.controlTrial && !mission.cameraLesson && !mission.toolResearch && !mission.toolSearchPlan && !mission.slicePlan && !mission.comparisonCoach && !mission.soundReview && !mission.listeningReview && !mission.cueTrial && !mission.iconRequest && !mission.voiceAudition && !mission.shotStudy && !mission.radioFilm && !mission.radioTeam && !mission.casting && !mission.syncReview && !mission.characterScene && !mission.storyboardReview && !mission.planStage && !mission.animatic && !mission.storyboardBlenderShot && !mission.blenderFilm && !mission.artDecision && !mission.artInspection && !mission.narratedCut && !mission.playableTeaser && !mission.leadReview && !mission.consultation && !mission.council && !mission.draftReview && !mission.sourceReview && !mission.browserQa && !mission.godotWeb && !mission.godotPackage && !mission.editorCheck && !mission.testedEditorBuild && !mission.networkTestPipeline && !mission.desktopStartup && !mission.androidStartup && !mission.soundCue && !mission.musicCredits && !mission.tripoCredits && !mission.sorceressCredits && !mission.googleImageCredits && !mission.genieCredits && !mission.motionbricksTransition && !mission.nedoSimulation && !mission.higgsfieldShot && !mission.modelTrial && !mission.launch ? `<form method="post" action="${path}/tasks/${e(task.id)}/remove"><button class="quiet">Remove task</button></form>` : ''}
  </li>`;
}

function debriefEvidence(project, evidence) {
  const base = projectPath(project.id);
  const source = `${base}/missions/${e(evidence.missionId)}`;
  return `<p><a href="${source}">${e(evidence.title)}</a> · ${e(evidence.outcome)}</p>
    <p class="prose">${e(evidence.goal)}</p>
    ${evidence.question ? `<p class="prose"><strong>Debrief focus</strong><br>${e(evidence.question)}</p>` : ''}
    <ol class="index">${evidence.tasks.map(task => `<li>
      <a href="${source}#task-${e(task.taskId)}">${e(task.specialist)}</a> · ${e(task.action)} · ${e(task.state)}
      ${task.checks.length ? `<ul>${task.checks.map(check => `<li>${e(check.name)} · ${e(check.outcome)}</li>`).join('')}</ul>` : ''}
      ${task.report ? `<p class="prose">${e(task.report)}</p>` : ''}</li>`).join('')}</ol>
    ${evidence.revisions.length ? `<h3>Saved revisions</h3><ul class="index">${evidence.revisions.map(revision =>
      `<li><a href="${base}#revision-${e(revision.id)}">${e(revision.label)}</a> · ${e(revision.review)}</li>`).join('')}</ul>` : ''}`;
}

export function productionDebriefPage(project, { evidence, reviewKey }, scope) {
  const base = projectPath(project.id);
  const source = `${base}/missions/${e(evidence.missionId)}`;
  return layout('Production debrief', `<div class="hero"><a class="back" href="${source}">← Source mission</a><h1>Production debrief</h1></div>
    <div class="detail-grid studio-grid">
      <section class="panel"><h2>Recorded results</h2>${debriefEvidence(project, evidence)}</section>
      <section class="panel"><h2>Ask the studio leads</h2>
        ${canConveneLeads(scope, true) ? `<form method="post" action="${source}/debrief">
          <input type="hidden" name="scopeId" value="${e(scope.id)}">
          <input type="hidden" name="requestId" value="${randomUUID()}">
          <input type="hidden" name="reviewed" value="${e(reviewKey)}">
          ${area('question', 'Debrief focus', debriefQuestionLimit, defaultDebriefQuestion)}
          <button class="action">${scope.mode === 'yolo' ? 'Convene debrief' : 'Draft debrief'}</button>
        </form>` : `<p><a href="${base}/missions?agents=1#scope">Set roundtable permissions</a> to ask the leads.</p>`}
      </section>
    </div>`, 'studio');
}

export function candidateReviewPage(project, candidate) {
  const path = projectPath(project.id);
  const mission = `${path}/missions/${e(candidate.id)}`;
  const review = mission + '/release-candidate';
  const missing = candidate.artifacts.some(artifact => !artifact.revisions.length);
  const revisions = candidate.artifacts.flatMap(artifact => artifact.revisions);
  const primary = revisions.filter(revision => revision.primary);
  const additional = revisions.filter(revision => revision.additional);
  return layout('Release candidate review', `
    <div class="hero"><a class="back" href="${mission}">← Mission</a>
      <h1>Release candidate review</h1><p>${e(project.title)} · ${e(candidate.title)}</p></div>
    <section class="panel"><h2>Candidate builds</h2>
      <ul class="index">${candidate.artifacts.map(artifact => `<li><strong>${e(artifact.label)}</strong>
        ${artifact.revisions.length ? `<ul class="index">${artifact.revisions.map(revision => `<li>
          <a href="${path}#revision-${e(revision.id)}">${e(revision.label)}</a> ·
          ${e(revision.held ? 'On hold' : revision.decision === 'accepted' ? 'Accepted' : revision.decision === 'changes' ? 'Needs changes' : 'Awaiting review')}
          </li>`).join('')}</ul>` : '<p>Ready to attach</p>'}</li>`).join('')}</ul>
      ${missing ? `<form method="post" action="${review}">
        <button class="action">Prepare private revisions</button>
      </form>` : ''}
    </section>
    ${primary.length ? `<section class="panel"><h2>Discover listing</h2>
      <form method="get" action="${review}">
        <label>Main revision<select name="primary" required>
          <option value="">Choose a main revision</option>${options(Object.fromEntries(primary.map(revision => [revision.id, revision.label])))}
        </select></label>
        <input type="hidden" name="packageSelection" value="yes">
        ${additional.length ? `<fieldset class="scope-actions"><legend>Additional destinations</legend>
          ${additional.map(revision => `<label><input type="checkbox" name="package-${e(revision.id)}" value="yes">
            ${e(revision.additional)} · ${e(revision.label)}</label>`).join('')}
        </fieldset>` : '<p>Accept a revision with a supported download or storefront to add it here.</p>'}
        <button class="action">Preview candidate listing</button>
      </form>
    </section>` : ''}`, 'studio');
}

function prototypeHistory(project, repair, canContinue) {
  const base = projectPath(project.id);
  const { runs, best } = repair.progress;
  const name = run => run.attempt ? 'Repair ' + run.attempt : 'Starting version';
  const bestRun = runs.find(run => run.report?.id === best.id);
  const link = report => `${base}/workbench/${e(repair.findingId)}?repairFrom=${e(report.id)}#prototype-repair`;
  const stopped = repair.status && best.outcome !== 'passed';
  return `<section class="review repair-history" id="repairs">
    <h2>Repair history</h2>
    <div class="repair-overview">
      <p><strong>${name(bestRun)}</strong> ${best.outcome === 'passed' ? 'passed all ' + best.total + ' steps.' :
        'reached ' + best.passed + ' of ' + best.total + ' steps, the furthest in this mission.'}</p>
      ${stopped && canContinue ? `<a class="quiet" href="${link(best)}">Plan another repair from here</a>` : ''}
    </div>
    <ol>${runs.map(run => {
      const { report } = run;
      const parent = run.source && runs.find(row => row.report?.id === run.source);
      const play = report?.outcome === 'passed';
      const failed = report?.firstFailed;
      const revision = run.revisionId ?? report.revisionId;
      return `<li>
        <div class="repair-summary">
          <h3>${name(run)}</h3>
          ${parent ? `<span>${parent.attempt ? 'From ' + name(parent) : 'From the starting version'}</span>` : ''}
          ${report ? `<progress value="${report.passed}" max="${report.total}" aria-label="${name(run)} steps passed"></progress>
            <a href="${browserReportLink(base, revision, report.id)}">${report.passed}/${report.total} · ${e(report.outcome)}</a>` :
            '<span>Retest unverified</span>'}
        </div>
        <div class="repair-evidence">
          ${run.regressed ? '<strong>Lost progress</strong>' : ''}
          ${failed ? `<code>${e(browserQaStep(failed))}</code>` : ''}
          ${report?.observedText !== undefined ? `<span>Observed <code>${e(JSON.stringify(report.observedText))}</code></span>` : ''}
          ${report?.errors?.length ? `<span>${e(report.errors[0])}</span>` : ''}
          ${report?.layoutProblem ? `<span>${e(report.layoutProblem)}</span>` : ''}
          ${report?.image ? `<details><summary>Final frame</summary>
            <img alt="${name(run)} final frame" loading="lazy" src="${base}/workbench/browser-qa/${e(report.id)}/screenshot"></details>` : ''}
        </div>
        <div class="repair-links">
          ${report || run.saved ? `<a ${play ? 'class="action" ' : ''}href="${base}/canvas?revision=${e(revision)}">${play ? 'Play repaired version' : 'Play ' + name(run).toLowerCase()}</a>` : ''}
          ${run.saved ? `<a href="#task-${e(run.taskId)}">Inspect patch</a>` : ''}
          ${stopped && canContinue && report && run !== bestRun ? `<a href="${link(report)}">Plan repair from this version</a>` : ''}
        </div>
      </li>`;
    }).join('')}</ol>
    <p>Play each version before accepting it. The replay covers only the recorded checks.</p></section>`;
}

function checkedEventLink(project, task, revisionId) {
  if (task?.browser_qa_outcome !== 'passed' || !task.delivery_id) return '';
  const qa = JSON.parse(task.input).browserQa;
  if (!qa || (revisionId && qa.revisionId !== revisionId)) return '';
  if (qa.exitRepair) return `<a class="action" data-add-scene href="${project}/workbench/browser-qa/${e(qa.exitRepair)}/retest?preview=${e(task.delivery_id)}">Reuse scenes and retest</a>`;
  const step = qa.steps?.at(-1);
  return step?.operation === 'expect event' ?
    `<a class="action" data-add-scene href="${project}/revisions/${e(qa.revisionId)}/cinematics?eventReport=${e(task.delivery_id)}">Add a clip at ${e(step.value)}</a>` : '';
}

function previewProgressPanel(status, path, project, tasks) {
  const link = (name, text, id, href) => `<a class="${name === 'play' ? 'action' : 'quiet'}" data-${name}="${href}" ${id ? `href="${href}${e(id)}"` : 'hidden'}>${text}</a>`;
  return `<section class="preview-progress" data-monitor="${path}?previewProgress=1" aria-label="Preview progress">
    <strong role="status">${e(status.message)}</strong>
    <ol>${status.steps.map(step => `<li><span>${e(step.specialist)}</span><b data-state="${e(step.state)}">${e(step.state)}</b></li>`).join('')}</ol>
    <div class="row">
      ${status.revisionId && !status.live ? checkedEventLink(project, tasks.findLast(task => task.action === 'test'), status.revisionId) : ''}
      ${link('play', status.applied ? 'Play rebuilt project' : 'Play staged change', status.revisionId, project + '/canvas?revision=')}
      ${link('finding', 'Review failed check', status.findingId, project + '/workbench/')}
      ${status.live ? `<a class="quiet" href="${path}">Refresh task reports</a>` : ''}
    </div>
    ${status.live ? '<script type="module" src="/preview-progress.js"></script>' : ''}
  </section>`;
}

function teaserMissionSummary(base, mission) {
  const { revisionId, moment, a, b, snapshot } = mission.teaserReview;
  const path = momentPath(base, revisionId, moment) + '/compare/' + a + '/' + b + '?review=' + mission.id;
  return `<section class="panel">
    <h3>Private notes · starting with ${snapshot.startingCut.toUpperCase()}</h3>
    ${['a', 'b'].map(slot => {
      const note = snapshot[slot];
      return `<p class="prose">${slot.toUpperCase()} · ${note.markMs / 1000} s · ${note.muted ? 'Muted' : 'Sound on'} · “${e(note.observation)}”</p>`;
    }).join('')}
    <a class="action" href="${path}">Review both teasers and the team’s advice</a>
  </section>`;
}

function trialOffer(index, mission, scope, offer) {
  if (!offer) return '';
  const history = offer.history.length ? `<h3>Saved trials</h3><ul class="index">${offer.history.map(t =>
    `<li><a href="${index}/${e(t.id)}#evidence">${e(t.title)}</a></li>`).join('')}</ul>` : '';
  if (!offer.actions) return history;
  if (!offer.available) return history + `<p>To try this, use the original ${e(offer.platform)} workspace and allow
    ${offer.frame !== undefined ? 'Render' : 'Test'} for the ${e(offer.worker)}.</p><a href="${index}?agents=1#scope">Review mission scope</a>`;
  const automatic = scope.mode === 'yolo';
  const camera = offer.frame !== undefined;
  return `<div class="trial-offer"><h3>${camera ? 'Try another lens' : 'Does it repeat?'}</h3>
    <p>${camera ? 'Keep the camera path and timing. A shorter focal length shows more of the surroundings. A longer one fills the frame with the subject.' :
      'Run the recorded test three times on fresh copies. A repeatable reading can still miss what the player experiences.'}</p>
    <form action="${index}/${e(mission.id)}/trial" method="post">
      <input type="hidden" name="requestId" value="${randomUUID()}"><input type="hidden" name="scopeId" value="${e(scope.id)}">
      <input type="hidden" name="key" value="${e(offer.key)}">
      ${camera ? `<label>Focal length at frame ${e(offer.frame)} · originally ${offer.focusMm.toFixed(2)} mm
        <select name="action">${offer.actions.map(action => `<option value="${action}">${action === 'wider' ? 'Wider' : 'Tighter'} ·
          ${(offer.focusMm * (action === 'wider' ? .85 : 1.15)).toFixed(2)} mm${offer.recommended === action ? ' · Crew pick' : ''}</option>`).join('')}</select></label>` :
        '<input type="hidden" name="action" value="repeat">'}
      <button class="action">${camera ? automatic ? 'Render a lens trial now' : 'Draft lens trial' :
        automatic ? 'Run three checks now' : 'Draft three checks'}</button>
    </form></div>${history}`;
}

function repeatedOrder(readings = []) {
  const grouped = readingGroups(readings).flatMap(group => [group.baseline, ...group.variants]);
  const names = new Set(grouped.map(item => item.name));
  return [...grouped, ...readings.filter(m => !names.has(m.name))];
}

function repeatedReadings(original, attempts) {
  const cells = fn => attempts.map((item, i) => `<td data-start="${i + 1}">${e(fn(item))}</td>`).join('');
  const reading = (run, metric) => run?.metrics?.find(m => m.name === metric.name && m.unit === metric.unit)?.value;
  const report = run => run?.failed === undefined ? run?.outcome : run.failed + ' failed';
  const complete = attempts.length === 3 && attempts.every(a => a.run);
  const matched = complete && attempts.every(({ run }) => run.outcome === original.outcome &&
    run.fixedFps === original.fixedFps && run.passed === original.passed && run.failed === original.failed &&
    original.metrics?.every(m => reading(run, m) === m.value) !== false);
  return `<table class="repeat-table">
    <caption>${e(original.engine)} ${e(original.version)} · ${e(original.platform)}${original.fixedFps ?
      ' · simulated at ' + e(original.fixedFps) + ' fps' : ''}</caption>
    <thead><tr><th scope="col">Reading</th><th scope="col">Original</th>${attempts.map((_, i) =>
      `<th scope="col">Run ${i + 1}</th>`).join('')}</tr></thead>
    <tbody><tr><th scope="row">Test</th><td>${e(report(original))}</td>${cells(a => report(a.run) ?? a.state)}</tr>
      ${repeatedOrder(original.metrics).map(m => `<tr><th scope="row">${e(readingName(m.name))}
        ${m.unit === 'count' ? '' : '(' + e(m.unit) + ')'}</th><td>${e(m.value)}</td>
        ${cells(a => reading(a.run, m) ?? (a.run ? 'Missing' : '—'))}</tr>`).join('')}</tbody></table>
    ${complete ? `<p><strong>${matched ? 'All three starts matched the original readings.' :
      'The three starts did not all match the original readings.'}</strong>
      ${original.failed ? 'Check the failing cases in the editor reports.' :
        'Try the same moment in play. What did the test miss?'}</p>` :
      '<p>Each column fills in as its test finishes. A missing measurement is never counted as zero.</p>'}`;
}

function trialComparison(project, mission, scope, script) {
  const base = projectPath(project.id);
  const path = base + '/missions/' + mission.id;
  const { trial, discussions } = mission.research;
  const { original, attempts, reviewId, question, action, frame, focusMm } = trial;
  const latest = attempts.at(-1)?.run;
  const camera = action !== 'repeat';
  const title = action === 'wider' ? 'Wider' : 'Tighter';
  return `<section class="review engine-study" id="evidence">
    <a href="${base}/missions/${e(reviewId)}#evidence">Back to the crew</a>
    <h2>${camera ? 'Compare the framing' : 'Three fresh starts'}</h2>
    <p class="prose">${e(question)}</p>
    ${camera ? `${frameReview(base, original, trial, latest)}${script}
      <p>Frame ${frame} · ${focusMm.toFixed(2)} mm ${latest ? `→ ${(focusMm * (action === 'wider' ? .85 : 1.15)).toFixed(2)} mm` : '· Original'}
      <br>${latest ? 'Switch at the same frame. Where does your eye land first?' : title + ' lens pending. The original stays available.'}</p>
      ${latest ? `<a href="${base}/content/shots#render-${e(latest.id)}">Open trial render</a>` : ''}` :
      repeatedReadings(original, attempts)}
    <details><summary>Run details</summary>
      <a href="${base}/missions/${e(original.missionId)}#evidence">Original · ${e(original.id.slice(0, 8))}</a>
      ${attempts.map((a, i) => a.run ? `<p>Run ${i + 1} · ${e(a.run.id.slice(0, 8))} · ${e(runLabel(a.run))}</p>` : '').join('')}
    </details>
    ${discussions.map(d => `<p><a href="${base}/missions/${e(d.id)}#evidence">Crew follow-up · ${e(d.state)}</a></p>`).join('')}
    ${mission.complete && latest && canConsultSpecialists(scope) ? `<form action="${path}/evidence" method="post">
      <input type="hidden" name="requestId" value="${randomUUID()}"><input type="hidden" name="scopeId" value="${e(scope.id)}">
      <input type="hidden" name="run" value="${e(latest.key)}"><input type="hidden" name="before" value="${e(original.key)}">
      <input type="hidden" name="frame" value="${e(frame)}"><input type="hidden" name="problem" value="${e(question)}">
      ${area('observation', camera ? 'Which framing works better, and why?' : 'What happened when you played it?', 500)}
      <p class="muted">The crew gets your note and the recorded results. Leave out private paths and logs.</p>
      <button class="action">${scope.mode === 'yolo' ? 'Ask the crew now' : 'Draft crew follow-up'}</button>
    </form>` : ''}
  </section>`;
}

function frameReview(base, run, review, alternate) {
  if (run.kind !== 'Camera render') return review ? '' : '<input type="hidden" name="frame" value="">';
  return `<div data-shot-frames data-start="${e(run.start)}" data-end="${e(run.end)}" data-rate="${e(run.fps)}">
    ${alternate ? `<div role="group" aria-label="Camera framing" class="lens-pair" hidden>
      <button type="button" class="quiet" data-lens="${base}/content/renders/${e(run.id)}/preview" aria-pressed="true">Original</button>
      <button type="button" class="quiet" data-lens="${base}/content/renders/${e(alternate.id)}/preview" aria-pressed="false">
        ${review.action === 'wider' ? 'Wider' : 'Tighter'} lens</button>
    </div>` : ''}
    <video class="review-video" controls playsinline preload="${review ? 'metadata' : 'none'}"
      aria-label="Rendered frames ${e(run.start)} to ${e(run.end)}" src="${base}/content/renders/${e(run.id)}/preview"></video>
    <div data-frame-controls hidden>
      <button type="button" class="quiet" data-play hidden>Play shot</button>
      <button type="button" class="quiet" data-previous aria-label="Previous frame">−1</button>
      <output></output>
      <button type="button" class="quiet" data-next aria-label="Next frame">+1</button>
      ${review ? review.frame === undefined ? '' :
        `<button type="button" class="quiet" data-revisit="${e(review.frame)}">Go to frame ${e(review.frame)}</button>`
        : '<button type="button" class="quiet" data-mark>Mark frame</button>'}
    </div>
    ${review ? '' : `<label>Frame for the team <span class="muted">optional</span>
      <input type="number" name="frame" step="1" min="${e(run.start)}" max="${e(run.end)}" placeholder="${e(run.start)}–${e(run.end)}"></label>`}
  </div>`;
}

function comparisonTable(groups, pair, lead) {
  const cell = item => {
    const delta = item.difference;
    const change = delta === undefined ? '' : delta ? (delta > 0 ? '+' : '') + e(delta) : 'same';
    return `<td>${e(item.value)}${change ? ' <small>' + change + '</small>' : ''}</td>`;
  };
  const findings = pair.findings.filter(note => typeof lead !== 'string' || !lead.includes(note));
  return findings.map(note => `<p class="control-finding">${e(note)}</p>`).join('') + `<table class="paired-readings">
    <caption>Change from control</caption>
    <thead><tr><th scope="col">Condition</th>${groups.map(g =>
      `<th scope="col">${e(readingName(g.metric))}<small>${e(g.baseline.unit)}</small></th>`).join('')}</tr></thead>
    <tbody>${pair.rows.map(row => `<tr><th scope="row">${e(readingName(row[0].variant))}</th>${row.map(cell).join('')}</tr>`).join('')}</tbody>
  </table>`;
}

function testReadings(run, lead) {
  if (!run.metrics?.length) return '';
  const grouped = new Set();
  const groups = readingGroups(run.metrics);
  const pair = pairedReadings(groups);
  if (pair) for (const reading of pair.rows.flat()) grouped.add(reading.name);
  const series = pair ? [] : groups.map(({ metric, baseline, variants }) => {
    grouped.add(baseline.name);
    const rows = variants.map(item => {
      grouped.add(item.name);
      const delta = item.difference;
      return `<div><dt>${e(readingName(item.variant))}</dt><dd>${e(item.value)}
        <small>${delta ? (delta > 0 ? '+' : '') + e(delta) : 'same'}</small></dd></div>`;
    });
    return `<section class="comparison-readings"><h4>${e(readingName(metric))} · ${e(baseline.unit)}</h4>
      <dl class="test-readings"><div><dt>Control</dt><dd>${e(baseline.value)}</dd></div>${rows.join('')}</dl></section>`;
  });
  const other = run.metrics.filter(item => !grouped.has(item.name));
  return (pair ? comparisonTable(groups, pair, lead) : series.length ? `<p class="muted">Each change is measured against the control in this run. Decide what a better result means for this test.</p>
    <div class="reading-grid">${series.join('')}</div>` : '') +
    (other.length ? `<ul>${other.map(m => `<li>${e(readingName(m.name))} · ${e(m.value)} ${e(m.unit)}</li>`).join('')}</ul>` : '');
}

function deliveryPanel(index, mission, scope) {
  const { delivery, observation } = mission.research;
  if (observation) {
    const { sourceId, account, check, product, exercise } = observation;
    const study = mission.engineStudy;
    return `<section id="evidence" class="review engine-study trial-notes">
      <h2>Your comparison · ${e(product)}</h2>
      <p>${e(study.engine)} ${e(study.version)} · ${e(study.target)} · ${e(observationRoutes[account.route])}</p>
      ${mission.complete ? `<div class="trial-next"><h3>Project Lead</h3>
        <p>${e(mission.tasks.at(-1).answer)}</p></div>` : ''}
      <p>${e(check)}</p>
      <dl><dt>Original</dt><dd>${e(account.original)}</dd>
        <dt>Trial</dt><dd>${e(account.trial)}</dd>
        <dt>Your assessment</dt><dd>${e(trialImpressions[account.impression])}</dd>
        <dt>${e(exercise.regression)}</dt><dd>${e(otherChecks[account.control])}${account.second?`<br>${e(account.second)}`:''}</dd></dl>
      <p class="muted">These are your observations. The team has no independent playback or device result.</p>
      <a href="${index}/${e(sourceId)}#target-report">Return to the test and compare again</a>
    </section>`;
  }
  if (!delivery) return '';
  const { stamp, exercise, product, history, study } = delivery;
  const items = labels => Object.entries(labels).map(([key,label]) => `<option value="${e(key)}">${e(label)}</option>`).join('');
  const people = [findSpecialist(study.delivery ?? study.roleId).name,
    ...(study.delivery ? [findSpecialist(study.roleId).name] : [])];
  return `<section class="review engine-study" id="target-report">
    <h2>Compare a trial · ${e(product)}</h2>
    <p>${e(exercise.step)} ${e(exercise.watch)}</p>
    <p>Keep a copy of your original settings. Put them back after the test.</p>
    ${history.length ? `<h3>Your recent comparisons</h3><ul class="index">${history.map(entry =>
      `<li><a href="${index}/${e(entry.id)}#evidence">${e(trialImpressions[entry.impression])} · ${e(observationRoutes[entry.route])}</a>
          <small>${e(entry.state)} · ${e(entry.trial.length > 100 ? entry.trial.slice(0,99)+'…' : entry.trial)}</small></li>`).join('')}</ul>` : ''}
    ${canConsultSpecialists(scope) ? `<details><summary>Tell the team what happened</summary>
      <p>The ${e(people.join(' and '))} will review your comparison. QA reads it separately. The Project Lead picks one next check.</p>
      <p class="muted">The local team sees your question, setup and observations. Leave out private logs and partner details.</p>
      <form action="${index}/${mission.id}/delivery-report" method="post">
        <input type="hidden" name="scopeId" value="${e(scope.id)}"><input type="hidden" name="requestId" value="${randomUUID()}">
        <input type="hidden" name="stamp" value="${e(stamp)}">
        <label>Where did you try it?<select required name="route"><option value="">Choose a setting</option>${items(observationRoutes)}</select></label>
        <label>What happened in the original?<textarea rows="2" name="original" required maxlength="320"></textarea></label>
        <label>What changed in the trial?<textarea rows="2" name="trial" required maxlength="320"></textarea></label>
        <label>How did it compare?<select required name="impression"><option value="">Choose your impression</option>${items(trialImpressions)}</select></label>
        <label>${e(exercise.regression)}<select name="control">${items(otherChecks)}</select></label>
        <label>Notes on the second check (optional)<textarea rows="2" name="second" maxlength="220"></textarea></label>
        <button>${scope.mode === 'yolo' ? 'Ask about this comparison now' : 'Draft comparison review'}</button>
      </form>
    </details>` : `<a href="${index}?agents=1#scope">Enable local specialist planning</a>`}
  </section>`;
}

function researchResults(project, mission, scope) {
  if (!mission.research) return '';
  const base = projectPath(project.id);
  const index = base + '/missions';
  const study = mission.engineStudy;
  const field = deliveryPanel(index, mission, scope);
  if (mission.research.observation) return field;
  const { records, review, discussions, trial } = mission.research;
  const script = (trial ? [trial.original] : review ? [review.run] : records).some(r => r.kind === 'Camera render')
    ? '<script type="module" src="/research-frames.js"></script>' : '';
  if (trial) return trialComparison(project, mission, scope, script);
  const label = run => e(run.engine + ' ' + run.version + ' · ' + run.platform);
  const watch = (run, title = 'Watch render') => run.kind === 'Camera render'
    ? `<a href="${base}/content/shots#render-${e(run.id)}">${title}</a>` : '';
  const link = run => `<a href="${index}/${e(run.missionId)}">Run ${e(run.id.slice(0, 8))}</a>
    · ${utcTime(new Date(run.created).toISOString())}`;
  const readings = (run, lead) => (run.fixedFps ? '<p class="muted">Check playback speed separately.</p>' : '') + testReadings(run, lead);
  const detail = run => `<p><strong>${e(runLabel(run))}</strong><br>${label(run)}<br>${link(run)}</p>${readings(run)}`;
  if (review) {
    const { before, run, observation, sourceId } = review;
    const change = changes(before, run);
    const lead = mission.complete && mission.tasks.at(-1).answer;
    const facts = change && Object.entries({ Source: change.source, Output: change.output, 'Test set': change.tests, Version: change.version })
      .filter(([, value]) => value !== 'unknown').map(([key, value]) => key + ' · ' + value).join(' / ');
    return `<section class="review engine-study" id="evidence"><h2>What the team can verify</h2>
      <p>${e(runLabel(run))}</p>
      ${review.trial?.repeats ? repeatedReadings(before, review.trial.repeats.map(run => ({ run }))) :
        change?.metrics ? `<dl class="test-readings">${change.metrics.map(m =>
        `<div><dt>${e(readingName(m.name))}</dt><dd>${m.earlier} → ${m.now}${m.unit === 'count' ? '' : ' ' + e(m.unit)}</dd></div>`).join('')}</dl>` : readings(run, lead)}
      ${review.trial?.lens ? frameReview(base, before, { ...review, action: review.trial.lens.percent < 100 ? 'wider' : 'tighter' }, run)
        : frameReview(base, run, review)}${script}
      ${watch(run)} ${before ? watch(before, 'Watch earlier render') : ''}
      <p class="prose"><strong>You${review.frame !== undefined ? ' · Frame ' + e(review.frame) : ''}</strong> · ${e(observation)}</p>
      ${lead ? `<div class="research-lead"><strong>Project Lead</strong><p class="prose">${e(lead)}</p></div>` :
        '<p class="muted">The team gets measurements and your note. Judge the picture, sound and feel yourself.</p>'}
      ${trialOffer(index, mission, scope, mission.research.offer)}
      <details><summary>${before ? 'Compare run details' : 'Run details'}</summary>
        ${before ? `<h3>Earlier</h3>${detail(before)}<h3>Now</h3>` : ''}${detail(run)}
        ${before ? `<p>${e(facts)}</p><p class="muted">A changed reading alone does not establish what caused it.</p>` : ''}
      </details>
      <a href="${index}/${e(sourceId)}#evidence">Back to ${sourceId === run.missionId ? 'the original run' : 'the investigation'}</a></section>`;
  }
  const target = study && deliveryReference(findSpecialist(study.roleId));
  if (target) return `<section id="evidence" class="review engine-study">
    <h2>Try it on the target</h2><p>${e(study.engine)} · ${e(study.version)} · ${e(study.target)}</p>
    <p>The team worked from your notes. This study did not run a build, play a video or verify delivery.</p>
    <p>Use an unchanged copy first. Repeat the same steps after the proposed change, then undo it. Record what you observed.</p>
    <a href="${base}/team/${study.roleId}">Discuss the result with the ${e(findSpecialist(study.roleId).name)}</a></section>${field}`;
  const repeat = mission.research.repeat && repeatPanel(index, mission.id, scope, mission.research.repeat);
  if (repeat && !records.length && !discussions.length) return repeat;
  const destination = study?.engine === 'Blender' ? base + '/content/' +
    (study.roleId === 'blender-build-specialist' ? 'models' : 'shots') : index;
  return `${field}${repeat ?? ''}<section class="review engine-study" id="evidence"><h2>${study ? 'Check the proposal against a run' : 'Ask the team about a result'}</h2>
    ${discussions.length ? `<ul class="index">${discussions.map(d => `<li><a href="${index}/${e(d.id)}">${e(d.goal)}</a>
      · Run ${e(d.run.slice(0, 8))} · ${e(d.state)}</li>`).join('')}</ul>` : ''}
    ${!records.length ? `<p>No recent result matches this version and platform. Run a configured check or render, then return here.</p>
      <a href="${destination}">${study.engine === 'Blender' ? 'Open Blender work' : 'Open project missions'}</a>` : ''}
    ${script}${records.map((run, i) => {
      const older = records.slice(i + 1).filter(r => r.kind === run.kind && r.roleId === run.roleId &&
        r.engine === run.engine && r.platform === run.platform && r.version === run.version && r.fixedFps === run.fixedFps &&
        r.editorChannel === run.editorChannel && r.created < run.created);
      return `<details ${(study || mission.cameraLesson) && !i ? 'open' : ''}>
        <summary>${e(runLabel(run))} · ${e(run.id.slice(0, 8))}</summary>
        <p>${label(run)}<br>${link(run)} ${watch(run)}</p>${readings(run)}
        <p>The ${e(findSpecialist(run.roleId).name)} and QA lead work independently. The Project Lead reads both replies and recommends a reversible next step.</p>
        ${canConsultSpecialists(scope) ? `<form action="${index}/${mission.id}/evidence" method="post">
          <input type="hidden" name="requestId" value="${randomUUID()}"><input type="hidden" name="scopeId" value="${scope.id}">
          <input type="hidden" name="run" value="${e(run.key)}">
          ${mission.cameraLesson ? '<p>Step to frame 4 and mark it. Look at the right edge of the clock. What gets cut off?</p>' : ''}
          ${frameReview(base, run)}
          ${older.length ? `<label>Earlier run to compare<select name="before"><option value="">Use this run alone</option>
            ${older.map(r => `<option value="${e(r.key)}">${e(r.id.slice(0, 8))} · ${e(runLabel(r))} · ${e(formatUtc.format(new Date(r.created)))} UTC</option>`).join('')}</select></label>` : '<input type="hidden" name="before" value="">'}
          ${study ? '<input type="hidden" name="problem" value="">' : area('problem', 'What would you like to find out?', 600, mission.cameraLesson ? mission.goal : '')}
          ${area('observation', 'What did you notice?', 500)}
          <p class="muted">The team uses the recorded measurements and your note. Leave out private paths, logs and credentials.</p>
          <button class="action">${scope.mode === 'yolo' ? 'Ask the team now' : 'Draft result review'}</button>
        </form>` : `<a href="${index}?agents=1#scope">Allow Plan for local specialist conversations</a>`}
      </details>`;
    }).join('')}</section>`;
}

export function clarificationPage(mission,team,back,scope,configured) {
  const { post, posts, watchPlay } = team;
  const excerpt = post.answer.length > specialistMessageLimit;
  return layout('Clarify with this crew', `
    <article class="clarify-crew">
      <a class="back" href="${e(back)}">← Back to ${e(post.author)}</a>
      <h1>Clarify with this crew</h1>
      <p>Which part of the reply would you change? Name the action you mean and what should stay the same.</p>
      <section aria-labelledby="prior-reply">
        <h2 id="prior-reply">${e(post.author)} · Earlier reply${excerpt ? ' · Excerpt' : ''}</h2>
        <p class="prose">${e(post.answer.slice(0,specialistMessageLimit))}</p>
        ${excerpt ? `<a href="${e(back)}">Read the full reply</a>` : ''}
      </section>
      ${configured && canConsultSpecialists(scope) ? `<form method="post">
        <input type="hidden" name="stamp" value="${team.stamp}">
        <input type="hidden" name="scopeId" value="${e(scope.id)}">
        <input type="hidden" name="requestId" value="${randomUUID()}">
        <label>Revised brief<textarea maxlength="${specialistMessageLimit}" rows="5" name="question" required>${e(mission.goal)}</textarea></label>
        <details><summary>Example of a clearer direction</summary>
          <p>“Turn” means look behind me. Leave the radio on. If I keep looking ahead, which clue should I miss?</p>
        </details>
        ${watchPlay ? `<p class="prose"><strong>Same cues</strong><br>Film · ${e(watchPlay.film)}<br>Play · ${e(watchPlay.play)}</p>` : ''}
        ${mission.canvasReference ? `<p>Same revision · ${e(mission.canvasReference.label)}</p>` : ''}
        <p><strong>Same team</strong><br>${posts.map(item=>e(item.author)).join(' → ')}</p>
        <p>The lead will reassign the work using your new brief. Everyone gets the earlier question and the reply above for context. Your original discussion stays intact.</p>
        <button class="action">${scope.mode==='yolo' ? 'Ask crew now · Scoped YOLO' : 'Draft for approval'}</button>
      </form>` : '<p>Enable local specialist conversations and Plan in Missions to use this crew.</p>'}
    </article>`,'studio');
}

function clarificationReport(mission,index) {
  const { source } = mission.canvasQuestion;
  const next = mission.tasks.find(t => t.input && JSON.parse(t.input).specialistWork?.roleId === source.roleId);
  const reply = next?.run_state === 'completed' && next.answer;
  const first = source.body.split('\n');
  const second = reply ? reply.split('\n') : [];
  const same = !source.excerpt && first.length===second.length ? first.map((line,i)=>line===second[i]) : [];
  const all = same.length && same.every(Boolean);
  const shared = first.filter((_,i)=>same[i]).join('\n');
  const changes = lines=>e(lines.filter((_,i)=>!same[i]).join('\n'));
  return `<section class="crew-change" aria-labelledby="clarify-title">
    <h2 id="clarify-title">${e(source.author)} · Compare replies</h2>
    <details><summary>Earlier brief</summary><p class="prose">${e(source.previousQuestion)}</p></details>
    ${all ? `<h3>Same reply to both briefs</h3><p class="prose">${e(shared)}</p>` :
      `<div class="crew-pair">
        <div><h3>Earlier reply${source.excerpt ? ' · Excerpt' : ''}</h3><p class="prose">${changes(first)}</p></div>
        <div><h3>New reply</h3>${reply ?
          `<p class="prose">${changes(second)}</p>` : '<p>No new reply yet.</p>'}</div>
      </div>
      ${shared ? `<details><summary>Unchanged lines</summary><p class="prose">${e(shared)}</p></details>` : ''}`}
    <div class="row">
      <a href="${index}/${e(source.missionId)}#task-${e(source.postId)}">Original handoff</a>
      ${next ? `<a href="#task-${e(next.id)}">Go to ${e(next.specialist)}</a>` : ''}
    </div>
    ${mission.canvasReference ? `<p>Same revision · ${e(mission.canvasReference.label)}${mission.canvasReference.view ?
        ` · <a href="${projectPath(mission.project_id)}/canvas?question=${e(mission.id)}">Reopen on Canvas</a>` : ''}</p>` : ''}
  </section>`;
}

function heldNominations(tasks,base) {
  const held=tasks.filter(task=>task.held_nominee&&findSpecialist(task.held_nominee));
  if(!held.length)return '';
  return `<details class="panel held-nominations" data-held-nominations>
    <summary>Suggested specialists to set up · ${held.length}</summary>
    <p>These specialists needed an available model when this review was drafted. Their leads’ suggestions are saved. Choose a model and invite them to a new question when you’re ready.</p>
    <ul>${held.map(task=>{
      const role=findSpecialist(task.held_nominee);
      return `<li><a href="${base}/team/${e(role.id)}">${e(role.name)} ↗</a> · Suggested by <a href="#task-${e(task.id)}">${e(task.specialist)}</a></li>`;
    }).join('')}</ul>
    <a class="quiet" href="${base}/canvas">Ask the team on Canvas</a>
  </details>`;
}

function audienceReview(tasks) {
  const replies=tasks.filter(task=>task.focused_advice).map(task=>({task,...JSON.parse(task.focused_advice)}));
  const question=replies.find(item=>item.ask);
  const offers=replies.filter(item=>item.approach==='offer');
  const waiting=replies.filter(item=>item.approach==='wait');
  if(!replies.length)return '';
  const member=({task})=>`<a href="#task-${e(task.id)}">${e(task.specialist)}</a>`;
  return `<section data-audience-check>
    ${question?`<h2>Ask before you explain</h2>
      <p>Use the same question after each version.</p>
      <blockquote class="prose">${e(question.ask)}</blockquote>
      <a class="quiet" download="audience-question.txt" href="data:text/plain;charset=utf-8,${e(encodeURIComponent(question.ask.toWellFormed()))}">Save just the question</a>
      <details><summary>What QA would listen for</summary>
        <p class="prose">${e(question.listenFor)}</p><p>A prediction from ${member(question)}. Record the viewer’s own words separately.</p>
      </details>`:''}
    ${offers.length||waiting.length?`<details data-department-advice>
      <summary>Proposed tests · ${offers.length} <span>Can wait · ${waiting.length}</span></summary>
      <p>Check each idea against what must stay true. These are suggestions from the team.</p>
      ${offers.length?`<ul>${offers.map(item=>`<li>${member(item)}<p>${e(item.proposal)}</p><p>Check · ${e(item.check)}</p></li>`).join('')}</ul>`:''}
      ${waiting.length?`<h3>Can wait</h3><ul>${waiting.map(item=>`<li>${member(item)}<p>${e(item.proposal)}</p><p>Possible check · ${e(item.check)}</p></li>`).join('')}</ul>`:''}
    </details>`:''}
  </section>`;
}

export function missionPage(project, mission, scope, groups, { experiment, canContinueRepair = false, canSaveDocuments = false, documents = [], references = [], previewTools, canRetestProposal = false, canRetestMappedGodot = false, canRetestGodotRepair = false,
  godotDesktopRepairPlatform, canRepairAndroid, editorRepairEngines = [], testedBuildEngines = [], scene } = {}) {
  const index = `${projectPath(project.id)}/missions`;
  const path = `${index}/${e(mission.id)}`;
  const source = mission.canvasReplyPlan?.source;
  const firstCopy = mission.launch && mission.tasks.find(task => task.launch_copy_id)?.launch_copy_id;
  const comparison = mission.canvasQuestion?.source.comparisonId ? mission.canvasQuestion.source : source?.comparisonId ? source : null;
  const replay = mission.canvasQuestion?.source?.experimentNoteId && comparison;
  const editBrief = mission.directionBuild && mission.sourceReview;
  const cinematic = mission.canvasQuestion?.source.transition ? mission.canvasQuestion.source : source?.transition ? source : null;
  const viewer = mission.canvasQuestion?.source.screeningId && mission.canvasQuestion.source;
  const impressions = mission.canvasQuestion?.source.impressionId && mission.canvasQuestion.source;
  const cuePlan = mission.canvasQuestion?.source.transition && mission.tasks.find(task => task.lead_proposal);
  const reportSource = mission.canvasQuestion?.source.repeatFindingId ? mission.canvasQuestion.source : source?.repeatFindingId ? source : null;
  const reports = comparison?.reports ?? mission.comparisonCoach?.reports;
  const productionKind = mission.proposal && mission.canvasReplyPlan?.productionKind;
  const firstMove = mission.prototype?.firstMove;
  const previousTest = mission.prototype?.previousTest;
  const trialId = mission.teamReplay?.checkId ?? mission.canvasQuestion?.source?.checkMissionId ?? source?.checkMissionId ??
    (mission.proposal && source?.repeatFindingId && mission.id);
  const recheck = source?.experimentNoteId && mission.proposal?.option_index === 0
    ? mission.proposal.mission_id : comparison?.recheckMissionId;
  const reviewedRevision = mission.council?.revision_id ?? mission.proposal?.revision_id;
  const evidence = mission.council && JSON.parse(mission.tasks[0].input).council.packet;
  const reviewFocus = mission.tasks[0]?.input && JSON.parse(mission.tasks[0].input)?.leadReview?.reviewFocus;
  const retests = mission.retestOutcomes;
  const editorRetests = mission.editorRetestOutcomes;
  const candidateChecks = mission.networkMatrix?.startupMarker && mission.tasks.filter(task => JSON.parse(task.input)?.desktopStartup);
  const candidateStartup = candidateChecks && candidateChecks.filter(task => task.desktop_startup).map(task => JSON.parse(task.desktop_startup).outcome);
  const repair = mission.prototypeRepair || mission.browserRepair || mission.desktopRepair || mission.androidRepair || mission.editorRepair;
  const heldByRoundtable = mission.roundtable?.state === 'paused';
  const paused = mission.state === 'paused';
  const councilScopeChanged = mission.automaticCouncilScopeId && mission.automaticCouncilScopeId !== scope?.id;
  const toolPlanScopeChanged = mission.automaticToolSearchScopeId && mission.automaticToolSearchScopeId !== scope?.id;
  const canControlRoundtable = mission.isProductionRoundtable && mission.state !== 'draft' && (!mission.stale || mission.complete);
  const previousCrew = mission.canvasQuestion?.delegate === 'custom' && mission.complete && finishedCrew(mission);
  return layout(mission.title, `
    <div class="hero${mission.production ? ' production-mission' : ''}"><a class="back" href="${index}">← Missions</a>
      ${scene?`<a class="back" href="${projectPath(project.id)}/story-lab/${e(scene.id)}?discussion=mission.${e(mission.id)}#scene-notes">Scene notes · Take ${scene.version}</a>`:''}
      ${mission.projectTeam ? `<a class="back" href="${projectPath(project.id)}?team=${e(mission.projectTeam)}#project-team">Return to the team discussion</a>` : ''}
      ${mission.fromIdea ? `<a class="back" href="${projectPath(project.id)}/idea${mission.ideaView ? '?view=' + mission.ideaView : ''}">Back to your idea</a>` : ''}
      <h1>${e(mission.title)}</h1>
      ${reviewFocus?`<div class="mission-focus"><section data-review-focus><h2>Audience experience</h2><p class="prose">${e(reviewFocus.goal)}</p>
        ${reviewFocus.guard?`<p class="prose"><strong>Keep</strong> · ${e(reviewFocus.guard)}</p>`:''}
        ${reviewFocus.departments?`<details><summary>Review team · ${mission.tasks.length}</summary>
          <ol>${mission.tasks.map(task=>`<li><a href="#task-${e(task.id)}">${e(task.specialist)}</a></li>`).join('')}</ol></details>`:''}
        <details><summary>Shared context</summary><p>${reviewFocus.history==='earlier'?'Includes up to three earlier briefs.':'Earlier briefs excluded.'} Project context, design, recent decisions and any linked version details and browser checks can still inform this review.</p></details></section>${audienceReview(mission.tasks)}</div>`:''}
      ${heldNominations(mission.tasks,projectPath(project.id))}
      ${mission.meetingRoom?`<a class="action" data-meeting-room href="${projectPath(project.id)}/workspace/${e(mission.meetingRoom)}?room=${e(mission.id)}">Open Studio conversation →</a>`:''}
      ${mission.draftReview?missionCritique(mission.draftReview,projectPath(project.id),e):''}
      <a href="${path}/responsibility">Crew responsibility</a>
      ${replay ? replayDecision(projectPath(project.id), { ...mission, source: comparison }, false)
        : editBrief ? (mission.goal === mission.directionBuild.direction ? '' :
          `<p><strong>Brief for the source team</strong></p><p class="prose">${e(mission.goal)}</p>`)
        : `<p class="prose">${e(mission.goal)}</p>`}
      ${retryCrewPanel(projectPath(project.id),mission.id,mission.crewRetry,e)}
      ${catchUpPanel(projectPath(project.id),mission.id,mission.catchUp,e)}
      ${mission.canvasQuestion?.source.comparisonId && !comparison.recheckMissionId ? `<p><a href="${discussionUrl(projectPath(project.id), comparison.comparisonId, comparison.canvasReference.revisionId, mission.id)}">Continue the discussion on Canvas</a></p>` : ''}
      ${mission.directions ?? ''}
      ${impressions ? `<p class="prose">${e(impressions.body)}</p>
        <p><a href="${projectPath(project.id)}/comparisons/${e(impressions.impressionComparison)}/impressions?review=${e(impressions.impressionId)}">Return to first impressions</a></p>` : ''}
      ${viewer ? `<p class="prose">${e(viewer.body)}</p>
        <p><a href="${projectPath(project.id)}/revisions/${e(viewer.canvasReference.revisionId)}/first-screening?response=${e(viewer.screeningId)}">Return to the viewer’s mark</a></p>` : ''}
      ${mission.canvasQuestion?.cueEdit ? `<p>${e(mission.canvasQuestion.cueEdit.timing)}</p>
        <a class="action" href="${projectPath(project.id)}/content/cuts/${e(mission.canvasQuestion.cueEdit.cutId)}#cue-review">${mission.complete ? 'Review the timing on your copy' : 'Back to your copy'}</a>` : ''}
      ${mission.directionBuild ? `${experimentSummary(projectPath(project.id), mission.directionBuild, true)}
        <p data-direction-result>${mission.comparisonQa ? `<a class="action" href="${projectPath(project.id)}/comparisons/${e(mission.comparisonQa.comparisonId)}">Compare checked builds</a>` :
          `<a href="${projectPath(project.id)}/comparisons?experiment=${e(mission.directionBuild.noteId)}#direction-build">Back to saved direction</a>`}</p>` : ''}
      ${productionKind ? mission.complete ? `<p><a class="action" href="${projectPath(project.id)}${productionKind === 'game'
        ? '/prototype/' + e(mission.brief_id) + '?fromPlan=' + e(mission.id)
        : '/content/storyboards?fromPlan=' + e(mission.id) + '#new-sequence'}">${productionKind === 'game'
        ? 'Prepare this game build' : 'Stage these two shots'}</a></p>` :
        `<p class="muted">Finish this planning task to review ${productionKind === 'game'
          ? 'the first move and its response before building.' : 'two editable shots before creating a storyboard.'}</p>` : ''}
      ${firstMove ? `<section><h2>First move</h2>
        <a href="${index}/${e(firstMove.id)}">${e(firstMove.title)} · ${e(firstMove.specialist)}</a>
        <p>${e(firstMove.move)} → ${e(firstMove.response)}</p><p>Try this yourself · ${e(firstMove.check)}</p>
        ${previousTest ? `<p><a href="${browserReportLink(projectPath(project.id), previousTest.revisionId, previousTest.id)}">Original phone check · ${e(previousTest.outcome)}</a>
          · ${previousTest.repeat ? 'Same ' + previousTest.total + ' steps selected for this edit.' : 'This edit does not repeat the same test.'}</p>` : ''}
        <p class="muted">Automated results only cover the steps listed in the test.</p></section>` : ''}
      ${reportSource ? `<p><a href="${projectPath(project.id)}/workbench/${e(reportSource.repeatFindingId)}">Audience finding · ${e(reportSource.canvasReference.label)}</a></p>` : ''}
      ${mission.proposal && source?.revisionReview ? `<p><a class="action" href="${projectPath(project.id)}/canvas?try=${e(mission.id)}">Try this test on Canvas</a></p>
        <p class="muted">The original version and test are ready. You can try it yourself without starting a mission.</p>` : ''}
      ${mission.canvasQuestion?.source.revisionReview?.resultId ? `<p><a href="${projectPath(project.id)}/canvas?try=${e(mission.canvasQuestion.source.revisionReview.testId)}&amp;result=${e(mission.canvasQuestion.source.revisionReview.resultId)}">Return to the saved result</a></p>` : ''}
      ${recheck ? `<p><a class="action" href="${projectPath(project.id)}/canvas?recheck=${e(recheck)}">Return to the unchanged version</a></p>` : ''}
      ${trialId ? `<p><a class="action" href="${projectPath(project.id)}/canvas?check=${e(trialId)}">${trialId === mission.id
        ? 'Try this check on Canvas' : 'Return to the check on Canvas'}</a></p>
        <p class="muted">Use the original version. You can try the check yourself before starting any team work.</p>` : ''}
      ${mission.production ? `<section class="preview-progress production-review" data-production${mission.production.live ? ' data-live' : ''} data-monitor="${path}?productionProgress=1"
        aria-label="Production progress">${mission.production.html}</section>
        <script type="module" src="/preview-progress.js"></script>`
        : mission.previewStatus ? previewProgressPanel(mission.previewStatus, path, projectPath(project.id), mission.tasks)
        : `<p>Status · ${e(mission.complete ? 'Completed'
          : heldByRoundtable && mission.state === 'ready' ? 'Held by roundtable' : mission.state)}</p>`}
      ${mission.promo ? `<section class="review"><h2>Private trailer exports</h2>
        <p><strong>${e(mission.promo.title)}</strong> · ${e(mission.promo.brand)} · ${e(mission.promo.palette)}</p>
        <p>${mission.promo.formats.map(f => e(promoFormats[f])).join(' + ')} · ${e(promoFraming[mission.promo.framing])}${mission.promo.framing === 'fill' ? ' · ' + mission.promo.focus + '%' : ''}</p>
        <p>${mission.promo.startMs / 1000}–${mission.promo.endMs / 1000} s of source · 1.6 s opening · 2.2 s closing</p>
        ${mission.promo.cards ? `<p>Opening · ${e(mission.promo.cards.hook)}</p><p>Invitation · ${e(mission.promo.cards.action)}</p>` :
          '<p>The Trailer and Shorts Producer will write both cards from your direction and any selected dialogue.</p>'}
        ${mission.promo.captions ? `<details><summary>${mission.promo.burn ? 'Printed captions and WebVTT' : 'WebVTT captions'}</summary>
          <p class="prose">${e(captionText(mission.promo.captions.cues))}</p></details>` : ''}
        <p>Source MP4 · <code class="preview-hash">${e(mission.promo.preview.sha256)}</code></p>
        <p><a href="${cutPath(project.id, mission.promo.cutId)}/trailers/${e(mission.promo.renderId)}">${mission.complete ? 'Review private trailers' : 'Open trailer source'}</a></p>
      </section>` : ''}
      ${mission.transcription ? `<p>Dialogue Specialist · <a href="${cutPath(project.id, mission.transcription.cutId)}">${e(mission.transcription.title)}</a> ·
        <a href="${projectPath(project.id)}/content/renders/${e(mission.transcription.renderId)}/preview">Listen to the original</a></p>
        <p>Local faster-whisper ${e(mission.transcription.model.version)} · ${mission.transcription.durationMs / 1000} s</p>
        <details><summary>Approved recording and model</summary>
          <p>MP4 <code class="preview-hash">${e(mission.transcription.preview.sha256)}</code></p>
          <p>Speech model <code class="preview-hash">${e(mission.transcription.model.digest)}</code></p></details>
        ${mission.complete ? `<a class="action" href="${projectPath(project.id)}/content/transcripts/${e(mission.id)}">Review dialogue</a>` : ''}` : ''}
      ${mission.editScan ? `${mission.editScan.review ? markedScreening(projectPath(project.id), mission.editScan.review) :
        `<p>Original · <a href="${cutPath(project.id, mission.editScan.cutId)}">${e(mission.editScan.title)}</a></p>`}
        <details><summary>Footage selected for this mission</summary>${editTimeline(mission.editScan.clips)}</details>
        ${mission.editScan.sync ? `<h3>Timing for both cuts</h3>
          ${mission.editScan.sync.narration ? `<p>Voice · ${e(mission.editScan.sync.narration.title)} · ${e(mission.editScan.sync.narration.label)} · <code>${e(mission.editScan.sync.narration.sha256.slice(0, 12))}</code></p>` : ''}
          ${mission.editScan.sync.model ? `<p>Local Whisper · ${e(mission.editScan.sync.model.version)} · <code>${e(mission.editScan.sync.model.digest.slice(0, 12))}</code></p>` :
            `<details><summary>Saved captions · ${e(mission.editScan.sync.captions.label)}</summary><p class="prose">${e(captionText(mission.editScan.sync.captions.cues))}</p></details>`}` : ''}
        ${mission.editScan.vision ? `<p>Storyboard Artist · up to 32 private frames · ${e(mission.editScan.vision.model)}
          <code>${e(mission.editScan.vision.digest.slice(0, 12))}</code></p>` : ''}
        ${mission.editScan.vision && mission.tasks[0]?.run_state === 'completed' ?
          `<a class="quiet" href="${projectPath(project.id)}/content/edits/${e(mission.id)}/shots">Open contact sheet</a>` : ''}
        ${mission.editScan.openingMs || mission.editScan.endingMs ? `<p>Protected opening · ${mission.editScan.openingMs / 1000} s · Ending · ${mission.editScan.endingMs / 1000} s</p>` : ''}
        ${mission.editScan.music ? `<p>Music from the start · ${e(mission.editScan.music.title)} · ${mission.editScan.music.start_ms / 1000}–${mission.editScan.music.end_ms / 1000} s · ${mission.editScan.music.level}%</p>` : ''}
        ${mission.complete ? `<a class="action" href="${projectPath(project.id)}/content/edits/${e(mission.id)}">Compare both cuts</a>`
          : '<p>The team will render two private options with source audio. Choose which to open after both previews finish.</p>'}` : ''}
      ${mission.filmPaths ? `<p>${e(mission.filmPaths.title)} · <a href="${projectPath(project.id)}/content/playable-film">Film draft ${e(mission.filmPaths.version)}</a></p>
        <p>${mission.filmPaths.locked ? 'Keep all saved destinations. Write choice labels only.' : 'The team can propose new choices and destinations.'}</p>
        <details><summary>Scene notes sent to the team</summary><ul class="artifact-list">${mission.filmPaths.scenes.map(scene =>
          `<li><strong>${e(scene.label)}</strong>${scene.id === mission.filmPaths.opening ? ' · Opening' : ''} · ${e(scene.render)}
          <p>${scene.excerpt ? e(scene.excerpt) : 'No captions'}</p>
          ${scene.choices.map(c => `<p>${e(c.label)} → ${e(mission.filmPaths.scenes.find(s => s.id === c.next)?.label)}${timingNote(scene, c.next)}</p>`).join('')}
          <code class="preview-hash">${e(scene.sha256)}</code></li>`).join('')}</ul></details>
        ${mission.complete ? `<a class="action" href="${projectPath(project.id)}/content/playable-film/paths?mission=${e(mission.id)}">Compare film choices</a>`
          : '<p>The team proposes choices from text. Your saved film stays unchanged.</p>'}` : ''}
      ${mission.cameraCrew ? `<p>Camera source · ${e(mission.cameraCrew.revisionLabel)} · ${e(mission.cameraCrew.frame)}</p>
        ${mission.complete ? `<a class="action" href="${projectPath(project.id)}/revisions/${e(mission.cameraCrew.revisionId)}/play?sequence=${e(mission.id)}">Review camera sequence</a>` :
          '<p>Three local handoffs will prepare a sequence for your review. No recording starts automatically.</p>'}` : ''}
      ${mission.weatherPass ? `<p>Source · <a href="${projectPath(project.id)}/content/environment?timeline=${e(mission.weatherPass.versionId)}">${e(mission.weatherPass.title)}</a></p>
        ${mission.complete ? `<a class="action" href="${projectPath(project.id)}/content/environment?pass=${e(mission.id)}">Compare weather pass</a>`
          : '<p>Each specialist builds on the preceding handoff. Compare the finished pass before saving it as a new environment.</p>'}` : ''}
      ${mission.networkMatrix && !mission.complete ? '<p>Every target must pass its source test before any package step begins.</p>' : ''}
      ${mission.networkMatrix && mission.complete ? `<p><a class="action" href="${path}/release-candidate">Review candidate builds</a></p>` : ''}
      ${editorRetests ? `<p>${editorRetests.passed} of ${editorRetests.total} editor retests passed · ${editorRetests.failed} still failing ·
        ${editorRetests.unavailable} could not be verified</p>` : ''}
      ${candidateStartup ? `<p>${candidateStartup.length} of ${candidateChecks.length} packaged startup reports ·
        ${candidateStartup.filter(outcome => outcome === 'passed').length} passed · ${candidateStartup.filter(outcome => outcome === 'failed').length} failed</p>` : ''}
      ${repair ? `<p>${e(repair.attempts)} attempts maximum · ${e(repair.minutes)} minutes to start another attempt.
        ${repair.status ? `<strong>${e(repair.status)}</strong>` : ''}</p>` : ''}
      ${mission.desktopRepair || mission.androidRepair ? `<p><a href="${index}/${e(repair.missionId)}#task-${e(repair.taskId)}">Original packaged check</a></p>` : ''}
      ${mission.editorRepair ? `<p><a href="${index}/${e(repair.missionId)}#task-${e(repair.taskId)}">Original editor check</a></p>` : ''}
      ${retests ? `<p>${retests.passed + retests.failed} of ${retests.total} retests reported · ${retests.passed} passed · ${retests.failed} failed</p>` : ''}
      ${mission.brief ? `<details><summary>Original project brief</summary><p class="prose">${e(mission.brief.body)}</p>
        <a href="${projectPath(project.id)}#conversation">Project conversation</a></details>` : ''}
      ${mission.artDecision ? `<p><a href="${projectPath(project.id)}/art-direction/${e(mission.artDecision.version_id)}#decision-${e(mission.artDecision.id)}">Original art decision</a></p>` : ''}
      ${mission.artInspection ? `<p><a href="${projectPath(project.id)}/art-direction/${e(mission.artInspection.image.versionId)}">Image under review ·
        ${e(mission.artInspection.image.title)} · ${e(mission.artInspection.image.label)}</a></p>` : ''}
      ${mission.gameDesignVersion ? `<p><a href="${projectPath(project.id)}/game-design/${e(mission.gameDesignVersion)}">Game design · Version ${e(mission.gameDesignVersion)}</a></p>` : ''}
      ${mission.consultation?.panel_id ? mission.projectDecisions.filter(d=>d.id===mission.consultation.panel_id)
        .map(d=>`<div class="review"><h3>Two panels for ${e(d.title)}</h3>
          <p class="prose">${e(d.direction)}</p><p>The artist uses the cues saved with this question. They stay fixed if the project decision changes later.</p></div>`).join('') : ''}
      ${mission.consultation?.max_words ? `<p>Reply limit · ${e(mission.consultation.max_words)} ${mission.consultation.max_words===1?'word':'words'}. Studio can ask once more for a shorter answer.</p>` : ''}
      ${mission.projectDecisions?.length ? `<details><summary>Decisions used for this mission</summary>
        <ul class="index">${mission.projectDecisions.map(decision => `<li>${decisionEntry(decision)}</li>`).join('')}</ul>
        <p><a href="${projectPath(project.id)}/decisions">Open project decisions</a></p></details>` : ''}
      ${mission.productionDebrief ? `<details><summary>Source production evidence</summary>${debriefEvidence(project, mission.productionDebrief)}</details>` : ''}
      ${mission.canvasReference ? `<div class="review" id="canvas-evidence"><h3>Canvas version at planning time</h3>
        <p>${e(mission.canvasReference.source)} · <a href="${projectPath(project.id)}/canvas?revision=${e(mission.canvasReference.revisionId)}">${e(mission.canvasReference.label)}</a>
          ${comparison ? '' : ' · ' + e(mission.canvasReference.review ?? 'Unreviewed')}</p>
        ${comparison?.experimentNoteId ? `<p class="prose">${e(mission.canvasReference.evidence)}</p>` : ''}
        ${mission.canvasReference.recordedChanges ? `<p><strong>Saved changes shared with the team</strong><br>
          ${mission.canvasReference.recordedChanges.map(e).join(' ')}</p>` : ''}
        ${comparison ? `<a href="${projectPath(project.id)}/comparisons/${e(comparison.comparisonId)}">Reopen comparison</a>`
          : mission.canvasReference.tests.length ? '' : '<p class="muted">No browser checks were supplied to the team.</p>'}
        ${comparison ? '' : mission.canvasReference.tests.map(test => `<p><a href="${browserReportLink(projectPath(project.id), mission.canvasReference.revisionId, test.id)}">${e(test.profile)} ${e(test.storyRun ?? 'playtest')} · ${e(test.outcome)}</a> · ${e(test.passed)} checks passed</p>`).join('')}
        </div>` : ''}
      ${mission.deskFilm?`<p><a class="action" href="${projectPath(project.id)}/story-lab/short?crew=${mission.id}#film-crew">Review the film crew’s proposal</a></p>`:
        mission.deskScene?`<p><a class="action" href="${projectPath(project.id)}/story-lab/moment?crew=${mission.id}#scene-crew">Review the scene crew’s proposal</a></p>`:''}
      ${mission.writerPair?.second==='order'?`<p><a class="action" href="${projectPath(project.id)}/manuscript/outlines?plan=${e(mission.writerPair.first)}#writing-room=${mission.id}">Review the proposed reading orders</a></p>`:
      mission.writerPair?`<p><a class="action" href="${projectPath(project.id)}/manuscript/${e(mission.writerPair.first)}/drafts?with=${e(mission.writerPair.second)}#writing-room=${mission.id}">Review the writing team’s drafts</a></p>`:''}
      ${mission.chapterSource?`<p><a class="action" href="${projectPath(project.id)}/manuscript/${e(mission.chapterSource)}?${mission.chapterFilm?'filmCrew':'crew'}=${mission.id}#adapt">Review the passage and crew suggestions</a></p>`:''}
      ${mission.storyCheck ? continuityReport(projectPath(project.id),mission.storyCheck,mission.id) :
        mission.canvasQuestion?.clarification ? clarificationReport(mission,index) : mission.canvasQuestion ? `<details open><summary>Canvas source post · ${e(mission.canvasQuestion.source.author)}</summary>
        ${mission.canvasQuestion.direct && mission.canvasReference?.view ? `<a href="${projectPath(project.id)}/canvas?question=${e(mission.id)}">Reopen question on ${e(mission.canvasReference.label)}${mission.canvasReference.view.ms === null ? '' : ' · ' + (mission.canvasReference.view.ms / 1000).toFixed(3) + ' s'}</a>` : ''}
        ${mission.canvasQuestion.source.previousView ? `<p>Earlier reply concerned ${e(mission.canvasQuestion.source.previousView.label)}</p>` : ''}
        ${mission.canvasQuestion.source.previousQuestion ? `<p class="muted prose">${e(mission.canvasQuestion.source.previousQuestion)}</p>` : ''}
        ${mission.canvasQuestion.source.selection ? chosenReplies(projectPath(project.id),mission.canvasQuestion.source.selection) :
          `<p class="prose">${e(mission.canvasQuestion.source.body)}</p>`}
        ${mission.canvasQuestion.advice ? `<p><strong>Recommendation</strong> · ${e(mission.canvasQuestion.advice.recommendation)}</p>
          <p><strong>Proposed test</strong> · ${e(mission.canvasQuestion.advice.test)}</p>` : ''}
        ${playtestEvidence(mission.canvasQuestion.source.playtest)}
        ${mission.canvasQuestion.source.excerpt ? '<p>Source post excerpt</p>' : ''}
        <a href="${projectPath(project.id)}#conversation">Project conversation</a>
        ${mission.canvasQuestion.source.missionId ? `<a href="${index}/${e(mission.canvasQuestion.source.missionId)}#task-${e(mission.canvasQuestion.source.postId)}">Original handoff</a>` : ''}
      </details>` : ''}
      ${mission.canvasReference?.filmOutcome ? `<p><a class="quiet" href="${outcomeUrl(projectPath(project.id), mission.canvasReference.revisionId, mission.canvasReference.filmOutcome.noteId)}">Review outcome and compare revisions</a></p>` : ''}
      ${mission.canvasQuestion?.watchPlay && !mission.canvasQuestion.delegate ? `
        <p class="prose"><strong>Separate replies</strong><br>Film · ${e(mission.canvasQuestion.watchPlay.film)}
          <br>Play · ${e(mission.canvasQuestion.watchPlay.play)}</p>` : ''}
      ${mission.canvasQuestion?.delegate ? `<p class="prose"><strong>Handoff order${mission.canvasQuestion.watchPlay?.film ? ' · Film · ' + e(mission.canvasQuestion.watchPlay.film) + ' · Play · ' + e(mission.canvasQuestion.watchPlay.play) : ''}</strong><br>${mission.canvasQuestion.recipients.map(e).join(' → ')}</p>` : ''}
      ${mission.complete && !mission.storyCheck && mission.canvasQuestion?.delegate === 'custom' ? `<p class="prose"><a href="${projectPath(project.id)}/content/score?handoff=${e(mission.id)}">Bring a reply to the Score Composer</a></p>` : ''}
      ${mission.complete && mission.canvasQuestion?.inputReview ? `<p class="prose">
          <a href="${index}/${e(mission.id)}/second-bell">Try the crew’s picture and button</a>
          · Compare one cue at a time in The Second Bell.</p>` : ''}
      ${mission.canvasQuestion?.inputReview ? `<p class="prose"><a href="${index}/${e(mission.canvasQuestion.inputReview)}#control-check">Original Godot input report</a>
          · <a href="${index}/${e(mission.canvasQuestion.inputReview)}/second-bell">Try another handoff</a></p>` : ''}
      ${mission.complete && mission.canvasQuestion?.delegate === 'custom' && mission.canvasQuestion.watchPlay && !mission.canvasQuestion.inputReview ? `
        <p class="prose"><a href="${index}/${e(mission.id)}/second-bell">Practice both timings in The Second Bell</a>
          · A separate example. Your project stays unchanged.</p>` : ''}
      ${cinematic?.canvasReference ? `<section class="review"><h3>Test both exits · ${e(cinematic.transition)}</h3>
        ${cinematic.returnLabels?.sound ? `<p>Keep “${e(cinematic.returnLabels.landmark)}” on both paths. Use ${e(storySounds[cinematic.returnLabels.sound])} for the sound version.</p>` : ''}
        <p>Skip the entire clip first. What in the game tells you what to do next? Restart, watch to the end and try the same action. A hint in the last frame alone misses everyone who skips.</p>
        <a href="${projectPath(project.id)}/canvas?revision=${e(cinematic.canvasReference.revisionId)}">Replay ${e(cinematic.canvasReference.label)}</a> ·
        <a href="${projectPath(project.id)}/revisions/${e(cinematic.canvasReference.revisionId)}/cinematics">Try another cut</a>
        ${cinematic.returnComparisonId ? `<p><a href="${projectPath(project.id)}/comparisons/${e(cinematic.returnComparisonId)}">Review the four observations</a></p>` : ''}
        ${cuePlan ? `<p>The team works from text. Check its advice against the game. You can edit the marker and its position, choose a fixed sound and write the caption.</p>
          <p><a class="action" href="${projectPath(project.id)}/revisions/${e(cinematic.canvasReference.revisionId)}/cinematics/returns?fromMission=${e(mission.id)}&amp;fromTask=${e(cuePlan.id)}">Try both cues in the game</a></p>` : ''}
      </section>` : ''}
      ${mission.canvasQuestion?.teamPlan ? `<p>Once everyone replies, the Main Studio Agent compares the advice. Choosing a proposal creates a separate draft.</p>
        ${mission.canvasQuestion.planningFocus ? `<p class="prose"><strong>Planning focus</strong><br>${e(mission.canvasQuestion.planningFocus)}</p>` : ''}` : ''}
      ${mission.proposal && mission.canvasReplyPlan?.campaign ? `<section class="panel"><h2>Test your audience idea</h2>
        <p>Review the pitch and private test with your campaign brief. Opening the plan leaves saved work intact.</p>
        <a class="action" href="${projectPath(project.id)}/marketing?fromPlan=${e(mission.id)}#campaign-brief">Review campaign brief</a></section>` : ''}
      ${mission.proposal && mission.canvasReplyPlan?.filmOpening ? `<section class="panel"><h2>Stage this playable film</h2>
        ${openingPaths(mission.canvasReplyPlan.filmOpening)}
        <p>Review the proposed scenes and choose your footage. Opening the editor leaves this mission and any saved film unchanged.</p>
        <div class="row"><a class="action" href="${projectPath(project.id)}/content/playable-film/stage/${e(mission.id)}">Rehearse without footage</a>
        <a href="${projectPath(project.id)}/content/playable-film?fromPlan=${e(mission.id)}">Open in playable film editor</a></div></section>` : ''}
      ${mission.canvasReplyPlan?.team ? teamAdvice(projectPath(project.id), mission.canvasReplyPlan) +
        (mission.proposal ? `<p class="prose">Planning focus · ${e(mission.canvasReplyPlan.focus)}</p>` : '')
        : mission.canvasReplyPlan ? `<details open><summary>Source Canvas reply · ${e(mission.canvasReplyPlan.source.author)}</summary>
        ${mission.canvasReplyPlan.source.previousQuestion ? `<p class="muted prose">${e(mission.canvasReplyPlan.source.previousQuestion)}</p>` : ''}
        <p class="prose">${e(mission.canvasReplyPlan.source.body)}</p>
        ${mission.canvasReplyPlan.source.excerpt ? '<p>Source post excerpt</p>' : ''}
        ${mission.proposal ? `<p class="muted prose">${e(mission.canvasReplyPlan.focus)}</p>` : ''}
        <a href="${index}/${e(mission.canvasReplyPlan.source.missionId)}#task-${e(mission.canvasReplyPlan.source.postId)}">Original handoff</a>
      </details>` : ''}
      ${mission.announcementReview ? `<section aria-labelledby="saved-announcement-evidence"><h2 id="saved-announcement-evidence">Saved announcement evidence</h2>
        <p>Captured <time datetime="${e(mission.announcementReview.capturedAt)}">${e(mission.announcementReview.capturedAt)}</time>
          · ${mission.announcementReview.active ? 'Prelaunch active' : 'Prelaunch closed'}</p>
        ${mission.announcementReview.question ? `<p class="prose">${e(mission.announcementReview.question)}</p>` : ''}
        <ul>${mission.announcementReview.campaigns.map(({ id, label, visits, follows }) => `<li>
          <a href="${projectPath(project.id)}/marketing/audience#announcement-campaign-${e(id)}">${e(label)}</a>
          · ${formatBytes.format(visits)} ${visits === 1 ? 'visit' : 'visits'}
          · ${formatBytes.format(follows)} first-time ${follows === 1 ? 'follow' : 'follows'}</li>`).join('')}</ul>
      </section>` : ''}
      ${mission.toolSearchPlan ? '<p>Review a suggested search to see the exact keywords before sending them to GitHub.</p>' : ''}
      ${researchResults(project, mission, scope)}
      ${mission.effectReview ? exerciseHistory(projectPath(project.id),mission) : ''}
      ${mission.scorePlan?.source ? `<div class="review"><h3>Advice for the Score Composer · ${e(mission.scorePlan.source.text.author)}</h3>
        <p>${e(mission.scorePlan.source.text.brief)}</p>
        ${mission.scorePlan.source.text.cues ? `<p>Film · ${e(mission.scorePlan.source.text.cues.film)}<br>Play · ${e(mission.scorePlan.source.text.cues.play)}</p>` : ''}
        <p class="prose">${e(mission.scorePlan.source.text.advice)}</p>
        <a href="${index}/${e(mission.scorePlan.source.handoff)}">Back to the crew</a></div>` : ''}
      ${mission.scorePlan && mission.complete ? `<p><a class="action" href="${projectPath(project.id)}/content/score/${e(mission.id)}">Listen to the score</a></p>` : ''}
      ${mission.effectPlan?.source ? `<div class="review"><h3>Direction for the Sound Effects Designer</h3>
        ${effectSource(projectPath(project.id), mission.effectPlan.source)}</div>` : ''}
      ${mission.effectPlan && mission.complete ? `<p><a class="action" href="${projectPath(project.id)}/content/sounds/design/${e(mission.id)}">Review the sound proposal</a></p>` : ''}
      ${mission.effectPair ? `<p><a class="action" href="${projectPath(project.id)}/content/sounds/design/${e(mission.effectPair.planId)}?takes=${e(mission.id)}">${mission.complete ? 'Listen to A and B' : 'Open the sound comparison'}</a></p>` : ''}
      ${controlCheckPanel(index, mission, scope)}
      ${mission.engineStudy && !mission.research?.review && !mission.research?.observation ? `<details class="review" ${mission.complete ? '' : 'open'}><summary>${e(mission.engineStudy.engine)} · ${e(mission.engineStudy.version)}${mission.engineStudy.editorChannel ? ' ' + e(mission.engineStudy.editorChannel) : ''} · ${e(mission.engineStudy.target)}</summary>
        ${releaseLink(mission.engineStudy.release)}
        ${mission.engineStudy.delivery ? `<p>Checking delivery with the ${e(findSpecialist(mission.engineStudy.delivery).name)}.</p>` : ''}
        ${mission.engineStudy.deliveryCheck ? `<p>Requested check · ${e(deliveryReference(findSpecialist(mission.engineStudy.delivery ?? mission.engineStudy.roleId)).checks[mission.engineStudy.deliveryCheck])}</p>` : ''}
        ${mission.crewSource ? `<p><a href="${index}/${e(mission.crewSource.missionId)}#task-${e(mission.crewSource.taskId)}">Original Project Lead suggestion</a></p>` : ''}
        ${mission.performanceReview ? `<p>Measured on the Studio host · ${e(mission.engineStudy.measurement)}</p>
          <a href="${index}/${e(mission.performanceReview)}">Original timing review</a>` : ''}
        ${mission.engineStudy.handoff ? `<h4>${e(mission.engineStudy.handoff.label)} · Proposed test</h4>
          <p>${e(mission.engineStudy.handoff.trial)}</p>` : ''}
        <p>These are the excerpts supplied to the team. Proposed fixes still need a test.</p>
        ${Object.entries(mission.engineStudy.sources).map(([key, excerpt]) => `<h4>${e(researchSources[key][0])}</h4><p>${e(noteScope(mission.engineStudy, excerpt))}</p><p class="prose">${e(excerpt)}</p>`).join('')}
        <a href="${projectPath(project.id)}/team/${e(mission.engineStudy.roleId)}#research">Back to research</a></details>` : ''}
      ${mission.toolResearch ? `<details><summary>Selected tool evidence</summary>
        <p><a href="${projectPath(project.id)}/tools/${e(mission.toolResearch.id)}">Saved search · ${e(mission.toolResearch.query)}</a></p>
        <ul>${mission.toolResearch.candidates.map(repo => `<li><a href="${e(repo.url)}" rel="noreferrer" target="_blank">${e(repo.name)}</a></li>`).join('')}</ul></details>` : ''}
      ${mission.planStage ? `<p><a class="action" href="${projectPath(project.id)}/content/playable-film/stage/${mission.planStage.planId}?mission=${mission.id}${mission.complete && mission.planStage.intent !== 'team' ? '#screening' : ''}">Return to rehearsal</a></p>` : ''}
      ${mission.rehearsalSource ? `<p><a href="${mission.rehearsalSource.kind === 'game'
        ? projectPath(project.id) + '/revisions/' + e(mission.rehearsalSource.id) + '/story'
        : storyboardPath(project.id, mission.rehearsalSource.id, mission.rehearsalSource.version) + '/rehearse'}?crew=${mission.id}#crew">Return to crew review</a></p>` : ''}
      ${mission.staging || mission.animatic ? `<p><a href="${storyboardPath(project.id, mission.storyboard.id, mission.storyboard.version)}/rehearse">Open the rehearsal</a></p>` : ''}
      ${mission.storyboard ? `<p><a href="${storyboardPath(project.id, mission.storyboard.id, mission.storyboard.version)}${mission.storyboard.shotId ? `#shot-${e(mission.storyboard.shotId)}` : mission.storyboardReview ? '#storyboard-review' : ''}">Source storyboard · Version ${mission.storyboard.version}</a></p>` : ''}
      ${mission.sliceTrial ? `<p><a href="${index}/${e(mission.sliceTrial.missionId)}">Source slice plan</a></p>
        <details><summary>Shared build prompt</summary><p class="prose">${e(mission.sliceTrial.prompt)}</p></details>` : ''}
      ${mission.prototypeRepair ? prototypeHistory(project, mission.prototypeRepair, canContinueRepair) : ''}
      ${mission.prototype ? `<div class="row">
        ${mission.production ? '' : `<a ${mission.prototypeRepair ? '' : 'class="action" '}href="${projectPath(project.id)}/canvas${mission.prototype.saved ? '?revision=' + e(mission.prototype.revisionId) : ''}">${mission.prototypeRepair ? 'Play original' : mission.prototype.saved ? 'Play on Canvas' : 'Open live Canvas'}</a>`}
        ${mission.prototype.sourceId ? `<a href="${projectPath(project.id)}/canvas?revision=${e(mission.prototype.sourceId)}">Play original game</a>` : ''}
        ${mission.prototype.playerRunId ? `<a href="${projectPath(project.id)}/workbench/browser-qa/${e(mission.prototype.playerRunId)}/improve">Original player evidence</a>` :
          `<a href="${projectPath(project.id)}/prototype/${e(mission.brief_id)}">${mission.prototype.sourceId ? 'Try this note again' : 'Build another version'}</a>`}</div>` : ''}
      ${mission.slicePlan && mission.complete ? `<p><a class="action" href="${index}/model-trial?slice=${e(mission.id)}">Prototype this slice</a></p>` : ''}
      ${mission.roundtable ? `<p><a href="${index}/${e(mission.roundtable.id)}#roundtable-work">Production roundtable</a>
        ${heldByRoundtable ? ' · Dispatch held' : ''}</p>`
        : mission.proposal ? `<p><a href="${index}/${e(mission.proposal.mission_id)}#task-${e(mission.proposal.task_id)}">${mission.proposal.revision_id ? 'Source council recommendation' : 'Source lead review'}</a></p>` : ''}
      ${reviewedRevision ? `<p><a href="${projectPath(project.id)}/revisions/${e(reviewedRevision)}/council">Reviewed revision</a></p>` : ''}
      ${evidence ? councilEvidence(evidence, projectPath(mission.project_id)) : ''}
      ${evidence ? councilComparison(evidence,mission.tasks) : ''}
      ${mission.consultation?.opinion ? opinionContext(projectPath(project.id), mission.consultation, e) : ''}
      ${mission.consultation ? `<p><a href="${projectPath(project.id)}/team/${e(mission.consultation.role_id)}#message-${e(mission.consultation.id)}">Specialist conversation</a></p>` : ''}
      ${mission.workbenchFinding && !reportSource ? `<p><a href="${projectPath(project.id)}/workbench/${e(mission.workbenchFinding.finding_id)}">Source Workbench finding</a></p>` : ''}
      ${mission.launch?.followUp ? `<section aria-labelledby="saved-placement-evidence"><h2 id="saved-placement-evidence">Saved placement results</h2>
        ${mission.launch.followUp.teaser ? `<p>Teaser · ${mission.launch.followUp.teaser.startMs / 1000}–${mission.launch.followUp.teaser.endMs / 1000} s · Timing only</p>` : ''}
        <p><a href="${projectPath(project.id)}/marketing/launch#placement-${e(mission.launch.followUp.placementId)}">Previous placement</a>
          · ${e(marketingChannels[mission.launch.followUp.channel])}
          · ${releaseActivityCounts(mission.launch.followUp.visits, mission.launch.followUp.clicks)}
          · ${formatBytes.format(mission.launch.followUp.opens)} release ${mission.launch.followUp.opens === 1 ? 'open' : 'opens'}</p>
        <p>Captured <time datetime="${e(mission.launch.followUp.capturedAt)}">${e(mission.launch.followUp.capturedAt)}</time></p>
        ${hostedExperienceCounts(mission.launch.followUp)}
        ${mission.launch.followUp.steamReports?.length ? `<details><summary>Saved Steamworks results</summary><ul class="index">${mission.launch.followUp.steamReports.map(report =>
          `<li>App ${e(report.appId)} · ${steamReportSummary(report)}</li>`).join('')}</ul>
          ${mission.launch.followUp.steamReportsOmitted ? `<p><a href="${projectPath(project.id)}/marketing/audience#campaign-${e(mission.launch.followUp.steamReports[0].campaign_id)}">${formatBytes.format(mission.launch.followUp.steamReportsOmitted)} earlier Steamworks ${mission.launch.followUp.steamReportsOmitted === 1 ? 'report is' : 'reports are'} available in Audience activity</a>.</p>` : ''}
          </details>` : ''}
        ${mission.launch.followUp.destinations.length ? `<ul class="index">${mission.launch.followUp.destinations.map(({ label, clicks }) =>
          `<li>${e(label)} · ${formatBytes.format(clicks)} ${clicks === 1 ? 'click' : 'clicks'}</li>`).join('')}</ul>` : ''}
        <details><summary>Previously shared copy</summary><h3>${e(mission.launch.followUp.sentCopy.title)}</h3>
          <p class="prose">${e(mission.launch.followUp.sentCopy.copy)}</p></details>
      </section>` : ''}
      ${firstCopy ? `<a class="quiet" href="${projectPath(project.id)}/marketing/assets/${e(firstCopy)}/review">Review team drafts</a>` : ''}
      ${mission.releaseObservation ? `<section class="panel">
        <h3>Observation · ${e(mission.releaseObservation.revision)}${mission.releaseObservation.positionMs === null ? '' :
          ' · ' + (mission.releaseObservation.positionMs / 1000).toFixed(3) + ' s'}</h3>
        <p class="prose">${e(mission.releaseObservation.observation)}</p>
        ${mission.releaseObservation.path ? `<p>${e(mission.releaseObservation.path)} · ${e(mission.releaseObservation.timing)}</p>` : ''}
        <div class="row">${experimentAction(projectPath(project.id), experiment)}
          ${mission.complete ? invitationAction(projectPath(project.id), mission.releaseObservation.stage, mission.releaseObservation.briefId) : ''}
          <a class="quiet" href="${projectPath(project.id)}/canvas?note=${e(mission.releaseObservation.briefId)}">Reopen observation</a>
          <a href="${projectPath(project.id)}/missions/${e(mission.releaseObservation.missionId)}#task-${e(mission.releaseObservation.taskId)}">Original check-in</a></div>
        <p>The team can suggest a test and a change from your description. You decide what to try.</p>
      </section>` : ''}
      ${mission.releaseCheckIn ? `<section class="panel">
        <h3>Release check-in · ${e(mission.releaseCheckIn.revision)}</h3>
        ${mission.releaseCheckIn.kit ? `<p>${e(mission.releaseCheckIn.kit.scene)} · ${e(mission.releaseCheckIn.kit.title)}</p>
          <p class="prose">${e(mission.releaseCheckIn.kit.copy)}</p>
          <a href="${e(mission.releaseCheckIn.kitPath)}#team-check">Check this kit’s current evidence</a>` : ''}
        ${mission.releaseCheckIn.test ? `<p>${e(mission.releaseCheckIn.test.moment)} · ${e(mission.releaseCheckIn.test.repeat)}</p>
          <p>${e(mission.releaseCheckIn.test.author)} · ${e(mission.releaseCheckIn.test.instructions)}</p>
          <a href="${e(mission.releaseCheckIn.rehearsal)}#team-advice">Return to launch rehearsal</a>` : ''}
        <p>When requested · ${e(mission.releaseCheckIn.why)}</p>
        <p>The specialists read the saved release status. You test the work and make the decision.</p>
        ${mission.complete && mission.tasks.length === (mission.releaseCheckIn.lastPosition ?? 2) ? `<a class="action" href="${projectPath(project.id)}/canvas?respond=${e(mission.tasks.at(-1).id)}#lc-chat">Answer in Canvas</a>` : ''}
        <a class="quiet" href="${projectPath(project.id)}/canvas?revision=${e(mission.releaseCheckIn.revisionId)}#lc-chat">Return to this version’s conversation</a>
      </section>` : ''}
      ${mission.launchComparison ? `<p><a href="${projectPath(project.id)}/comparisons/${e(mission.launchComparison)}#next-revision">Return to preferred revision</a></p>` : ''}
      ${mission.launchTeaser ? `<p><a class="action" href="${momentPath(projectPath(project.id), mission.launch.revision.id, mission.launchTeaser.moment)}#teaser-${e(mission.launchTeaser.id)}">Review teaser and channel drafts</a></p>` : ''}
      ${mission.invitationReview ? `<section class="panel">
        <a class="quiet" href="${projectPath(project.id)}/marketing/assets/${e(mission.invitationReview.assetId)}/readers?mission=${e(mission.id)}#team">Return to audience responses</a>
        <h3>Two private first impressions</h3>
        ${['a','b'].map(slot => {
          const note = mission.invitationReview.snapshot[slot];
          return `<h4>${slot.toUpperCase()} · ${e(note.title)}</h4><p class="prose">${e(note.copy)}</p>
            <p>Expected “${e(note.expectation)}”</p><p>${e(note.reaction)} · ${e(note.observation)}</p>`;
        }).join('')}
        <p class="muted">The local team receives these words and the confirmed detail. No playback or audience result is inferred.</p>
      </section>` : ''}
      ${mission.teaserReview ? teaserMissionSummary(projectPath(project.id), mission) : ''}
      ${mission.copyReview ? `<section class="panel"><a class="quiet" href="${projectPath(project.id)}/marketing/assets/${e(mission.copyReview.assetId)}/review?mission=${e(mission.id)}#wording">Return to copy review</a>
        <h3>Saved draft · v${e(mission.copyReview.version)} · ${e(mission.copyReview.title)}</h3><p class="prose">${e(mission.copyReview.copy)}</p>
        <h3>Creator’s confirmed detail</h3><p class="prose">${e(mission.copyReview.publicDetail)}</p></section>` : ''}
      ${mission.launchRetest ? `<p><a href="${e(retestReleasePath(projectPath(project.id), mission.launchRetest))}">Return to release review</a> ·
        <a href="${projectPath(project.id)}/workbench/${e(mission.launchRetest.retestFindingId)}#retests">Retest history</a></p>` : ''}
      ${mission.launch ? `<details${mission.launchComparison || mission.launchRetest ? ' open' : ''}><summary>${mission.launch.campaign ? 'Campaign brief and release revision' : 'Release revision'}</summary>
        ${mission.launch.revision.publicDetail ? `<p class="prose">Detail for the writers · ${e(mission.launch.revision.publicDetail)}</p>` : ''}
        <p><a href="${projectPath(project.id)}#revision-${e(mission.launch.revision.id)}">${e(mission.launch.revision.label)}</a>
          · ${e(mission.launch.revision.review)}${mission.launch.campaign ? ` · Campaign brief v${e(mission.launch.campaign.version)}` : ''}</p>
        ${mission.launch.campaign ? `<dl><dt>Audience</dt><dd>${e(mission.launch.campaign.audience)}</dd>
          <dt>Positioning</dt><dd>${e(mission.launch.campaign.positioning)}</dd><dt>Goal</dt><dd>${e(mission.launch.campaign.goal)}</dd></dl>` : ''}
        ${mission.launch.revision.openingTeasers?.length ? `<p>Approved opening-scene teasers</p>
          <ul>${mission.launch.revision.openingTeasers.map(teaser =>
            `<li>${e(teaserFormats[teaser.format])} · ${e(teaser.durationSeconds.toFixed(2))} seconds</li>`).join('')}</ul>` : ''}
        <a href="${projectPath(project.id)}/marketing?revision=${e(mission.launch.revision.id)}#release-copy">Open release copy</a></details>` : ''}
      ${mission.comparisonCoach ? `<p><a href="${projectPath(project.id)}/comparisons/${e(mission.comparisonCoach.comparisonId)}#compare-coach">Return to the comparison</a></p>` : ''}
      ${mission.soundReview ? `<p><a href="${projectPath(project.id)}/content/playable-film/sound/${e(mission.soundReview.renderId)}/room/${e(mission.soundReview.takeId)}?discussion=${e(mission.id)}">Watch or play with the team</a></p>` : ''}
      ${mission.syncReview ? syncSummary(project.id, mission.syncReview) : ''}
      ${mission.casting ? castingSummary(project.id, mission) : ''}
      ${mission.characterScene ? sceneSummary(project.id, mission.characterScene) : ''}
      ${mission.radioTeam ? radioTeamSummary(project.id, mission) : ''}
      ${mission.radioFilm ? radioBuildSummary(project.id, mission) : ''}
      ${mission.shotStudy || mission.shotSource ? `<p><a class="action" href="${projectPath(project.id)}/content/renders/${e((mission.shotStudy ?? mission.shotSource).renderId)}/direction/${e(mission.shotSource?.id ?? mission.id)}${mission.shotSource && mission.complete ? '?take=' + e(mission.tasks[0].delivery_id) : ''}">${mission.shotSource && mission.complete ? 'Compare with rehearsal' : 'Open shot direction'}</a></p>` : ''}
      ${mission.voiceAudition?.target ? `<p><a class="action" href="${projectPath(project.id)}/characters/${e(mission.voiceAudition.target.cardId)}/studio/voice?take=${e(mission.voiceAudition.target.take)}${mission.complete ? '&amp;review=' + e(mission.id) : ''}">${mission.complete ? 'Hear the lines' : 'Voice the scene'}</a></p>` : ''}
      ${mission.voiceAudition?.narration
        ? `<p><a class="action" href="${projectPath(project.id)}/manuscript/${e(mission.voiceAudition.narration.revision)}/listen#reading/${e(mission.id)}">Listen in Manuscript</a></p>`
        : mission.voiceAudition?.ensemble
        ? `<p><a class="action" href="${projectPath(project.id)}/levels/${e(mission.voiceAudition.ensemble.level)}#cast/${e(mission.id)}">Listen to the quest cast</a></p>`
        : mission.voiceAudition?.dialogue
        ? `<p><a class="action" href="${projectPath(project.id)}/actors/${e(mission.voiceAudition.dialogue.take)}/stage/${e(mission.voiceAudition.dialogue.scene)}#read-lines-${e(mission.id)}">Listen in Film stage</a></p>`
        : mission.voiceAudition?.meeting
        ? `<p><a class="action" href="${projectPath(project.id)}/actors/${e(mission.voiceAudition.meeting.take)}/stage/${e(mission.voiceAudition.meeting.scene)}/inside?table=${e(mission.id)}">Open these four lines in a new copy</a></p>`
        : mission.voiceAudition ? `<p><a class="action" href="${projectPath(project.id)}/content/voice/auditions/${e(mission.voiceAudition.source?.id ?? mission.id)}">${mission.voiceAudition.source ? 'Original audition' : mission.complete ? 'Compare the readings' : 'Open voice audition'}</a></p>` : ''}
      ${mission.iconRequest ? `<p><a class="action" href="${projectPath(project.id)}/art-direction/icons?mission=${e(mission.id)}">${mission.complete ? 'Compare both icons' : 'Open icon workshop'}</a></p>` : ''}
      ${mission.listeningReview ? `<p>Take ${e(mission.listeningReview.take)} · ${clipSeconds(mission.listeningReview.position)} s ·
        Preference · ${e(mission.listeningReview.favorite)}</p>
        <p><a href="${cutPath(project.id, mission.listeningReview.cutId)}/listen?render=${e(mission.listeningReview.candidateId)}&amp;discussion=${e(mission.id)}">Return to listening room</a></p>` : ''}
      ${reports ? `<p>Reports used in this discussion · ${reports.map(({ revisionId, id }, i) =>
        `<a href="${browserReportLink(projectPath(project.id), revisionId, id)}">${i ? 'Revision' : 'Original'}</a>`).join(' · ')}</p>` : ''}
      ${mission.comparisonQa && !mission.directionBuild ? `<p><a href="${projectPath(project.id)}/comparisons/${e(mission.comparisonQa.comparisonId)}#comparison-playtests">Source comparison</a></p>` : ''}
      ${mission.comparisonStartup ? `<p><a href="${projectPath(project.id)}/comparisons/${e(mission.comparisonStartup.comparisonId)}#comparison-startup">Source comparison</a></p>` : ''}
      ${mission.state !== 'draft' && !mission.previewStatus?.live && !mission.production ? `<p><a class="quiet" href="${path}">Refresh progress</a></p>` : ''}
    </div>
    ${mission.leadBrief?leadMission(mission.leadBrief,projectPath(project.id),e):''}
    <div class="detail-grid studio-grid"><section id="mission-reports"><h2>Specialist sequence</h2>
      ${mission.tasks.length ? `<ol class="mission-steps">${mission.tasks.map(task => taskCard(task, mission, path, scope,
        { previousCrew, canSaveDocuments, documents, previewTools, canRetestProposal, canRetestMappedGodot, canRetestGodotRepair, godotDesktopRepairPlatform, canRepairAndroid, editorRepairEngines, testedBuildEngines })).join('')}</ol>`
        : '<p class="empty">Add the first specialist task to this draft.</p>'}
      ${mission.state === 'draft' && !mission.leadBrief && !mission.cameraCrew && !mission.filmPaths && !mission.weatherPass && !mission.promo && !mission.clueReview && !mission.editScan && !mission.transcription && !mission.canvasQuestion && !mission.teaserReview && !mission.invitationReview && !mission.copyReview && !mission.releaseCheckIn && !mission.releaseObservation && !mission.announcementReview && !mission.scorePlan && !mission.effectPlan && !mission.effectReview && !mission.engineStudy && !mission.researchTrial && !mission.controlTrial && !mission.cameraLesson && !mission.toolResearch && !mission.toolSearchPlan && !mission.slicePlan && !mission.comparisonCoach && !mission.soundReview && !mission.listeningReview && !mission.cueTrial && !mission.iconRequest && !mission.voiceAudition && !mission.shotStudy && !mission.radioFilm && !mission.radioTeam && !mission.casting && !mission.syncReview && !mission.characterScene && !mission.storyboardReview && !mission.planStage && !mission.animatic && !mission.storyboardBlenderShot && !mission.blenderFilm && !mission.artDecision && !mission.artInspection && !mission.narratedCut && !mission.playableTeaser && !mission.leadReview && !mission.consultation && !mission.council && !mission.draftReview && !mission.sourceReview && !mission.browserQa && !mission.godotWeb && !mission.godotPackage && !mission.editorCheck && !mission.testedEditorBuild && !mission.networkTestPipeline && !mission.desktopStartup && !mission.androidStartup && !mission.soundCue && !mission.musicCredits && !mission.tripoCredits && !mission.sorceressCredits && !mission.googleImageCredits && !mission.genieCredits && !mission.motionbricksTransition && !mission.nedoSimulation && !mission.higgsfieldShot && !mission.modelTrial && !mission.launch ? `<section class="panel feedback"><h2>Add specialist task</h2>
        <form method="post" action="${path}/tasks"><label>Specialist role<select name="specialist">${roleOptions(groups)}</select></label>
          ${scope ? `<label>Specialist or worker<select name="agentId">${options(Object.fromEntries(scope.agents.map(agent =>
            [agent, agent === specialistConsultant.id ? 'Local named specialist' : agent])))}</select></label>`
            : input('agentId', 'Specialist or worker ID', 128)}
          <label>Action<select name="action">${options(scope ? Object.fromEntries(scope.actions.map(action => [action, actionLabels[action]])) : actionLabels)}</select></label>
          ${scope?.agents.includes('gamebrain-godot') ? '<p class="muted">The local Godot worker uses the workspace’s gamebrain-godot.json settings for Build, Test and Improve.</p>' : ''}
          ${scope?.agents.includes(browserBuildSpecialist.id) ? '<p class="muted">Browser builds use the workspace’s npm lockfile and installed Vite.</p>' : ''}
          ${canConsultSpecialists(scope) ? '<p class="muted">For a written deliverable, select the role, Local named specialist, and Plan.</p>' : ''}
          ${canConsultSpecialists(scope) && references.length ? `<label>Library reference for a named local specialist<select name="referenceId">
            ${options(Object.fromEntries([['', 'No reference'], ...references.map(version => [version.id, `${version.title} · ${version.label}`])]))}</select></label>` : ''}
          ${scope?.agents.some(id => id.startsWith('gamebrain-ollama-')) ? '<p class="muted">Local model specialists produce text handoffs for planning and marketing.</p>' : ''}
          ${area('instructions', 'Instructions and expected evidence', 2800)}
          <button class="quiet">Add task</button>
        </form></section>` : ''}
    </section>
    <section id="mission-authority" class="panel"${mission.previewStatus || mission.production ? ' data-preview-authority' : ''}><h2>Mission authority</h2>
      ${mission.previewStatus?.applied && mission.tasks[0].run_state === 'completed' &&
        mission.tasks.slice(1).some(task => task.browser_qa_outcome === 'failed' || ['cancelled', 'failed', 'interrupted'].includes(task.run_state))
        ? `<p>The edit remains in your project. Inspect the report or <a href="#task-${e(mission.tasks[0].id)}">return to the edit to draft an undo</a>.</p>` : ''}
      ${mission.voiceCredits && mission.approved_by ? '<p>ElevenLabs generation authorized for this take.</p>' : ''}
      ${mission.musicCredits && mission.approved_by ? '<p>One Google Lyria request was authorized for this mission.</p>' : ''}
      ${mission.tripoCredits && mission.approved_by ? '<p>One Tripo generation was authorized for this mission.</p>' : ''}
      ${mission.higgsfieldCredits && mission.approved_by ? '<p>One Higgsfield generation was authorized for this mission.</p>' : ''}
      ${mission.state === 'draft' && mission.leadBrief && (!mission.leadBrief.current || !mission.leadBrief.scopeCurrent)
        ? '<p class="error">The brief or scope changed. Review the source responsibility before requesting a new handoff.</p>'
        : mission.state === 'draft' && councilScopeChanged ? '<p class="error">The scope changed after this automatic review was drafted. Open the revision to start another review.</p>'
        : mission.state === 'draft' && toolPlanScopeChanged ? '<p class="error">The scope changed after this tool search plan was drafted. Open the brief to start another plan.</p>'
        : scope && mission.state === 'draft' ? `<p>${e(modes[scope.mode])}</p>
        <p class="muted">${e(scope.workspace)}</p>
        ${draftDestinations(mission.tasks, e)}
        <form class="review" method="post" action="${path}/authorize">
          <input type="hidden" name="mode" value="${e(scope.mode)}"><input type="hidden" name="reviewed" value="${e(mission.reviewKey)}">
          ${mission.voiceCredits ? `<fieldset class="scope-actions"><legend>Provider approval</legend>
            <label><input type="checkbox" name="providerCredits" value="elevenlabs" required>
              Send the reviewed script to ElevenLabs and use credits for this take.</label></fieldset>` : ''}
          ${mission.musicCredits ? `<fieldset class="scope-actions"><legend>Provider approval</legend>
            <label><input type="checkbox" name="providerCredits" value="lyria" required>
              Send this prompt to Google and authorize one billable Lyria request.</label></fieldset>` : ''}
          ${mission.tripoCredits ? `<fieldset class="scope-actions"><legend>Provider approval</legend>
            <label><input type="checkbox" name="providerCredits" value="tripo" required>
              Send this prompt to Tripo and authorize credits for one model generation.</label></fieldset>` : ''}
          ${mission.higgsfieldCredits ? `<fieldset class="scope-actions"><legend>Provider approval</legend>
            <label><input type="checkbox" name="providerCredits" value="higgsfield" required>
              Send this prompt to Higgsfield and authorize credits for one shot generation.</label></fieldset>` : ''}
          ${mission.sorceressCredits ? `<fieldset class="scope-actions"><legend>Provider approval</legend>
            <label><input type="checkbox" name="providerCredits" value="sorceress" required>
              Send this prompt to Sorceress and approve the quoted credits for one image.</label></fieldset>` : ''}
          ${mission.googleImageCredits ? `<fieldset class="scope-actions"><legend>Provider approval</legend>
            <label><input type="checkbox" name="providerCredits" value="google-image" required>
              Send this prompt to Google and authorize one billable image request.</label></fieldset>` : ''}
          ${mission.genieCredits ? `<fieldset class="scope-actions"><legend>Provider approval</legend>
            <label><input type="checkbox" name="providerCredits" value="genie" required>
              Send this scene description to Google and authorize one live session. Google bills generated output by the second, and the session can generate more footage than Studio saves.</label>
              <a href="https://aistudio.google.com/docs/pricing#genie-4" rel="noreferrer" target="_blank">Google Genie pricing ↗</a></fieldset>` : ''}
          <button class="action" ${mission.tasks.length ? '' : 'disabled'}>${scope.mode === 'yolo' ? 'Mark ready to dispatch' : 'Approve mission and queue work'}</button>
        </form>`
        : mission.state === 'draft' ? `<p><a href="${index}#scope">Configure the project scope</a> before starting.</p>` : ''}
      ${mission.stale && !mission.complete ? '<p class="error">The project scope changed. Create a fresh draft to authorize more work.</p>' : ''}
      ${mission.state !== 'draft' ? `<p class="muted">${mission.approved_by ? 'Approved by the Studio operator.' : 'Marked ready under scoped YOLO.'}</p>` : ''}
      ${mission.isProductionRoundtable ? `<section class="review" id="roundtable-work"><h3>Roundtable work</h3>
        ${mission.roundtableMissions.length ? `<ul class="index">${mission.roundtableMissions.map(member => `<li>
          <a href="${index}/${e(member.id)}">${e(member.title)}</a>
          <p class="muted">${e(missionProgress({ ...member, roundtable_paused: paused }))}</p></li>`).join('')}</ul>` : ''}
        ${canControlRoundtable ? `<form method="post" action="${path}/${paused ? 'resume' : 'pause'}">
          <button class="quiet">${paused ? 'Resume roundtable work' : 'Pause roundtable work'}</button></form>
          <p class="muted">Pause holds new roundtable, production and automatic repair tasks. Work already sent can report its result.</p>` : ''}
        </section>` : !mission.complete && mission.state !== 'draft' && !mission.stale ? `
        <form class="review" method="post" action="${path}/${paused ? 'resume' : 'pause'}">
        <button class="quiet">${paused ? 'Resume dispatch' : 'Pause dispatch'}</button></form>
        <p class="muted">Pause holds new tasks. The delivery status shows work already sent to a specialist.</p>` : ''}
      ${mission.complete && !mission.prototype && !mission.prototypeRepair && !mission.consultation && !mission.council && !mission.draftReview ? `<p><a href="${projectPath(project.id)}">Link this mission to a revision for review</a></p>` : ''}
      ${mission.canDebrief ? `<p><a href="${path}/debrief">Debrief this work</a></p>` : ''}
    </section></div>`, 'studio');
}

export function errorPage(message, back = '/') {
  return layout('GameBrain', `<div class="hero"><h1>Couldn’t complete that action</h1>
    <p role="alert">${e(message)}</p><a class="quiet" href="${e(back)}">Go back</a></div>`);
}
