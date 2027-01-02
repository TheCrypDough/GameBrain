import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { createReadStream, renameSync, writeFileSync } from 'node:fs';
import { mkdir, readFile, realpath } from 'node:fs/promises';
import { createServer } from 'node:http';
import { staticText, staticScript } from './studio-static.mjs';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { blenderModelSpecialist, createBlenderModelRunner } from './blender-model-runner.mjs';
import { createKimodoRunner, kimodoDraft, kimodoSpecialist } from './kimodo-runner.mjs';
import { createMotionBricksRunner, motionbricksDraft, motionbricksSpecialist } from './motionbricks-runner.mjs';
import { createGenieRunner, geniePreviewDraft, genieSpecialist } from './genie-runner.mjs';
import { blenderSpecialist, createBlenderRunner } from './blender-runner.mjs';
import { browserBuildSpecialist, createBrowserBuildRunner } from './browser-build-runner.mjs';
import { browserQaPlan, browserQaProfiles, browserQaSpecialist, canPlanBrowserQa, canRunBrowserQa, previewPlaytest } from './browser-qa-plan.mjs';
import { campaignReleasePath } from './audience-store.mjs';
import { announcementCampaignPath } from './project-announcement-store.mjs';
import { gameDesignMarkdown } from './game-design-store.mjs';
import { createBrowserQaRunner } from './browser-qa-runner.mjs';
import { verifyCaptions, webVtt } from './captions.mjs';
import { subRip } from './workspace/caption-text.mjs';
import {connectFilmCues} from './workspace/cue-page.mjs';
import { reviewedSpeechTrack } from './speech-captions.mjs';
import { comparisonVideoPlan } from './comparison-video.mjs';
import { comparisonRoles } from './comparison-coaching.mjs';
import { preferredRevision } from './revision-comparison.mjs';
import { retestReleasePath } from './workbench-store.mjs';
import { retestReleasePage } from './studio-pages.mjs';
import { productionActions } from './dispatch-task.mjs';
import { createEditorTestRunner, editorRepairFile, editorSpecialists, editorTestReference, verifyEditorReport } from './editor-tests.mjs';
import { canRunDesktopStartup, createDesktopStartupRunner, desktopRecipeStartupAssignment, desktopStartupMarker, desktopStartupSpecialist,
  desktopStartupTarget, draftDesktopStartup, verifyDesktopStartupPackage } from './desktop-startup.mjs';
import { canRenderCut, createFilmRunner, cutFrameRates, ffmpegSpecialist } from './film-runner.mjs';
import { finishedCut, productionReview } from './production-review.mjs';
import { pictureHash } from './director-cuts.mjs';
import { canRunGodotPackagedCheck, createGodotRunner, godotSpecialist } from './godot-runner.mjs';
import { draftGodotScenePlacement } from './godot-scene-placement.mjs';
import { draftGodotPackageCheck, godotPackageLogLine } from './godot-package-check.mjs';
import { draftGodotWeb } from './godot-web.mjs';
import { canConveneLeads, canPlanCanvasReply, leadScopeMessage, leadReviewTeam, nominatedAssignments, PlannerUnavailable, projectLeadId, reviewAssignments, reviewTeam, studioLead } from './lead-review.mjs';
import { assetKinds, createLibraryFiles, libraryImageLoader, libraryReferenceLoader } from './library-files.mjs';
import { createLocalTextRunner } from './local-text-runner.mjs';
import { marketingChannels } from './marketing-store.mjs';
import { readMultipartForm } from './multipart-form.mjs';
import { createMissionWorker, resolveWorkspace } from './mission-worker.mjs';
import { maxMissionTasks } from './mission-store.mjs';
import { createOllamaBackend } from './ollama-runner.mjs';
import { createOmarchyModel } from './omarchy-model.mjs';
import { createLmStudioModel } from './lm-studio-model.mjs';
import { createNpcPreview, createPublicNpcSessions, npcSelection } from './npc-preview.mjs';
import { createOpenBotClient } from './openbot.mjs';
import { createOpenBotTextBackend } from './openbot-text-backend.mjs';
import { downloadPressKit } from './press-kit.mjs';
import { assemblePlayableFilm, createFilmAssemblyRunner, playableFilmPlayer, playedMedia } from './playable-film.mjs';
import { draftPlayableTeaser, playableTeaserSource } from './playable-film-teaser.mjs';
import { assembleHold, filmNote, filmOutcomes, filmPractice, holdComparisonId, holdRequest, outcomeBrief, outcomeEdit, outcomeLabel,
  outcomePaths, outcomeQuestion, outcomeTeams, recordedOutcome, savedFilmPaths, selectedOutcome } from './film-outcomes.mjs';
import { comparisonReceipt, filmOutcomePage, replayDecision, savedDirectionPanel, screeningEditPage } from './studio-pages.mjs';
import { createPrivateStreamer } from './private-media.mjs';
import { serveScore, serveMotif } from './score-route.mjs';
import { createPortableEngineRunner, portablePlans, portableSpecialist, readPortableTools, verifyPortableResult } from './portable-engine.mjs';
import { unityBuildSpecialist } from './unity-desktop.mjs';
import { unrealBuildSpecialist } from './unreal-desktop.mjs';
import { readBuildWorkers } from './build-network.mjs';
import { createNetworkBuildRunner } from './network-build-runner.mjs';
import { createProductionRunner } from './production-runner.mjs';
import { createReviewMedia } from './review-media.mjs';
import { canConveneCouncil, councilPacket, councilSpecialist, hasCouncilEvidence } from './review-council.mjs';
import { verifyRevisionBuild } from './revision-build-evidence.mjs';
import { downloadRevisionPackage, hasRevisionPackage, isPrivateIOSPackage, verifyRevisionPackage } from './revision-package.mjs';
import { releaseTarget } from './release-targets.mjs';
import { steamCampaignUrl } from './steam-campaign.mjs';
import { downloadSteamKit, prepareSteamDepot, steamKitInput } from './steam-kit.mjs';
import { createSteamInstallCheck, steamInstallSelection } from './steam-install.mjs';
import { steamReviewRoute,serveSteamReview } from './steam-review/route.mjs';
import { researchReference, readDeliveryReference } from './delivery-research.mjs';
import { canConsultSpecialists, departments, findSpecialist, specialistConsultant } from './specialist-roster.mjs';
import { createSourceReviewRunner, sourceSpecialist } from './source-review.mjs';
import { listSourceFolder, readSelected, suggestSourceFiles } from './source-files.mjs';
import { createStudioSessions } from './studio-sessions.mjs';
import { choiceSubject, createFirstPlays, retestSubject, returnSubject } from './first-play.mjs';
import { readerDesk, readerPage } from './invitation-review-page.mjs';
import { audienceSubject, invitationSides } from './invitation-responses.mjs';
import { firstPlayDesk, firstPlayPage, returnDesk } from './first-play-page.mjs';
import { firstChoiceDesk, firstChoiceGuest } from './first-choice-page.mjs';
import { readingGuest } from './story-lab/first-reader-page.mjs';
import { serveReadingDesk } from './story-lab/first-reader-route.mjs';

import { firstScreeningDesk, firstScreeningPage } from './first-screening-page.mjs';
import { guestReviewPanel } from './guest-review-page.mjs';
import { impressionPage, retestDesk } from './first-impressions-page.mjs';
import { recoveryRecord } from './studio-recovery.mjs';
import { openStudio, StudioError } from './studio-store.mjs';
import { choice, required } from './studio-fields.mjs';
import { isGameEvent } from './cinematic-player.mjs';
import { eventRoute } from './cinematic-check.mjs';
import { localSpeechModel } from './speech-captions.mjs';
import { createDictation } from './voice-draft.mjs';
import { releaseGenres, releasePlatforms } from './release-details.mjs';
import { browserRepairBuilder, browserRepairFile, canRepairBrowser, godotRepairFile, repairAttempts, repairMinutes, validateGodotRepairPlan } from './browser-repair.mjs';
import { createModelTrial, modelTrialSpecialist, readTrialModels } from './model-trial.mjs';
import { sceneRoles } from './scene-team.mjs';
import { createStoryAudio } from './story-audio.js';
import { connectStoryFields } from './story-fields.js';
import { keptDecisions } from './kept-decisions.mjs';
import { createGitHubToolSearch, toolQuery } from './tool-search.mjs';
import { readLocalModelOptions } from './local-model-options.mjs';
import { subscriptionRegistry } from './subscriptions/registry.mjs';
import { isSubscription, launchClients } from './subscriptions/host.mjs';
import { studioOptions, openLocalStudio } from './open-local-studio.mjs';
import { supportsLimits } from './subscriptions/limits.mjs';
import { checkLeadModels, leadModels, ReviewModelsChanged, leadAssignments, unavailableNominees } from './subscriptions/lead-models.mjs';
import { confirmedModel, reviewAssignment, clientAssignments, reviewedTeam, TeamModelsChanged, verifyTeamModels } from './subscriptions/routing.mjs';
import { providerPage } from './studio-pages.mjs';
import { crewInboxPage } from './floor/inbox-page.mjs';
import { assetPage, audiencePage, blenderModelsPage, blenderShotsPage, browserAssetsPage, browserQaPage, catalogPage, charactersPage, communityPage, contentPage, councilPage, creatorLeaderboardPage, cutPage, joinPage, recutPage, bloodshotPage, projectFootagePage, roughCutPage, playableDetailPage, editComparisonPage, editorRegressionPage, errorPage, findingPage, libraryPage, marketingPage, missionIndex, missionPage, clarificationPage, moderationPage, playPage, playableFilmPage, playableTeaserPage, previewPage, productionDebriefPage, projectDecisionsPage, projectPage, publicRelease, sessionsPage, signInPage, sourceReviewPage, exitRetestPage, specialistConversationPage, specialistDirectory, specialistOpinionPage, spotlightPage, spotlightRoundPage, steamKitPage, steamReviewPage, studioHome, floorPage, responsibilityPage, studioSpotlightPage, transcriptPage, voiceTakesPage, watchPage, workbenchPage } from './studio-pages.mjs';
import { shotPageStyle } from './shot-page.mjs';
import { directShot } from './shot-route.mjs';
import { moveRoute } from './moves/route.mjs';
import { referenceRoute } from './references/route.mjs';
import {registerRoute} from './register/route.mjs';
import {takeTrials} from './register/take-trial.mjs';
import {takeRoute} from './register/takes-route.mjs';
import {readingPicker} from './worlds/reading-page.mjs';
import {worldPage,worldStudio} from './worlds/page.mjs';
import {matchRoute} from './register/matches-route.mjs';
import { serveShotReview,shotRoute as sourceShotRoute } from './shot-review/route.mjs';
import { sourceShotPage } from './studio-pages.mjs';
import {serveLook} from './look/route.mjs';
import {serveSheets} from './sheets/route.mjs';
import {serveSystems} from './systems/route.mjs';
import {serveStageCrew} from './figure/stage-crew-route.mjs';
import {rigModules} from './figure/rig-modules.mjs';
import {stageLibraries} from './figure/stage-libraries.mjs';
import {serveBranchFilm} from './figure/branch-route.mjs';
import {pitchDestination,entranceScript} from './workspace/entrance.mjs';
import {branchPage} from './studio-pages.mjs';
import {insidePage} from './studio-pages.mjs';
import {onLocation} from './levels/film-return.mjs';
import {serveFilmStage} from './figure/stage-route.mjs';
import {serveShot} from './figure/shot-route.mjs';
import {serveAtlas} from './figure/atlas-route.mjs';
import {serveHighlight} from './encounter/clip-route.mjs';
import {serveReplay} from './encounter/replay-route.mjs';
import {landscapeMovie} from './landscape/movie-route.mjs';
import {walkHTML,handoffHTML,raceHTML} from './landscape/portable.mjs';
import {releaseGame as releaseLandscape} from './figure/game-release.mjs';
import {landscapeRuntime,blenderRuntime} from './landscape/runtime.mjs';
import {createPerformanceExporter} from './figure/stage-blender.mjs';
import {createLandscapeExporter,downloadBlend} from './landscape/native.mjs';
import {requestLand,requestKeys as landscapeKeys,cameraKeys as moveKeys} from './landscape/crew.mjs';
import {serveLevel} from './levels/route.mjs';
import {serveEncounter} from './encounter/route.mjs';
import {serveFigure,serveGame} from './figure/route.mjs';
import {serveCels} from './cels/route.mjs';
import {servePlanes} from './multiplane/route.mjs';
import {serveChoice as servePlaneChoice} from './multiplane/play-route.mjs';
import {planesPage,planeChoicePage} from './studio-pages.mjs';
import {landscapePage,systemsPage,reelPage,celPage,actorPage,actorShotPage,filmStagePage,stageCrewPage,actorGamePage,actorAtlasPage,levelPage,encounterPage,replayPage,highlightPage,lookPage,designPage,workspacePage} from './studio-pages.mjs';
import {serveWorkspace} from './workspace/route.mjs';
import {scopeJump,withJump,jumpScript} from './workspace/jump-host.mjs';
import {serveCoverTrials} from './covers/route.mjs';
import {artPath,serveHomeArt} from './floor/art-route.mjs';
import {titlePath,serveTitles} from './titles/route.mjs';
import { serveFrameNotes } from './frame-notes/route.mjs';
import { serveRecordingEdit } from './edits/route.mjs';
import { editReview } from './edits/review.mjs';
import { studioWorkReview } from './creative-review.mjs';
import { reviewRoundPage } from './studio-pages.mjs';
import { reviewRoundRoute,serveRound } from './review-rounds/route.mjs';
import { crewReviewPage } from './studio-pages.mjs';
import { crewReviewRoute,serveCrewReview } from './crew-review/route.mjs';
import { responsibilityRoute,serveResponsibility } from './responsibilities/route.mjs';
import { serveMotion,motionRoute } from './motion/route.mjs';
import { fontUrls,readFont } from './motion/fonts.mjs';
import { motionModules } from './motion/manifest.mjs';
import { serveStoryLab,storyLabRoute,sceneModules } from './story-lab/route.mjs';
import { serveDirector,directorRoute } from './director/route.mjs';
import { directorPage } from './studio-pages.mjs';
import { serveManuscript,manuscriptRoute } from './manuscript/route.mjs';
import { manuscriptPage,chapterReelPage } from './studio-pages.mjs';
import { reelRoute,serveReel } from './manuscript/reel-route.mjs';
import { auditionDesk,auditionRoute as characterTestRoute } from './auditions/route.mjs';
import { characterTestPage,storyLabPage,launchClipPage } from './studio-pages.mjs';
import { createStreetExporter } from './street/export.mjs';
import { photoWorker as createPhotoWorker } from './splats/photo-worker.mjs';
import { sheets as markerSheets } from './survey/target-sheets.mjs';
import { reconstructionRoute,serveReconstruction } from './reconstruction/route.mjs';
import { reconstructionWorker as createReconstructionWorker } from './reconstruction/worker.mjs';
import { roomRoute,serveRoom } from './rooms/route.mjs';
import {locationRoute,serveLocation} from './rooms/location-page.mjs';
import {walkRoute,directWalk} from './rooms/direct-page.mjs';
import { blockRoute,serveBlocks } from './blocks/route.mjs';
import { createLayoutExporter } from './rooms/export.mjs';
import { placeRoute,servePlace } from './places/route.mjs';
import { createPlaceSearch } from './places/search.mjs';
import { splatRoute,serveSplats } from './splats/route.mjs';
import { scoutRoute,serveScout } from './scout/route.mjs';
import { streetRoute,serveStreet } from './street/route.mjs';
import { streetModules } from './street/pack.mjs';
import { harborRoute,serveHarbor } from './harbor/route.mjs';
import { createHelms } from './harbor/helms.mjs';
import { partyRoute,serveParty } from './quest/party-route.mjs';
import { partyPage } from './studio-pages.mjs';
import { playerModules } from './harbor/pack.mjs';
import { harborPage,streetPage,scoutPage,splatPage,placePage,roomPage,roomComparisonPage,reconstructionPage,surveyPage,spanPage } from './studio-pages.mjs';
import { productionRoute, serveProduction } from './production/route.mjs';
import {fromPiece} from './production/starters.mjs';
import {firstPictures} from './production/first-pass.mjs';
import { serveFrameSheet } from './frames/route.mjs';
import { serveLightTable } from './light-table/route.mjs';
import {serveSoundEdit} from './sound-edit/route.mjs';
import { createFilmPrinter,filmBrowser } from './film-print/printer.mjs';
import {downloadMovie} from './portable-film.mjs';
import {compareMoments,placementOrigin} from './levels/compare-cuts.mjs';
import {canCompareMoments,planIntercut,tryIntercut,creditIntercut} from './levels/intercut.mjs';
import {savedGameSource} from './levels/player-build.mjs';
import {canCarryLevel,downloadLevelMovie} from './levels/movie.mjs';
import {createPrintIntake} from './bloodshot/print-intake.mjs';
import {createNativeFilmExport} from './levels/screening-kit.mjs';
import {downloadFilms} from './film-pack/export.mjs';
import {sceneSetRoute,serveSceneSets} from './film-pack/route.mjs';
import {downloadEnding,storyPrint} from './story-lab/ending-movie.mjs';
import { createSheetWorker } from './frames/render.mjs';
import { createTour } from './first-session.mjs';
import { frameSheetPage, productionPage, tablePage, soundEditPage } from './studio-pages.mjs';
import { createRecordingEditor } from './edits/render.mjs';
import { referenceReview } from './references/review.mjs';
import { cameraReview, checkedFrame } from './moves/review.mjs';
import { createMoveExporter } from './moves/export.mjs';
import { cameraMovesPage,shotReferencesPage,assetRegisterPage,takeLogPage,matchShotsPage,editRecordingsPage,frameNotesPage,coverTrialsPage,coverFeedbackPage,homeArtPage,openingTitlePage } from './studio-pages.mjs';
import { radioPage } from './radio-film/page.mjs';
import { radioScene } from './radio-film/scene.mjs';
import { castModule, openCasting, openPortrait } from './cast/route.mjs';
import { frameArt } from './panel-art.mjs';
import { cameraStamp, framePreview } from './panel-preview.mjs';
import { keepRehearsal } from './cast/rehearsal-library.mjs';
import { packedTake } from './cast/packed-take.mjs';
import { openPassage } from './story-passages.mjs';
import { savedPath, storyEditPage } from './story-edit-page.mjs';
import { storyCheckPage } from './story-check-page.mjs';
import { selectedReply, clarifyQuestion, clarifyKeys } from './crew-clarification.mjs';
import { carryFactPage, storyBiblePage } from './story-bible-page.mjs';
import { privateComparison } from './cast/input-view.mjs';
import { bellFile, bellPage, listeningScene } from './cast/gust.mjs';
import { spareSeat, spareFile, sparePage } from './cast/spare.mjs';
import { exerciseCrew, exerciseForm, returnKeys, returnQuestion } from './cast/gust-return.mjs';
import { openScene } from './cast/play-page.mjs';
import { openReadings } from './cast/readings-page.mjs';
import { wardrobeCss } from './cast/page.mjs';
import { auditionPage, auditionStyle, offlineAudition } from './voice-audition-page.mjs';
import { createVoiceRunner, isLocalVoice, voiceProviders, voiceScriptLimit, voiceSpecialist } from './voice-runner.mjs';
import { readVoiceRecording, voiceSeconds } from './voice-recording.mjs';
import { recordingPage } from './recording-page.mjs';
import { promoPage } from './promo-page.mjs';
import { prepareTeaserKit, teaserKitPage } from './teaser-kit-page.mjs';
import { releaseRehearsalPage, rehearsalDiscussion, rehearsalMedia, rehearsalSource } from './release-rehearsal.mjs';
import { teaserComparisonPage } from './teaser-comparison-page.mjs';
import { teaserSubject } from './teaser-responses.mjs';
import { teaserOptions } from './teaser-advice.mjs';
import { sceneTeaserPage } from './scene-teaser-page.mjs';
import { buildMoments, filmMoment, momentPath, sceneToken } from './scene-teaser.mjs';
import { iconDesign, iconSize, iconLabel, renderIcon, symbols } from './icon-workshop.mjs';
import { iconPage, iconStyle } from './icon-page.mjs';
import { iconPack } from './icon-pack.mjs';
import { createPolyHaven, stationMaterial } from './poly-haven.mjs';
import { createEarshotRunner } from './earshot-runner.mjs';
import { pairStamp } from './effect-missions.mjs';
import { listeningFields } from './effect-review.mjs';
import { effectBriefPage, effectAuditionPage, listeningPanel } from './effect-page.mjs';
import { createLyriaRunner } from './lyria-runner.mjs';
import { createTripoRunner } from './tripo-runner.mjs';
import { createHiggsfieldRunner } from './higgsfield-runner.mjs';
import { createSorceressRunner } from './sorceress-runner.mjs';
import { createGoogleImageRunner } from './google-image-runner.mjs';
import { createFlowIntake, createGenieIntake } from './google-media-intake.mjs';
import { createEarthIntake } from './google-earth.mjs';
import { createBlenderSequenceIntake } from './blender-sequence.mjs';
import { createTerrainIntake, terrainDownloadModes } from './terrain-intake.mjs';
import { createCityIntake } from './city-intake.mjs';
import { createNedoIntake, nedoSurfaceLimit } from './nedo-intake.mjs';
import { pinNedoAnimation } from './nedo-runtime-pin.mjs';
import { stageGodotFitting, stageLiveFitting, stageUnityFitting, stageUnrealFitting } from './nedo-live-build.mjs';
import { createNedoRunner, nedoSpecialist } from './nedo-runner.mjs';
import { buildEnvironmentKit, environmentInput } from './environment-kit.mjs';
import { rebuildRescue, retimeFlight, stageThreeEnvironment } from './environment-three.mjs';
import { editShotPage, flightReportPage, improvePlaytestPage, rescueReportPage } from './studio-pages.mjs';
import { moveCrew, rehearseRescue } from './rescue-rehearsal.mjs';
import { rescueForm } from './rescue-rules.mjs';
import { flightPaces, rehearseFlight } from './flight-rehearsal.mjs';
import { checkFlightRuntime, checkRescueRuntime } from './flight-runtime.mjs';
import { withPinnedEnvironment } from './environment-source.mjs';
import { cameraExport, cameraScene, flightInputs, hasFlightCourse, hasRescue, hasSeaLaunch, seaInputs } from './flight-source.mjs';
import { stageGodotFlight, stageGodotLaunch } from './godot-flight.mjs';
import { downloadStoryProject, storyProject } from './story-project.mjs';
import { controlDebriefForm, debriefSource, observationKeys } from './control-feedback.mjs';
import { controlFiles } from './control-measure.mjs';
import { writeProjectZip } from './library-kit.mjs';
import { stageUnityEnvironment } from './environment-unity.mjs';
import { stageUnrealEnvironment } from './environment-unreal.mjs';
import { downloadTarget } from './engine-releases.mjs';
import { maxLandscapeTiles } from './environment-landscape.mjs';
import { createSomaIntake } from './soma-motion.mjs';
import { trailerRoute, serveTrailer } from './playtest-trailers/route.mjs';
import { createTrailerPrinter } from './playtest-trailers/print.mjs';
import { playtestTrailerPage } from './studio-pages.mjs';
import { createGameplayIntake } from './gameplay-footage.mjs';
import { createPlaytestFootage } from './playtest-footage.mjs';
import { createAndroidBundles } from './android-bundle.mjs';
import { createAndroidBundleTestTools } from './android-bundle-splits.mjs';
import { createAndroidApks } from './android-apk.mjs';
import { mappedAndroidRevision } from './godot-android-receipt.mjs';
import { canRunAndroidStartup, createAndroidStartupRunner } from './android-startup.mjs';
import { createAppleDistribution } from './apple-distribution.mjs';
import { createGooglePlayDistribution } from './google-play-distribution.mjs';
import { announcementEditPage, announcementPage, artDirectionPage, artGenerationPage, artReviewPage, candidateReviewPage, cityPage, comparisonIndex, comparisonPage, creatorEditPage, earthCamerasPage, flowMediaPage, gameDesignPage, geniePlaythroughPage,
  feedbackInboxPage, feedbackThreadPage, filmPathsPage, filmRehearsalPage, gameplayPage, higgsfieldShotsPage, launchPlanPage, listingPreviewPage, modelTrialPage, musicPage, soundEffectsPage, materialsPage,
  canvasQuestionPage, canvasReplyPlanPage, environmentPage, kimodoGenerationPage, motionbricksTransitionPage, nedoPage, releaseHistoryPage, somaMotionPage, capturePerformancePage, storyboardListPage, productionPermissions, rehearsalPage, stageTeamForm, storyboardPage, storyboardRenderPage, terrainPage, toolSearchPage, tripoModelsPage } from './studio-pages.mjs';
import { createWebBuilds, downloadWebBuild, serveRehearsal, webBuildFingerprint } from './web-build.mjs';
import { createWorkbenchFiles, findingForm } from './workbench-files.mjs';
import { maxInspectionImageBytes } from './raster-image.mjs';
import { openingStarts } from './workspace/opening-crew.mjs';
import { technicalStarts } from './workspace/technical-crews.mjs';
import {compareRehearsals} from './option-comparison.mjs';
import { canvasRehearsal } from './canvas-rehearsal.mjs';
import { liveCanvasPage, liveCanvasFeed, workingPanel, crewUpdate, crewReports } from './live-canvas-page.mjs';
import { filmScene, playableScenes, gameScenes, gameScreeningPath } from './saved-scenes.mjs';
import { rehearsalMoments } from './rehearsal-review.mjs';
import { crewComparisonPanel, crewVerdictPanel, productionTrialPanel, rehearsalPanel, rehearsalThread, reviewLink } from './rehearsal-panel.mjs';
import { publicTopic, researchFields } from './engine-research.mjs';
import { fetchEngineRelease } from './engine-release-reader.mjs';
import { readControlReference } from './control-reference.mjs';
import { readTimingReference } from './engine-timing-reference.mjs';
import { issueSources, readIssue, searchIssues } from './engine-issues.mjs';
import { clueSummary, ideaPage, storyEditorPage, videoIdeaPage, writingSummary } from './idea-page.mjs';
import { openingCut } from './production/openings.mjs';
import { isFerryBrief, firstSequence, firstStory } from './idea-rehearsal.mjs';
import { ideaAction, ideaDiscussion, ideaDestinations, ideaPath, ideaRoom, meetingReport, planReport } from './idea-room.mjs';
import { firstDiscussionCopy } from './production/discussion.mjs';
import { canvasTeamDecisions, projectDiscussion, projectTeam } from './project-team.mjs';
import { firstChoicePage, planStagePage } from './plan-stage-page.mjs';
import { stagePlacements } from './plan-stage.mjs';
import { cutListeningPage, listeningStyle, offlineListening, soundComparison, verifiedRecording } from './sound-comparison.mjs';
import { soundRoomPage } from './sound-room-page.mjs';
import { exitChange, matchingPreview, originalExit, repairContext, restoreScenes } from './return-retest.mjs';
import { cinematicSource, cinematicScenes, cinematicReview, checkedGameEvent, rehearsalEntry, sceneRehearsal, assembleCinematics, assembleReturnPair, assembleReturnCue, returnPlan, returnProposal, revisedScene } from './game-cinematics.mjs';
import { cueLine, returnSounds } from './transition-cues.mjs';
import { cinematicPage, gameScenePage, returnSetupPage } from './cinematic-page.mjs';
import { creativeGuides, transitionTeam } from './creative-guide.mjs';
import { crewPlanner } from './crew-planner.mjs';
import { observationQuestion } from './team-check.mjs';
import {playerStyle} from './bloodshot/detail-player.mjs';
import {printStyle} from './bloodshot/surface-player.mjs';
import {choiceStyle} from './film-pack/choice-body.mjs';
import {pathStyle} from './film-pack/play-crossing.mjs';
import {servePose} from './bloodshot/pose-route.mjs';
import {motionTools} from './bloodshot/direct.mjs';
import {serveCamera} from './bloodshot/take-route.mjs';
import {servePlayable} from './bloodshot/detail-route.mjs';
import { serveBloodshot } from './bloodshot/route.mjs';
import { defaultEditRate } from './joins/timing.mjs';
import { measuredFilm, reviewRoute } from './review-copy/route.mjs';
import { reviewKind } from './review-copy/game.mjs';
import { finishRoute } from './review-copy/finish.mjs';
import {noteCheckRoute} from './review-copy/check-page.mjs';
import { editorialQuestion, filmComparisonTime, timelineKey } from './film-feedback.mjs';
import { canRepairPrototype, repairablePrototype } from './prototype-repair.mjs';
import { editablePrototype } from './prototype-edit.mjs';
import { editStory, isStoryBuild, readStory, storyPlayerVersion, storyRehearsal } from './story-game.mjs';
import { courierOf } from './sky-courier.mjs';
import { isThreeGame, threeGame } from './three-game.mjs';
import { threeStarters } from './three-starters.mjs';
import { copyReviewPage, invitationPage, releaseStep } from './studio-pages.mjs';

const stylesheet = await readFile(new URL('./gamebrain.css', import.meta.url), 'utf8') + '\n' +
  wardrobeCss + '\n' + listeningStyle + '\n' + iconStyle + '\n' + auditionStyle + '\n' + shotPageStyle + '\n' +
  await readFile(new URL('./flight-report.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./moves/editor.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./references/editor.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./worlds/style.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./register/page.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./responsibilities/crew.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./workspace/entrance.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./crew-review/review.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./review-rounds/rounds.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./street/player.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./scout/scout.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./reconstruction/reconstruction.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./survey/survey.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./steam-review/style.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./rooms/rooms.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./places/places.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./splats/splats.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./street/editor.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./floor/floor.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./playtest-trailers/trailer.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./opening-check.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./motion/launch.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./shot-review/shots.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./edits/editor.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./workspace/jump.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./encounter/qa.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./encounter/clip.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./encounter/replay.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./quest/style.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./quest/party.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./voxel/style.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./life/style.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./landscape/trip.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./landscape/style.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./levels/style.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./levels/photo.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./range/style.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./encounter/encounter.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./figure/atlas.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./figure/game.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./figure/stage-review.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./earth-preview.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./figure/branch.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./figure/inside.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./figure/stage.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./figure/shot.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./figure/style.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./floor/inbox.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./floor/project.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./review-copy/finish.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./floor/artwork.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./titles/style.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./workspace/meeting.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./workspace/correction.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./workspace/brief-check.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./workspace/style.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./rule-lab/style.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./exposure/style.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./set-lab/style.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./rule-lab/play.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./rule-lab/review.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./workspace/conversation.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./workspace/lineup.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./workspace/staff.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./workspace/crew-history.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./workspace/studio-call.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./workspace/lead-reviews.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./workspace/crew-work.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./workspace/crew-desk.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./workspace/timing.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./workspace/producer.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./workspace/collect.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./workspace/sheet.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./workspace/cue.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./workspace/reading.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./systems/style.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./systems/reel.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./workspace/drawing-notes.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./cels/style.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./multiplane/style.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./multiplane/play.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./look/style.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./look/light-review.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./look/sample-colors.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./sheets/style.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./covers/style.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./frame-notes/style.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./auditions/auditions.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./story-lab/stage.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./story-lab/place-player.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./story-lab/place-studio.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./story-lab/lab.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./story-lab/paths.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./story-lab/moment.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./story-lab/first-look.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./director/story.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./director/desk.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./manuscript/beat.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./manuscript/outline.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./manuscript/progress.css', import.meta.url), 'utf8') + '\n' +
  playerStyle+printStyle+'\n'+await readFile(new URL('./bloodshot/detail.css',import.meta.url),'utf8')+'\n'+
  await readFile(new URL('./assembly/recut.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./assembly/desk.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./assembly/footage.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./content-shelf.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./bloodshot/lettering.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./bloodshot/desk.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./bloodshot/surface.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./bloodshot/pose.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./joins/desk.css',import.meta.url),'utf8') + '\n' +
  await readFile(new URL('./screenplay/sequence.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./screenplay/desk.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./manuscript/find.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./manuscript/continuity.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./manuscript/promises.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./manuscript/look.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./manuscript/narration.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./match-voice.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./manuscript/desk.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./manuscript/draft.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./harbor/player.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./production/openings.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./production/editor.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./production/cast.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./production/audience.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./frames/editor.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./light-table/editor.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./sound-edit/editor.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./rescue-report.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./workspace/role-work.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./team-room.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./screen-practice.css', import.meta.url), 'utf8') + '\n' +
  choiceStyle+pathStyle+await readFile(new URL('./film-pack/choice.css',import.meta.url),'utf8')+'\n'+
  await readFile(new URL('./film-pack/editor.css', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./score.css', import.meta.url), 'utf8');
const canvasStyle = await readFile(new URL('./live-canvas.css', import.meta.url), 'utf8');
const canvasScript = await readFile(new URL('./live-canvas-browser.js', import.meta.url), 'utf8');
const copyReviewScript = await readFile(new URL('./copy-review-browser.js', import.meta.url), 'utf8');
const findingScript = await readFile(new URL('./workbench-browser.js', import.meta.url), 'utf8');
const sourcePickerScript = await readFile(new URL('./source-picker.js', import.meta.url), 'utf8');
const previewProgressScript = await readFile(new URL('./preview-progress.js', import.meta.url), 'utf8');
const gameplayScript = await readFile(new URL('./gameplay-browser.js', import.meta.url), 'utf8');
const cameraCrewScript = await readFile(new URL('./camera-crew-browser.js', import.meta.url), 'utf8');
const filmProgressScript = await readFile(new URL('./film-progress.js', import.meta.url), 'utf8');
const outcomeReplayScript = await readFile(new URL('./film-outcome-browser.js', import.meta.url), 'utf8');
const filmMomentScript = await readFile(new URL('./film-moment.js', import.meta.url), 'utf8');
const stageScripts = new Map(await Promise.all(['stage-scene.js', 'stage-sound.mjs', 'crew-search.mjs', 'crew-destinations.mjs', 'review-destinations.mjs', 'skill-checks.mjs', 'skill-replay.mjs', 'skill-hear.mjs', 'skill-traces.mjs', 'skill-frame-strip.mjs', 'skill-sheet.mjs', 'skill-cut.mjs', 'screen-practice-player.mjs', 'crew-file.mjs', 'crew-walk.mjs', 'crew-jobs.mjs', 'crew-situations.mjs', 'team-builder.mjs', 'team-room.js', 'score-player.js', 'stage-player.js', 'replay-render.js', 'crew-comparison.js', 'rehearsal-crew.js', 'plan-stage-player.js',
  'earth-preview.mjs','earth-tracking.mjs','terrain-framing.mjs','terrain-map.mjs',
  'field-guide.mjs', 'field-guide-browser.mjs', 'pitch-crew-browser.mjs', 'canvas-crew-book.mjs', 'canvas-rehearsal-browser.mjs', 'option-comparison-browser.mjs', 'selected-replies-browser.mjs', 'reply-trial-browser.mjs',
  'film-pack/editor.js','film-pack/choice-editor.mjs','film-pack/choice-player.mjs',
  'film-pack/choice-install.mjs','film-pack/choice-body.mjs','film-pack/play-crossing.mjs',
  'film-pack/crossing.mjs','bloodshot/print-game.mjs','film-pack/portable-player.mjs',
  'moves/editor.js','moves/path.mjs','moves/stage.mjs','moves/still.js',
  'references/editor.js','references/codes.mjs','references/mentions.js','references/rules.js','references/plan.mjs','register/page.js','register/takes.js','register/transport.mjs','register/strip.mjs','register/changes.mjs','register/take-replies.js','register/play-take.js','register/inspect.js','register/footage.js','register/look.mjs','register/takes.css','register/matches.js','register/matches.css','register/keepers.js','register/keepers.css','register/appearances.mjs','register/screen-check.js',
  'environment-plants.mjs','landscape/camera.mjs','landscape/grid.mjs','landscape/heightmap.mjs','landscape/plan.mjs',
  'landscape/trip.mjs','landscape/ride-desk.mjs','landscape/ride-reel.mjs','landscape/replay-desk.mjs','landscape/edit-angles.mjs','landscape/studio-trip.mjs','landscape/replay-writer.mjs','landscape/rally.mjs','landscape/skimmer.mjs','landscape/opening-player.mjs','landscape/trip-controls.mjs','landscape/meeting.mjs','landscape/partner.mjs','landscape/escort.mjs','landscape/stride.mjs','landscape/traveller.mjs','landscape/shots.mjs','landscape/shot-desk.mjs','landscape/move-design.mjs','landscape/camera-proposals.mjs','landscape/traversal.mjs','landscape/compass.mjs',
  'landscape/versions.mjs','landscape/movie-client.mjs','landscape/brief.mjs','landscape/mesh.mjs','landscape/ground-color.mjs','landscape/kit.mjs','landscape/model.mjs','landscape/surfaces.mjs','landscape/canopy.mjs','landscape/light.mjs','landscape/scene.mjs','landscape/direction.mjs','landscape/finish-client.mjs','landscape/client.mjs',
  'blocks/volume.mjs','blocks/palette.mjs','blocks/surface.mjs','blocks/vox.mjs',
  'quest/track.mjs','quest/rules.mjs','quest/replies.mjs','quest/portrait.mjs','quest/reply-client.mjs','quest/reply-booth.mjs','quest/reply-sources.mjs','quest/cast-room.mjs','quest/rehearse.mjs','quest/atlas.mjs','quest/play.mjs','quest/client.mjs','quest/story-client.mjs','quest/interlude.mjs',
  'quest/roads.mjs','quest/journey.mjs','quest/terrain.mjs','quest/scene.mjs','quest/arrival.mjs','quest/costume.mjs','quest/cast-client.mjs',
  'quest/party-rules.mjs','quest/party-client.mjs',
  'quest/party-roles.mjs','quest/party-setup-client.mjs',
  'quest/party-review.mjs','quest/party-review-client.mjs','quest/party-markers.mjs',
  'voxel/track.mjs','voxel/walk.mjs','voxel/scene.mjs','voxel/map.mjs','voxel/play.mjs','voxel/client.mjs',
  'life/track.mjs','life/rules.mjs','life/residents.mjs','life/home.mjs','life/scene.mjs','life/play.mjs','life/client.mjs','levels/files.mjs','levels/photo-client.mjs','levels/photo.mjs','levels/direction-client.mjs','levels/color-client.mjs',
  'levels/tile-grid.mjs','range/track.mjs','range/physics.mjs','range/art.mjs','range/palette.mjs',
  'range/architecture.mjs','range/guide.mjs','range/play.mjs','range/input.mjs','range/scene.mjs',
  'patrol/crossing.mjs','patrol/play.mjs','patrol/art.mjs','patrol/track.mjs','patrol/physics.mjs',
  'levels/watch.mjs','levels/offline.mjs','levels/team-play-client.mjs',
  'levels/player-roles.mjs','levels/player-actions.mjs','levels/player-client.mjs','levels/player-stage.mjs',
  'levels/actor-client.mjs','levels/action-id.mjs','levels/player-drawing.mjs','levels/play-loop.mjs','levels/film.mjs','levels/cue-player.mjs','levels/cue-editor.mjs','levels/hint-editor.mjs','levels/hint-player.mjs','levels/crossing.mjs','levels/client.mjs','levels/play.mjs','levels/physics.mjs','levels/track.mjs','levels/art.mjs',
  'encounter/clip.mjs','encounter/clip-sound.mjs','encounter/clip-frame.mjs','encounter/clip-client.mjs',
  'encounter/capture.mjs','encounter/replay.mjs','encounter/replay-client.mjs',
  'encounter/client.mjs','encounter/play.mjs','encounter/player.mjs','encounter/rules.mjs','encounter/paint.mjs','encounter/rival.mjs',
  'figure/atlas-client.mjs','figure/atlas-frame.mjs','figure/atlas.mjs',
  'figure/payoff-roles.mjs','figure/payoff-client.mjs',
  'figure/branch-client.mjs','figure/branch-captions.mjs','figure/branch-rules.mjs','figure/branch-memory.mjs',
  'figure/inside-voice.mjs','figure/inside-recordings.mjs','figure/inside-table.mjs','figure/inside-guide.mjs','figure/inside-drafts.mjs',
  'figure/inside-team.mjs','figure/inside-cast.mjs','figure/inside-editor.mjs','figure/inside-player.mjs','figure/inside-story.mjs','figure/inside-frame.mjs','figure/inside-talk.mjs','figure/inside-rules.mjs',
  'figure/visit-team-client.mjs','figure/game-client.mjs','figure/game-motion.mjs','figure/game-visit.mjs','figure/conversation.mjs','figure/game-scene.mjs','figure/game-garden.mjs','figure/garden-layout.mjs',
  'figure/stage-review.mjs','figure/stage-options.mjs','figure/stage-effects.mjs','figure/stage-dialogue.mjs','figure/stage-design.mjs',
  'figure/stage-recorder.mjs','figure/stage-capture.mjs',
  'figure/stage-reading-client.mjs','figure/stage-arrange.mjs','figure/stage-acting.mjs','figure/stage-acting-client.mjs',
  'figure/stage-invite-client.mjs','figure/stage-rehearsal-client.mjs',
  'figure/stage-cues.mjs','figure/stage-cue-client.mjs','figure/signals.mjs',
  'encounter/sounds.mjs','encounter/live-sound.mjs',
  'figure/speech-shapes.mjs','figure/stage-voice.mjs','figure/stage-listen.mjs','figure/stage-voice-client.mjs',
  'figure/stage.mjs','figure/stage-optics.mjs','figure/stage-optics-client.mjs','figure/stage-focus.mjs','figure/stage-roll.mjs','figure/stage-cut-check.mjs','figure/stage-choice.mjs','figure/camera-return.mjs','figure/stage-client.mjs','figure/canvas-direction-client.mjs','figure/stage-look-wall.mjs','figure/stage-finish-client.mjs','figure/stage-frame.mjs','figure/stage-blocking.mjs','figure/stage-site.mjs','figure/stage-ground.mjs','figure/stage-landscape.mjs','figure/stage-set.mjs','figure/stage-dressing.mjs','figure/stage-floor.mjs','figure/stage-furniture.mjs','figure/stage-props-client.mjs','figure/choice-layout.mjs','figure/set-direction.mjs','figure/stage-insert.mjs','figure/stage-insert-client.mjs','figure/stage-angle.mjs','figure/stage-style.mjs','figure/stage-material.mjs','figure/stage-photo.mjs','figure/stage-model.mjs','figure/stage-model-client.mjs','figure/stage-foreground-client.mjs',
  'figure/shot-client.mjs','figure/shot-frame.mjs','figure/shot.mjs',
  ...rigModules.map(name=>'figure/'+name+'.mjs'),
  'figure/crew-client.mjs','figure/pose-focus.mjs','figure/pose-crew-client.mjs','figure/client.mjs',
  'figure/fitting-room.mjs','figure/cast-fitting.mjs','figure/fit-client.mjs','figure/fitting-sheet.mjs','figure/study-client.mjs','figure/pose-client.mjs','figure/compare-client.mjs',
  'workspace/transfer-review-client.mjs','workspace/step-brief-client.mjs','workspace/step-brief.mjs','workspace/pattern-client.mjs','workspace/check-brief.mjs','workspace/check-client.mjs','workspace/collect-client.mjs','workspace/compare-client.mjs','workspace/producer-client.mjs','workspace/rehearsal-client.mjs','workspace/pulse-client.mjs','workspace/paths.mjs','workspace/screen.mjs','workspace/lineup-client.mjs','workspace/lineup-editors-client.mjs','workspace/order-file.mjs','workspace/draft-round.mjs',
  'workspace/staff-list.mjs','workspace/staff-client.mjs','workspace/studio-call-client.mjs',
  'workspace/lead-reviews-client.mjs','workspace/crew-history-client.mjs',
  'workspace/crew-choices.mjs','workspace/crew-work-client.mjs','workspace/crew-desk-client.mjs',
  'scene-assignment.mjs','game-assignment.mjs','skill-first-check-topics.mjs','bloodshot/craft.mjs',
  'workspace/precise.mjs','workspace/precise-client.mjs',
  'workspace/timing.mjs','workspace/timing-client.mjs','workspace/timing-clip.mjs','workspace/timing-strip.mjs',
  'crew-matches.mjs','workspace/team-matches.mjs','workspace/genre-teams.mjs','workspace/style-teams.mjs','workspace/starting-teams.mjs','workspace/starting-teams-client.mjs',
  'rule-lab/evidence.mjs','rule-lab/starter.mjs','rule-lab/tune.mjs',
  'workspace/study-edit-client.mjs',
  'workspace/editor-references-client.mjs',
  'workspace/study-crew-client.mjs','workspace/study-options.mjs',
  'workspace/study-client.mjs','workspace/study-pair.mjs','exposure/sheets.mjs','exposure/draw.mjs',
  'exposure/art-model.mjs','exposure/drawing-notes.mjs','exposure/art-desk.mjs','exposure/registration.mjs',
  'exposure/settings.mjs','exposure/editor.mjs','exposure/client.mjs','exposure/writer.mjs','exposure/pinned.mjs','exposure/shot-shelf.mjs','exposure/shot-review.mjs',
  'set-lab/outline.mjs','set-lab/outline-panel.mjs',
  'set-lab/plan.mjs','set-lab/district.mjs','set-lab/geometry.mjs','set-lab/client.mjs','set-lab/preview.mjs',
  'rule-lab/review-client.mjs','rule-lab/summary.mjs',
  'rule-lab/cuts.mjs',
  'rule-lab/boot.mjs','rule-lab/play.mjs','rule-lab/scene.mjs',
  'rule-lab/client.mjs','rule-lab/visuals.mjs','rule-lab/checks.mjs','rule-lab/boards.mjs','rule-lab/journeys.mjs',
  'workspace/subtitle-file.mjs','workspace/cue-client.mjs','workspace/caption-text.mjs','workspace/screen-cues.mjs','workspace/cue-monitor.mjs',
  'workspace/wording.mjs','workspace/correction-client.mjs','workspace/playback-client.mjs','workspace/brief-check-client.mjs','workspace/client.mjs','workspace/connections/picker.mjs','workspace/connections/preview.mjs','workspace/meeting-client.mjs','workspace/conversation-client.mjs','workspace/menu-hints.mjs','workspace/choice-client.mjs','workspace/deliveries.mjs','workspace/write-copy.mjs','workspace/card-preview.mjs','workspace/try-trailer.mjs','workspace/card-layout.mjs','workspace/reading.js','workspace/critique-client.mjs',
  'systems/reel-client.mjs','systems/reel-finish.mjs','systems/reel.mjs','systems/reel-frame.mjs',
  'systems/client.mjs','systems/rules.mjs','systems/starters.mjs','systems/search.mjs','systems/loops.mjs','systems/rebalance.mjs','systems/check.mjs',
  'systems/pieces.mjs','systems/design.mjs','systems/play.mjs','systems/compare.mjs','systems/changes.mjs',
  'multiplane/play-client.mjs','multiplane/play.mjs','multiplane/choice.mjs',
  'workspace/drawing-notes-client.mjs',
  'multiplane/crew-client.mjs','multiplane/crew-key.mjs','multiplane/image.mjs',
  'multiplane/client.mjs','multiplane/model.mjs','multiplane/plates.mjs','multiplane/frame.mjs','multiplane/files.mjs','multiplane/session.mjs',
  'cels/compare.mjs','cels/duet.mjs','cels/inbetweens.mjs','cels/acting.mjs','cels/blocking.mjs','cels/cast-drawing.mjs',
  'cels/client.mjs','cels/places.mjs','cels/study.mjs','cels/movie.mjs','cels/target.mjs','cels/model.mjs','cels/paint.mjs','cels/draw.mjs','cels/project.mjs','cels/timeline.mjs','cels/export.mjs',
  'workspace/setting-client.mjs','workspace/guide-settings.mjs','workspace/play-coach.mjs','look/ask.mjs','look/client.mjs','look/palette-roles.mjs','look/try.mjs','look/profiles.mjs','look/grade.mjs','look/monitor.mjs','look/light-channel.mjs','still-channel.mjs','look/reference-lines.mjs','look/light-meters.mjs','look/light-repair.mjs','look/light-review.mjs','look/still-direction.mjs','look/clip-player.mjs','look/clip-export.mjs','look/clip-writer.mjs','look/sample-colors.mjs','look/frame-colors.mjs','look/study.mjs','look/artwork.mjs','look/passes.mjs','look/ensemble.mjs','look/direct.mjs',
  'titles/client.mjs','titles/model.mjs','titles/paint.mjs','titles/motion.mjs','titles/movie-client.mjs',
  'floor/art-client.mjs','floor/capture-client.mjs','covers/client.mjs','covers/model.mjs','covers/picture.mjs','covers/feedback.mjs','covers/feedback-client.mjs','covers/compose-feedback.mjs',
  'frame-notes/client.mjs','frame-notes/notes.mjs','frame-notes/draw.mjs','frame-notes/transport.mjs','frame-notes/exchange.mjs','frame-notes/cover-still.mjs','frame-notes/match.mjs',
  'edits/editor.js','edits/timeline.mjs','edits/labels.mjs','edits/lettering.mjs','edits/label-editor.mjs','edits/monitor.js','edits/pauses.mjs',
  'edits/listen.mjs','edits/listen-samples.mjs','edits/channels.mjs','edits/channel-review.mjs',
  'shot-review/client.mjs',
  'auditions/client.mjs','auditions/rules.mjs','auditions/playback.mjs',
  'floor/client.mjs','workspace/role-paths-client.mjs','crew-review/filter.js','idea-specialist.js','review-rounds/player.js', 'playtest-trailers/client.js', 'opening-check.js',
  ...motionModules.map(file=>'motion/'+file),'motion/client.mjs',
  'film-print/controls.mjs','places/client.mjs',
  'steam-review/client.mjs','steam-review/files.mjs','steam-review/form.mjs',
  ...['client','draft','frame','photo','plate','plot','passage','retakes','angle-client','span','span-client','target-client','entry-client','object-client','cards','print'].map(file=>'survey/'+file+'.mjs'),
  ...['client','compare','difference','inspection','upload','guide','practice'].map(file=>'reconstruction/'+file+'.mjs'),
  ...['client','plan','practice','daylight','sky-client','camera-fit','camera-match','match-frame','camera-inspection','camera-team','geometry','navigation','map','controls','world','surface','furnish','shell','mesh','correction','compare-client','closeup','kit-client','prop-client','prop-file','shot-edit','film-client','mark','mark-client','ink','join','join-map','join-client'].map(file=>'rooms/'+file+'.mjs'),
  ...sceneModules.map(file=>'story-lab/'+file),'story-lab/client.mjs','story-lab/scene.mjs',
  'story-lab/place-client.mjs','story-lab/place-rules.mjs',
  'story-lab/paths-client.mjs','story-lab/path-player.mjs','story-lab/transition-client.mjs',
  'story-lab/reader-rehearsal.mjs','story-lab/reading-edit.mjs',
  'story-lab/sketch.mjs','story-lab/canvas-lines-client.mjs','story-lab/moment-client.mjs','story-lab/moment-desk.mjs','story-lab/short-client.mjs',
  'story-lab/first-look.mjs','story-lab/first-client.mjs','story-lab/first-player.mjs','story-lab/first-picture.mjs',
  'story-lab/first-controls.mjs','story-lab/first-file.mjs','story-lab/first-desk.mjs',
  'story-lab/first-cut.mjs','story-lab/first-download.mjs','story-lab/film-times.mjs',
  'story-lab/what-if.mjs','story-lab/draft-file.mjs','story-lab/compare.mjs','story-lab/movie-client.mjs','story-lab/join-client.mjs','story-lab/cut-client.mjs','story-lab/cut-choice.mjs','story-lab/cut-check.mjs',
  'rooms/flights.mjs','rooms/stair-walk.mjs','rooms/stair-mesh.mjs','rooms/landing-map.mjs','rooms/location-view.mjs','rooms/location-client.mjs','rooms/location.css','rooms/direct-walk.mjs','rooms/direct-film.mjs','rooms/location-route.mjs',
  'rooms/story-path.mjs','rooms/story-stage.mjs','rooms/tide-action.mjs','rooms/tide-time.mjs','rooms/tide-vessel.mjs','rooms/visit-input.mjs','rooms/visit-plan.mjs',
  'screenplay/sequence-client.mjs','screenplay/sequence-plan.mjs','screenplay/breakdown-client.mjs','screenplay/asset-client.mjs',
  'bloodshot/word-lock.mjs','bloodshot/detail-team.mjs','bloodshot/detail-desk.mjs','bloodshot/detail-editor.mjs','bloodshot/detail-path.mjs','bloodshot/detail-window.mjs','bloodshot/detail-export.mjs','bloodshot/detail-player.mjs','bloodshot/follow-window.mjs',
  'bloodshot/inspect-client.mjs','bloodshot/observation.mjs','bloodshot/clip-start.mjs','bloodshot/crop-start.mjs','bloodshot/track-review.mjs',
  'bloodshot/reframe.mjs','bloodshot/camera-editor.mjs',
  'bloodshot/foreground.mjs','bloodshot/foreground-editor.mjs',
  'bloodshot/surface-editor.mjs','bloodshot/surface-ink.mjs','bloodshot/artwork.mjs',
  'bloodshot/surface-movie.mjs','bloodshot/print-host.mjs','bloodshot/native-print.mjs','bloodshot/surface-writer.mjs',
  'bloodshot/film-frames.mjs','bloodshot/lettering.mjs','bloodshot/lettering-writer.mjs','bloodshot/lettering-motion.mjs',
  'bloodshot/caption-copy.mjs','bloodshot/lettering-cut.mjs',
  'bloodshot/crew-client.mjs','bloodshot/lettering-team.mjs','bloodshot/lettering-study.mjs',
  'bloodshot/lettering-zone.mjs','bloodshot/lettering-mark.mjs',
  'bloodshot/lettering-editor.mjs','bloodshot/lettering-output.mjs',
  'bloodshot/local-open.mjs','bloodshot/lettering-package.mjs','bloodshot/lettering-open.mjs','bloodshot/lettering-resume.mjs',
  'bloodshot/print-playtest.mjs','bloodshot/print-practice.mjs',
  'bloodshot/print-window.mjs','bloodshot/surface-player.mjs','bloodshot/surface-choice.mjs','bloodshot/surface-endings.mjs',
  'bloodshot/surface-package.mjs','bloodshot/local-archive.mjs','bloodshot/surface-save.mjs','bloodshot/surface-data.mjs',
  'bloodshot/surface-open.mjs','bloodshot/surface-resume.mjs',
  'bloodshot/pose-take.mjs','bloodshot/pose-sides.mjs','bloodshot/pose-stage.mjs','bloodshot/pose-reader.mjs','bloodshot/pose-client.mjs','bloodshot/pose-adjust.mjs',
  'bloodshot/study.mjs','bloodshot/picture-client.mjs','bloodshot/light-desk.mjs','bloodshot/saved-colors.mjs','bloodshot/shot-color.mjs','bloodshot/reel.mjs','bloodshot/reel-choices.mjs','bloodshot/movie-note.mjs','bloodshot/reel-readings.mjs','bloodshot/monitor.mjs','bloodshot/compare.mjs','bloodshot/watch.mjs','bloodshot/balance-desk.mjs',
  'assembly/footage.js','assembly/contact-sheet.mjs','assembly/compare.js','assembly/bins.js','assembly/selects.mjs','assembly/plan.mjs','assembly/desk.mjs','assembly/draft-pair.js','assembly/recut.mjs','assembly/picture-pass.mjs',
  'content-shelf.mjs','content-clock.mjs','bloodshot/pulse.mjs','bloodshot/cue-desk.mjs','bloodshot/cue-track.mjs','bloodshot/cue-choice.mjs',
  'bloodshot/timing-files.mjs','bloodshot/timing-download.mjs','bloodshot/timing-engines.mjs',
  'joins/client.mjs','joins/timing.mjs','joins/screening.mjs','joins/crew-client.mjs',
  'screenplay/client.mjs','screenplay/format.mjs','screenplay/selection-client.mjs','screenplay/rewrite.mjs','screenplay/review-client.mjs',
  'manuscript/beat-client.mjs','manuscript/outline-client.mjs','manuscript/knowledge.mjs','manuscript/knowledge-client.mjs',
  'manuscript/order-client.mjs','manuscript/outline-order.mjs',
  'manuscript/continuity-client.mjs','manuscript/writer-client.mjs','manuscript/writer-lines.mjs','manuscript/draft-client.mjs','manuscript/draft-differences.mjs',
  'match-voice.mjs',
  'manuscript/reading-lines.mjs','manuscript/narration-client.mjs','manuscript/assemble-reading.mjs',
  'worlds/scene.mjs','worlds/decision-keys.mjs','worlds/make.js','worlds/select.mjs','manuscript/client.mjs','manuscript/file-client.mjs','manuscript/reading-client.mjs','manuscript/crew-guidance.mjs','manuscript/crew-client.mjs','manuscript/preview.mjs',
  'manuscript/film-client.mjs','manuscript/film.mjs','director/clock.mjs',
  'manuscript/occurrences.mjs','manuscript/rework-client.mjs',
  'manuscript/reel-client.mjs','manuscript/reel-listen.mjs','manuscript/reel-add.mjs','manuscript/reel-view.mjs','manuscript/reel-span.mjs','manuscript/compare-client.mjs','manuscript/compare-movie.mjs',
  'director/client.mjs','director/story-link.mjs','director/story-player.mjs','director/movie-client.mjs',
  ...['client','align','map','renderer','radiance','plan','listen','foot','walk','grade','storeys','survey','survey-client','camera-return','panorama'].map(file=>'splats/'+file+'.mjs'),
  ...['client','plan','field','map','view','player','festival','unpack','music'].map(file=>'scout/'+file+'.mjs'),
  ...streetModules.map(file=>'street/'+file), 'street/client.mjs',
  ...playerModules.map(file=>'harbor/'+file), 'harbor/client.mjs',
  'production/editor.js','production/cast.js','production/plan.mjs','production/audience.js','production/reader-reply.mjs',
  'production/first-picture.js','production/try-stage.js','production/first-movie.js','production/view-pair.js','production/view-frame.js','production/view-landscape.js','production/view-level.js',
  'production/rehearse-level.js','production/level-input.mjs',
  'frames/editor.js','frames/spec.mjs','frames/stage.js','frames/key.mjs',
  'light-table/editor.mjs','light-table/view.mjs','light-table/pictures.mjs','light-table/file.mjs','light-table/sequence.mjs',
  'light-table/directions.mjs','light-table/spacing.mjs',
  'light-table/compare.mjs','light-table/reading.mjs','light-table/request.mjs',
  'light-table/held-pace.mjs',
  'sound-edit/mix.mjs','sound-edit/file.mjs','sound-edit/editor.mjs','sound-edit/source.mjs',
  'sound-edit/view.mjs','sound-edit/player.mjs',
  'sound-edit/booth.mjs','sound-edit/delivery.mjs',
  'sheets/editor.mjs','sheets/actor.mjs','sheets/paper.mjs','sheets/subjects.mjs',
  'sheets/packet.mjs','sheets/project.mjs','sheets/motion.mjs',
  'studio-request.mjs','light-table/project.mjs',
  'sound-audition.js', 'film-sound-editor.js', 'sound-room.js', 'listening-room.js', 'icon-workshop.js', 'voice-audition.js', 'shot-playback.js', 'research-excerpts.js', 'research-frames.js', 'reply-decision.js', 'story-bible.js', 'effect-players.js', 'provider-limits.js'].map(async file =>
  ['/' + file, await readFile(new URL('./' + file, import.meta.url), 'utf8')])));
const comparisonGuideScript = await readFile(new URL('./comparison-guide.js', import.meta.url), 'utf8');
const comparisonPracticeScript = await readFile(new URL('./comparison-practice.js', import.meta.url), 'utf8');
const ideaProgressScript = await readFile(new URL('./production/openings-client.js', import.meta.url), 'utf8') + '\n' +
  await readFile(new URL('./idea-progress.js', import.meta.url), 'utf8');
const projectTeamScript = await readFile(new URL('./project-team.js', import.meta.url), 'utf8');
const cinematicEditorScript = await readFile(new URL('./cinematic-editor.js', import.meta.url), 'utf8');
const cueComparisonScript = await readFile(new URL('./cue-comparison.js', import.meta.url), 'utf8');
const transcriptScript = await readFile(new URL('./transcript-browser.js', import.meta.url), 'utf8');
const environmentScripts = new Map(await Promise.all([
  ['/environment/flight-editor.js', './flight-editor.js'],
  ['/environment/flight-replay.js', './flight-replay.js'],
  ['/environment/rescue-chart.js', './rescue-chart.js'],
  ['/environment/flight-course.mjs', './environment/three/flight-course.mjs'],
  ['/environment/preview.js', './environment-browser.js'],
  ['/environment/sampler.mjs', './environment-sampler.mjs']
].map(async ([path, source]) => [path, await readFile(new URL(source, import.meta.url), 'utf8')])));
const audienceBrowser = await readFile(new URL('./audience-browser.js', import.meta.url));
const releaseActivityScript = Buffer.concat([audienceBrowser, await readFile(new URL('./release-activity.js', import.meta.url))]);
const releaseExperienceScript = Buffer.concat([audienceBrowser, playedMedia, await readFile(new URL('./release-experience.js', import.meta.url))]);
const browserAssetScript = await readFile(new URL('./browser-asset-form.js', import.meta.url), 'utf8');
const playableFilmForm = await readFile(new URL('./playable-film-form.js', import.meta.url), 'utf8');
const filmPracticeScript = await readFile(new URL('./film-practice.js', import.meta.url), 'utf8');
const editPlayback = await readFile(new URL('./edit-playback.js', import.meta.url), 'utf8');
const voiceRecorder = await readFile(new URL('./voice-recorder.js', import.meta.url), 'utf8');
const promoScript = await readFile(new URL('./promo-preview.js', import.meta.url), 'utf8');
const voiceInput = await readFile(new URL('./voice-input.js', import.meta.url), 'utf8');
const storyFieldModule = [createStoryAudio.toString(), connectStoryFields.toString(),
  'export const stopSample = connectStoryFields(createStoryAudio);'].join('\n');
stageScripts.set('/workspace/entrance.js',entranceScript());
// Keep the cut editor on its existing hash-only script policy.
stageScripts.set('/workspace/film-cues.mjs',[
  stageScripts.get('/workspace/caption-text.mjs'),stageScripts.get('/workspace/subtitle-file.mjs'),
  connectFilmCues.toString(),
  'connectFilmCues({captionText,captionTextLimit,readTrack,cueFileLimit,readSubtitleFile});'
].join('\n'));
for(const [path,bytes] of stageLibraries)stageScripts.set(path,bytes);
const studioModules = new Map([
  ['/release-rehearsal.js', await readFile(new URL('./release-rehearsal.js', import.meta.url), 'utf8')],
  ['/promo-frame.js', await readFile(new URL('./promo-frame.js', import.meta.url), 'utf8')],
  ['/scene-teaser.js', await readFile(new URL('./scene-teaser.js', import.meta.url), 'utf8')],
  ['/invitation-reader.js', await readFile(new URL('./invitation-reader.js', import.meta.url), 'utf8')],
  ['/first-play.js', await readFile(new URL('./first-play.js', import.meta.url), 'utf8')],
  ['/cue-moves.js', await readFile(new URL('./cue-moves.js', import.meta.url), 'utf8')],
  ['/story-audio.js', await readFile(new URL('./story-audio.js', import.meta.url), 'utf8')],
  ['/story-fields.js', storyFieldModule],
  ['/story-player-view.js', await readFile(new URL('./story-player-view.js', import.meta.url), 'utf8')],
  ['/story-sound-editor.js', await readFile(new URL('./story-sound-editor.js', import.meta.url), 'utf8')],
  ['/voice-input.js', voiceInput], ['/voice-recorder.js', voiceRecorder],
  ['/voice-wave.js', await readFile(new URL('./voice-wave.js', import.meta.url), 'utf8')],
  ['/voice-draft.js', await readFile(new URL('./voice-draft.js', import.meta.url), 'utf8')]
]);
const uuid = '[a-f0-9-]{36}';
const cameraMoveRoute = new RegExp(`^/studio/projects/(${uuid})/content/moves(?:/(${uuid})(?:/(share|remove|reuse|pin|path[.]json))?)?$`);
const matchShotsRoute = new RegExp(`^/studio/projects/(${uuid})/content/matches(?:/(${uuid})/([1-9][0-9]{0,14}))?$`);
const shotTakeRoute = new RegExp(`^/studio/projects/(${uuid})/content/takes(?:/(${uuid})/([1-9][0-9]{0,14})/(${uuid})|/(${uuid})/(review|place|rehearse|story))?$`);
const assetRegisterRoute = new RegExp(`^/studio/projects/(${uuid})/content/register(?:/(${uuid})(?:/(update|variant))?)?$`);
const shotReferenceRoute = new RegExp(`^/studio/projects/(${uuid})/content/references(?:/(${uuid})(?:/(review|withdraw|download))?)?$`);
const coverTrialRoute = new RegExp(`^/studio/projects/(${uuid})/content/covers(?:/(${uuid})(?:/(feedback)(?:/(${uuid}))?)?)?$`);
const frameNoteRoute = new RegExp(`^/studio/projects/(${uuid})/content/frame-notes(?:/(${uuid})(?:/(${uuid}|still|screen))?)?$`);
const printIntakeRoute=new RegExp(`^/studio/projects/(${uuid})/content/prints/(pin|titles|replay|first|godot|unity|unreal)$`);
const playableDetailRoute=new RegExp(`^/studio/projects/(${uuid})/content/details(?:/(new|endings|print|titles|${uuid})(?:/(edit|crew|reframe))?)?$`);
const reframeShotRoute=new RegExp(`^/studio/projects/(${uuid})/content/reframe(?:/(${uuid})(?:/(edit|crew|play))?)?$`);
const editRecordingRoute = new RegExp(`^/studio/projects/(${uuid})/content/recordings(?:/(?:(words)|(${uuid})(?:/(render|listen|channels|package|bloodshot|cut|candidates|decide))?))?$`);
const lightTableRoute = new RegExp(`^/studio/projects/(${uuid})/content/frames/animate(?:/(?:(save)|(${uuid})(?:/(source|print|pin|cut|sprite|brief))?))?$`);
const frameSheetRoute = new RegExp(`^/studio/projects/(${uuid})/content/frames(?:/(?:(sample|inspect|example[.]png)|(${uuid})(?:/(build|review|download|cut))?))?$`);
const studioId = new RegExp(`^${uuid}$`);
const liveCanvasRoute = new RegExp(`^/studio/projects/(${uuid})/canvas(?:/(feed|restart|working|planning|starters|rehearse|options|lead-models))?$`);
const gameScreeningRoute = new RegExp(`^/studio/projects/(${uuid})/revisions/(${uuid})/scene-discussion$`);
const prototypeRoute = new RegExp(`^/studio/projects/(${uuid})/prototype/(${uuid})$`);
const ideaRoomRoute = new RegExp(`^/studio/projects/(${uuid})/idea(/rehearse|/cut/(${uuid})/([01]))?$`);
const firstDiscussionRoute = new RegExp(`^/studio/projects/(${uuid})/idea/discussion/(${uuid})$`);
const teamDiscussionRoute = new RegExp(`^/studio/projects/(${uuid})/team-discussion$`);
const providersRoute = new RegExp(`^/studio/projects/(${uuid})/providers(?:/(refresh|limits|review|save))?$`);
const storyEditorRoute = new RegExp(`^/studio/projects/(${uuid})/revisions/(${uuid})/story$`);
const cinematicRoute = new RegExp(`^/studio/projects/(${uuid})/revisions/(${uuid})/cinematics(/returns)?$`);
const releaseRoute = new RegExp(`^/releases/(${uuid})(?:/(feedback|activity|experience|vote|rating|report|export|play|download|cover|watch(?:/media|/captions)?))?$`);
const communityRoute = /^\/community(?:\/(join|sign-in|sign-out))?$/u;
const communityFeedbackRoute = new RegExp(`^/community/feedback(?:/(${uuid}))?$`);
const feedbackResultRoute = new RegExp(`^/community/feedback/(${uuid})/releases/(${uuid})$`);
const communityReturn = new RegExp(`^(?:/(?:releases|projects)/${uuid}(?:\\?campaign=${uuid})?|/spotlight/${uuid}|/creators/${uuid}|/following|/community/feedback(?:/${uuid})?)$`);
const creatorRoute = new RegExp(`^/creators/(${uuid})(/follow)?$`);
const creatorStudioRoute = new RegExp(`^/studio/creators/(${uuid})$`);
const worldRoute = new RegExp(`^/worlds/(${uuid})$`);
const worldStudioRoute = new RegExp(`^/studio/creators/(${uuid})/worlds(?:/(${uuid})(/reading)?)?$`);
const moderationRoute = new RegExp(`^/studio/moderation(?:/(reports|revisions)/(${uuid}))?$`);
const spotlightRoute = new RegExp(`^/spotlight(?:/(${uuid})(?:/vote/(${uuid}))?)?$`);
const spotlightStudioRoute = new RegExp(`^/studio/spotlight(?:/(${uuid})(?:/(enter|certify|withdraw|cancel))?)?$`);
const crewInboxRoute = new RegExp(`^/studio/projects/(${uuid})/inbox(?:/(${uuid}))?$`);
const guestReviewRoute = new RegExp(`^/studio/projects/(${uuid})/guest-review$`);
const clarifyRoute = new RegExp(`^/studio/projects/(${uuid})/missions/(${uuid})/clarify/(${uuid})$`);
const storyChangeRoute = new RegExp(`^/studio/projects/(${uuid})/missions/(${uuid})/story-change$`);
const carryFactRoute = new RegExp(`^/studio/projects/(${uuid})/bible/carry/(${uuid})$`);
const continuityRoute = new RegExp(`^/studio/projects/(${uuid})/bible/check$`);
const studioRoute = new RegExp(`^/studio/projects/(${uuid})(?:/(withdraw|revisions|conversation|decisions|bible|assets|web-import|release-history)(?:/(${uuid})/(review|publish|destination|web-download|public-dialogue|release-details|listing-preview|release-cover|release-draft|discard-release-draft|desktop-startup|android-startup|google-play-test))?)?$`);
const canvasQuestionRoute = new RegExp(`^/studio/projects/(${uuid})/conversation/question/(brief|handoff)/(${uuid})$`);
const motifRoute = new RegExp(`^/studio/projects/(${uuid})/team/score-composer/(${uuid})/motif/([AB])\\.(wav|mid)$`);
const spareRoute = new RegExp(`^/studio/projects/(${uuid})/team/([a-z-]+)/spare-set$`);
const bellRoute = new RegExp(`^/studio(?:/projects/(${uuid})/missions/(${uuid}))?/second-bell$`);
const releaseCheckInRoute = new RegExp(`^/studio/projects/(${uuid})/conversation/release-check$`);
const canvasReplyPlanRoute = new RegExp(`^/studio/projects/(${uuid})/conversation/plan/(${uuid})$`);
const gameDesignRoute = new RegExp(`^/studio/projects/(${uuid})/game-design(?:/([1-9][0-9]{0,14})(?:/(download|plan))?)?$`);
const panelRoute = new RegExp(`^/studio/projects/(${uuid})/team/storyboard-artist/(${uuid})/camera(/stills|/kit|/blender|/blender/keep)?$`);
const teamRoute = new RegExp(`^/studio/projects/(${uuid})/team(?:/([a-z0-9-]{1,100})(?:/(${uuid})/share|/(guides|model|research|topic|release|timing|control|delivery|issues|discussion|opinion))?)?$`);
const projectToolsRoute = new RegExp(`^/studio/projects/(${uuid})/tools(?:/(?:(suggest)|(${uuid})(?:/(review))?))?$`);
const portraitRoute = new RegExp(`^/studio/projects/(${uuid})/characters/([a-z][a-z0-9-]{0,31})/studio(?:/(timing|screen|play|voice|sync|godot|comparison))?$`);
const castingRoute = new RegExp(`^/studio/projects/(${uuid})/casting(?:/(${uuid})(?:/(timing))?)?$`);
const charactersRoute = new RegExp(`^/studio/projects/(${uuid})/characters(?:/([a-z][a-z0-9-]{0,31}))?$`);
const libraryAssetRoute = new RegExp(`^/studio/library/assets/(${uuid})(?:/(versions)(?:/(${uuid})/(preview|download|pin))?)?$`);
const iconRoute = new RegExp(`^/studio/projects/(${uuid})/art-direction/icons(?:/(image))?$`);
const openProjectRoute = new RegExp(`^/studio/projects/(${uuid})(?:/|$)`);
const workspaceRoute = new RegExp(`^/studio/projects/(${uuid})/workspace(?:/(catalog|suggest|save|lineups|production|produce|rehearse|transfers|combine|sheets|challenge|${uuid})(?:/(decide|make|sheet|review|exposure|set\\.glb|timing\\.html|rules|play-rules|rules\\.html|rules\\.zip|rules-build|play-review|play-replay|output/(${uuid})(?:/(kit|md|json|brief|meet|meet-build|meet-team|meet\\.html))?))?)?$`);
const systemsRoute = new RegExp(`^/studio/projects/(${uuid})/systems(?:/(${uuid})(?:/(kit|build|compare|film))?|/history/([1-9][0-9]{0,15}))?$`);
const highlightRoute = new RegExp(`^/studio/projects/(${uuid})/encounters/(${uuid})/runs/(${uuid})/clips(?:/(${uuid}))?$`);
const replayRoute = new RegExp(`^/studio/projects/(${uuid})/encounters/(${uuid})/runs(?:/(${uuid})(?:/(brief))?)?$`);
const landscapeRoute = new RegExp(`^/studio/projects/(${uuid})/landscape(?:/(${uuid})(?:/(build|build-opening|build-race|build-race-opening|race\\.html|race-opening\\.html|movie|crew|handoff\\.html|opening\\.html|play\\.html))?|/(save|cameras|godot|blender)|/history/(${uuid}))?$`);
const levelRoute = new RegExp(`^/studio/projects/(${uuid})/levels(?:/(${uuid})(?:/(crew|build|play\\.html|scenery\\.glb|course\\.zip|set))?|/history/([1-9][0-9]{0,15}))?$`);
const encounterRoute = new RegExp(`^/studio/projects/(${uuid})/encounters(?:/(${uuid})(?:/(build|play\\.html))?|/history/([1-9][0-9]{0,15}))?$`);
const actorAtlasRoute = new RegExp(`^/studio/projects/(${uuid})/actors/(${uuid})/sprites$`);
const actorGameRoute = new RegExp(`^/studio/projects/(${uuid})/actors/(${uuid}|practice)/game(?:/(moves\\.(?:glb|zip)|film))?$`);
const stageCrewRoute = new RegExp(`^/studio/projects/(${uuid})/actors/(${uuid})/stage/(${uuid})/crew(?:/(${uuid}))?$`);
const branchFilmRoute=new RegExp(`^/studio/projects/(${uuid})/branching-film$`);
const filmStageRoute = new RegExp(`^/studio/projects/(${uuid})/(?:film-stage|actors/(${uuid})/stage(?:/(${uuid})(/inside)?)?)$`);
const actorShotRoute = new RegExp(`^/studio/projects/(${uuid})/actors/(${uuid})/film(?:/(${uuid})|/history/([1-9][0-9]{0,15}))?$`);
const actorRoute = new RegExp(`^/studio/projects/(${uuid})/actors(?:/(${uuid})(?:/(model|pose-brief|audition))?|/history/([1-9][0-9]{0,15}))?$`);
const planeChoiceRoute = new RegExp(`^/studio/projects/(${uuid})/multiplane/(?:(${uuid})/(art|play)(?:/history/([1-9][0-9]{0,15}))?|plays/(${uuid})(?:/(build|play\\.html))?)$`);
const planeRoute = new RegExp(`^/studio/projects/(${uuid})/multiplane(?:/(${uuid})(?:/(movie|crew))?|/drawings/(${uuid})|/history/([1-9][0-9]{0,15})|/(pictures))?$`);
const drawingNotesRoute = new RegExp(`^/studio/projects/(${uuid})/drawing-notes$`);
const celRoute = new RegExp(`^/studio/projects/(${uuid})/cels(?:/(${uuid})(?:/(movie|sprite))?|/history/([1-9][0-9]{0,15}))?$`);
const sheetRoute = new RegExp(`^/studio/projects/(${uuid})/look/sheets(?:/(?:(save)|(${uuid})(?:/(source))?))?$`);
const lookRoute = new RegExp(`^/studio/projects/(${uuid})/look(?:/(${uuid})|/version/(${uuid})|/history/([1-9][0-9]{0,15}))?$`);
const artDirectionRoute = new RegExp(`^/studio/projects/(${uuid})/art-direction(?:/(${uuid})(?:/(draft|inspect|replace))?)?$`);
const artGenerationRoute = new RegExp(`^/studio/projects/(${uuid})/art-direction/generate(?:/([a-f0-9]{64})/(preview|library))?$`);
const previewRoute = new RegExp(`^/studio/projects/(${uuid})/revisions/(${uuid})/preview(?:/(media|captions))?$`);
const finishDesk = new RegExp(`^/studio/projects/(${uuid})/finish(?:/(find))?$`);
const checkPath = new RegExp(`^/studio/projects/(${uuid})/checks/(${uuid})(?:/(${uuid})/finding)?$`);
const copyRoute = new RegExp(`^/studio/projects/(${uuid})/revisions/(${uuid})/(review-copy|play-copy)(?:/(download|read|save))?$`);
const screeningRoute = new RegExp(`^/studio/projects/(${uuid})/revisions/(${uuid})/first-screening$`);
const choiceGuestRoute = new RegExp(`^/studio/projects/(${uuid})/revisions/(${uuid})/first-choice$`);
const readingDeskRoute = new RegExp(`^/studio/projects/(${uuid})/revisions/(${uuid})/first-reader$`);
const androidApkRoute = new RegExp(`^/studio/projects/(${uuid})/revisions/(${uuid})/android-apk$`);
const androidBundleRoute = new RegExp(`^/studio/projects/(${uuid})/revisions/(${uuid})/android-bundle$`);
const revisionPackageRoute = new RegExp(`^/studio/projects/(${uuid})/revisions/(${uuid})/package$`);
const councilRoute = new RegExp(`^/studio/projects/(${uuid})/revisions/(${uuid})/council$`);
const crewComparisonRoute = new RegExp(`^/studio/projects/(${uuid})/crew-comparisons(?:/(${uuid})/brief)?$`);
const comparisonRoute = new RegExp(`^/studio/projects/(${uuid})/comparisons(?:/(${uuid})(?:/(guide|plan|direction|build|return-team|first-play|impressions|playtest|desktop-startup|render|renders/([a-f0-9]{64})/library))?)?$`);
const editRoute = new RegExp(`^/studio/projects/(${uuid})/content/edits/(${uuid})(?:/(A|B|shots))?$`);
const transcriptRoute = new RegExp(`^/studio/projects/(${uuid})/content/transcripts/(${uuid})(?:/(download|save))?$`);
const editFrameRoute = new RegExp(`^/studio/projects/(${uuid})/content/edits/(${uuid})/frames/([1-9][0-9]?)$`);
const footageRoute = new RegExp(`^/studio/projects/(${uuid})/content/footage$`);
const assemblyRoute = new RegExp(`^/studio/projects/(${uuid})/content/assembly$`);
const contentRoute = new RegExp(`^/studio/projects/(${uuid})/content(?:/(cuts)(?:/(${uuid})(?:/(clips|render|screening|direct|transcribe|narrated-render|narration|captions|audio-cues|cue-review|listen|cinematic|radio|trailer|joins|recut|bloodshot)(?:/(${uuid})/(trim|up|down|remove|save))?)?)?)?$`);
const storyboardRoute = new RegExp(`^/studio/projects/(${uuid})/content/storyboards(?:/(${uuid})(?:/(sequence|shots)(?:/(${uuid})/(save|up|down|remove))?|/([1-9][0-9]{0,14})(?:/(rough-cut|review|rehearse|stage-team|takes))?)?)?$`);
const auditionRoute = new RegExp(`^/studio/projects/(${uuid})/content/voice/auditions(?:/(${uuid})(?:/(reuse|direction|download|quest))?)?$`);
const voiceRoute = new RegExp(`^/studio/projects/(${uuid})/content/voice(?:/([a-f0-9]{64})/(preview|library))?$`);
const recordingRoute = new RegExp(`^/studio/projects/(${uuid})/content/(?:cuts/(${uuid})/)?record-voice$`);
const promoRoute = new RegExp(`^/studio/projects/(${uuid})/content/cuts/(${uuid})/trailers/([a-f0-9]{64})$`);
const materialsRoute = new RegExp(`^/studio/projects/(${uuid})/content/materials(?:/(search|inspect|import)|/preview/([a-zA-Z0-9_-]{1,96}))?$`);
const scoreRoute = new RegExp(`^/studio/projects/(${uuid})/content/score(?:/(${uuid})(?:/(scene|library|([AB])\\.(wav|mid)))?)?$`);
const effectRoute = new RegExp(`^/studio/projects/(${uuid})/content/sounds/design(?:/(${uuid})(?:/(scene|review))?)?$`);
const soundEditRoute = new RegExp(`^/studio/projects/(${uuid})/content/sounds/edit(?:/(pin|print))?$`);
const soundRoute = new RegExp(`^/studio/projects/(${uuid})/content/sounds(?:/([a-f0-9]{64})/(preview|library))?$`);
const musicRoute = new RegExp(`^/studio/projects/(${uuid})/content/music(?:/([a-f0-9]{64})/(preview|library))?$`);
const blenderShotsRoute = new RegExp(`^/studio/projects/(${uuid})/content/shots$`);
const cameraLessonRoute = new RegExp(`^/studio/projects/(${uuid})/content/shots/practice$`);
const blenderModelsRoute = new RegExp(`^/studio/projects/(${uuid})/content/models(?:/([a-f0-9]{64})/(download|library))?$`);
const tripoModelsRoute = new RegExp(`^/studio/projects/(${uuid})/content/tripo(?:/([a-f0-9]{64})/(download|library))?$`);
const higgsfieldRoute = new RegExp(`^/studio/projects/(${uuid})/content/higgsfield(?:/([a-f0-9]{64})/(preview|library))?$`);
const googleFlowRoute = new RegExp(`^/studio/projects/(${uuid})/content/flow$`);
const googleEarthRoute = new RegExp(`^/studio/projects/(${uuid})/content/earth-camera$`);
const terrainRoute = new RegExp(`^/studio/projects/(${uuid})/content/terrain$`);
const cityRoute = new RegExp(`^/studio/projects/(${uuid})/content/city$`);
const nedoRoute = new RegExp(`^/studio/projects/(${uuid})/content/deformation(?:/(generate|generate-assets)|/([a-f0-9]{64})/(blend|cache|library)|/(${uuid})/(runtime|live|godot|unity|unreal))?$`);
const environmentRoute = new RegExp(`^/studio/projects/(${uuid})/content/environment(?:/(${uuid})/(browser|unity|unreal|direct|course-map))?$`);
const projectGenieRoute = new RegExp(`^/studio/projects/(${uuid})/content/project-genie$`);
const geniePreviewRoute = new RegExp(`^/studio/projects/(${uuid})/content/project-genie/preview(?:/([a-f0-9]{64})/(video|library))?$`);
const poseRoute=new RegExp(`^/studio/projects/(${uuid})/content/motion/perform(?:/([a-zA-Z0-9_.-]+))?$`);
const somaMotionRoute = new RegExp(`^/studio/projects/(${uuid})/content/motion$`);
const motionGenerationRoute = new RegExp(`^/studio/projects/(${uuid})/content/motion/(generate|transition)(?:/([a-f0-9]{64})/(blend|bvh|library))?$`);
const renderPreviewRoute = new RegExp(`^/studio/projects/(${uuid})/content/renders/([a-f0-9]{64})/(preview|captions)$`);
const directionRoute = new RegExp(`^/studio/projects/(${uuid})/content/renders/([a-f0-9]{64})/direction(?:/(${uuid})(?:/(preview|higgsfield|pin))?)?$`);
const blenderLibraryRoute = new RegExp(`^/studio/projects/(${uuid})/content/renders/([a-f0-9]{64})/library$`);
const storyboardRenderRoute = new RegExp(`^/studio/projects/(${uuid})/content/renders/([a-f0-9]{64})/storyboard$`);
const studioPlayRoute = new RegExp(`^/studio/projects/(${uuid})/revisions/(${uuid})/play(?:/(export))?$`);
const flightReportRoute = new RegExp(`^/studio/projects/(${uuid})/revisions/(${uuid})/flight$`);
const rescueReportRoute = new RegExp(`^/studio/projects/(${uuid})/revisions/(${uuid})/rescue$`);
const flightExports = new Map([
  ['godot', stageGodotFlight],
  ['unity', stageUnityEnvironment],
  ['unreal', stageUnrealEnvironment],
  ['unreal-preview', stageUnrealEnvironment]
]);
const playableTeaserRoute = new RegExp(`^/studio/projects/(${uuid})/revisions/(${uuid})/teaser(?:/([a-f0-9]{64})/press)?$`);
const rehearsalRoute = new RegExp(`^/studio/projects/(${uuid})/revisions/(${uuid})/rehearsal(?:/(clip))?$`);
const sceneTeaserRoute = new RegExp(`^/studio/projects/(${uuid})/revisions/(${uuid})/teasers/(cut|s[0-9]{1,2}|event-[a-zA-Z0-9_.-]{1,64})(?:/(media)|/([a-f0-9]{64})/(press|brief|mission|kit)|/compare/([a-f0-9]{64})/([a-f0-9]{64}))?$`);
const filmOutcomeRoute = new RegExp(`^/studio/projects/(${uuid})/revisions/(${uuid})/outcomes(?:/(movie))?$`);
const gameplayRoute = new RegExp(`^/studio/projects/(${uuid})/revisions/(${uuid})/gameplay(/cut)?$`);
const playableFilmRoute = new RegExp(`^/studio/projects/(${uuid})/content/playable-film(?:/(rehearse|screen|paths|opening))?$`);
const planStageRoute = new RegExp(`^/studio/projects/(${uuid})/content/playable-film/stage/(${uuid})$`);
const soundTakeRoute = new RegExp(`^/studio/projects/(${uuid})/content/playable-film/sound/([a-f0-9]{64})$`);
const soundRoomRoute = new RegExp(`^/studio/projects/(${uuid})/content/playable-film/sound/([a-f0-9]{64})/room/(${uuid})$`);
const findingCaptureRoute = new RegExp(`^/studio/projects/(${uuid})/revisions/(${uuid})/findings$`);
const workbenchRoute = new RegExp(`^/studio/projects/(${uuid})/workbench(?:/(${uuid})(?:/(image|mission|retest|release|first-review|repeat-review|film-review|browser-retest|browser-repair|prototype-repair|browser-rebuild|desktop-retest|desktop-rebuild|desktop-candidate-rebuild|android-retest))?)?$`);
const editorRegressionRoute = new RegExp(`^/studio/projects/(${uuid})/workbench/editor-checks(?:/(?:(batch-retest)|([a-f0-9]{64})(?:/(retest))?))?$`);
const feedbackFindingRoute = new RegExp(`^/studio/projects/(${uuid})/feedback/(${uuid})/finding$`);
const feedbackUpdateRoute = new RegExp(`^/studio/projects/(${uuid})/feedback/(${uuid})/updates$`);
const sourceReviewRoute = new RegExp(`^/studio/projects/(${uuid})/workbench/source-review(/files)?$`);
const browserQaRoute = new RegExp(`^/studio/projects/(${uuid})/workbench/browser-qa(?:/([a-f0-9]{64})/(screenshot|inspection|finding|record|clip|pin|cut|improve|retest|first-play))?$`);
const publicAssetsRoute = new RegExp(`^/play-assets/(${uuid})/(.*)$`);
const privateAssetsRoute = /^\/screen-assets\/([A-Za-z0-9_-]{22})\/(.*)$/u;
const npcDialogueRoute = /^\/screen-assets\/([A-Za-z0-9_-]{22})\/\.gamebrain\/characters(?:\/([a-z][a-z0-9-]{0,31}))?$/u;
const publicNpcAssetsRoute = /^\/live-play\/([A-Za-z0-9_-]{22})\/(.*)$/u;
const characterEndpoint = /^\.gamebrain\/characters(?:\/([a-z][a-z0-9-]{0,31}))?$/u;
const missionsRoute = new RegExp(`^/studio/projects/(${uuid})/missions(?:/(scope|lead-review|godot-android|godot-web|godot-scene|godot-desktop-check|godot-android-check|editor-check|portable-engine|unity-desktop|unreal-desktop|network-build|network-matrix|browser-assets|model-trial|(${uuid})(?:/(authorize|pause|resume|tasks|evidence|catch-up|retry-crew|delivery-report|trial|repeat-import|control-kit|check-controls|debrief|release-candidate|screening)(?:/(${uuid})/(remove|handoff|close|tuning|proposal|source-change|undo-source|apply-browser-repair|apply-preview|browser-build|source-preview|browser-candidate|desktop-finding|desktop-repair|android-repair|editor-repair|editor-build|qa-playtest|library))?)?))?$`);
const readersRoute = new RegExp(`^/studio/projects/(${uuid})/marketing/assets/(${uuid})/readers$`);
const invitationRoute = new RegExp(`^/studio/projects/(${uuid})/marketing/invitations/(${uuid})$`);
const marketingRoute = new RegExp(`^/studio/projects/(${uuid})/marketing(?:/(brief|mission|assets)|/assets/(${uuid})/(save|approve|retire|review)|/releases/(${uuid})/export)?$`);
const prelaunchKitRoute = new RegExp(`^/studio/projects/(${uuid})/marketing/prelaunch/export$`);
const pressMediaRoute = new RegExp(`^/studio/projects/(${uuid})/marketing/media(?:/(${uuid})/(approve|retire))?$`);
const audienceRoute = new RegExp(`^/studio/projects/(${uuid})/marketing/audience(?:/(analysis|announcement|announcement-review|steam-report))?$`);
const announcementRoute = new RegExp(`^/projects/(${uuid})(?:/(follow|activity)|/trailer/(${uuid})(?:/(captions))?)?$`);
const announcementEditRoute = new RegExp(`^/studio/projects/(${uuid})/marketing/announcement(?:/(save|publish|withdraw))?$`);
const teaserPlacementRoute = new RegExp(`^/studio/projects/(${uuid})/marketing/launch/kit/(${uuid})$`);
const launchPlanRoute = new RegExp(`^/studio/projects/(${uuid})/marketing/launch(?:/(${uuid})/(prepare|reschedule|copy|press|deliver|cancel|follow-up))?$`);
const steamKitRoute = new RegExp(`^/studio/projects/(${uuid})/marketing/steam(?:/(install))?$`);
const revokeSessionRoute = new RegExp(`^/studio/sessions/(${uuid})/revoke$`);
const digest = value => createHash('sha256').update(value).digest();

function loadTerrainTiles(library, projectId, versions, limit) {
  if (versions.length > limit || new Set(versions).size !== versions.length ||
      versions.some(version => !new RegExp(`^${uuid}$`, 'u').test(version))) {
    throw new StudioError('Select distinct pinned terrain tiles within the landscape limit.');
  }
  return versions.map(version => library.pinnedTerrain(projectId, version));
}

function cityCompanionVersions(city, selected) {
  if (!city?.receipt.companions) return selected;
  const source = city.receipt.companions.map(tile => tile.sceneVersion);
  const requested = new Set(selected);
  if (selected.length && (selected.length !== source.length || source.some(id => !requested.has(id)))) {
    throw new StudioError('Use the exact terrain region saved with this city district.', 409);
  }
  return source;
}

async function formFields(request, limit = 64 * 1024) {
  if (request.headers['content-type']?.split(';')[0] !== 'application/x-www-form-urlencoded') {
    throw new StudioError('Form submissions must be URL-encoded.', 415);
  }
  if (Number(request.headers['content-length']) > limit) throw new StudioError('Form is too large.', 413);
  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) throw new StudioError('Form is too large.', 413);
    chunks.push(chunk);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
}

async function formData(request, limit, expected, optional = []) {
  const fields=await formFields(request,limit);
  const extra = optional.filter(key => fields.has(key)).length;
  if (expected && (fields.size !== expected.length + extra || !expected.every(key => fields.has(key)))) {
    throw new StudioError('Review the selected fields again.', 400);
  }
  return Object.fromEntries(fields);
}

async function artReplacementForm(request) {
  const form = await readMultipartForm(request, { fileLimit: maxInspectionImageBytes, wrongForm: 'Use the replacement image form.',
    tooLarge: 'Replacement images can be up to 4 MiB.', unreadable: 'The replacement image form could not be read.' });
  const fields = {};
  for (const name of ['decisionId', 'label', 'credit', 'rights', 'tool', 'source']) {
    const values = form.getAll(name);
    if (values.length > 1 || (values.length === 1 && typeof values[0] !== 'string')) {
      throw new StudioError('Enter one text value per replacement image field.');
    }
    fields[name] = values[0] ?? '';
  }
  const images = form.getAll('image');
  if (images.length !== 1) throw new StudioError('Choose one replacement image.');
  return { fields, file: images[0] };
}

// Only the shared site shell opts in. Standalone players, exports and guest
// documents keep their own policies. Never enable arbitrary same-origin JS.
const guide = await readFile(new URL('./studio-guide.js', import.meta.url));
const guideStyle = await readFile(new URL('./studio-guide.css', import.meta.url));
// Preserve the existing precedence when bundling the browser modules.
const sharedText = new Map();
for (const [path, source] of [
  ['/gamebrain.css',stylesheet],
  ['/live-canvas.css',canvasStyle],
  ['/live-canvas.js',canvasScript],
  ['/workbench.js',findingScript],
  ['/copy-review.js',copyReviewScript],
  ['/source-picker.js',sourcePickerScript],
  ['/preview-progress.js',previewProgressScript],
  ['/cue-comparison.js',cueComparisonScript],
  ['/cinematic-editor.js',cinematicEditorScript],
  ['/project-team.js',projectTeamScript],
  ['/idea-progress.js',ideaProgressScript],
  ['/comparison-practice.js',comparisonPracticeScript],
  ['/comparison-guide.js',comparisonGuideScript],
  ...stageScripts,
  ['/film-moment.js',filmMomentScript],
  ['/film-outcome.js',outcomeReplayScript],
  ['/film-progress.js',filmProgressScript],
  ['/camera-crew.js',cameraCrewScript],
  ['/gameplay.js',gameplayScript],
  ['/transcript.js',transcriptScript],
  ['/release-activity.js',releaseActivityScript],
  ['/release-experience.js',releaseExperienceScript],
  ['/browser-asset-form.js',browserAssetScript],
  ...studioModules,
  ['/promo-preview.js',promoScript],
  ['/edit-playback.js',editPlayback],
  ['/film-practice.js',filmPracticeScript],
  ['/playable-film-form.js',playableFilmForm],
  ['/playable-film-player.js',playableFilmPlayer],
]) {
  if (!sharedText.has(path)) sharedText.set(path, staticText(source, path.endsWith('.css')));
}
const vendors = new Map(['three.module.js','three.core.js','fflate.module.js','GLTFExporter.js']
  .map(name=>['/cast/'+name,staticScript(()=>castModule('/cast/'+name))]));
const sendMediaBunny = staticScript(()=>readFile(new URL('../../bundles/mediabunny.min.mjs', import.meta.resolve('mediabunny'))));
const sendGuide = staticText(guide);
const sendGuideStyle = staticText(guideStyle, true);
// Keep the sign-in requirement and no-store policy on the private finder.
const sendJump = staticText(jumpScript, false, {store:false});
const guideHash = 'sha256-' + digest(guide).toString('base64');
const crewFilterHash = 'sha256-'+digest(stageScripts.get('/crew-review/filter.js')).toString('base64');
const storyFieldHash = 'sha256-' + digest(storyFieldModule).toString('base64');
const directoryHash='sha256-'+digest(stageScripts.get('/workspace/entrance.js')).toString('base64');
const filmCueHash='sha256-'+digest(stageScripts.get('/workspace/film-cues.mjs')).toString('base64');
const setEditorHash='sha256-'+digest(stageScripts.get('/film-pack/editor.js')).toString('base64');
const openingHash = 'sha256-' + digest(stageScripts.get('/opening-check.js')).toString('base64');
const specialistHash = 'sha256-'+digest(stageScripts.get('/idea-specialist.js')).toString('base64');
const guideEnd = '<!--studio-guide--></body></html>';

function page(response, body, status = 200) {
  if (body.endsWith(guideEnd)) {
    const policy = response.getHeader('Content-Security-Policy');
    if (!/\bscript-src\s/u.test(policy)) {
      response.setHeader('Content-Security-Policy', policy + "; script-src '" + guideHash + "'");
    }
    body = body.slice(0, -guideEnd.length);
    if(status===200)body=withJump(response,body,guideHash);
    body = body +
      `<link rel="stylesheet" href="/studio-guide.css"><script defer src="/studio-guide.js" integrity="${guideHash}"></script></body></html>`;
  }
  response.statusCode = status;
  response.setHeader('Content-Type', 'text/html; charset=utf-8');
  response.end(body);
}

function chatAllowed(scope,runner){
  return canConsultSpecialists(scope)&&(runner.specialistTextConfigured??runner.localTextConfigured)!==false&&
    typeof runner.validateTask==='function';
}

function canvasReply(response, value, status = 200) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cross-Origin-Resource-Policy': 'same-origin' });
  response.end(JSON.stringify(value));
}

function redirect(response, location) {
  response.writeHead(303, { Location: location });
  response.end();
}

function scopedAssignments(runner, agents, scope, productionPipeline = false, target, pipelineInput) {
  return reviewAssignments(agents, scope, async task => {
    try {
      if (productionPipeline && !runner.roundtablePipelineAgent?.(task, scope.workspace, target)) return false;
      if (!await runner.canPrepareProposalTask?.(task, scope.workspace)) runner.validateTask(task, pipelineInput);
      return true;
    } catch (error) {
      if (error instanceof StudioError) return false;
      throw error;
    }
  });
}

function reviewPlanningDraft(error, request, conversations, projectId, fields) {
  if (request.headers.accept === 'application/json') throw error;
  if (error instanceof TeamModelsChanged) {
    return { clients: error.models, review: { fields, members: error.members, message: error.message } };
  }
  if (!(error instanceof PlannerUnavailable)) throw error;
  return { clients: clientAssignments(projectId, conversations.routing(projectId)),
    review: { fields, message: error.message } };
}

async function askCanvas(runner, store, projectId, fields, source, meeting) {
  if (typeof runner.validateTask !== 'function' || (runner.specialistTextConfigured ?? runner.localTextConfigured) === false) {
    throw new StudioError('Connect a text model in Studio team before asking the team.', 409);
  }
  const scope = meeting?.initial ?? store.missions.scope(projectId);
  const roleIds = Object.keys(fields).filter(name => name.startsWith('role-') && fields[name] === 'yes').map(name => name.slice(5));
  if (runner.needsRoleModel) {
    const requested = source.handoffLead ? [...roleIds, source.handoffLead] : roleIds;
    const missing=requested.find(id=>findSpecialist(id) && !store.missions.consultations.modelReference(projectId,id));
    if (missing) throw new StudioError('Choose a model for the '+findSpecialist(missing).name+' in Studio team first.',409);
  }
  const { scopeId, focus, compareAction, delegate } = fields;
  const teamPlan = fields.teamPlan === 'yes';
  const assignments = teamPlan && await canvasPlanAssignments(runner, scope, scopeId, roleIds, store, projectId);
  source.checkSession?.();
  if (meeting) {
    meeting.checkSession();
    if (!assignments.some(item => item.agentId === specialistConsultant.id && item.roleId)) {
      throw new StudioError('Start Local specialist conversations to ask the team.', 409);
    }
  }
  const id = store.missions.draftCanvasQuestion(projectId, { ...source, roleIds, scopeId, teamPlan, focus, assignments, compareAction, delegate,
    ideaMeeting: meeting && { initial: meeting.initial, view: meeting.view, textOnly: meeting.textOnly },
    playableGuide: fields.guide === 'interactive',
    audienceGuide: fields.guide === 'audience',
    productionGuide: fields.guide,
    checkAdvice: fields.checkAdvice === 'yes' && { designChoice: fields.designChoice, testChoice: fields.testChoice } },
    (task, input) => runner.validateTask(task, input));
  return { id, mode: scope.mode };
}

function askTransitionTeam(runner, store, projectId, fields, revisionId, event, returnComparisonId) {
  let transitionClue;
  let question = required(fields.question, 'Transition question', 600);
  if (!returnComparisonId && fields.nextAction?.trim()) {
    question += '\nIntended next action · ' + required(fields.nextAction, 'Next player action', 120);
  }
  if (!returnComparisonId && (fields.clueWords?.trim() || fields.clueSound)) {
    const label = cueLine(fields.clueWords, 'Words to keep');
    transitionClue = { landmark: label, caption: label, sound: choice(fields.clueSound, returnSounds, 'matching sound') };
  }
  return askCanvas(runner, store, projectId, {
    scopeId: fields.scopeId, teamPlan: 'yes', delegate: 'interactive',
    focus: returnComparisonId
      ? 'Use the four creator observations. Explain what changed between skipping and finishing. Improve both gameplay cues, respecting the verdict, and give each a retest.'
      : 'Compare two ways to cue the next action in the game itself. Both ideas must work even if the player skips the entire clip. For each, teach one test after watching and one after skipping. Treat both ideas as untested.',
    ...Object.fromEntries(transitionTeam.map(role => ['role-' + role, 'yes']))
  }, { kind: 'direct', requestId: fields.requestId, transition: event, returnComparisonId, transitionClue,
    firstPlayId: returnComparisonId && fields.firstPlayId, exitReportId: !returnComparisonId && fields.exitReportId,
    exitReplyId: !returnComparisonId && fields.exitReplyId,
    question: required(question, 'Transition question and action', 600), view: { revisionId, source: 'web' } });
}

async function canvasPlanAssignments(runner, scope, scopeId, roleIds, store, projectId) {
  if (!canPlanCanvasReply(scope) || scope.id !== scopeId) throw new StudioError('Reopen Canvas and allow Plan for the Main Studio Agent.', 409);
  const current = id => store.missions.consultations.modelReference(projectId, id);
  const ready = id => {
    const selected = current(id);
    return runner.roleModelAvailable?.(selected) ?? (!runner.needsRoleModel || Boolean(selected));
  };
  const agents = await runner.listAgents?.().catch(() => []) ?? [];
  if (!Array.isArray(agents) || !agents.some(agent => agent?.id === studioLead.id) || typeof runner.validateTask !== 'function') {
    throw new StudioError('Connect the Main Studio Agent to a text model in Studio team.', 409);
  }
  // The generic producer and director jobs use the local default. When a
  // role has a specific model, offer only the named assignment for it.
  const named = leadReviewTeam.filter(role => role !== studioLead &&
    (runner.needsRoleModel || current(role.guideRoleId)));
  const workers = agents.filter(agent => !named.some(role => role.id === agent.id));
  const assignments = await scopedAssignments(runner, workers, scope);
  const available = [...roleIds, projectLeadId,
    ...named.filter(role => scope.agents.includes(role.id)).map(role => role.guideRoleId)];
  return canConsultSpecialists(scope) && agents.some(agent => agent?.id === specialistConsultant.id)
    ? nominatedAssignments(assignments, available.filter(ready)) : assignments;
}

function selectedMatrixWorkers(fields) {
  const prefix = 'target-';
  return Object.keys(fields).filter(key => key.startsWith(prefix) && fields[key] === 'yes').map(key => key.slice(prefix.length)).sort();
}

async function frozenMatrix(runner, { workspace, agents }, workers) {
  const available = runner.networkBuildOptions?.(workspace, agents) ?? [];
  if (!runner.draftNetworkBuild || !workers.every(id => available.some(worker => worker.id === id))) {
    throw new StudioError('Select workers mapped to this Studio workspace.', 409);
  }
  return Promise.all(workers.map(id => runner.draftNetworkBuild(id, workspace, undefined, portablePlans['test-build'], { sharedSource: true })));
}

async function availableLeads(runner, roundtable) {
  const agents = await runner.listAgents?.().catch(() => []);
  if (typeof runner.validateTask !== 'function' || !Array.isArray(agents) ||
      reviewTeam(roundtable).some(role => !agents.some(agent => agent?.id === role.id))) {
    throw new StudioError('The local lead team is unavailable. Check the configured local model and available specialists.', 409);
  }
  return agents;
}

async function councilAssignments(runner, scope) {
  const agents = await runner.listAgents?.().catch(() => []);
  if (typeof runner.validateTask !== 'function' || !Array.isArray(agents) || !agents.some(agent => agent?.id === councilSpecialist.id)) {
    throw new StudioError('The local review council is unavailable. Check the configured local text model.', 409);
  }
  return scopedAssignments(runner, agents, scope);
}

async function verifyCouncilAndroidRelease(evidence, androidApks, androidBundles) {
  const storage = evidence.kind === 'android-apk' ? androidApks : androidBundles;
  if (!storage) throw new StudioError('The saved Android release is unavailable for this review.', 409);
  await storage.verify(evidence);
}

export function createAutomaticRevisionReview({ store, runner, reviewMedia, webBuilds, androidApks, androidBundles, clock = Date.now }) {
  const { missions } = store;
  return async () => {
    const next = missions.nextAutomaticCouncil(clock());
    if (!next) return false;
    const { projectId, revisionId, scopeId } = next;
    const scope = missions.scope(projectId);
    if (scope?.id !== scopeId) return false;
    let source, packet;
    try {
      source = store.councilSource(projectId, revisionId);
      if (!hasCouncilEvidence(source)) {
        missions.automaticCouncilOutcome(next, 'external', 'A council for this revision needs creator observations.');
        return true;
      }
      packet = await councilPacket(source, null, { reviewMedia, webBuilds, automatic: true,
        verifyAndroidRelease: evidence => verifyCouncilAndroidRelease(evidence, androidApks, androidBundles),
        verifyDesktopPackage: evidence => verifyDesktopStartupPackage(desktopStartupBuild(store, projectId, evidence), evidence) });
    } catch {
      missions.automaticCouncilOutcome(next, 'held', 'The saved artifact could not be verified. Open the revision to review its evidence.');
      return true;
    }
    try {
      const assignments = await councilAssignments(runner, scope);
      if (!assignments.length) throw new StudioError('Allow at least one assignment for proposed improvements.', 409);
      missions.draftCouncil(projectId, { scopeId, packet, assignments, audienceNotes: source.audienceNotes, automatic: true });
    } catch {
      missions.automaticCouncilOutcome(next, 'pending', 'Waiting for the local council and an available improvement assignment.', clock() + 30_000);
    }
    return true;
  };
}

function releaseDestination(entry, origin) {
  if (entry.hasHostedVideo) return `${origin}/releases/${entry.id}/watch`;
  if (entry.hasHostedPackage) return `${origin}/releases/${entry.id}/download`;
  return entry.hasWebBuild ? `${origin}/releases/${entry.id}/play` : entry.url;
}

function publicationTargetSelection(fields) {
  if (fields.packageSelection === 'yes') {
    return Object.keys(fields).filter(key => key.startsWith('package-') && fields[key] === 'yes').map(key => key.slice(8));
  }
}

function androidDownloadDetails(target) {
  return target?.platform === 'android' && target.kind === 'download' ? { format: 'APK', minSdk: target.minSdk, abis: target.abis } : {};
}

function releaseDelivery(store, release, origin, campaign) {
  const watch = `${origin}/releases/${release.id}/watch`;
  const targets = store.releaseTargets(release.id);
  const downloads = targets.filter(item => item.kind === 'download');
  const storefronts = targets.filter(item => item.kind === 'store');
  const primary = (release.hasHostedPackage || (campaign && release.destination === 'store')) && releaseTarget({ destination: release.destination, url: release.url,
    evidence: store.revisionBuildEvidence(release.project_id, release.revision_id) });
  const primaryUrl = releaseDestination(release, origin);
  return { destination: { type: release.destination, url: primary?.platform === 'steam' ? steamCampaignUrl(primaryUrl, campaign) : primaryUrl,
      ...(primary?.kind === 'download' && { platform: primary.platform,
        ...(primary.architecture && { architecture: primary.architecture }), ...androidDownloadDetails(primary) }),
      ...(release.ios_channel && { platform: 'ios', channel: release.ios_channel, checkedAt: release.ios_checked_at }),
      ...(release.play_checked_at && { platform: 'android', channel: 'production', checkedAt: release.play_checked_at }) },
    ...(release.releaseDetails && { releaseDetails: release.releaseDetails }),
    ...(release.coverAlt && { cover: { url: `${origin}/releases/${release.id}/cover`, alt: release.coverAlt } }),
    ...(downloads.length && { downloads: downloads.map(target => ({
      platform: target.platform, ...(target.architecture && { architecture: target.architecture }),
      revision: target.revision, ...androidDownloadDetails(target),
      url: `${origin}/releases/${target.id}/download`, releaseUrl: `${origin}/releases/${target.id}`
    })) }),
    ...(storefronts.length && { storefronts: storefronts.map(({ id, platform, channel, revision, url, checkedAt }) => ({
      platform, ...(channel && { channel }), revision, url: platform === 'steam' ? steamCampaignUrl(url, campaign) : url,
      ...(checkedAt && { checkedAt }), releaseUrl: `${origin}/releases/${id}`
    })) }),
    ...(release.hasHostedVideo && { video: { url: `${watch}/media`, format: 'MP4' } }),
    ...(release.hasWebBuild && release.hasWebDownload &&
      { browserBuild: { url: `${origin}/releases/${release.id}/download`, format: 'ZIP' } }),
    ...(release.hasWebBuild && release.hasWebDownload && release.offlineHtml &&
      { offlineWorld: { url: `${origin}/releases/${release.id}/download?format=html`, format: 'HTML' } }),
    ...(release.hasHostedVideo && release.caption_language &&
      { captions: { url: `${watch}/captions`, format: 'WebVTT', language: release.caption_language } }) };
}

function serveCaptions(response, method, captions) {
  if (!captions) throw new StudioError('This version has no caption track.', 404);
  verifyCaptions(captions);
  const body = webVtt(captions);
  response.writeHead(200, { 'Content-Type': 'text/vtt; charset=utf-8', 'Content-Length': Buffer.byteLength(body),
    'Cross-Origin-Resource-Policy': 'same-origin' });
  return response.end(method === 'HEAD' ? undefined : body);
}
function player(response, settings) {
  const capturePolicy = settings.capture ? "; script-src 'self'; img-src blob:" : '';
  const gameplayPolicy = settings.gameplay ? "; connect-src 'self'; media-src blob:" : '';
  const experiencePolicy = settings.experience ? "; script-src 'self'; connect-src 'self'" : '';
  if (settings.gameplay) response.setHeader('Permissions-Policy', 'display-capture=(self)');
  const frameSource = settings.frameOrigin ?? "'self'";
  response.setHeader('Content-Security-Policy', `${response.getHeader('Content-Security-Policy')}; frame-src ${frameSource}${capturePolicy}${gameplayPolicy}${experiencePolicy}`);
  response.setHeader('Referrer-Policy', settings.capture ? 'same-origin' : 'no-referrer');
  return page(response, playPage(settings));
}

function npcJson(response, body, status = 200) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin' });
  return response.end(JSON.stringify(body));
}

function marketingCopyText({ title, creator, revision, copy }, ...details) {
  return [`${title} · ${revision}`, `By ${creator}`, ...details,
    ...copy.map(asset => `\n${marketingChannels[asset.channel]} · ${asset.title}\n${asset.copy}`)
  ].join('\n') + '\n';
}

function placementPreview(store, projectId, kitId, origin) {
  const saved = store.teaserKits.list(projectId, null, null, kitId)[0];
  if (!saved?.release_id) throw new StudioError('Choose a release kit from this project after publication.', 409);
  const revisionId = saved.revision_id;
  const source = rehearsalSource(store, projectId, revisionId, kitId);
  const { kit, clip } = source;
  const step = store.releaseGuide(projectId, revisionId, undefined, kitId);
  const release = store.release(kit.release_id);
  if (step.stage !== 'placement' || !release.current || release.project_id !== projectId || release.revision_id !== revisionId) {
    throw new StudioError('Reopen the current release and check the next step before sharing.', 409);
  }
  const delivery = releaseDelivery(store, release, origin);
  const review = digest(JSON.stringify([step.key, release.id, delivery, clip.id, clip.sha256])).toString('hex');
  const path = `/studio/projects/${projectId}/revisions/${revisionId}/rehearsal`;
  const { startMs, endMs } = step.kit;
  return { source, kit, clip, startMs, endMs, release, delivery, review,
    rehearsal: path + '?kit=' + kitId, clipUrl: path + '/clip?kit=' + kitId };
}

async function downloadShareKit(response, store, projectId, releaseId, origin, { format, campaignId, placement }, libraryFiles) {
  const release = store.release(releaseId);
  if (release.project_id !== projectId) throw new StudioError('This share kit is unavailable.', 404);
  const copy = placement ? [{ channel: placement.channel, title: placement.title, copy: placement.copy }]
    : store.marketing.approvedCopy(projectId, release.revision_id);
  const { title, creator, media, revision } = release;
  const campaign = campaignId && store.audience.campaign(releaseId, campaignId);
  if (campaignId && !campaign) throw new StudioError('Choose a campaign from this release.', 404);
  const releaseUrl = origin + campaignReleasePath(releaseId, campaign);
  const delivery = releaseDelivery(store, release, origin, campaign);
  const summary = { title, creator, format: media, revision, releaseUrl, ...delivery, copy };
  const copyText = marketingCopyText(summary, `Release page ${releaseUrl}`, `Destination ${delivery.destination.url}`);
  if (format === 'zip') {
    const mediaVersions = placement?.versions ?? store.marketing.kitVersions(projectId, release.revision_id,
      store.releaseCovers.get(release.revision_id));
    if (!mediaVersions.length && !copy.length) throw new StudioError('This release has no approved press assets or marketing copy.', 404);
    return downloadPressKit(response, release, summary, copyText, mediaVersions, libraryFiles, {
      placementId: placement?.id,
      recheck: placement && (() => store.launchPlan.pressHandoff(projectId, placement.id))
    });
  }
  if (!copy.length) throw new StudioError('This release has no approved marketing copy.', 404);
  response.setHeader('Content-Disposition', `attachment; filename="gamebrain-share-${releaseId}.${format === 'json' ? 'json' : 'txt'}"`);
  if (format === 'json') {
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    return response.end(JSON.stringify(summary, null, 2));
  }
  response.setHeader('Content-Type', 'text/plain; charset=utf-8');
  return response.end(copyText);
}

async function downloadPrelaunchKit(response, store, projectId, { revisionId, campaignId }, origin, libraryFiles) {
  const { saved, copy, versions, cover } = store.marketing.prelaunchKit(projectId, revisionId);
  const { title, creator, media } = store.project(projectId);
  const campaign = campaignId && store.announcements.campaign(projectId, campaignId);
  if (campaignId && !campaign) throw new StudioError('Choose a campaign from this prelaunch announcement.', 404);
  const announcementUrl = store.announcements.hasPrelaunchAnnouncement(projectId)
    ? origin + announcementCampaignPath(projectId, campaign) : null;
  const summary = { title, creator, format: media, revision: saved.label, stage: 'prelaunch',
    ...(announcementUrl && { announcementUrl }), ...(cover && { cover: { alt: cover.alt_text, sha256: cover.sha256 } }), copy };
  const details = announcementUrl ? [`Project announcement ${announcementUrl}`] : [];
  return downloadPressKit(response, saved, summary, marketingCopyText(summary, 'Prelaunch press kit', ...details),
    versions, libraryFiles, { prelaunch: true });
}

async function downloadTeaserKit(response, store, projectId, revisionId, renderId, id, origin, libraryFiles) {
  const validate = () => store.teaserKits.export(projectId, revisionId, renderId, id);
  const kit = validate();
  const { title, creator, media } = store.project(projectId);
  const summary = { title, creator, format: media, revision: store.revision(projectId, revisionId).label, copy: kit.copy };
  let text;
  if (kit.releaseId) {
    const release = store.release(kit.releaseId);
    if (release.project_id !== projectId || release.revision_id !== revisionId) throw new StudioError('Review the current release.', 409);
    const releaseUrl = origin + campaignReleasePath(kit.releaseId);
    const delivery = releaseDelivery(store, release, origin);
    Object.assign(summary, { releaseUrl }, delivery);
    text = marketingCopyText(summary, 'Release page ' + releaseUrl, 'Destination ' + delivery.destination.url);
  } else {
    summary.stage = 'prelaunch';
    text = marketingCopyText(summary, 'Prelaunch teaser');
  }
  return downloadPressKit(response, kit, summary, text, kit.versions, libraryFiles, { teaserKitId: kit.id, recheck: validate });
}

function httpsOrigin(value, setting, example) {
  if (value === undefined) return null;
  const url = URL.parse(value);
  if (url?.protocol === 'https:' && [url.origin, `${url.origin}/`].includes(value)) return url;
  throw new Error(`Set ${setting} to an HTTPS origin without a path, such as ${example}.`);
}

function desktopStartupBuild(store, projectId, evidence) {
  if (!evidence?.jobId) throw new StudioError('Choose a revision with a verified managed desktop package.', 409);
  const run = evidence.kind === 'portable-engine' ? store.portableEngines.get(projectId, evidence.jobId)
    : !evidence.kind && evidence.engine === 'godot' ? store.godotJobs.build(projectId, evidence.jobId) : null;
  if (!run) throw new StudioError('Choose a revision with a verified managed desktop package.', 409);
  return run;
}

function desktopStartupPlan(store, projectId, revisionId, expectedLog, platform) {
  const evidence = store.revisionBuildEvidence(projectId, revisionId);
  const run = desktopStartupBuild(store, projectId, evidence);
  return draftDesktopStartup({ run, evidence, revisionId, expectedLog, platform });
}

function mappedStartupWorkers(store, runner, projectId, revisions, scope) {
  if (!scope?.actions.includes('test')) return new Map();
  const workers = runner.networkBuildOptions?.(scope.workspace, scope.agents) ?? [];
  if (!workers.length) return new Map();
  return new Map(revisions.flatMap(({ id, buildEvidence }) => {
    if (!buildEvidence?.networkBuild || !desktopStartupTarget(buildEvidence, buildEvidence.platform)) return [];
    const source = store.portableEngines.networkSource(projectId, buildEvidence.jobId);
    const worker = source?.workspace === scope.workspace && workers.find(item => item.id === source.mapping.agentId);
    return worker ? [[id, worker.name]] : [];
  }));
}

function canConveneDesktopStartup(runner, scope) {
  if (!scope?.actions.includes('build') || !scope.actions.includes('test')) return false;
  if (runner.networkBuildOptions?.(scope.workspace, scope.agents)?.length) return true;
  return Boolean(runner.desktopStartupPlatform && canRunDesktopStartup(scope) && scope.agents.some(agentId =>
    runner.roundtableDesktopPipelineAgent?.({ agentId, action: 'build' }, scope.workspace)));
}

export function createStudioServer({ store, accessKey, runner = createOpenBotClient(), privateOrigin, publicPlayerOrigin, reviewMedia, webBuilds, prototypeWorkspace,
  libraryFiles, workbenchFiles, npcPreview, androidApks, androidBundles, appleDistribution, googlePlay, steamInstall, flow, earth, terrain, city, nedo, nedoRunner, genie, motion, gameplay, environmentScratchRoot, blenderSequence,
  githubToolSearch = createGitHubToolSearch(), forumRequest, releaseRequest, timingRequest, controlRequest, deliveryRequest, issueRequest, polyHaven = createPolyHaven(), placeSearch = createPlaceSearch(),
  missionDispatch = true, publicNpcs = false, screeningClock = Date.now, dictationModel, moveExporter, recordingEditor, bloodshotPreview, daylightMeter, performanceFit, cameraFit, playableClip, sheetWorker, filmPrinter, trailerPrinter, photoWorker, reconstructionWorker, tour = false,
  layoutExporter = libraryFiles && createLayoutExporter({libraryFiles}),
  performanceExporter,landscapeExporter,
  streetExporter = libraryFiles && createStreetExporter({libraryFiles}) }) {
  if (typeof accessKey !== 'string' || accessKey.length < 20 || accessKey.length > 256) {
    throw new Error('The Studio access key must be 20–256 characters.');
  }
  if (tour && missionDispatch) throw new Error('Use the tour with automatic missions held.');
  const serveAudition=auditionDesk();
  const cutExporter=layoutExporter??createLayoutExporter({});
  const nativeFilmExport = (libraryFiles || reviewMedia) && environmentScratchRoot &&
    createNativeFilmExport({store,webBuilds,libraryFiles,scratchRoot:environmentScratchRoot});
  const takeTrial=takeTrials({store,libraryFiles,scratchRoot:environmentScratchRoot});
  const printIntake=createPrintIntake({store,libraryFiles,scratchRoot:environmentScratchRoot,
    canDirect:!!playableClip,printer:nativeFilmExport});
  const firstVisit = tour && createTour({ tracking: !!(bloodshotPreview && playableClip), store, libraryFiles, webBuilds, sheetWorker, recordingEditor, filmPrinter, layoutExporter, scratchRoot: environmentScratchRoot });
  let packingIcons = false;
  const expectedKey = digest(accessKey);
  async function savedEdits(project, missionId, inline = true, scene, crewResult) {
    const notes = store.reviewDirections(project.id, missionId, inline ? 4 : -1, crewResult);
    if (!notes.length) return '';
    // Each discussion works from one view. Resolve its tools once, even
    // when the creator saved several different versions of an option.
    const { revisionId, source, outcome, ms } = notes[0];
    const build = webBuilds && ['web', 'clip'].includes(source)
      && store.revisionWebBuild(project.id, revisionId, { optional: true })?.build;
    const prototype = project.media === 'game' && build && editablePrototype(build);
    const workspace = !crewResult && project.media === 'game' && source === 'web' && build && !outcome;
    const recut = source === 'preview' && ms !== null && store.content.recutDuration(project.id, revisionId) > ms;
    let copy = recut;
    if (outcome && build?.playableFilm && notes.some(note => !note.copyId)) {
      // Two different scenes can use byte-identical clips. Follow the
      // recorded choice or timeout to the actual file in the saved player.
      try {
        const to = scene ?? recordedOutcome(await filmOutcomes(build, webBuilds), outcome).to;
        copy = store.content.outcomeCut(project.id, to, build.playableFilm.sourceRenders)?.canCopy;
      } catch (error) {
        if (!(error instanceof StudioError)) throw error;
        // Keep the mission readable when the original media is unavailable.
      }
    }
    return savedDirectionPanel(project.id, missionId, notes, { inline, copy, recut, prototype, workspace, crewResult });
  }

  function previewTools() {
    return { vite: runner.browserBuildConfigured, godot: runner.canBuildGodotWeb, coordinator: runner.localTextConfigured,
      portable: runner.portableEngineConfigured, qa: runner.browserQaConfigured, canRepair: runner.sourceReviewConfigured };
  }

  function retryScene(projectId, currentId, id) {
    if (!id) return;
    const before = originalExit(store.browserQaJobs, projectId, id);
    if (before.report.revisionId !== currentId) throw new StudioError('Choose the game from this Watch and Skip check.', 409);
    return { id, event: before.check.event };
  }

  async function cinematicProject(project, revisionId, repairId) {
    if (project.media !== 'game' || !webBuilds || !libraryFiles || store.npcCards.revision(revisionId)) {
      throw new StudioError('Choose an original browser game without live character bindings.', 409);
    }
    const { build, label } = store.revisionWebBuild(project.id, revisionId);
    const source = await cinematicSource(webBuilds, build);
    if (source.kind !== 'custom') throw new StudioError('Use the existing event list for this game.', 409);
    const before = repairId && originalExit(store.browserQaJobs, project.id, repairId);
    if (before && before.trigger.revisionId !== revisionId) throw new StudioError('Choose the original game from this check.', 409);
    return { revisionId, label, fingerprint: source.fingerprint, ...(before && { repair: repairContext(before) }) };
  }

  function previewSettings({ scopeId, requestId, builder, preset, previewRetries, previewMinutes, eventCheck, ...fields }, repair) {
    if (!runner.freezeRoundtablePipeline) throw new StudioError('Enable a local browser build worker.', 409);
    if (eventCheck !== undefined) {
      if (!isGameEvent(eventCheck)) throw new StudioError('Check the proposed cinematic event name.');
      if (fields.previewObjective?.trim()) {
        fields.previewOutcome = 'event';
        fields.previewExpected = eventCheck;
      } else if (fields.plan?.trim()) {
        fields.plan = fields.plan.trim() + '\nexpect event | ' + eventCheck;
      }
    }
    if (repair && (previewRetries || ['profile', 'plan', 'previewObjective', 'previewReady', 'previewExpected', 'previewOutcome'].some(key => fields[key] !== undefined))) {
      throw new StudioError('Use the saved event check for this correction.', 409);
    }
    const playtest = repair?.playtest ?? previewPlaytest(fields);
    if (playtest?.previewGoal && !runner.localTextConfigured) throw new StudioError('Enable local specialist planning for the QA Lead.', 409);
    if (playtest && !runner.browserQaConfigured) throw new StudioError('Enable browser playtesting on this host.', 409);
    if (previewRetries && !playtest) throw new StudioError('Describe a QA scenario or enter steps before allowing preview repairs.');
    if (previewRetries && !runner.sourceReviewConfigured) throw new StudioError('Enable Source Review for automatic preview repairs.', 409);
    const cycle = previewRetries && { index: 0, retries: Number(choice(previewRetries, repairAttempts, 'preview repair limit')),
      minutes: Number(choice(previewMinutes, repairMinutes, 'preview repair time')) };
    return { scopeId, requestId, builder, preset: builder === godotSpecialist.id ? preset : undefined, playtest,
      ...(repair && { repairId: repair.id }),
      ...(cycle && { cycle }) };
  }

  function previewRecipe(workspace, settings) {
    return runner.freezeRoundtablePipeline({ agentId: settings.builder, actions: ['build'] }, workspace,
      { target: 'browser', godotPreset: settings.preset });
  }

  const dictate = createDictation(dictationModel);
  function enableDictation(response, canvas = false, music = false) {
    if (!dictate) return false;
    response.setHeader('Permissions-Policy', 'microphone=(self), camera=(), display-capture=()');
    const extensions = canvas ? '' : "; script-src 'self'; connect-src 'self'; media-src blob:" + (music ? " 'self'" : '');
    response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + extensions);
    return true;
  }
  async function allowProduction(request, session, projectId, kind, fields) {
    const setup = store.missions.productionSetup(projectId, kind);
    if (!setup || setup.pending || (!setup.workspace && !prototypeWorkspace) || setup.scopeId !== fields.scopeId ||
        fields.allow !== kind || fields.mode !== setup.mode ||
        (fields.phone !== undefined && (fields.phone !== 'yes' || kind !== 'game' || !runner.browserQaConfigured))) {
      throw new StudioError('Check the available workers and current project permissions before trying again.', 409);
    }
    const directory = setup.workspace ?? join(prototypeWorkspace, projectId);
    if (!setup.workspace) await mkdir(directory, { recursive: true, mode: 0o700 });
    const workspace = await resolveWorkspace(directory);
    if (sessions.find(session.origin, request.headers.cookie)?.id !== session.id) {
      throw new StudioError('Sign in again to set production permissions.', 401);
    }
    store.missions.allowProduction(projectId, kind, { workspace, mode: fields.mode, scopeId: fields.scopeId,
      automatic: fields.automatic, phone: fields.phone === 'yes' });
  }
  const trustedAddress = httpsOrigin(privateOrigin, 'GAMEBRAIN_PRIVATE_ORIGIN', 'https://studio.example.com');
  const publicPlayer = httpsOrigin(publicPlayerOrigin, 'GAMEBRAIN_PUBLIC_PLAYER_ORIGIN', 'https://play.example.com');
  const studioHosts = ['127.0.0.1', 'localhost', trustedAddress?.hostname.replace(/\.$/u, '')];
  if (publicPlayer && studioHosts.includes(publicPlayer.hostname.replace(/\.$/u, ''))) {
    throw new Error('Use a different hostname for GAMEBRAIN_PUBLIC_PLAYER_ORIGIN than for Studio.');
  }
  const sessions = createStudioSessions();
  const helms=createHelms();
  const partySeats=createHelms(Date.now,{
    occupied:'This seat is taken. Choose another or watch.',
    limit:'Too many active seats. Release another seat first.',
    expired:'This seat is no longer connected. Choose an available seat to resume.'
  });
  const streamApk = createPrivateStreamer();
  const screenings = new Map();
  const firstPlays = createFirstPlays({ sessions, clock: screeningClock, comparisons: store.comparisons,
    firstScreenings: store.firstScreenings, choiceResponses: store.choiceResponses, firstReaders: store.firstReaders,
    teaserResponses: store.teaserResponses, returnFeedback: store.returnFeedback, screenings, reserveScreening });

  async function inviteViewer(session, projectId, revisionId, checkHost, trial) {
    const film = await measuredFilm(store, reviewMedia, projectId, revisionId, checkHost);
    firstPlays.inviteFilm(session, projectId, revisionId, film, trial);
  }

  function invitePlayer(session, projectId, saved, pair, side, trial) {
    if (!pair || !webBuilds) throw new StudioError('Choose a playable cue comparison.', 409);
    const revision = side === 'marker' ? saved.baseline_id : saved.candidate_id;
    const { build } = store.revisionWebBuild(projectId, revision);
    if (store.npcCards.revision(revision) || store.npcCards.revision(build.cinematic.revisionId)) {
      throw new StudioError('Choose a game without live character bindings.', 409);
    }
    firstPlays.invite(session, projectId, saved, pair, side, build, trial);
  }

  const audienceDialogue = publicNpcs && npcPreview && webBuilds ? createPublicNpcSessions(npcPreview, id => {
    try {
      const entry = store.release(id);
      if (entry.current && entry.media === 'game' && entry.hasWebBuild) {
        const snapshot = store.npcCards.revision(entry.revision_id);
        if (snapshot) return { ...snapshot, revisionId: entry.revision_id };
      }
    } catch (error) {
      if (!(error instanceof StudioError) || error.status !== 404) throw error;
    }
    return null;
  }) : null;
  function activeScreening(id, origin) {
    const entry = screenings.get(id);
    if (entry?.origin === origin && entry.until > screeningClock() && sessions.list().some(session => session.id === entry.sessionId)) {
      entry.check?.();
      return entry;
    }
  }
  // Making room for a preview must not interrupt an invited first play.
  function reserveScreening() {
    if (screenings.size < 128) return;
    const oldest = [...screenings].find(([, entry]) => !entry.firstPlay);
    if (!oldest) throw new StudioError('Close another playtest first.', 429);
    screenings.delete(oldest[0]);
  }
  function prepareScreening(revisionId, build, origin, session, canvasProject, rehearsal = false) {
    const now = screeningClock();
    const characters = store.npcCards.revision(revisionId);
    for (const [id, screening] of screenings) {
      if (screening.until <= now) screenings.delete(id);
    }
    const existing = !characters && [...screenings].find(([, screening]) =>
      !screening.firstPlay && screening.sessionId === session.id && screening.build.id === build.id && screening.canvasProject === canvasProject &&
      screening.revisionId === revisionId && screening.rehearsal === rehearsal && !screening.npc);
    let id = existing?.[0];
    if (!id) {
      reserveScreening();
      id = randomBytes(16).toString('base64url');
    }
    const minutes = build.playableFilm ? 60 : 15;
    const duration = minutes * 60 * 1000;
    screenings.set(id, { build, origin, sessionId: session.id, revisionId, canvasProject, rehearsal, duration, until: now + duration,
      npc: characters && npcPreview?.start(characters) });
    return { src: `/screen-assets/${id}/`, characters };
  }

  function releaseReview(projectId, variant, source, scope) {
    const { id, build } = variant;
    return {
      variant, scope, configured: runner.localTextConfigured,
      listing: store.listingPreview(projectId, id, []),
      draft: store.listingDraft(projectId, id),
      report: build && store.browserQaJobs.list(projectId, id)
        .find(report => !report.cinematicReturn && report.manifestSha256 === webBuildFingerprint(build) && (!build.playableFilm || report.film)),
      launch: store.marketing.launchProgress(projectId, id, source)
    };
  }

  async function serveDialogue(request, response, origin, character, entry, active, admit) {
    if (request.headers.origin && request.headers.origin !== 'null' && request.headers.origin !== origin) {
      return npcJson(response, { error: 'Open live dialogue from the game player.' }, 403);
    }
    if (!entry?.npc || !npcPreview) return npcJson(response, { error: 'Live dialogue is unavailable in this play session.' }, 404);
    if (request.method === 'GET' && !character) return npcJson(response, { characters: npcPreview.list(entry.npc) });
    if (request.method !== 'POST' || !character) return npcJson(response, { error: 'Choose a character to speak to.' }, 405);
    const disconnect = new AbortController();
    const closed = () => { if (!response.writableFinished) disconnect.abort(); };
    response.once('close', closed);
    try {
      admit?.();
      const input = await formData(request, 4096);
      const result = await npcPreview.reply(entry.npc, character, input, () => active() === entry, disconnect.signal);
      if (!response.destroyed) return npcJson(response, result);
    } catch (error) {
      if (!response.destroyed) {
        if (error instanceof StudioError) return npcJson(response, { error: error.message }, error.status);
        return npcJson(response, { error: 'Live dialogue is unavailable.' }, 503);
      }
    } finally {
      response.off('close', closed);
    }
  }
  const loadLibraryScript = libraryFiles && libraryReferenceLoader(store.library, libraryFiles);

  async function draftVoice(projectId, fields) {
    if (!runner.draftVoice || !reviewMedia) throw new StudioError('Voice rendering is unavailable on this host.', 409);
    if (!fields.referenceId) return runner.draftVoice(fields);
    if (fields.script?.trim()) throw new StudioError('Choose a Library script or enter text for this take.');
    if (!loadLibraryScript) throw new StudioError('Library scripts are unavailable on this host.', 409);
    const scriptSource = store.library.referenceIdentity(projectId, fields.referenceId);
    const script = await loadLibraryScript(scriptSource);
    if (script.length > voiceScriptLimit) throw new StudioError(`Use a Library script with at most ${voiceScriptLimit} characters.`);
    return runner.draftVoice({ ...fields, script }, scriptSource);
  }

  async function pinGameScene({ render, fields, games, reviewed, request, response, session, origin }) {
    if (fields.sha256 !== render.preview.sha256 || fields.track !== (render.captions?.sha256 ?? '')) {
      throw new StudioError('Review the video and captions before pinning the cut.', 409);
    }
    const game = games.find(item => item.projectId + '/' + item.id === fields.game);
    if (!game) throw new StudioError('Choose a saved browser game without live character bindings.', 409);
    if (fields.review !== undefined && !reviewed.some(item =>
      item.comparisonId === fields.review && item.revisionId === game.id)) {
      throw new StudioError('Reopen this cut to check which game used the earlier scene.', 409);
    }
    const current = store.revisionWebBuild(game.projectId, game.id).build;
    const previous = current.cinematic;
    const original = previous ? store.revisionWebBuild(game.projectId, previous.revisionId).build : current;
    if (previous && (previous.fingerprint !== webBuildFingerprint(original) || store.npcCards.revision(previous.revisionId))) {
      throw new StudioError('Reopen the original game before adding a scene.', 409);
    }
    const source = await cinematicSource(webBuilds, original, previous?.kind);
    retryScene(game.projectId, game.id, fields.retryExit);
    if (fields.eventReport) checkedGameEvent(store.browserQaJobs.get(game.projectId, fields.eventReport), game.id, source);
    const pinned = await pinRender(game.projectId, render.id, render.preview, {
      title: render.title, label: `Game scene · ${render.id.slice(0, 8)}`, tool: 'GameBrain Content Studio · FFmpeg'
    }, 'game-scene.mp4', (saved, restored) => {
      if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before pinning.', 401);
      if (restored && store.announcements.details(game.projectId).published?.trailerId === saved.versionId) {
        throw new StudioError('This clip was a public trailer. Check the announcement before restoring the pin.', 409);
      }
      return saved;
    });
    return redirect(response, `/studio/projects/${game.projectId}/revisions/${game.id}/cinematics?scene=${pinned.versionId}` +
      (render.captions ? '&track=' + render.captions.sha256 : '') + (fields.review ? '&review=' + fields.review : '') +
      (fields.retryExit ? '&retryExit=' + encodeURIComponent(fields.retryExit) : '') +
      (fields.eventReport ? '&eventReport=' + encodeURIComponent(fields.eventReport) : ''));
  }

  async function launchTeamMission(projectId, fields, teaser) {
    const scope = store.missions.scope(projectId);
    if (!canConsultSpecialists(scope) || scope.id !== fields.scopeId) {
      throw new StudioError('Allow Plan for Local specialist conversations and review the current project scope.', 409);
    }
    const agents = await runner.listAgents?.().catch(() => []);
    if (typeof runner.validateTask !== 'function' || !Array.isArray(agents) || !agents.some(agent => agent.id === specialistConsultant.id)) {
      throw new StudioError('The launch team needs an available local text model.', 409);
    }
    return store.missions.draftLaunchCampaign(projectId, fields, (task, input) => runner.validateTask(task, input), teaser);
  }

  async function pinRender(projectId, renderId, media, provenance, filename, usePinned) {
    const existing = store.library.savedRender(renderId, media);
    if (existing) {
      await libraryFiles.verify(store.library.version(existing.assetId, existing.versionId));
      if (usePinned) return store.library.saveRender(projectId, renderId, media, provenance, undefined, usePinned);
      store.library.pin(projectId, existing.assetId, existing.versionId);
      return existing;
    }
    return reviewMedia.withVerified(media, (handle, info) => libraryFiles.retainRender(handle, info, media,
      snapshot => store.library.saveRender(projectId, renderId, media, provenance, snapshot, usePinned), filename));
  }

  function storyboardShot(projectId, { boardId, boardVersion, shotId }) {
    if (![boardId, boardVersion, shotId].some(Boolean)) return undefined;
    if (!studioId.test(boardId ?? '') || !/^[1-9][0-9]{0,14}$/u.test(boardVersion ?? '') || !studioId.test(shotId ?? '')) {
      throw new StudioError('Open the shot from a saved storyboard version.');
    }
    return store.storyboards.shot(projectId, boardId, Number(boardVersion), shotId);
  }

  function blenderProvenance(render) {
    const { film, version, startFrame, endFrame } = render.blender;
    const provenance = { title: render.title, label: `Frames ${startFrame}–${endFrame}`, tool: `Blender ${version}` };
    if (film) {
      const combined = (field, max) => {
        const text = [film[field], film.score?.[field]].filter(Boolean).join(' · ');
        return text.length <= max ? text : `See scene ${film.sourceId} and score ${film.score.version_id} in Library.`;
      };
      provenance.credit = combined('credit', 200);
      provenance.rights = combined('rights', 400);
    }
    return provenance;
  }

  function playableRelease(id) {
    const entry = store.release(id);
    if (!webBuilds || !entry.hasWebBuild) throw new StudioError('This release has no hosted player.', 404);
    const { build } = store.revisionWebBuild(entry.project_id, entry.revision_id);
    return { entry, build };
  }

  async function verifyDistribution(projectId, { evidence, url }) {
    let appleCheck;
    let playCheck;
    if (evidence?.kind === 'apple-distribution') {
      if (!appleDistribution) throw new StudioError('App Store Connect checks are unavailable on this host.', 409);
      appleCheck = await appleDistribution.checkPublication(evidence, url);
    }
    if (evidence?.kind === 'android-bundle') {
      if (!androidBundles) throw new StudioError('The saved Android bundle is unavailable on this host.', 409);
      await androidBundles.verify(evidence);
      if (evidence.googlePlay) {
        if (!googlePlay) throw new StudioError('Google Play checks are unavailable on this host.', 409);
        playCheck = await googlePlay.checkPublication(evidence, url);
      }
    }
    if (evidence?.kind === 'android-apk') {
      if (!androidApks) throw new StudioError('The saved Android APK is unavailable on this host.', 409);
      await androidApks.verify(evidence);
    } else if (evidence?.hostedPackage) await verifyRevisionPackage(store, projectId, evidence);
    return { appleCheck, playCheck };
  }

  async function verifyPublication(projectId, revisionId, publication) {
    const cover = store.releaseCovers.forPublication(revisionId);
    if (cover) {
      if (!libraryFiles) throw new StudioError('Cover storage is unavailable on this host.', 409);
      await libraryFiles.readImage(cover);
    }
    const checks = await verifyDistribution(projectId, publication);
    const savedWebBuild = store.revisionWebBuild(projectId, revisionId, { optional: true })?.build;
    if (savedWebBuild) {
      if (!webBuilds) throw new StudioError('The saved browser build is unavailable on this host.', 409);
      await webBuilds.verify(savedWebBuild);
    }
    const hosted = store.hostedPreview(projectId, revisionId);
    if (hosted) {
      if (!reviewMedia) throw new StudioError('The hosted video is unavailable.', 409);
      await reviewMedia.verify(hosted.media);
      if (hosted.captions) verifyCaptions(hosted.captions);
    }
    return { ...checks, coverKey: cover?.reviewKey };
  }

  const server = createServer(async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
    response.setHeader('Referrer-Policy', 'same-origin');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    const host = request.headers.host;
    const port = server.address()?.port;
    const playerHost = publicPlayer && publicPlayer.host === host;
    let back = '/';
    try {
      const isLoopback = host === `127.0.0.1:${port}` || host === `localhost:${port}`;
      const origin = playerHost ? publicPlayer.origin :
        trustedAddress && trustedAddress.host === host ? trustedAddress.origin : isLoopback ? `http://${host}` : null;
      if (!origin) throw new StudioError('Use a configured GameBrain address.', 400);
      const url = new URL(request.url, origin);
      if (url.origin !== origin) throw new StudioError('Invalid request address.', 400);
      const path = url.pathname;
      const { method } = request;
      const publicAssets = path.match(publicAssetsRoute);
      const liveAssets = path.match(publicNpcAssetsRoute);
      if (liveAssets && (!publicPlayer || playerHost)) {
        const [, id, file] = liveAssets;
        const active = () => audienceDialogue?.active(id, origin);
        const entry = active();
        const dialogue = file.match(characterEndpoint);
        if (dialogue) return await serveDialogue(request, response, origin, dialogue[1], entry, active, audienceDialogue?.admit);
        if (!entry) throw new StudioError('Open a fresh player for live dialogue.', 404);
        if (method !== 'GET' && method !== 'HEAD') throw new StudioError('Method not allowed.', 405);
        const ancestors = playerHost ? [`http://127.0.0.1:${port}`, `http://localhost:${port}`, trustedAddress?.origin].filter(Boolean) : [origin];
        return await webBuilds.serve(request, response, entry.build, file, origin, `/live-play/${id}/`, ancestors);
      }
      if (playerHost) {
        if (!publicAssets) throw new StudioError('Player asset not found.', 404);
        if (method !== 'GET' && method !== 'HEAD') {
          response.setHeader('Allow', 'GET, HEAD');
          throw new StudioError('Method not allowed.', 405);
        }
        const [, id, file] = publicAssets;
        const { build } = playableRelease(id);
        const ancestors = [`http://127.0.0.1:${port}`, `http://localhost:${port}`, trustedAddress?.origin].filter(Boolean);
        return await webBuilds.serve(request, response, build, file, origin, `/play-assets/${id}/`, ancestors);
      }
      const release = path.match(releaseRoute);
      const announcement = path.match(announcementRoute);
      const preview = path.match(previewRoute);
      const guestVideo = path.match(/^\/first-screening\/([A-Za-z0-9_-]{32})\/(media|captions)$/u);
      const androidApk = path.match(androidApkRoute);
      const androidBundle = path.match(androidBundleRoute);
      const revisionPackage = path.match(revisionPackageRoute);
      const blenderModelsTarget = path.match(blenderModelsRoute);
      const motionGenerationTarget = path.match(motionGenerationRoute);
      const nedoTarget = path.match(nedoRoute);
      const tripoModelsTarget = path.match(tripoModelsRoute);
      const higgsfieldTarget = path.match(higgsfieldRoute);
      const geniePreviewTarget = path.match(geniePreviewRoute);
      const generation = path.match(artGenerationRoute);
      const gameDesignTarget = path.match(gameDesignRoute);
      const workbenchTarget = path.match(workbenchRoute);
      const browserQaTarget = path.match(browserQaRoute);
      const shotDirection = path.match(directionRoute);
      const renderPreview = path.match(renderPreviewRoute);
      const auditionTarget = path.match(auditionRoute);
      const voiceTarget = path.match(voiceRoute);
      const materialsTarget = path.match(materialsRoute);
      const scoreTarget = path.match(scoreRoute);
      const motif = path.match(motifRoute);
      const soundTarget = path.match(soundRoute);
      const musicTarget = path.match(musicRoute);
      const assetTarget = path.match(libraryAssetRoute);
      const assetMedia = ['preview', 'download'].includes(assetTarget?.[4]);
      const studioPlay = path.match(studioPlayRoute);
      const privateAssets = path.match(privateAssetsRoute);
      const npcDialogue = path.match(npcDialogueRoute);
      const environmentTarget = path.match(environmentRoute);
      const iconTarget = path.match(iconRoute);
      const privateMedia = path.match(roomRoute)?.[3] === 'reference' || motif || scoreTarget?.[4] || shotDirection?.[4] === 'preview' || iconTarget?.[2] || preview?.[3] || studioPlay?.[3] || materialsTarget?.[3] || androidApk || androidBundle || revisionPackage || blenderModelsTarget?.[3] === 'download' || assetMedia || renderPreview
        || (method==='GET'&&path.match(reframeShotRoute)?.[3]==='edit')
        || (method==='GET'&&url.searchParams.has('movie')&&path.match(playableDetailRoute)?.[2]==='titles')
        || environmentTarget?.[3] === 'course-map' || ['blend', 'bvh'].includes(motionGenerationTarget?.[4])
        || ['blend', 'cache'].includes(nedoTarget?.[4])
        || tripoModelsTarget?.[3] === 'download' || higgsfieldTarget?.[3] === 'preview' || geniePreviewTarget?.[3] === 'video' || generation?.[3] === 'preview'
        || workbenchTarget?.[3] === 'image' || voiceTarget?.[3] === 'preview' || musicTarget?.[3] === 'preview' || soundTarget?.[3] === 'preview'
        || ['screenshot', 'inspection'].includes(browserQaTarget?.[3]) || gameDesignTarget?.[3] === 'download';
      const publicMedia = ['cover', 'watch/media', 'watch/captions'].includes(release?.[2]) || announcement?.[3];
      if (method !== 'GET' && method !== 'POST' &&
          !(method === 'HEAD' && (guestVideo || privateMedia || publicMedia || publicAssets || privateAssets || release?.[2] === 'download'))) {
        throw new StudioError('Method not allowed.', 405);
      }
      if (method === 'GET' && path === '/favicon.ico') {
        response.setHeader('Content-Type','image/svg+xml');
        response.setHeader('Cache-Control','public, max-age=86400');
        return response.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x="1" y="1" width="30" height="30" rx="5" fill="#171513" stroke="#f3c167" stroke-width="2"/><path d="M23 10a9 9 0 1 0 0 12v-6h-7" fill="none" stroke="#f3c167" stroke-width="3"/></svg>');
      }
      if (method === 'GET' && (path === '/studio-guide.js' || path === '/studio-guide.css')) {
        response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
        return await (path.endsWith('.js') ? sendGuide : sendGuideStyle)(request, response);
      }
      if (method==='GET'&&path==='/ground-markers'){
        response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'");
        return page(response,markerSheets());
      }
      if (method === 'GET' && environmentScripts.has(path)) {
        response.setHeader('Content-Type', 'text/javascript; charset=utf-8');
        return response.end(environmentScripts.get(path));
      }
      if (method === 'POST' && request.headers.origin !== origin
          && !(npcDialogue && (request.headers.origin === 'null' || request.headers.origin === undefined))) {
        throw new StudioError('Submit this form from GameBrain.', 403);
      }

      if (guestVideo && reviewMedia) {
        if (method === 'POST') throw new StudioError('Method not allowed.', 405);
        const { media, captions } = firstPlays.film(origin, guestVideo[1]);
        if (guestVideo[2] === 'captions') return serveCaptions(response, method, captions);
        return await reviewMedia.serve(request, response, media);
      }
      const readerGuest = path === '/first-invitation';
      const filmGuest = path === '/first-screening';
      const choiceGuest = path === '/first-choice';
      const editionGuest = path === '/first-reader';
      if (readerGuest || ((path === '/first-play' || choiceGuest || editionGuest) && webBuilds) || (filmGuest && reviewMedia)) {
        response.setHeader('Referrer-Policy', 'no-referrer');
        if (method === 'GET') {
          response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') +
            "; script-src 'self'; connect-src 'self'; " + (readerGuest ? "media-src 'self'; frame-src 'self'" : filmGuest ? "media-src 'self'" : "frame-src 'self'"));
          return page(response, readerGuest ? readerPage() : editionGuest ? readingGuest() : choiceGuest ? firstChoiceGuest() :
            filmGuest ? firstScreeningPage() : firstPlayPage());
        }
        try {
          const fields = editionGuest ? await formData(request, 8192, ['action','token'], ['moment','reaction','observation']) :
            await formData(request, 8192);
          return canvasReply(response, firstPlays.respond(origin, fields, path.slice('/first-'.length),
            readerGuest ? store.marketing.invitationResponses : undefined));
        } catch (error) {
          if (!(error instanceof StudioError)) throw error;
          return canvasReply(response, { error: error.message }, error.status);
        }
      }
      if (method === 'GET' && path === '/story-rehearsal.html') {
        response.setHeader('Content-Security-Policy', storyRehearsal.policy);
        return page(response, storyRehearsal.html);
      }
      if (method === 'GET' && (path.startsWith('/cast/')||path.startsWith('/rooms/vendor/')||path.startsWith('/scout/vendor/')||path.startsWith('/street/vendor/')||path.startsWith('/harbor/vendor/')||path.startsWith('/story-lab/vendor/'))) {
        const modulePath = path.replace(/^\/(?:harbor|story-lab|street|scout|rooms)\/vendor\//u,'/cast/vendor/');
        const vendor = vendors.get(modulePath.replace(/^\/cast\/vendor\/(three\.(?:module|core)\.js)$/u,'/cast/$1'));
        if (vendor) {
          response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
          return await vendor(request,response);
        }
        const script = castModule(modulePath);
        if (script) {
          response.setHeader('Content-Type', path.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8');
          response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
          return response.end(await script);
        }
      }
      if(method==='GET'&&fontUrls.includes(path)){
        response.setHeader('Content-Type',path.endsWith('.woff2')?'font/woff2':'text/plain; charset=utf-8');
        response.setHeader('Cross-Origin-Resource-Policy','same-origin');
        return response.end(await readFont(path));
      }
      if (method === 'GET' && path === '/look/mediabunny.min.mjs') return await sendMediaBunny(request, response);
      if (method === 'GET' && sharedText.has(path)) return await sharedText.get(path)(request, response);
      if (method === 'GET' && path === '/leaderboard') {
        return page(response, creatorLeaderboardPage(store.creatorLeaderboard()));
      }
      if (announcement) {
        const [, projectId, action, versionId, captions] = announcement;
        const publicPath = `/projects/${projectId}`;
        if (versionId && ['GET', 'HEAD'].includes(method)) {
          if (!libraryFiles) throw new StudioError('This trailer is unavailable.', 404);
          if (captions) return serveCaptions(response, method, store.announcements.publicTrailerCaptions(projectId, versionId));
          return await libraryFiles.serve(request, response, store.announcements.publicTrailer(projectId, versionId), true);
        }
        if (method === 'POST' && action === 'activity') {
          store.announcements.recordVisit(projectId, await formData(request, 1024));
          return response.writeHead(204).end();
        }
        const viewer = store.community.viewer(origin, request.headers.cookie);
        if (method === 'GET' && !action && !versionId) {
          const entry = store.announcements.publicAnnouncement(projectId);
          const campaign = store.announcements.campaign(projectId, url.searchParams.get('campaign'));
          const trailerPolicy = libraryFiles && entry.trailer ? "; media-src 'self'" : '';
          const activityPolicy = campaign ? "; script-src 'self'; connect-src 'self'" : '';
          if (trailerPolicy || activityPolicy) response.setHeader('Content-Security-Policy',
            response.getHeader('Content-Security-Policy') + trailerPolicy + activityPolicy);
          return page(response, announcementPage(entry, origin, { viewer, campaign,
            following: viewer && store.announcements.isFollowing(projectId, viewer.id), showTrailer: Boolean(libraryFiles) }));
        }
        if (method === 'POST' && action === 'follow') {
          if (!viewer) throw new StudioError('Sign in to Community to follow projects.', 401);
          const { intent, from, releaseId, campaign } = await formData(request);
          back = from === 'following' ? '/following' : publicPath;
          let announcementCampaign;
          if (releaseId) {
            const source = store.release(releaseId);
            if (source.project_id !== projectId) throw new StudioError('Choose the release of this project.', 404);
            back = campaignReleasePath(source.id, store.audience.campaign(source.id, campaign));
          } else if (from !== 'following') {
            store.announcements.publicAnnouncement(projectId);
            announcementCampaign = store.announcements.campaign(projectId, campaign);
            back = announcementCampaignPath(projectId, announcementCampaign);
          }
          store.announcements.follow(projectId, viewer.id, intent, announcementCampaign);
          return redirect(response, back);
        }
        throw new StudioError('Method not allowed.', 405);
      }
      const creatorTarget = path.match(creatorRoute);
      if (method === 'POST' && creatorTarget?.[2]) {
        const [, creatorId] = creatorTarget;
        const viewer = store.community.viewer(origin, request.headers.cookie);
        if (!viewer) throw new StudioError('Sign in to Community to follow creators.', 401);
        back = `/creators/${creatorId}`;
        const { intent, from } = await formData(request);
        if (from === 'following') back = '/following';
        store.creators.follow(creatorId, viewer.id, intent);
        return redirect(response, back);
      }
      if (method === 'GET' && (path === '/' || path === '/creators' || path === '/following' ||
          (creatorTarget && !creatorTarget[2]))) {
        response.setHeader('Content-Security-Policy', `${response.getHeader('Content-Security-Policy')}; img-src 'self'`);
        const following = path === '/following';
        const viewer = following || creatorTarget || path === '/creators' ? store.community.viewer(origin, request.headers.cookie) : null;
        if (following && !viewer) return redirect(response, '/community?returnTo=%2Ffollowing');
        const credit = path === '/creators' ? store.creators.byName((url.searchParams.get('name') ?? '').slice(0, 100)) : null;
        if (path === '/creators' && !credit) throw new StudioError('Creator profile not found.', 404);
        const creatorId = creatorTarget?.[1] ?? credit?.id;
        const profile = creatorId ? store.creators.publicProfile(creatorId) : null;
        const sort = url.searchParams.get('sort');
        const genre = url.searchParams.get('genre');
        const platform = url.searchParams.get('platform');
        const filters = {
          filter: (url.searchParams.get('type') ?? '').slice(0, 20),
          search: (url.searchParams.get('q') ?? '').trim().slice(0, 120),
          creator: profile?.name ?? '',
          following: following ? viewer.id : '',
          genre: Object.hasOwn(releaseGenres, genre) ? genre : '',
          platform: Object.hasOwn(releasePlatforms, platform) ? platform : '',
          sort: ['trending', 'opened', 'votes'].includes(sort) ? sort : 'newest'
        };
        return page(response, catalogPage(store.catalog(filters), { ...filters, origin, profile, viewer,
          worlds: profile && !filters.filter && !filters.search && !filters.genre && !filters.platform
            ? store.worlds.links(profile.id) : [],
          followers: profile && store.creators.followers(profile.id, viewer?.id),
          followed: following ? store.creators.followed(viewer.id) : null,
          followedProjects: following ? store.announcements.followed(viewer.id) : [],
          upcoming: filters.sort === 'newest' && !filters.genre && !filters.platform ? store.announcements.upcoming(filters) : [],
          featured: path === '/' && store.spotlight.featured() }));
      }

      const world = path.match(worldRoute);
      if (world && method === 'GET') {
        response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; img-src 'self'");
        return page(response, worldPage(store.worlds.public(world[1]), origin));
      }

      const spotlight = path.match(spotlightRoute);
      if (spotlight) {
        const [, roundId, entryId] = spotlight;
        back = roundId ? `/spotlight/${roundId}` : '/spotlight';
        if (method === 'GET' && !roundId) {
          return page(response, spotlightPage(store.spotlight.rounds(), store.spotlight.archive(Number(url.searchParams.get('archive') ?? 1))));
        }
        const viewer = store.community.viewer(origin, request.headers.cookie);
        if (method === 'GET' && !entryId) return page(response, spotlightRoundPage(store.spotlight.publicRound(roundId, viewer?.id), viewer));
        if (method === 'POST' && entryId) {
          if (!viewer) throw new StudioError('Sign in to Community to vote in Spotlight.', 401);
          const { intent } = await formData(request);
          store.spotlight.vote(roundId, entryId, viewer.id, intent);
          return redirect(response, `${back}#entry-${entryId}`);
        }
      }

      if (['GET', 'HEAD'].includes(method) && publicAssets && webBuilds) {
        const [, id, file] = publicAssets;
        const { build } = playableRelease(id);
        if (publicPlayer) {
          response.writeHead(307, { Location: publicPlayer.origin + path + url.search });
          return response.end();
        }
        return await webBuilds.serve(request, response, build, file, origin, `/play-assets/${id}/`);
      }
      if (npcDialogue) {
        const [, id, character] = npcDialogue;
        const active = () => activeScreening(id, origin);
        return await serveDialogue(request, response, origin, character, active(), active);
      }
      if (['GET', 'HEAD'].includes(method) && privateAssets && webBuilds) {
        const [, id, file] = privateAssets;
        const screening = activeScreening(id, origin);
        if (!screening) {
          throw new StudioError('Open a new preview from the revision in Studio.', 404);
        }
        if (screening.rehearsal && (!file || file === 'index.html')) {
          const html = await rehearsalEntry(webBuilds, screening.build);
          return serveRehearsal(request, response, html, origin, `/screen-assets/${id}/`);
        }
        // Guest access expires at the original invitation deadline, even during playback.
        if (screening.build.playableFilm && !screening.firstPlay) screening.until = screeningClock() + screening.duration;
        return await webBuilds.serve(request, response, screening.build, file, origin, `/screen-assets/${id}/`);
      }

      if (release) {
        const [, id, operation] = release;
        back = `/releases/${id}`;
        if ((method === 'GET' || method === 'HEAD') && operation === 'cover') {
          const entry = store.release(id);
          const cover = store.releaseCovers.get(entry.revision_id);
          if (!cover || !libraryFiles) throw new StudioError('This release has no cover image.', 404);
          return await libraryFiles.serve(request, response, cover, true);
        }
        if (method === 'GET' && !operation) {
          const entry = store.release(id);
          const campaign = store.audience.campaign(id, url.searchParams.get('campaign'));
          const viewer = store.community.viewer(origin, request.headers.cookie);
          const vote = store.community.votes(entry.project_id, viewer?.id);
          const rating = store.community.ratings(entry.revision_id, viewer?.id);
          const reported = viewer && store.moderation.hasReport(entry.revision_id, viewer.id);
          response.setHeader('Content-Security-Policy', `${response.getHeader('Content-Security-Policy')}; script-src 'self'; connect-src 'self'; img-src 'self'`);
          const targets = store.releaseTargets(id);
          const target = (entry.hasHostedPackage || entry.destination === 'store') &&
            releaseTarget({ evidence: store.revisionBuildEvidence(entry.project_id, entry.revision_id), destination: entry.destination, url: entry.url });
          return page(response, publicRelease({ ...entry, url: releaseDestination(entry, origin) }, origin,
            url.searchParams.get('feedback') === 'sent', campaign,
            { viewer, vote, rating, reported, target, targets, parent: store.releaseParent(id),
              linkedReport: store.feedbackFollowups.linkedReportState(viewer?.id, id),
              projectFollowed: viewer && store.announcements.isFollowing(entry.project_id, viewer.id),
              worlds: store.worlds.links(entry.creator_id,id),
              recommendations: store.releaseRecommendations(entry, target, targets) }));
        }
        if (method === 'GET' && operation === 'play') {
          const { entry, build } = playableRelease(id);
          const viewer = store.community.viewer(origin, request.headers.cookie);
          const campaign = store.audience.campaign(id, url.searchParams.get('campaign'));
          const live = audienceDialogue?.start(id, build, publicPlayer?.origin ?? origin);
          return player(response, { title: build.playableFilm?.title ?? entry.title, label: entry.revision, releaseDetails: entry.releaseDetails, publicCinematic: Boolean(build.cinematic),
            publicWorld: build.provenance?.engine === 'three' && build.provenance.source === 'environment',
            src: (publicPlayer?.origin ?? '') + (live ? `/live-play/${live}/` : `/play-assets/${id}/`),
            liveDialogue: Boolean(live), frameOrigin: publicPlayer?.origin, back: campaignReleasePath(id, campaign), backLabel: 'Release and feedback',
            linkedRelease: store.feedbackFollowups.linkedReportState(viewer?.id, id) ? id : null,
            experience: { endpoint: `${back}/experience`, campaign },
            download: entry.hasWebDownload ? back + '/download' : null, offlineHtml: entry.offlineHtml, playableFilm: Boolean(build.playableFilm) });
        }
        if ((method === 'GET' || method === 'HEAD') && operation === 'download') {
          const entry = store.release(id);
          if (entry.hasHostedPackage) {
            const evidence = store.revisionBuildEvidence(entry.project_id, entry.revision_id);
            if (evidence?.kind === 'android-apk') {
              if (!androidApks) throw new StudioError('The saved Android APK is unavailable on this host.', 404);
              return await androidApks.serve(request, response, evidence);
            }
            if (method === 'GET') return await downloadRevisionPackage(response, store, entry.project_id, evidence);
          }
          if (method === 'HEAD') throw new StudioError('Method not allowed for this download.', 405);
          if (entry.hasWebBuild && entry.hasWebDownload && webBuilds) {
            if (flightExports.has(url.searchParams.get('format'))) throw new StudioError('This export is private to Studio.', 404);
            const { build } = store.revisionWebBuild(entry.project_id, entry.revision_id);
            return await downloadWebBuild(response, build, webBuilds, url.searchParams.get('format'));
          }
          throw new StudioError('This release has no hosted package.', 404);
        }
        if ((method === 'GET' || (method === 'HEAD' && publicMedia)) && (operation === 'watch' || publicMedia)) {
          const entry = store.release(id);
          if (!reviewMedia || !entry.hasHostedVideo) throw new StudioError('This release has no hosted video.', 404);
          const { media, captions } = store.hostedPreview(entry.project_id, entry.revision_id);
          if (operation === 'watch/media') return await reviewMedia.serve(request, response, media);
          if (operation === 'watch/captions') return serveCaptions(response, method, captions);
          const campaign = store.audience.campaign(id, url.searchParams.get('campaign'));
          response.setHeader('Content-Security-Policy', `${response.getHeader('Content-Security-Policy')}; media-src 'self'; script-src 'self'; connect-src 'self'`);
          const viewer = store.community.viewer(origin, request.headers.cookie);
          return page(response, watchPage(entry, media, captions, campaign, viewer, store.feedbackFollowups.linkedReportState(viewer?.id, id)));
        }
        if (method === 'GET' && operation === 'export') {
          const entry = store.release(id);
          response.setHeader('Content-Type', 'application/json; charset=utf-8');
          response.setHeader('Content-Disposition', `attachment; filename="gamebrain-release-${id}.json"`);
          return response.end(JSON.stringify({
            title: entry.title, creator: entry.creator, format: entry.media, revision: entry.revision,
            publishedAt: entry.created_at, description: entry.description,
            releaseUrl: origin + back, ...releaseDelivery(store, entry, origin)
          }, null, 2));
        }
        if (method === 'POST' && operation === 'activity') {
          store.audience.record(id, await formData(request, 1024));
          return response.writeHead(204).end();
        }
        if (method === 'POST' && operation === 'experience') {
          store.audience.recordExperience(id, await formData(request, 1024));
          return response.writeHead(204).end();
        }
        if (method === 'POST' && operation === 'vote') {
          const viewer = store.community.viewer(origin, request.headers.cookie);
          if (!viewer) throw new StudioError('Sign in to your community account to vote.', 401);
          const { intent, campaign } = await formData(request);
          store.community.vote(id, viewer.id, intent);
          const source = store.audience.campaign(id, campaign);
          return redirect(response, source ? `${back}?campaign=${source}` : back);
        }
        if (method === 'POST' && operation === 'rating') {
          const viewer = store.community.viewer(origin, request.headers.cookie);
          if (!viewer) throw new StudioError('Sign in to Community to rate a release.', 401);
          const fields = await formData(request);
          store.community.rate(id, viewer.id, fields);
          const campaign = store.audience.campaign(id, fields.campaign);
          return redirect(response, (campaign ? `${back}?campaign=${campaign}` : back) + '#ratings');
        }
        if (method === 'POST' && operation === 'report') {
          const viewer = store.community.viewer(origin, request.headers.cookie);
          if (!viewer) throw new StudioError('Sign in to Community to report a release.', 401);
          const fields = await formData(request);
          store.moderation.fileReport(id, viewer.id, fields);
          const campaign = store.audience.campaign(id, fields.campaign);
          return redirect(response, (campaign ? `${back}?campaign=${campaign}` : back) + '#report');
        }
        if (method === 'POST' && operation === 'feedback') {
          const { campaign, ...feedback } = await formData(request);
          const viewer = feedback.updates ? store.community.viewer(origin, request.headers.cookie) : null;
          const feedbackId = store.addFeedback(id, feedback, viewer?.id);
          if (feedback.positionMs !== undefined && request.headers.accept === 'application/json') {
            return canvasReply(response, { sent: true, ...(viewer && { thread: '/community/feedback/' + feedbackId }) });
          }
          if (feedback.updates === 'yes') return redirect(response, '/community/feedback/' + feedbackId);
          const source = store.audience.campaign(id, campaign);
          return redirect(response, `${back}?${new URLSearchParams({ feedback: 'sent', ...(source && { campaign: source }) })}`);
        }
      }

      const feedbackResult = path.match(feedbackResultRoute);
      if (method === 'POST' && feedbackResult) {
        const [, feedbackId, releaseId] = feedbackResult;
        back = '/community/feedback/' + feedbackId;
        const viewer = store.community.viewer(origin, request.headers.cookie);
        if (!viewer) throw new StudioError('Sign in to Community to send a private result.', 401);
        store.feedbackFollowups.respond(viewer.id, feedbackId, releaseId, await formData(request, 16 * 1024));
        return redirect(response, back + '#result-' + releaseId);
      }

      const communityFeedback = path.match(communityFeedbackRoute);
      if (method === 'GET' && communityFeedback) {
        const [, feedbackId] = communityFeedback;
        back = '/community/feedback';
        const viewer = store.community.viewer(origin, request.headers.cookie);
        if (!viewer) return redirect(response, '/community?' + new URLSearchParams({ returnTo: path }));
        const releaseId = url.searchParams.get('release');
        const positionMs = url.searchParams.get('positionMs');
        if (releaseId !== null && !new RegExp(`^${uuid}$`).test(releaseId)) throw new StudioError('Choose a release.');
        if (positionMs !== null && (!releaseId || !/^(?:0|[1-9]\d{0,7})$/u.test(positionMs))) throw new StudioError('Choose a video moment.');
        const target = releaseId && { releaseId, positionMs };
        if (feedbackId) return page(response, feedbackThreadPage({ ...store.feedbackFollowups.viewerThread(viewer.id, feedbackId), target }));
        const inbox = store.feedbackFollowups.inbox(viewer.id, Number(url.searchParams.get('page') ?? 1), releaseId);
        if (target && inbox.page === 1 && !inbox.hasNext && inbox.threads.length === 1) {
          const time = positionMs === null ? '' : '&positionMs=' + positionMs;
          return redirect(response, `${back}/${inbox.threads[0].id}?release=${releaseId}${time}#result-${releaseId}`);
        }
        return page(response, feedbackInboxPage({ ...inbox, target }));
      }
      const community = path.match(communityRoute);
      if (community) {
        back = '/community';
        const [, action] = community;
        if (method === 'GET' && !action) {
          const target = url.searchParams.get('returnTo') ?? '';
          return page(response, communityPage(store.community.viewer(origin, request.headers.cookie), communityReturn.test(target) ? target : ''));
        }
        if (method === 'POST' && action) {
          const prior = request.headers.cookie;
          if (action === 'sign-out') {
            response.setHeader('Set-Cookie', store.community.signOut(origin, prior));
            return redirect(response, back);
          }
          const fields = await formData(request, 4096);
          const token = action === 'join' ? await store.community.register(fields, origin, prior)
            : await store.community.signIn(fields, origin, prior);
          response.setHeader('Set-Cookie', token);
          return redirect(response, communityReturn.test(fields.returnTo ?? '') ? fields.returnTo : back);
        }
      }

      if (path === '/studio/sign-in') {
        if (method === 'GET') return page(response, signInPage());
        const { key = '', device } = await formData(request);
        if (!timingSafeEqual(digest(key), expectedKey)) return page(response, signInPage('That access key did not match.'), 401);
        const previous = sessions.find(origin, request.headers.cookie);
        if (previous) sessions.revoke(previous.id);
        response.setHeader('Set-Cookie', sessions.create(origin, device));
        return redirect(response, '/studio');
      }
      if (path === '/studio' || path.startsWith('/studio/')) {
        const session = sessions.find(origin, request.headers.cookie);
        if (!session) {
          if (method === 'GET' && !privateMedia) return redirect(response, '/studio/sign-in');
          throw new StudioError('Sign in to access this Studio resource.', 401);
        }
        back = '/studio';
        if(method==='GET'&&path==='/studio/jump.js'){
          response.setHeader('Cross-Origin-Resource-Policy','same-origin');
          return await sendJump(request, response);
        }
        const openProject=method==='GET'&&path.match(openProjectRoute);
        if(openProject)scopeJump(response,()=>store.project(openProject[1]),libraryFiles,!!bloodshotPreview&&!!playableClip);
        const tourExample = firstVisit && firstVisit.match(path);
        if (tourExample) {
          if (method !== 'POST') throw new StudioError('Choose an example from Studio.', 405);
          if (url.search) throw new StudioError('Choose one Studio example.');
          await formData(request, 64, []);
          return redirect(response, await firstVisit.open(tourExample, () => {
            if (response.destroyed) throw new StudioError('Reopen the Studio tour to continue.', 409);
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id)
              throw new StudioError('Sign in again before saving the example.', 401);
          }));
        }
        if (path === '/studio/voice-draft') {
          if (method !== 'POST') throw new StudioError('Method not allowed.', 405);
          if (!dictate) throw new StudioError('Configure local Whisper to transcribe a voice draft.', 409);
          const result = await dictate(request, response, () => {
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again to transcribe.', 401);
          });
          if (!response.destroyed) return canvasReply(response, result);
          return;
        }
        const storyChange = path.match(storyChangeRoute);
        const auditionMatch=path.match(characterTestRoute);
        if(auditionMatch){
          back='/studio/projects/'+auditionMatch[1]+'/auditions';
          return await serveAudition(auditionMatch,{store,request,response,query:url.searchParams,formData,redirect,page,
            npcPreview,libraryFiles,render:characterTestPage,active:()=>sessions.find(origin,request.headers.cookie)?.id===session.id});
        }
        const reviewRound=path.match(reviewRoundRoute);
        if (reviewRound) {
          back=path;
          return await serveRound(reviewRound,{request,response,store,formData,page,redirect,
            query:url.searchParams,render:reviewRoundPage,dictate:enableDictation,
            tools:{webBuilds,libraryFiles,reviewMedia,workbenchFiles,scratchRoot:environmentScratchRoot,
              screening(revision,build){return prepareScreening(revision,build,origin,session).src},
              check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }}});
        }
        const setMatch=path.match(sceneSetRoute);
        if(setMatch){
          back='/studio/projects/'+setMatch[1]+'/content/scenes'+(setMatch[2]?'/'+setMatch[2]:'');
          return await serveSceneSets(setMatch,{store,request,response,query:url.searchParams,formData,nativeFilmExport,
            webBuilds,libraryFiles,reviewMedia,page,json:canvasReply,redirect,guideHash,editorHash:setEditorHash,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const crewStudy=path.match(crewReviewRoute);
        if(crewStudy){
          back=path;
          return await serveCrewReview(crewStudy,{store,request,response,formData,redirect,page,
            query:url.searchParams,render(view){
              if (view.item && !view.item.comparison) {
                response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
                  `; script-src '${guideHash}' '${crewFilterHash}'`);
                view.filterHash=crewFilterHash;
              }
              return crewReviewPage(view);
            },check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const responsibilityMatch=path.match(responsibilityRoute);
        if (responsibilityMatch) {
          back=path;
          return await serveResponsibility(responsibilityMatch,{store,runner,dispatch:missionDispatch,request,response,formData,redirect,page,
            libraryFiles,webBuilds,reviewMedia,query:url.searchParams,render:responsibilityPage,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const clipMatch=path.match(motionRoute);
        if(clipMatch){
          back='/studio/projects/'+clipMatch[1]+'/content/launch-clips';
          return await serveMotion(clipMatch,{store,request,response,query:url.searchParams,formData,redirect,page,
            filmPrinter,libraryFiles,render:launchClipPage,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const manuscriptMatch=path.match(manuscriptRoute);
        const labMatch=path.match(storyLabRoute);
        const planning=(manuscriptMatch||labMatch)&&{runner,dispatch:missionDispatch,reply:canvasReply,
          initialWorkspace:prototypeWorkspace&& (async projectId=>{
            const directory=join(prototypeWorkspace,projectId);
            await mkdir(directory,{recursive:true,mode:0o700});
            return resolveWorkspace(directory);
          })};
        if(manuscriptMatch){
          back=manuscriptMatch[1]==='new'?'/studio':'/studio/projects/'+manuscriptMatch[1]+'/manuscript';
          return await serveManuscript(manuscriptMatch,{store,tour,layoutExporter,reviewMedia,request,response,query:url.searchParams,formData,page,
            ...planning,
            redirect:method==='POST'&&request.headers.accept==='application/json'?(res,location)=>canvasReply(res,{location}):redirect,
            render:manuscriptPage,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        if(labMatch){
          back='/studio/projects/'+labMatch[1]+'/story-lab';
          return await serveStoryLab(labMatch,{store,request,response,query:url.searchParams,formData,redirect,page,...planning,
            filmPrinter,libraryFiles,webBuilds,cutExporter,render:storyLabPage,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const walkMatch=path.match(walkRoute);
        if(walkMatch){
          back='/studio/projects/'+walkMatch[1]+'/places/floors/'+walkMatch[2]+'/direct'+(walkMatch[3]?'/'+walkMatch[3]:'');
          return await directWalk(walkMatch,{store,layoutExporter,reviewMedia,formData,request,response,page,redirect,webBuilds,filmPrinter,libraryFiles,query:url.searchParams,check(){
            if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
          }});
        }
        const locationMatch=path.match(locationRoute);
        if(locationMatch){
          back='/studio/projects/'+locationMatch[1]+'/places';
          return await serveLocation(locationMatch,{store,formData,request,response,page,query:url.searchParams,check(){
            if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
          }});
        }
        const blockMatch=path.match(blockRoute);
        const roomMatch=blockMatch??path.match(roomRoute);
        if(roomMatch){
          back='/studio/projects/'+roomMatch[1]+'/places';
          const serve=blockMatch?serveBlocks:serveRoom;
          return await serve(roomMatch,{store,daylightMeter,cameraFit,request,response,formData,page,query:url.searchParams,redirect,layoutExporter,filmPrinter,libraryFiles,render:roomPage,renderComparison:roomComparisonPage,check(){
            if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
          }});
        }
        const reconstructionMatch=path.match(reconstructionRoute);
        if(reconstructionMatch){
          back='/studio/projects/'+reconstructionMatch[1]+'/places/'+reconstructionMatch[2]+'/reconstruct';
          return await serveReconstruction(reconstructionMatch,{store,request,response,formData,page,query:url.searchParams,
            render:reconstructionPage,surveyPage,spanPage,libraryFiles,reconstructionWorker,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const placeMatch=path.match(placeRoute);
        if(placeMatch){
          back='/studio/projects/'+placeMatch[1]+'/places';
          return await servePlace(placeMatch,{store,request,response,formData,redirect,page,
            render:placePage,libraryFiles,search:placeSearch,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const splatMatch=path.match(splatRoute);
        if(splatMatch){
          back='/studio/projects/'+splatMatch[1]+'/splats';
          return await serveSplats(splatMatch,{store,request,response,query:url.searchParams,formData,redirect,page,
            render:splatPage,libraryFiles,webBuilds,filmPrinter,photoWorker,scanExport:layoutExporter?.scan,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const scoutMatch=path.match(scoutRoute);
        if(scoutMatch){
          back='/studio/projects/'+scoutMatch[1]+'/scout';
          return await serveScout(scoutMatch,{store,request,response,query:url.searchParams,formData,redirect,page,
            render:scoutPage,libraryFiles,filmPrinter,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const streetMatch=path.match(streetRoute);
        if(streetMatch){
          back='/studio/projects/'+streetMatch[1]+'/street';
          return await serveStreet(streetMatch,{store,request,response,formData,redirect,page,
            render:streetPage,webBuilds,streetExporter,filmPrinter,libraryFiles,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const partyMatch=path.match(partyRoute);
        if(partyMatch){
          back='/studio/projects/'+partyMatch[1]+'/levels';
          return await serveParty(partyMatch,{store,request,response,query:url.searchParams,formData,redirect,page,
            render:partyPage,session:session.id,seats:partySeats,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const harborMatch=path.match(harborRoute);
        if(harborMatch){
          back='/studio/projects/'+harborMatch[1]+'/harbor';
          return await serveHarbor(harborMatch,{store,request,response,query:url.searchParams,formData,redirect,page,
            render:harborPage,webBuilds,session:session.id,helms,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const openingTitle=path.match(titlePath);
        if(openingTitle){
          back='/studio/projects/'+openingTitle[1];
          return await serveTitles(openingTitle,{store,libraryFiles,webBuilds,filmPrinter,formData,request,response,query:url.searchParams,page,
            render:openingTitlePage,reply:canvasReply,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const projectPicture=path.match(artPath);
        if(projectPicture){
          back='/studio/projects/'+projectPicture[1];
          return await serveHomeArt(projectPicture,{store,libraryFiles,request,response,query:url.searchParams,formData,redirect,page,
            render:homeArtPage,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const productionMatch = path.match(productionRoute);
        if(productionMatch){
          back='/studio/projects/'+productionMatch[1]+'/production';
          return await serveProduction(productionMatch,{store,runner,request,response,query:url.searchParams,formData,redirect,page,
            render:productionPage,canPinFirst:!!(environmentScratchRoot&&libraryFiles?.retainGeneratedFiles),check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const mixMatch=path.match(soundEditRoute);
        if(mixMatch){
          back='/studio/projects/'+mixMatch[1]+'/content/sounds/edit';
          return await serveSoundEdit(mixMatch,{store,libraryFiles,filmPrinter,formData,request,response,query:url.searchParams,page,
            render:soundEditPage,check(){
              if(request.aborted||response.destroyed)throw new StudioError('The sound edit closed.',409);
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const lightMatch = path.match(lightTableRoute);
        if(lightMatch){
          back='/studio/projects/'+lightMatch[1]+'/content/frames/animate';
          return await serveLightTable(lightMatch,{store,libraryFiles,request,response,query:url.searchParams,formData,page,
            filmPrinter,render:tablePage,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const sheetMatch = path.match(frameSheetRoute);
        if(sheetMatch){
          back='/studio/projects/'+sheetMatch[1]+'/content/frames';
          return await serveFrameSheet(sheetMatch,{store,libraryFiles,request,response,query:url.searchParams,formData,redirect,page,
            sheetWorker,render:frameSheetPage,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const sourceShots=path.match(sourceShotRoute);
        if(sourceShots){
          back='/studio/projects/'+sourceShots[1]+'/content/recordings/'+sourceShots[2];
          return await serveShotReview(sourceShots,{store,libraryFiles,request,response,query:url.searchParams,formData,redirect,page,
            recordingEditor,render:sourceShotPage,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const projectWorkspace=path.match(workspaceRoute);
        if(projectWorkspace){
          back='/studio/projects/'+projectWorkspace[1]+'/workspace';
          const local=runner.localTextConfigured&&typeof runner.validateTask==='function';
          const active=store.missions.scope(projectWorkspace[1]);
          const council=local&&canConveneCouncil(active)?{id:active.id,mode:active.mode}:null;
          return await serveWorkspace(projectWorkspace,{request,response,store,libraryFiles,query:url.searchParams,formData,page,council,runner,dispatch:missionDispatch,
            capabilities:{library:Boolean(libraryFiles),web:Boolean(webBuilds),video:Boolean(reviewMedia),
              bloodshot:!!bloodshotPreview,assembly:!!libraryFiles?.checkFootage,record:!!libraryFiles?.retainRecording,
              chat:canConsultSpecialists(active)&&
                (runner.specialistTextConfigured??runner.localTextConfigured)!==false&&typeof runner.validateTask==='function'},
            redirect,webBuilds,render:workspacePage,renderGame:actorGamePage,reply:canvasReply,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const systems=path.match(systemsRoute);
        if(systems){
          back='/studio/projects/'+systems[1]+'/systems';
          return await serveSystems(systems,{request,response,store,webBuilds,filmPrinter,libraryFiles,query:url.searchParams,formData,page,
            render:systemsPage,renderReel:reelPage,reply:canvasReply,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const highlight=path.match(highlightRoute);
        if(highlight){
          back='/studio/projects/'+highlight[1]+'/encounters/'+highlight[2]+'/runs/'+highlight[3];
          return await serveHighlight(highlight,{request,response,store,query:url.searchParams,page,formData,
            filmPrinter,libraryFiles,reply:canvasReply,render:highlightPage,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const run=path.match(replayRoute);
        if(run){
          back='/studio/projects/'+run[1]+'/encounters/'+run[2];
          return await serveReplay(run,{request,response,store,query:url.searchParams,page,formData,reply:canvasReply,
            render:replayPage,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const landscape=path.match(landscapeRoute);
        if(landscape){
          const [,p,id,output,action,before]=landscape;
          back='/studio/projects/'+p+'/landscape';
          if(action==='blender'&&method==='POST'&&!url.search){
            store.project(p);
            return await downloadBlend({request,response,formData,exporter:landscapeExporter,check(){
              if(response.destroyed||sessions.find(origin,request.headers.cookie)?.id!==session.id)
                throw new StudioError('Sign in again to build your Blender scene.',401);
            }});
          }
          if(action==='godot'||action==='blender'){
            if(method!=='GET'||url.search)throw new StudioError('Download from Landscape.',405);
            store.project(p);
            return canvasReply(response,action==='blender'?await blenderRuntime():await landscapeRuntime());
          }
          if(output){
            if(output==='handoff.html'){
              if(method!=='GET')throw new StudioError('Download from the saved movie.',405);
              const pin=url.searchParams.get('movie'),n=url.searchParams.get('picture');
              if(url.searchParams.size!==2||!pin||!/^[1-9]\d{0,2}$/u.test(n))
                throw new StudioError('Choose a handoff in a saved movie.');
              function current(){
                if(sessions.find(origin,request.headers.cookie)?.id!==session.id)
                  throw new StudioError('Sign in again to download this handoff.',401);
                const film=libraryFiles&&store.landscapeMovies.byPin(p,pin);
                if(film?.take!==id||+n>film.frames)throw new StudioError('Choose a pinned movie in this project.',404);
              }
              current();
              return await releaseLandscape(p,id,'play.html',{request,response,store,check:current},{
                game:({data})=>handoffHTML(data,Number(n)),book:store.landscapes,filename:'GameBrain-handoff-'+n+'.html'
              });
            }
            if(url.search)throw new StudioError('Open a saved landscape.');
            if(output==='crew'){
              if(method!=='GET')throw new StudioError('Open the crew replies on a movie.',405);
              if(!libraryFiles)throw new StudioError('Enable the local Library on the Studio host.',409);
              return canvasReply(response,store.landscapeMovies.answers(p,id));
            }
            if(output==='movie')return await landscapeMovie(p,id,{request,response,store,formData,filmPrinter,libraryFiles,
              reply:canvasReply,check(){
                if(sessions.find(origin,request.headers.cookie)?.id!==session.id)
                  throw new StudioError('Sign in again to finish this movie.',401);
              }});
            const race=['build-race','build-race-opening','race.html','race-opening.html'].includes(output);
            const opening=['opening.html','race-opening.html','build-opening','build-race-opening'].includes(output);
            const filename='GameBrain-'+(race?'race':'landscape')+(opening?'-opening':'')+'.html';
            return await releaseLandscape(p,id,output.endsWith('.html')?'play.html':output,{request,response,store,formData,webBuilds,reply:canvasReply,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)
                throw new StudioError('Sign in again to build or download this landscape.',401);
            }},{game:({data})=>race?raceHTML(data,opening):walkHTML(data,data.visit?store.visits.open(p,data.visit):null,opening),
              book:store.landscapes.forRelease(opening,race),filename});
          }
          const project=store.project(p);
          if(method==='POST'&&!id&&!before&&!url.search){
            const saving=action==='save';
            const fields=await formData(request,saving?32768:8192,saving?['data']:action==='cameras'?moveKeys:landscapeKeys);
            if(sessions.find(origin,request.headers.cookie)?.id!==session.id)
              throw new StudioError('Sign in again before saving your landscape.',401);
            if(saving){
              let input;
              try{input=JSON.parse(fields.data);}catch{throw new StudioError('Check the landscape settings.');}
              const take=store.production.work.keep(p,'landscape',input,(data,token)=>store.landscapes.save(p,data,token));
              return canvasReply(response,{id:take.id,version:take.version},201);
            }
            const job=requestLand(store.workflows,p,fields,action==='cameras');
            return redirect(response,'/studio/projects/'+p+'/workspace/'+job);
          }
          if(method!=='GET'||action)throw new StudioError('Open Landscape from Content Studio.',405);
          if(before)return canvasReply(response,store.landscapes.history(p,before));
          response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'");
          response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; media-src 'self'");
          const planned=url.searchParams.has('piece');
          if(planned&&(id||url.searchParams.size!==1))throw new StudioError('Open one piece or a saved landscape.');
          const draft=planned?fromPiece(store,p,url.searchParams.get('piece'),'landscape'):null;
          const trial=url.searchParams.get('trySetting');
          if(trial!==null&&(!id||url.searchParams.size!==1))throw new StudioError('Choose one setting on a saved landscape.');
          const pieceBack=draft?.back??store.production.work.back(p,'landscape',id,trial);
          return page(response,landscapePage({project,draft,back:pieceBack,
            ...store.landscapes.view(p,id,planned||trial!==null?new URLSearchParams():url.searchParams),
            canBlend:!!landscapeExporter,
            printing:!!(filmPrinter?.ready&&filmPrinter.landscape&&libraryFiles),
            film:id&&libraryFiles?store.landscapeMovies.find(p,id):null,
            canBuild:!!webBuilds}));
        }
        const level=path.match(levelRoute);
        if(level){
          back='/studio/projects/'+level[1]+'/levels';
          return await serveLevel(level,{request,response,store,webBuilds,libraryFiles,query:url.searchParams,page,formData,reply:canvasReply,
            runner,dispatch:missionDispatch,reviewMedia,pinRender,
            render:levelPage,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const battle=path.match(encounterRoute);
        if(battle){
          back='/studio/projects/'+battle[1]+'/encounters';
          return await serveEncounter(battle,{request,response,store,webBuilds,query:url.searchParams,page,formData,reply:canvasReply,
            render:encounterPage,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const actorAtlas=path.match(actorAtlasRoute);
        if(actorAtlas){
          back='/studio/projects/'+actorAtlas[1]+'/actors/'+actorAtlas[2];
          return await serveAtlas(actorAtlas,{request,response,store,query:url.searchParams,page,filmPrinter,libraryFiles,
            formData,render:actorAtlasPage,reply:canvasReply,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const actorGame=path.match(actorGameRoute);
        if(actorGame){
          back='/studio/projects/'+actorGame[1]+(actorGame[2]==='practice'?'/content/motion/perform':'/actors/'+actorGame[2]);
          return await serveGame(actorGame,{request,response,store,libraryFiles,query:url.searchParams,page,redirect,formData,
            render:actorGamePage,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const stageCrew=path.match(stageCrewRoute);
        if(stageCrew){
          back='/studio/projects/'+stageCrew[1]+'/actors/'+stageCrew[2]+'/stage/'+stageCrew[3];
          return await serveStageCrew(stageCrew,{request,response,store,query:url.searchParams,formData,page,libraryFiles,
            render:stageCrewPage,reply:canvasReply,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const branchFilm=path.match(branchFilmRoute);
        if(branchFilm){
          back='/studio/projects/'+branchFilm[1]+'/film-stage';
          return await serveBranchFilm(branchFilm[1],{request,response,store,query:url.searchParams,formData,page,libraryFiles,webBuilds,
            render:branchPage,reply:canvasReply,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const filmStage=path.match(filmStageRoute);
        if(filmStage){
          back='/studio/projects/'+filmStage[1]+(filmStage[2]?'/actors/'+filmStage[2]:'/content');
          return await serveFilmStage(filmStage,{request,response,store,performanceExporter,query:url.searchParams,formData,page,filmPrinter,libraryFiles,webBuilds,
            render:filmStagePage,insidePage,reply:canvasReply,pinRender,reviewMedia,runner,dispatch:missionDispatch,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const actorShot=path.match(actorShotRoute);
        if(actorShot){
          back='/studio/projects/'+actorShot[1]+'/actors/'+actorShot[2];
          return await serveShot(actorShot,{request,response,store,query:url.searchParams,formData,page,filmPrinter,libraryFiles,
            render:actorShotPage,reply:canvasReply,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const actor=path.match(actorRoute);
        if(actor){
          back='/studio/projects/'+actor[1]+'/actors';
          return await serveFigure(actor,{request,response,store,query:url.searchParams,formData,page,redirect,
            render:actorPage,reply:canvasReply,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const drawingNotes=path.match(drawingNotesRoute);
        if(drawingNotes){
          const p=drawingNotes[1];
          back='/studio/projects/'+p+'/workspace';
          if(url.searchParams.size||request.method!=='POST')throw new StudioError('Choose a frame on the drawing or camera desk.',405);
          const {data}=await formData(request,4096,['data']);
          let payload;
          try{payload=JSON.parse(data);}catch{throw new StudioError('Check the frame note.');}
          if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
          return canvasReply(response,store.drawingNotes.change(p,payload));
        }
        const planeChoice=path.match(planeChoiceRoute);
        if(planeChoice){
          back='/studio/projects/'+planeChoice[1]+'/multiplane';
          return await servePlaneChoice(planeChoice,{request,response,store,filmPrinter,webBuilds,libraryFiles,query:url.searchParams,formData,page,
            render:planeChoicePage,reply:canvasReply,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const planes=path.match(planeRoute);
        if(planes){
          back='/studio/projects/'+planes[1]+'/multiplane';
          return await servePlanes(planes,{request,response,store,filmPrinter,libraryFiles,query:url.searchParams,formData,page,
            render:planesPage,reply:canvasReply,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const cels=path.match(celRoute);
        if(cels){
          back='/studio/projects/'+cels[1]+'/cels';
          return await serveCels(cels,{request,response,store,filmPrinter,libraryFiles,query:url.searchParams,formData,page,
            render:celPage,reply:canvasReply,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const sheets=path.match(sheetRoute);
        if(sheets){
          back='/studio/projects/'+sheets[1]+'/look';
          return await serveSheets(sheets,{request,response,store,libraryFiles,query:url.searchParams,page,
            render:designPage,reply:canvasReply,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const look=path.match(lookRoute);
        if(look){
          back='/studio/projects/'+look[1]+'/look';
          return await serveLook(look,{request,response,store,libraryFiles,query:url.searchParams,formData,page,
            render:lookPage,reply:canvasReply,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const coverTest=path.match(coverTrialRoute);
        if(coverTest){
          back='/studio/projects/'+coverTest[1]+'/content/covers';
          return await serveCoverTrials(coverTest,{store,libraryFiles,request,response,query:url.searchParams,formData,page,
            render:coverTrialsPage,renderFeedback:coverFeedbackPage,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const frameNoteMatch=path.match(frameNoteRoute);
        if(frameNoteMatch){
          back='/studio/projects/'+frameNoteMatch[1]+'/content/frame-notes';
          return await serveFrameNotes(frameNoteMatch,{store,libraryFiles,reviewMedia,redirect,sheetWorker,request,response,query:url.searchParams,formData,page,
            render:frameNotesPage,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const printTarget=path.match(printIntakeRoute);
        if(printTarget){
          back='/studio/projects/'+printTarget[1]+'/content';
          return await printIntake(printTarget,{request,response,formData,query:url.searchParams,reply:canvasReply,check(){
            if(response.destroyed||sessions.find(origin,request.headers.cookie)?.id!==session.id)
              throw new StudioError('Sign in again before saving this shot.',401);
          }});
        }
        const framing=path.match(reframeShotRoute);
        const playableMatch=framing??path.match(playableDetailRoute);
        if(playableMatch){
          back='/studio/projects/'+playableMatch[1]+'/content/'+(framing?'reframe':'details');
          return await (framing?serveCamera:servePlayable)(playableMatch,{store,runner,libraryFiles,bloodshotPreview,playableClip,request,response,query:url.searchParams,formData,page,
            reply:canvasReply,render:playableDetailPage,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const recordingEditMatch = path.match(editRecordingRoute);
        if (recordingEditMatch) {
          back='/studio/projects/'+recordingEditMatch[1]+'/content/recordings';
          return await serveRecordingEdit(recordingEditMatch,{store,libraryFiles,request,response,query:url.searchParams,formData,redirect,page,
            recordingEditor,bloodshotPreview,render:editRecordingsPage,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id) throw new StudioError('Sign in again.',401);
            }});
        }
        const matchShots=path.match(matchShotsRoute);
        if(matchShots){
          back='/studio/projects/'+matchShots[1]+'/content/matches';
          return await matchRoute(matchShots,{store,libraryFiles,query:url.searchParams,request,response,formData,redirect,page,
            render:matchShotsPage,reply:canvasReply,check(){
              if(response.destroyed||sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const takeLog=path.match(shotTakeRoute);
        if(takeLog){
          back='/studio/projects/'+takeLog[1]+'/content/takes';
          return await takeRoute(takeLog,{store,libraryFiles,query:url.searchParams,request,response,formData,redirect,page,
            render:takeLogPage,trial:takeTrial,reply:canvasReply,check(){
              if(response.destroyed||sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const register = path.match(assetRegisterRoute);
        if(register){
          back='/studio/projects/'+register[1]+'/content/register';
          return await registerRoute(register,{store,libraryFiles,request,response,formData,redirect,page,
            render:assetRegisterPage,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const references = path.match(shotReferenceRoute);
        if (references) {
          back='/studio/projects/'+references[1]+'/content/references';
          return await referenceRoute(references,{store,libraryFiles,request,response,query:url.searchParams,formData,redirect,page,
            render:shotReferencesPage,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id) throw new StudioError('Sign in again.',401);
            }});
        }
        const cameraMove = path.match(cameraMoveRoute);
        if (cameraMove) {
          back='/studio/projects/'+cameraMove[1]+'/content/moves';
          return await moveRoute(cameraMove,{store,request,response,query:url.searchParams,formData,redirect,page,moveExporter,render:cameraMovesPage,check(){
            if (sessions.find(origin,request.headers.cookie)?.id!==session.id) throw new StudioError('Sign in again.',401);
          }});
        }
        if (storyChange) {
          const [,projectId,missionId]=storyChange;
          const edits=store.storyEdits;
          const base=`/studio/projects/${projectId}`;
          back=`${base}/missions/${missionId}#continuity`;
          const checkSession=()=>{
            if (sessions.find(origin,request.headers.cookie)?.id!==session.id) throw new StudioError('Sign in again.',401);
          };
          const {storyCheck:report}=store.missions.details(projectId,missionId);
          if (method==='GET') {
            if (report?.destination?.saved) return redirect(response,savedPath(base,report.destination.saved));
            const plan=edits.plans(projectId,missionId);
            response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'");
            return page(response,storyEditPage(store.project(projectId),missionId,plan));
          }
          if (method!=='POST') throw new StudioError('Review the proposed line before saving.',405);
          if (!report?.check) throw new StudioError('Reopen the original continuity check.',409);
          const game=Boolean(report.check.game);
          const fields=await formData(request,8192,game?['token','line','label']:['token','line']);
          checkSession();
          const result=game?await edits.saveGame(projectId,missionId,fields,webBuilds,checkSession):
            edits.saveShot(projectId,missionId,fields);
          return redirect(response,savedPath(base,{...result,shot:report.check.place.key.split('/')[3]}));
        }
        const carry = path.match(carryFactRoute);
        if (carry) {
          const [,projectId,entryId]=carry;
          back=`/studio/projects/${projectId}/bible`;
          if (url.search) throw new StudioError('Open the comparison from the current story bible.');
          if (method==='GET') return page(response,carryFactPage(store.storyBible.compare(projectId,entryId)));
          if (method!=='POST') throw new StudioError('Open the shot comparison first.',405);
          const fields=await formData(request,2048,['requestId','token','confirm']);
          if (sessions.find(origin,request.headers.cookie)?.id!==session.id) throw new StudioError('Sign in again.',401);
          const version=store.storyBible.carry(projectId,entryId,fields);
          return redirect(response,`${back}?v=${version}#fact-${fields.requestId}`);
        }
        const continuity = path.match(continuityRoute);
        if (continuity) {
          const [,projectId] = continuity;
          back = `/studio/projects/${projectId}/bible`;
          const query = Object.fromEntries(url.searchParams);
          if (Object.keys(query).length!==url.searchParams.size ||
              Object.keys(query).some(key=>!['target','medium','field'].includes(key))) throw new StudioError('Check the continuity link.');
          const checks = store.missions.storyChecks;
          const offer = checks.offer(projectId,query);
          const model = query.field===undefined?offer:await openPassage(store,webBuilds,projectId,offer,query.field);
          if (sessions.find(origin,request.headers.cookie)?.id!==session.id) throw new StudioError('Sign in again.',401);
          if (method==='GET') {
            response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'");
            return page(response,storyCheckPage(model,store.missions.scope(projectId),runner.localTextConfigured));
          }
          if (method!=='POST') throw new StudioError('Open the story bible to check a scene.',405);
          const data = await formData(request,16384,['scopeId','token','scene','requestId'],['line','includeAction',...model.options.map(f=>'fact-'+f.id)]);
          const {fields,source} = checks.source(model,data);
          const checkSession = () => {
            if (sessions.find(origin,request.headers.cookie)?.id!==session.id) throw new StudioError('Sign in again.',401);
          };
          const result = await askCanvas(runner,store,projectId,fields,{...source,checkSession});
          return redirect(response,`/studio/projects/${projectId}/missions/${result.id}`);
        }
        const clarify = path.match(clarifyRoute);
        if (clarify) {
          const [,projectId,missionId,postId] = clarify;
          back = `/studio/projects/${projectId}/missions/${missionId}#task-${postId}`;
          const checkSession = () => {
            if (sessions.find(origin,request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.',401);
          };
          if (method === 'GET') {
            const mission = store.missions.details(projectId,missionId);
            return page(response,clarificationPage(mission,selectedReply(mission,postId),back,
              store.missions.scope(projectId),runner.localTextConfigured !== false));
          }
          if (method !== 'POST') throw new StudioError('Open the reply you want to clarify.',405);
          const data = await formData(request,16384,clarifyKeys);
          checkSession();
          const {fields,source} = clarifyQuestion(store.missions.details(projectId,missionId),postId,data);
          const result = await askCanvas(runner,store,projectId,fields,{...source,checkSession});
          return redirect(response,`/studio/projects/${projectId}/missions/${result.id}`);
        }
        if(motif)return serveMotif(motif,{request,response,store});
        const spare = path.match(spareRoute);
        if (spare || path === '/studio/spare-set') {
          const check = () => {
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.',401);
          };
          if (spare) {
            if (method !== 'GET') throw new StudioError('Open the exercise to download it.',405);
            const [,projectId,role] = spare;
            store.project(projectId);
            if (!spareSeat(role)) throw new StudioError('Choose a member of the rehearsal crew.',404);
            const html = await sparePage(projectId,role,canConsultSpecialists(store.missions.scope(projectId)));
            check();
            response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; script-src 'self'");
            return page(response,html);
          }
          if (method !== 'POST') throw new StudioError('Download from the rehearsal page.',405);
          await formData(request,128,[]);
          check();
          const file = await spareFile();
          check();
          response.setHeader('Content-Type','text/html; charset=utf-8');
          response.setHeader('Content-Disposition','attachment; filename="the-spare-set.html"');
          return response.end(file);
        }
        const bell = path.match(bellRoute);
        if (bell) {
          const [, projectId, missionId] = bell;
          const checkSession = () => {
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
          };
          let form = '';
          if (projectId) {
            back = `/studio/projects/${projectId}/missions/${missionId}`;
            const detail = store.missions.details(projectId, missionId);
            if (detail.controlTrial) {
              if (!detail.complete || !detail.controlTrial.result) throw new StudioError('Complete the input review first.', 409);
              const ticket = store.missions.controlChecks.review(projectId,missionId);
              if (method === 'POST') {
                const input = await formData(request,8192,observationKeys);
                const { fields,source } = debriefSource(ticket,input);
                const result = await askCanvas(runner,store,projectId,fields,{ ...source, checkSession });
                if (request.headers.accept === 'application/json') return canvasReply(response, { id:result.id }, 201);
                return redirect(response, `/studio/projects/${projectId}/missions/${result.id}`);
              }
              if (method !== 'GET') throw new StudioError('Open the exercise from the completed input test.', 405);
              form = controlDebriefForm(ticket,store.missions.scope(projectId),runner.localTextConfigured);
              response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; script-src 'self'; connect-src 'self'");
              return page(response, bellPage(back + '#control-check', form));
            }
            if (detail.canvasQuestion?.inputReview) {
              if (!detail.complete) throw new StudioError('Complete the input debrief before trying both cues.',409);
              const plan = store.missions.controlChecks.rehearsal(projectId,missionId);
              const stamp = digest(JSON.stringify([projectId,missionId,plan])).toString('hex');
              if (method === 'GET') {
                response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy') + "; script-src 'self'");
                return page(response, bellPage(back,privateComparison('/studio/projects/'+projectId,plan,stamp),plan));
              }
              if (method !== 'POST') throw new StudioError('Open the completed debrief.',405);
              const input = await formData(request,256,['comparison']);
              if (input.comparison !== stamp) throw new StudioError('Check the cue comparison again.',409);
              const output = await bellFile(undefined,undefined,plan);
              checkSession();
              response.setHeader('Content-Type','text/html; charset=utf-8');
              response.setHeader('Content-Disposition','attachment; filename="the-second-bell-cues.html"');
              return response.end(output);
            }
            const crew = exerciseCrew(detail);
            if (method === 'POST') {
              const input = await formData(request, 8192, returnKeys);
              const {fields, source} = returnQuestion(crew, input);
              const result = await askCanvas(runner, store, projectId, fields, { ...source, checkSession });
              if (request.headers.accept === 'application/json') return canvasReply(response, { id:result.id }, 201);
              return redirect(response, `/studio/projects/${projectId}/missions/${result.id}`);
            }
            form = exerciseForm(crew, store.missions.scope(projectId), runner.localTextConfigured);
          }
          if (method === 'GET') {
            const reviewPolicy = form ? "; connect-src 'self'" : '';
            response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; script-src 'self'" + reviewPolicy);
            return page(response, bellPage(back, form));
          }
          if (method !== 'POST' || projectId) throw new StudioError('Open the exercise to download it.', 405);
          await formData(request, 128, []);
          const output = await bellFile();
          checkSession();
          response.setHeader('Content-Type', 'text/html; charset=utf-8');
          response.setHeader('Content-Disposition', 'attachment; filename="the-second-bell.html"');
          return response.end(output);
        }
        const example = path.match(/^\/studio\/idea\/example\/([a-z]+)$/u);
        if (example && Object.hasOwn(threeStarters, example[1])) {
          if (method !== 'GET') throw new StudioError('Method not allowed.', 405);
          const html = await threeGame(threeStarters[example[1]].game);
          response.setHeader('Content-Security-Policy', "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'");
          return page(response, html);
        }
        const cinemaTarget = path.match(cinematicRoute);
        if (cinemaTarget && webBuilds && libraryFiles) {
          const [, projectId, currentId, returns] = cinemaTarget;
          const base = '/studio/projects/' + projectId;
          back = base + '/canvas?revision=' + currentId;
          const project = store.project(projectId);
          if (project.media !== 'game') throw new StudioError('Choose a game project.', 409);
          const current = store.revisionWebBuild(projectId, currentId);
          const previous = current.build.cinematic;
          if (returns) {
            if (!previous || store.npcCards.revision(currentId)) throw new StudioError('Choose a saved game cinematic without live characters.', 409);
            if (!['GET', 'POST'].includes(method)) throw new StudioError('Method not allowed.', 405);
            const fields = method === 'POST' ? await formData(request) : Object.fromEntries(url.searchParams);
            const proposal = returnProposal(store, projectId, currentId, fields);
            const earlier = !proposal && previous.recut && store.comparisons.cuePair(projectId, previous.recut.id);
            if (method === 'GET') {
              response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; script-src 'self'");
              return page(response, returnSetupPage(project, currentId, current, proposal, earlier &&
                { ...earlier, saved: store.comparisons.get(projectId, earlier.id) }));
            }
            back = path;
            const plan = returnPlan({ revisionId: currentId, build: current.build, proposal, fields, earlier });
            if (!store.comparisons.existingCuePair(projectId, plan.pair)) {
              await assembleReturnPair(webBuilds, current.build, plan, (left, right) => {
                if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before saving.', 401);
                return store.comparisons.saveCuePair(projectId, plan, left, right);
              });
            }
            return redirect(response, `${base}/comparisons/${plan.pair.id}`);
          }
          const revisionId = previous?.revisionId ?? currentId;
          const { build, label } = previous ? store.revisionWebBuild(projectId, revisionId) : current;
          if (store.npcCards.revision(revisionId) || (previous && store.npcCards.revision(currentId))) {
            throw new StudioError('Choose a game without attached live characters to preserve their bindings.', 409);
          }
          if (url.searchParams.has('captions') && ['GET', 'HEAD'].includes(method)) {
            const { captions } = store.content.gameScene(projectId, url.searchParams.get('captions'));
            if (!captions || url.searchParams.get('hash') !== captions.sha256) throw new StudioError('Check the pinned caption track.', 409);
            return serveCaptions(response, method, captions);
          }
          const source = await cinematicSource(webBuilds, build, previous?.kind);
          if (previous && previous.fingerprint !== source.fingerprint) throw new StudioError('The original game changed.', 409);
          if (method === 'GET' && url.searchParams.has('rehearse')) {
            if (source.kind !== 'custom' || url.searchParams.get('rehearse') !== source.fingerprint) {
              throw new StudioError('Reopen the saved browser export.', 409);
            }
            const { src } = prepareScreening(revisionId, build, origin, session, undefined, true);
            return canvasReply(response, { src });
          }
          const discussion={store,p:projectId,revisionId,currentId,current,source,previous};
          const trial=tryIntercut(discussion,url.searchParams);
          const incoming = url.searchParams.get('scene');
          const withScene=trial&&Object.hasOwn(trial.cut,'track');
          const scenes = cinematicScenes(store, projectId, previous, withScene?trial.cut.video:incoming,
            withScene?trial.cut.track:url.searchParams.get('track'));
          if (method === 'GET') {
            const fromSet=onLocation(discussion,url.searchParams);
            const eventReport = url.searchParams.get('eventReport');
            const checkedEvent = eventReport && checkedGameEvent(store.browserQaJobs.get(projectId, eventReport), currentId, source);
            const checkId = url.searchParams.get('returnReport');
            const check = checkId && store.browserQaJobs.get(projectId, checkId);
            if (check && (!check.cinematicReturn || check.revisionId !== currentId ||
                check.manifestSha256 !== webBuildFingerprint(current.build) ||
                !previous?.cues.some(cue => cue.event === check.cinematicReturn.event))) {
              throw new StudioError('Open a Watch and Skip report from this saved game.', 409);
            }
            const reviewed = incoming && previous?.pair?.id === url.searchParams.get('review') &&
              previous.cues.find(item => item.event === previous.pair.event);
            const retryExit = retryScene(projectId, currentId, url.searchParams.get('retryExit'));
            const replace = incoming && retryExit ? retryExit.event : reviewed && reviewed.versionId !== incoming && scenes.has(reviewed.versionId) && reviewed.event;
            const scope = store.missions.scope(projectId);
            const canPlan = previous && canConsultSpecialists(scope) && canPlanCanvasReply(scope) &&
              runner.localTextConfigured !== false && typeof runner.validateTask === 'function';
            const rehearsal = source.kind === 'custom' ? `; frame-src ${origin}/screen-assets/; connect-src 'self'` : '';
            response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; script-src 'self'; media-src 'self'" + rehearsal);
            return page(response, cinematicPage(project, { revisionId, label, currentId, current, previous, source, checkedEvent, eventReport, retryExit,
              sceneOrigins:store.sceneSets.origins(projectId,currentId),
              scenePlayer:Boolean(nativeFilmExport&&webBuilds&&libraryFiles),
              nativeFilm:nativeFilmExport && webBuilds && libraryFiles && current.build.cinematic?.kind==='level' &&
                (store.levels.original(projectId,current.build.cinematic.revisionId)||store.workflows.ruleGames.original(projectId,current.build.cinematic.revisionId)),
              carry:canCarryLevel(store,projectId,current.build),canCompare:canCompareMoments(discussion),trial,
              exitCheck: check && { ...check.cinematicReturn, id: check.id },
              guest: url.searchParams.has('response') && store.returnFeedback.get(check, url.searchParams.get('response')),
              cuts: !incoming && reviewMedia && libraryFiles ? store.content.recentGameCuts(projectId) : [],
              clips: store.library.videoSources(projectId), scope: canPlan && scope, fromSet,
              incoming:fromSet?.movie??incoming, scenes, replace:fromSet?.replace??replace }));
          }
          if (method !== 'POST') throw new StudioError('Method not allowed.', 405);
          back = path;
          const fields = await formData(request);
          if(fields.intent==='play-moments'){
            if(url.search)throw new StudioError('Compare the two moments from the crew discussion.',409);
            const pair=await compareMoments({...discussion,build},fields,webBuilds,libraryFiles,()=>{
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again before comparing.',401);
            });
            return redirect(response,base+'/comparisons/'+pair);
          }
          if(fields.intent==='intercut'){
            if(trial)throw new StudioError('Start a new discussion from the saved game.',409);
            if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            const workflow=planIntercut(discussion,fields,scenes);
            return redirect(response,base+'/workspace/'+workflow);
          }
          if (fields.intent === 'team') {
            const cue = previous?.cues.find(item => item.event === fields.transition);
            if (!cue) throw new StudioError('Select an event from the saved game.', 409);
            const { id } = await askTransitionTeam(runner, store, projectId, fields, currentId, cue.event);
            return redirect(response, `${base}/missions/${id}`);
          }
          const retry = retryScene(projectId, currentId, fields.retryExit);
          const id = await assembleCinematics({ projectId, revisionId, build, source, fields, store, webBuilds, libraryFiles, previous, scenes },
            (name, candidate) => {
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before saving.', 401);
              creditIntercut(trial,candidate.cinematic);
              const events = candidate.cinematic.cues.map(cue => cue.event).join(', ');
              const change = fields.clearCues !== 'yes' && revisedScene(previous, candidate.cinematic);
              if (retry && change?.event !== retry.event) {
                throw new StudioError(`Change only the video or captions at ${retry.event} and keep all return cues.`, 409);
              }
              const review = change && store.comparisons.reviewedCue(projectId, currentId, change.event);
              if (review) candidate.cinematic.recut = { ...change, id: review };
              return store.addRevision(projectId, { destination: 'browser', label: name,
                notes: `Cinematics on ${label}. Video events in this game are ${events}. Test each event to the end and again with Skip.`
              }, null, null, candidate, null, {sceneParent:currentId});
            });
          if (retry) return redirect(response, `${base}/workbench/browser-qa/${retry.id}/retest#game-${id}`);
          return redirect(response, `${base}/canvas?revision=${id}`);
        }
        async function rehearsalCrewPanel(projectId, source, content, current, access) {
          const moments = rehearsalMoments(content);
          const configured = runner.localTextConfigured && typeof runner.validateTask === 'function';
          const inline = url.searchParams.has('crewReview');
          let id = url.searchParams.get('crew'), firstScope = false;
          if (inline && method === 'POST') {
            const fields = await formData(request);
            if ((!current && !fields.intent) || !moments.length) throw new StudioError('Open a current, saved rehearsal.', 409);
            const checkSession = () => {
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
            };
            checkSession();
            if (fields.productionId !== undefined && (fields.intent || !/^[a-f0-9]{64}$/u.test(fields.productionId))) {
              throw new StudioError('Choose the saved playtest or render for a new crew review.', 409);
            }
            if (fields.intent) {
              id = required(fields.id, 'Review mission', 36);
              const review = store.missions.rehearsalReview(projectId, source, id);
              if (review.stale || review.complete || review.superseded || (!current && !review.comparisonId)) {
                throw new StudioError('Reopen the rehearsal to check this review.', 409);
              }
              const intent = choice(fields.intent, { approve: 1, pause: 1, resume: 1 }, 'review action');
              if (intent === 'approve') store.missions.authorize(projectId, id, 'mission', fields.reviewed);
              else store.missions.setPaused(projectId, id, intent === 'pause');
            } else {
              if (!configured || !await runner.localTextReady?.()) throw new StudioError('Check the local text model before asking the crew.', 409);
              if (fields.productionId !== undefined) {
                if (source.kind === 'film') {
                  if (!reviewMedia) throw new StudioError('The private preview store is unavailable.', 409);
                  const render = store.content.render(projectId, fields.productionId);
                  if (render.animatic?.id !== source.id || render.animatic.version !== source.version) {
                    throw new StudioError('Choose the preview for this storyboard version.', 409);
                  }
                  await reviewMedia.verify(render.preview);
                } else await webBuilds.verify(store.revisionWebBuild(projectId, source.id).build);
              }
              let initial;
              if (!store.missions.scope(projectId) && prototypeWorkspace && fields.scopeId === '') {
                choice(fields.mode, { mission: 1, yolo: 1 }, 'planning mode');
                const directory = join(prototypeWorkspace, projectId);
                await mkdir(directory, { recursive: true, mode: 0o700 });
                initial = { workspace: await resolveWorkspace(directory) };
              }
              checkSession();
              firstScope = fields.scopeId === '';
              id = store.missions.draftRehearsalReview(projectId, source, moments, fields, initial, (task, input) => runner.validateTask(task, input));
            }
            if (request.headers.accept !== 'application/json') return redirect(response, path + '?crew=' + id + '#crew');
          }
          const review = store.missions.rehearsalReview(projectId, source, id);
          const scope = store.missions.scope(projectId);
          const html = rehearsalPanel(projectId, moments, review, { scope, configured, kept: store.keptTrial(projectId, source),
            current, dispatch: missionDispatch, initial: Boolean(prototypeWorkspace) });
          if (inline) return canvasReply(response, { html, id: review?.id,
            ...(current && review && !review.stale && access(scope, firstScope)) });
          return html;
        }
        const storyEditor = path.match(storyEditorRoute);
        if (storyEditor && webBuilds) {
          const [, projectId, revisionId] = storyEditor;
          const project = store.project(projectId);
          const { label, build } = store.revisionWebBuild(projectId, revisionId);
          const story = await readStory(webBuilds, build);
          const scope = store.missions.scope(projectId);
          const crewPanel = () => rehearsalCrewPanel(projectId,
            { kind: 'game', id: revisionId, version: webBuildFingerprint(build) }, story, true, (active, firstScope) => {
              if (!firstScope || !runner.canReviewClues) return;
              const base = `/studio/projects/${projectId}`;
              return { reviews: clueSummary(base, revisionId, build, null, active, true) + writingSummary(base, revisionId, build, null, active, true) };
            });
          if (url.searchParams.has('crewReview')) return await crewPanel();
          const canReview = async () => runner.canReviewClues && canConsultSpecialists(scope) && await runner.localTextReady?.();
          if (method === 'GET') {
            response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; script-src 'self'; frame-src 'self'; connect-src 'self'");
            return page(response, storyEditorPage(project, revisionId, label, build, story, {
              change:store.storyEdits.origin(projectId,{kind:'play',id:revisionId}),
              crew: await crewPanel(),
              report: store.missions.clueReport(projectId, revisionId, url.searchParams.get('review')),
              writing: store.missions.clueReport(projectId, revisionId, url.searchParams.get('writing'), 'writing'),
              scope, canReview: await canReview() }));
          }
          if (method !== 'POST') throw new StudioError('Method not allowed.', 405);
          back = path;
          const fields = await formData(request);
          if (fields.intent === 'clues' || fields.intent === 'writing') {
            if (!await canReview()) throw new StudioError('Check the local reader and specialist planning permissions.', 409);
            const defaultReader = await runner.defaultReader();
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before reviewing.', 401);
            const id = store.missions.draftClueReview(projectId, revisionId, fields, defaultReader, (task, input) => runner.validateTask(task, input));
            return redirect(response, `/studio/projects/${projectId}/missions/${id}`);
          }
          if (fields.intent) throw new StudioError('Choose a story editor action.');
          const sha256 = build.files[0].sha256;
          if (fields.sha256 !== sha256) throw new StudioError('Reopen the game to review its current decisions.', 409);
          const { story: edited, content } = editStory(story, fields);
          const id = await webBuilds.assemble([{ path: 'index.html', content }], candidate => {
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before saving.', 401);
            return store.saveStoryEdit(projectId, fields, { ...candidate, storyEdit: { revisionId, sha256, storyVersion: storyPlayerVersion(edited),
              ...(build.storyEdit?.briefId && { briefId: build.storyEdit.briefId }) } }, edited);
          });
          return redirect(response, `/studio/projects/${projectId}/canvas?revision=${id}`);
        }
        if (path === '/studio/idea/explore') {
          if (method !== 'POST') throw new StudioError('Method not allowed.', 405);
          const {startWith,...fields}=await formData(request,64*1024,['requestId','brief'],['guest','startWith']);
          const destination=pitchDestination(startWith);
          if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again to save your idea.', 401);
          return redirect(response, `/studio/projects/${store.exploreIdea(fields)}${destination}`);
        }
        const teamDiscussion = path.match(teamDiscussionRoute);
        if (teamDiscussion) {
          const projectId = teamDiscussion[1];
          const fields = method === 'POST' && await formData(request, 16 * 1024,
            ['intent', 'team', 'meetingId', 'replyId', 'requestId', 'scopeId', 'question']);
          if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again to continue.', 401);
          const scope = store.missions.scope(projectId);
          const configured = runner.localTextConfigured && typeof runner.validateTask === 'function';
          if (method === 'GET' && url.searchParams.has('panel')) {
            const current = projectDiscussion(store, projectId, url.searchParams.get('panel'));
            if (!current?.meetingId || current.meetingId !== url.searchParams.get('meeting')) {
              throw new StudioError('Open the current project discussion.', 409);
            }
            const { result, questions, form, active } = projectTeam(store, projectId, current, { dispatch: missionDispatch,
              scope: configured && canConsultSpecialists(scope) && scope });
            return canvasReply(response, { result, questions, form, active });
          }
          if (fields.intent === 'follow-up') {
            const current = projectDiscussion(store, projectId, fields.team);
            if (!current?.meetingId || current.meetingId !== fields.meetingId || current.key !== fields.team) {
              throw new StudioError('Reopen this team discussion.', 409);
            }
            back = `/studio/projects/${projectId}?team=${current.key}#project-team`;
            const reply = store.missions.canvasQuestionSource(projectId, 'handoff', fields.replyId ?? '');
            const meeting = store.missions.details(projectId, current.meetingId);
            if (!meeting.complete || !meeting.tasks.some(task => task.id === reply.postId && !task.lead_proposal) ||
                reply.missionId !== current.meetingId || !reply.roleId || !configured || !canConsultSpecialists(scope)) {
              throw new StudioError('Choose a shared reply from this team and check planning permissions.', 409);
            }
            const question = await askCanvas(runner, store, projectId, {
              scopeId: fields.scopeId, ['role-' + reply.roleId]: 'yes'
            }, { kind: 'handoff', postId: reply.postId, requestId: fields.requestId, question: fields.question });
            return redirect(response, question.mode === 'yolo' ? back : `/studio/projects/${projectId}/missions/${question.id}`);
          }
          throw new StudioError('Choose a team discussion.', 400);
        }
        const reading = path.match(firstDiscussionRoute);
        if (reading) {
          if (method !== 'GET') throw new StudioError('Download a finished discussion.',405);
          if (url.searchParams.size) throw new StudioError('Open one discussion at a time.');
          const html = firstDiscussionCopy(store,reading[1],reading[2]);
          response.setHeader('Content-Disposition','attachment; filename="gamebrain-first-discussion.html"');
          return page(response, html);
        }
        const room = path.match(ideaRoomRoute);
        if (room) {
          const projectId = room[1];
          if (room[3] && url.search) throw new StudioError('Open the two shots from your first discussion.');
          const fields = method === 'POST' && await formData(request);
          const checkSession = () => {
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again to continue.', 401);
          };
          checkSession();
          const project = store.project(projectId);
          const view = url.searchParams.get('view');
          const idea = store.studioIdea(projectId, view);
          if (!idea) throw new StudioError('Idea not found in this project.', 404);
          back = view ? path + '?view=' + view : path;
          const manual = idea.direction === 'film' || (idea.direction === 'game' && Boolean(webBuilds));
          if (room[2]) {
            let cut;
            if (room[3]) {
              if (idea.intro_mission !== room[3]) throw new StudioError('First discussion not found.',404);
              const meeting = store.missions.details(projectId,idea.intro_mission);
              const proposal = meeting.tasks.at(-1)?.lead_proposal;
              cut = openingCut(idea,meeting,proposal && JSON.parse(proposal),Number(room[4]));
              if (!cut) throw new StudioError('Reopen the completed first discussion to try these shots.',409);
            }
            if (!cut && (!manual || project.media !== idea.direction)) throw new StudioError('Choose a game or standalone film first.', 404);
            const film = Boolean(cut) || idea.direction === 'film';
            const base = `/studio/projects/${projectId}`;
            const home = ideaPath(base, idea);
            const ferry = !film && (url.searchParams.get('example') === 'tide' || isFerryBrief(idea.body));
            const story = !film && firstStory(project.title, ferry, idea.body);
            const decisions = !film && store.ideaDecisions(projectId, idea.brief_id);
            if (decisions) story.turns = decisions.map((turn, i) => ({ ...turn, setback: story.turns[i].setback }));
            if (method === 'GET') {
              response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') +
                (film ? "; script-src 'self'; media-src 'self'; connect-src 'self'" : "; script-src 'self'; frame-src 'self'"));
              return page(response, film ? rehearsalPage(project, cut?.board ?? firstSequence(project.title), {
                starter: { home, path: cut ? path : ideaPath(base, idea, '/rehearse'), idea, cue: cut?.cue }, renders: []
              }) : storyEditorPage(project, null, null, null, story, { starter: idea, ferry, decisions }));
            }
            if (!fields) throw new StudioError('Method not allowed.', 405);
            if (fields.briefId !== idea.brief_id) throw new StudioError('Reopen the original idea.', 409);
            if (film) {
              const id = store.storyboards.create(projectId, { ...fields, sourceBriefId: idea.brief_id }, null, true);
              return redirect(response, `${base}/content/storyboards/${id}/1/rehearse`);
            }
            const label = required(fields.label, 'Revision label', 80);
            const { content, story: edited } = editStory(story, fields);
            const prior = store.ideaStory(projectId, idea.brief_id, label);
            if (prior && prior.sha256 !== digest(content).toString('hex')) {
              throw new StudioError('That revision name is already in use. Choose a new name to save your changes.', 409);
            }
            const id = prior?.id ?? await webBuilds.assemble([{ path: 'index.html', content }], candidate => {
              checkSession();
              return store.addRevision(projectId, { label, destination: 'browser',
                notes: 'Private choice game from the ' + (ferry ? 'Moon Ferry' : 'Night Mail') + ' example. Play both paths before sharing.' }, null, null,
              { ...candidate, storyEdit: { briefId: idea.brief_id, storyVersion: storyPlayerVersion(edited) } });
            });
            return redirect(response, `${base}/canvas?revision=${id}`);
          }
          const meeting = id => id && store.missions.details(projectId, id);
          const scope = store.missions.scope(projectId);
          const permitted = scope ? canConsultSpecialists(scope) && canPlanCanvasReply(scope) : Boolean(prototypeWorkspace);
          const configured = Boolean((runner.specialistTextConfigured??runner.localTextConfigured) && typeof runner.validateTask === 'function');
          const options = { configured, permitted, scope, dispatch: missionDispatch, meeting };
          if ((method === 'GET' && url.searchParams.has('progress')) || (method === 'POST' && ['approve', 'pause', 'resume'].includes(fields.intent))) {
            const id = fields ? fields.missionId : url.searchParams.get('progress');
            const discussion = id && [idea.intro_mission, idea.plan_mission].includes(id);
            const findPlan = () => store.ideaPlans(projectId, view).find(plan => !plan.creatorChoice && plan.id === id);
            const plan = discussion ? null : findPlan();
            if (!discussion && !plan) throw new StudioError('Planning work not found in this idea.', 404);
            if (fields) {
              const draft = meeting(id);
              if (ideaAction(idea, draft, plan, options) !== fields.intent || draft.reviewKey !== fields.reviewed) {
                throw new StudioError('Reopen the mission to check the current planning work.', 409);
              }
              if (fields.intent === 'approve') store.missions.authorize(projectId, id, 'mission', fields.reviewed);
              else store.missions.setPaused(projectId, id, fields.intent === 'pause');
              if (request.headers.accept !== 'application/json') {
                return redirect(response, back + (discussion ? '#idea-discussion' : '#plan-' + id));
              }
            }
            return canvasReply(response, discussion ? meetingReport(idea, meeting(id), missionDispatch, undefined, options) :
              planReport(`/studio/projects/${projectId}`, idea, fields ? findPlan() : plan, meeting(id), options));
          }
          function renderIdea(review) {
            response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; script-src 'self'; connect-src 'self'");
            const saved = manual && (idea.direction === 'game' ? store.ideaStory(projectId, idea.brief_id) :
              store.storyboards.list(projectId).find(board => board.rehearsal && board.sourceBriefId === idea.brief_id));
            return page(response, ideaRoom(project, idea, { ...options, manual, saved,
              draftId:!idea.direction&&configured&&permitted&&(scope||!tour&&missionDispatch)&&
                !store.latestRevision(projectId)&&store.latestStandaloneBrief(projectId)?.id===idea.brief_id?idea.brief_id:null,
              production:store.production.latest(projectId),
              pieceSaves:plan=>store.production.work.atStart(projectId,plan),
              firstPictures:()=>firstPictures(store,idea),
              canPinFirst:!!(environmentScratchRoot&&libraryFiles?.retainGeneratedFiles),
              allowPlayer:()=>response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; frame-src 'self'"),
              directionNote: idea.direction && store.ideaDirectionNote(projectId, idea.plan_id),
              destinations:ideaDestinations(idea,runner,store.missions.consultations),review,
              intro: meeting(idea.intro_mission), plan: meeting(idea.plan_mission), other: meeting(idea.other_mission),
              plans: store.ideaPlans(projectId, view) }),review?409:200);
          }
          if(method==='GET')return renderIdea();
          if (method !== 'POST') throw new StudioError('Method not allowed.', 405);
          if (fields.intent==='guest' && !view) {
            store.chooseIdeaGuest(projectId,fields);
            return redirect(response,path+'#idea-discussion');
          }
          if (fields.intent === 'pair' && !view) {
            return redirect(response, path + '?view=' + store.pairIdea(projectId, fields));
          }
          if (fields.intent === 'choose' && !view) {
            store.chooseIdea(projectId, fields);
            return redirect(response, path);
          }
          const { guide, question, focus, roles, requestId } = ideaDiscussion(idea);
          if (fields.intent !== 'team' || fields.requestId !== requestId ||
              fields.guestId !== (!guide&&idea.guest_id||undefined)) throw new StudioError('Reopen the current idea.', 409);
          const emphasis = fields.emphasis?.replace(/\r\n?/gu, '\n').trim();
          const goal = emphasis ? question + '\nMy direction · ' + required(emphasis, 'Your direction', 600) : question;
          const saved = meeting(guide ? idea.plan_mission : idea.intro_mission);
          if (saved) {
            if (saved.goal !== goal) throw new StudioError('Already sent. Continue the conversation in Canvas.', 409);
            return redirect(response, back);
          }
          if (!permitted || !configured || fields.scopeId !== (scope?.id ?? '') || (scope && fields.mode !== undefined)) {
            throw new StudioError('Check local planning permissions and reopen your idea.', 409);
          }
          try {
            const teamReceipt=reviewedTeam(fields);
            const {seats,missing,textOnly}=ideaDestinations(idea,runner,store.missions.consultations);
            verifyTeamModels(projectId,store.missions.consultations.routing(projectId),seats,teamReceipt);
            if(missing.length || fields.checkModels==='yes')return renderIdea({
              fields,members:seats,message:'Check the current choices before starting this discussion.'
            });
            if(fields.comparison!==(textOnly?'text':undefined))throw new StudioError('Review the planning format and reopen this idea.',409);
            let initial;
            if (!scope) {
              const mode = choice(fields.mode, { mission: 1, yolo: 1 }, 'planning mode');
              const directory = join(prototypeWorkspace, projectId);
              await mkdir(directory, { recursive: true, mode: 0o700 });
              initial = { id: '', workspace: await resolveWorkspace(directory), mode,
                agents: [specialistConsultant.id, studioLead.id], actions: ['plan'] };
            }
            await askCanvas(runner, store, projectId, {
              scopeId: fields.scopeId, guide, delegate: guide, teamPlan: 'yes',
              focus:textOnly?'Compare two text plans for this brief. Give one named specialist a small planning task for each option. Explain the tradeoff and one check the creator can try.':focus,
              ...Object.fromEntries(roles.map(role => ['role-' + role, 'yes']))
            }, { kind: 'brief', postId: idea.brief_id, requestId, question: goal,teamReceipt }, { initial, checkSession, view,textOnly });
          } catch(error) {
            if(!(error instanceof TeamModelsChanged))throw error;
            checkSession();
            return renderIdea({fields,members:error.members,message:error.message});
          }
          return redirect(response, back);
        }
        if (path === '/studio/idea/video') {
          if (method === 'GET') return page(response, videoIdeaPage(enableDictation(response)));
          if (method !== 'POST') throw new StudioError('Method not allowed.', 405);
          back = path;
          const fields = await formData(request);
          const project = store.startIdea({ ...fields, media: 'film' });
          return redirect(response, `/studio/projects/${project.projectId}/${fields.action === 'rehearse' ? 'idea/rehearse' : 'canvas'}`);
        }
        const prototype = path.match(prototypeRoute);
        if (path === '/studio/idea' || prototype) {
          const project = prototype && store.project(prototype[1]);
          if (project && project.media !== 'game') throw new StudioError('Choose a game project.');
          const brief = project && store.projectBrief(project.id, prototype[2]);
          const note = brief && store.canvasNote(project.id, brief.id);
          const planId = url.searchParams.get('fromPlan');
          if (planId !== null && (!brief || note || url.searchParams.has('starter'))) {
            throw new StudioError('Open the plan with its original game brief.');
          }
          const plan = planId === null ? null : store.missions.productionHandoff(project.id, planId, 'game', brief.id);
          let source;
          if (note) {
            const { label, build } = store.revisionWebBuild(project.id, note.revision_id);
            if (!webBuilds || !['web', 'clip'].includes(note.source) || !editablePrototype(build)) {
              throw new StudioError('Choose a note on a Studio-generated game or its gameplay clip.', 409);
            }
            const story = isStoryBuild(build) && await readStory(webBuilds, build);
            if (!story) await webBuilds.verify(build);
            source = { revisionId: note.revision_id, label, build, story, clip: note.source === 'clip', position: note.position_ms,
              experiment: store.releaseExperiment(project.id, note.brief_id),
              review: store.missions.reviewMove(project.id, note.revision_id, build,
                isThreeGame(build) ? 'three' : courierOf(build) ? 'courier' : story ? 'story' : 'custom'),
              note: note.body.slice(note.body.indexOf('\n') + 1) };
          }
          const scope = project && store.missions.scope(project.id);
          const models = runner.modelTrialOptions ?? [];
          const permitted = scope ? scope.actions.includes('build') && scope.agents.includes(modelTrialSpecialist.id) : Boolean(prototypeWorkspace);
          const phone = runner.browserQaConfigured && (!scope || canRunBrowserQa(scope));
          const teamAvailable = async () => models.length && (!scope || canConsultSpecialists(scope)) && await runner.localTextReady?.();
          if (method === 'GET') {
            const voice = !project && enableDictation(response);
            if (!voice && !source) response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') +
              `; script-src '${guideHash}' '${storyFieldHash}'`);
            return page(response, ideaPage({ project, brief, source, plan, scope, models, permitted, team: await teamAvailable(), phone,
              decisions: brief && !source && store.ideaDecisions(project.id, brief.id),
              manual: Boolean(webBuilds && (!project || (!source && !plan && store.studioIdea(project.id)?.brief_id === brief.id))),
              setup: project && !source && !permitted && models.length && store.missions.productionSetup(project.id, 'game'),
              browserAvailable: Boolean(runner.browserQaConfigured),
              canReviewClues: runner.canReviewClues,
              voice, storyFieldHash,
              canRecord: runner.playtestFootageConfigured && reviewMedia, starter: url.searchParams.get('starter'), missionDispatch }));
          }
          if (method !== 'POST') throw new StudioError('Method not allowed.', 405);
          back = path;
          const fields = await formData(request);
          if (Boolean(plan) !== (fields.planDigest !== undefined)) throw new StudioError('Reopen the selected game plan.', 409);
          if (fields.allow !== undefined) {
            if (!project || source || permitted || !models.length || fields.action || fields.planDigest !== plan?.digest) {
              throw new StudioError('Reopen the game brief to review its build permissions.', 409);
            }
            await allowProduction(request, session, project.id, 'game', fields);
            return redirect(response, path + (plan ? '?fromPlan=' + plan.id : ''));
          }
          if (fields.experimentChange?.trim()) {
            if (!source?.experiment || source.experiment.direction) throw new StudioError('Reopen the original experiment before editing.', 409);
            source.experimentChange = required(fields.experimentChange, 'One change to try', 500);
            source.note += '\nChange to try · ' + source.experimentChange;
          }
          if (!project && (fields.action === 'save' || (fields.action === 'rehearse' && webBuilds))) {
            const { projectId } = store.startIdea({ ...fields, media: 'game' });
            const demo = url.searchParams.get('example') === 'tide' ? 'idea/rehearse?example=tide' : 'idea/rehearse';
            return redirect(response, `/studio/projects/${projectId}/${fields.action === 'rehearse' ? demo : 'canvas'}`);
          }
          const mode = choice(fields.action, { mission: true, yolo: true }, 'execution mode');
          const crew = choice(fields.crew, { solo: true, team: true }, 'prototype team');
          const style = choice(fields.style, { story: true, custom: true, courier: true, three: true }, 'prototype style');
          const parallel = fields.sceneTeam === 'yes' && style === 'story' && crew === 'team';
          if (parallel && source) throw new StudioError('Scene builders are available for new games only.');
          const reviewClues = parallel || (fields.reviewClues === 'yes' && style === 'story' && crew === 'team');
          if (reviewClues && !runner.canReviewClues) throw new StudioError('Reopen Studio to review available readers.', 409);
          if (!source && (fields.sourceId || fields.sourceSha256 || fields.target)) throw new StudioError('Choose a saved game note.', 409);
          if (!permitted || !models.length || !runner.draftPrototype || (crew === 'team' && !await teamAvailable()) || (fields.phone && !phone)) {
            throw new StudioError('Review the available model, specialists and project permissions before building.', 409);
          }
          const ref = await runner.draftPrototype(fields.model);
          const sceneModels = [];
          if (parallel) {
            const assigned = new Map([[ref.id, ref]]);
            for (const { slot } of sceneRoles) {
              const model = fields[slot + 'Model'] || ref.id;
              if (!assigned.has(model)) assigned.set(model, await runner.draftPrototype(model));
              sceneModels.push({ ref: assigned.get(model), note: fields[slot + 'Direction']?.trim() });
            }
          }
          let workspace = scope?.workspace;
          if (!scope) {
            await mkdir(prototypeWorkspace, { recursive: true, mode: 0o700 });
            workspace = await resolveWorkspace(prototypeWorkspace);
          }
          const customTest = ['custom', 'three'].includes(style) && fields.phone === 'yes';
          const checks = style === 'three' ? fields.threeChecks : fields.checks;
          const record = fields.phone === 'yes' && fields.record === 'yes';
          if (record && (!runner.playtestFootageConfigured || !reviewMedia)) {
            throw new StudioError('Enable Chromium and FFmpeg before recording a playtest.', 409);
          }
          const settings = { mode, style, requestId: fields.requestId, scopeId: fields.scopeId, team: crew === 'team',
            ...(plan && { fromPlan: { id: plan.id, digest: fields.planDigest,
              move: fields.move, response: fields.response, check: fields.manualCheck } }),
            ...(parallel && { sceneModels, reviewWriting: fields.reviewWriting === 'yes' }),
            ...(!source && style === 'story' && { decisions: keptDecisions(fields) }),
            defaultReader: reviewClues ? await runner.defaultReader() : undefined,
            ...(!source && style === 'courier' && { scenery: { world: fields.courierWorld, sky: fields.courierSky } }),
            ...(source && { edit: { source, fields: { sourceId: fields.sourceId, sourceSha256: fields.sourceSha256, style, target: fields.target,
              moveDigest: fields.moveDigest, move: fields.move, response: fields.response, manualCheck: fields.manualCheck } } }),
            record, opening: record && style === 'story' && openingClip(fields),
            ...(customTest && fields.repairAttempts && { onFailure: { attempts: fields.repairAttempts, minutes: '15' } }),
            ...(customTest && checks?.trim() && { checks: checks.trim().replaceAll('\r\n', '\n') }),
            phone: fields.phone === 'yes', ref, workspace };
          const validate = (task, input) => runner.validateTask(task, input);
          if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before building.', 401);
          const { projectId, missionId } = project ? { projectId: project.id,
            missionId: store.missions.draftPrototype(project.id, brief.id, settings, validate) } : store.startIdea(fields, settings, validate);
          return redirect(response, `/studio/projects/${projectId}/missions/${missionId}`);
        }
        const gameScreening = path.match(gameScreeningRoute);
        if (gameScreening) {
          if (method !== 'GET') throw new StudioError('Open the saved game event from Canvas.', 405);
          const [, projectId, revisionId] = gameScreening;
          const event = url.searchParams.get('event');
          if (!event || url.searchParams.size !== 1) throw new StudioError('Choose one event in this game.');
          const target = reviewMedia && libraryFiles && webBuilds && gameScreeningPath(store, projectId, revisionId, event);
          if (!target) throw new StudioError('Check the original Library pin for this game event.', 409);
          return redirect(response, target);
        }
        const canvasTarget = path.match(liveCanvasRoute);
        if (canvasTarget) {
          const [, projectId, operation] = canvasTarget;
          const inboxId=url.searchParams.get('combine');
          if(inboxId!==null&&(method!=='GET'||operation||url.searchParams.size!==1||!/^[a-f0-9-]{36}$/u.test(inboxId)))
            throw new StudioError('Open one group of replies from Crew inbox.');
          const project = store.project(projectId);
          const planningAvailable=Boolean(!tour && missionDispatch && prototypeWorkspace &&
            (runner.specialistTextConfigured ?? runner.localTextConfigured) && typeof runner.validateTask==='function');
          if(operation==='options'){
            if(method!=='GET')throw new StudioError('Compare the options from your team review.',405);
            const body=compareRehearsals(store,project,url.searchParams);
            response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; frame-src 'self'; script-src 'self'; connect-src 'self'");
            return page(response,body);
          }
          if(operation==='rehearse'){
            if(method!=='GET')throw new StudioError('Open a rehearsal from your brief.',405);
            return await canvasRehearsal({store,p:projectId,query:url.searchParams,response,reply:canvasReply,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
          }
          if(operation==='lead-models'){
            if(method!=='GET')throw new StudioError('Open Canvas to review model choices.',405);
            const scope=store.missions.scope(projectId);
            if(!canConveneLeads(scope))throw new StudioError('Refresh the Canvas to check lead permissions.',409);
            return canvasReply(response,{scopeId:scope.id,choices:leadModels(projectId,store.missions.consultations.routing(projectId),runner)});
          }
          if(operation==='starters'){
            if(method!=='GET')throw new StudioError('Open a brief to choose a crew.',405);
            const brief=store.latestStandaloneBrief(projectId);
            if(!brief||url.searchParams.size!==1||url.searchParams.get('brief')!==brief.id)
              throw new StudioError('The brief changed. Reopen the current brief to choose a crew.',409);
            // Match the pitch page, but only rank a team on explicit request,
            // never in the four-second poll. Send no brief or routing settings.
            const starts=openingStarts(brief.body,project.media);
            const teams=[...starts,...technicalStarts(brief.body,project.media,starts)].map(({key,label,title,lead,leadId,members,goal,check})=>
              ({key,label,title,lead,leadId,members,goal,check}));
            return canvasReply(response,{teams});
          }
          if(operation==='planning'){
            back=`/studio/projects/${projectId}/canvas`;
            if(method!=='POST')throw new StudioError('Set up team chat from Canvas.',405);
            if(!planningAvailable||url.searchParams.size)throw new StudioError('Check the text models and planning permissions on this host.',409);
            const fields=await formData(request,256,['permission','mode'],['previous']);
            const leads=fields.permission==='leads',previous=fields.previous;
            const current=store.missions.scope(projectId);
            if((!leads&&fields.permission!=='plan')||(previous!==undefined&&!leads)||current?.id!==previous)
              throw new StudioError('Review the current project permissions. Nothing changed.',409);
            const mode=choice(fields.mode,{mission:1,yolo:1},'planning mode');
            if(leads)await availableLeads(runner,true);
            const directory=join(prototypeWorkspace,projectId);
            if(!current)await mkdir(directory,{recursive:true,mode:0o700});
            const workspace=await resolveWorkspace(directory);
            if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            const scopeId=store.missions.startCanvasPlanning(projectId,workspace,mode,{leads,previous});
            return canvasReply(response,{scopeId,mode,compare:true},201);
          }
          let cameraFrame,referenceFrame;
          if(url.searchParams.has('studioWork')){
            if(method!=='GET'||operation||url.searchParams.size!==1)
              throw new StudioError('Review one project item at a time.');
            referenceFrame=studioWorkReview(store,projectId,url.searchParams.get('studioWork'));
          }
          if(url.searchParams.has('recordingEdit')){
            if(method!=='GET'||operation||url.searchParams.size!==1)
              throw new StudioError('Review one recording edit at a time.');
            referenceFrame=editReview(store.library.edits.open(projectId,url.searchParams.get('recordingEdit')),project.media==='game');
          }
          if(url.searchParams.has('referenceSet')){
            if(method!=='GET'||operation||url.searchParams.size!==1)
              throw new StudioError('Review one reference set at a time.');
            referenceFrame=referenceReview(store.references.open(projectId,url.searchParams.get('referenceSet')),project.media==='game');
          }
          if(url.searchParams.has('cameraMove')){
            if(method!=='GET'||operation||url.searchParams.size!==2||!url.searchParams.has('frame'))
              throw new StudioError('Open one saved camera frame at a time.');
            cameraFrame=cameraReview(store.library.moves.get(projectId,url.searchParams.get('cameraMove')),
              url.searchParams.get('frame'),project.media==='game');
          }
          back = `/studio/projects/${projectId}`;
          const tryId = url.searchParams.get('try');
          const resultId = url.searchParams.get('result');
          let chosenTest;
          if (tryId !== null || resultId !== null) {
            if (operation || !studioId.test(tryId) || url.searchParams.size !== (resultId === null ? 1 : 2) ||
                resultId !== null && (!studioId.test(resultId) || method !== 'GET')) {
              throw new StudioError('Open one saved team test at a time.');
            }
            const tests = store.missions.crewTests;
            chosenTest = tests.open(projectId, tryId);
            const { crew, reference, key } = chosenTest;
            if (reference.filmOutcome) {
              const { paths } = await outcomePaths(store, webBuilds, projectId, reference.revisionId);
              recordedOutcome(paths, reference.filmOutcome);
            }
            if (method === 'POST') {
              const fields = await formData(request);
              const checkSession = () => {
                if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
              };
              checkSession();
              const save = fields.intent === 'save';
              const change = fields.intent === 'change';
              const allowed = save ? ['intent', 'testKey', 'requestId', 'observed', 'verdict'] :
                change ? ['intent', 'testKey', 'requestId', 'resultId', 'brief'] :
                ['intent', 'testKey', 'resultId', 'scopeId'];
              if (fields.testKey !== key || Object.keys(fields).some(name => !allowed.includes(name))) {
                throw new StudioError('Reopen the test you tried before saving or sharing.', 409);
              }
              if (save) {
                const id = tests.save(projectId, tryId, fields);
                const url = back + '/canvas?try=' + tryId + '&result=' + id;
                if (request.headers.accept !== 'application/json') return redirect(response, url);
                const scope = store.missions.scope(projectId);
                const canAsk = canConsultSpecialists(scope) && canPlanCanvasReply(scope) &&
                  runner.localTextConfigured !== false && typeof runner.validateTask === 'function';
                return canvasReply(response, { id, url, nextId: randomUUID(),
                  reports: crewReports(back, chosenTest, tests.history(chosenTest, id), canAsk && scope, missionDispatch) }, 201);
              }
              if (!studioId.test(fields.resultId)) throw new StudioError('Choose a saved result.');
              const view = { revisionId: reference.revisionId, source: reference.view.source,
                positionMs: reference.view.ms?.toString() };
              if (change) {
                const text = required(fields.brief, 'Your direction', 900);
                const brief = reference.filmOutcome ? outcomeBrief(reference.filmOutcome, text) : text;
                const id = store.postBrief(projectId, { id: fields.requestId, brief }, view, reference.filmOutcome,
                  { crewDirection: { testId: tryId, testKey: key, resultId: fields.resultId } });
                const url = back + '/canvas?try=' + tryId + '&result=' + fields.resultId + '#saved-directions';
                if (request.headers.accept !== 'application/json') return redirect(response, url);
                return canvasReply(response, { id, nextId: randomUUID(), url,
                  directions: await savedEdits(project, tryId, false, undefined, fields.resultId) }, 201);
              }
              if (fields.intent !== 'discuss') throw new StudioError('Choose a saved result.');
              const { question } = tests.discussion(projectId, tryId, fields.resultId);
              const reply = await askCanvas(runner, store, projectId, {
                scopeId: fields.scopeId, delegate: crew.delegate, teamPlan: 'yes',
                focus: 'Compare two ways to test the creator’s next question. Teach what this observation supports and what remains uncertain. Keep this version unchanged. Offer one planning assignment and an observable pass condition per option.',
                ...Object.fromEntries(crew.roles.map(role => ['role-' + role, 'yes']))
              }, { kind: 'direct', requestId: fields.resultId, question, checkSession,
                view,
                crewReview: { key: crew.key, outcome: reference.filmOutcome, testId: tryId, testKey: key } });
              if (request.headers.accept === 'application/json') return canvasReply(response, reply, 201);
              return redirect(response, back + '/missions/' + reply.id);
            }
          }
          const recheckId = url.searchParams.get('recheck');
          const comparisonId = url.searchParams.get('comparison');
          const discussionId = url.searchParams.get('discussion');
          if (comparisonId !== null || discussionId !== null) {
            const fields = ['comparison', 'revision', ...(discussionId !== null ? ['discussion'] : [])];
            if (operation || method !== 'GET' || url.searchParams.size !== fields.length || fields.some(key => !url.searchParams.get(key))) {
              throw new StudioError('Open one version of a comparison on Canvas.');
            }
          }
          if (recheckId !== null && (operation || url.searchParams.size !== 1)) {
            throw new StudioError('Open one saved experiment check at a time.');
          }
          if (operation === 'working') {
            if (method !== 'POST') throw new StudioError('Choose a working version from Canvas.', 405);
            const { operation: action, revisionId, expected } = await formData(request);
            const working = store.canvasVersions.change(projectId, { action, revisionId, expected });
            if (request.headers.accept === 'application/json') return canvasReply(response, { current: working.current, pinned: working.pinned, key: working.key });
            return redirect(response, `${back}/canvas?revision=${working.current.id}`);
          }
          if (operation === 'restart') {
            if (method !== 'POST') throw new StudioError('Restart from the Canvas.', 405);
            if (!webBuilds) throw new StudioError('The private player is unavailable.', 409);
            const { revisionId } = await formData(request);
            const { build } = store.revisionWebBuild(projectId, revisionId ?? '');
            const { src } = prepareScreening(revisionId, build, origin, session, projectId);
            return canvasReply(response, { src });
          }
          let recheck, scene;
          if (recheckId !== null) {
            recheck = store.missions.experimentRecheck(projectId, recheckId);
            if (recheck.outcome) {
              const { paths } = await outcomePaths(store, webBuilds, projectId, recheck.reference.revisionId);
              scene = recordedOutcome(paths, recheck.outcome).to;
            }
            if (method === 'POST') {
              const fields = await formData(request);
              if (fields.intent !== 'recheck' || Object.keys(fields).some(key => !['intent', 'requestId', 'message', 'scopeId', 'ideaStatus'].includes(key)) ||
                  fields.ideaStatus !== undefined && (!recheck.source.earlierSuggestion || !['', 'tried', 'absent'].includes(fields.ideaStatus))) {
                throw new StudioError('Send only your observation from this check.');
              }
              const { roles, delegate, source, reference } = recheck;
              const result = await askCanvas(runner, store, projectId, {
                scopeId: fields.scopeId, teamPlan: 'yes', delegate,
                focus: 'Use the creator’s new observation and the preceding check. Compare repeating the check with one change on a copy. Explain what the observation can and cannot establish.',
                ...Object.fromEntries(roles.map(role => ['role-' + role, 'yes']))
              }, { kind: 'direct', requestId: fields.requestId, question: fields.message,
                comparison: { id: source.comparisonId, signature: source.comparisonSignature, revisionId: reference.revisionId,
                  recheckMissionId: recheck.id, ideaStatus: fields.ideaStatus } });
              if (request.headers.accept === 'application/json') return canvasReply(response,
                { ...result, nextId: randomUUID(), directionId: randomUUID(), craftId: randomUUID() }, 201);
              return redirect(response, back + '/missions/' + result.id);
            }
          }
          const checkId = url.searchParams.get('check');
          const candidate = url.searchParams.get('candidate');
          const saved = url.searchParams.get('saved');
          const moment = url.searchParams.get('moment');
          const observationId = url.searchParams.get('observation');
          if (!operation && ((candidate !== null || saved !== null) && checkId === null ||
              (moment !== null || observationId !== null) && candidate === null ||
              saved !== null && (candidate !== null || method !== 'GET'))) {
            throw new StudioError('Open one team check or saved retest at a time.');
          }
          const retestInput = { candidate, moment, observation: observationId };
          async function measureRetest(check) {
            if (check.reference.view.ms === null) return;
            const preview = store.content.comparisonPreview(projectId, candidate);
            if (!preview.render) return reviewMedia?.measureVideo(preview);
          }
          function changeRoute(check) {
            const { revisionId, view } = check.reference;
            if (view.source === 'web' && check.film) return 'content/playable-film?checkNote=';
            if (view.source === 'web' && webBuilds && project.media === 'game' &&
                editablePrototype(store.revisionWebBuild(projectId, revisionId).build)) return 'prototype/';
            if (view.source === 'preview' && view.ms !== null &&
                store.content.recutDuration(projectId, revisionId) > view.ms) return 'content?note=';
            return 'canvas?note=';
          }
          if (checkId !== null && !operation && ['revision', 'view', 'note', 'question', 'finding'].some(key => url.searchParams.has(key))) {
            throw new StudioError('Open a team check on its original revision.');
          }
          if (method === 'POST' && !operation && checkId !== null) {
            const fields = await formData(request);
            const { scopeId, requestId } = fields;
            if (candidate !== null) {
              if (fields.intent !== 'retest') throw new StudioError('Return to the reported version before starting a new check.');
              const check = store.missions.teamChecks.open(projectId, checkId);
              const measurement = await measureRetest(check);
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before recording a retest.', 401);
              const retest = store.teamRetests.record(projectId, checkId, {
                ...retestInput, requestId, result: fields.result, notes: fields.notes
              }, measurement);
              return redirect(response, back + '/canvas?check=' + checkId + '&saved=' + retest);
            }
            if (fields.intent === 'change') {
              const check = store.missions.teamChecks.open(projectId, checkId);
              const { revisionId, view } = check.reference;
              const route = changeRoute(check);
              const note = store.postBrief(projectId, { id: requestId, brief: fields.brief },
                { revisionId, source: view.source, ...(view.ms !== null && { positionMs: String(view.ms) }) },
                undefined, { teamCheck: { id: check.id, observation: fields.observation } });
              return redirect(response, back + '/' + route + note);
            }
            let id, observations;
            if (fields.intent === 'replay') {
              if (!runner.browserQaConfigured) throw new StudioError('Browser playtesting is unavailable on this host.', 409);
              id = store.missions.draftTeamReplay(projectId, checkId, fields);
            } else if (fields.intent === 'observe') {
              const observation = store.missions.teamChecks.discussion(projectId, checkId, fields.reportId);
              observations = observationQuestion(observation, fields);
              const draft = await askCanvas(runner, store, projectId, {
                scopeId, teamPlan: 'yes',
                focus: 'Interpret my observations. Compare two ways to investigate the remaining uncertainty. Name one piece of evidence for each and recommend the next step. Keep the original check separate from suggestions.',
                ...Object.fromEntries(observation.roles.map(role => ['role-' + role, 'yes']))
              }, { kind: 'direct', requestId, observation, question: observations });
              id = draft.id;
            } else throw new StudioError('Choose a replay or report your observations.');
            if (request.headers.accept === 'application/json') return canvasReply(response, { id, observations, nextId: randomUUID() }, 201);
            return redirect(response, back + '/missions/' + id);
          }
          if (method === 'POST' && !operation) {
            const fields = await formData(request);
            if(fields.firstLook!==undefined&&(fields.askTeam!=='yes'||!fields.firstLook||
                Object.keys(fields).some(key=>!key.startsWith('role-')&&!key.startsWith('model-')&&
                  !['id','brief','scopeId','askTeam','firstLook','watchPlay','filmCue','playCue','teamPlan','suggestCrew','handoffLead'].includes(key))))
              throw new StudioError('Ask about one rehearsal in a separate question.');
            if (fields.selectedLines !== undefined && (fields.askTeam !== 'yes' ||
                Object.keys(fields).some(key=>!key.startsWith('role-')&&!key.startsWith('model-')&&
                  !['id','brief','scopeId','askTeam','selectedLines'].includes(key)))) {
              throw new StudioError('Ask a separate team question using only the selected replies.');
            }
            let camera,reviewDraft;
            const { referenceSet, recordingEdit, studioWork }=fields;
            if(studioWork!==undefined){
              if(['referenceSet','recordingEdit','cameraMove','cameraFrame','crewKey','checkInTask','revisionId','source','clipId','positionMs','standalone','route','manifest']
                .some(key=>fields[key]!==undefined))throw new StudioError('Choose one Studio item for your question.');
              reviewDraft=studioWorkReview(store,projectId,studioWork);
            }
            if(recordingEdit!==undefined){
              if(!studioId.test(recordingEdit)||['referenceSet','cameraMove','cameraFrame','crewKey','checkInTask','revisionId','source','clipId','positionMs','standalone','route','manifest']
                  .some(key=>fields[key]!==undefined))throw new StudioError('Choose one recording for your question.');
              reviewDraft=editReview(store.library.edits.open(projectId,recordingEdit),project.media==='game');
            }
            if(referenceSet!==undefined){
              if(!studioId.test(referenceSet)||['cameraMove','cameraFrame','crewKey','checkInTask','revisionId','source','clipId','positionMs','standalone','route','manifest']
                  .some(key=>fields[key]!==undefined))throw new StudioError('Choose one reference set for your question.');
              store.references.open(projectId,referenceSet);
            }
            if (fields.cameraMove !== undefined || fields.cameraFrame !== undefined) {
              if (!studioId.test(fields.cameraMove) || fields.cameraFrame === undefined ||
                  ['crewKey','checkInTask','revisionId','source','clipId','positionMs','standalone','route','manifest'].some(key=>fields[key]!==undefined))
                throw new StudioError('Review one saved camera frame at a time.');
              const take = store.library.moves.get(projectId, fields.cameraMove);
              camera = { move:take.id, frame:checkedFrame(fields.cameraFrame,take.spec) };
            }
            if (fields.crewKey !== undefined) {
              const { revisionId, source, crewKey, scopeId, route, manifest, positionMs, requestId, question } = fields;
              const allowed = ['revisionId', 'source', 'crewKey', 'scopeId', 'requestId', 'question', 'route', 'manifest', 'positionMs'];
              const crew = revisionId && store.missions.revisionCrew.resolve(projectId, revisionId, source);
              if (!crew || crew.key !== crewKey || (positionMs !== undefined && source !== 'preview') ||
                  Object.keys(fields).some(key => !allowed.includes(key)) ||
                  (crew.format !== 'interactive' && (route !== undefined || manifest !== undefined))) {
                throw new StudioError('Reopen this version to ask its review team.', 409);
              }
              let outcome;
              if (crew.format === 'interactive') {
                const { paths } = await outcomePaths(store, webBuilds, projectId, revisionId);
                outcome = selectedOutcome(paths, route, manifest).reference;
              }
              const review = await askCanvas(runner, store, projectId, {
                scopeId, delegate: crew.delegate, teamPlan: 'yes',
                focus: 'Compare two ways to test the creator’s observation against the intended result. Keep the existing version. Vary one condition at a time. Give each option one planning assignment and an observable pass condition.',
                ...Object.fromEntries(crew.roles.map(role => ['role-' + role, 'yes']))
              }, { kind: 'direct', requestId, question, view: { revisionId, source, positionMs },
                crewReview: { key: crew.key, outcome },
                checkSession() {
                  if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
                } });
              if (request.headers.accept === 'application/json') return canvasReply(response, { ...review, nextId: randomUUID() }, 201);
              return redirect(response, `${back}/missions/${review.id}`);
            }
            if (fields.checkInTask !== undefined) {
              if (!runner.localTextConfigured || typeof runner.validateTask !== 'function') {
                throw new StudioError('Configure local specialists before discussing an observation.', 409);
              }
              if (Object.keys(fields).some(key => !['checkInTask', 'scopeId', 'id', 'brief', 'revisionId', 'source', 'clipId', 'positionMs', 'route', 'manifest'].includes(key))) {
                throw new StudioError('Send one observation to the original check-in team.');
              }
              let path;
              if (fields.route !== undefined || fields.manifest !== undefined) {
                if (fields.source !== 'web') throw new StudioError('Choose a path in the saved playable film.', 409);
                const original = await outcomePaths(store, webBuilds, projectId, fields.revisionId);
                path = selectedOutcome(original.paths, fields.route, fields.manifest).reference;
              }
              const id = store.missions.draftReleaseObservation(projectId, fields, (task, input) => runner.validateTask(task, input), path);
              if (request.headers.accept === 'application/json') {
                return canvasReply(response, { id, mode: store.missions.scope(projectId).mode, nextId: randomUUID() }, 201);
              }
              return redirect(response, `${back}/missions/${id}`);
            }
            if (fields.suggestCrew !== undefined && (fields.suggestCrew !== 'yes' || fields.askTeam !== 'yes' ||
                fields['role-project-lead'] !== 'yes' || Object.keys(fields).some(name=>![
                  'id','brief','askTeam','suggestCrew','role-project-lead','model-project-lead','scopeId','revisionId','source','clipId','positionMs','cameraMove','cameraFrame','referenceSet','recordingEdit','studioWork'
                ].includes(name)))) {
              throw new StudioError('Ask the Project Lead to suggest a crew for this brief.');
            }
            if ((fields.watchPlay !== undefined || fields.filmCue !== undefined || fields.playCue !== undefined) &&
                (fields.watchPlay !== 'yes' || !(fields.handoffLead || fields.askTeam === 'yes' && fields.replyTo))) {
              throw new StudioError('Choose a handoff or reply to a crew suggestion with multiple leads.');
            }
            if (fields.askTeam || fields.replyTo || fields.teamPlan || fields.handoffLead !== undefined || Object.keys(fields).some(key => key.startsWith('role-'))) {
              if (fields.askTeam !== 'yes' || fields.standalone ||
                  (!fields.revisionId && (fields.source || fields.clipId || fields.positionMs))) {
                throw new StudioError('Choose a team question or a new brief.');
              }
              const question = await askCanvas(runner, store, projectId, fields, { kind: 'direct', postId: fields.replyTo, camera, referenceSet, recordingEdit, studioWork, reviewDraft,
                selectedLines: fields.selectedLines,firstLook:fields.firstLook,
                teamReceipt: reviewedTeam(fields),
                question: fields.brief, requestId: fields.id, view: fields.revisionId ? fields : undefined,
                suggestCrew: fields.suggestCrew === 'yes', handoffLead: fields.handoffLead, watchPlay: fields.watchPlay && {
                  film: fields.filmCue?.trim() || 'At the film cue', play: fields.playCue?.trim() || 'When the player acts'
                },
                checkSession() {
                  if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
                } });
              if (request.headers.accept === 'application/json') return canvasReply(response, { ...question, nextId: randomUUID() }, 201);
              return redirect(response, `${back}/missions/${question.id}`);
            }
            const standalone = project.media === 'game' && fields.standalone === 'yes';
            const id = store.postBrief(projectId, fields, !standalone && fields.revisionId ? fields : undefined, undefined, {camera,referenceSet,recordingEdit,studioWork});
            if (request.headers.accept === 'application/json') {
              const revise = !standalone && fields.revisionId && project.media === 'game' && ['web', 'clip'].includes(fields.source) &&
                editablePrototype(store.revisionWebBuild(projectId, fields.revisionId, { optional: true })?.build);
              const recut = !standalone && fields.revisionId && fields.source === 'preview' && fields.positionMs &&
                Number(fields.positionMs) < store.content.recutDuration(projectId, fields.revisionId);
              return canvasReply(response, { id, nextId: randomUUID(), ...(revise && { revise: true }), ...(recut && { recut: true }) }, 201);
            }
            return redirect(response, `${back}#brief-${id}`);
          }
          if (method !== 'GET') throw new StudioError('Method not allowed.', 405);
          const scope = store.missions.scope(projectId);
          const chatScope = chatAllowed(scope,runner)?scope:null;
          let combine;
          if(inboxId){
            if(!chatScope)throw new StudioError('Check team permissions before combining replies.',409);
            combine=store.crewInbox.combination(projectId,inboxId);
            if(!combine)throw new StudioError('No matching group of replies in this project.',404);
          }
          const working = store.canvasVersions.state(projectId);
          const latest = working?.latest;
          const stepFor = id => releaseStep(`/studio/projects/${projectId}`,
            store.releaseGuide(projectId, id, chatScope?.id), chatScope, true);
          const brief = latest ? undefined : store.latestStandaloneBrief(projectId);
          const original = brief && store.studioIdea(projectId);
          const idea = original?.brief_id === brief?.id ? original : undefined;
          const feed = liveCanvasFeed(projectId, store.conversation(projectId), store.missions.list(projectId, 4), {
            leads: canConveneLeads(scope), roundtable: canConveneLeads(scope, true), scopeId: scope?.id, mode: scope?.mode,
            prototypes: project.media === 'game', filmProject: project.media === 'film', hasRevision: Boolean(latest),
            starter: Boolean(chatScope||!scope&&planningAvailable),
            idea, decisions: canvasTeamDecisions(store, projectId, brief, idea, scope?.id, missionDispatch),
            chat: chatScope && { scopeId: scope.id, mode: scope.mode, compare: canPlanCanvasReply(scope),
              ...(canConveneLeads(scope,true)?{leads:true}:{}) }
          }, brief);
          if (operation === 'feed') {
            const token = request.headers['x-canvas-screening'];
            if (token) {
              const active = activeScreening(token, origin);
              if (active && active.canvasProject === projectId && active.sessionId === session.id &&
                  active.revisionId === request.headers['x-canvas-revision']) {
                active.until = screeningClock() + active.duration;
              } else response.setHeader('X-Canvas-Expired', 'yes');
            }
            const selectedId = request.headers['x-canvas-revision'];
            const crewKey = request.headers['x-canvas-crew'];
            const crewResult = request.headers['x-canvas-result'];
            const crewTest = request.headers['x-canvas-test'];
            const follow = request.headers['x-canvas-followup'];
            const parent = request.headers['x-canvas-recheck'];
            const comparison = request.headers['x-canvas-comparison'];
            if (parent && comparison) throw new StudioError('Choose one conversation on Canvas.');
            const replay = comparison ? store.missions.comparisonReply(projectId, comparison, selectedId ?? '', follow ?? '')
              : follow || parent ? store.missions.replayReply(projectId, parent ?? '', selectedId ?? '', follow ?? '') : null;
            const value = { ...feed, latest, versionKey: working?.key, working: workingPanel(projectId, working, selectedId),
              ...(crewKey && selectedId && { crewUpdate: crewUpdate(back,
                store.missions.revisionCrew.latest(projectId, selectedId, crewKey, crewResult), Boolean(crewResult)) }),
              ...(crewTest && crewResult && { crewDirections: await savedEdits(project, crewTest, false, undefined, crewResult) }),
              ...(replay && { replay: replayDecision(back, replay), directions: await savedEdits(project, replay.id) }),
              releaseStep: stepFor(selectedId) };
            const tag = '"' + createHash('sha256').update(JSON.stringify(value)).digest('hex') + '"';
            response.setHeader('ETag', tag);
            if (request.headers['if-none-match'] === tag) {
              response.writeHead(304);
              return response.end();
            }
            return canvasReply(response, value);
          }
          const noteId = url.searchParams.get('note');
          const questionId = url.searchParams.get('question');
          const findingId = url.searchParams.get('finding');
          let note = noteId && store.canvasNote(projectId, noteId);
          if (noteId !== null && !note) throw new StudioError('This Canvas note is unavailable in this project.', 404);
          if(note){
            note.experiment=store.releaseExperiment(projectId,noteId);
            if(note.source==='preview'&&note.position_ms!==null&&!note.experiment)
              note.canRecut=note.position_ms<store.content.recutDuration(projectId,note.revision_id);
          }
          if (questionId !== null) {
            if (note) throw new StudioError('Choose one Canvas post.');
            note = store.canvasQuestionView(projectId, questionId);
            if (!note) throw new StudioError('This question has no saved view in this project.', 404);
          }
          if (findingId !== null) {
            const item = store.workbench.finding(projectId, findingId);
            if (note || (!item.clip_id && item.frame_ms === null)) throw new StudioError('Choose one finding with saved footage.', 404);
            note = { revision_id: item.revision_id, clip_id: item.clip_id, source: 'preview', position_ms: item.frame_ms,
              body: item.title + '\n' + item.observed };
          }
          let trial = recheck && { ...recheck, recheck: true, canDiscuss: chatScope && canPlanCanvasReply(scope),
            reply: recheck.recent && store.missions.replayReply(projectId, recheck.id, recheck.reference.revisionId, recheck.recent.id),
            mode: scope?.mode, scopeId: scope?.id };
          if (chosenTest) {
            const history = store.missions.crewTests.history(chosenTest, resultId);
            if (history.report) history.directions = await savedEdits(project, tryId, false, undefined, history.report.id);
            const reply = history.report && store.missions.revisionCrew.latest(projectId, chosenTest.reference.revisionId,
              chosenTest.crew.key, history.report.id);
            trial = { ...chosenTest, crewTest: true, history, reply, chat: chatScope && canPlanCanvasReply(scope) && scope, missionDispatch };
          }
          if (comparisonId !== null) {
            const conversation = store.missions.comparisonConversation(projectId, comparisonId, url.searchParams.get('revision'), discussionId);
            if (conversation.outcome) {
              const { paths } = await outcomePaths(store, webBuilds, projectId, conversation.reference.revisionId);
              scene = recordedOutcome(paths, conversation.outcome).to;
            }
            trial = { ...conversation, canDiscuss: chatScope && canPlanCanvasReply(scope), mode: scope?.mode, scopeId: scope?.id };
          }
          if (checkId !== null) {
            const checks = store.missions.teamChecks;
            const check = checks.open(projectId, checkId);
            if (saved !== null || candidate !== null) {
              const retest = saved !== null ? store.teamRetests.saved(projectId, check, saved)
                : store.teamRetests.target(projectId, check, retestInput, await measureRetest(check));
              const current = retest.result === 'passed' && store.workbench.replyChecks(projectId, check.findingId)
                .some(row => row.id === retest.id && row.revision_id === retest.candidate && row.kind === 'manual');
              trial = { ...check, retest, current, original: check.reference, reference: { revisionId: retest.candidate,
                label: retest.label, view: { source: check.reference.view.source, ms: retest.ms } } };
            } else {
              const script = runner.browserQaConfigured && canRunBrowserQa(scope) &&
                store.workbench.reportedBuild(projectId, check.findingId) && checks.script(projectId, check);
              const recent = checks.recent(projectId, check);
              trial = { ...check, ...recent, script, scopeId: scope?.id, changeRoute: changeRoute(check),
                ...store.teamRetests.options(projectId, check, recent.reply), canDiscuss: Boolean(chatScope && canPlanCanvasReply(scope)) };
            }
          }
          const responding = url.searchParams.get('respond');
          const checkIn = responding === null ? undefined : store.completedCheckIn(projectId, responding);
          if (checkIn && (trial || note || url.searchParams.has('revision') || url.searchParams.has('view'))) {
            throw new StudioError('Open one release check-in at a time.', 409);
          }
          const revisionId = cameraFrame || referenceFrame || combine ? undefined :
            checkIn?.revisionId ?? trial?.reference.revisionId ?? note?.revision_id ?? url.searchParams.get('revision') ?? working?.current.id;
          const viewChoice = checkIn?.anchor?.clipId ?? checkIn?.anchor?.source ?? trial?.reference.view.clipId ?? trial?.reference.view.source ?? note?.clip_id ?? note?.source ?? url.searchParams.get('view');
          const variants = [];
          let selected, view, screening, track, flight, rescue, illustrated, cinema, filmPaths, scenes, teaserMoment;
          if (revisionId !== undefined) {
            const { selected: revision, web, preview, clips } = store.canvasSources(projectId, revisionId, viewChoice);
            selected = revision;
            if (web && webBuilds) variants.push({ id: 'web', label: 'Play build' });
            if (preview && reviewMedia) variants.push({ id: 'preview', label: 'Watch preview' });
            if (libraryFiles) for (const clip of clips) variants.push({
              id: clip.version_id, label: `${clip.title} · ${clip.duration.toFixed(1)} s · ${clip.version_id.slice(0, 7)}`, assetId: clip.asset_id
            });
            variants.push({ id: 'revision', label: 'Review notes' });
            view = viewChoice === null ? variants[0] : variants.find(item => item.id === viewChoice);
            if (!view) throw new StudioError('This source is unavailable on this revision.', 404);
            if (view.id === 'web') {
              const { build } = store.revisionWebBuild(projectId, revisionId);
              screening = prepareScreening(revisionId, build, origin, session, projectId);
              if (build.playableFilm && (chatScope || (reviewMedia && !trial))) {
                const { paths, opening } = await savedFilmPaths(build, webBuilds);
                if (reviewMedia && !trial) {
                  scenes = playableScenes(store, projectId, build, paths);
                  teaserMoment = opening;
                }
                if (chatScope) filmPaths = [...paths.values()].map(({ reference }) => ({
                  key: reference.key, label: outcomeLabel(reference), manifest: reference.manifest
                }));
              }
              if (build.cinematic?.cues.length && !trial && reviewMedia) {
                teaserMoment = 'event-' + build.cinematic.cues[0].event;
                if (libraryFiles) scenes = gameScenes(store, projectId, build);
              }
              flight = hasFlightCourse(build);
              rescue = hasRescue(build);
              illustrated = isStoryBuild(build);
              cinema = !trial && project.media === 'game' && libraryFiles && !screening.characters &&
                !build.playableFilm && { events: build.cinematic?.cues.map(cue => cue.event), pairId: build.cinematic?.pair?.id,
                  recut: build.cinematic?.recut, carry:canCarryLevel(store,projectId,build) };
              if (cinema && build.cinematic?.kind === 'custom' && runner.browserQaConfigured && canRunBrowserQa(scope)) {
                const routes = store.browserQaJobs.eventChecks(projectId, build.cinematic.revisionId)
                  .map(report => eventRoute(build, report)).filter(Boolean);
                if (routes.length) cinema.check = { routes, scopeId: scope.id, mode: scope.mode, manifestSha256: webBuildFingerprint(build) };
              }
            }
            if (view.id === 'preview') {
              track = store.revisionPreview(projectId, revisionId).captions;
              if (!trial) {
                scenes = filmScene(store, projectId, revisionId);
                teaserMoment = 'cut';
              }
            }
          }
          const voice = enableDictation(response, true);
          response.setHeader('Content-Security-Policy', `${response.getHeader('Content-Security-Policy')}; frame-src 'self'; media-src 'self'${voice ? ' blob:' : ''}; script-src 'self'; img-src blob:; connect-src 'self'`);
          if (trial?.reply && (trial.recheck || trial.comparisonId)) trial.directions = await savedEdits(project, trial.reply.id, true, scene);
          const libraryScreen = !trial && selected && view.id === 'preview' && store.pinReviews.original(projectId, selected.id);
          if (libraryScreen?.pinned) libraryScreen.clock = store.frameNotes.open(projectId, libraryScreen.pin).clock;
          const crew = !trial && selected && !view.assetId && store.missions.revisionCrew.resolve(projectId, selected.id, view.id);
          const routing = store.missions.consultations.routing(projectId);
          return page(response, liveCanvasPage(project, { feed, selected, cameraFrame, referenceFrame, inboxId, combine, revisions: store.comparisonRevisions(projectId),
            setup:!scope&&planningAvailable&&!checkIn?{assigned:runner.needsRoleModel}:null,
            addLeads:!!(planningAvailable&&chatScope&&!checkIn&&store.missions.planningExpansion(projectId,join(prototypeWorkspace,projectId))),
            clients: clientAssignments(projectId, routing),
            reviewModels:leadModels(projectId,routing,runner),
            crew, libraryScreen, crewReply: crew && store.missions.revisionCrew.latest(projectId, selected.id, crew.key), missionDispatch,
            releaseStep: stepFor(selected?.id),
            checkIn,
            direction: !trial && ['web', 'preview'].includes(view?.id) && store.productionDirection(projectId, selected),
            kept: illustrated && !trial && store.keptTrial(projectId, { kind: 'game', id: selected.id }),
            clueReport: illustrated ? store.missions.clueReport(projectId, selected.id) : undefined,
            writingReport: illustrated ? store.missions.clueReport(projectId, selected.id, null, 'writing') : undefined,
            variants, view, screening, track, flight, rescue, illustrated, cinema, filmPaths, scenes, teaserMoment, note, latest, working, voice, trial }));
        }
        if (method === 'GET' && revisionPackage) {
          const [, projectId, revisionId] = revisionPackage;
          back = `/studio/projects/${projectId}#revision-${revisionId}`;
          const evidence = store.revisionBuildEvidence(projectId, revisionId);
          return await downloadRevisionPackage(response, store, projectId, evidence);
        }
        if (androidApk && (method === 'GET' || method === 'HEAD')) {
          const [, projectId, revisionId] = androidApk;
          back = `/studio/projects/${projectId}#revision-${revisionId}`;
          const evidence = store.revisionBuildEvidence(projectId, revisionId);
          if (evidence?.kind === 'android-apk' && androidApks) return await androidApks.serve(request, response, evidence);
          if (evidence?.platform !== 'android' || !evidence.jobId) throw new StudioError('This revision has no private Android APK.', 404);
          const { output_directory: output } = store.godotJobs.build(projectId, evidence.jobId);
          const file = evidence.artifacts.find(artifact => artifact.path === 'game.apk');
          return await streamApk(request, response, { path: join(output, 'game.apk'), size: file.bytes, digest: file.sha256,
            type: 'application/vnd.android.package-archive', disposition: `attachment; filename="gamebrain-${revisionId}.apk"` });
        }
        if (androidBundle && (method === 'GET' || method === 'HEAD')) {
          const [, projectId, revisionId] = androidBundle;
          back = `/studio/projects/${projectId}#revision-${revisionId}`;
          if (!androidBundles) throw new StudioError('Private Android bundles are unavailable on this host.', 404);
          return await androidBundles.serve(request, response, store.revisionBuildEvidence(projectId, revisionId));
        }
        if (method === 'POST' && path === '/studio/sign-out') {
          sessions.revoke(session.id);
          response.setHeader('Set-Cookie', sessions.clearCookie(origin));
          return redirect(response, '/');
        }
        if (method === 'GET' && path === '/studio/sessions') return page(response, sessionsPage(sessions.list(), session.id));
        const revokeSession = path.match(revokeSessionRoute);
        if (method === 'POST' && revokeSession) {
          const [, id] = revokeSession;
          if (id === session.id) throw new StudioError('Use Sign out for this browser.', 409);
          sessions.revoke(id);
          return redirect(response, '/studio/sessions');
        }
        if (path === '/studio/floor') {
          if (method !== 'GET') throw new StudioError('Open the floor from Studio.',405);
          const params = url.searchParams;
          const view = store.floor(params.get('level'), params.get('room'));
          if (params.has('check')) {
            response.setHeader('Content-Type','application/json');
            return response.end(JSON.stringify({ changed:view.stamp !== params.get('check') }));
          }
          response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy')+
            "; script-src 'self'; connect-src 'self'; media-src 'self'");
          return page(response, floorPage(view, params.get('room'),
            { held:!missionDispatch, video:Boolean(reviewMedia), web:Boolean(webBuilds) }));
        }
        if (method === 'GET' && path === '/studio') {
          const overview=store.studioOverview({ query:url.searchParams.get('q')??'', format:url.searchParams.get('format')??'',
            view:url.searchParams.get('view')??'overview',page:url.searchParams.get('page')??1 });
          const voice=enableDictation(response);
          if (!voice) response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
            `; script-src '${guideHash}' '${specialistHash}' '${directoryHash}'`);
          return page(response,studioHome(overview,departments,missionDispatch,voice,firstVisit,specialistHash,directoryHash));
        }
        const editWorld = path.match(worldStudioRoute);
        if (editWorld) {
          const [,creator,id,reading] = editWorld;
          back = path;
          if (method === 'GET') {
            if (reading) {
              response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; script-src 'self'");
              return page(response,readingPicker(store.worlds.reading(creator,id,
                url.searchParams.get('edition'),url.searchParams.get('chapter'))));
            }
            response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; img-src 'self'");
            return page(response,worldStudio(store.worlds.studio(creator,id)));
          }
          if (method === 'POST') {
            const fields = await formFields(request, reading ? 65536 : 16384);
            const input = Object.fromEntries(fields);
            if (fields.size !== Object.keys(input).length ||
                Boolean(reading) !== ['attach','remove'].includes(input.intent) ||
                (input.intent === 'publish' && fields.size !== (fields.has('allowReading')?4:3)) ||
                (input.intent === 'hide' && fields.size !== 2))
              throw new StudioError('Review the saved version again.');
            if (sessions.find(origin,request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.',401);
            const saved = store.worlds.change(creator,id,input);
            return redirect(response,`/studio/creators/${creator}/worlds/${saved}`);
          }
        }
        const editCreator = path.match(creatorStudioRoute);
        if (editCreator) {
          const [, creatorId] = editCreator;
          back = path;
          if (method === 'GET') return page(response, creatorEditPage(store.creators.get(creatorId), url.searchParams.get('saved') === 'yes'));
          if (method === 'POST') {
            store.creators.save(creatorId, await formData(request));
            return redirect(response, path + '?saved=yes');
          }
        }
        const manageSpotlight = path.match(spotlightStudioRoute);
        if (manageSpotlight) {
          const [, roundId, action] = manageSpotlight;
          back = roundId ? `/studio/spotlight/${roundId}` : '/studio/spotlight';
          if (method === 'GET' && !action) {
            return page(response, roundId ? studioSpotlightPage([], store.spotlight.operatorRound(roundId))
              : studioSpotlightPage(store.spotlight.rounds(true)));
          }
          if (method === 'POST') {
            const fields = await formData(request);
            if (!roundId) return redirect(response, `${back}/${store.spotlight.schedule(fields)}`);
            if (action === 'enter') store.spotlight.enter(roundId, fields);
            else if (action === 'withdraw') store.spotlight.withdraw(roundId, fields.entryId ?? '');
            else if (action === 'certify') store.spotlight.certify(roundId, fields);
            else if (action === 'cancel') store.spotlight.cancel(roundId);
            else throw new StudioError('Page not found.', 404);
            return redirect(response, back);
          }
        }
        const moderation = path.match(moderationRoute);
        if (moderation) {
          back = '/studio/moderation';
          const [, item, id] = moderation;
          if (method === 'GET' && !item) {
            const filters = Object.fromEntries(['pending', 'holds', 'history'].map(key => [key, Number(url.searchParams.get(key) ?? 1)]));
            return page(response, moderationPage(store.moderation.dashboard(filters)));
          }
          if (method === 'POST' && item) {
            const fields = await formData(request);
            if (item === 'reports') store.moderation.decide(id, fields);
            else store.moderation.restore(id, fields);
            return redirect(response, back);
          }
        }
        if (path === '/studio/library' && method === 'GET') {
          const search = (url.searchParams.get('q') ?? '').trim().slice(0, 120);
          const type = url.searchParams.get('kind');
          const kind = Object.hasOwn(assetKinds, type) ? type : '';
          const index = Number(url.searchParams.get('page') ?? 1);
          return page(response, libraryPage(store.library.list({ search, kind, page: index }), {
            search, kind, index, canImport: libraryFiles?.canImport, moves:store.library.moves.shelf(), projects:store.projects()
          }));
        }
        if (path === '/studio/library/assets' && method === 'POST') {
          back = '/studio/library';
          const fields = await formData(request);
          if (!libraryFiles) throw new StudioError('Library import is unavailable on this host.');
          const saved = await libraryFiles.attach(fields.file, snapshot => store.library.save(null, fields, snapshot));
          return redirect(response, `${back}/assets/${saved.assetId}#version-${saved.versionId}`);
        }
        if (assetTarget) {
          const [, assetId, resource, versionId, action] = assetTarget;
          back = `/studio/library/assets/${assetId}`;
          if (method === 'GET' && !resource) {
            response.setHeader('Content-Security-Policy', `${response.getHeader('Content-Security-Policy')}; img-src 'self'; media-src 'self'`);
            return page(response, assetPage(store.library.details(assetId), store.projects(), libraryFiles?.canImport));
          }
          if ((method === 'GET' || method === 'HEAD') && assetMedia && libraryFiles) {
            return await libraryFiles.serve(request, response, store.library.version(assetId, versionId), action === 'preview');
          }
          if (method === 'POST' && resource === 'versions' && !versionId) {
            if (!libraryFiles) throw new StudioError('Library import is unavailable on this host.');
            const fields = await formData(request);
            const saved = await libraryFiles.attach(fields.file, snapshot => store.library.save(assetId, fields, snapshot));
            return redirect(response, `${back}#version-${saved.versionId}`);
          }
          if (method === 'POST' && action === 'pin') {
            const { projectId = '' } = await formData(request);
            store.library.pin(projectId, assetId, versionId);
            return redirect(response, `${back}#version-${versionId}`);
          }
        }
        if (generation) {
          const [, projectId, jobId, action] = generation;
          const project = store.project(projectId);
          const projectUrl = `/studio/projects/${projectId}`;
          back = projectUrl + '/art-direction/generate';
          if (method === 'GET' && !action) {
            const activeLook=store.looks.current(projectId);
            const script=activeLook?"; script-src 'self'":"";
            response.setHeader('Content-Security-Policy', `${response.getHeader('Content-Security-Policy')}; img-src 'self'${script}`);
            const [sorceressReady, googleReady] = libraryFiles ? await Promise.all([runner.sorceressReady?.(), runner.googleImageReady?.()]) : [];
            return page(response, artGenerationPage(project, { sorceress: sorceressReady, google: googleReady },
              store.content.generatedArt(projectId), store.missions.scope(projectId), activeLook));
          }
          if (!libraryFiles) throw new StudioError('Generated image storage is unavailable on this host.', 409);
          if (method === 'POST' && !action) {
            const fields = await formData(request);
            const provider = fields.provider || 'sorceress';
            if (!['sorceress', 'google-image'].includes(provider)) throw new StudioError('Choose an available artwork provider.');
            const google = provider === 'google-image';
            const prepare = google ? runner.draftGoogleImage : runner.draftSorceress;
            if (!prepare) throw new StudioError('This artwork provider is unavailable on this host.', 409);
            const draft = await prepare(fields);
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before saving this draft.', 401);
            const mission = google ? store.missions.draftGoogleImage(projectId, draft) : store.missions.draftSorceressImage(projectId, draft);
            return redirect(response, `${projectUrl}/missions/${mission}`);
          }
          if (action === 'preview' && (method === 'GET' || method === 'HEAD')) {
            return await libraryFiles.serve(request, response, store.content.generatedImage(projectId, jobId).snapshot, true);
          }
          if (action === 'library' && method === 'POST') {
            const image = store.content.generatedImage(projectId, jobId);
            await libraryFiles.verify(image.snapshot);
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before pinning the image.', 401);
            const saved = store.library.saveRender(projectId, image.id, image.snapshot,
              { title: image.title, label: 'Generated artwork', tool: `${image.provider === 'google-image' ? 'Google Gemini' : 'Sorceress'} · ${image.model}` }, image.snapshot);
            return redirect(response, `${projectUrl}/art-direction/${saved.versionId}`);
          }
        }
        if (iconTarget) {
          const [, projectId, asset] = iconTarget;
          const project = store.project(projectId);
          const index = `/studio/projects/${projectId}/art-direction/icons`;
          back = index;
          const missions = store.missions;
          const check = () => {
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) {
              throw new StudioError('Sign in again to use the icon workshop.', 401);
            }
          };
          if (method === 'GET' && !asset) {
            const scope = missions.scope(projectId);
            const picked = url.searchParams.get('mission');
            const discussion = picked && missions.iconDiscussion(projectId, picked);
            response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; img-src 'self'; script-src 'self'; connect-src 'self'");
            return page(response, iconPage(project, { query: url.searchParams, discussion, history: missions.iconMissions(projectId),
              scope: runner.localTextConfigured && canConsultSpecialists(scope) ? scope : null, canSave: Boolean(libraryFiles) }));
          }
          if (method === 'GET' && asset === 'image') {
            const fields = Object.fromEntries(url.searchParams);
            const output = renderIcon(iconDesign(fields), iconSize(fields.size));
            response.setHeader('Content-Type', 'image/png');
            response.setHeader('Content-Length', output.bytes.length);
            if (fields.download) response.setHeader('Content-Disposition', `attachment; filename="${output.file}"`);
            return response.end(output.bytes);
          }
          if (method !== 'POST' || asset) throw new StudioError('Use the icon workshop controls.', 405);
          const fields = await formData(request, 4096);
          check();
          if (fields.intent === 'ask') {
            if (!runner.localTextConfigured) throw new StudioError('Connect local specialist conversations first.', 409);
            const id = missions.draftIconCrew(projectId, fields, (task, input) => runner.validateTask(task, input));
            return redirect(response, `/studio/projects/${projectId}/missions/${id}`);
          }
          const design = iconDesign(fields);
          if (renderIcon(design, 64).pixelHash !== fields.fingerprint) {
            throw new StudioError('Preview this design before exporting or saving it.', 409);
          }
          if (fields.intent === 'kit') {
            if (packingIcons) throw new StudioError('An icon set is being prepared. Try again shortly.', 409);
            packingIcons = true;
            try {
              const output = await iconPack(design, () => {
                if (response.destroyed) throw new StudioError('The icon export was closed.', 409);
                check();
              });
              check();
              response.setHeader('Content-Type', 'application/zip');
              response.setHeader('Content-Disposition', `attachment; filename="${output.file}"`);
              return response.end(output.bytes);
            } finally { packingIcons = false; }
          }
          if (fields.intent !== 'pin' || !libraryFiles) throw new StudioError('Configure Library storage before saving icons.', 409);
          const size = iconSize(fields.size);
          const output = renderIcon(design, size);
          const saved = await libraryFiles.retainIcon(output, snapshot => {
            check();
            return store.library.saveIcon(projectId, { title: symbols[design.symbol] + ' icon',
              label: iconLabel(design) + ' · ' + size + ' px' }, snapshot);
          });
          await libraryFiles.verify(store.library.version(saved.assetId, saved.versionId));
          return redirect(response, `/studio/projects/${projectId}/art-direction/${saved.versionId}`);
        }
        const artTarget = path.match(artDirectionRoute);
        if (artTarget) {
          const [, projectId, versionId, operation] = artTarget;
          const project = store.project(projectId);
          const index = `/studio/projects/${projectId}/art-direction`;
          back = versionId ? `${index}/${versionId}` : index;
          if (method === 'GET' && !operation) {
            const number = Number(url.searchParams.get('page') ?? 1);
            if (!versionId) return page(response, artDirectionPage(project, store.artDirection.list(projectId, number)));
            response.setHeader('Content-Security-Policy', `${response.getHeader('Content-Security-Policy')}; img-src 'self'`);
            return page(response, artReviewPage(project, store.artDirection.details(projectId, versionId, number), {
              canInspect: Boolean(libraryFiles), canDraft: canConsultSpecialists(store.missions.scope(projectId)),
              visionConfigured: runner.canInspectArt, inspections: store.missions.recentArtInspections(projectId, versionId)
            }));
          }
          if (method === 'POST' && versionId) {
            if (!libraryFiles) throw new StudioError('Image storage is unavailable on this host.', 409);
            if (operation === 'replace') {
              const { fields, file } = await artReplacementForm(request);
              const source = store.artDirection.revisionRequest(projectId, versionId, fields.decisionId);
              await libraryFiles.verify(source);
              const saved = await libraryFiles.retainArtReplacement(file, snapshot => {
                if (sessions.find(origin, request.headers.cookie)?.id !== session.id) {
                  throw new StudioError('Sign in again before saving an image replacement.', 401);
                }
                return store.library.saveArtReplacement(projectId, versionId, fields, snapshot);
              });
              await libraryFiles.verify(store.library.version(saved.assetId, saved.versionId));
              return redirect(response, `${index}/${saved.versionId}`);
            }
            const fields = await formData(request);
            const image = store.artDirection.pinnedImage(projectId, versionId);
            const scope = store.missions.scope(projectId);
            const inspect = operation === 'inspect';
            let modelRef;
            if (inspect) {
              if (!canConsultSpecialists(scope) || !runner.canInspectArt) {
                throw new StudioError('Allow Plan for local specialists and configure a local Ollama vision model before drafting an art inspection.', 409);
              }
              modelRef = await runner.artVisionModel().catch(() => null);
              if (!modelRef) throw new StudioError('Check the installed local Ollama vision model.', 409);
              await libraryFiles.readImage(image);
            } else await libraryFiles.verify(image);
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before saving art decisions.', 401);
            if (operation) {
              if (typeof runner.validateTask !== 'function') throw new StudioError('Start Studio with a configured local text model.', 409);
              const validate = (task, input) => runner.validateTask(task, input);
              const missionId = inspect ? store.missions.draftArtInspection(projectId, versionId, { ...fields, modelRef, scopeId: scope.id }, validate)
                : store.missions.draftArtRevision(projectId, versionId, fields, validate);
              return redirect(response, `/studio/projects/${projectId}/missions/${missionId}`);
            }
            const id = store.artDirection.decide(projectId, versionId, fields);
            return redirect(response, `${back}#decision-${id}`);
          }
        }
        const rescueReport = path.match(rescueReportRoute);
        if (rescueReport && webBuilds) {
          const [, projectId, revisionId] = rescueReport;
          const base = `/studio/projects/${projectId}/revisions`;
          const { build, label } = store.revisionWebBuild(projectId, revisionId);
          if (!hasRescue(build)) throw new StudioError('Choose a sea rescue revision.', 404);
          back = `${base}/${revisionId}/play`;
          const configured = Boolean(libraryFiles && environmentScratchRoot);
          const fingerprint = webBuildFingerprint(build);
          const fields = method === 'POST' ? await formData(request) : null;
          if (fields && (fields.fingerprint !== fingerprint || !['preview', 'compare', 'approach', 'save'].includes(fields.operation))) {
            throw new StudioError('Reopen the rescue chart for this revision.', 409);
          }
          const checkSession = () => {
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again to open the chart.', 401);
          };
          await webBuilds.verify(build);
          await checkRescueRuntime(build, webBuilds);
          const inputs = await seaInputs(build, webBuilds);
          const approach = fields?.operation === 'approach';
          const compare = fields?.operation === 'compare' || approach;
          const save = fields?.operation === 'save';
          const edits = fields && !compare ? rescueForm(fields) : inputs.rules;
          const changed = compare || !isDeepStrictEqual(inputs.rules, edits);
          const report = await rehearseRescue(inputs, { trace: !changed && !save });
          if (approach && !report.summary.move) throw new StudioError('No tested move improved this route.', 409);
          const rescue = approach ? moveCrew(inputs.rules, report.summary.move)
            : compare ? { ...inputs.rules, pickupRadius: report.summary.radius } : edits;
          checkSession();
          if (save) {
            if (!configured) throw new StudioError('Connect the Library to save a new rescue.', 409);
            if (!changed) throw new StudioError('Change a raft position or pickup setting first.');
            const nextLabel = required(fields.label, 'Revision label', 80);
            const version = build.provenance.environmentVersion;
            const selection = store.library.pinnedEnvironment(projectId, version);
            const revision = await rebuildRescue({ build, revisionId, inputs, summary: report.summary, rescue,
              webBuilds, selection, libraryFiles, scratchRoot: environmentScratchRoot }, candidate => {
              checkSession();
              const current = store.library.pinnedEnvironment(projectId, version);
              if (current.profile.sha256 !== selection.profile.sha256 || current.kit.sha256 !== selection.kit.sha256) {
                throw new StudioError('The pinned environment changed during the rebuild.', 409);
              }
              return store.addRevision(projectId, { label: nextLabel, destination: 'browser',
                notes: `Sea rescue revised from ${revisionId} · ${rescue.rafts.length} crews · ${rescue.pickupRadius} m radius · ${rescue.pickupSpeed} m/s · ${rescue.alongsideSeconds} s alongside.` }, null, null, candidate);
            });
            return redirect(response, `${base}/${revision}/rescue`);
          }
          const current = changed ? await rehearseRescue({ ...inputs, rules: rescue }, { trace: true, suggest: false }) : report;
          checkSession();
          const offline = method === 'GET' && url.searchParams.get('format') === 'html';
          if (offline) response.setHeader('Content-Disposition', `attachment; filename="gamebrain-rescue-${revisionId}.html"`);
          else response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; script-src 'self'");
          return page(response, rescueReportPage({ ...current, path, fingerprint, label, configured,
            preview: changed, draftLabel: fields?.label, previous: changed ? report.summary : build.rescueParent?.summary,
            parent: !changed && build.rescueParent, offline: offline && { stylesheet, script: environmentScripts.get('/environment/rescue-chart.js') } }));
        }
        const flightReport = path.match(flightReportRoute);
        if (flightReport && webBuilds) {
          const [, projectId, revisionId] = flightReport;
          const base = `/studio/projects/${projectId}/revisions`;
          back = `${base}/${revisionId}/play`;
          const { build } = store.revisionWebBuild(projectId, revisionId);
          if (!hasFlightCourse(build)) throw new StudioError('Choose a saved flight game.', 404);
          const configured = Boolean(libraryFiles && environmentScratchRoot);
          const fingerprint = webBuildFingerprint(build);
          if (method === 'GET') {
            await webBuilds.verify(build);
            await checkFlightRuntime(build, webBuilds);
            const inputs = await flightInputs(build, webBuilds, { map: true });
            const report = await rehearseFlight(inputs, { trace: true });
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again to read the test.', 401);
            const offline = url.searchParams.get('format') === 'html';
            if (offline) response.setHeader('Content-Disposition', `attachment; filename="gamebrain-flight-report-${revisionId}.html"`);
            else response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; script-src 'self'; img-src data:");
            return page(response, flightReportPage({ ...report, course: inputs.course, chart: inputs.chart, fingerprint, path,
              parent: build.flightParent, configured, offline: offline && { stylesheet, script: environmentScripts.get('/environment/flight-replay.js') } }));
          }
          if (!configured) throw new StudioError('Connect the Library to rebuild a flight game.', 409);
          const fields = await formData(request);
          const label = required(fields.label, 'Revision label', 80);
          if (fields.fingerprint !== fingerprint) throw new StudioError('Open the current test before rebuilding.', 409);
          if (!Object.hasOwn(flightPaces, fields.pace)) throw new StudioError('Choose a time allowance.');
          const version = build.provenance.environmentVersion;
          const selection = store.library.pinnedEnvironment(projectId, version);
          const revision = await retimeFlight({ build, revisionId, pace: fields.pace, webBuilds, selection, libraryFiles,
            scratchRoot: environmentScratchRoot }, candidate => {
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before saving the game.', 401);
            const current = store.library.pinnedEnvironment(projectId, version);
            if (current.profile.sha256 !== selection.profile.sha256 || current.kit.sha256 !== selection.kit.sha256) {
              throw new StudioError('The pinned environment changed during the rebuild.', 409);
            }
            return store.addRevision(projectId, { label, destination: 'browser',
              notes: `Flight time trial rebuilt from revision ${revisionId} · ${flightPaces[fields.pace]} time allowance.` }, null, null, candidate);
          });
          return redirect(response, `${base}/${revision}/flight`);
        }
        if (method === 'POST' && studioPlay && !studioPlay[3] && ['desktop', 'android', 'web'].includes(url.searchParams.get('direct')) && webBuilds) {
          const [, projectId, revisionId] = studioPlay;
          back = path;
          const fields = await formData(request);
          const scope = store.missions.scope(projectId);
          const mobile = url.searchParams.get('direct') === 'android';
          const web = url.searchParams.get('direct') === 'web';
          const target = web ? 'web' : mobile ? 'android' : runner.godotDesktopPlatform;
          if (!target || fields.platform !== target || !canRunGodotPackagedCheck(scope) || fields.scopeId !== scope.id ||
              (web ? !runner.freezePlayerWeb || !runner.browserQaConfigured || !canRunBrowserQa(scope) :
                mobile ? !runner.freezePlayerAndroid : !runner.freezePlayerGame ||
                runner.desktopStartupPlatform !== target || !canRunDesktopStartup(scope))) {
            throw new StudioError(web ? 'Enable Build and Test for the local Godot and browser playtest workers.' :
              mobile ? 'Configure local Godot Build and Test with a dedicated Android emulator.'
              : 'Reopen the player with local Godot Build and desktop Test enabled.', 409);
          }
          const source = { projectId, revisionId, manifest: fields.manifest };
          const controller = new AbortController();
          const cancel = () => controller.abort();
          response.once('close', cancel);
          let plan;
          try {
            const freeze = web ? runner.freezePlayerWeb : mobile ? runner.freezePlayerAndroid : runner.freezePlayerGame;
            plan = await freeze({ ...source, signal: controller.signal });
          } finally { response.off('close', cancel); }
          if (controller.signal.aborted || response.destroyed) return;
          if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again to build this game.', 401);
          const id = store.missions.draftPlayerBuild(projectId, revisionId, fields, plan);
          return redirect(response, `/studio/projects/${projectId}/missions/${id}`);
        }
        if (method === 'POST' && studioPlay && !studioPlay[3] && url.searchParams.get('direct') === 'sequence' && webBuilds) {
          const [, projectId, revisionId] = studioPlay;
          back = path;
          if (typeof runner.validateTask !== 'function') throw new StudioError('Configure local text specialists for the camera crew.', 409);
          const { build } = store.revisionWebBuild(projectId, revisionId);
          const fields = await formData(request);
          const scene = await cameraScene(build, webBuilds, fields.manifest);
          if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again to direct the crew.', 401);
          const id = store.missions.draftCameraCrew(projectId, revisionId, fields, scene, (task, input) => runner.validateTask(task, input));
          return redirect(response, `/studio/projects/${projectId}/missions/${id}`);
        }
        if (method === 'POST' && studioPlay?.[3] === 'export' && url.searchParams.get('format') === 'blender' && webBuilds) {
          const [, projectId, revisionId] = studioPlay;
          back = `/studio/projects/${projectId}/revisions/${revisionId}/play`;
          if (!blenderSequence) throw new StudioError('Configure native Blender on the Studio host first.', 409);
          const { build } = store.revisionWebBuild(projectId, revisionId);
          const p = build.provenance;
          if (p?.cameraSequence !== 1) throw new StudioError('Choose a current environment revision.', 409);
          const fields = await formData(request);
          const selection = store.library.pinnedEnvironment(projectId, p.environmentVersion);
          const check = () => {
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again to save the sequence.', 401);
            const current = store.library.pinnedEnvironment(projectId, p.environmentVersion);
            if (current.profile.sha256 !== p.profileSha256 || current.kit.id !== p.kitVersion || current.kit.sha256 !== p.kitSha256) {
              throw new StudioError('Restore the pinned environment kit for this revision.', 409);
            }
          };
          const saved = await blenderSequence({ build, webBuilds, fields, selection, check,
            reuse: fingerprint => store.library.cameraSequenceVersion(projectId, revisionId, fingerprint),
            save: (spec, snapshot) => store.library.pinCameraSequence(projectId, revisionId,
              { ...spec, credit: p.credit, rights: p.rights }, snapshot) });
          return redirect(response, `/studio/projects/${projectId}/content/shots?sequence=${saved.versionId}`);
        }
        if (method === 'POST' && studioPlay?.[3] === 'export' && url.searchParams.get('format') === 'camera' && webBuilds) {
          const [, projectId, revisionId] = studioPlay;
          back = `/studio/projects/${projectId}/revisions/${revisionId}/play`;
          const { build } = store.revisionWebBuild(projectId, revisionId);
          const plan = await cameraExport(build, webBuilds, await formData(request));
          if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before exporting.', 401);
          const filename = plan.shots ? `gamebrain-sequence-${revisionId}.json` : `gamebrain-camera-${revisionId}.gltf`;
          response.setHeader('Content-Type', plan.shots ? 'application/json' : 'model/gltf+json');
          response.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
          return response.end(JSON.stringify(plan));
        }
        if (studioPlay?.[3] === 'export' && url.searchParams.get('format') === 'film-pack') {
          const [,projectId,revisionId]=studioPlay;
          back=`/studio/projects/${projectId}/revisions/${revisionId}/cinematics`;
          if(method!=='POST')throw new StudioError('Download from the saved film events.',405);
          if(!webBuilds)throw new StudioError('Configure a web build folder for this Studio.',409);
          await formData(request,128,[]);
          return await downloadFilms(response,store,projectId,revisionId,webBuilds,()=>{
            if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again before exporting.',401);
          });
        }
        if (studioPlay?.[3] === 'export' && ['godot-film','godot-scenes','unity-scenes','unreal-scenes'].includes(url.searchParams.get('format'))) {
          const [, projectId, revisionId] = studioPlay;
          back = `/studio/projects/${projectId}/revisions/${revisionId}/cinematics`;
          if (method !== 'POST') throw new StudioError('Download from a saved game and film.', 405);
          if (!nativeFilmExport || !webBuilds || !libraryFiles) throw new StudioError('Configure the Studio Library and render folder to export this project.', 409);
          await formData(request, 128, []);
          return await nativeFilmExport(response,projectId,revisionId,url.searchParams.get('format'),()=>{
            if (sessions.find(origin,request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before exporting.',401);
          });
        }
        if (method === 'GET' && studioPlay && webBuilds) {
          const [, projectId, revisionId, operation] = studioPlay;
          back = `/studio/projects/${projectId}#revision-${revisionId}`;
          const { label, build } = store.revisionWebBuild(projectId, revisionId);
          const flightProjects = hasFlightCourse(build) && Boolean(libraryFiles && environmentScratchRoot);
          const launchProject = hasSeaLaunch(build) && Boolean(libraryFiles && environmentScratchRoot);
          const format = url.searchParams.get('format');
          if(operation==='export'&&format==='html'&&(build.playableFilm||build.cinematic?.kind==='level')){
            const check=()=>{
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)
                throw new StudioError('Sign in again before downloading the movie.',401);
            };
            if(build.playableFilm)return await downloadMovie(response,build,webBuilds,check);
            return await downloadLevelMovie(response,store,projectId,build,webBuilds,check);
          }
          if (operation === 'export' && ['story-json', 'godot-story'].includes(format)) {
            const project = await storyProject(webBuilds, build, format === 'godot-story');
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again to export the game.', 401);
            return await downloadStoryProject(response, revisionId, project);
          }
          if (operation === 'export' && format === 'camera-player') {
            const { sequence } = store.missions.cameraSequence(projectId, revisionId, url.searchParams.get('sequence'));
            return await downloadWebBuild(response, build, webBuilds, 'html', sequence);
          }
          if (operation === 'export' && flightExports.has(format)) {
            const launch = hasSeaLaunch(build) && (format === 'godot' || hasRescue(build));
            if (!launch && !hasFlightCourse(build)) throw new StudioError('Choose a Three.js flight course or rescue revision.', 404);
            if (!flightProjects && !launchProject) throw new StudioError('Configure the Library to export this project.', 409);
            const stage = launch && format === 'godot' ? stageGodotLaunch : flightExports.get(format);
            const target = downloadTarget(format, url.searchParams);
            const timeline = build.provenance.environmentVersion;
            const selection = store.library.pinnedEnvironment(projectId, timeline);
            return await stage({ build, webBuilds, selection, libraryFiles, ...target, scratchRoot: environmentScratchRoot }, async file => {
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) {
                throw new StudioError('Sign in again before downloading the project.', 401);
              }
              const current = store.library.pinnedEnvironment(projectId, timeline);
              if (current.profile.sha256 !== selection.profile.sha256 || current.kit.sha256 !== selection.kit.sha256) {
                throw new StudioError('The pinned environment changed while assembling the project.', 409);
              }
              response.setHeader('Content-Type', 'application/zip');
              response.setHeader('Content-Disposition', `attachment; filename="gamebrain-${launch ? 'launch' : 'flight'}-${format}-${revisionId}.zip"`);
              await pipeline(createReadStream(file), response);
            });
          }
          if (operation === 'export') return await downloadWebBuild(response, build, webBuilds, url.searchParams.get('format'));
          const sequenceId = url.searchParams.get('sequence');
          const crew = build.provenance?.cameraSequence === 1 && {
            blender: Boolean(blenderSequence), scenes: store.library.cameraSequences(projectId, revisionId),
            path, scope: store.missions.scope(projectId), configured: Boolean(runner.localTextConfigured),
            proposal: sequenceId && store.missions.cameraSequence(projectId, revisionId, sequenceId)
          };
          if (sequenceId) {
            if (!crew) throw new StudioError('Camera sequence not found for this revision.', 404);
            await webBuilds.verify(build);
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again to preview the sequence.', 401);
          }
          const desk = build.playableFilm?.studioSource && store.storyMovies.desk(projectId, revisionId);
          const plan = build.playableFilm && (store.playableFilms.origin(projectId, revisionId) ||
            (desk && { desk, title: build.playableFilm.title }));
          if (plan) {
            plan.paths = await filmPractice(build, webBuilds);
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again to play the film.', 401);
          }
          const screening = prepareScreening(revisionId, build, origin, session);
          const scope = store.missions.scope(projectId);
          const savedGame = savedGameSource(store, projectId, revisionId, build);
          const desktopGame = (savedGame || flightProjects || launchProject || isStoryBuild(build)) && {
            path, film: savedGame?.film, previous: store.missions.playerDesktop(projectId, revisionId),
            platform: runner.freezePlayerGame && runner.desktopStartupPlatform === runner.godotDesktopPlatform && runner.godotDesktopPlatform,
            scope: canRunGodotPackagedCheck(scope) && canRunDesktopStartup(scope) && scope,
            web: savedGame && { previous: store.missions.playerWeb(projectId, revisionId),
              configured: Boolean(runner.freezePlayerWeb && runner.browserQaConfigured),
              scope: canRunGodotPackagedCheck(scope) && canRunBrowserQa(scope) && scope },
            android: !savedGame && { previous: store.missions.playerAndroid(projectId, revisionId), configured: Boolean(runner.freezePlayerAndroid),
              scope: canRunGodotPackagedCheck(scope) && scope }
          };
          return player(response, { title: build.playableFilm?.title ?? store.project(projectId).title, label, ...screening,
            playReview: reviewKind(store,projectId,revisionId,build) && '/studio/projects/'+projectId+'/revisions/'+revisionId+'/play-copy',
            webOrigin: build.provenance?.tool === 'godot' && store.missions.playerWebOrigin(projectId, revisionId),
            back, backLabel: 'Revision review', build, download: path + '/export', flightProjects, launchProject, storyProjects: isStoryBuild(build), crew, desktopGame,
            flightReport: hasFlightCourse(build) && `/studio/projects/${projectId}/revisions/${revisionId}/flight`, playableFilm: Boolean(build.playableFilm),
            rescueReport: hasRescue(build) && `/studio/projects/${projectId}/revisions/${revisionId}/rescue`,
            capture: { projectId, revisionId, plan, outcome: build.playableFilm && url.searchParams.has('outcome') &&
              filmNote(store, projectId, url.searchParams.get('outcome')) },
            gameplay: gameplay && `/studio/projects/${projectId}/revisions/${revisionId}/gameplay` });
        }
        const editionDeskMatch = path.match(readingDeskRoute);
        if (editionDeskMatch) {
          back = path;
          const check = () => {
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
          };
          return await serveReadingDesk(editionDeskMatch[1], editionDeskMatch[2], { store, session, firstPlays, webBuilds, request, response,
            query: url.searchParams, check, formData, canvasReply, redirect, page });
        }
        const choiceDesk = path.match(choiceGuestRoute);
        if (choiceDesk) {
          const [, projectId, revisionId] = choiceDesk;
          const subject = choiceSubject(revisionId);
          const comparison = url.searchParams.has('comparison') && store.comparisons.get(projectId, url.searchParams.get('comparison'));
          if (comparison && ![comparison.baseline_id, comparison.candidate_id].includes(revisionId)) {
            throw new StudioError('Reopen the invitation from the correct comparison.', 409);
          }
          back = path + (comparison ? '?comparison=' + comparison.id : '');
          if (method === 'GET' && url.searchParams.has('status')) {
            const current = firstPlays.current(session, subject);
            return canvasReply(response, { id: current?.id, waiting: Boolean(current?.invite) });
          }
          if (method === 'POST') {
            const fields = await formData(request);
            const checkHost = () => {
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
            };
            checkHost();
            if (fields.close) {
              if (firstPlays.current(session, subject)?.projectId !== projectId) throw new StudioError('Reopen this screening.', 409);
              firstPlays.cancel(session, subject, fields.close);
            } else if (fields.intent === 'invite') {
              const { build, paths } = await outcomePaths(store, webBuilds, projectId, revisionId);
              await webBuilds.verify(build);
              checkHost();
              if (store.npcCards.revision(revisionId)) throw new StudioError('Choose a film without live character bindings.', 409);
              firstPlays.inviteChoice(session, projectId, revisionId, build, paths);
            } else throw new StudioError('Use the invitation controls.');
            return redirect(response, back);
          }
          if (method !== 'GET') throw new StudioError('Open the screening or manage its link.', 405);
          const original = await outcomePaths(store, webBuilds, projectId, revisionId);
          response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') +
            "; script-src 'self'; connect-src 'self'");
          return page(response, firstChoiceDesk(store.project(projectId), original,
            firstPlays.current(session, subject), store.choiceResponses.list(projectId, revisionId), comparison));
        }
        const filmReview = path.match(filmOutcomeRoute);
        if (filmReview) {
          if (!['GET', 'POST'].includes(method)) throw new StudioError('Open a film or save a review.', 405);
          const [, projectId, revisionId, movie] = filmReview;
          const base = '/studio/projects/' + projectId;
          back = base + '/revisions/' + revisionId + '/play';
          const query = url.searchParams;
          if (movie) {
            if (method !== 'POST') throw new StudioError('Choose one ending to download.', 405);
            if (query.size) throw new StudioError('Use the controls beside the clips.');
            const fields = await formData(request, 1024, ['route', 'manifest', 'hold', 'format']);
            return await downloadEnding(projectId, revisionId, fields, {
              response, store, webBuilds, filmPrinter, check: () => {
                if (sessions.find(origin, request.headers.cookie)?.id !== session.id)
                  throw new StudioError('Sign in again before downloading the film.', 401);
              }
            });
          }
          const note = query.has('note') && filmNote(store, projectId, query.get('note'), revisionId);
          const original = await outcomePaths(store, webBuilds, projectId, revisionId);
          const fromViewer = query.has('response');
          if (fromViewer && (query.size !== 1 || !query.get('response'))) throw new StudioError('Open one viewer response.', 409);
          const viewer = fromViewer ? store.choiceResponses.read(projectId, revisionId, query.get('response')) :
            note && store.choiceResponses.forNote(projectId, revisionId, note.brief_id);
          if (fromViewer && !viewer.outcome) throw new StudioError('This viewer shared no path.', 409);
          if (fromViewer && viewer.brief_id && method === 'GET') return redirect(response, path + '?note=' + viewer.brief_id);
          const saved = note ? recordedOutcome(original.paths, note.filmOutcome) :
            viewer && recordedOutcome(original.paths, viewer.outcome);
          if (note && query.has('route')) throw new StudioError('Open one saved note or choose a path.');
          const selected = saved || (query.has('route') ? original.paths.get(query.get('route')) : original.paths.values().next().value);
          if (!selected) throw new StudioError('Choose a path in this film.', 404);
          const current = note ? path + '?note=' + note.brief_id : path;
          back = current;
          const candidateId = query.get('candidate');
          if (query.has('candidate') && (!note || !candidateId || candidateId === revisionId)) {
            throw new StudioError('Choose a different playable revision for the saved note.');
          }
          const candidate = candidateId && await outcomePaths(store, webBuilds, projectId, candidateId);
          if (method === 'POST') {
            const fields = await formData(request);
            if (!note && fields.intent === 'note') {
              const { reference } = selectedOutcome(original.paths, fields.route, fields.manifest);
              const brief = outcomeBrief(reference, fields.observation);
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
              const id = store.postBrief(projectId, { id: fields.requestId, brief }, { revisionId, source: 'web' }, reference,
                { choiceResponse: viewer?.id });
              return redirect(response, path + '?note=' + id);
            }
            if (note && fields.intent === 'ask' && Object.hasOwn(outcomeTeams, fields.team)) {
              const team = outcomeTeams[fields.team];
              const { question, cueDelay } = outcomeQuestion(fields.team, note.filmOutcome, fields.delay);
              const { id } = await askCanvas(runner, store, projectId, {
                scopeId: fields.scopeId, delegate: 'interactive', teamPlan: fields.teamPlan,
                focus: 'Compare two ways to address the creator’s note. Give each option one planning task. ' + question,
                ...Object.fromEntries(team.roles.map(role => ['role-' + role, 'yes']))
              }, { kind: 'brief', postId: note.brief_id, requestId: fields.requestId, question, outcomeReview: true, cueDelay });
              return redirect(response, base + '/missions/' + id);
            }
            if (note && fields.intent === 'hold' && query.size === 1) {
              const trial = holdRequest(note, fields);
              if (store.npcCards.revision(revisionId)) throw new StudioError('Choose a film without live character bindings.', 409);
              const checkHost = () => {
                if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
              };
              checkHost();
              if (!store.comparisons.hasHold(projectId, note, trial)) {
                await assembleHold(original, webBuilds, note.filmOutcome, trial.seconds, (copy, target) => {
                  checkHost();
                  return store.comparisons.saveHold(projectId, note, trial, copy, target);
                });
              }
              return redirect(response, base + '/comparisons/' + trial.id);
            }
            if (note && fields.intent === 'replace' && query.size === 1) {
              if (!reviewMedia || !fields.renderId || Object.keys(fields).some(key => !['intent', 'renderId'].includes(key))) {
                throw new StudioError('Choose one finished render from the outcome copy.', 409);
              }
              const cut = store.content.screeningCopy(projectId, note.brief_id);
              if (!cut) throw new StudioError('Copy this outcome before replacing its scene.', 409);
              const replacement = store.content.cutRender(projectId, cut, fields.renderId);
              let next = store.outcomeRevision(projectId, replacement.id);
              if (!next) {
                const edit = await outcomeEdit(original.build, webBuilds, note.filmOutcome, replacement,
                  id => store.content.render(projectId, id));
                next = await assemblePlayableFilm(edit, { webBuilds, reviewMedia }, build =>
                  store.saveOutcomeRevision(projectId, replacement.id, build));
              }
              return redirect(response, current + '&candidate=' + next);
            }
            if (candidate && fields.intent === 'compare') {
              const target = selectedOutcome(candidate.paths, fields.route, fields.manifest);
              const id = store.comparisons.create(projectId, { id: fields.requestId, baseline: revisionId,
                candidate: candidateId, criterion: fields.criterion, experimentNoteId: fields.experimentNoteId },
                { noteId: note.brief_id, candidate: target.reference });
              return redirect(response, base + '/comparisons/' + id);
            }
            throw new StudioError('Choose a valid action for this film note.');
          }
          const scope = store.missions.scope(projectId);
          const { src } = prepareScreening(revisionId, original.build, origin, session);
          response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; media-src 'self'");
          return page(response, filmOutcomePage(store.project(projectId), {
            original, selected, src, note, viewer, candidate, scope, configured: runner.localTextConfigured && typeof runner.validateTask === 'function',
            makeMovie: storyPrint(original.build) && (filmPrinter?.ending ? 'ready' : 'offline'),
            experiment: note && store.releaseExperiment(projectId, note.brief_id),
            copyId: note && store.content.screeningCopy(projectId, note.brief_id),
            desk: note && original.build.playableFilm.studioSource && store.storyMovies.desk(projectId, revisionId),
            sourceCut: store.content.outcomeCut(projectId, selected.to, original.build.playableFilm.sourceRenders),
            recent: store.filmOutcomeNotes(projectId, revisionId),
            pairs: note && store.comparisons.forFilmNote(projectId, note.brief_id),
            discussions: note && store.missions.filmDiscussions(projectId, note.brief_id, Boolean(viewer)),
            alternatives: note && store.browserQaRevisions(projectId, null, true).filter(item => item.id !== revisionId)
          }));
        }
        const rehearsal = path.match(rehearsalRoute);
        if (rehearsal) {
          const [, projectId, revisionId, stream] = rehearsal;
          const base = '/studio/projects/' + projectId;
          back = base + '#revision-' + revisionId;
          if (method !== 'GET') throw new StudioError('Open the private rehearsal to review this release.', 405);
          const kitId = url.searchParams.get('kit');
          const comparisonId = url.searchParams.get('comparison') ?? undefined;
          if (url.searchParams.size !== Number(kitId !== null) + Number(comparisonId !== undefined) ||
              (stream && (!kitId || comparisonId !== undefined))) {
            throw new StudioError('Choose one saved kit for the rehearsal.', 400);
          }
          const selected = () => rehearsalSource(store, projectId, revisionId, kitId);
          const team = () => {
            const scope = store.missions.scope(projectId);
            const step = store.missions.rehearsalGuide(projectId, revisionId, scope?.id, kitId ?? undefined, comparisonId);
            return { step, scope: runner.localTextConfigured && canConsultSpecialists(scope) && scope,
              discussion: step.missionId && store.missions.details(projectId, step.missionId) };
          };
          if (comparisonId !== undefined && !stream && request.headers.accept === 'application/json') {
            // Follow the discussion without loading media or issuing another player.
            selected();
            const current = team();
            return canvasReply(response, { key: current.step.key, scope: current.scope?.id ?? '',
              html: rehearsalDiscussion(base, current) });
          }
          const source = selected();
          const { clip, listing, draft } = source;
          if (clip && !libraryFiles) throw new StudioError('Restore the Library to preview the approved clip.', 409);
          if (stream) return await libraryFiles.serve(request, response, clip, true);
          const { build, video, moments } = await rehearsalMedia({ store, webBuilds, libraryFiles, reviewMedia }, projectId, source);
          // Recheck holds, asset approvals, listing edits and release changes
          // after reading the files, before minting a private player session.
          const current = selected();
          if (current.listing.reviewKey !== listing.reviewKey || current.draft?.id !== draft?.id) {
            throw new StudioError('The listing changed. Reopen the rehearsal.', 409);
          }
          const meeting = team();
          const src = build && webBuilds && !store.npcCards.revision(revisionId)
            ? prepareScreening(revisionId, build, origin, session).src : null;
          response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') +
            "; script-src 'self'; img-src 'self'; media-src 'self'; frame-src 'self'" + (comparisonId ? "; connect-src 'self'" : ''));
          return page(response, releaseRehearsalPage({ ...current, projectId, ...meeting, moments, src, video,
            discussions: kitId && store.teaserKits.discussions(projectId, kitId) }));
        }
        const momentTarget = path.match(sceneTeaserRoute);
        if (momentTarget) {
          const [, projectId, revisionId, key, stream, renderId, operation, a, b] = momentTarget;
          const base = '/studio/projects/' + projectId;
          const film = key === 'cut';
          if (!reviewMedia || (!film && !webBuilds)) throw new StudioError('Enable Studio media storage.', 409);
          const saved = film ? store.revisionPreview(projectId, revisionId) : store.revisionWebBuild(projectId, revisionId);
          const moments = film ? new Map([['cut', filmMoment(saved.media)]]) : await buildMoments(saved.build, webBuilds);
          const source = moments.get(key);
          if (!source) throw new StudioError('Choose a scene saved in this revision.', 404);
          back = momentPath(base, revisionId, key);
          if (stream) {
            if (method !== 'GET') throw new StudioError('Open the scene from the teaser room.', 405);
            return film ? await reviewMedia.serve(request, response, saved.media)
              : await webBuilds.serve(request, response, saved.build, source.file.path, origin, back + '/');
          }
          const token = sceneToken(revisionId, source);
          const matches = render => render.playableTeaser?.revisionId === revisionId &&
            sceneToken(revisionId, render.playableTeaser.source) === token;
          if (renderId) {
            const render = store.content.render(projectId, renderId);
            if (!matches(render)) throw new StudioError('Choose a teaser from this exact scene and revision.', 409);
            const pin = () => {
              if (!libraryFiles) throw new StudioError('Library storage is unavailable on this host.', 409);
              return pinRender(projectId, renderId, render.preview, {
                title: render.title, label: render.width + ' × ' + render.height + ' scene teaser', tool: 'GameBrain scene teaser · FFmpeg'
              }, 'scene-teaser.mp4', asset => ({
                ...asset, draftId: store.marketing.linkPinnedMedia(projectId, { revisionId, versionId: asset.versionId })
              }));
            };
            if (operation === 'kit') {
              const room = back;
              back = path;
              const savedId = url.searchParams.get('saved');
              if (method === 'GET' && url.searchParams.has('download')) {
                return await downloadTeaserKit(response, store, projectId, revisionId, renderId, savedId, origin, libraryFiles);
              }
              const info = store.teaserKits.desk(projectId, revisionId, renderId);
              if (method === 'GET') {
                response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; media-src 'self'");
                const kit = savedId === null ? null : store.teaserKits.saved(projectId, revisionId, renderId, savedId);
                const sourceId = render.playableTeaser.reviewId;
                const scope = kit && store.missions.scope(projectId);
                const step = kit?.available && store.releaseGuide(projectId, revisionId, scope?.id, kit.id);
                return page(response, teaserKitPage({ base, room, path, info, kit, revision: saved.label, project: store.project(projectId),
                  step, scope: runner.localTextConfigured && canConsultSpecialists(scope) && scope,
                  discussion: step?.missionId && store.missions.details(projectId, step.missionId),
                  discussions: kit && store.teaserKits.discussions(projectId, kit.id),
                  history: store.teaserKits.list(projectId, revisionId, renderId), review: sourceId && store.missions.details(projectId, sourceId) }));
              }
              if (method !== 'POST' || savedId !== null) throw new StudioError('Open the clip to prepare another kit.', 409);
              const fields = await formData(request);
              const id = await prepareTeaserKit(store, info, fields, pin, libraryFiles);
              return redirect(response, id ? path + '?saved=' + id : path);
            }
            if (method !== 'POST') throw new StudioError('Choose an action on the rendered teaser.', 405);
            back += '#teaser-' + renderId;
            if (operation === 'press') {
              const pinned = await pin();
              return redirect(response, base + '/marketing?revision=' + revisionId + '#media-' + pinned.draftId);
            }
            const fields = await formData(request);
            if (fields.revisionId !== revisionId || fields.teaserId !== renderId) throw new StudioError('Reopen this teaser.', 409);
            if (operation === 'brief') {
              const { version, audience, positioning, goal } = fields;
              store.marketing.saveBrief(projectId, { version, audience, positioning, goal });
              return redirect(response, back);
            }
            await reviewMedia.verify(render.preview);
            const id = await launchTeamMission(projectId, fields, { id: renderId, moment: key });
            return redirect(response, `${base}/missions/${id}`);
          }
          const room = back;
          const responses = store.teaserResponses;
          const pair = (left, right) => responses.pair(projectId, revisionId, token, left, right);
          const reviewed = url.searchParams.get('review');
          let review, proposal;
          if (reviewed !== null && (method === 'GET' || !a)) {
            review = store.missions.details(projectId, reviewed);
            const selected = review.teaserReview;
            if (!selected || selected.revisionId !== revisionId || selected.moment !== key ||
                (a && (selected.a !== a || selected.b !== b))) {
              throw new StudioError('Choose a review for this pair of teasers.', 409);
            }
            const renders = pair(selected.a, selected.b);
            const { snapshot } = selected;
            const edit = review.complete && teaserOptions(snapshot)[review.tasks[0].teaser_edit];
            if (edit?.endMs) {
              const original = renders[snapshot.startingCut];
              proposal = { ...original.playableTeaser, ...edit, format: original.format, title: 'Timing test · ' + snapshot.startingCut.toUpperCase(),
                reviewId: review.id, returnPath: room + '/compare/' + selected.a + '/' + selected.b + '?review=' + review.id };
            } else if (!a) throw new StudioError('This review has no proposed trim.', 409);
          }
          if (a) {
            const renders = pair(a, b);
            back = path;
            if (method === 'POST') {
              const fields = await formData(request);
              const checkHost = () => {
                if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
              };
              checkHost();
              if (fields.intent === 'ask') {
                if (!runner.localTextConfigured) throw new StudioError('Configure a local text model first.', 409);
                const snapshot = responses.snapshot(renders, fields);
                const id = store.missions.draftTeaserReview(projectId, renders, snapshot, fields, (task, input) => runner.validateTask(task, input));
                return redirect(response, base + '/missions/' + id);
              }
              if (!['a', 'b'].includes(fields.slot)) throw new StudioError('Choose a clip for the screening.');
              const render = renders[fields.slot];
              if (fields.close) firstPlays.cancel(session, teaserSubject(render.id), fields.close);
              else if (fields.intent === 'invite') {
                await reviewMedia.verify(render.preview);
                checkHost();
                firstPlays.inviteTeaser(session, projectId, revisionId, render);
              } else throw new StudioError('Choose a screening action.');
              return redirect(response, path);
            }
            if (method !== 'GET') throw new StudioError('Open the comparison.', 405);
            const current = id => firstPlays.current(session, teaserSubject(id));
            if (url.searchParams.has('status')) {
              const item = current(url.searchParams.get('status') === 'a' ? a : b);
              return canvasReply(response, { id: item?.id, waiting: Boolean(item?.invite) });
            }
            response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; media-src 'self'; script-src 'self'; connect-src 'self'");
            const scope = store.missions.scope(projectId);
            return page(response, teaserComparisonPage({ base, path, room, renders, review, proposal,
              derived: review && store.content.playableTeasers(projectId, revisionId)
                .filter(render => matches(render) && render.playableTeaser.reviewId === review.id),
              active: { a: current(a), b: current(b) }, history: responses.history(projectId, revisionId, key, renders),
              scope: runner.localTextConfigured && canConsultSpecialists(scope) && scope,
              replies: { a: responses.list(renders.a), b: responses.list(renders.b) } }));
          }
          const configured = film ? runner.filmTeaserConfigured : runner.playableTeaserConfigured;
          if (method === 'GET') {
            const renders = store.content.playableTeasers(projectId, revisionId).filter(matches);
            const mark = url.searchParams.has('response') && responses.report(projectId, revisionId, url.searchParams.get('response'));
            if (mark && !renders.some(render => render.id === mark.render_id)) throw new StudioError('Choose a response from this scene.', 409);
            response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; media-src 'self'; script-src 'self'");
            return page(response, sceneTeaserPage({ base, revisionId, proposal, label: saved.label, source, moments, token,
              scope: store.missions.scope(projectId), configured, canPin: Boolean(libraryFiles), writers: runner.localTextConfigured,
              campaign: store.marketing.teaserCampaign(projectId, revisionId), history: responses.history(projectId, revisionId, key),
              renders, mark }));
          }
          if (method !== 'POST') throw new StudioError('Choose a teaser excerpt.', 405);
          const fields = await formData(request);
          if (fields.intent === 'compare') {
            const renders = pair(fields.a, fields.b);
            return redirect(response, room + '/compare/' + renders.a.id + '/' + renders.b.id);
          }
          if (!configured) throw new StudioError('Enable the local FFmpeg worker to render a teaser.', 409);
          if (fields.source !== token) throw new StudioError('Reopen the exact scene before rendering.', 409);
          const recipe = draftPlayableTeaser(projectId, revisionId, fields, source);
          if (proposal) recipe.playableTeaser.reviewId = proposal.reviewId;
          const id = store.missions.draftRender(projectId, recipe, fields);
          return redirect(response, `${base}/missions/${id}`);
        }
        const teaser = path.match(playableTeaserRoute);
        if (teaser) {
          const [, projectId, revisionId, renderId] = teaser;
          const projectBase = `/studio/projects/${projectId}`;
          back = `${projectBase}/revisions/${revisionId}/teaser`;
          if (!webBuilds || !reviewMedia) throw new StudioError('Playable film storage is unavailable on this host.', 409);
          const { label, build } = store.revisionWebBuild(projectId, revisionId);
          if (!build.playableFilm) throw new StudioError('Choose a saved playable film revision.', 409);
          if (renderId) {
            if (method !== 'POST') throw new StudioError('Method not allowed.', 405);
            if (!libraryFiles) throw new StudioError('Library storage is unavailable on this host.', 409);
            const render = store.content.render(projectId, renderId);
            if (render.playableTeaser?.revisionId !== revisionId || render.playableTeaser.source.moment) {
              throw new StudioError('Choose an opening teaser rendered for this revision.', 404);
            }
            const approvedSource = await playableTeaserSource(build, webBuilds);
            if (approvedSource.manifestSha256 !== render.playableTeaser.source.manifestSha256) {
              throw new StudioError('The playable film revision differs from this teaser’s source.', 409);
            }
            const saved = await pinRender(projectId, render.id, render.preview, {
              title: render.title, label: render.width + ' × ' + render.height + ' opening teaser', tool: 'GameBrain playable film teaser · FFmpeg'
            }, 'opening-teaser.mp4', asset => ({
              ...asset, draftId: store.marketing.linkPinnedMedia(projectId, { revisionId, versionId: asset.versionId })
            }));
            return redirect(response, `${projectBase}/marketing?revision=${revisionId}#media-${saved.draftId}`);
          }
          const source = await playableTeaserSource(build, webBuilds);
          const scope = store.missions.scope(projectId);
          if (method === 'GET') {
            response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + `; media-src 'self'; script-src '${guideHash}' '${openingHash}'`);
            return page(response, playableTeaserPage(store.project(projectId), revisionId, label, source,
              store.content.playableTeasers(projectId, revisionId).filter(r => !r.playableTeaser.source.moment),
              scope, runner.playableTeaserConfigured, Boolean(libraryFiles), openingHash));
          }
          if (method !== 'POST') throw new StudioError('Method not allowed.', 405);
          if (!runner.playableTeaserConfigured) throw new StudioError('Enable the local FFmpeg worker to render a teaser.', 409);
          const fields = await formData(request);
          if (fields.source !== source.manifestSha256) throw new StudioError('Reopen the teaser form to review the exact source.', 409);
          const id = store.missions.draftRender(projectId, draftPlayableTeaser(projectId, revisionId, fields, source), fields);
          return redirect(response, `${projectBase}/missions/${id}`);
        }
        const playtestTrailer = path.match(trailerRoute);
        if (playtestTrailer) {
          back = '/studio/projects/' + playtestTrailer[1] + (playtestTrailer[2] ? '' : '/playtest-trailers/' + playtestTrailer[3]);
          return await serveTrailer(playtestTrailer, { store, request, response, cards:url.searchParams.get('cards'), formData, redirect, page, serveCaptions,
            libraryFiles, printer: trailerPrinter, render: playtestTrailerPage, check() {
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
            } });
        }
        const gameplayTarget = path.match(gameplayRoute);
        if (gameplayTarget) {
          const [, projectId, revisionId, cut] = gameplayTarget;
          const project = store.project(projectId);
          const revision = store.revision(projectId, revisionId);
          back = `/studio/projects/${projectId}#revision-${revisionId}`;
          if (cut) {
            if (method !== 'POST' || !libraryFiles) throw new StudioError('This recording action is unavailable.', 405);
            const fields = await formData(request);
            const version = store.library.videoSource(projectId, fields.versionId);
            await libraryFiles.verify({ ...version, id: version.version_id });
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before creating a cut.', 401);
            const id = store.content.fromGameplay(projectId, revisionId, version, fields.format);
            return redirect(response, `/studio/projects/${projectId}/content/cuts/${id}`);
          }
          if (method === 'GET') {
            if (gameplay && project.media === 'game') response.setHeader('Permissions-Policy', 'display-capture=(self)');
            response.setHeader('Content-Security-Policy', `${response.getHeader('Content-Security-Policy')}; script-src 'self'; connect-src 'self'; media-src blob:`);
            return page(response, gameplayPage(project, revision, store.library.gameplayFootage(projectId, revisionId), Boolean(gameplay)));
          }
          const reply = (result, status) => {
            response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
            return response.end(JSON.stringify(result));
          };
          try {
            if (!gameplay) throw new StudioError('Gameplay footage intake is unavailable on this host.', 409);
            const saved = await gameplay(request, (snapshot, evidence) => {
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before saving footage.', 401);
              return store.library.saveGameplayFootage(projectId, revisionId, snapshot, evidence);
            });
            return reply({ url: `/studio/library/assets/${saved.assetId}#version-${saved.versionId}` }, 201);
          } catch (error) {
            if (!(error instanceof StudioError)) throw error;
            if (!request.complete) request.resume();
            return reply({ error: error.message }, error.status);
          }
        }
        const crewComparison = path.match(crewComparisonRoute);
        if (crewComparison) {
          if (method !== 'POST') throw new StudioError('Use the results of a saved crew change.', 405);
          const [, projectId, comparisonId] = crewComparison;
          if (comparisonId) {
            const base = `/studio/projects/${projectId}`;
            back = base + '/comparisons/' + comparisonId + '#comparison-verdict';
            const fields = await formData(request, 8192, ['requestId', 'job', 'scopeId', 'start', 'message']);
            if (!runner.localTextConfigured || !runner.validateTask || !await runner.localTextReady?.()) {
              throw new StudioError('Check the local text model before asking the crew.', 409);
            }
            const mission = await store.crewComparisons.brief(projectId, comparisonId, fields, { webBuilds, reviewMedia }, () => {
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again to continue.', 401);
            }, (task, input) => runner.validateTask(task, input));
            return redirect(response, reviewLink(base, store.missions.details(projectId, mission).rehearsalSource, mission));
          }
          const fields = await formData(request, 4096, ['reviewId', 'job', 'revisionId']);
          if (!/^[a-f0-9]{64}$/u.test(fields.job ?? '') || !fields.reviewId) {
            throw new StudioError('Choose a saved result from the crew review.', 409);
          }
          const id = await store.crewComparisons.save(projectId, fields, { webBuilds, reviewMedia }, () => {
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again to compare.', 401);
          });
          return redirect(response, `/studio/projects/${projectId}/comparisons/${id}`);
        }
        const comparisonTarget = path.match(comparisonRoute);
        if (comparisonTarget) {
          let verifiedCrew;
          const [, projectId, id, operation, renderId] = comparisonTarget;
          const project = store.project(projectId);
          const index = `/studio/projects/${projectId}/comparisons`;
          back = id ? `${index}/${id}` : index;
          if (operation === 'impressions') {
            const saved = store.comparisons.get(projectId, id);
            const impressions = store.comparisons.impressions;
            const edits = store.comparisons.edits;
            const { retests } = impressions;
            const checkHost = () => {
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
            };
            const slot = value => choice(value, { left: true, right: true }, 'retest version');
            if (method === 'POST') {
              const fields = await formData(request, 8192);
              checkHost();
              back = path;
              if (fields.intent === 'change') {
                const plan = edits.choose(projectId, id, fields.review, fields.change);
                const compare = key => redirect(response, '/studio/projects/' + projectId + '/comparisons/' + key);
                if (plan.existing) return compare(plan.existing);
                back = path + '?review=' + plan.reviewId;
                const save = copy => {
                  checkHost();
                  return edits.save(plan, copy);
                };
                if (plan.preview && reviewMedia) {
                  return compare(await reviewMedia.attachCaptioned({ revision_id: plan.revisionId, preview: plan.preview }, save));
                }
                if (plan.build && webBuilds) {
                  await webBuilds.verify(plan.build);
                  checkHost();
                  return compare(await assembleReturnCue(webBuilds, plan.build, plan.event, plan.returnCue, save));
                }
                throw new StudioError('Open this review on the Studio host with the saved media.', 409);
              }
              if (fields.intent === 'retest') {
                const trial = retests.start(projectId, id, fields);
                return redirect(response, path + '?retest=' + trial);
              }
              if (fields.intent === 'invite') {
                const trial = retests.read(projectId, id, fields.retest);
                back = path + '?retest=' + trial.id;
                const side = slot(fields.slot);
                const ticket = { id: trial.id, comparisonId: id, side, question: trial.question, playback: trial.playback };
                if (fields.close) firstPlays.cancel(session, retestSubject(trial.id, side), fields.close);
                else if (trial.medium === 'game') {
                  invitePlayer(session, projectId, saved, store.comparisons.cuePair(projectId, id), side === 'left' ? 'marker' : 'sound', ticket);
                } else {
                  await inviteViewer(session, projectId, side === 'left' ? saved.baseline_id : saved.candidate_id, checkHost, ticket);
                }
                return redirect(response, back);
              }
              if (fields.intent === 'keep') {
                const kept = impressions.keep(projectId, id, fields);
                return redirect(response, path + '?review=' + kept);
              }
              if (fields.intent !== 'ask') throw new StudioError('Choose a review action.');
              const review = impressions.review(projectId, id, fields.review);
              back = path + '?review=' + review.id;
              const delegate = review.medium;
              const mission = await askCanvas(runner, store, projectId, { scopeId: fields.scopeId, delegate,
                ...Object.fromEntries(creativeGuides[delegate].team.map(([role]) => ['role-' + role, 'yes']))
              }, { kind: 'direct', requestId: fields.requestId, impressions: { comparisonId: id, reviewId: review.id },
                question: 'Help me test this observation without giving away the answer. ' + review.reflection });
              return redirect(response, '/studio/projects/' + projectId + '/missions/' + mission.id);
            }
            const query = url.searchParams;
            const source = query.has('review') && impressions.review(projectId, id, query.get('review'));
            const trialId = source ? retests.origin(source.id)?.id : query.get('retest');
            const trial = trialId && retests.read(projectId, id, trialId);
            if (trial && !source) {
              const current = side => firstPlays.current(session, retestSubject(trial.id, side));
              if (query.has('status')) {
                const active = current(slot(query.get('status')));
                return canvasReply(response, { id: active?.id, waiting: Boolean(active?.invite) });
              }
              if (trial.result) return redirect(response, path + '?review=' + trial.result);
              if (!trial.left || !trial.right) {
                response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; script-src 'self'; connect-src 'self'");
                return page(response, retestDesk(project, saved, trial, { left: current('left'), right: current('right') }));
              }
            }
            const review = source || (trial ? impressions.select(projectId, id, trial.left, trial.right)
              : query.has('left') || query.has('right') ? impressions.select(projectId, id, query.get('left'), query.get('right')) : null);
            const choices = !review && impressions.choices(projectId, id);
            const videos = review?.medium === 'film' && reviewMedia && [saved.baseline_id, saved.candidate_id]
              .map(revision => store.revisionPreview(projectId, revision));
            const scope = store.missions.scope(projectId);
            const team = canConsultSpecialists(scope) && runner.localTextConfigured !== false && typeof runner.validateTask === 'function' && scope;
            const discussion = review?.id && store.missions.impressionDiscussion(projectId, review.id);
            response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; media-src 'self'; script-src 'self'");
            return page(response, impressionPage(project, saved, { review, choices, videos, team,
              edits: review?.id && { history: edits.history(review.id), options:
                (review.medium === 'film' ? reviewMedia : webBuilds) && edits.options(projectId, saved, review) },
              trial, prior: trial && impressions.review(projectId, id, trial.review), repeats: review?.id && retests.list(review.id),
              history: impressions.history(projectId, id), discussion: discussion && store.missions.details(projectId, discussion) }));
          }
          if (operation === 'first-play') {
            const saved = store.comparisons.get(projectId, id);
            const pair = store.comparisons.cuePair(projectId, id);
            if (!pair || !webBuilds) throw new StudioError('Choose a playable cue comparison.', 409);
            if (method === 'POST') {
              const fields = await formData(request);
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
              if (fields.close) firstPlays.cancel(session, id, fields.close);
              else {
                const side = choice(fields.side, { marker: true, sound: true }, 'game version');
                invitePlayer(session, projectId, saved, pair, side);
              }
              return redirect(response, path);
            }
            const current = firstPlays.current(session, id);
            if (url.searchParams.has('status')) {
              return canvasReply(response, { id: current?.id, waiting: Boolean(current?.invite) });
            }
            response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; script-src 'self'; connect-src 'self'");
            const { build } = store.revisionWebBuild(projectId, saved.baseline_id);
            return page(response, firstPlayDesk(project, saved, pair, build.cinematic.kind, current,
              store.comparisons.firstPlays.list(projectId, id)));
          }
          if (id && operation && method !== 'POST') throw new StudioError('Method not allowed.', 405);
          if (renderId) {
            const saved = store.comparisons.get(projectId, id);
            const render = store.content.render(projectId, renderId);
            if (render.comparisonVideo?.id !== saved.id || !libraryFiles || !reviewMedia) {
              throw new StudioError('Choose a saved video export from this comparison.', 404);
            }
            const pinned = await pinRender(projectId, render.id, render.preview, { title: render.title,
              label: render.width + ' × ' + render.height + ' comparison', tool: 'GameBrain comparison video · FFmpeg' }, 'comparison.mp4');
            return redirect(response, `/studio/library/assets/${pinned.assetId}#version-${pinned.versionId}`);
          }
          if (method === 'POST') {
            const fields = await formData(request);
            if (!id) {
              const target = fields.experimentTime && store.content.comparisonPreview(projectId, fields.candidate ?? '');
              const measurement = target && !target.render && await reviewMedia?.measureVideo(target);
              return redirect(response, `${index}/${store.comparisons.create(projectId, fields, undefined, undefined, measurement)}`);
            }
            if (operation === 'build') {
              const { scopeId, requestId, experimentNoteId: noteId, baseline, builder, preset } = fields;
              const scope = store.missions.scope(projectId);
              const direction = store.releaseExperiment(projectId, noteId ?? '');
              if (!webBuilds || project.media !== 'game' || !direction?.direction || direction.kind !== 'game' ||
                  direction.source !== 'web' || direction.path || direction.comparisonId !== id || direction.revisionId !== baseline ||
                  !scope || scope.id !== scopeId || !runner.browserQaConfigured || !canRunBrowserQa(scope) ||
                  !scope.actions.includes('build') || !scope.agents.includes(builder) || !runner.freezeRoundtablePipeline ||
                  ![browserBuildSpecialist.id, portableSpecialist.id, godotSpecialist.id].includes(builder)) {
                throw new StudioError('Reopen the saved game direction with a browser builder and playtesting enabled.', 409);
              }
              const playtest = browserQaPlan(fields);
              const workspace = await resolveWorkspace(scope.workspace);
              if (workspace !== scope.workspace) throw new StudioError('Review the changed workspace before building.', 409);
              let review;
              if (fields.sourceEdit !== undefined) {
                if (fields.sourceEdit !== 'yes' || !runner.sourceReviewConfigured || !scope.actions.includes('plan') ||
                    !scope.agents.includes(sourceSpecialist.id) || (fields.sourceLead === 'yes' &&
                      (fields.sourceTeam !== 'yes' || !runner.localTextConfigured || !canPlanCanvasReply(scope)))) {
                  throw new StudioError('Enable local source planning for the selected specialists before requesting an edit.', 409);
                }
                review = await runner.draftSourceReview(workspace, { ...fields, proposeChange: 'yes' });
              }
              const recipe = await previewRecipe(workspace, { builder, preset: builder === godotSpecialist.id ? preset : undefined });
              const missionId = store.missions.draftDirectionBuild(projectId,
                { scopeId, requestId, noteId, baseline, comparisonId: id, playtest, recipe, review },
                (task, input) => runner.validateTask(task, input));
              return redirect(response, `/studio/projects/${projectId}/missions/${missionId}`);
            }
            if (operation === 'return-team') {
              const saved = store.comparisons.get(projectId, id);
              const pair = store.comparisons.cuePair(projectId, id);
              if (!pair || !saved.verdict) throw new StudioError('Record both exits for each cue before asking the team.', 409);
              const question = await askTransitionTeam(runner, store, projectId, fields,
                preferredRevision(saved) ?? pair.revisionId, pair.event, id);
              return redirect(response, `/studio/projects/${projectId}/missions/${question.id}`);
            }
            if (operation === 'plan') {
              const saved = store.comparisons.get(projectId, id);
              const guide = store.missions.comparisonDiscussion(projectId, saved);
              const onCanvas = fields.intent === 'discuss';
              if (onCanvas && Object.keys(fields).some(key => !['intent', 'scopeId', 'requestId', 'revisionId', 'signature', 'message'].includes(key))) {
                throw new StudioError('Only send your message and the selected comparison evidence.');
              }
              if (!runner.localTextConfigured || !guide || !saved.verdict) {
                throw new StudioError('Record your comparison verdict and set up local planning first.', 409);
              }
              const delegate = guide.evidence.kind;
              const question = await askCanvas(runner, store, projectId, {
                scopeId: fields.scopeId, teamPlan: 'yes', delegate,
                focus: guide.pathNoteId
                  ? 'Explain how the timing could affect the choice. Compare two playback checks. Keep the recorded actions and endings. The creator judges how each version feels.'
                  : guide.experimentNoteId
                  ? 'Compare checking the chosen version unchanged with trying one edit in a separate version. Explain how to test each idea and what the creator could learn.'
                  : 'Propose two ways to revise the chosen version. Explain the tradeoff and teach the creator one practical test for each. Only the creator can judge what they saw or heard.',
                ...Object.fromEntries((guide.roles ?? comparisonRoles(delegate)).map(role => ['role-' + role, 'yes']))
              }, { kind: 'direct', requestId: fields.requestId, question: fields.message,
                comparison: { id, signature: fields.signature, revisionId: fields.revisionId } });
              if (onCanvas) {
                if (request.headers.accept === 'application/json') return canvasReply(response,
                  { ...question, nextId: randomUUID(), directionId: randomUUID(), craftId: randomUUID() }, 201);
                return redirect(response, `/studio/projects/${projectId}/canvas?comparison=${id}&revision=${fields.revisionId}&discussion=${question.id}`);
              }
              return redirect(response, `/studio/projects/${projectId}/missions/${question.id}`);
            }
            if (operation === 'direction') {
              const saved = store.comparisons.get(projectId, id);
              const { canvasReplyPlan: { source, team }, fromMission, option } = store.missions.canvasOption(projectId, fields);
              const directionMission = source.experimentNoteId && option === 1 ? fromMission : undefined;
              const direction = { directionMission, contributorTask: fields.contributorTask,
                comparisonOption: !source.experimentNoteId ? { fromMission, fromTask: fields.fromTask, option: fields.option } : undefined };
              const follow = request.headers['x-canvas-followup'];
              const comparison = request.headers['x-canvas-comparison'];
              if (comparison ? comparison !== id || fromMission !== follow || source.recheckMissionId ||
                  (source.experimentNoteId && directionMission !== follow) ||
                  request.headers['x-canvas-revision'] !== source.canvasReference?.revisionId
                : follow && (directionMission !== follow || !source.recheckMissionId)) {
                throw new StudioError('Reopen this edit from its team reply.', 409);
              }
              const savedDirection = url => follow && request.headers.accept === 'application/json'
                ? canvasReply(response, { url }, 201) : redirect(response, url);
              const { revisionId, view } = source.canvasReference ?? {};
              if (source.comparisonId !== id || team?.missionId !== fromMission || !view ||
                  ![saved.baseline_id, saved.candidate_id].includes(revisionId)) {
                throw new StudioError('Choose a direction from this comparison’s team.', 409);
              }
              const base = `/studio/projects/${projectId}`;
              // Resolve the chosen side from the approved discussion. A second
              // path to the same media may require a different viewer action.
              const pair = store.comparisons.filmPair(projectId, id);
              if (pair) {
                const original = filmNote(store, projectId, pair.noteId, saved.baseline_id);
                const reference = revisionId === saved.baseline_id ? original.filmOutcome : pair.candidate;
                const target = await outcomePaths(store, webBuilds, projectId, revisionId);
                const { reference: verified } = recordedOutcome(target.paths, reference);
                const note = store.postBrief(projectId, { id: fields.requestId, brief: outcomeBrief(verified, fields.brief) },
                  { revisionId, source: 'web' }, verified, direction);
                return savedDirection(`${base}/revisions/${revisionId}/outcomes?note=${note}`);
              }
              const note = store.postBrief(projectId, { id: fields.requestId, brief: fields.brief },
                { revisionId, source: view.source, ...(view.clipId && { clipId: view.clipId }),
                  ...(view.ms !== null && { positionMs: String(view.ms) }) }, undefined, direction);
              if (view.source === 'preview' && view.ms !== null && store.content.recutDuration(projectId, revisionId) > view.ms) {
                return savedDirection(`${base}/content?note=${note}`);
              }
              if (['web', 'clip'].includes(view.source) && project.media === 'game' && webBuilds &&
                  editablePrototype(store.revisionWebBuild(projectId, revisionId, { optional: true })?.build)) {
                return savedDirection(`${base}/prototype/${note}`);
              }
              return savedDirection(`${base}/canvas?note=${note}`);
            }
            if (operation === 'guide') {
              if (!runner.localTextConfigured || !runner.validateTask) throw new StudioError('Configure a local text model before asking the team.', 409);
              const mission = store.missions.draftComparisonGuide(projectId, id, fields, (task, input) => runner.validateTask(task, input));
              return redirect(response, `/studio/projects/${projectId}/missions/${mission}`);
            }
            if (operation === 'playtest') {
              if (!runner.browserQaConfigured) throw new StudioError('Browser playtesting is unavailable on this host.', 409);
              const plan = browserQaPlan(fields);
              const mission = store.missions.draftComparisonPlaytest(projectId, id, { ...plan, requestId: fields.requestId, scopeId: fields.scopeId });
              return redirect(response, `/studio/projects/${projectId}/missions/${mission}`);
            }
            if (operation === 'desktop-startup') {
              const current = store.missions.scope(projectId);
              if (!runner.desktopStartupPlatform || !current?.agents.includes(desktopStartupSpecialist.id) ||
                  !current.actions.includes('test') || current.id !== fields.scopeId) {
                throw new StudioError('Review the current comparison and allow Test for the desktop startup tester.', 409);
              }
              const saved = store.comparisons.get(projectId, id);
              const plans = await Promise.all([saved.baseline_id, saved.candidate_id].map(revisionId =>
                desktopStartupPlan(store, projectId, revisionId, fields.expectedLog)));
              const mission = store.missions.draftComparisonStartup(projectId, id, { requestId: fields.requestId, scopeId: fields.scopeId, plans });
              return redirect(response, `/studio/projects/${projectId}/missions/${mission}`);
            }
            if (operation === 'render') {
              const scope = store.missions.scope(projectId);
              if (!scope?.agents.includes(ffmpegSpecialist.id) || !scope.actions.includes('render')) {
                throw new StudioError('Allow Render for the local FFmpeg worker in this project.', 409);
              }
              if (!await runner.comparisonVideoReady?.().catch(() => false)) {
                throw new StudioError('Comparison exports need FFmpeg text and stacking filters and a readable local font.', 409);
              }
              const saved = store.comparisons.get(projectId, id);
              const variants = [saved.baseline_id, saved.candidate_id].map(revisionId => store.comparisonVariant(projectId, revisionId));
              const comparisonVideo = comparisonVideoPlan(saved, variants, fields, version => store.library.videoSource(projectId, version));
              const mission = store.missions.draftRender(projectId, { title: comparisonVideo.title, comparisonVideo });
              return redirect(response, `/studio/projects/${projectId}/missions/${mission}`);
            }
            const inline = request.headers['x-comparison-review'];
            if (inline !== undefined && (inline !== id || !fields.evidence ||
              Object.keys(fields).some(key => !['verdict', 'observations', 'evidence'].includes(key)))) {
              throw new StudioError('Save only the verdict and observations for this comparison.', 400);
            }
            const linked = store.crewComparisons.link(projectId, id);
            if (linked) {
              const saved = store.comparisons.get(projectId, id);
              verifiedCrew = await store.crewComparisons.reopen(projectId, saved, { webBuilds, reviewMedia });
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again to compare.', 401);
              if (fields.evidence !== linked.revised_job) throw new StudioError('Reopen this crew comparison before deciding.', 412);
            }
            store.comparisons.review(projectId, id, fields, linked || fields.evidence === undefined ? undefined : saved => {
              // Validate inside the write. A new paired test on another device
              // must not silently become the evidence in this team's discussion.
              const current = store.comparisons.filmPair(projectId, id) ? undefined : store.missions.comparisonGuide(projectId, saved);
              if ((current?.signature ?? 'none') !== fields.evidence) {
                throw new StudioError('The comparison evidence changed. Review the latest results before deciding.', 412);
              }
            });
            if (!inline) return redirect(response, path);
          }
          if (!id) {
            const noteId = url.searchParams.get('experiment');
            const experiment = noteId && store.releaseExperiment(projectId, noteId);
            if (noteId !== null && (!experiment || experiment.path)) {
              throw new StudioError('Open the completed experiment from the team discussion.', 409);
            }
            if (experiment) {
              const { source, revisionId, ms } = experiment;
              if (experiment.comparisonId && experiment.direction && experiment.kind === 'game' && source === 'web' && project.media === 'game' && webBuilds) {
                experiment.build = { scope: store.missions.scope(projectId), tools: previewTools(), open: url.searchParams.get('build') === '1',
                  ...store.missions.directionBuildContext(projectId, noteId) };
                if (runner.sourceReviewConfigured) {
                  response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; script-src 'self'; connect-src 'self'");
                }
              }
              if (source === 'preview' && ms !== null && ms < store.content.recutDuration(projectId, revisionId)) {
                experiment.editor = 'content?note=';
              } else if (project.media === 'game' && webBuilds && ['web', 'clip'].includes(source) &&
                  editablePrototype(store.revisionWebBuild(projectId, revisionId, { optional: true })?.build)) {
                experiment.editor = 'prototype/';
              }
            }
            return page(response, comparisonIndex(project, store.comparisonRevisions(projectId),
              store.comparisons.list(projectId, Number(url.searchParams.get('page') ?? 1), noteId), experiment));
          }
          const saved = store.comparisons.get(projectId, id);
          const pair = store.comparisons.filmPair(projectId, id);
          const feedback = store.comparisons.feedbackPair(projectId, id);
          const link = store.comparisons.experimentLink(projectId, id);
          const experiment = link && store.releaseExperiment(projectId, link.brief_id);
          if (link && !experiment) throw new StudioError('The saved experiment is unavailable.', 409);
          const cuePair = store.comparisons.cuePair(projectId, id);
          const crewLink = store.crewComparisons.link(projectId, id);
          const guide = pair || feedback || cuePair || crewLink ? undefined : store.missions.comparisonGuide(projectId, saved);
          const scope = store.missions.scope(projectId);
          const preferred = preferredRevision(saved);
          const discussion = saved.verdict && (experiment || pair ? store.missions.comparisonDiscussion(projectId, saved) : guide);
          const edit = store.comparisons.edits.origin(id);
          const result = { edit, crewLink, discussion: discussion && { ...discussion, scope, configured: runner.localTextConfigured } };
          if (crewLink) {
            verifiedCrew ??= await store.crewComparisons.reopen(projectId, saved, { webBuilds, reviewMedia });
            if (saved.verdict) {
              const latest = verifiedCrew.versions[1];
              const active = store.missions.rehearsalResult(projectId, latest.source, latest.result.job)?.active;
              result.crewVerdict = crewVerdictPanel(projectId, saved, verifiedCrew, store.crewComparisons.discussions(projectId, id),
                active && runner.localTextConfigured && runner.validateTask && scope);
            }
          }
          const versions=new Map();
          const version = revisionId => {
            if(versions.has(revisionId))return versions.get(revisionId);
            const variant = store.comparisonVariant(projectId, revisionId);
            const data={ ...variant, videoAvailable: Boolean(reviewMedia && variant.media), playable: Boolean(webBuilds && variant.build) };
            versions.set(revisionId,data);
            return data;
          };
          if (preferred) result.next = releaseReview(projectId, version(preferred), { comparisonId: id }, scope);
          result.placement=placementOrigin(store,projectId,id,version(saved.candidate_id).build);
          // Saving a verdict must not mint replacement player sessions or touch the current playhead.
          if (method === 'POST') {
            const hold = pair && pair.candidate.mode === 'after' &&
              holdComparisonId(filmNote(store, projectId, pair.noteId, saved.baseline_id), pair.candidate.seconds) === saved.id;
            return canvasReply(response, comparisonReceipt(projectId, saved, { ...result, experiment, guide, filmReviewPair: { hold } }));
          }
          if (crewLink) result.crewPanel = crewComparisonPanel(projectId, saved, verifiedCrew);
          const playableVersion = revisionId => {
            const variant = preferred === revisionId ? result.next.variant : version(revisionId);
            return variant.playable ? { ...variant, ...prepareScreening(revisionId, variant.build, origin, session) } : variant;
          };
          const variants = [saved.baseline_id, saved.candidate_id].map(playableVersion);

          let earlier;
          if (cuePair?.recut) {
            const prior = store.comparisons.get(projectId, cuePair.recut.id);
            const test = store.comparisons.cuePair(projectId, prior.id);
            earlier = { saved: prior, fromMission: test.fromMission,
              reviews: store.missions.returnReviews(projectId, prior.id),
              variants: [prior.baseline_id, prior.candidate_id].map(playableVersion) };
          }
          const moment = edit?.originalMs != null ? edit :
            feedback ? { ...feedback, originalMs: store.workbench.finding(projectId, feedback.findingId).frame_ms } :
            !guide && experiment?.source === 'preview' && experiment.ms !== null ?
              { originalMs: experiment.ms, candidateMs: link.candidate_ms ?? undefined } : undefined;
          let filmReviewPair;
          if (pair) {
            if (!webBuilds) throw new StudioError('Playable film storage is unavailable on this host.', 409);
            const note = filmNote(store, projectId, pair.noteId, saved.baseline_id);
            const [before, after] = await Promise.all(variants.map(async (variant, index) => {
              const paths = await filmOutcomes(variant.build, webBuilds);
              return recordedOutcome(paths, index ? pair.candidate : note.filmOutcome);
            }));
            const hold = after.reference.mode === 'after' && holdComparisonId(note, after.reference.seconds) === saved.id;
            filmReviewPair = { note, before, after, hold: hold && { id: saved.id,
              original: store.choiceResponses.forNote(projectId, saved.baseline_id, note.brief_id)?.reaction,
              latest: store.choiceResponses.latestReaction(projectId, saved.candidate_id, after.reference) } };
          }
          const changes = experiment && store.missions.comparisonChanges(projectId, saved, experiment, filmReviewPair);
          if (experiment?.comparisonId && experiment.direction && experiment.source === 'web') {
            experiment.sourceEdit = store.missions.comparisonSourceEdit(projectId, saved, experiment.noteId);
          }
          response.setHeader('Content-Security-Policy', `${response.getHeader('Content-Security-Policy')}; frame-src 'self'; media-src 'self'` +
            (guide ? "; img-src 'self'" : '') + (guide || experiment || edit || filmReviewPair || crewLink ? "; connect-src 'self'" : '') +
            (filmReviewPair || moment || guide || experiment || cuePair || edit || crewLink || changes?.moves?.length ? "; script-src 'self'" : ''));
          return page(response, comparisonPage(project, saved, variants, {
            ...result,
            changes,
            cuePair: cuePair && { ...cuePair, earlier, reviews: store.missions.returnReviews(projectId, id),
              firstPlayAvailable: Boolean(webBuilds),
              response: url.searchParams.has('response') && store.comparisons.firstPlays.report(projectId, id, url.searchParams.get('response')),
              scope: canConsultSpecialists(scope) && canPlanCanvasReply(scope) &&
              runner.localTextConfigured !== false && typeof runner.validateTask === 'function' && scope },
            filmReviewPair, moment, experiment, guide: guide && { ...guide, scope, canShowFrames: Boolean(workbenchFiles), configured: runner.localTextConfigured },
            working: store.canvasVersions.state(projectId),
            configured: runner.comparisonVideoConfigured, scoped: Boolean(scope?.agents.includes(ffmpegSpecialist.id) && scope.actions.includes('render')),
            sources: libraryFiles ? store.library.videoSources(projectId) : [], renders: store.content.comparisonRenders(projectId, id),
            canPin: Boolean(reviewMedia && libraryFiles),
            playtest: { configured: runner.browserQaConfigured, scope, runs: store.missions.comparisonPlaytests(projectId, id) },
            startup: { platform: runner.desktopStartupPlatform, scope, runs: store.missions.comparisonStartupChecks(projectId, id) }
          }));
        }
        const copyMatch = path.match(copyRoute), finish = path.match(finishDesk), noteCheck = path.match(checkPath);
        if(copyMatch||finish||noteCheck){
          back=noteCheck?'/studio/projects/'+noteCheck[1]+'/checks/'+noteCheck[2]
            :finish?'/studio/projects/'+finish[1]+'/finish'
            :'/studio/projects/'+copyMatch[1]+'/revisions/'+copyMatch[2]+'/'+copyMatch[3];
          if(copyMatch&&url.search)throw new StudioError('Open the selected review copy.');
          const check=()=>{
            if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
          };
          const tools={store,request,response,reviewMedia,webBuilds,formData,page,redirect,check};
          if(noteCheck)return await noteCheckRoute(noteCheck,{...tools,query:url.searchParams});
          if(finish)return await finishRoute(finish,{...tools,query:url.searchParams,runner});
          return await reviewRoute(copyMatch,tools);
        }
        const screening = path.match(screeningRoute);
        if (screening) {
          const [, projectId, revisionId] = screening;
          const subject = 'film:' + revisionId;
          const base = '/studio/projects/' + projectId;
          back = base + '#revision-' + revisionId;
          if (!reviewMedia) throw new StudioError('The private preview is unavailable.', 404);
          const video = store.revisionPreview(projectId, revisionId);
          const original = () => store.productionDirection(projectId, store.revision(projectId, revisionId))?.comparison;
          back = path;
          if (method === 'POST') {
            const fields = await formData(request);
            const checkHost = () => {
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
            };
            checkHost();
            if (fields.close) firstPlays.cancel(session, subject, fields.close);
            else if (fields.intent === 'invite') {
              await inviteViewer(session, projectId, revisionId, checkHost);
            } else {
              const reply = store.firstScreenings.report(projectId, revisionId, fields.response ?? '');
              back = path + '?response=' + reply.id;
              if (fields.intent === 'compare') {
                const comparison = original();
                if (!comparison?.viewer) throw new StudioError('Choose a cut made from a viewer’s saved note.', 409);
                const { prior, baseline, candidate, criterion, noteId } = comparison;
                const id = prior ?? store.comparisons.create(projectId, { id: fields.requestId, baseline, candidate, criterion });
                return redirect(response, `${base}/comparisons/${id}/impressions?left=${noteId}&right=${reply.id}`);
              }
              if (fields.intent === 'note') {
                const id = store.postBrief(projectId, { id: reply.id,
                  brief: [`First screening · ${reply.playback}`, reply.question, `Viewer said “${reply.observation}”`].filter(Boolean).join('\n') },
                  { revisionId, source: 'preview', positionMs: String(reply.ms) }, undefined, { viewerNote: true });
                return redirect(response, base + '/canvas?note=' + id);
              }
              if (fields.intent !== 'ask') throw new StudioError('Choose a screening action.');
              const intent = required(fields.direction, 'What you wanted the viewer to understand', 240);
              const { id } = await askCanvas(runner, store, projectId, {
                scopeId: fields.scopeId, delegate: 'film',
                ...Object.fromEntries(creativeGuides.film.team.map(([role]) => ['role-' + role, 'yes']))
              }, { kind: 'direct', requestId: fields.requestId, screening: { revisionId, id: reply.id },
                question: `I wanted the audience to understand “${intent}”. Compare that with the viewer’s words. Suggest one edit and teach me how to test it with a new viewer.` });
              return redirect(response, base + '/missions/' + id);
            }
            return redirect(response, path);
          }
          const current = firstPlays.current(session, subject);
          if (url.searchParams.has('status')) return canvasReply(response, { id: current?.id, waiting: Boolean(current?.invite) });
          response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') +
            "; media-src 'self'; script-src 'self'; connect-src 'self'");
          const selected = url.searchParams.has('response') && store.firstScreenings.report(projectId, revisionId, url.searchParams.get('response'));
          if (selected) {
            selected.saved = Boolean(store.canvasNote(projectId, selected.id));
            selected.original = original()?.viewer;
            const discussion = store.missions.screeningDiscussion(projectId, selected.id);
            if (discussion) selected.discussion = store.missions.details(projectId, discussion);
          }
          const scope = store.missions.scope(projectId);
          const team = canConsultSpecialists(scope) && runner.localTextConfigured !== false && typeof runner.validateTask === 'function' && scope;
          return page(response, firstScreeningDesk(store.project(projectId), revisionId, video, current,
            selected ? [] : store.firstScreenings.list(projectId, revisionId), selected, team));
        }
        if (preview && (method === 'GET' || method === 'HEAD')) {
          const [, projectId, revisionId, mediaRequest] = preview;
          back = `/studio/projects/${projectId}#revision-${revisionId}`;
          if (!reviewMedia) throw new StudioError('The private preview is unavailable.', 404);
          const { label, media, captions } = store.revisionPreview(projectId, revisionId);
          if (mediaRequest === 'media') return await reviewMedia.serve(request, response, media);
          if (mediaRequest === 'captions') return serveCaptions(response, method, captions);
          response.setHeader('Content-Security-Policy', `${response.getHeader('Content-Security-Policy')}; media-src 'self'; script-src 'self'; img-src blob:`);
          return page(response, previewPage(store.project(projectId), revisionId, label, media, captions));
        }
        const findingCapture = path.match(findingCaptureRoute);
        if (method === 'POST' && findingCapture) {
          const [, projectId, revisionId] = findingCapture;
          back = `/studio/projects/${projectId}/workbench`;
          const { fields, image } = await findingForm(request);
          const save = snapshot => store.workbench.add(projectId, revisionId, fields, snapshot);
          if (image && !workbenchFiles) throw new StudioError('Screenshot storage is unavailable on this host.', 409);
          const id = image ? await workbenchFiles.save(image, save) : save(null);
          if (request.headers.accept === 'application/json') return canvasReply(response, { id, nextId: randomUUID() }, 201);
          return redirect(response, `${back}/${id}`);
        }
        if (browserQaTarget) {
          const [, projectId, reportId, reportAction] = browserQaTarget;
          const project = store.project(projectId);
          const base = `/studio/projects/${projectId}`;
          back = `${base}/workbench/browser-qa`;
          if (reportAction === 'first-play' && (method === 'GET' || method === 'POST')) {
            if (project.media !== 'game' || !webBuilds) throw new StudioError('Choose a saved browser game.', 409);
            const subject = returnSubject(reportId);
            const target = originalExit(store.browserQaJobs, projectId, reportId);
            if (method === 'POST') {
              const fields = await formData(request);
              if (!fields.close) {
                if (fields.revisionId !== target.original.id || fields.manifestSha256 !== target.report.manifestSha256) {
                  throw new StudioError('Review the tested game before creating a link.', 409);
                }
                await webBuilds.verify(target.original.build);
              }
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
              if (fields.close) firstPlays.cancel(session, subject, fields.close);
              else firstPlays.inviteReturn(session, projectId, originalExit(store.browserQaJobs, projectId, reportId));
              return redirect(response, path);
            }
            const current = firstPlays.current(session, subject);
            if (url.searchParams.has('status')) return canvasReply(response, { id: current?.id, waiting: Boolean(current?.invite) });
            const earlier = target.check.baseline && store.browserQaJobs.get(projectId, target.check.baseline.id);
            response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; script-src 'self'; connect-src 'self'");
            return page(response, returnDesk(project, target, current, store.returnFeedback.list(target.report),
              earlier && store.returnFeedback.list(earlier), store.returnFeedback.discussions(projectId, target.report)));
          }
          if (reportAction === 'retest' && (method === 'GET' || method === 'POST')) {
            if (project.media !== 'game' || !webBuilds || !libraryFiles) throw new StudioError('Open a saved browser game.', 409);
            const reports = store.browserQaJobs;
            const before = originalExit(reports, projectId, reportId);
            const scope = store.missions.scope(projectId);
            const fields = method === 'POST' && await formData(request);
            const previewId = fields ? fields.previewId : url.searchParams.get('preview');
            const preview = previewId && matchingPreview(reports, projectId, before, previewId);
            const saved = preview && reports.restoredGame(projectId, reportId, previewId);
            if (fields) {
              const verify = () => {
                if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before saving.', 401);
                const current = store.missions.scope(projectId);
                if (!preview || !canRunBrowserQa(current) || current.id !== fields.scopeId ||
                    fields.manifestSha256 !== preview.preview.manifestSha256) {
                  throw new StudioError('Reopen the passing preview and check the current playtest scope.', 409);
                }
              };
              verify();
              const id = saved || await restoreScenes({ store, webBuilds, libraryFiles, projectId, before, preview, label: fields.label }, verify);
              return redirect(response, `${path}#game-${id}`);
            }
            const later = reports.laterCuts(projectId, before).map(item => ({
              id: item.id, label: item.label, change: exitChange(before, item), manifestSha256: webBuildFingerprint(item.build)
            })).filter(item => item.change);
            return page(response, exitRetestPage(project, { before, later, scope, preview: !saved && preview,
              configured: runner.browserQaConfigured }));
          }
          if (reportAction === 'improve' && (method === 'GET' || method === 'POST')) {
            const run = store.browserQaJobs.playerRun(projectId, reportId);
            const { revisionId, player, manifestSha256, profile } = run.plan;
            const { build, label } = store.revisionWebBuild(projectId, revisionId);
            if (!webBuilds || project.media !== 'game' || build.id !== run.plan.buildId ||
                webBuildFingerprint(build) !== manifestSha256) throw new StudioError('The tested version changed. Run a new playtest.', 409);
            await webBuilds.verify(build);
            const scope = store.missions.scope(projectId);
            const eligible = runner.browserQaConfigured && canPlanBrowserQa(scope, specialistConsultant.id) &&
              (player.ref.id === '@vision' ? runner.visionPlayer : runner.playerConfigured);
            const story = isStoryBuild(build) && await readStory(webBuilds, build);
            const editable = editablePrototype(build);
            const models = editable && eligible && scope.actions.includes('build') && scope.agents.includes(modelTrialSpecialist.id) &&
              await runner.localTextReady?.() ? runner.modelTrialOptions : [];
            if (method === 'GET') {
              const candidates = store.browserQaRevisions(projectId, { revision_id: revisionId }, false, Boolean(story));
              return page(response, improvePlaytestPage(project, { run, scope, story, courier: courierOf(build), editable, eligible, models, candidates }));
            }
            const fields = await formData(request);
            if (!eligible || fields.scopeId !== scope.id || fields.manifestSha256 !== manifestSha256) {
              throw new StudioError('Review the original run and current project scope again.', 409);
            }
            const pinned = player.ref.id === '@vision' ? await runner.canvasQaModel().catch(() => null)
              : await runner.draftPrototype(player.ref.id);
            if (!pinned || !['provider', 'model', 'digest'].every(key => pinned[key] === player.ref[key])) {
              throw new StudioError('The original player model changed. Run a new playtest.', 409);
            }
            let id;
            const requestId = fields.requestId;
            if (fields.action === 'repeat') {
              const target = store.revisionWebBuild(projectId, fields.revisionId);
              await webBuilds.verify(target.build);
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before testing.', 401);
              id = store.missions.draftPlayer(projectId, { scopeId: scope.id, requestId, revisionId: fields.revisionId,
                manifestSha256: webBuildFingerprint(target.build), profile, record: false }, reportId);
            } else {
              if (fields.action !== 'edit' || !models.length) throw new StudioError('Choose an editable game and enable the development team.', 409);
              const note = required(fields.direction, 'Improvement direction', 700);
              const ref = await runner.draftPrototype(fields.model);
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before editing.', 401);
              const style = isThreeGame(build) ? 'three' : courierOf(build) ? 'courier' : story ? 'story' : 'custom';
              const edit = { source: { revisionId, label, build, story, note },
                fields: { sourceId: revisionId, sourceSha256: build.files[0].sha256, style, target: fields.target } };
              id = store.missions.draftPrototype(projectId, null, { requestId, scopeId: scope.id, mode: scope.mode, ref,
                team: true, phone: true, style, edit, playerRunId: run.id }, (task, input) => runner.validateTask(task, input));
            }
            return redirect(response, `${base}/missions/${id}`);
          }
          if (reportAction === 'record' && method === 'POST') {
            if (!runner.playtestFootageConfigured || !reviewMedia) throw new StudioError('Playtest recording is unavailable.', 409);
            const fields = await formData(request);
            const id = store.missions.draftPlaytestRecording(projectId, reportId, fields);
            return redirect(response, `${base}/missions/${id}`);
          }
          if (reportAction === 'clip' || reportAction === 'pin' || reportAction === 'cut') {
            const report = store.browserQaJobs.get(projectId, reportId);
            if (!reviewMedia || report.outcome !== 'passed' || !report.clip) throw new StudioError('No recording for this report.', 404);
            const { media, durationSeconds } = report.clip;
            if (reportAction === 'clip' && (method === 'GET' || method === 'HEAD')) {
              return await reviewMedia.serve(request, response, media);
            }
            if (reportAction === 'cut' && method === 'POST' && libraryFiles) {
              const fields = await formData(request);
              if (!report.clip_version || fields.versionId !== report.clip_version) throw new StudioError('Review the pinned recording first.', 409);
              const version = store.library.videoSource(projectId, report.clip_version);
              await libraryFiles.verify({ ...version, id: version.version_id });
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before creating a cut.', 401);
              const cutId = store.content.fromPlaytest(projectId, report);
              return redirect(response, `${base}/content/cuts/${cutId}`);
            }
            if (reportAction === 'pin' && method === 'POST' && libraryFiles) {
              const fields = await formData(request);
              if (fields.sha256 !== media.sha256) throw new StudioError('Review the current clip first.', 409);
              await reviewMedia.withVerified(media, (handle, info) => libraryFiles.retainRender(handle, info, media, snapshot => {
                if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before saving footage.', 401);
                return store.library.saveGameplayFootage(projectId, report.revisionId, snapshot, {
                  inputSha256: report.clip.inputSha256, durationSeconds, exactCopy: true
                });
              }, 'playtest.mp4'));
              return redirect(response, `${back}?revision=${report.revisionId}&report=${reportId}#report-${reportId}`);
            }
            throw new StudioError('This recording action is unavailable.', 405);
          }
          if (reportAction === 'screenshot' && (method === 'GET' || method === 'HEAD') && workbenchFiles) {
            return await workbenchFiles.serve(request, response, store.browserQaJobs.get(projectId, reportId).image);
          }
          if (reportAction === 'inspection' && (method === 'GET' || method === 'HEAD') && workbenchFiles) {
            return await workbenchFiles.serve(request, response, store.browserQaJobs.inspectionFrame(projectId, reportId));
          }
          if (reportAction === 'finding' && method === 'POST') {
            if (!workbenchFiles) throw new StudioError('Screenshot storage is unavailable on this host.', 409);
            const report = store.browserQaJobs.get(projectId, reportId);
            if (report.outcome !== 'failed') throw new StudioError('Choose a failed browser playtest to record a finding.', 409);
            await workbenchFiles.verify(report.image);
            const id = store.workbench.addBrowserFinding(projectId, reportId);
            return redirect(response, `${base}/workbench/${id}`);
          }
          if (!reportId && method === 'GET') {
            const findingId = url.searchParams.get('finding');
            const finding = findingId ? store.workbench.finding(projectId, findingId) : null;
            const filmRetest = finding && Boolean(store.workbench.baseline(projectId, finding.id)?.film);
            const reproduce = url.searchParams.get('reproduce') === 'yes';
            const original = reproduce && finding && store.workbench.reportedBuild(projectId, finding.id);
            if (reproduce && !original) throw new StudioError('Reopen the player report to check its original build.', 409);
            const candidates = original ? [original] : store.browserQaRevisions(projectId, finding, filmRetest);
            const requested = url.searchParams.get('revision');
            const selected = requested ? candidates.find(item => item.id === requested) : candidates[0];
            if (requested && !selected) throw new StudioError('Browser revision not found.', 404);
            const reports = selected ? store.browserQaJobs.list(projectId, selected.id) : [];
            const reportId = url.searchParams.get('report');
            if (reportId) {
              const focused = store.browserQaJobs.get(projectId, reportId);
              if (focused.revisionId !== selected?.id) throw new StudioError('Browser playtest report not found on this revision.', 404);
              if (!reports.some(report => report.id === reportId)) reports.unshift(focused);
            }
            response.setHeader('Content-Security-Policy', `${response.getHeader('Content-Security-Policy')}; img-src 'self'; media-src 'self'`);
            const retestFindings = selected && !finding ? store.workbench.browserRetestFindings(projectId, selected.id) : [];
            const game = selected && !finding && webBuilds && store.revisionWebBuild(projectId, selected.id).build;
            const storyFingerprint = game && isStoryBuild(game) && webBuildFingerprint(game);
            const production = storyFingerprint && store.missions.rehearsalResult(projectId,
              { kind: 'game', id: selected.id, version: storyFingerprint }, reportId);
            const trialReports = production?.result?.reports ?? [];
            for (const id of trialReports) {
              if (!reports.some(row => row.id === id)) reports.unshift(store.browserQaJobs.get(projectId, id));
            }
            return page(response, browserQaPage(project, { candidates, selected, finding, reproduce,
              previousReplay: original && store.workbench.previousReplay(projectId, finding.feedback_id, original),
              reports: reproduce ? reports.filter(row => row.reported_finding_id === finding.id) : reports,
              courier: Boolean(courierOf(game)),
              three: isThreeGame(game),
              storyFingerprint, trialReports, trialPanel: productionTrialPanel(projectId, production, store.missions.scope(projectId), runner.localTextConfigured),
              testSetup: production && store.missions.productionSetup(projectId, 'storyTest'),
              playerFingerprint: game && project.media === 'game' && webBuildFingerprint(game),
              playerModels: runner.playerConfigured ? runner.modelTrialOptions : [],
              visionPlayer: runner.visionPlayer,
              canRecord: Boolean(runner.playtestFootageConfigured && reviewMedia), canPin: Boolean(libraryFiles && reviewMedia),
              filmRetest, configured: runner.browserQaConfigured, canvasConfigured: runner.canPlanCanvas,
              scope: store.missions.scope(projectId), retestFindings }));
          }
          if (!reportId && method === 'POST') {
            if (!runner.browserQaConfigured) throw new StudioError('Browser playtesting is unavailable on this host.', 409);
            const fields = await formData(request);
            if (fields.allow === 'storyTest') {
              const { build } = store.revisionWebBuild(projectId, fields.revisionId);
              if (!isStoryBuild(build) || webBuildFingerprint(build) !== fields.manifestSha256 ||
                  !store.keptTrial(projectId, { kind: 'game', id: fields.revisionId })) {
                throw new StudioError('Return to the saved game before changing test permissions.', 409);
              }
              await allowProduction(request, session, projectId, 'storyTest', fields);
              return redirect(response, `${base}/workbench/browser-qa?revision=${fields.revisionId}#story-checks`);
            }
            if (fields.intent === 'cinematic-return') {
              if (project.media !== 'game' || !webBuilds || store.npcCards.revision(fields.revisionId)) {
                throw new StudioError('Choose a saved game without live character bindings.', 409);
              }
              const id = store.missions.draftCinematicReturn(projectId, fields);
              return redirect(response, `${base}/missions/${id}`);
            }
            if (fields.intent === 'player') {
              const record = fields.record === 'yes';
              const vision = fields.model === '@vision';
              if (!(vision ? runner.visionPlayer : runner.playerConfigured) || project.media !== 'game' || !webBuilds ||
                  (record && (!runner.playtestFootageConfigured || !reviewMedia))) {
                throw new StudioError('Check local models, browser playtesting and recording settings on this host.', 409);
              }
              const ref = vision ? await runner.canvasQaModel().then(model => ({ ...model, id: '@vision' })).catch(() => null)
                : await runner.draftPrototype(fields.model);
              if (!ref) throw new StudioError('Check the installed local Ollama vision model.', 409);
              const id = store.missions.draftPlayer(projectId, { ...fields, ref, record });
              return redirect(response, `${base}/missions/${id}`);
            }
            if (fields.intent === 'story') {
              const record = fields.record === 'yes';
              if (record && (!runner.playtestFootageConfigured || !reviewMedia)) {
                throw new StudioError('Playtest recording is unavailable.', 409);
              }
              const id = store.missions.draftStoryPlaytest(projectId, { ...fields, record, opening: record && openingClip(fields) });
              return redirect(response, `${base}/missions/${id}`);
            }
            if (fields.intent === 'retest-batch') {
              const findingIds = Object.entries(fields)
                .filter(([name, value]) => name.startsWith('retest-') && value === 'yes').map(([name]) => name.slice('retest-'.length));
              const id = store.missions.draftBrowserRegressionBatch(projectId,
                { findingIds, revisionId: fields.revisionId, batchId: fields.batchId, scopeId: fields.scopeId });
              return redirect(response, `${base}/missions/${id}`);
            }
            if (['plan', 'visual-plan'].includes(fields.intent)) {
              const visual = fields.intent === 'visual-plan';
              const scope = store.missions.scope(projectId);
              if (!canPlanBrowserQa(scope, specialistConsultant.id)) {
                throw new StudioError('Allow Plan for local specialists and Test for the Browser Playtest Specialist.', 409);
              }
              const agents = await runner.listAgents().catch(() => []);
              if (!agents.some(agent => agent.id === browserQaSpecialist.id) ||
                  (!visual && !agents.some(agent => agent.id === specialistConsultant.id))) {
                throw new StudioError('Check the availability of the local specialist model and browser playtest worker.', 409);
              }
              const modelRef = visual && runner.canPlanCanvas && await runner.canvasQaModel().catch(() => null);
              if (visual && !modelRef) throw new StudioError('Check the installed local Ollama vision model before drafting a canvas plan.', 409);
              const id = store.missions.draftBrowserQaPlanning(projectId, { revisionId: fields.revisionId, findingId: fields.findingId,
                profile: fields.profile, objective: fields.objective, readyLog: fields.readyLog, modelRef, scopeId: scope.id,
                reproduce: fields.reproduce === 'yes' });
              return redirect(response, `${base}/missions/${id}`);
            }
            const plan = fields.intent === 'film'
              ? { profile: choice(fields.profile, browserQaProfiles, 'browser profile'), film: true }
              : browserQaPlan(fields);
            const id = store.missions.draftBrowserQa(projectId, { ...plan, revisionId: fields.revisionId, findingId: fields.findingId,
              reproduce: fields.reproduce === 'yes' });
            return redirect(response, `${base}/missions/${id}`);
          }
        }
        const sourceReviewTarget = path.match(sourceReviewRoute);
        if (sourceReviewTarget) {
          const [, projectId] = sourceReviewTarget;
          const project = store.project(projectId);
          const scope = store.missions.scope(projectId);
          const scoped = scope?.agents.includes(sourceSpecialist.id) && scope.actions.includes('plan');
          back = path;
          if (sourceReviewTarget[2] && method !== 'POST') throw new StudioError('Open the file picker in source review.', 405);
          if (method === 'GET') {
            const findingId = url.searchParams.get('finding');
            const finding = findingId && store.workbench.finding(projectId, findingId);
            const plan = url.searchParams.has('fromMission') && store.missions.canvasOption(projectId, Object.fromEntries(url.searchParams));
            if (plan && (finding || (scoped && plan.workspace !== scope.workspace))) {
              throw new StudioError('Open the Canvas option in the original project workspace.', 409);
            }
            if (scoped && runner.sourceReviewConfigured) {
              response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; script-src 'self'; connect-src 'self'");
            }
            const cinema = url.searchParams.has('cinematic') && await cinematicProject(project, url.searchParams.get('cinematic'), url.searchParams.get('repairExit'));
            if (cinema && (finding || plan)) throw new StudioError('Open one source review at a time.', 409);
            return page(response, sourceReviewPage(project, scoped, runner.sourceReviewConfigured, finding, plan, scope, previewTools(), cinema));
          }
          if (!runner.sourceReviewConfigured) throw new StudioError('Local source review is unavailable on this host.', 409);
          if (!scoped) throw new StudioError('Allow Plan for the Project Source Review Specialist in the project scope first.', 409);
          let input = await formData(request);
          if ((sourceReviewTarget[2] || input.scopeId !== undefined) && input.scopeId !== scope.id) {
            throw new StudioError('Project scope changed. Reopen source review to use the current workspace.', 409);
          }
          if ((input.sourceLead === 'yes' || input.suggest === 'yes') &&
              (!runner.localTextConfigured || !canPlanCanvasReply(scope) || input.scopeId !== scope.id)) {
            throw new StudioError('Enable local planning and allow Plan for the Main Studio Agent in this workspace.', 409);
          }
          if (sourceReviewTarget[2]) {
            const listing = input.suggest === 'yes' ? await suggestSourceFiles(scope.workspace) : await listSourceFolder(scope.workspace, input.folder);
            if (store.missions.scope(projectId)?.id !== scope.id) throw new StudioError('Reopen source review under the new scope.', 409);
            return canvasReply(response, listing);
          }
          const cinema = input.cinematic && await cinematicProject(project, input.cinematic, input.repairExit);
          if (input.repairExit && !cinema) throw new StudioError('Choose the game from this check.', 409);
          if (cinema) {
            if (input.scopeId !== scope.id || input.fingerprint !== cinema.fingerprint || input.findingId || input.fromMission) {
              throw new StudioError('Reopen the original game and check the current source workspace.', 409);
            }
            if (cinema.repair && (input.sourceLead === 'yes' || input.sourceTeam === 'yes')) {
              throw new StudioError('Select one gameplay file for this correction.', 409);
            }
            input = cinema.repair
              ? { ...input, question: cinema.repair.question, proposeChange: 'yes', eventCheck: cinema.repair.event }
              : cinematicReview(input);
          }
          if (input.findingId) store.workbench.finding(projectId, input.findingId);
          const origin = input.fromMission && store.missions.canvasOption(projectId, input);
          if (origin && (scope.id !== input.scopeId || origin.workspace !== scope.workspace || input.findingId)) {
            throw new StudioError('Reopen the Canvas option under the current scope and original workspace.', 409);
          }
          const workspace = await resolveWorkspace(scope.workspace);
          if (workspace !== scope.workspace) throw new StudioError('The project workspace has been redirected. Update its scope.', 409);
          let settings;
          if (input.previewAction !== undefined) {
            if (!['draft', 'start'].includes(input.previewAction)) throw new StudioError('Choose a preview action.');
            settings = { ...previewSettings(input, cinema?.repair), start: input.previewAction === 'start' };
            store.missions.previewWorker(scope, workspace, settings);
          }
          const review = await runner.draftSourceReview(workspace, origin || settings ? { ...input, proposeChange: 'yes' } : input);
          if (cinema) review.cinematic = { ...cinema, eventName: input.eventCheck };
          const preview = settings && { settings, recipe: await previewRecipe(workspace, settings),
            validateTask: (task, metadata) => runner.validateTask(task, metadata) };
          const mission = store.missions.draftSourceReview(projectId, scope.id, review, input.findingId, origin && input, preview);
          return redirect(response, `/studio/projects/${projectId}/missions/${mission}`);
        }
        const feedbackUpdate = path.match(feedbackUpdateRoute);
        if (feedbackUpdate) {
          const [, projectId, feedbackId] = feedbackUpdate;
          back = `/studio/projects/${projectId}#feedback-${feedbackId}`;
          if (method === 'GET') return page(response, feedbackThreadPage(store.feedbackFollowups.ownerThread(projectId, feedbackId,
            url.searchParams.get('check'), url.searchParams.get('release')), { back, path }));
          const id = store.feedbackFollowups.send(projectId, feedbackId, await formData(request, 16 * 1024));
          return redirect(response, path + '#update-' + id);
        }
        const feedbackFinding = path.match(feedbackFindingRoute);
        if (method === 'POST' && feedbackFinding) {
          const [, projectId, feedbackId] = feedbackFinding;
          const base = `/studio/projects/${projectId}`;
          back = `${base}#feedback-${feedbackId}`;
          const finding = store.workbench.addFeedbackFinding(projectId, feedbackId, await formData(request));
          return redirect(response, `${base}/workbench/${finding}`);
        }
        const editorRegression = path.match(editorRegressionRoute);
        if (editorRegression) {
          const [, projectId, batch, reportId, action] = editorRegression;
          const project = store.project(projectId);
          const base = `/studio/projects/${projectId}`;
          const index = base + '/workbench/editor-checks';
          back = reportId ? `${index}/${reportId}` : index;
          const original = reportId && store.editorTests.failure(projectId, reportId);
          const scope = store.missions.scope(projectId);
          const canRetest = check => scope?.workspace === check.workspace && runner.stagedEditors?.includes(check.evidence.engine) &&
            scope.agents.includes(editorSpecialists[check.evidence.engine]?.id) && scope.actions.includes('test');
          const canPackage = engine => scope?.actions.includes('build') && runner.testedBuildEngines?.includes(engine) &&
            scope.agents.includes((engine === 'unity' ? unityBuildSpecialist : unrealBuildSpecialist).id);
          const canStartup = Boolean(runner.desktopStartupPlatform && canRunDesktopStartup(scope));
          if (method === 'GET' && !action && !batch) {
            if (original) return page(response, editorRegressionPage(project, { original, retests: store.editorTests.retests(projectId, reportId),
              scopeId: canRetest(original) ? scope.id : undefined }));
            const failures = store.editorTests.failures(projectId).map(check => ({ ...check, canRetest: canRetest(check) }));
            return page(response, editorRegressionPage(project, { failures, scopeId: scope?.id,
              packageEngines: ['unity', 'unreal'].filter(canPackage), canStartup }));
          }
          if (method === 'POST' && batch) {
            const fields = await formData(request);
            if (fields.packDesktop !== undefined && fields.packDesktop !== 'yes') throw new StudioError('Select a supported retest action.');
            const packageDesktop = fields.packDesktop === 'yes';
            const startupLog = fields.startupLog?.trim() ? desktopStartupMarker(fields.startupLog) : undefined;
            if (startupLog && (!packageDesktop || !canStartup)) {
              throw new StudioError('Select desktop packaging and allow the desktop startup tester in the current scope.', 409);
            }
            const limit = maxMissionTasks - Number(packageDesktop) - Number(Boolean(startupLog));
            const ids = Object.keys(fields).filter(field => field.startsWith('report-') && fields[field] === 'yes').map(field => field.slice(7));
            if (ids.length < 2 || ids.length > limit || ids.some(id => !/^[a-f0-9]{64}$/u.test(id))) {
              throw new StudioError(`Choose 2–${limit} saved editor regressions.`);
            }
            const originals = ids.map(id => store.editorTests.failure(projectId, id));
            const engine = originals[0].evidence.engine;
            if (scope?.id !== fields.scopeId || !originals.every(check => check.evidence.engine === engine && canRetest(check))) {
              throw new StudioError('Choose regressions from one editor allowed in the current project workspace.', 409);
            }
            if (packageDesktop && !canPackage(engine)) {
              throw new StudioError('Allow the matching desktop Build worker in the current project scope.', 409);
            }
            for (const check of originals) await verifyEditorReport(check.output_directory, check.evidence);
            const plan = await runner.draftEditorCheck(engine, scope.workspace, { freezeSource: true });
            const portable = packageDesktop
              ? await (engine === 'unity' ? runner.draftUnity(scope.workspace) : runner.draftUnreal(scope.workspace)) : undefined;
            const missionId = store.missions.draftEditorRetestBatch(projectId, scope.id, fields.requestId, plan, originals,
              { portable, startupLog, validateTask: (task, input) => runner.validateTask(task, input) });
            return redirect(response, `${base}/missions/${missionId}`);
          }
          if (method === 'POST' && action === 'retest') {
            const { scopeId, requestId } = await formData(request);
            if (!canRetest(original) || scopeId !== scope.id) {
              throw new StudioError('Allow the original editor Test worker in this project workspace and refresh the retest.', 409);
            }
            await verifyEditorReport(original.output_directory, original.evidence);
            const plan = await runner.draftEditorCheck(original.evidence.engine, scope.workspace, { freezeSource: true });
            const missionId = store.missions.draftEditorCheck(projectId, scopeId, plan, { original, requestId });
            return redirect(response, `${base}/missions/${missionId}`);
          }
        }
        if (workbenchTarget) {
          const [, projectId, id, action] = workbenchTarget;
          const project = store.project(projectId);
          const base = `/studio/projects/${projectId}`;
          back = `${base}/workbench${id ? `/${id}` : ''}`;
          const workbench = store.workbench;
          if (method === 'GET' && action === 'release') {
            const revisionId = url.searchParams.get('revision');
            const source = workbench.releaseSource(projectId, revisionId, { retestFindingId: id, retestId: url.searchParams.get('retest') });
            const { retests, item } = workbench.details(projectId, id);
            const retest = retests.find(row => row.id === source.retestId && row.revision_id === revisionId && row.kind === source.kind);
            if (!retest || retest.result !== 'passed') throw new StudioError('Reopen the latest retest on this finding.', 409);
            const variant = store.comparisonVariant(projectId, revisionId);
            const next = releaseReview(projectId, { ...variant, videoAvailable: Boolean(reviewMedia && variant.media),
              playable: Boolean(webBuilds && variant.build) }, source, store.missions.scope(projectId));
            return page(response, retestReleasePage(project, item, retest, source, next));
          }
          if (method === 'POST' && (action === 'repeat-review' || action === 'first-review')) {
            const { scopeId, requestId, checkId, revisionId, observation, actionToRepeat, detail } = await formData(request);
            const first = action === 'first-review';
            const repeat = first ? workbench.firstReview(projectId, id) : workbench.repeatReview(projectId, id);
            if (!repeat || (first ? repeat.reference.revisionId !== revisionId || checkId !== undefined : repeat.checkId !== checkId)) {
              throw new StudioError('Reopen the report to check the version and latest evidence.', 409);
            }
            const repeatAction = required(actionToRepeat, 'Action to repeat', 140);
            const focusDetail = first ? required(detail, 'Detail to check', 60).replace(/\s+/gu, ' ') : undefined;
            const summary = first && !observation?.trim() ? '' : required(observation, 'Your summary for the team', 900);
            const { id: missionId } = await askCanvas(runner, store, projectId, {
              scopeId, teamPlan: 'yes',
              focus: 'Compare repeating the same steps with changing one condition. Use the existing version. Give me one action and one thing to look or listen for in each check. Recommend the simplest check first.',
              ...Object.fromEntries(repeat.roles.map(role => ['role-' + role, 'yes']))
            }, { kind: 'direct', requestId, repeat, repeatAction, focusDetail,
              question: (first ? 'How can I check this report?' : 'What did the check miss?') +
                ' Investigate without editing this version.\nAction to repeat · ' + repeatAction + '\n' +
                (first ? 'Detail to check · ' + focusDetail + '\n' : '') + summary });
            return redirect(response, base + '/missions/' + missionId);
          }
          if (method === 'POST' && action === 'film-review') {
            const fields = await formData(request);
            const { note } = store.content.momentReview(projectId, id);
            if (fields.intent === 'ask') {
              const proposal = store.content.studyCue(projectId, id, fields);
              // Keep the exact proposal and retry signature stable. Teach placement
              // in words so the model cannot confuse a timecode with a delay.
              const { placement, ...measurements } = proposal ?? {};
              const { id: missionId } = await askCanvas(runner, store, projectId, {
                scopeId: fields.scopeId, delegate: 'film',
                ...Object.fromEntries(creativeGuides.film.team.map(([role]) => ['role-' + role, 'yes']))
              }, { kind: 'direct', requestId: fields.requestId, filmFindingId: note.id,
                question: editorialQuestion(fields.direction, proposal), study: proposal && measurements,
                cueBrief: placement && editorialQuestion(fields.direction, { timing: placement }) });
              return redirect(response, base + '/missions/' + missionId);
            }
            if (fields.intent === 'edit') {
              const cut = store.content.copyForFeedback(projectId, note.id, fields.missionId);
              return redirect(response, base + '/content/cuts/' + cut);
            }
            if (fields.intent === 'compare') {
              const target = store.content.comparisonPreview(projectId, fields.candidate ?? '');
              const measurement = !target.render && await reviewMedia?.measureVideo(target);
              const comparison = store.comparisons.create(projectId, { id: fields.requestId, baseline: note.revision_id,
                candidate: fields.candidate, criterion: fields.criterion }, undefined,
                { findingId: note.id, candidateMs: filmComparisonTime(fields.candidateTime) }, measurement);
              return redirect(response, base + '/comparisons/' + comparison);
            }
            throw new StudioError('Choose a film review action.');
          }
          const repairBuilder = (baseline, scope) => {
            if (!baseline || !runner.sourceReviewConfigured || !runner.browserQaConfigured) return null;
            const { build } = store.revisionWebBuild(projectId, baseline.revisionId, { optional: true }) ?? {};
            const provenance = build?.provenance;
            const source = provenance?.godotWeb && store.browserBuildJobs.portableSource(projectId, baseline.revisionId);
            const mapped = source?.networkBuild && source.workspace === scope?.workspace &&
              runner.networkBuildOptions?.(scope.workspace, scope.agents)?.some(worker => worker.id === source.agentId) ? source : null;
            const builder = browserRepairBuilder(provenance, mapped);
            if (!builder) return null;
            const available = mapped || (provenance.tool === 'godot' ? runner.canBuildGodotWeb : runner.browserBuildConfigured);
            return available ? { ...builder, provenance, mapped } : null;
          };
          if (method === 'GET' && !id) {
            return page(response, workbenchPage(project, workbench.list(projectId, url.searchParams.get('revision') ?? '',
              Number(url.searchParams.get('page') ?? 1))));
          }
          if (method === 'GET' && id && !action) {
            response.setHeader('Content-Security-Policy', `${response.getHeader('Content-Security-Policy')}; img-src 'self'`);
            const details = workbench.details(projectId, id);
            details.noteCheck=store.noteChecks.forFinding(projectId,id);
            const canReproduce = details.item.feedback_id && !details.baseline && Boolean(workbench.reportedBuild(projectId, id));
            const reply = details.item.feedback_id && store.feedbackFollowups.forFinding(projectId, details.item.feedback_id);
            const reporter = details.item.feedback_id && workbench.reporterNote(projectId, id);
            const review = reporter && (reply?.previous ? workbench.repeatReview(projectId, id) : workbench.firstReview(projectId, id));
            const report = review && { ...review, configured: runner.localTextConfigured !== false && typeof runner.validateTask === 'function',
              advice: workbench.reportAdvice(projectId, review) };
            let filmReview;
            if (details.item.feedback_id && details.item.frame_ms !== null) {
              const source = store.content.momentReview(projectId, id);
              filmReview = { ...source, configured: runner.localTextConfigured, pairs: store.comparisons.forFinding(projectId, id),
                preview: reviewMedia && store.revisionPreview(projectId, source.note.revision_id) };
              response.setHeader('Content-Security-Policy', `${response.getHeader('Content-Security-Policy')}; media-src 'self'; script-src 'self'`);
            }
            const browserRevisions = details.baseline ? store.browserQaRevisions(projectId, details.item, Boolean(details.baseline.film)) : [];
            const chosenRevision = browserRevisions.find(revision => revision.id === url.searchParams.get('revision'));
            const scope = store.missions.scope(projectId);
            const builder = repairBuilder(details.baseline, scope);
            const browserRepair = canRepairBrowser(scope, builder) ? builder : null;
            const prototypeModels = runner.browserQaConfigured && canRepairPrototype(scope, modelTrialSpecialist.id) &&
              details.baseline?.steps?.length && repairablePrototype(store.revisionWebBuild(projectId, details.baseline.revisionId).build)
              ? runner.modelTrialOptions : [];
            const repairFrom = url.searchParams.get('repairFrom');
            const repairSource = repairFrom && store.missions.prototypeRepairSource(projectId, id, repairFrom);
            const rebuildSource = runner.browserQaConfigured && canRunBrowserQa(scope) && scope.actions.includes('build') &&
              details.baseline?.steps?.length && store.browserBuildJobs.portableSource(projectId, details.baseline.revisionId);
            const browserRebuild = rebuildSource && rebuildSource.workspace === scope.workspace && scope.agents.includes(rebuildSource.agentId) &&
              (rebuildSource.networkBuild
                ? runner.networkBuildOptions?.(scope.workspace, scope.agents)?.some(worker => worker.id === rebuildSource.agentId)
                : runner.portableEngineConfigured) && { engine: rebuildSource.engine, platform: rebuildSource.platform };
            const desktopRevisions = workbench.desktopRetestRevisions(projectId, details.desktopBaseline, runner.desktopStartupPlatform);
            const androidRetestAvailable = Boolean(runner.draftAndroidStartup && canRunAndroidStartup(scope) &&
              (!details.androidBaseline?.target.bundle || runner.androidBundleStartupAvailable));
            const androidRevisions = androidRetestAvailable ? workbench.androidRetestRevisions(projectId, details.androidBaseline) : [];
            const mappedRebuild = store.missions.mappedDesktopRebuild(projectId, id, scope);
            const available = scope ? runner.networkBuildOptions?.(scope.workspace, scope.agents) ?? [] : [];
            const desktopRebuild = mappedRebuild && available.find(worker => worker.id === mappedRebuild.source.mapping.agentId);
            const candidate = store.missions.desktopCandidateRebuild(projectId, id, scope, details.desktopBaseline);
            const desktopCandidateRebuild = candidate?.workers.every(agentId => available.some(worker => worker.id === agentId))
              ? candidate.targets.map(target => target.expectedTarget.platform) : null;
            return page(response, findingPage(project, details, scope, departments,
              { filmReview, canReproduce, reporter, report, reply, browserRevisions, chosenRevision, browserRepair, browserRebuild, prototypeModels, repairSource, browserQaConfigured: runner.browserQaConfigured,
                currentChecks: details.retests.length ? workbench.replyChecks(projectId, id) : [],
                desktopRevisions, desktopRebuild, desktopCandidateRebuild, androidRevisions, androidRetestAvailable }));
          }
          if ((method === 'GET' || method === 'HEAD') && action === 'image' && workbenchFiles) {
            return await workbenchFiles.serve(request, response, workbench.finding(projectId, id).image);
          }
          if (method === 'POST' && action === 'mission') {
            const draft = store.missions.draftFinding(projectId, id, await formData(request), task => runner.validateTask?.(task));
            return redirect(response, `${base}/missions/${draft}`);
          }
          if (method === 'POST' && action === 'retest') {
            workbench.retest(projectId, id, await formData(request));
            return redirect(response, `${back}#retests`);
          }
          if (method === 'POST' && action === 'browser-retest') {
            if (!runner.browserQaConfigured) throw new StudioError('Browser playtesting is unavailable on this host.', 409);
            const { revisionId } = await formData(request);
            const draft = store.missions.draftBrowserRegression(projectId, id, revisionId);
            return redirect(response, `${base}/missions/${draft}`);
          }
          if (method === 'POST' && action === 'browser-rebuild') {
            if (!runner.browserQaConfigured) throw new StudioError('Browser playtesting is unavailable on this host.', 409);
            const fields = await formData(request);
            const { existing, current, source } = store.missions.prepareBrowserRebuild(projectId, id, fields);
            if (existing) return redirect(response, `${base}/missions/${existing}`);
            const { workspace } = current;
            const input = source.networkBuild
              ? await runner.draftNetworkBuild(source.agentId, workspace, source.networkBuild)
              : { workspace, portable: await runner.draftPortableEngine(workspace, ['build']) };
            const draft = store.missions.draftBrowserRebuild(projectId, id, fields, input, (task, metadata) => runner.validateTask(task, metadata));
            return redirect(response, `${base}/missions/${draft}`);
          }
          if (method === 'POST' && action === 'desktop-retest') {
            const { revisionId, scopeId, requestId } = await formData(request);
            const scope = store.missions.scope(projectId);
            if (!scope || scope.id !== scopeId || !scope.agents.includes(desktopStartupSpecialist.id) || !scope.actions.includes('test')) {
              throw new StudioError('Reopen the finding and allow Test for the desktop startup tester.', 409);
            }
            const baseline = workbench.desktopBaseline(projectId, id);
            if (!revisionId || !workbench.desktopRetestRevisions(projectId, baseline, runner.desktopStartupPlatform, revisionId).length) {
              throw new StudioError('Select a later compatible desktop revision to replay the original startup assertion.', 409);
            }
            const plan = await desktopStartupPlan(store, projectId, revisionId, baseline.marker);
            const draft = store.missions.draftDesktopStartup(projectId, scopeId, plan, { findingId: id, requestId });
            return redirect(response, `${base}/missions/${draft}`);
          }
          if (method === 'POST' && action === 'android-retest') {
            const { revisionId, scopeId, requestId } = await formData(request);
            const scope = store.missions.scope(projectId);
            if (!runner.draftAndroidStartup || !canRunAndroidStartup(scope) || scope.id !== scopeId) {
              throw new StudioError('Reopen the finding and allow Test for the Android Startup Specialist.', 409);
            }
            const baseline = workbench.androidBaseline(projectId, id);
            if (!revisionId || !workbench.androidRetestRevisions(projectId, baseline, revisionId).length) {
              const format = baseline?.target.bundle ? 'App Bundle' : 'APK';
              throw new StudioError(`Choose a later compatible ${format} with the original app ID and signing certificate.`, 409);
            }
            const plan = await runner.draftAndroidStartup(revisionId, store.revisionBuildEvidence(projectId, revisionId));
            const draft = store.missions.draftAndroidStartup(projectId, scopeId, plan, { findingId: id, requestId });
            return redirect(response, `${base}/missions/${draft}`);
          }
          if (method === 'POST' && action === 'desktop-rebuild') {
            const fields = await formData(request);
            const { existing, current, source } = store.missions.prepareMappedDesktopRebuild(projectId, id, fields);
            if (existing) return redirect(response, `${base}/missions/${existing}`);
            const input = await runner.draftNetworkBuild(source.mapping.agentId, current.workspace, source.mapping);
            const draft = store.missions.draftMappedDesktopRebuild(projectId, id, fields, input,
              (task, metadata) => runner.validateTask(task, metadata));
            return redirect(response, `${base}/missions/${draft}`);
          }
          if (method === 'POST' && action === 'desktop-candidate-rebuild') {
            const { current, fields, targets, existing } = store.missions.prepareDesktopCandidateRebuild(projectId, id, await formData(request));
            if (existing) return redirect(response, `${base}/missions/${existing}`);
            const plans = await Promise.all(targets.map(({ mapping }) =>
              runner.draftNetworkBuild(mapping.agentId, current.workspace, mapping, portablePlans['test-build'], { sharedSource: true })));
            const draft = store.missions.draftNetworkMatrix(projectId, fields, plans, (task, metadata) => runner.validateTask(task, metadata));
            return redirect(response, `${base}/missions/${draft}`);
          }
          if (method === 'POST' && action === 'prototype-repair') {
            if (!runner.browserQaConfigured || !runner.draftPrototype) throw new StudioError('Enable a local model and browser playtesting.', 409);
            const { requestId, scopeId, model, objective, attempts, minutes, repairFrom } = await formData(request);
            const ref = await runner.draftPrototype(model);
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before building.', 401);
            const draft = store.missions.draftPrototypeRepair(projectId, { findingId: id, requestId, scopeId, ref, objective, attempts, minutes, repairFrom });
            return redirect(response, `${base}/missions/${draft}`);
          }
          if (method === 'POST' && action === 'browser-repair') {
            const scope = store.missions.scope(projectId);
            const { requestId, scopeId, file, question, attempts, minutes } = await formData(request);
            if (!scope || scope.id !== scopeId) throw new StudioError('Reopen the finding under the current project scope.', 409);
            const builder = repairBuilder(workbench.baseline(projectId, id), scope);
            if (!canRepairBrowser(scope, builder)) {
              throw new StudioError('Configure Source Review, the original build worker and Browser Playtest for the current project scope.', 409);
            }
            const workspace = await resolveWorkspace(scope.workspace);
            if (workspace !== scope.workspace) throw new StudioError('The project workspace has been redirected. Update its scope.', 409);
            const { provenance } = builder;
            const source = browserRepairFile(required(file, 'Browser source file', 300), provenance);
            let godotWeb;
            if (provenance.tool === 'godot') {
              godotWeb = await draftGodotWeb(workspace, { preset: provenance.preset });
              validateGodotRepairPlan(provenance, godotWeb);
            }
            const review = await runner.draftSourceReview(workspace, { paths: source, question, proposeChange: 'yes' });
            const mappedInput = builder.mapped ? await runner.draftNetworkBuild(builder.id, workspace, builder.mapped.networkBuild) : undefined;
            const draft = store.missions.draftBrowserRepair(projectId, { findingId: id, scopeId, review, attempts, minutes, requestId, godotWeb, mappedInput });
            return redirect(response, `${base}/missions/${draft}`);
          }
        }
        if (renderPreview && reviewMedia && (method === 'GET' || method === 'HEAD')) {
          const [, projectId, renderId, kind] = renderPreview;
          back = `/studio/projects/${projectId}/content`;
          const render = store.content.render(projectId, renderId, { includeTrial: true });
          return kind === 'captions' ? serveCaptions(response, method, render.captions)
            : await reviewMedia.serve(request, response, render.preview);
        }
        if (shotDirection) {
          back = '/studio/projects/' + shotDirection[1] + '/content/shots';
          return await directShot(shotDirection, { method, request, response, query: url.searchParams, formData, redirect,
            page, store, runner, reviewMedia, pin: libraryFiles && pinRender, blenderProvenance,
            signedIn: () => sessions.find(origin, request.headers.cookie)?.id === session.id });
        }
        const saveBlender = path.match(blenderLibraryRoute);
        if (method === 'POST' && saveBlender && libraryFiles && reviewMedia) {
          const [, projectId, renderId] = saveBlender;
          back = `/studio/projects/${projectId}/content/shots`;
          const render = store.content.render(projectId, renderId);
          if (!render.blender) throw new StudioError('Select a finished Blender shot.', 404);
          const film = render.blender.film;
          const fields = film && await formData(request);
          if (film && fields.sha256 !== render.preview.sha256) throw new StudioError('Review the finished film before pinning it.', 409);
          const saved = await pinRender(projectId, render.id, render.preview, blenderProvenance(render),
            film ? 'blender-film.mp4' : 'blender-shot.mp4', (pinned, restored) => {
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again to save your render.', 401);
              if (restored && store.announcements.details(projectId).published?.trailerId === pinned.versionId) {
                throw new StudioError('This version was a public trailer. Withdraw the announcement or replace its trailer first.', 409);
              }
              return pinned;
            });
          if (fields?.next === 'trailer') return redirect(response, `/studio/projects/${projectId}/marketing/announcement?trailer=${saved.versionId}`);
          return redirect(response, `/studio/library/assets/${saved.assetId}#version-${saved.versionId}`);
        }
        const storyboardRender = path.match(storyboardRenderRoute);
        if (storyboardRender) {
          const [, projectId, renderId] = storyboardRender;
          const base = `/studio/projects/${projectId}/content`;
          back = path;
          const render = store.content.render(projectId, renderId);
          if (!render.animatic && (!render.blender || !render.storyboard)) throw new StudioError('Open a finished Blender render from a storyboard shot.', 404);
          if (!libraryFiles || !reviewMedia) throw new StudioError('The Library and private render storage are unavailable.', 409);
          const existing = store.library.savedRender(render.id, render.preview);
          const target = render.animatic ? store.storyboards.stageTarget(projectId, render, existing?.versionId)
            : store.storyboards.renderTarget(projectId, render.storyboard, existing?.versionId);
          if (method === 'GET') {
            const production = render.animatic && store.missions.rehearsalResult(projectId,
              { kind: 'film', id: target.source.id, version: target.source.version }, render.id);
            if (production?.result) await reviewMedia.verify(render.preview);
            response.setHeader('Content-Security-Policy', `${response.getHeader('Content-Security-Policy')}; media-src 'self'` +
              (production?.result ? "; script-src 'self'" : ''));
            return page(response, storyboardRenderPage(store.project(projectId), render, { ...target,
              trialPanel: productionTrialPanel(projectId, production, store.missions.scope(projectId), runner.localTextConfigured),
              replay: Boolean(production?.result) }));
          }
          const { expected } = await formData(request);
          if (!target.attached && (!target.unchanged || expected !== String(target.board.version) || render.durationSeconds < 0.1)) {
            throw new StudioError('Reopen the render to check the current storyboard and clip duration.', 409);
          }
          if (render.animatic) {
            const provenance = { title: render.title, tool: 'GameBrain · Animated storyboard', label: `Stand-ins · v${target.source.version}` };
            const saved = await pinRender(projectId, render.id, render.preview, provenance, 'stand-ins.mp4', asset => {
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again to attach footage.', 401);
              return { ...asset, boardVersion: store.storyboards.attachStage(projectId, render, expected, asset.versionId) };
            });
            return redirect(response, `${base}/storyboards/${target.board.id}/${saved.boardVersion}#sequence-actions`);
          }
          const saved = await pinRender(projectId, render.id, render.preview, blenderProvenance(render), undefined, asset => ({
            ...asset, boardVersion: store.storyboards.attachRender(projectId, render.storyboard, expected, asset.versionId, render.durationSeconds)
          }));
          return redirect(response, `${base}/storyboards/${render.storyboard.id}/${saved.boardVersion}#shot-${render.storyboard.shotId}`);
        }
        const recordingTarget = path.match(recordingRoute);
        if (recordingTarget) {
          const [, projectId, cutId] = recordingTarget;
          const project = store.project(projectId);
          const base = `/studio/projects/${projectId}/content`;
          back = cutId ? `${base}/cuts/${cutId}` : base;
          const details = cutId && store.content.details(projectId, cutId);
          if (!libraryFiles?.retainRecording) throw new StudioError('Studio Library storage is unavailable.', 409);
          if (method === 'GET') {
            response.setHeader('Permissions-Policy', 'microphone=(self), camera=(), display-capture=()');
            response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') +
              "; script-src 'self'; worker-src 'self'; connect-src 'self'; media-src 'self' blob:");
            const preview = cutId && reviewMedia && store.content.renders(projectId, cutId).find(item => item.preview);
            return page(response, recordingPage({ project, details, preview, voiceSeconds, sourceHash: details && pictureHash(details) }));
          }
          if (method === 'POST') {
            const recording = await readVoiceRecording(request);
            const saved = await libraryFiles.retainRecording(recording.bytes, snapshot => {
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again to save your recording.', 401);
              return store.content.saveRecording(projectId, recording, snapshot, cutId && { id: cutId,
                current: () => pictureHash(store.content.details(projectId, cutId)) === recording.sourceHash });
            });
            return canvasReply(response, { ...saved, duration: recording.duration,
              sourceHash: cutId && pictureHash(store.content.details(projectId, cutId)) });
          }
        }
        if (auditionTarget) {
          const [, projectId, id, action] = auditionTarget;
          const project = store.project(projectId);
          const base = `/studio/projects/${projectId}`;
          back = base + '/content/voice/auditions';
          const auditions = store.missions.auditions;
          if (method === 'GET' && !action) {
            const review = id && auditions.read(projectId, id);
            const character = !id && auditions.selectedLine(projectId, Object.fromEntries(url.searchParams));
            const stages = review?.request.scriptCue ? store.screenplays.speechStages(projectId, review.request.scriptCue) : [];
            const voices = (await runner.voiceOptions?.() ?? []).filter(isLocalVoice);
            response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; media-src 'self'; script-src 'self'");
            return page(response, auditionPage(project, { review, voices, character, stages, recent: auditions.recent(projectId),
              scope: store.missions.scope(projectId), canPin: Boolean(libraryFiles && reviewMedia),
              localText: runner.localTextConfigured, canRender: Boolean(reviewMedia) }));
          }
          if (method !== 'POST' || (id && !action)) throw new StudioError('Use the voice audition controls.', 405);
          const fields = await formData(request, 8192);
          const checkSession = () => {
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) {
              throw new StudioError('Sign in again before working on this audition.', 401);
            }
          };
          checkSession();
          if (action === 'direction') {
            const decision = auditions.decide(projectId, id, fields);
            return redirect(response, `${base}/decisions#decision-${decision}`);
          }
          if (action === 'download') {
            const html = await offlineAudition(auditions.read(projectId, id),
              jobId => store.content.voiceTake(projectId, jobId).audio, reviewMedia);
            checkSession();
            response.setHeader('Content-Type', 'text/html; charset=utf-8');
            response.setHeader('Content-Disposition', 'attachment; filename="gamebrain-voice-audition.html"');
            return response.end(html);
          }
          const validate = (task, input) => runner.validateTask(task, input);
          if (action === 'quest') {
            if (!reviewMedia || !libraryFiles) throw new StudioError('Connect local media and the project Library.',409);
            const selected = auditions.questPick(projectId,id,fields);
            const take = store.content.voiceTake(projectId,selected.take.id);
            if (take.audio.sha256 !== selected.take.sha256) throw new StudioError('Reopen the original reading.',409);
            checkSession();
            const saved = await pinRender(projectId,take.id,take.audio,{title:take.title,label:'Voice take',
              credit:take.voice.name,tool:voiceProviders[take.voice.provider]});
            checkSession();
            return redirect(response,selected.link+'/'+saved.versionId);
          }
          if (action === 'reuse') {
            if (!reviewMedia || !runner.draftVoice) throw new StudioError('Local speech is unavailable.', 409);
            const next = auditions.reuse(projectId, id, fields, validate);
            return redirect(response, `${base}/missions/${next}`);
          }
          if (!runner.localTextConfigured) throw new StudioError('Connect local specialist conversations first.', 409);
          const [provider, voiceId, ...extra] = (fields.voice ?? '').split(':');
          if (extra.length || !isLocalVoice({ provider, id: voiceId }) || fields.referenceId) {
            throw new StudioError('Choose a local audition voice and enter the character line.');
          }
          const take = await draftVoice(projectId, { voice: fields.voice, script: fields.script, title: 'Audition' });
          checkSession();
          const draft = auditions.draft(projectId, fields, take, validate);
          return redirect(response, `${base}/missions/${draft}`);
        }
        if (voiceTarget) {
          const [, projectId, renderId, action] = voiceTarget;
          const base = `/studio/projects/${projectId}`;
          back = `${base}/content/voice`;
          if (method === 'GET' && !renderId && url.searchParams.get('directions') === '1') {
            store.project(projectId);
            response.setHeader('Cache-Control', 'private, no-store');
            return canvasReply(response, { voices: store.missions.auditions.previousVoices(projectId) });
          }
          if (method === 'GET' && !renderId) {
            response.setHeader('Content-Security-Policy', `${response.getHeader('Content-Security-Policy')}; media-src 'self'`);
            return page(response, voiceTakesPage(store.project(projectId), await runner.voiceOptions?.() ?? [],
              store.content.voiceTakes(projectId), store.missions.scope(projectId),
              libraryFiles ? store.library.references(projectId) : [], Boolean(libraryFiles?.retainRecording)));
          }
          if (method === 'POST' && !renderId) {
            const fields = await formData(request);
            const draft = store.missions.draftVoiceTake(projectId, await draftVoice(projectId, fields));
            return redirect(response, `${base}/missions/${draft}`);
          }
          if (reviewMedia && action === 'preview' && (method === 'GET' || method === 'HEAD')) {
            return await reviewMedia.serve(request, response, store.content.voiceTake(projectId, renderId).audio);
          }
          if (reviewMedia && libraryFiles && action === 'library' && method === 'POST') {
            const take = store.content.voiceTake(projectId, renderId);
            const saved = await pinRender(projectId, take.id, take.audio, { title: take.title, label: 'Voice take',
              credit: take.voice.name, tool: voiceProviders[take.voice.provider] });
            return redirect(response, `/studio/library/assets/${saved.assetId}#version-${saved.versionId}`);
          }
        }
        if (materialsTarget) {
          const [, projectId, action, previewId] = materialsTarget;
          const project = store.project(projectId);
          back = '/studio/projects/' + projectId + '/content/materials';
          const checkSession = () => {
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) {
              throw new StudioError('Sign in again before working with materials.', 401);
            }
          };
          const show = settings => {
            checkSession();
            response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; img-src 'self'");
            const pinned = store.library.materialMaps(projectId, { focus: url.searchParams.get('map') });
            return page(response, materialsPage(project, pinned, settings));
          };
          if (method === 'GET' && !action && !previewId) return show();
          if (method === 'GET' && previewId) {
            const bytes = await polyHaven.thumbnail(previewId);
            checkSession();
            response.setHeader('Content-Type', 'image/webp');
            return response.end(bytes);
          }
          if (method === 'POST' && action === 'search') {
            const { query, page: number } = await formData(request, 2048, ['query', 'page']);
            return show({ results: await polyHaven.search(query, Number(number)) });
          }
          if (method === 'POST' && action === 'inspect') {
            const { id } = await formData(request, 128, ['id']);
            return show({ plan: await polyHaven.inspect(id) });
          }
          if (method === 'POST' && action === 'import') {
            if (!libraryFiles) throw new StudioError('The Library is unavailable on this host.', 409);
            const { id, digest, ...fields } = await formData(request, 2048);
            const selection = Object.keys(fields).map(key => {
              if (!key.startsWith('map-') || fields[key] !== 'yes') throw new StudioError('Choose listed maps only.');
              return key.slice(4);
            });
            const bundle = await polyHaven.download(id, digest, selection);
            checkSession();
            const verified = new Set();
            for (const file of bundle.files) {
              const prior = store.library.findMaterialMap(bundle.asset, file);
              if (prior) {
                await libraryFiles.verify(prior);
                verified.add(prior.id);
              }
            }
            const saved = await libraryFiles.retainGeneratedSet(bundle.files, snapshots => {
              checkSession();
              return store.library.saveMaterialMaps(projectId, bundle, snapshots, verified);
            });
            return redirect(response, back + '?map=' + saved[0].versionId + '#map-' + saved[0].versionId);
          }
        }
        if (scoreTarget) {
          back = '/studio/projects/'+scoreTarget[1]+'/content/score';
          return await serveScore(scoreTarget,{request,response,url,store,runner,libraryFiles,missionDispatch,formData,page,redirect,
            checkSession() {
              if (sessions.find(origin,request.headers.cookie)?.id!==session.id) throw new StudioError('Sign in again before scoring.',401);
            }
          });
        }
        const effect = path.match(effectRoute);
        if (effect) {
          const [, projectId, planId, scene] = effect;
          const base = '/studio/projects/' + projectId;
          const project = store.project(projectId);
          const {effects} = store.missions;
          back = base + '/content/sounds';
          const query = Object.fromEntries(url.searchParams);
          const view = scene==='scene' && method==='GET';
          const names = !planId ? ['decision','crewSource'] : view ? ['takes','review'] : scene || method === 'GET' ? ['takes'] : [];
          if (url.searchParams.size > (view?2:1) || url.searchParams.size!==Object.keys(query).length ||
              Object.keys(query).some(name => !names.includes(name))) {
            throw new StudioError('Choose one sound brief or pair.');
          }
          if (scene) {
            if (!reviewMedia || !query.takes) throw new StudioError('Choose one completed pair to rehearse.', 409);
            if (method !== 'GET' && method !== 'POST') throw new StudioError('Open the rehearsal first.', 405);
            const pair = effects.audition(projectId, planId, query.takes);
            const [first,second] = pair.takes.sounds.map(side=>side.take);
            const stamp = pairStamp(pair);
            const discussing = scene==='review';
            if (discussing && method!=='POST') throw new StudioError('Mark a moment in the scene first.',405);
            const submission = method==='POST' && (discussing ? await formData(request,8192,listeningFields) : await formData(request,128,['stamp']));
            if (submission && submission.stamp !== stamp) {
              throw new StudioError('These takes changed. Open the scene again to check both recordings.', 409);
            }
            const room = back + '/design/' + planId;
            back = room + '?takes=' + pair.takes.id;
            const action = room + '/scene?takes=' + pair.takes.id;
            const layers = { placement:pair.selected.pair === 'bell' ? 'signals' : 'turn',
              a:await verifiedRecording(first.audio, reviewMedia, 'audio/wav'),
              b:await verifiedRecording(second.audio, reviewMedia, 'audio/wav') };
            if (discussing) {
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before reviewing.',401);
              const id=effects.discuss(projectId,planId,pair.takes.id,submission,(task,input)=>runner.validateTask(task,input));
              return redirect(response,base+'/missions/'+id);
            }
            const output = view ? listeningScene({back, action, stamp}, layers,
              listeningPanel(base,room+'/review?takes='+pair.takes.id,stamp,
                effects.reviewHistory(projectId,planId,pair.takes.id),
                query.review===undefined ? undefined : effects.suggestion(projectId,pair,query.review),
                store.missions.scope(projectId),missionDispatch)) : await bellFile(layers);
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before listening.', 401);
            if (method === 'GET') {
              response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy') + "; script-src 'self'");
              return page(response,output);
            }
            response.setHeader('Content-Type', 'text/html; charset=utf-8');
            response.setHeader('Content-Disposition', 'attachment; filename="the-second-bell-sound-comparison.html"');
            return response.end(output);
          }
          const scope = store.missions.scope(projectId);
          if (method === 'GET') {
            if (!planId) return page(response, effectBriefPage(project, scope, effects.source(projectId, query),
              effects.recent(projectId), missionDispatch));
            const pair = effects.audition(projectId, planId, query.takes);
            response.setHeader('Content-Security-Policy',
              response.getHeader('Content-Security-Policy') + "; media-src 'self'; script-src 'self'");
            return page(response, effectAuditionPage(project, scope, pair, Boolean(reviewMedia && await runner.soundReady?.()), missionDispatch));
          }
          if (method === 'POST') {
            const validate = (task,input) => runner.validateTask(task,input);
            if (planId && (!reviewMedia || !await runner.soundReady?.())) throw new StudioError('Check the local Earshot installation.', 409);
            const fields = await formData(request, 8192, ['scopeId','requestId',
              ...(planId ? ['digest','seconds','seed'] : ['brief'])]);
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before starting sound work.', 401);
            const id = planId ? effects.render(projectId, planId, fields, validate)
              : effects.plan(projectId, {...fields, ...query}, validate);
            return redirect(response, base + '/missions/' + id);
          }
        }
        if (soundTarget) {
          const [, projectId, renderId, action] = soundTarget;
          const base = '/studio/projects/' + projectId;
          back = base + '/content/sounds';
          if (method === 'GET' && !renderId) {
            const project = store.project(projectId);
            const cue = key => url.searchParams.has(key) ? store.content.soundTake(projectId, url.searchParams.get(key)) : undefined;
            response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; media-src 'self'");
            return page(response, soundEffectsPage(project, Boolean(reviewMedia && await runner.soundReady?.()),
              store.content.soundTakes(projectId), store.missions.scope(projectId),
              { example: url.searchParams.get('example'), source: cue('from'), selected: cue('take'), missionDispatch }));
          }
          if (method === 'POST' && !renderId) {
            if (!runner.draftSound || !reviewMedia) throw new StudioError('Earshot is unavailable on this host.', 409);
            store.project(projectId);
            const fields = await formData(request, 4096, ['title', 'prompt', 'seconds', 'seed', 'scopeId', 'requestId']);
            const draft = store.missions.draftSoundCue(projectId, await runner.draftSound(fields), fields);
            return redirect(response, base + '/missions/' + draft);
          }
          if (reviewMedia && action === 'preview' && (method === 'GET' || method === 'HEAD')) {
            return await reviewMedia.serve(request, response, store.content.soundTake(projectId, renderId).audio);
          }
          if (reviewMedia && libraryFiles && action === 'library' && method === 'POST') {
            const cue = store.content.soundTake(projectId, renderId);
            const saved = await pinRender(projectId, cue.id, cue.audio, { title: cue.title,
              label: 'Sound effect · seed ' + cue.seed, tool: 'Earshot 1.0.0 · ' + cue.sound }, 'earshot-cue.wav');
            return redirect(response, '/studio/library/assets/' + saved.assetId + '#version-' + saved.versionId);
          }
        }
        if (musicTarget) {
          const [, projectId, renderId, action] = musicTarget;
          const base = '/studio/projects/' + projectId;
          back = base + '/content/music';
          if (method === 'GET' && !renderId) {
            const project = store.project(projectId);
            response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; media-src 'self'");
            return page(response, musicPage(project, await runner.musicReady?.() ?? false,
              store.content.musicCues(projectId), store.missions.scope(projectId)));
          }
          if (method === 'POST' && !renderId) {
            if (!runner.draftMusic || !reviewMedia) throw new StudioError('Music generation is unavailable on this host.', 409);
            store.project(projectId);
            const draft = store.missions.draftMusicCue(projectId, await runner.draftMusic(await formData(request)));
            return redirect(response, base + '/missions/' + draft);
          }
          if (reviewMedia && action === 'preview' && (method === 'GET' || method === 'HEAD')) {
            return await reviewMedia.serve(request, response, store.content.musicCue(projectId, renderId).audio);
          }
          if (reviewMedia && libraryFiles && action === 'library' && method === 'POST') {
            const cue = store.content.musicCue(projectId, renderId);
            const saved = await pinRender(projectId, cue.id, cue.audio, { title: cue.title, label: 'Generated music',
              tool: 'Google ' + cue.model }, 'lyria-music.mp3');
            return redirect(response, '/studio/library/assets/' + saved.assetId + '#version-' + saved.versionId);
          }
        }
        if (blenderModelsTarget) {
          const [, projectId, modelId, operation] = blenderModelsTarget;
          back = `/studio/projects/${projectId}/content/models`;
          if (method === 'GET' && !operation) {
            return page(response, blenderModelsPage(store.project(projectId), store.content.blenderSources(projectId),
              store.content.blenderModels(projectId), store.missions.scope(projectId), store.library.pinnedSomaMotions(projectId)));
          }
          if (!libraryFiles) throw new StudioError('Blender model storage is unavailable on this host.', 409);
          if (method === 'POST' && !operation) {
            if (!runner.validateTask) throw new StudioError('Configure the native Blender Build Specialist on this host.', 409);
            const input = store.content.blenderModelRequest(projectId, await formData(request));
            runner.validateTask({ agentId: blenderModelSpecialist.id, action: 'build' }, { blenderModel: input });
            const id = store.missions.draftBlenderModel(projectId, input);
            return redirect(response, `/studio/projects/${projectId}/missions/${id}`);
          }
          if (operation === 'download' && (method === 'GET' || method === 'HEAD')) {
            const model = store.content.blenderModel(projectId, modelId);
            return await libraryFiles.serve(request, response, model.snapshot, false);
          }
          if (method === 'POST' && operation === 'library') {
            const model = store.content.blenderModel(projectId, modelId);
            await libraryFiles.verify(model.snapshot);
            const { credit, rights, source } = model.source;
            const saved = store.library.saveRender(projectId, model.id, model.snapshot,
              { title: model.title, label: 'GLB export', tool: `Blender ${model.blender.version}`, credit, rights, source }, model.snapshot);
            return redirect(response, `/studio/library/assets/${saved.assetId}#version-${saved.versionId}`);
          }
        }
        if (tripoModelsTarget) {
          const [, projectId, modelId, operation] = tripoModelsTarget;
          const base = '/studio/projects/' + projectId;
          back = base + '/content/tripo';
          if (method === 'GET' && !operation) {
            return page(response, tripoModelsPage(store.project(projectId), await runner.tripoReady?.() ?? false,
              store.content.tripoModels(projectId), store.missions.scope(projectId)));
          }
          if (!libraryFiles) throw new StudioError('Model storage is unavailable on this host.', 409);
          if (method === 'POST' && !operation) {
            if (!runner.draftTripo) throw new StudioError('Tripo generation is unavailable on this host.', 409);
            store.project(projectId);
            const draft = store.missions.draftTripoModel(projectId, await runner.draftTripo(await formData(request)));
            return redirect(response, base + '/missions/' + draft);
          }
          if (operation === 'download' && (method === 'GET' || method === 'HEAD')) {
            const model = store.content.tripoModel(projectId, modelId);
            return await libraryFiles.serve(request, response, model.snapshot, false);
          }
          if (method === 'POST' && operation === 'library') {
            const model = store.content.tripoModel(projectId, modelId);
            await libraryFiles.verify(model.snapshot);
            const saved = store.library.saveRender(projectId, model.id, model.snapshot,
              { title: model.title, label: 'Tripo GLB', tool: 'Tripo ' + model.version }, model.snapshot);
            return redirect(response, '/studio/library/assets/' + saved.assetId + '#version-' + saved.versionId);
          }
        }
        if (higgsfieldTarget) {
          const [, projectId, shotId, action] = higgsfieldTarget;
          const base = '/studio/projects/' + projectId;
          back = base + '/content/higgsfield';
          if (method === 'GET' && !action) {
            const project = store.project(projectId);
            response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; media-src 'self'");
            return page(response, higgsfieldShotsPage(project, await runner.higgsfieldReady?.() ?? false,
              store.content.higgsfieldShots(projectId), store.missions.scope(projectId)));
          }
          if (method === 'POST' && !action) {
            if (!runner.draftHiggsfield || !reviewMedia) throw new StudioError('Higgsfield footage is unavailable on this host.', 409);
            store.project(projectId);
            const draft = store.missions.draftHiggsfieldShot(projectId, await runner.draftHiggsfield(await formData(request)));
            return redirect(response, base + '/missions/' + draft);
          }
          if (reviewMedia && action === 'preview' && (method === 'GET' || method === 'HEAD')) {
            return await reviewMedia.serve(request, response, store.content.higgsfieldShot(projectId, shotId).preview);
          }
          if (reviewMedia && libraryFiles && action === 'library' && method === 'POST') {
            const shot = store.content.higgsfieldShot(projectId, shotId);
            const saved = await pinRender(projectId, shot.id, shot.preview, { title: shot.title, label: 'Higgsfield shot',
              tool: shot.model ? 'Higgsfield · ' + shot.model : 'Higgsfield API import' }, 'higgsfield-shot.mp4');
            return redirect(response, '/studio/library/assets/' + saved.assetId + '#version-' + saved.versionId);
          }
        }
        const lessonTarget = path.match(cameraLessonRoute);
        if (lessonTarget && method === 'POST') {
          const [, projectId] = lessonTarget;
          back = path.slice(0, -'/practice'.length);
          const { scopeId } = await formData(request, 512, ['scopeId']);
          const { missions } = store;
          missions.cameraLessonScope(projectId, scopeId);
          const toMission = id => `/studio/projects/${projectId}/missions/${id}`;
          const prior = missions.cameraLesson(projectId);
          if (prior) return redirect(response, toMission(prior.id));
          if (!runner.prepareCameraLesson || !runner.validateTask) throw new StudioError('Configure Blender on the Studio host first.', 409);
          const saved = await runner.prepareCameraLesson((version, snapshot) => {
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
            return missions.startCameraLesson(projectId, scopeId, version, snapshot, (task, input) => runner.validateTask(task, input));
          });
          return redirect(response, toMission(saved.missionId));
        }
        const blenderTarget = path.match(blenderShotsRoute);
        if (blenderTarget) {
          const [, projectId] = blenderTarget;
          back = path;
          const fields = method === 'POST' ? await formData(request) : Object.fromEntries(url.searchParams);
          const followup = storyboardShot(projectId, fields);
          if (method === 'GET') {
            response.setHeader('Content-Security-Policy', `${response.getHeader('Content-Security-Policy')}; media-src 'self'`);
            if (url.searchParams.has('rehearsal') && (url.searchParams.size !== 1 || !fields.rehearsal)) {
              throw new StudioError('Choose one saved camera rehearsal.');
            }
            const rehearsal = fields.rehearsal ? store.library.rehearsals.preview(projectId, fields.rehearsal) : null;
            return page(response, blenderShotsPage(store.project(projectId), store.content.blenderSources(projectId),
              store.content.blenderRenders(projectId), store.missions.scope(projectId), followup,
              !followup && fields.sequence ? store.library.cameraSequencePreview(projectId, fields.sequence) : null,
              !followup && fields.sequence ? store.content.filmScores(projectId) : [],
              !followup && !fields.sequence && !rehearsal && { available: Boolean(runner.prepareCameraLesson),
                mission: store.missions.cameraLesson(projectId)?.id }, rehearsal));
          }
          if (followup && fields.renderFilm) throw new StudioError('Choose a storyboard preview or a complete film.');
          const shot = fields.renderFilm === 'yes' ? store.content.blenderFilm(projectId, fields)
            : store.content.blenderShot(projectId, followup ? { ...fields, title: followup.shot.title, format: followup.board.format } : fields);
          if (followup) {
            const { board, shot: selected } = followup;
            shot.storyboard = { id: board.id, version: board.version, shotId: selected.id };
          }
          runner.validateTask?.({ agentId: blenderSpecialist.id, action: 'render' }, { blenderShot: shot });
          const missionId = store.missions.draftBlenderShot(projectId, shot);
          return redirect(response, `/studio/projects/${projectId}/missions/${missionId}`);
        }
        const soundRoom = path.match(soundRoomRoute);
        if (soundRoom) {
          const [, projectId, renderId, takeId] = soundRoom;
          const missions = store.missions;
          const discussion = id => missions.soundDiscussion(projectId, renderId, takeId, id);
          const query = url.searchParams;
          if (method === 'GET' && query.has('recordings')) {
            return canvasReply(response, missions.soundCandidates(projectId, renderId, takeId));
          }
          if (method === 'GET' && query.has('feed')) {
            return canvasReply(response, discussion(query.get('discussion')));
          }
          if (!reviewMedia) throw new StudioError('Check the Studio recordings.', 409);
          const pair = missions.soundPair(projectId, renderId, takeId);
          const recording = (key, candidateId) => {
            if (key === 'C' && candidateId) {
              const saved = missions.soundCandidate(projectId, renderId, takeId, candidateId);
              return store.content.render(projectId, saved.renderId);
            }
            if (key !== 'A' && key !== 'B') throw new StudioError('Choose A or B.');
            return store.content.render(projectId, pair[key].renderId);
          };
          const canPin = webBuilds && libraryFiles;
          if (method === 'GET' && query.has('listen')) {
            const render = recording('C', query.get('candidate'));
            const html = await soundComparison(pair.A, pair.B, reviewMedia, missions.stageSoundSource(projectId, render.id));
            response.setHeader('Content-Type', 'text/html; charset=utf-8');
            response.setHeader('Content-Disposition', 'attachment; filename="gamebrain-three-takes.html"');
            return response.end(html);
          }
          if (method === 'GET' && (query.has('trial') || query.has('offline'))) {
            const key = query.get('take');
            const render = recording(key, query.get('candidate'));
            const options = query.has('offline') ? { recording: await verifiedRecording(render.preview, reviewMedia) } : { embedded: true };
            const trial = sceneRehearsal(projectId, render, options);
            response.setHeader('Content-Security-Policy', trial.policy);
            if (options.recording) response.setHeader('Content-Disposition', `attachment; filename="signal-keeper-${key}.html"`);
            return page(response, trial.html);
          }
          if (method === 'GET') {
            const scope = missions.scope(projectId);
            const review = query.get('take') === 'B' && !query.has('discussion') ? null : discussion(query.get('discussion'));
            response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') +
              "; script-src 'self'; connect-src 'self'; media-src 'self'; frame-src 'self'");
            return page(response, soundRoomPage(store.project(projectId), path, pair.evidence,
              { A: recording('A'), B: recording('B') }, canPin ? store.cinematicGames(projectId) : [], review,
              runner.localTextConfigured && canConsultSpecialists(scope) ? scope : null,
              runner.stageConfigured && canRenderCut(scope)));
          }
          if (method !== 'POST') throw new StudioError('Use the rehearsal controls.', 405);
          const fields = await formData(request, 8192);
          if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
          if (fields.intent === 'pin' && canPin) {
            const render = recording(fields.take, fields.candidateId);
            if (render.id !== fields.renderId) throw new StudioError('Review the selected take before pinning.', 409);
            return await pinGameScene({ render, fields, games: store.cinematicGames(projectId), reviewed: [],
              request, response, session, origin });
          }
          if (!runner.localTextConfigured) throw new StudioError('Connect a local model to ask the team.', 409);
          if (fields.intent === 'approve' && fields.missionId) {
            const draft = discussion(fields.missionId);
            if (!draft?.reviewKey || fields.reviewed !== draft.reviewKey || (draft.revision && !runner.stageConfigured)) {
              throw new StudioError('Check this discussion, local tools and permissions again.', 409);
            }
            missions.authorize(projectId, draft.id, 'mission', fields.reviewed);
            return canvasReply(response, discussion(draft.id));
          }
          if (fields.intent !== 'ask' && !(fields.intent === 'revise' && runner.stageConfigured)) {
            throw new StudioError('Choose an available rehearsal action.');
          }
          const id = missions.draftSoundReview(projectId, renderId, takeId, fields, (task, input) => runner.validateTask(task, input));
          return canvasReply(response, { ...discussion(id), nextId: randomUUID() }, 201);
        }
        const soundTake = path.match(soundTakeRoute);
        if (soundTake) {
          const [, projectId, renderId] = soundTake;
          const missions = store.missions;
          const report = id => missions.stageSoundTake(projectId, renderId, id);
          if (method === 'GET' && url.searchParams.has('download')) {
            const take = report(url.searchParams.get('mission') ?? '');
            if (!take.recording || !reviewMedia) throw new StudioError('Finish rendering B before downloading.', 409);
            const html = await soundComparison(missions.stageSoundSource(projectId, renderId),
              missions.stageSoundSource(projectId, take.recording.id), reviewMedia);
            response.setHeader('Content-Type', 'text/html; charset=utf-8');
            response.setHeader('Content-Disposition', 'attachment; filename="gamebrain-sound-comparison.html"');
            return response.end(html);
          }
          if (method === 'GET' && url.searchParams.has('mission')) {
            return canvasReply(response, report(url.searchParams.get('mission')));
          }
          const original = missions.stageSoundSource(projectId, renderId);
          const configured = runner.stageConfigured && reviewMedia;
          if (method === 'GET') {
            const scope = missions.scope(projectId);
            const crew = original.crew;
            return canvasReply(response, { requestIds: { start: randomUUID(), middle: randomUUID(), late: randomUUID() }, scopeId: scope?.id,
              mode: configured && canRenderCut(scope) ? scope.mode : null,
              ...(crew && { editor: crew.editor, proposal: crew.shots[original.index] }),
              takes: missions.recentSoundTakes(projectId, renderId) });
          }
          if (method !== 'POST') throw new StudioError('Use the sound comparison controls.', 405);
          const fields = await formData(request, 2048);
          if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
          if (!configured) throw new StudioError('Check the Studio rendering tools.', 409);
          if (fields.intent === 'approve') {
            const draft = report(fields.missionId);
            if (!draft.reviewKey || draft.reviewKey !== fields.reviewed) {
              throw new StudioError('Reopen this comparison and check the mission and permissions.', 409);
            }
            missions.authorize(projectId, draft.id, 'mission', fields.reviewed);
            return canvasReply(response, report(draft.id));
          }
          if (fields.intent !== 'sound') throw new StudioError('Choose the timing to render.');
          const id = missions.draftPlanStage(projectId, original.planId, fields,
            (task, input) => runner.validateTask(task, input), renderId);
          return canvasReply(response, report(id), 201);
        }
        const stage = path.match(planStageRoute);
        if (stage) {
          const [, projectId, planId] = stage;
          const configured = Boolean(runner.stageConfigured && reviewMedia);
          const scope = store.missions.scope(projectId);
          back = path;
          if (method === 'GET') {
            const study = store.missions.planStage(projectId, planId, url.searchParams.get('mission'));
            let placement = false;
            const draft = store.playableFilms.draft(projectId);
            if (study.request?.intent === 'scenes' && study.renders) {
              try {
                stagePlacements(study.plan, draft, study.renders);
                placement = !draft || draft.scenes.some(scene => !scene.renderId);
              } catch (error) { if (!(error instanceof StudioError)) throw error; }
            }
            response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; script-src 'self'; media-src 'self'");
            return page(response, planStagePage(store.project(projectId), study, {
              configured, placement, scope, canPlan: runner.localTextConfigured && canConsultSpecialists(scope),
              otherDraft: study.plan.choiceId && draft && draft.direction?.choiceId !== planId,
              offerPlan: Boolean(study.plan.choiceId && !scope && prototypeWorkspace && runner.localTextConfigured &&
                typeof runner.validateTask === 'function'),
              canRender: canRenderCut(scope), setup: (scope || prototypeWorkspace) && store.missions.productionSetup(projectId, 'film')
            }));
          }
          if (method !== 'POST') throw new StudioError('Use the rehearsal controls.', 405);
          const fields = await formData(request, 8192);
          if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
          const planning = !url.searchParams.has('access') && fields.intent === 'team';
          if (planning ? !runner.localTextConfigured : !configured) {
            throw new StudioError('Reopen the stage and check the configured tools.', 409);
          }
          if (url.searchParams.has('access')) {
            const selected = url.searchParams.get('mission');
            store.missions.planStage(projectId, planId, selected);
            await allowProduction(request, session, projectId, 'film', fields);
            return redirect(response, path + (selected ? '?mission=' + selected : ''));
          }
          let planningWorkspace;
          if (planning && fields.allow === 'plan') {
            if (scope || fields.scopeId !== '' || !prototypeWorkspace || typeof runner.validateTask !== 'function' ||
                !store.playableFilms.choices.get(projectId, planId)) {
              throw new StudioError('Reopen your rehearsal and review the project permissions.', 409);
            }
            const directory = join(prototypeWorkspace, projectId);
            await mkdir(directory, { recursive: true, mode: 0o700 });
            planningWorkspace = await resolveWorkspace(directory);
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
          }
          const id = store.missions.draftPlanStage(projectId, planId, fields,
            (task, input) => runner.validateTask(task, input), undefined, planningWorkspace);
          return redirect(response, '/studio/projects/' + projectId + '/missions/' + id);
        }
        const playableFilm = path.match(playableFilmRoute);
        if (playableFilm) {
          const [, projectId, operation] = playableFilm;
          const projectBase = `/studio/projects/${projectId}`;
          back = `${projectBase}/content/playable-film`;
          const query = url.searchParams;
          if (operation === 'opening') {
            if (method !== 'POST' || query.size) throw new StudioError('Use the private opening form.', 405);
            const fields = await formData(request, 8192);
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
            const id = store.playableFilms.choices.start(projectId, fields);
            return redirect(response, back + '/stage/' + id);
          }
          let plan;
          let checkNote;
          if (query.has('checkNote')) {
            const note = store.canvasNote(projectId, query.get('checkNote'));
            if (operation || query.size !== 1 || !note?.teamCheck || note.source !== 'web' ||
                !store.missions.teamChecks.open(projectId, note.teamCheck.id).film) {
              throw new StudioError('Open the change from a playable film check.', 409);
            }
            checkNote = note;
            back += '?checkNote=' + note.brief_id;
          }
          const outcome = query.has('outcome') && filmNote(store, projectId, query.get('outcome'));
          if (outcome) {
            if (operation || [...query.keys()].some(key => key !== 'outcome')) {
              throw new StudioError('Open the outcome note separately from other film edits.');
            }
            outcome.experiment = store.releaseExperiment(projectId, outcome.brief_id);
            back += '?outcome=' + outcome.brief_id;
          }
          const fromPlan = query.get('fromPlan');
          if (query.has('fromPlan') && (!fromPlan || operation || query.has('mission') || query.has('option') ||
              query.has('render') || query.has('version') || query.has('finding'))) {
            throw new StudioError('Open the chosen Canvas plan separately from other film edits.');
          }
          const direction = fromPlan ? store.missions.playableProposal(projectId, fromPlan) : undefined;
          if (query.has('stage') && (!direction || method !== 'GET')) throw new StudioError('Open the saved stage separately.');
          if (operation === 'paths' || query.has('mission') || query.has('option')) {
            if (!reviewMedia || !webBuilds) throw new StudioError('Playable film storage is unavailable on this host.', 409);
            if (query.has('finding') || query.has('render') || query.has('version') || operation === 'screen') {
              throw new StudioError('Open a film proposal separately from other edits.');
            }
            if (operation === 'paths' && method === 'POST' && !query.has('mission') && !query.has('option')) {
              if (!runner.localTextConfigured || typeof runner.validateTask !== 'function') {
                throw new StudioError('Configure a local text model for the film team.', 409);
              }
              const id = store.missions.draftFilmPaths(projectId, await formData(request), (task, input) => runner.validateTask(task, input));
              return redirect(response, projectBase + '/missions/' + id);
            }
            if (method !== 'GET') throw new StudioError('Open the film proposal before editing.', 405);
            const missionId = query.get('mission');
            const key = query.get('option');
            if (!missionId || (operation === 'paths' ? key !== null : !['A', 'B'].includes(key))) {
              throw new StudioError('Choose a film team mission and a valid option.');
            }
            const comparison = store.missions.filmPaths(projectId, missionId);
            if (operation === 'paths') return page(response, filmPathsPage(projectId, comparison));
            plan = { missionId, key, ...comparison[key] };
          }
          if (operation === 'rehearse') {
            if (method !== 'GET') {
              response.setHeader('Allow', 'GET');
              throw new StudioError('Method not allowed.', 405);
            }
            if (!reviewMedia) throw new StudioError('Playable film media is unavailable on this host.', 409);
            const film = store.playableFilms.rehearse(projectId, plan?.graph.version ?? query.get('version'), plan?.links);
            response.setHeader('Content-Security-Policy', `${response.getHeader('Content-Security-Policy')}; script-src 'self'; media-src 'self'`);
            return page(response, filmRehearsalPage(projectId, film, plan));
          }
          const findingId = url.searchParams.get('finding');
          let finding;
          if (findingId) {
            const baseline = store.workbench.baseline(projectId, findingId);
            if (!baseline?.film?.failure) throw new StudioError('Choose a finding from a failed playable film check.', 409);
            finding = { id: findingId, failure: baseline.film.failure, profile: baseline.profile };
            back += '?finding=' + findingId;
          }
          if (operation === 'screen') {
            if (method !== 'POST') {
              response.setHeader('Allow', 'POST');
              throw new StudioError('Method not allowed.', 405);
            }
            if (!runner.filmScreeningConfigured || !reviewMedia || !webBuilds) {
              throw new StudioError('Configure playable film storage and Chromium on the Studio host.', 409);
            }
            const fields = await formData(request);
            const source = store.playableFilms.freezeScreening(projectId, fields.version);
            const id = store.missions.draftFilmScreening(projectId, { ...fields, findingId: finding?.id }, source);
            return redirect(response, projectBase + '/missions/' + id);
          }
          if (method === 'GET') {
            const renderId = url.searchParams.get('render');
            const incoming = renderId ? store.content.render(projectId, renderId) : undefined;
            response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') +
              "; script-src 'self'; connect-src 'self'; media-src 'self'");
            const draft = plan?.graph ?? store.playableFilms.draft(projectId);
            if (direction?.choiceId && draft && draft.direction?.choiceId !== direction.choiceId) {
              throw new StudioError('A different draft is open. Return to the film editor to keep your changes.', 409);
            }
            const renders = store.content.renders(projectId);
            if (!draft && !query.size) {
              const idea = store.studioIdea(projectId, 'interactive');
              if (idea) return page(response, firstChoicePage(store.project(projectId),
                idea, store.playableFilms.choices.list(projectId), renders.length > 0));
            }
            let placements;
            if (query.has('stage')) {
              const study = store.missions.planStage(projectId, fromPlan, query.get('stage'));
              placements = stagePlacements(direction, draft, study.renders);
            }
            const team = !plan && !direction && draft && !incoming && !finding && { scope: store.missions.scope(projectId),
              configured: runner.localTextConfigured, recent: store.missions.recentFilmPaths(projectId, draft.version) };
            return page(response, playableFilmPage(store.project(projectId), draft,
              renders, Boolean(reviewMedia && webBuilds), finding, incoming,
              runner.filmScreeningConfigured ? store.missions.scope(projectId) ?? null : undefined, team, plan, direction, outcome, checkNote, placements));
          }
          const fields = await formData(request);
          const forReview = fields.intent === 'review';
          if (!forReview && fields.intent !== 'save') throw new StudioError('Choose Save draft or Create private revision.');
          if (forReview && (!reviewMedia || !webBuilds)) throw new StudioError('Playable film storage is unavailable on this host.', 409);
          const revisionLabel = forReview ? required(fields.revision, 'Revision label', 80) : null;
          const reviewNotes = fields.notes?.trim() ? required(fields.notes, 'Review notes', 2400) : '';
          const draft = store.playableFilms.save(projectId, fields, forReview, direction);
          if (!forReview) return redirect(response, back);
          const revisionId = await assemblePlayableFilm(draft, { webBuilds, reviewMedia }, build =>
            store.addRevision(projectId, { label: revisionLabel, destination: 'browser',
              notes: reviewNotes || 'Playable film with ' + build.playableFilm.scenes + ' scenes.' },
            null, null, build, null, { filmDraftVersion: draft.version }));
          if (checkNote) {
            const { id, observation } = checkNote.teamCheck;
            return redirect(response, projectBase + '/canvas?check=' + id + '&candidate=' + revisionId +
              (observation ? '&observation=' + observation : ''));
          }
          return redirect(response, finding ? `${projectBase}/workbench/${finding.id}?revision=${revisionId}#retests`
            : `${projectBase}/revisions/${revisionId}/play` + (outcome ? '?outcome=' + outcome.brief_id : ''));
        }
        const flowTarget = path.match(googleFlowRoute);
        if (flowTarget) {
          const [, projectId] = flowTarget;
          const project = store.project(projectId);
          back = path;
          if (method === 'GET') {
            return page(response, flowMediaPage(project, Boolean(libraryFiles && await flow?.ready()), store.library.flowImports(projectId)));
          }
          if (method === 'POST') {
            if (!flow || !libraryFiles) throw new StudioError('Flow imports are unavailable on this host.', 409);
            const saved = await flow.receive(request, (input, media, metadata) => libraryFiles.retainFilePair(media, metadata,
              (snapshot, sidecar) => store.library.saveFlowImport(projectId, input, snapshot, sidecar)));
            return redirect(response, path + '#flow-' + saved.versionId);
          }
        }
        const earthTarget = path.match(googleEarthRoute);
        if (earthTarget) {
          const [, projectId] = earthTarget;
          const project = store.project(projectId);
          back = path;
          if (method === 'GET') {
            response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; script-src 'self'");
            return page(response, earthCamerasPage(project, Boolean(earth && libraryFiles), store.library.earthCameras(projectId)));
          }
          if (method === 'POST') {
            if (!earth || !libraryFiles) throw new StudioError('Configure native Blender on the Studio host to import Earth Studio cameras.', 409);
            const saved = await earth(request, (input, scene, source, receipt) => libraryFiles.retainFilePair(scene, source,
              (blend, tracking) => store.library.saveEarthCamera(projectId, input, blend, tracking, receipt)));
            return redirect(response, path + '#earth-' + saved.versionId);
          }
        }
        const terrainTarget = path.match(terrainRoute);
        if (terrainTarget) {
          const [, projectId] = terrainTarget;
          const project = store.project(projectId);
          const requested = url.searchParams.get('source');
          const source = ['procedural', ...terrainDownloadModes].includes(requested) ? requested : 'elevation';
          const cameraSelection = url.searchParams.get('camera');
          const terrainQuery = new URLSearchParams(source === 'elevation' ? {} : { source });
          if (cameraSelection) terrainQuery.set('camera', cameraSelection);
          back = path + (terrainQuery.size ? '?' + terrainQuery : '');
          const ready = Boolean(libraryFiles && await terrain?.ready());
          if (method === 'GET') {
            const region = loadTerrainTiles(store.library, projectId, url.searchParams.getAll('region'), maxLandscapeTiles);
            const tile = source === 'procedural' && (url.searchParams.get('tile') || region[0]?.id);
            const recipe = tile ? store.library.pinnedTerrain(projectId, tile).receipt : null;
            if (recipe && recipe.source.kind !== 'procedural') throw new StudioError('Select a generated terrain recipe.');
            const camera = recipe ? recipe.camera?.sceneVersion : cameraSelection;
            if (ready) response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; script-src 'self'; connect-src 'self'");
            return page(response, terrainPage(project, ready, store.library.pinnedEarthCameras(projectId),
              store.library.terrains(projectId), camera, source, recipe, region));
          }
          if (method === 'POST') {
            if (!ready) throw new StudioError('Configure native Blender and Python with Rasterio on the Studio host.', 409);
            const { mode, tiles } = await terrain.receive(request, projectId, built => libraryFiles.retainTerrainRegion(built,
              snapshots => store.library.saveTerrainRegion(projectId, snapshots)));
            const query = new URLSearchParams();
            if (mode !== 'elevation') query.set('source', mode);
            if (tiles.length > 1) {
              for (const tile of tiles) query.append('region', tile.versionId);
              return redirect(response, path + '?' + query + '#terrain-region');
            }
            if (mode === 'procedural') query.set('tile', tiles[0].versionId);
            return redirect(response, path + (query.size ? '?' + query : '') + '#terrain-' + tiles[0].versionId);
          }
        }
        const cityTarget = path.match(cityRoute);
        if (cityTarget) {
          const [, projectId] = cityTarget;
          const project = store.project(projectId);
          back = path;
          const ready = Boolean(libraryFiles && await city?.ready());
          function districtEditor(versions, selected, generate, preview, reuse) {
            const region = loadTerrainTiles(store.library, projectId, versions, maxLandscapeTiles);
            return page(response, cityPage(project, ready, store.library.pinnedTerrains(projectId),
              store.library.cities(projectId), selected, region, { generate, preview, reuse }));
          }
          if (method === 'GET') {
            const reuse = url.searchParams.get('reuse');
            if (reuse) {
              const { receipt } = store.library.pinnedCity(projectId, reuse);
              if (!receipt.source.generation) throw new StudioError('Choose a generated city district to reuse.', 409);
              const versions = [receipt.terrain, ...(receipt.companions ?? [])].map(tile => tile.sceneVersion);
              return districtEditor(versions, null, true, null, receipt);
            }
            return districtEditor(url.searchParams.getAll('region'), url.searchParams.get('terrain'),
              url.searchParams.get('source') === 'procedural');
          }
          if (method === 'POST') {
            if (!ready) throw new StudioError('Configure native Blender and Python with Shapely on the Studio host.', 409);
            const saved = await city.receive(request, projectId, (input, scene, kit, receipt) => libraryFiles.retainFilePair(scene, kit,
              (blend, bundle) => store.library.saveCity(projectId, input, blend, bundle, receipt)));
            if (saved.preview) {
              const { terrainVersion, companionVersions } = saved.preview.input;
              return districtEditor([terrainVersion, ...companionVersions], null, true, saved.preview);
            }
            return redirect(response, path + '#city-' + saved.versionId);
          }
        }
        if (nedoTarget) {
          const [, projectId, operation, job, output, sceneVersion, reuse] = nedoTarget;
          const project = store.project(projectId);
          const base = `/studio/projects/${projectId}`;
          back = base + '/content/deformation';
          const configured = Boolean(libraryFiles && nedo);
          if (sceneVersion) {
            if (['godot', 'unity', 'unreal'].includes(reuse)) {
              const engine = { godot: 'Godot', unity: 'Unity', unreal: 'Unreal' }[reuse];
              const stage = { godot: stageGodotFitting, unity: stageUnityFitting, unreal: stageUnrealFitting }[reuse];
              if (method !== 'GET') throw new StudioError(`Download the ${engine} project from its saved fitting.`, 405);
              if (!libraryFiles || !environmentScratchRoot) throw new StudioError(`${engine} fitting downloads are unavailable on this host.`, 409);
              const source = store.library.nedoLiveSource(projectId, sceneVersion);
              const target = downloadTarget(reuse, url.searchParams);
              return await stage({ source, libraryFiles, scratchRoot: environmentScratchRoot, ...target }, async file => {
                if (sessions.find(origin, request.headers.cookie)?.id !== session.id) {
                  throw new StudioError(`Sign in again before downloading the ${engine} project.`, 401);
                }
                const current = store.library.nedoLiveSource(projectId, sceneVersion);
                if (current.kit.id !== source.kit.id || current.kit.sha256 !== source.kit.sha256) {
                  throw new StudioError(`The pinned fitting changed while the ${engine} project was assembled.`, 409);
                }
                response.setHeader('Content-Type', 'application/zip');
                response.setHeader('Content-Disposition', `attachment; filename="${reuse}-garment-fitting.zip"`);
                await pipeline(createReadStream(file), response);
              });
            }
            if (method !== 'POST') throw new StudioError('Method not allowed.', 405);
            if (!libraryFiles) throw new StudioError('Deformation storage is unavailable on this host.', 409);
            if (reuse === 'live') {
              if (!webBuilds || !environmentScratchRoot) throw new StudioError('Browser builds are unavailable on this host.', 409);
              const label = required((await formData(request)).label, 'Revision label', 80);
              const source = store.library.nedoLiveSource(projectId, sceneVersion);
              const revision = await stageLiveFitting({ source, libraryFiles, webBuilds, scratchRoot: environmentScratchRoot }, build => {
                if (sessions.find(origin, request.headers.cookie)?.id !== session.id) {
                  throw new StudioError('Sign in again before creating the browser revision.', 401);
                }
                const current = store.library.nedoLiveSource(projectId, sceneVersion);
                if (current.kit.id !== source.kit.id || current.kit.sha256 !== source.kit.sha256) {
                  throw new StudioError('The pinned fitting changed while the browser build was assembled.', 409);
                }
                return store.addRevision(projectId, { label, destination: 'browser',
                  notes: 'Live cloth on the sampled body proxy from the pinned NeDO fitting.' }, null, null, build);
              });
              return redirect(response, `${base}/revisions/${revision}/play`);
            }
            await pinNedoAnimation({ library: store.library, libraryFiles, projectId, sceneVersion, scratchRoot: environmentScratchRoot });
            return redirect(response, back + '#nedo-' + sceneVersion);
          }
          if (job) {
            if (!libraryFiles) throw new StudioError('Deformation storage is unavailable on this host.', 409);
            const result = store.content.nedoSimulation(projectId, job);
            if (['blend', 'cache'].includes(output) && (method === 'GET' || method === 'HEAD')) {
              return await libraryFiles.serve(request, response, result[output], false);
            }
            if (output === 'library' && method === 'POST') {
              await Promise.all([libraryFiles.verify(result.blend), libraryFiles.verify(result.cache)]);
              const saved = store.library.saveNedo(projectId, result.input, result.blend, result.cache, result.receipt);
              return redirect(response, back + '#nedo-' + saved.versionId);
            }
            throw new StudioError('Method not allowed.', 405);
          }
          if (['generate', 'generate-assets'].includes(operation) && method === 'POST') {
            if (!configured || !nedoRunner) throw new StudioError('Configure the local NeDO solver and Blender on the Studio host.', 409);
            const scope = store.missions.scope(projectId);
            if (!scope?.agents.includes(nedoSpecialist.id) || !scope.actions.includes('build')) {
              throw new StudioError('Allow Build for the Cloth and Deformation Specialist in this project’s mission scope.', 409);
            }
            const fields = await formData(request);
            if (fields.scopeId !== scope.id) throw new StudioError('Review the current mission scope before submitting a NeDO simulation.', 409);
            const input = await (operation === 'generate-assets' ? nedoRunner.draftAssets(projectId, fields) : nedoRunner.draft(projectId, fields));
            return redirect(response, `${base}/missions/${store.missions.draftNedoSimulation(projectId, input, fields)}`);
          }
          if (operation) throw new StudioError('Method not allowed.', 405);
          if (method === 'GET') {
            const recipes = await nedoRunner?.recipeNames(projectId);
            const garmentAssets = nedoRunner?.canPrepareAssets
              ? store.library.browserAssets(projectId).filter(asset => /\.glb$/iu.test(asset.filename) && asset.size <= nedoSurfaceLimit) : undefined;
            return page(response, nedoPage(project, configured, store.library.nedoRuns(projectId), {
              recipes, garmentAssets, scope: store.missions.scope(projectId), simulations: store.content.nedoSimulations(projectId),
              liveBuilds: Boolean(libraryFiles && webBuilds && environmentScratchRoot),
              fittingExports: Boolean(libraryFiles && environmentScratchRoot)
            }));
          }
          if (method === 'POST') {
            if (!configured) throw new StudioError('Configure Blender 4.4 or later with Alembic on the Studio host.', 409);
            const saved = await nedo.receive(request, (input, scene, kit, receipt) => libraryFiles.retainFilePair(scene, kit,
              (blend, bundle) => store.library.saveNedo(projectId, input, blend, bundle, receipt)));
            return redirect(response, path + '#nedo-' + saved.versionId);
          }
        }
        if (environmentTarget) {
          const [, projectId, versionId, engine] = environmentTarget;
          const project = store.project(projectId);
          const base = '/studio/projects/' + projectId;
          back = base + '/content/environment';
          const configured = Boolean(libraryFiles && environmentScratchRoot);
          if (versionId) back += '?timeline=' + versionId;
          if (engine === 'course-map') {
            if (!['GET', 'HEAD'].includes(method)) throw new StudioError('Open the course map from a saved environment.', 405);
            if (!configured) throw new StudioError('Configure the Studio Library to open a course map.', 409);
            const selection = store.library.pinnedEnvironment(projectId, versionId);
            if (!selection.timeline.geography?.flightMap) throw new StudioError('This environment has no relief map.', 404);
            const image = await withPinnedEnvironment({ selection, libraryFiles, scratchRoot: environmentScratchRoot },
              ({ directory }) => readFile(join(directory, 'flight-map.png')));
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again to open the map.', 401);
            if (store.library.pinnedEnvironment(projectId, versionId).kit.sha256 !== selection.kit.sha256) {
              throw new StudioError('Reopen the saved map.', 409);
            }
            response.setHeader('Content-Type', 'image/png');
            response.setHeader('Content-Length', image.length);
            return response.end(method === 'HEAD' ? undefined : image);
          }
          if (engine === 'direct') {
            if (method !== 'POST') throw new StudioError('Direct a weather pass from a saved environment.', 405);
            if (!configured || typeof runner.validateTask !== 'function') throw new StudioError('Configure Library and a local text model.', 409);
            const { scopeId, requestId, direction } = await formData(request);
            const id = store.missions.draftWeatherPass(projectId, { versionId, scopeId, requestId, direction },
              (task, input) => runner.validateTask(task, input));
            return redirect(response, `${base}/missions/${id}`);
          }
          if (engine === 'unity' || engine === 'unreal') {
            const name = engine === 'unity' ? 'Unity' : 'Unreal';
            if (method !== 'GET') throw new StudioError(`Download the ${name} project from its saved environment.`, 405);
            if (!configured) throw new StudioError('Environment project downloads are unavailable on this host.', 409);
            const selection = store.library.pinnedEnvironment(projectId, versionId);
            const target = downloadTarget(engine, url.searchParams);
            const stage = engine === 'unity' ? stageUnityEnvironment : stageUnrealEnvironment;
            return await stage({ selection, libraryFiles, scratchRoot: environmentScratchRoot, ...target }, async file => {
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) {
                throw new StudioError(`Sign in again before downloading the ${name} project.`, 401);
              }
              const current = store.library.pinnedEnvironment(projectId, versionId);
              if (current.profile.sha256 !== selection.profile.sha256 || current.kit.sha256 !== selection.kit.sha256) {
                throw new StudioError(`The pinned environment changed while the ${name} project was assembled.`, 409);
              }
              response.setHeader('Content-Type', 'application/zip');
              response.setHeader('Content-Disposition', `attachment; filename="environment-${engine}.zip"`);
              await pipeline(createReadStream(file), response);
            });
          }
          if (engine === 'browser') {
            if (method !== 'POST') throw new StudioError('Create the browser revision from its saved environment.', 405);
            if (!configured || !webBuilds) throw new StudioError('Environment browser builds are unavailable on this host.', 409);
            const fields = await formData(request);
            const label = required(fields.label, 'Revision label', 80);
            const selection = store.library.pinnedEnvironment(projectId, versionId);
            const alternate = fields.alternateVersion && store.library.pinnedEnvironment(projectId, fields.alternateVersion);
            const portable = fields.portable === 'yes';
            const course = fields.flightGame === 'yes' ? { title: fields.courseTitle, pace: fields.coursePace, gates: fields.courseGates } : null;
            const coastalRescue = fields.atSea === 'rescue';
            const atSea = fields.atSea === 'yes' || coastalRescue;
            const revision = await stageThreeEnvironment({ selection, alternate, portable, course, atSea, coastalRescue, libraryFiles, webBuilds, scratchRoot: environmentScratchRoot }, build => {
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) {
                throw new StudioError('Sign in again before creating the browser revision.', 401);
              }
              const current = store.library.pinnedEnvironment(projectId, versionId);
              if (current.profile.sha256 !== selection.profile.sha256 || current.kit.sha256 !== selection.kit.sha256) {
                throw new StudioError('The pinned environment changed while the browser build was assembled.', 409);
              }
              if (alternate && store.library.pinnedEnvironment(projectId, fields.alternateVersion).profile.sha256 !== alternate.profile.sha256) {
                throw new StudioError('The alternate weather changed during assembly.', 409);
              }
              return store.addRevision(projectId, { label, destination: 'browser',
                notes: (portable ? 'Offline HTML' : 'Three.js') + ' environment assembled from the pinned timeline and terrain kit.' +
                  (alternate ? ' Alternate weather from ' + alternate.timeline.title + '.' : '') +
                  (coastalRescue ? ` Coastal rescue · Moored crews: ${build.provenance.rescue.rafts.length}.`
                    : atSea ? (selection.timeline.geography ? ' Coastal launch.' : ' Open-water rescue.') : '') +
                  (course ? ' Flight time trial · ' + course.title : '') }, null, null, build);
            });
            return redirect(response, `${base}/revisions/${revision}/play`);
          }
          if (method === 'GET') {
            response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; script-src 'self'; connect-src 'self'");
            const passId = url.searchParams.get('pass');
            if (passId && ['timeline', 'terrain', 'city', 'companion'].some(key => url.searchParams.has(key))) {
              throw new StudioError('Open the weather pass on its original environment.');
            }
            const preview = passId && store.missions.weatherPreview(projectId, passId);
            const selection = url.searchParams.get('timeline');
            const draft = preview ? { ...preview.timeline, profile: preview.profile, title: preview.timeline.title.slice(0, 85) + ' · Weather pass' }
              : selection ? store.library.environment(projectId, selection) : null;
            const citySelection = url.searchParams.get('city');
            const district = citySelection ? store.library.pinnedCity(projectId, citySelection) : null;
            const terrainSelection = district?.terrain_version ?? url.searchParams.get('terrain');
            const terrain = terrainSelection ? store.library.pinnedTerrain(projectId, terrainSelection) : null;
            const companionVersions = cityCompanionVersions(district, url.searchParams.getAll('companion'));
            if (companionVersions.length && (!terrain || companionVersions.includes(terrain.id))) {
              throw new StudioError('Choose distinct companion tiles alongside a primary terrain.');
            }
            const companions = loadTerrainTiles(store.library, projectId, companionVersions, maxLandscapeTiles - 1);
            const scope = draft && !preview && !terrain && configured && store.missions.scope(projectId);
            return page(response, environmentPage(project, configured, store.library.environments(projectId), draft,
              store.library.pinnedTerrains(projectId), terrain, store.library.pinnedCities(projectId), district, companions,
              configured && Boolean(webBuilds), store.library.nedoRuns(projectId), { preview,
                scope: scope && canConsultSpecialists(scope) && typeof runner.validateTask === 'function' ? scope : null }));
          }
          if (method === 'POST') {
            if (!configured) throw new StudioError('Configure the Studio Library to build environment kits.', 409);
            const fields = environmentInput(await formData(request, 128 * 1024));
            const garmentSource = fields.garmentVersion && store.library.nedoLiveSource(projectId, fields.garmentVersion);
            if (garmentSource && fields.profile.cloth) throw new StudioError('Choose the fitted buoy operator or the rain cape.');
            delete fields.profile.garment;
            if (garmentSource) fields.profile.garment = { sceneVersion: garmentSource.run.id, kitVersion: garmentSource.kit.id,
              kitSha256: garmentSource.kit.sha256 };
            const loadTerrain = id => {
              const terrain = store.library.pinnedTerrain(projectId, id);
              return { terrain, kit: store.library.version(terrain.kit_asset, terrain.kit_version) };
            };
            const primary = fields.placement && loadTerrain(fields.placement.terrainVersion);
            const city = fields.placement?.cityVersion && store.library.pinnedCity(projectId, fields.placement.cityVersion);
            if (city && city.terrain_version !== primary.terrain.id) throw new StudioError('Select the original terrain for this city district.', 409);
            const companions = primary && cityCompanionVersions(city, fields.placement.adjacentTerrain ?? []);
            const terrainSource = primary && { ...primary, placement: { ...fields.placement,
              ...(companions.length && { adjacentTerrain: companions }) }, libraryFiles, companions: companions.map(loadTerrain),
              citySource: city && { city, kit: store.library.version(city.kit_asset, city.kit_version) } };
            const saved = await buildEnvironmentKit({ profile: fields.profile, scratchRoot: environmentScratchRoot, terrainSource, garmentSource, libraryFiles,
              retain: (source, kit, receipt) => libraryFiles.retainFilePair(source, kit,
                (profile, bundle) => store.library.saveEnvironment(projectId, fields, profile, bundle, receipt)) });
            return redirect(response, `${path}?timeline=${saved.versionId}`);
          }
        }
        if (geniePreviewTarget) {
          const [, projectId, id, operation] = geniePreviewTarget;
          const base = '/studio/projects/' + projectId;
          back = base + '/content/project-genie';
          if (!operation && method === 'POST') {
            if (!await runner.genieWorldReady?.() || !reviewMedia) throw new StudioError('Genie world previews are unavailable on this host.', 409);
            const input = geniePreviewDraft(await formData(request));
            runner.validateTask({ agentId: genieSpecialist.id, action: 'render' }, { geniePreview: input });
            const draft = store.missions.draftGeniePreview(projectId, input);
            return redirect(response, base + '/missions/' + draft);
          }
          if (reviewMedia && operation === 'video' && (method === 'GET' || method === 'HEAD')) {
            return await reviewMedia.serve(request, response, store.content.geniePreview(projectId, id).preview);
          }
          if (reviewMedia && libraryFiles && operation === 'library' && method === 'POST') {
            const capture = store.content.geniePreview(projectId, id);
            const pinned = await pinRender(projectId, capture.id, capture.preview,
              { title: capture.title, label: 'Genie world preview', tool: 'Google Genie 4' }, 'genie-preview.mp4');
            return redirect(response, '/studio/library/assets/' + pinned.assetId + '#version-' + pinned.versionId);
          }
        }
        const genieTarget = path.match(projectGenieRoute);
        if (genieTarget) {
          const [, projectId] = genieTarget;
          const project = store.project(projectId);
          back = path;
          if (method === 'GET') {
            response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; media-src 'self'");
            const [intakeReady, previewReady] = await Promise.all([genie?.ready(), runner.genieWorldReady?.()]);
            return page(response, geniePlaythroughPage(project, Boolean(libraryFiles && intakeReady),
              store.library.geniePlaythroughs(projectId),
              { ready: Boolean(reviewMedia && previewReady), scope: store.missions.scope(projectId), captures: store.content.geniePreviews(projectId) }));
          }
          if (method === 'POST') {
            if (!genie || !libraryFiles) throw new StudioError('Project Genie playthrough imports are unavailable on this host.', 409);
            const saved = await genie.receive(request, (input, media) => libraryFiles.retainFilePair(media, null,
              snapshot => store.library.saveGeniePlaythrough(projectId, input, snapshot)));
            return redirect(response, path + '#genie-' + saved.versionId);
          }
        }
        const pose=path.match(poseRoute);
        if(pose){
          back='/studio/projects/'+pose[1]+'/content/motion';
          return await servePose(pose,{store,request,response,query:url.searchParams,check(){
            if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
          },formData,performanceFit,libraryFiles,page,reply:canvasReply,render:capturePerformancePage});
        }
        const motionTarget = path.match(somaMotionRoute);
        if (motionTarget) {
          const [, projectId] = motionTarget;
          const project = store.project(projectId);
          back = path;
          if (method === 'GET') return page(response, somaMotionPage(project, Boolean(motion && libraryFiles), store.library.somaMotions(projectId)));
          if (method === 'POST') {
            if (!motion || !libraryFiles) throw new StudioError('Configure native Blender on the Studio host to import SOMA motion.', 409);
            const saved = await motion(request, (input, scene, source, receipt) => libraryFiles.retainFilePair(scene, source,
              (blend, clip) => store.library.saveSomaMotion(projectId, input, blend, clip, receipt)));
            return redirect(response, path + '#motion-' + saved.versionId);
          }
        }
        if (motionGenerationTarget) {
          const [, projectId, kind, id, operation] = motionGenerationTarget;
          const base = `/studio/projects/${projectId}`;
          const project = store.project(projectId);
          const tool = kind === 'generate' ? 'kimodo' : 'motionbricks';
          back = `${base}/content/motion/${kind}`;
          if (!operation && method === 'GET') {
            const scope = store.missions.scope(projectId);
            return page(response, tool === 'kimodo'
              ? kimodoGenerationPage(project, Boolean(runner.kimodoConfigured), scope, store.content.kimodoMotions(projectId))
              : motionbricksTransitionPage(project, Boolean(await runner.motionbricksReady?.()), scope,
                store.library.pinnedSomaBvhs(projectId), store.content.motionbricksMotions(projectId)));
          }
          if (!libraryFiles) throw new StudioError('Motion storage is unavailable on this host.', 409);
          if (!operation && method === 'POST' && tool === 'kimodo') {
            if (!runner.kimodoConfigured) throw new StudioError('Configure local Kimodo and Blender on the Studio host.', 409);
            const input = kimodoDraft(await formData(request));
            runner.validateTask({ agentId: kimodoSpecialist.id, action: 'build' }, { kimodoMotion: input });
            return redirect(response, `${base}/missions/${store.missions.draftKimodoMotion(projectId, input)}`);
          }
          if (!operation && method === 'POST') {
            if (!await runner.motionbricksReady?.()) throw new StudioError('Configure MotionBricks, its NVIDIA runtime, and Blender on the Studio host.', 409);
            const input = motionbricksDraft(projectId, await formData(request), store.library.pinnedSomaBvh);
            runner.validateTask({ agentId: motionbricksSpecialist.id, action: 'build' }, { motionbricksTransition: input });
            return redirect(response, `${base}/missions/${store.missions.draftMotionBricksTransition(projectId, input)}`);
          }
          if ((operation === 'blend' || operation === 'bvh') && (method === 'GET' || method === 'HEAD')) {
            const motion = store.content.generatedSomaMotion(projectId, tool, id);
            return await libraryFiles.serve(request, response, motion[operation], false);
          }
          if (operation === 'library' && method === 'POST') {
            const motion = store.content.generatedSomaMotion(projectId, tool, id);
            await Promise.all([libraryFiles.verify(motion.blend), libraryFiles.verify(motion.bvh)]);
            const saved = store.library.saveSomaMotion(projectId, { ...motion.provenance, tool, title: motion.title },
              motion.blend, motion.bvh, motion.blender, motion.id);
            return redirect(response, `/studio/library/assets/${saved.assetId}#version-${saved.versionId}`);
          }
        }
        const directorTarget=path.match(directorRoute);
        if(directorTarget){
          back='/studio/projects/'+directorTarget[1]+'/content/director';
          return await serveDirector(directorTarget,{store,request,response,query:url.searchParams,page,
            render:directorPage,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const reel=path.match(reelRoute);
        if(reel){
          back='/studio/projects/'+reel[1]+'/content/storyboards/'+reel[2]+'/1';
          return await serveReel(reel,{store,tour,webBuilds,layoutExporter,request,response,query:url.searchParams,formData,page,
            redirect,render:chapterReelPage,filmPrinter,libraryFiles,check(){
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
            }});
        }
        const storyboardTarget = path.match(storyboardRoute);
        if (storyboardTarget) {
          const [, projectId, boardId, section, shotId, operation, version, action] = storyboardTarget;
          const project = store.project(projectId);
          const base = `/studio/projects/${projectId}`;
          const list = `${base}/content/storyboards`;
          back = boardId ? `${list}/${boardId}` : list;
          const planId = url.searchParams.get('fromPlan');
          if (planId !== null && (boardId || url.searchParams.has('brief'))) {
            throw new StudioError('Open one plan to start a new storyboard.');
          }
          if (!boardId) {
            const fields = method === 'POST' && await formData(request);
            const plan = planId === null ? null : store.missions.productionHandoff(projectId, planId, 'film');
            if (method === 'GET') {
              const briefId = plan?.briefId ?? url.searchParams.get('brief');
              const brief = briefId !== null && store.projectBrief(projectId, briefId);
              return page(response, storyboardListPage(project, store.storyboards.list(projectId), brief, plan));
            }
            if (!fields) throw new StudioError('Method not allowed.', 405);
            const id = store.storyboards.create(projectId, fields, plan);
            return redirect(response, `${list}/${id}`);
          }
          const selected = version === undefined ? undefined : Number(version);
          if (action === 'takes') {
            if (method !== 'POST') throw new StudioError('Submit the footage choices from the rehearsal.', 405);
            if (!libraryFiles) throw new StudioError('The private Library is unavailable.', 409);
            back += `/${version}/rehearse`;
            const fields = await formData(request);
            const takes = store.storyboards.takeSelection(projectId, boardId, selected, fields);
            const sources = new Map();
            for (const take of takes) {
              if (take && (!sources.has(take.id) || sources.get(take.id).end < take.end)) sources.set(take.id, take);
            }
            if (!sources.size) throw new StudioError('Choose footage before saving a take.');
            for (const take of sources.values()) {
              await libraryFiles.checkFootage(store.library.version(take.asset_id, take.id), take.end, runner.filmRenderConfigured);
            }
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again to save footage.', 401);
            const saved = store.storyboards.saveTakes(projectId, boardId, selected, fields, takes);
            if (request.headers.accept === 'application/json') return canvasReply(response, { version: saved });
            return redirect(response, `${list}/${boardId}/${saved}/rehearse`);
          }
          if (action === 'rehearse') {
            const board = store.storyboards.get(projectId, boardId, selected);
            const latest = store.storyboards.get(projectId, boardId).version;
            const configured = Boolean(runner.stageConfigured && libraryFiles && reviewMedia);
            const crewPanel = () => rehearsalCrewPanel(projectId, { kind: 'film', id: boardId, version: selected }, board, latest === selected,
              (active, firstScope) => ({
                ...(firstScope && { team: stageTeamForm(`${list}/${boardId}/${selected}`, false) }),
                ...(configured && !canRenderCut(active) && { renderAccess: productionPermissions(base, path + '?access=1',
                  store.missions.productionSetup(projectId, 'film'), { stage: true }) })
              }));
            if (url.searchParams.has('crewReview')) return await crewPanel();
            const scope = store.missions.scope(projectId);
            if (method === 'GET') {
              response.setHeader('Content-Security-Policy', `${response.getHeader('Content-Security-Policy')}; script-src 'self'; media-src 'self'; connect-src 'self'`);
              const { footage, cut } = store.storyboards.page(projectId, boardId, selected);
              return page(response, rehearsalPage(project, board, {
                crew: await crewPanel(), latest, configured, scope, cut, footage: libraryFiles ? footage : [], textConfigured: runner.localTextConfigured,
                setup: (scope || prototypeWorkspace) && store.missions.productionSetup(projectId, 'film'),
                team: store.missions.stageTeam(projectId, board), renders: store.content.animatics(projectId, board)
              }));
            }
            if (method !== 'POST') throw new StudioError('Method not allowed.', 405);
            const fields = await formData(request);
            back = path;
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again to continue.', 401);
            if (fields.intent === 'timing' || fields.intent === 'from-trial') {
              if (board.shots.some(shot => shot.video) || board.shots.some((_, i) => fields['take' + i])) {
                throw new StudioError('Save your footage separately before changing the timing.', 409);
              }
              const saved = store.storyboards.saveTiming(projectId, boardId, selected, fields);
              return redirect(response, `${list}/${boardId}/${saved}/rehearse`);
            }
            if (!configured) throw new StudioError('Configure local FFmpeg and Chromium before making stand-ins.', 409);
            if (url.searchParams.has('access')) {
              if (latest !== selected || !board.shots.some(shot => !shot.video)) throw new StudioError('Open the latest storyboard with empty shots.', 409);
              await allowProduction(request, session, projectId, 'film', fields);
              return redirect(response, path);
            }
            if (board.shots.some(({ video }, i) => fields['take' + i] !== undefined &&
                (fields['take' + i] !== (video?.id ?? '') || (video &&
                (Math.round(Number(fields['in' + i]) * 1000) !== video.start || Math.round(Number(fields['out' + i]) * 1000) !== video.end))))) {
              throw new StudioError('Save the footage changes before making the remaining stand-ins.', 409);
            }
            const id = store.missions.draftAnimatic(projectId, boardId, selected, fields, (task, input) => runner.validateTask(task, input));
            return redirect(response, `${base}/missions/${id}`);
          }
          if (method === 'GET' && !section && !action) {
            response.setHeader('Content-Security-Policy', `${response.getHeader('Content-Security-Policy')}; img-src 'self'`);
            const board = store.storyboards.page(projectId, boardId, selected);
            const director=store.directorTiming(projectId,board.selected);
            const chapterFilm=store.chapterFilms.origin(projectId,boardId,board.selected.version);
            if(chapterFilm?.frames)chapterFilm.stages=store.filmStage.stagesFor(projectId,boardId);
            if(director?.source)director.links=store.directorCues.choices(projectId,board.selected,director);
            if(director?.source||chapterFilm?.frames)response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
              "; script-src 'self'"+(director?.source?"; connect-src 'self'":''));
            return page(response, storyboardPage(project, board, {
              chapterFilm,
              street:store.streetMovies.origin(projectId,boardId),
              beat:store.storyLab.origin(projectId,boardId),
              director,
              change:store.storyEdits.origin(projectId,{kind:'film',id:boardId,version:board.selected.version}),
              reviews: store.missions.storyboardReviews(projectId, board.selected),
              editing: selected === undefined, canPlan: canConsultSpecialists(store.missions.scope(projectId)), canPreview: Boolean(libraryFiles)
            }));
          }
          if (method === 'POST' && (section === 'shots' || (section === 'sequence' && !shotId))) {
            const update = section === 'sequence' ? section : operation ?? 'add';
            store.storyboards.update(projectId, boardId, update, shotId ?? randomUUID(), await formData(request));
            return redirect(response, back);
          }
          if (method === 'POST' && action) {
            back += `/${version}`;
            if (action === 'rough-cut') {
              const cut = store.content.fromStoryboard(projectId, boardId, selected);
              return redirect(response, `${base}/content/cuts/${cut}`);
            }
            if (typeof runner.validateTask !== 'function') throw new StudioError('Configure a local specialist model before drafting a review.', 409);
            const id = store.missions.draftStoryboardReview(projectId, boardId, selected, (task, input) => runner.validateTask(task, input), action === 'stage-team');
            return redirect(response, `${base}/missions/${id}`);
          }
        }
        const shotFrame = path.match(editFrameRoute);
        if (shotFrame && workbenchFiles && (method === 'GET' || method === 'HEAD')) {
          const [, projectId, missionId, number] = shotFrame;
          return await workbenchFiles.serve(request, response, store.missions.editFrame(projectId, missionId, Number(number)));
        }
        const transcript = path.match(transcriptRoute);
        if (transcript && reviewMedia) {
          const [, projectId, missionId, action] = transcript;
          const base = `/studio/projects/${projectId}`;
          back = `${base}/missions/${missionId}`;
          const review = store.missions.transcript(projectId, missionId);
          if (method === 'GET' && !action) {
            response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; media-src 'self'; script-src 'self'");
            return page(response, transcriptPage(projectId, review));
          }
          if (method === 'POST' && action) {
            back = `${base}/content/transcripts/${missionId}`;
            const fields = await formData(request, 384 * 1024);
            const captionTrack = reviewedSpeechTrack(review, fields);
            const ensureSession = () => {
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again to review captions.', 401);
            };
            ensureSession();
            if (action === 'download') {
              response.setHeader('Content-Disposition', 'attachment; filename="dialogue.vtt"');
              return serveCaptions(response, method, captionTrack);
            }
            const revisionId = await reviewMedia.attachCaptioned(review.render, media => {
              ensureSession();
              return store.addRevision(projectId, {
                label: fields.revision, missionId, destination: 'watch',
                notes: `${captionTrack.cues.length} reviewed captions · ${captionTrack.label} · ${review.input.title} · MP4 SHA-256 ${media.sha256}`
              }, null, media, null, null, { hostVideo: true, captionTrack });
            });
            return redirect(response, `${base}/revisions/${revisionId}/preview`);
          }
          throw new StudioError('Choose a caption review action.', 405);
        }
        const edits = path.match(editRoute);
        if (edits) {
          const [, projectId, missionId, variant] = edits;
          back = `/studio/projects/${projectId}/missions/${missionId}`;
          if (method === 'GET' && variant === 'shots') {
            response.setHeader('Content-Security-Policy', `${response.getHeader('Content-Security-Policy')}; img-src 'self'`);
            return page(response, editShotPage(projectId, missionId, store.missions.editShotSheet(projectId, missionId)));
          }
          if (method === 'GET' && !variant) {
            response.setHeader('Content-Security-Policy', `${response.getHeader('Content-Security-Policy')}; media-src 'self'; script-src 'self'; img-src 'self'`);
            return page(response, editComparisonPage(projectId, store.missions.editChoices(projectId, missionId)));
          }
          if (method !== 'POST' || !variant || !libraryFiles || !reviewMedia) throw new StudioError('Open a finished edit from its comparison.', 405);
          let selected;
          if (variant === 'shots') {
            if (!workbenchFiles) throw new StudioError('Private frames are unavailable.', 409);
            selected = store.missions.bRoll(projectId, missionId, await formData(request));
            for (const image of selected.images) await workbenchFiles.verify(image);
          } else {
            const review = store.missions.editChoices(projectId, missionId);
            const { renderId, sha256, intent } = await formData(request);
            selected = review.choices.find(item => item.variant === variant);
            if (!selected || selected.renderId !== renderId || selected.preview.sha256 !== sha256) {
              throw new StudioError('Review this exact preview before opening the edit.', 409);
            }
            await reviewMedia.verify(selected.preview);
            if (intent !== undefined) {
              if (intent !== 'screen' || !review.source.review) throw new StudioError('Reopen the marked screening.', 409);
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before saving a revision.', 401);
              const render = store.content.render(projectId, renderId);
              const revisionId = render.revision_id ?? store.addRevision(projectId, {
                missionId, destination: 'watch', label: `Cut ${variant} · ${missionId.slice(0, 8)}`,
                notes: 'Revised screening.'
              }, null, render.preview, null, null, { hostVideo: true, captionTrack: render.captions });
              return redirect(response, `/studio/projects/${projectId}/canvas?revision=${revisionId}`);
            }
          }
          for (const versionId of new Set(selected.clips.map(clip => clip.version_id))) {
            const version = store.library.videoSource(projectId, versionId);
            await libraryFiles.verify({ ...version, id: versionId });
          }
          for (const cue of selected.audioCues) await libraryFiles.verify({ ...cue, id: cue.version_id });
          if (selected.narration) await libraryFiles.verify({ ...selected.narration, id: selected.narration.version_id });
          if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before creating a cut.', 401);
          const id = store.content.openEdit(projectId, selected);
          return redirect(response, `/studio/projects/${projectId}/content/cuts/${id}`);
        }
        const promoTarget = path.match(promoRoute);
        if (promoTarget) {
          const [, projectId, cutId, renderId] = promoTarget;
          const base = `/studio/projects/${projectId}`;
          back = `${base}/content/cuts/${cutId}`;
          if (!reviewMedia) throw new StudioError('Enable private media storage to make trailers.', 409);
          const render = store.content.cutRender(projectId, cutId, renderId);
          const scope = store.missions.scope(projectId);
          const ready = Boolean(runner.validateTask && canRenderCut(scope) && await runner.promoReady?.().catch(() => false));
          if (method === 'GET') {
            response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; media-src 'self'; script-src 'self'");
            return page(response, promoPage({ project: store.project(projectId), cutId, render, scope, ready,
              cards: ready ? store.workflowOutputs.trailerChoices(projectId,url.searchParams.get('cards')) : null,
              producer: canConsultSpecialists(scope) && await runner.localTextReady?.(),
              exports: store.content.promotions(projectId, cutId, renderId), canPin: Boolean(libraryFiles) }));
          }
          if (method === 'POST') {
            back = path;
            if (!ready) throw new StudioError('Enable local FFmpeg, configure a title font and allow Render in the project scope.', 409);
            const fields = await formData(request);
            if (fields.copy === 'producer' && (!canConsultSpecialists(scope) || !await runner.localTextReady?.())) {
              throw new StudioError('Enable a local text model and allow Plan for Local specialist conversations.', 409);
            }
            await reviewMedia.verify(render.preview);
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again to create trailers.', 401);
            const missionId = store.missions.draftPromo(projectId, cutId, renderId, fields, (task, input) => runner.validateTask(task, input));
            return redirect(response, `${base}/missions/${missionId}`);
          }
        }
        const footageTarget=path.match(footageRoute);
        if(footageTarget){
          const p=footageTarget[1];
          back='/studio/projects/'+p+'/content';
          const {bins}=store.content.assembly;
          if(url.search==='?bins'){
            if(method==='GET')return canvasReply(response,{bins:bins.list(p),next:randomUUID()});
            if(method!=='POST')throw new StudioError('Open bins in Project footage.',405);
            const fields=await formData(request,224*1024,['id','action','expected','name','files']);
            if(response.destroyed||sessions.find(origin,request.headers.cookie)?.id!==session.id)
              throw new StudioError('Sign in again to organize footage.',401);
            return canvasReply(response,{bins:bins.change(p,fields),next:randomUUID()});
          }
          if(method!=='GET'||url.search)throw new StudioError('Open footage from Content Studio.',method==='GET'?400:405);
          response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
            "; media-src 'self'; script-src 'self'; connect-src 'self'");
          return page(response,projectFootagePage(store.project(p),store.content.assembly.footage(p),{
            bins:bins.list(p),next:randomUUID(),limits:store.content.assembly.limits,library:!!libraryFiles,assembly:!!libraryFiles?.checkFootage,direct:!!playableClip}));
        }
        const assemblyTarget=path.match(assemblyRoute);
        if(assemblyTarget){
          const [,projectId]=assemblyTarget;
          back='/studio/projects/'+projectId+'/content';
          if(!libraryFiles?.checkFootage)throw new StudioError('Open the Studio host with the Library connected.',409);
          const assembly=store.content.assembly;
          const selection=method==='POST'&&url.search==='?selection';
          if(method==='GET'||selection)response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
            "; media-src 'self'; script-src 'self'; connect-src 'self'");
          if(method==='GET'){
            const query=url.searchParams;
            if(query.has('origin')){
              if(query.size!==1)throw new StudioError('Choose one starting edit.');
              return page(response,roughCutPage(store.project(projectId),assembly.reopenStart(projectId,query.get('origin'))));
            }
            if(query.has('draft')||query.has('drafts')||query.has('pair')){
              const held=query.get('against');
              const targeted=query.has('pair')&&query.has('at');
              const take=query.has('pair')&&!targeted?query.getAll('take'):[];
              if(query.size!==(targeted?2+Number(query.has('discussion')):1+take.length+Number(query.has('drafts')&&held!==null)))
                throw new StudioError('Choose a draft or a comparison.');
              back+='/assembly?drafts';
              const model=query.has('pair')?assembly.compare(projectId,query.get('pair'),query.get('at'),query.get('discussion'),take):
                query.has('draft')?assembly.resume(projectId,query.get('draft')):assembly.history(projectId,query.get('drafts'),held);
              return page(response,roughCutPage(store.project(projectId),model));
            }
            const model=assembly.view(projectId);
            if(url.searchParams.has('clip')){
              const clip=url.searchParams.get('clip');
              if(url.searchParams.size!==1||!model.files.some(file=>file.id===clip))
                throw new StudioError('Pin this clip in the project before starting the cut.',409);
              model.first=clip;
            }
            return page(response,roughCutPage(store.project(projectId),model));
          }
          if(method!=='POST')throw new StudioError('Use the rough cut editor.',405);
          const measure=url.search==='?measure';
          const saveDraft=url.search==='?draft';
          if(!selection&&!measure&&!saveDraft&&url.search)throw new StudioError('Use the rough cut editor.');
          const fields=await formData(request,8192,selection?['shots']:measure?['id']:
            ['request','title','format','shots',...(saveDraft?['parent']:[])],saveDraft?['origin']:[]);
          const current=()=>{
            if(response.destroyed||sessions.find(origin,request.headers.cookie)?.id!==session.id)
              throw new StudioError('Sign in again before saving the cut.',401);
          };
          current();
          const probe=(...args)=>libraryFiles.checkFootage(...args);
          if(selection){
            const model=await assembly.draft(projectId,fields,probe,current);
            return page(response,roughCutPage(store.project(projectId),model));
          }
          if(saveDraft)return canvasReply(response,await assembly.saveDraft(projectId,fields,probe,current));
          if(measure)return canvasReply(response,await assembly.measure(projectId,fields.id,probe,current));
          const id=await assembly.assemble(projectId,fields,probe,current);
          return canvasReply(response,{id});
        }
        const contentTarget = path.match(contentRoute);
        if (contentTarget) {
          const [, projectId, resource, cutId, operation, clipId, action] = contentTarget;
          const projectPath = `/studio/projects/${projectId}`;
          back = `${projectPath}/content`;
          const content = store.content;
          if(cutId&&operation==='bloodshot'){
            if(clipId)throw new StudioError('Choose an entire cut for Bloodshot.');
            back=projectPath+'/content/cuts/'+cutId;
            response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
              "; media-src 'self'"+(bloodshotPreview?" blob:":"")+"; script-src 'self'; connect-src 'self'");
            return await serveBloodshot(projectId,cutId,{store,request,response,formData,libraryFiles,playableClip,cameraFit,
              query:url.searchParams,page,render:bloodshotPage,printer:bloodshotPreview,reply:canvasReply,check(){
                if(sessions.find(origin,request.headers.cookie)?.id!==session.id)
                  throw new StudioError('Sign in again before exporting the cut.',401);
              }});
          }
          if(cutId&&operation==='recut'){
            if(clipId)throw new StudioError('Open the whole sequence.');
            back=projectPath+'/content/cuts/'+cutId;
            response.setHeader('Cache-Control','private, no-store');
            const edits=content.joins.recut;
            if(method==='GET'){
              const q=url.searchParams;
              const subject=q.get('trial'),token=q.get('discussion');
              const fields=subject?['trial','discussion']:['aim','shot','from','fps'];
              if([...q.keys()].some(k=>!fields.includes(k)||q.getAll(k).length!==1||!q.get(k)))
                throw new StudioError('Open the options from the source cut.');
              const model=edits.open(projectId,cutId,subject?{subject,token}:Object.fromEntries(q));
              if(!model.historical){
                model.bloodshot=!!libraryFiles;
                model.nativePreview=!!bloodshotPreview;
                model.practice=firstVisit?.orderCut===cutId;
                model.draft=studioWorkReview(store,projectId,model.subject);
                const scope=store.missions.scope(projectId);
                if(canConsultSpecialists(scope)&&typeof runner.validateTask==='function'&&
                  (runner.specialistTextConfigured??runner.localTextConfigured)!==false)
                  model.access={scope:scope.id,auto:scope.mode==='yolo',request:randomUUID()};
              }
              response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
                "; media-src 'self'"+(model.nativePreview?" blob:":"")+"; script-src 'self'; connect-src 'self'");
              return page(response,recutPage(projectId,cutId,model));
            }
            if(method!=='POST'||url.search)throw new StudioError('Choose an order to save.',405);
            const fields=await formData(request,4096,['subject','choice','title','request','tracks','discussion']);
            if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again to save the alternate.',401);
            const path=projectPath+'/content?cut='+edits.save(projectId,cutId,fields)+'#current-cut';
            return request.headers.accept==='application/json'?canvasReply(response,{path},201):redirect(response,path);
          }
          if(cutId&&operation==='joins'&&!clipId){
            back=projectPath+'/content/cuts/'+cutId;
            response.setHeader('Cache-Control','private, no-store');
            const practice=url.searchParams.get('rehearsal'),token=url.searchParams.get('discussion');
            if(url.searchParams.size&&(method!=='GET'||!practice||url.searchParams.size!==(token?2:1)))
              throw new StudioError('Open the trim controls from the cut.');
            if(method==='GET'){
              const model=content.joins.open(projectId,cutId,practice,token);
              if(model.review&&!model.historical){
                model.bloodshot=!!libraryFiles;
                model.nativePreview=!!bloodshotPreview;
                model.draft=studioWorkReview(store,projectId,model.review.subject);
                const scope=store.missions.scope(projectId);
                if(canConsultSpecialists(scope)&&typeof runner.validateTask==='function'&&
                  (runner.specialistTextConfigured??runner.localTextConfigured)!==false)
                  model.access={scope:scope.id,auto:scope.mode==='yolo',request:randomUUID()};
              }
              response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
                "; media-src 'self'"+(model.nativePreview?" blob:":"")+"; script-src 'self'; connect-src 'self'");
              return page(response,joinPage(projectId,cutId,model));
            }
            if(method!=='POST')throw new StudioError('Use the trim controls.',405);
            const fields=await formData(request,16*1024,[],['edit','rehearsal']);
            const saving=Object.hasOwn(fields,'edit');
            if(saving===Object.hasOwn(fields,'rehearsal'))throw new StudioError('Choose one edit or rehearsal.');
            if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again to edit the cut.',401);
            let data;
            try{data=JSON.parse(saving?fields.edit:fields.rehearsal)}catch{throw new StudioError('Choose the clip timing again.')}
            const path=saving?projectPath+'/content/cuts/'+content.joins.save(projectId,cutId,data)+'#timeline':
              back+'/joins?rehearsal='+content.joins.prepare(projectId,cutId,data)+'#editorial-team';
            return request.headers.accept==='application/json'?canvasReply(response,{path},201):redirect(response,path);
          }
          if (method === 'POST' && !resource && url.searchParams.has('note')) {
            const noteId = url.searchParams.get('note');
            const fields = await formData(request);
            if (fields.intent !== 'copy' || Object.keys(fields).length !== 1 || url.searchParams.size !== 1) {
              throw new StudioError('Open the saved note to copy its timeline.');
            }
            const note = store.canvasNote(projectId, noteId);
            let outcome;
            if (note?.filmOutcome) {
              const { paths, build } = await outcomePaths(store, webBuilds, projectId, note.revision_id);
              const { to } = recordedOutcome(paths, note.filmOutcome);
              outcome = { to, sourceRenders: build.playableFilm.sourceRenders };
            }
            const id = content.copyScreening(projectId, noteId, outcome);
            return redirect(response, `${back}/cuts/${id}`);
          }
          if (method === 'GET' && !resource && url.searchParams.has('note')) {
            const source = content.screeningEdit(projectId, url.searchParams.get('note'));
            const scope = store.missions.scope(projectId);
            return page(response, screeningEditPage(store.project(projectId), source, {
              experiment: store.releaseExperiment(projectId, source.review.noteId),
              copyId: content.screeningCopy(projectId, source.review.noteId),
              scopeId: scope?.id, automatic: scope?.mode === 'yolo',
              canTranscribe: Boolean(runner.speechModel && reviewMedia && canRenderCut(scope)),
              canInspectShots: Boolean(workbenchFiles && runner.canInspectShots),
              sourceHash: libraryFiles && reviewMedia && runner.filmRenderConfigured && canRenderCut(scope) &&
                canConsultSpecialists(scope) && typeof runner.validateTask === 'function' && pictureHash(source)
            }));
          }
          if (method === 'GET' && !resource) {
            const shelf=content.shelf(projectId,url.searchParams.get('cut'));
            if(shelf.stamp&&reviewMedia?.withVerified)shelf.screening=content.screening(projectId,shelf.active.id,shelf.stamp);
            response.setHeader('Cache-Control','private, no-store');
            response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; media-src 'self'; script-src 'self'");
            return page(response,contentPage(store.project(projectId),shelf,{
              canRecord:Boolean(libraryFiles?.retainRecording),library:!!libraryFiles,preview:!!bloodshotPreview,cameraFit:!!cameraFit,
              assembly:!!libraryFiles?.checkFootage
            }));
          }
          if (method === 'POST' && resource && !cutId) {
            const id = content.create(projectId, await formData(request));
            return redirect(response, `${back}/cuts/${id}`);
          }
          if (cutId) back += `/cuts/${cutId}`;
          if(method==='POST'&&operation==='screening'&&!clipId){
            if(!reviewMedia?.withVerified)throw new StudioError('Open the cut on a host with Studio preview storage.',409);
            const fields=await formData(request,40000,['stamp','render','preview','sha256','label','notes','use']);
            const film=content.screeningSource(projectId,cutId,fields);
            const revision=await reviewMedia.withVerified(film.preview,()=>{
              if(sessions.find(origin,request.headers.cookie)?.id!==session.id)
                throw new StudioError('Sign in again before saving this screening.',401);
              return store.saveCutScreening(projectId,cutId,fields,film);
            });
            return redirect(response,projectPath+'/finish?revision='+revision);
          }
          if (cutId && operation === 'listen' && !clipId) {
            if (!reviewMedia) throw new StudioError('Configure Studio preview storage first.', 409);
            const missions = store.missions;
            const sessionCheck = () => {
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) {
                throw new StudioError('Sign in again to compare the recordings.', 401);
              }
            };
            if (method === 'GET') {
              const pair = content.listeningPair(projectId, cutId, url.searchParams.get('render'));
              const { a, b, trial } = pair;
              if (url.searchParams.has('offline')) {
                const html = await offlineListening([{ start: trial.from / 1000, preview: a.preview },
                  { start: trial.to / 1000, preview: b.preview }], reviewMedia,
                { seconds: b.durationSeconds, rate: b.frameRate, frames: b.frameCount, format: b.format,
                  exercise: { question: 'Which timing fits the action?' } });
                sessionCheck();
                response.setHeader('Content-Type', 'text/html; charset=utf-8');
                response.setHeader('Content-Disposition', 'attachment; filename="gamebrain-listening-room.html"');
                return response.end(html);
              }
              const discussion = missions.listeningDiscussion(projectId, cutId, b.id, url.searchParams.get('discussion'));
              const scope = missions.scope(projectId);
              response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') +
                "; script-src 'self'; media-src 'self'");
              return page(response, cutListeningPage(store.project(projectId), cutId, pair, discussion,
                runner.localTextConfigured && canConsultSpecialists(scope) ? scope : null));
            }
            if (method !== 'POST') throw new StudioError('Use the listening room controls.', 405);
            const fields = await formData(request, 8192);
            sessionCheck();
            if (fields.intent === 'render') {
              if (!runner.filmRenderConfigured || !libraryFiles) throw new StudioError('Configure the local film worker first.', 409);
              const source = content.cutRender(projectId, cutId, fields.renderId ?? '');
              await reviewMedia.verify(source.preview);
              sessionCheck();
              const recipe = content.trialMix(projectId, cutId, fields);
              runner.validateTask?.({ agentId: ffmpegSpecialist.id, action: 'render' }, recipe);
              const id = missions.draftRender(projectId, recipe, fields);
              return redirect(response, `${projectPath}/missions/${id}`);
            }
            if (fields.intent === 'apply' || fields.intent === 'review') {
              const { a, b } = content.listeningPair(projectId, cutId, fields.candidateId);
              await reviewMedia.verify(a.preview);
              await reviewMedia.verify(b.preview);
              sessionCheck();
            }
            if (fields.intent === 'apply') {
              content.useMix(projectId, cutId, fields);
              return redirect(response, back + '/listen?render=' + encodeURIComponent(fields.candidateId));
            }
            if (fields.intent !== 'review' || !runner.localTextConfigured) {
              throw new StudioError('Connect the local team before drafting a review.', 409);
            }
            const id = missions.draftListeningReview(projectId, cutId, fields,
              (task, input) => runner.validateTask(task, input));
            return redirect(response, `${projectPath}/missions/${id}`);
          }
          if (cutId && operation === 'radio' && !clipId) {
            if (!webBuilds || !reviewMedia) throw new StudioError('Studio video or game storage is unavailable.', 409);
            const { missions } = store;
            if (method === 'GET') {
              const render = content.cutRender(projectId, cutId, url.searchParams.get('render') ?? '');
              const from = url.searchParams.get('from');
              const saved = from && missions.radioFilms.saved(projectId, cutId, render.id, from);
              const teamId = saved?.teamId || (!saved && url.searchParams.get('team'));
              const team = teamId && missions.radioFilms.read(projectId, cutId, render.id, teamId);
              response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; media-src 'self'");
              return page(response, radioPage({ projectId, cutId, render, scene: radioScene(render),
                team, proposals: missions.radioFilms.proposals(projectId, cutId, render.id),
                scope: missions.scope(projectId), runner, saved, history: missions.radioFilms.history(projectId, cutId, render.id) }));
            }
            if (method !== 'POST') throw new StudioError('Use the radio game editor.', 405);
            const fields = await formData(request, 24576);
            if (fields.intent !== undefined && fields.intent !== 'team') throw new StudioError('Choose a radio team or game draft.');
            const render = content.cutRender(projectId, cutId, fields.renderId ?? '');
            await reviewMedia.verify(radioScene(render).preview);
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again to build this scene.', 401);
            const create = fields.intent === 'team' ? missions.radioFilms.consult : missions.radioFilms.draft;
            const id = create(projectId, cutId, fields, (task, input) => runner.validateTask(task, input));
            return redirect(response, projectPath + '/missions/' + id);
          }
          if (cutId && operation === 'cinematic' && !clipId) {
            if (!webBuilds || !reviewMedia || !libraryFiles) throw new StudioError('Studio media storage is unavailable.', 409);
            if (!['GET', 'POST'].includes(method)) throw new StudioError('Choose a game in Content Studio.', 405);
            const fields = method === 'POST' ? await formData(request) : null;
            const render = content.cutRender(projectId, cutId, fields?.renderId ?? url.searchParams.get('render') ?? '');
            if (render.captions) verifyCaptions(render.captions, Math.round(render.durationSeconds * 1000));
            if (!fields && url.searchParams.get('trial') === '1') {
              const trial = sceneRehearsal(projectId, render);
              response.setHeader('Content-Security-Policy', trial.policy);
              return page(response, trial.html);
            }
            const games = store.cinematicGames(projectId);
            const reviewed = (!fields || fields.review !== undefined) &&
              content.reviewedGameScenes(projectId, cutId, render);
            if (!fields) {
              response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; media-src 'self'");
              const byId = new Map(games.map(game => [game.id, game]));
              const match = reviewed.find(item => byId.has(item.revisionId));
              return page(response, gameScenePage(store.project(projectId), cutId, render, games,
                match && { ...match, game: byId.get(match.revisionId) }, store.missions.characterScenes.performances(projectId)));
            }
            back += '/cinematic?render=' + render.id;
            return await pinGameScene({ render, fields, games, reviewed, request, response, session, origin });
          }
          if (method === 'GET' && cutId && !operation) {
            response.setHeader('Content-Security-Policy', `${response.getHeader('Content-Security-Policy')}; media-src 'self'; connect-src 'self'; script-src '${guideHash}' '${filmCueHash}'`);
            const details = content.details(projectId, cutId);
            details.bloodshot=!!libraryFiles;
            if(!details.experiment)details.screenedMark=content.screeningMark(projectId,cutId,details);
            details.filmCueHash=filmCueHash;
            details.filmedDialogue=content.stageCaptions(projectId,cutId);
            const scope = store.missions.scope(projectId);
            const canNarrate = details.clips.length && reviewMedia && runner.filmRenderConfigured &&
              canRenderCut(scope) && scope.agents.includes(voiceSpecialist.id);
            const references = canNarrate && loadLibraryScript ? store.library.references(projectId) : [];
            const voices = canNarrate && (references.length || canConsultSpecialists(scope)) ? await runner.voiceOptions?.() ?? [] : [];
            const briefs = canConsultSpecialists(scope) && voices.some(isLocalVoice) &&
              await runner.localTextReady?.() ? store.recentBriefs(projectId) : [];
            const renders = content.renders(projectId, cutId);
            details.cueTrials = content.cueTrials(projectId, cutId);
            const timeline = timelineKey({ ...details, format: details.cut.format });
            details.canCompare = renders[0]?.pictureSha256 && content.matchesTimeline(renders[0].id, timeline);
            if(reviewMedia?.withVerified&&renders.length)details.screening=content.screening(projectId,cutId,timeline,renders[0]);
            details.changedTiming = !details.canCompare && details.cueTrials.some(({ cueTrial }) =>
              [cueTrial.before, cueTrial.after].includes(timeline));
            if (details.cueReview) {
              details.cueReview.canAsk = runner.localTextConfigured && canConsultSpecialists(scope);
              details.cueReview.rendered = renders.length > 0 && content.matchesTimeline(renders[0].id, details.cueReview.snapshot);
            }
            if (details.experiment?.path && renders.length) {
              details.experiment.assembled = store.outcomeRevision(projectId, renders[0].id);
            }
            details.clipSources=content.clipSources(projectId,cutId);
            return page(response, cutPage(store.project(projectId), details, renders,
              { renderAccess: (!canRenderCut(scope) || runner.filmRenderConfigured === false) && {
                configured: Boolean(runner.filmRenderConfigured && reviewMedia && libraryFiles),
                setup: (scope || prototypeWorkspace) && store.missions.productionSetup(projectId, 'film') },
                voices, references, briefs, scopeId: scope?.id, canPinTrailer: Boolean(libraryFiles && reviewMedia),
                canUseInGame: Boolean(webBuilds && libraryFiles && reviewMedia),
                edits: store.missions.recentEdits(projectId, cutId), automatic: scope?.mode === 'yolo',
                canTranscribe: Boolean(runner.speechModel && reviewMedia && canRenderCut(scope)),
                canRecord: Boolean(libraryFiles?.retainRecording),
                transcripts: store.missions.recentTranscripts(projectId, cutId),
                canInspectShots: Boolean(workbenchFiles && runner.canInspectShots),
                sourceHash: libraryFiles && reviewMedia && runner.filmRenderConfigured && canRenderCut(scope) &&
                  canConsultSpecialists(scope) && typeof runner.validateTask === 'function' && pictureHash(details) }));
          }
          if (method === 'POST' && operation === 'transcribe' && !clipId) {
            const fields = await formData(request);
            const scope = store.missions.scope(projectId);
            if (!runner.speechModel || !reviewMedia || !canRenderCut(scope) || scope.id !== fields.scopeId) {
              throw new StudioError('Configure local speech recognition and allow FFmpeg rendering, then reopen the cut.', 409);
            }
            const source = content.cutRender(projectId, cutId, fields.renderId ?? '');
            if (source.preview.sha256 !== fields.sha256) throw new StudioError('Reopen the verified recording.', 409);
            const model = await runner.speechModel().catch(() => null);
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again to transcribe.', 401);
            const id = store.missions.draftTranscription(projectId, cutId, fields, model, (task, input) => runner.validateTask(task, input));
            return redirect(response, `${projectPath}/missions/${id}`);
          }
          if (method === 'POST' && operation === 'direct' && !clipId) {
            if (!libraryFiles || !reviewMedia || !runner.filmRenderConfigured || typeof runner.validateTask !== 'function') {
              throw new StudioError('Configure Library, private previews, a local model and FFmpeg.', 409);
            }
            const fields = await formData(request);
            let vision, speech;
            if (fields.timing === 'speech') {
              const scope = store.missions.scope(projectId);
              if (!runner.speechModel || !canConsultSpecialists(scope) || !canRenderCut(scope) || scope.id !== fields.scopeId) {
                throw new StudioError('Check the project scope and local Whisper configuration before timing narration.', 409);
              }
              speech = await runner.speechModel().catch(() => null);
              if (!speech) throw new StudioError('Restore the configured local Whisper model or choose another timing option.', 409);
            }
            if (fields.inspect) {
              const scope = store.missions.scope(projectId);
              if (fields.inspect !== 'frames' || !workbenchFiles || !runner.canInspectShots ||
                  !canConsultSpecialists(scope) || !canRenderCut(scope) || scope.id !== fields.scopeId) {
                throw new StudioError('Check the project scope and local vision model before inspecting shots.', 409);
              }
              vision = await runner.shotVisionModel().catch(() => null);
              if (!vision) throw new StudioError('Start the configured local vision model or turn off shot inspection.', 409);
            }
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again to direct edits.', 401);
            const missionId = store.missions.draftDirectorCuts(projectId, cutId, fields,
              (task, input) => runner.validateTask(task, input), vision, speech);
            return redirect(response, `${projectPath}/missions/${missionId}`);
          }
          if (method === 'POST' && operation === 'trailer' && !clipId) {
            if (!libraryFiles || !reviewMedia) throw new StudioError('Studio media storage is unavailable.', 409);
            const { renderId, sha256 } = await formData(request);
            const render = content.trailerRender(projectId, cutId, renderId ?? '');
            if (render.preview.sha256 !== sha256) throw new StudioError('Review the finished cut before pinning it.', 409);
            if (render.captions) verifyCaptions(render.captions, Math.round(render.durationSeconds * 1000));
            const pinned = await pinRender(projectId, render.id, render.preview, {
              title: render.title, label: `${render.width} × ${render.height} trailer · ${render.id.slice(0, 8)}`,
              tool: 'GameBrain Content Studio · FFmpeg'
            }, 'cut-trailer.mp4', (saved, restored) => {
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before pinning.', 401);
              if (restored && store.announcements.details(projectId).published?.trailerId === saved.versionId) {
                throw new StudioError('Pinning this version would restore a public trailer. Withdraw the announcement or replace its trailer first.', 409);
              }
              return saved;
            });
            return redirect(response, `${projectPath}/marketing/announcement?trailer=${pinned.versionId}`);
          }
          if (method === 'POST' && operation === 'render' && !clipId) {
            if (url.searchParams.has('access')) {
              if (!runner.filmRenderConfigured || !libraryFiles || !reviewMedia) throw new StudioError('Configure local FFmpeg rendering first.', 409);
              const fields = await formData(request);
              const recipe = content.recipe(projectId, cutId);
              runner.validateTask?.({ agentId: ffmpegSpecialist.id, action: 'render' }, recipe);
              await allowProduction(request, session, projectId, 'film', fields);
              return redirect(response, `${projectPath}/content/cuts/${cutId}#render-copy`);
            }
            const fields = await formData(request, 128);
            const recipe = content.recipe(projectId, cutId);
            recipe.frameRate = Number(choice(fields.frameRate ?? String(defaultEditRate(recipe.clips, content.sourceFrameRate(projectId, cutId))),
              cutFrameRates, 'output frame rate'));
            runner.validateTask?.({ agentId: ffmpegSpecialist.id, action: 'render' }, recipe);
            const missionId = store.missions.draftRender(projectId, recipe);
            return redirect(response, `${projectPath}/missions/${missionId}`);
          }
          if (method === 'POST' && operation === 'narrated-render' && !clipId) {
            const fields = await formData(request);
            const recipe = content.recipe(projectId, cutId, { includeNarration: false });
            if (Boolean(fields.referenceId) === Boolean(fields.briefId)) {
              throw new StudioError('Choose one pinned Library script or saved Canvas brief to narrate this cut.');
            }
            runner.validateTask?.({ agentId: ffmpegSpecialist.id, action: 'render' }, recipe);
            const voiceRequest = { voice: fields.voice, referenceId: fields.referenceId, title: recipe.title };
            if (fields.briefId && (!reviewMedia || !runner.draftLocalNarrator || !await runner.localTextReady?.())) {
              throw new StudioError('Configure the Screenwriter and a local voice to narrate a Canvas brief.', 409);
            }
            const voiceTake = fields.briefId ? await runner.draftLocalNarrator(voiceRequest) : await draftVoice(projectId, voiceRequest);
            const missionId = store.missions.draftNarratedCut(projectId, fields, recipe, voiceTake);
            return redirect(response, `${projectPath}/missions/${missionId}`);
          }
          if (method === 'POST' && operation === 'narration' && !clipId) {
            content.setNarration(projectId, cutId, await formData(request));
            return redirect(response, back);
          }
          if (method === 'GET' && cutId && operation==='captions' && !clipId) {
            const track=content.captionTrack(projectId,cutId);
            const format=url.searchParams.get('format');
            if(!track||!['vtt','srt'].includes(format))throw new StudioError('Choose a saved caption track and format.',404);
            if(track.sha256!==url.searchParams.get('track'))throw new StudioError('The captions changed. Reopen this cut before downloading.',409);
            verifyCaptions(track);
            const body=format==='srt'?subRip(track):webVtt(track);
            response.writeHead(200,{'Content-Disposition':'attachment; filename="captions.'+format+'"',
              'Content-Type':format==='srt'?'application/x-subrip; charset=utf-8':'text/vtt; charset=utf-8',
              'Content-Length':Buffer.byteLength(body),'Cross-Origin-Resource-Policy':'same-origin'});
            return response.end(body);
          }
          if (method === 'POST' && operation === 'captions' && !clipId) {
            content.setCaptions(projectId, cutId, await formData(request, 256 * 1024));
            if(request.headers.accept==='application/json')return canvasReply(response,{saved:true});
            return redirect(response, back);
          }
          if (method === 'POST' && operation === 'cue-review' && !clipId) {
            const fields = await formData(request);
            if (fields.intent === 'apply') {
              content.applyCue(projectId, cutId, fields.missionId);
              return redirect(response, back + '#cue-review');
            }
            if (fields.intent !== 'ask') throw new StudioError('Choose a timing review action.');
            const { id } = await askCanvas(runner, store, projectId, {
              scopeId: fields.scopeId, delegate: 'film',
              ...Object.fromEntries(creativeGuides.film.team.map(([role]) => ['role-' + role, 'yes']))
            }, { kind: 'direct', requestId: fields.requestId,
              cueRequest: { cutId, snapshot: fields.snapshot, cue: fields.cue, start: fields.start },
              question: 'Review one timing change on a private scene copy. ' + required(fields.direction, 'Direction for the team', 600) });
            return redirect(response, `/studio/projects/${projectId}/missions/${id}`);
          }
          if (method === 'POST' && operation === 'audio-cues') {
            if (action === 'remove') content.removeAudioCue(projectId, cutId, clipId);
            else if (!clipId || action === 'save') content.saveAudioCue(projectId, cutId, clipId, await formData(request));
            else throw new StudioError('Audio cue action not found.', 404);
            return redirect(response, back + '#audio-cues');
          }
          if (method === 'POST' && operation === 'clips') {
            if (!clipId) content.addClip(projectId, cutId, await formData(request));
            else if (action === 'trim') content.trimClip(projectId, cutId, clipId, await formData(request));
            else if (action === 'remove') content.removeClip(projectId, cutId, clipId);
            else if (action === 'up' || action === 'down') content.moveClip(projectId, cutId, clipId, action);
            else throw new StudioError('Clip action not found.', 404);
            return redirect(response, back);
          }
        }
        if (method === 'POST' && path === '/studio/projects') {
          const id = store.createProject(await formData(request));
          return redirect(response, `/studio/projects/${id}`);
        }
        const announcementEdit = path.match(announcementEditRoute);
        if (announcementEdit) {
          const [, projectId, action] = announcementEdit;
          back = `/studio/projects/${projectId}/marketing/announcement`;
          if (method === 'GET' && !action) {
            const details = store.announcements.details(projectId);
            const trailers = libraryFiles ? store.library.videoSources(projectId) : [];
            if (trailers.length) response.setHeader('Content-Security-Policy',
              `${response.getHeader('Content-Security-Policy')}; media-src 'self'`);
            const trailer = url.searchParams.get('trailer');
            if (trailer && !trailers.some(item => item.version_id === trailer)) throw new StudioError('Pin this trailer to the current project first.', 409);
            return page(response, announcementEditPage(details, origin, trailers, trailer,
              trailer && store.content.trailerTrack(projectId, trailer)));
          }
          if (method !== 'POST' || !action) throw new StudioError('Method not allowed.', 405);
          const fields = await formData(request);
          if (action === 'save') store.announcements.save(projectId, fields);
          if (action === 'withdraw') store.announcements.withdraw(projectId, fields.version);
          if (action === 'publish') {
            const { trailer } = store.announcements.publicationPlan(projectId, fields.version);
            if (trailer) {
              if (!libraryFiles) throw new StudioError('The selected trailer is unavailable on this host.', 409);
              await libraryFiles.verify(trailer);
            }
            store.announcements.publish(projectId, fields.version);
          }
          return redirect(response, back);
        }
        const teaserPlacement = path.match(teaserPlacementRoute);
        if (teaserPlacement) {
          const [, projectId, kitId] = teaserPlacement;
          const base = `/studio/projects/${projectId}/marketing/launch`;
          back = base;
          if (!['GET', 'POST'].includes(method)) throw new StudioError('Open this teaser from Marketing.', 405);
          if (url.searchParams.size) throw new StudioError('Open one approved teaser at a time.', 400);
          const fields = method === 'POST' && await formData(request, 4096, ['requestId', 'review', 'assetId', 'destination', 'day']);
          const read = () => placementPreview(store, projectId, kitId, origin);
          const preview = read();
          back = preview.rehearsal;
          if (!libraryFiles) throw new StudioError('Restore the Library to check the approved clip.', 409);
          await rehearsalMedia({ store, webBuilds, libraryFiles, reviewMedia }, projectId, preview.source);
          const recheck = () => {
            const current = read();
            if (current.review !== preview.review || (fields && fields.review !== current.review)) {
              throw new StudioError('The release or teaser changed. Reopen the rehearsal.', 409);
            }
            return current;
          };
          if (fields) {
            const id = store.launchPlan.add(projectId, fields, recheck);
            return redirect(response, `${base}/kit/${kitId}#placement-${id}`);
          }
          const teaser = recheck();
          const details = store.launchPlan.details(projectId, teaser.kit.copy_id, kitId);
          const campaigns = details.placements.length ? store.audience.campaignTotals(projectId) : [];
          response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; media-src 'self'");
          return page(response, launchPlanPage({ ...details, teaser }, origin, new Map(campaigns.map(row => [row.id, row])),
            store.missions.scope(projectId)));
        }
        const launchTarget = path.match(launchPlanRoute);
        if (launchTarget) {
          const [, projectId, id, action] = launchTarget;
          const plan = store.launchPlan;
          const base = `/studio/projects/${projectId}/marketing/launch`;
          back = id ? `${base}#placement-${id}` : base;
          if (method === 'GET' && !id) {
            const copies = url.searchParams.getAll('copy');
            // A missing parameter opens the project plan. Empty or ambiguous links must never select another message.
            const copyId = copies.length > 1 ? '' : copies[0] ?? null;
            const details = plan.details(projectId, copyId);
            const campaigns = details.placements.some(item => item.campaign_id) ? store.audience.campaignTotals(projectId) : [];
            return page(response, launchPlanPage(details, origin, new Map(campaigns.map(row => [row.id, row])),
              store.missions.scope(projectId)));
          }
          if (method === 'GET' && action === 'copy') {
            const item = plan.handoff(projectId, id);
            response.setHeader('Content-Disposition', `attachment; filename="gamebrain-launch-${id}.txt"`);
            response.setHeader('Content-Type', 'text/plain; charset=utf-8');
            return response.end(`${item.title}\n\n${item.copy}\n\n${origin + campaignReleasePath(item.release_id, item.campaign_id)}\n`);
          }
          if (method === 'GET' && action === 'press') {
            const placement = plan.pressHandoff(projectId, id);
            return await downloadShareKit(response, store, projectId, placement.release_id, origin,
              { format: 'zip', campaignId: placement.campaign_id, placement }, libraryFiles);
          }
          if (method !== 'POST' || ['copy', 'press'].includes(action)) throw new StudioError('Method not allowed.', 405);
          const fields = await formData(request);
          if (!id) return redirect(response, `${base}#placement-${plan.add(projectId, fields)}`);
          if (action === 'follow-up') {
            const agents = await runner.listAgents?.().catch(() => []);
            if (typeof runner.validateTask !== 'function' || !Array.isArray(agents) || !agents.some(agent => agent.id === specialistConsultant.id)) {
              throw new StudioError('A placement follow-up needs an available local text model.', 409);
            }
            const missionId = store.missions.draftPlacementFollowUp(projectId, id, fields, (task, input) => runner.validateTask(task, input));
            return redirect(response, `/studio/projects/${projectId}/missions/${missionId}`);
          }
          if (action === 'prepare') {
            const versionIds = Object.keys(fields).filter(key => key.startsWith('press-') && fields[key] === 'yes').map(key => key.slice(6));
            plan.prepare(projectId, id, { releaseId: fields.releaseId, versionIds });
          }
          if (action === 'reschedule') plan.reschedule(projectId, id, fields);
          if (action === 'deliver') plan.recordDelivery(projectId, id, fields);
          if (action === 'cancel') plan.cancel(projectId, id);
          return redirect(response, back);
        }
        const audienceTarget = path.match(audienceRoute);
        if (audienceTarget) {
          const [, projectId, action] = audienceTarget;
          back = `/studio/projects/${projectId}/marketing/audience`;
          if (action === 'steam-report') {
            if (method !== 'POST') throw new StudioError('Method not allowed.', 405);
            const fields = await formData(request);
            const id = store.steamCampaigns.record(projectId, fields);
            return redirect(response, `${back}#steam-report-${id}`);
          }
          if (action === 'announcement') {
            if (method !== 'POST') throw new StudioError('Method not allowed.', 405);
            const id = store.announcements.createCampaign(projectId, await formData(request));
            return redirect(response, `${back}#announcement-campaign-${id}`);
          }
          if (action === 'announcement-review') {
            if (method !== 'POST') throw new StudioError('Method not allowed.', 405);
            if (typeof runner.validateTask !== 'function') throw new StudioError('Configure a local text specialist to review announcement campaigns.', 409);
            const id = store.missions.draftAnnouncementReview(projectId, await formData(request),
              (task, input) => runner.validateTask(task, input));
            return redirect(response, `/studio/projects/${projectId}/missions/${id}`);
          }
          if (action === 'analysis') {
            if (method !== 'POST') throw new StudioError('Method not allowed.', 405);
            const draft = store.audience.analysisDraft(projectId, await formData(request));
            const scope = store.missions.scope(projectId);
            const agents = canConsultSpecialists(scope) && runner.listAgents ? await runner.listAgents().catch(() => []) : [];
            const scopeId = Array.isArray(agents) && agents.some(agent => agent.id === specialistConsultant.id) ? scope.id : undefined;
            const id = store.missions.draftAudienceAnalysis(projectId, draft, scopeId, (task, input) => runner.validateTask?.(task, input));
            return redirect(response, `/studio/projects/${projectId}/missions/${id}`);
          }
          if (method === 'GET') return page(response, audiencePage(store.audience.projectReport(projectId), origin,
            store.announcements.campaignReport(projectId), store.missions.scope(projectId)));
          const id = store.audience.createCampaign(projectId, await formData(request));
          return redirect(response, `${back}#campaign-${id}`);
        }
        const pressMedia = path.match(pressMediaRoute);
        if (method === 'POST' && pressMedia) {
          const [, projectId, id, action] = pressMedia;
          back = `/studio/projects/${projectId}/marketing`;
          if (action === 'retire') store.marketing.retireMedia(projectId, id);
          else {
            if (!libraryFiles) throw new StudioError('Press asset storage is unavailable on this host.', 409);
            if (action === 'approve') {
              await libraryFiles.verify(store.marketing.mediaForApproval(projectId, id));
              store.marketing.approveMedia(projectId, id);
            } else {
              const fields = await formData(request);
              const draft = store.marketing.draftMedia(projectId, fields);
              return redirect(response, `${back}?revision=${store.marketing.assetRevision(projectId, draft, true)}#media-${draft}`);
            }
          }
          return redirect(response, `${back}?revision=${store.marketing.assetRevision(projectId, id, true)}#media-${id}`);
        }
        const reviewTarget=path.match(steamReviewRoute);
        if(reviewTarget){
          back='/studio/projects/'+reviewTarget[1]+'/marketing/steam';
          return await serveSteamReview(reviewTarget,{store,page,formData,request,response,render:steamReviewPage,check(){
            if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again.',401);
          }});
        }
        const steamTarget = path.match(steamKitRoute);
        if (steamTarget && (method === 'GET' || method === 'POST')) {
          const [, projectId, operation] = steamTarget;
          back = `/studio/projects/${projectId}/marketing/steam`;
          const project = store.project(projectId);
          if (operation === 'install') {
            if (method !== 'POST') throw new StudioError('Method not allowed.', 405);
            if (!steamInstall) throw new StudioError('Configure a Steam library folder on the Studio host.', 409);
            const selection = steamInstallSelection(await formData(request));
            const revision = store.steamInstalls.candidate(projectId, selection.revisionId);
            const check = await steamInstall(selection, revision);
            store.steamInstalls.save(projectId, revision.id, check);
            return redirect(response, back + '#install-checks');
          }
          const availableDepots = () => store.steamRevisions(projectId).filter(revision => revision.platform !== 'android' || androidApks);
          if (method === 'GET') return page(response, steamKitPage(project, availableDepots(), {
            canCheckInstall: Boolean(steamInstall),
            candidates: steamInstall ? store.steamInstalls.candidates(projectId) : [],
            checks: store.steamInstalls.list(projectId)
          }));
          const { appId, depots } = steamKitInput(await formData(request));
          const revisions = availableDepots();
          const prepared = [];
          for (const selection of depots) {
            const revision = revisions.find(item => item.id === selection.revisionId);
            if (!revision) throw new StudioError('Select an accepted build revision available for this project.', 409);
            const { jobId, kind } = revision.evidence;
            let job = null;
            if (jobId) job = kind === 'portable-engine' ? store.portableEngines.get(projectId, jobId) : store.godotJobs.build(projectId, jobId);
            prepared.push(await prepareSteamDepot(selection, revision, job, androidApks));
          }
          const stillAvailable = availableDepots();
          if (prepared.some(depot => !stillAvailable.some(revision => revision.id === depot.revision.id))) {
            throw new StudioError('A selected revision is no longer available for export.', 409);
          }
          return await downloadSteamKit(response, appId, prepared);
        }
        const prelaunchKit = path.match(prelaunchKitRoute);
        if (method === 'GET' && prelaunchKit) {
          const [, projectId] = prelaunchKit;
          back = `/studio/projects/${projectId}/marketing#prelaunch-kits`;
          return await downloadPrelaunchKit(response, store, projectId, { revisionId: url.searchParams.get('revision'),
            campaignId: url.searchParams.get('campaign') }, origin, libraryFiles);
        }
        const readers = path.match(readersRoute);
        if (readers) {
          const [, projectId, assetId] = readers;
          const base = '/studio/projects/' + projectId;
          back = base + '/marketing/assets/' + assetId + '/review';
          const responses = store.marketing.invitationResponses;
          const subject = slot => audienceSubject(assetId, slot);
          const current = slot => firstPlays.current(session, subject(slot));
          if (method === 'GET' && url.searchParams.has('status')) {
            const item = current(choice(url.searchParams.get('status'), invitationSides, 'invitation'));
            return canvasReply(response, { id: item?.id, waiting: Boolean(item?.invite) });
          }
          const info = responses.read(projectId, assetId, false);
          const { revisionId, kit } = info.item;
          const variant = store.comparisonVariant(projectId, revisionId);
          const medium = kit ? 'teaser' : variant.build ? 'game' : variant.media ? 'film' : 'words';
          if (method === 'POST') {
            const fields = await formData(request);
            const checkHost = () => {
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
            };
            checkHost();
            if (fields.intent === 'ask') {
              if (!runner.localTextConfigured) throw new StudioError('Configure a local text model first.', 409);
              const id = store.missions.draftInvitationReview(projectId, assetId, fields, (task, input) => runner.validateTask(task, input));
              return redirect(response, base + '/missions/' + id);
            }
            const slot = choice(fields.slot, invitationSides, 'invitation');
            if (fields.close) firstPlays.cancel(session, subject(slot), fields.close);
            else {
              if (fields.intent !== 'invite' || fields.medium !== medium) throw new StudioError('Check the message and preview first.', 409);
              const check = () => {
                responses.read(projectId, assetId);
                const source = variant.build?.cinematic?.revisionId;
                if (medium === 'game' && (store.npcCards.revision(revisionId) || (source && store.npcCards.revision(source)))) {
                  throw new StudioError('This playtest cannot use live characters.', 410);
                }
              };
              check();
              const preview = {};
              if (medium === 'game') {
                if (!webBuilds) throw new StudioError('Restore the playable build first.', 409);
                await webBuilds.verify(variant.build);
                preview.build = variant.build;
              } else if (medium !== 'words') {
                if (!reviewMedia) throw new StudioError('Restore the private video first.', 409);
                preview.film = kit ? { media: store.content.render(projectId, kit.render_id).preview }
                  : { media: variant.media, captions: variant.captions };
                await reviewMedia.verify(preview.film.media);
              }
              checkHost();
              check();
              firstPlays.inviteReader(session, projectId, revisionId, { assetId, slot, medium, words: info.words[slot] }, preview, check);
            }
            return redirect(response, path);
          }
          const scope = store.missions.scope(projectId);
          const review = url.searchParams.has('mission') && store.missions.details(projectId, url.searchParams.get('mission'));
          if (review && review.invitationReview?.assetId !== assetId) throw new StudioError('Choose a review for this invitation.', 404);
          const active = {}, replies = {}, selected = {};
          for (const slot of ['a', 'b']) {
            active[slot] = current(slot);
            replies[slot] = responses.list(projectId, assetId, slot);
            const id = review ? review.invitationReview[slot] : url.searchParams.get(slot);
            if (!id) continue;
            const note = responses.report(projectId, id);
            if (note.asset_id !== assetId || note.slot !== slot) throw new StudioError('Choose a response to this message.', 404);
            if (!replies[slot].some(n => n.id === id)) replies[slot].unshift(note);
            selected[slot] = id;
          }
          response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; script-src 'self'; connect-src 'self'");
          return page(response, readerDesk(store.project(projectId), info, { medium, active, replies, selected, review,
            scope: runner.localTextConfigured && canConsultSpecialists(scope) && scope, history: responses.history(projectId, assetId) }));
        }
        const invitation = path.match(invitationRoute);
        if (invitation) {
          const [, projectId, noteId] = invitation;
          const invitations = store.marketing.invitations;
          back = `/studio/projects/${projectId}/canvas?note=${noteId}`;
          const editor = id => redirect(response, `/studio/projects/${projectId}/marketing/assets/${id}/review`);
          if (method === 'GET') {
            const item = invitations.source(projectId, noteId);
            if (item.assetId) return editor(item.assetId);
            if (item.held) throw new StudioError('Recheck the release and the original approvals before starting a draft.', 409);
            return page(response, invitationPage(store.project(projectId), item));
          }
          if (method === 'POST') return editor(invitations.save(projectId, noteId, await formData(request)));
        }
        const marketingTarget = path.match(marketingRoute);
        if (marketingTarget) {
          const [, projectId, resource, assetId, operation, releaseId] = marketingTarget;
          const marketing = store.marketing;
          const projectPath = `/studio/projects/${projectId}`;
          back = `${projectPath}/marketing`;
          if (operation === 'review') {
            back = path;
            if (method === 'GET') {
              const detail = marketing.copyReview(projectId, assetId, url.searchParams.get('mission'));
              const revisionId = detail.asset.revision_id;
              if (detail.asset.invitation_note) detail.invitation = marketing.invitations.source(projectId, detail.asset.invitation_note);
              const variant = store.comparisonVariant(projectId, revisionId);
              const player = !detail.invitation?.kit && webBuilds && variant.build && prepareScreening(revisionId, variant.build, origin, session);
              response.setHeader('Content-Security-Policy', `${response.getHeader('Content-Security-Policy')}; frame-src 'self'; media-src 'self'; script-src 'self'`);
              return page(response, copyReviewPage(store.project(projectId), detail, {
                ...variant, ...player, videoAvailable: Boolean(reviewMedia && variant.media)
              }, store.missions.scope(projectId), runner.localTextConfigured));
            }
            if (method === 'POST') {
              const fields = await formData(request);
              if (fields.intent === 'pair') {
                if (Object.keys(fields).some(key => key !== 'intent' && key !== 'version')) {
                  throw new StudioError('Use the saved wording and original teaser.', 409);
                }
                const pair = marketing.invitations.pair(projectId, assetId, fields.version);
                const query = new URLSearchParams();
                if (pair.comparisonId) query.set('comparison', pair.comparisonId);
                query.set('kit', pair.id);
                return redirect(response, `${projectPath}/revisions/${pair.revisionId}/rehearsal?${query}`);
              }
              if (fields.intent === 'ask') {
                if (!runner.localTextConfigured || typeof runner.validateTask !== 'function') {
                  throw new StudioError('Configure a local text model for the copy review team.', 409);
                }
                const id = store.missions.draftCopyReview(projectId, assetId, fields, (task, input) => runner.validateTask(task, input));
                return redirect(response, `${projectPath}/missions/${id}`);
              }
              if (fields.intent === 'save') marketing.saveCopy(projectId, assetId, { ...fields, copy: fields.copy?.replaceAll('\r\n', '\n') });
              else if (fields.intent === 'approve') marketing.approveCopy(projectId, assetId, fields.version, fields);
              else throw new StudioError('Choose a copy review action.');
              return redirect(response, path + '#wording');
            }
          }
          if (method === 'GET' && releaseId) {
            return await downloadShareKit(response, store, projectId, releaseId, origin,
              { format: url.searchParams.get('format'), campaignId: url.searchParams.get('campaign') }, libraryFiles);
          }
          if (method === 'GET' && !resource && !assetId) {
            const sourceTask = url.searchParams.get('source');
            let audiencePlan;
            if (url.searchParams.has('fromPlan')) {
              if (sourceTask || url.searchParams.has('revision')) throw new StudioError('Open one campaign idea at a time.');
              const chosen = store.missions.details(projectId, url.searchParams.get('fromPlan'));
              if (!chosen.proposal || !chosen.canvasReplyPlan?.campaign) {
                throw new StudioError('Choose a first audience plan from this project.', 404);
              }
              audiencePlan = { id: chosen.id, brief: chosen.canvasReplyPlan.campaign };
            }
            const announcement = store.announcements.campaignReport(projectId);
            return page(response, marketingPage(marketing.details(projectId, url.searchParams.get('revision')), sourceTask ? marketing.source(projectId, sourceTask) : null,
              { scope: store.missions.scope(projectId), launchRevision: url.searchParams.get('revision'), audiencePlan,
                audienceDraft:store.production.audience.origin(projectId),
                teaserKits: store.teaserKits.list(projectId, url.searchParams.get('revision')),
                campaignLinks: store.audience.campaignLinks(projectId),
                announcementCampaigns: announcement.active ? announcement.links : [] }));
          }
          if (method === 'POST' && resource === 'mission') {
            const fields = await formData(request);
            let missionId;
            if (fields.intent === 'launch-team') {
              missionId = await launchTeamMission(projectId, fields);
            } else {
              missionId = store.missions.create(projectId, marketing.missionDraft(projectId));
            }
            return redirect(response, `${projectPath}/missions/${missionId}`);
          }
          if (method === 'POST' && (resource || assetId)) {
            if (resource === 'brief') {
              const fields = await formData(request);
              if (fields.comparisonId !== undefined) {
                store.comparisons.checkPreference(projectId, fields.comparisonId, fields.revisionId);
                back = `${projectPath}/comparisons/${fields.comparisonId}#next-revision`;
              } else if (fields.revisionId !== undefined) {
                store.revision(projectId, fields.revisionId);
                back += '?revision=' + fields.revisionId + '#launch-team';
              }
              const source = marketing.saveBrief(projectId, fields);
              if (source) back = retestReleasePath(projectPath, source) + '#next-revision';
            }
            if (resource === 'assets') {
              const fields = await formData(request);
              const id = marketing.addCopy(projectId, fields);
              return redirect(response, `${back}?revision=${marketing.assetRevision(projectId, id)}#asset-${id}`);
            }
            if (operation === 'save') marketing.saveCopy(projectId, assetId, await formData(request));
            if (operation === 'approve') {
              const { version } = await formData(request);
              marketing.approveCopy(projectId, assetId, version);
            }
            if (operation === 'retire') marketing.retireCopy(projectId, assetId);
            return redirect(response, assetId ? `${back}?revision=${marketing.assetRevision(projectId, assetId)}#asset-${assetId}` : back);
          }
        }
        const councilTarget = path.match(councilRoute);
        if (councilTarget) {
          const [, projectId, revisionId] = councilTarget;
          const source = store.councilSource(projectId, revisionId);
          back = path;
          const scope = store.missions.scope(projectId);
          if (method === 'GET') {
            return page(response, councilPage(store.project(projectId), source, store.missions.revisionCouncils(projectId, revisionId), scope,
              store.missions.automaticCouncilStatus(projectId, revisionId)));
          }
          if (!canConveneCouncil(scope)) throw new StudioError('Allow Plan for the local review council in the project scope.', 409);
          const { observations } = await formData(request);
          const assignments = await councilAssignments(runner, scope);
          const packet = await councilPacket(source, observations, { reviewMedia, webBuilds,
            verifyAndroidRelease: evidence => verifyCouncilAndroidRelease(evidence, androidApks, androidBundles),
            verifyDesktopPackage: evidence => verifyDesktopStartupPackage(desktopStartupBuild(store, projectId, evidence), evidence) });
          const id = store.missions.draftCouncil(projectId, { scopeId: scope.id, packet, assignments, audienceNotes: source.audienceNotes });
          return redirect(response, `/studio/projects/${projectId}/missions/${id}`);
        }
        const casting = path.match(castingRoute);
        const portrait = casting ?? path.match(portraitRoute);
        if (portrait) {
          const [, projectId, item, operation] = portrait;
          const base = '/studio/projects/' + projectId;
          back = casting ? base + '/casting' + (item ? '/' + item : '') : base + '/characters/' + item + '/studio';
          if (!['GET', 'POST'].includes(method)) throw new StudioError('Open Character studio.', 405);
          const open = casting ? openCasting : operation === 'play' ? openScene : operation === 'voice' ? openReadings : openPortrait;
          const result = await open({
            pin: libraryFiles && pinRender,
            projectId, ...(casting ? { id: item } : { cardId: item }), operation, store, runner, libraryFiles, reviewMedia, query: url.searchParams,
            fields: method === 'POST' ? await formData(request, casting ? 64 * 1024 : 16 * 1024) : null,
            authorize() {
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
            }
          });
          if (result.page) {
            response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') +
              "; script-src 'self'; connect-src 'self'; media-src 'self'");
            return page(response, result.page);
          }
          if (result.levels) return canvasReply(response, result);
          if (result.comparison) {
            response.setHeader('Content-Type', 'text/html; charset=utf-8');
            response.setHeader('Content-Disposition', 'attachment; filename="gamebrain-performance-review.html"');
            return response.end(result.comparison);
          }
          if (result.rehearsal) {
            response.setHeader('Content-Type', 'application/zip');
            response.setHeader('Content-Disposition', 'attachment; filename="gamebrain-godot-performance.zip"');
            return await writeProjectZip(response, result.rehearsal);
          }
          if (result.conversation) return redirect(response, back + '/play?' + new URLSearchParams(result.conversation));
          if (result.mission) return redirect(response, base + '/missions/' + result.mission);
          const studio = result.cardId ? base + '/characters/' + result.cardId + '/studio' : back;
          return redirect(response, studio + '?take=' + result.id);
        }
        const charactersTarget = path.match(charactersRoute);
        if (charactersTarget) {
          const [, projectId, character] = charactersTarget;
          back = '/studio/projects/' + projectId + '/characters';
          if (method === 'GET' && !character) {
            return page(response, charactersPage(store.project(projectId), store.npcCards.list(projectId), Boolean(npcPreview)));
          }
          if (method === 'POST') {
            store.npcCards.save(projectId, await formData(request, 16 * 1024), character);
            return redirect(response, back);
          }
        }
        const toolsTarget = path.match(projectToolsRoute);
        if (toolsTarget) {
          const [, projectId, suggest, searchId, action] = toolsTarget;
          const project = store.project(projectId);
          const base = `/studio/projects/${projectId}`;
          const index = `${base}/tools`;
          back = searchId ? `${index}/${searchId}` : index;
          const scope = store.missions.scope(projectId);
          const canPlan = canConsultSpecialists(scope);
          if (method === 'GET' && !action && !suggest) {
            const sourceMission = !searchId && url.searchParams.get('from');
            const suggestion = sourceMission && store.missions.toolSearchSuggestion(projectId, sourceMission, url.searchParams.get('option'));
            return page(response, toolSearchPage(project, store.toolSearch.recent(projectId),
              searchId && store.toolSearch.get(projectId, searchId), canPlan, suggestion));
          }
          if (method === 'POST' && suggest) {
            back = `${base}#conversation`;
            if (!canPlan || typeof runner.validateTask !== 'function') {
              throw new StudioError('Configure a local text model and allow Plan for Local specialist conversations.', 409);
            }
            const { briefId, scopeId, toolRequestId } = await formData(request);
            const missionId = store.missions.draftToolSearchPlan(projectId, { briefId, scopeId, requestId: toolRequestId },
              (task, input) => runner.validateTask(task, input));
            return redirect(response, `${base}/missions/${missionId}`);
          }
          if (method === 'POST' && !searchId) {
            const { id, keywords } = await formData(request);
            const query = toolQuery(keywords);
            if (!store.toolSearch.existing(projectId, id, query)) {
              store.toolSearch.save(projectId, id, query, await githubToolSearch(query));
            }
            return redirect(response, `${index}/${id}`);
          }
          if (method === 'POST' && action === 'review') {
            if (!canPlan || typeof runner.validateTask !== 'function') {
              throw new StudioError('Configure a local text model and allow Plan for Local specialist conversations.', 409);
            }
            const fields = await formData(request);
            const choices = Object.keys(fields).filter(key => key.startsWith('repo-') && fields[key] === 'yes').map(key => key.slice(5));
            store.toolSearch.select(projectId, searchId, choices);
            const workers = await runner.listAgents?.().catch(() => []) ?? [];
            const availableWorkers = (Array.isArray(workers) ? workers : []).filter(worker => scope.agents.includes(worker?.id) &&
              typeof worker.name === 'string' && Array.isArray(worker.actions)).map(worker => ({
              name: worker.name.slice(0, 80), actions: scope.actions.filter(action => worker.actions.includes(action))
            })).filter(worker => worker.actions.length).slice(0, 12);
            const missionId = store.missions.draftToolReview(projectId, searchId,
              { candidates: choices, question: fields.question, availableWorkers, scopeId: scope.id }, (task, input) => runner.validateTask(task, input));
            return redirect(response, `${base}/missions/${missionId}`);
          }
        }
        const panelTarget = path.match(panelRoute);
        if (panelTarget) {
          const [,projectId,id,part] = panelTarget;
          back=`/studio/projects/${projectId}/team/storyboard-artist`;
          const entry=store.missions.consultations.panelPair(projectId,id);
          if (part==='/stills') {
            if (method!=='GET') throw new StudioError('Open a frame study from the camera rehearsal.',405);
            back=path.slice(0,-part.length);
            const board=await frameArt({store,libraryFiles,projectId,entry,path,query:url.searchParams});
            if (sessions.find(origin,request.headers.cookie)?.id!==session.id) throw new StudioError('Sign in again to view project art.',401);
            response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy') + "; script-src 'self'");
            return page(response,board);
          }
          const keep=part==='/blender/keep';
          const blend=part==='/blender' || keep;
          const kit=part==='/kit' || blend;
          if (kit && method!=='POST') throw new StudioError('Download the kit from the camera rehearsal.',405);
          const blender=typeof runner.rehearsalScene==='function';
          if (blend && !keep && !blender) throw new StudioError('Set up native Blender on the Studio host first.',409);
          if (keep && !libraryFiles) throw new StudioError('Connect the Studio Library first.',409);
          const scoreId=url.searchParams.get('score');
          if (url.search && (url.searchParams.size!==1 || !/^[a-f0-9-]{36}$/u.test(scoreId))) {
            throw new StudioError('Choose one completed score in this project.');
          }
          const scores=store.missions.scores;
          const selected=scoreId ? scores.proposal(projectId,scoreId) : null;
          const choices=method==='GET' && !selected ? scores.recent(projectId).filter(row=>row.result==='completed') : [];
          const preview=framePreview(`/studio/projects/${projectId}`,path,entry,Boolean(libraryFiles),{selected,choices,blender});
          if (method==='GET') {
            response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy') + "; script-src 'self'");
            return page(response,preview.page(store.library.rehearsals.forCamera(projectId,preview.stamp)));
          }
          if (method!=='POST') throw new StudioError('Open a camera rehearsal to download it.',405);
          const form=await formData(request,128,selected && kit ? ['stamp','side'] : ['stamp']);
          const check=()=>{
            if (sessions.find(origin,request.headers.cookie)?.id!==session.id) throw new StudioError('Sign in again to download.',401);
          };
          check();
          if (keep) {
            preview.validate(form,true);
            const side=selected?form.side:'off';
            back=path.slice(0,-part.length)+url.search;
            await keepRehearsal({
              library:store.library,files:libraryFiles,projectId,
              selection:{stamp:preview.stamp,camera:id,score:scoreId,side},
              check() {
                check();
                const latest=store.missions.consultations.panelPair(projectId,id);
                if (cameraStamp(latest,scoreId?scores.proposal(projectId,scoreId):null)!==preview.stamp) {
                  throw new StudioError('The rehearsal changed. Choose the scene again.',409);
                }
              },
              async produce() {
                if (!blender) throw new StudioError('Set up native Blender on the Studio host first.',409);
                const output=await preview.download(form,true);
                const result=await packedTake(runner.rehearsalScene,output,side,check);
                return {scene:result.bytes,mix:output['film.wav'],blender:result.version};
              }
            });
            return redirect(response,back+'#library-'+side);
          }
          const output=await preview.download(form,kit);
          check();
          if (kit) {
            const file=selected?'the-second-bell-score-'+form.side:'the-second-bell-cameras';
            if (blend) {
              const {bytes}=await packedTake(runner.rehearsalScene,output,selected?form.side:'off',check);
              check();
              response.setHeader('Content-Type','application/octet-stream');
              response.setHeader('Content-Disposition',`attachment; filename="${file}.blend"`);
              return response.end(bytes);
            }
            response.setHeader('Content-Type','application/zip');
            response.setHeader('Content-Disposition',`attachment; filename="${file}.zip"`);
            return await writeProjectZip(response,output);
          }
          response.setHeader('Content-Type','text/html; charset=utf-8');
          const name=selected?'the-second-bell-cameras-and-score':'the-second-bell-cameras';
          response.setHeader('Content-Disposition',`attachment; filename="${name}.html"`);
          return response.end(output);
        }
        if (method === 'GET' && path === '/studio/crew-planner.html') {
          const output = await crewPlanner();
          response.setHeader('Content-Type','text/html; charset=utf-8');
          response.setHeader('Content-Disposition','attachment; filename="GameBrain-Crew-planner.html"');
          return response.end(output);
        }
        const providerTarget = path.match(providersRoute);
        if (providerTarget) {
          const [,projectId,step]=providerTarget;
          const project=store.project(projectId);
          const conversation=store.missions.consultations;
          back='/studio/projects/'+projectId+'/providers';
          const modelPage=url.searchParams.get('modelPage');
          const view=(review,saved=false,limits)=>{
            const clients=runner.subscriptionClients?.() ?? [];
            if (clients.some(client=>client.code==='ready' && supportsLimits(client.kind,client.version))) {
              response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy') + "; script-src 'self'; connect-src 'self'");
            }
            return page(response,providerPage(project,{
              clients:clients.length?clients:subscriptionRegistry([]).status(),
              replies:clients.some(client=>client.models.length)?conversation.subscriptionReplies(projectId):undefined,
              work:conversation.savedModelTasks(projectId,review?.changes.map(role=>role.id),modelPage),
              available:runner.specialistModelOptions?.()??[],routing:conversation.routing(projectId),
              configuredLocalModel:runner.configuredLocalModel,
              requiresChoice:runner.needsRoleModel || !runner.localTextConfigured,review,saved,limits
            }));
          };
          if (method==='GET' && !step) return view(undefined,url.searchParams.get('saved')==='1');
          if (method!=='POST' || !step) throw new StudioError('Open the project’s model settings.',404);
          const stillSignedIn=()=>{
            if (sessions.find(origin,request.headers.cookie)?.id!==session.id) throw new StudioError('Sign in again.',401);
          };
          if (step==='refresh') {
            const {provider}=await formData(request,256,['provider']);
            if (!isSubscription(provider) || !runner.refreshSubscription) throw new StudioError('Choose an enabled client.');
            stillSignedIn();
            await runner.refreshSubscription(provider);
            return redirect(response,back+'#client-'+provider);
          }
          if (step==='limits') {
            const {provider,choice}=await formData(request,256,['provider','choice']);
            if (!isSubscription(provider) || !runner.subscriptionLimits) throw new StudioError('Choose an enabled client.');
            stillSignedIn();
            const limits=await runner.subscriptionLimits(provider,choice);
            stillSignedIn();
            return view(undefined,false,limits);
          }
          const fields=await formData(request,1024,['group','modelId','stamp'],step==='review'?['replace']:['replace','allow','receipt']);
          const routing=conversation.routing(projectId);
          const review=reviewAssignment(fields,routing,runner.specialistModelOptions?.()??[]);
          if (step==='review') return view(review);
          if (review.receipt!==fields.receipt) throw new StudioError('Review the exact roles and model before saving.',409);
          const model=await confirmedModel(runner,fields,routing);
          stillSignedIn();
          conversation.assignModels(projectId,review,model,fields.stamp);
          return redirect(response,back+'?saved=1');
        }
        const teamTarget = path.match(teamRoute);
        if (teamTarget) {
          const [, projectId, roleId, messageId, settings] = teamTarget;
          const project = store.project(projectId);
          const directory = `/studio/projects/${projectId}/team`;
          const scope = store.missions.scope(projectId);
          const enabled = canConsultSpecialists(scope);
          back = roleId ? `${directory}/${roleId}` : directory;
          if (method === 'GET' && !roleId) {
            response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy') + "; script-src 'self'; connect-src 'self'");
            return page(response, specialistDirectory(project, (url.searchParams.get('q') ?? '').trim().slice(0, 120), {
              enabled: enabled && (runner.specialistTextConfigured ?? runner.localTextConfigured)!==false && typeof runner.validateTask==='function',
              clients: clientAssignments(projectId, store.missions.consultations.routing(projectId)),
              scope, latest:store.latestRevision(projectId), history:store.missions.consultations.directoryHistory(projectId)
            }));
          }
          const role = findSpecialist(roleId);
          if (!role) throw new StudioError('Specialist not found.', 404);
          const conversations = store.missions.consultations;
          if (settings === 'opinion') {
            if (method === 'GET' && url.searchParams.size === 1 && url.searchParams.has('reply')) {
              const preview = conversations.previewOpinion(projectId, roleId, url.searchParams.get('reply'));
              if (isSubscription(preview.settings.specialistModel?.provider) ||
                  !preview.settings.specialistModel && runner.needsRoleModel)
                throw new StudioError('Second opinions use up to three local passes. Choose a local model for the reviewer in Studio team.',409);
              return page(response, specialistOpinionPage(project, role, scope, preview));
            }
            if (method !== 'POST' || url.search) throw new StudioError('Open one completed reply for review.');
          }
          const [performance, duplicate] = url.searchParams.getAll('performance');
          const [crewSource,otherSource] = url.searchParams.getAll('crewSource');
          if (duplicate !== undefined) throw new StudioError('Open one timing review.');
          if (otherSource !== undefined || (crewSource !== undefined && (performance !== undefined || !crewSource ||
              (method === 'GET' ? messageId || settings : settings !== 'research')))) {
            throw new StudioError('Open one crew suggestion or one timing review.');
          }
          if (method === 'GET' && !messageId && !settings) {
            const [panel,duplicatePanel] = url.searchParams.getAll('panel');
            const [round,duplicateRound]=url.searchParams.getAll('round');
            if(round!==undefined && (panel!==undefined||duplicateRound!==undefined||performance!==undefined||crewSource!==undefined)){
              throw new StudioError('Choose one source for this question.');
            }
            if (panel!==undefined && (roleId!=='storyboard-artist' || duplicatePanel!==undefined || performance || crewSource)) {
              throw new StudioError('Choose one decision for the Storyboard Artist.');
            }
            const history = conversations.thread(projectId, roleId, Number(url.searchParams.get('page') ?? 1),panel);
            const music = role.id==='score-composer' && history.messages.some(message=>message.skill_inputs);
            const voice = enabled && enableDictation(response,false,music);
            // Every specialist has a practice page, including roles without
            // a calculator, research provider or dictation model.
            if (!voice) response.setHeader('Content-Security-Policy',
              response.getHeader('Content-Security-Policy') + "; script-src 'self'" +
              (enabled && researchReference(role) ? "; connect-src 'self'" : '') + (music ? "; media-src 'self'" : ''));
            return page(response, specialistConversationPage(project, role, history, scope, libraryFiles && {
              active: conversations.guides(projectId, roleId), available: store.library.references(projectId)
            }, { selected: conversations.modelReference(projectId, roleId), options: runner.specialistModelOptions?.() ?? [],
              configuredLocalModel:runner.configuredLocalModel,
              work:conversations.savedModelTasks(projectId,[roleId],url.searchParams.get('modelPage')),
              roleId,historyPage:history.page,stamp:conversations.routing(projectId).stamp,requiresChoice:runner.needsRoleModel },
            voice, performance !== undefined ? store.missions.syncReviews.research(projectId, performance, roleId) : undefined,
            enabled ? issueSources(role,store.toolSearch,projectId) : [],
            crewSource && store.missions.researchFromCrew(projectId,crewSource,role),
            round!==undefined?store.rounds.question(projectId,round,roleId):undefined,
            conversations.assignments(projectId,roleId,url.searchParams.get('workBefore'))));
          }
          if (method === 'POST' && ['issues','discussion'].includes(settings)) {
            const search = settings === 'issues';
            const { scopeId, tracker, keywords, number } = await formData(request, 1536, ['scopeId','tracker',search ? 'keywords' : 'number']);
            const check = () => {
              if (!enabled || scopeId !== scope.id || store.missions.scope(projectId)?.id !== scopeId ||
                sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Reopen the specialist.',409);
              const source = issueSources(role,store.toolSearch,projectId).find(item=>item.key === tracker);
              if (!source) throw new StudioError('Choose a public repository from this project.',409);
              return source.name;
            };
            const repo = check();
            const result = search ? await searchIssues(repo,keywords,issueRequest) : await readIssue(repo,number,issueRequest);
            if (check() !== repo) throw new StudioError('Review the current repository selection.',409);
            return canvasReply(response,result);
          }
          if (method === 'POST' && ['topic', 'release', 'timing', 'control', 'delivery'].includes(settings)) {
            if (['control', 'delivery'].includes(settings) && url.search) throw new StudioError('Choose a fixed reference.');
            const fixed = settings !== 'topic';
            const channels = url.searchParams.getAll('channel');
            if (settings === 'release' && channels.length > 1) throw new StudioError('Choose one release channel.');
            const { topic, scopeId } = await formData(request, 128, [fixed ? 'scopeId' : 'topic']);
            const check = () => {
              if (!enabled || (fixed && scopeId !== scope.id) || store.missions.scope(projectId)?.id !== scope.id ||
                  sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Reopen the specialist.', 409);
            };
            check();
            const result = settings === 'timing' ? await readTimingReference(role.id, timingRequest)
              : settings === 'control' ? await readControlReference(role.id, controlRequest)
              : settings === 'delivery' ? await readDeliveryReference(role.id, deliveryRequest)
              : settings === 'release' ? await fetchEngineRelease(role.id, releaseRequest, channels[0])
              : { posts: await publicTopic(role, topic, forumRequest) };
            check();
            return canvasReply(response, result);
          }
          if (method === 'POST' && settings === 'research') {
            const fields = await formData(request, 48 * 1024, role.id === 'custom-engine-specialist' ?
              [...researchFields, 'engineName'] : role.id === 'unreal-specialist' ? [...researchFields, 'editorChannel'] : researchFields, ['handoff', 'delivery', 'deliveryCheck']);
            if (performance !== undefined) fields.performanceReview = performance;
            if (crewSource !== undefined) fields.crewSource = crewSource;
            if (!enabled || !runner.validateTask || !await runner.localTextReady?.()) {
              throw new StudioError('Check local specialist planning access and the text model.', 409);
            }
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
            const id = store.missions.draftEngineResearch(projectId, role, fields, (task, input) => runner.validateTask(task, input));
            return redirect(response, `/studio/projects/${projectId}/missions/${id}`);
          }
          if (method === 'POST' && settings === 'guides') {
            if (!libraryFiles) throw new StudioError('Library guides are unavailable on this host.', 409);
            const { versionId, operation } = await formData(request);
            conversations.changeGuide(projectId, roleId, versionId, operation);
            return redirect(response, `${back}#specialist-guides`);
          }
          if (method === 'POST' && settings === 'model') {
            const fields=await formData(request,1024,['modelId'],['stamp','allow']);
            const routing=conversations.routing(projectId);
            const model=await confirmedModel(runner,fields,routing);
            if (sessions.find(origin,request.headers.cookie)?.id!==session.id) throw new StudioError('Sign in again.',401);
            conversations.changeModel(projectId, roleId, model,routing.stamp);
            return redirect(response, `${back}#specialist-model`);
          }
          if (method === 'POST' && messageId) {
            conversations.share(projectId, roleId, messageId);
            return redirect(response, `${back}#message-${messageId}`);
          }
          if (method === 'POST') {
            if (!enabled) throw new StudioError('Allow Plan for local specialist conversations in the project scope.', 409);
            const fields = settings === 'opinion'
              ? await formData(request, 8192, ['id', 'message', 'reviewId', 'reviewStamp'])
              : await formData(request);
            if (settings !== 'opinion' && (fields.reviewId !== undefined || fields.reviewStamp !== undefined)) {
              throw new StudioError('Open the second opinion preview first.');
            }
            if (typeof runner.validateTask !== 'function') throw new StudioError('Start Studio with a configured local text model.', 409);
            runner.validateTask({ agentId: specialistConsultant.id, action: 'plan' }, { consultation: { roleId } });
            const selected = conversations.modelReference(projectId, roleId);
            if (isSubscription(selected?.provider) && (settings==='opinion' || fields.panel))
              throw new StudioError('Choose a local model for second opinions and storyboard panel reviews.',409);
            if (fields.connection!==(isSubscription(selected?.provider)?selected.digest:undefined))
              throw new StudioError('The selected provider changed. Read the current destination before sending.',409);
            if (!selected && runner.needsRoleModel)
              throw new StudioError('Choose a model for this specialist before asking a question.',409);
            if (selected) {
              const current = await runner.specialistModel?.(selected.id).catch(() => null);
              if (current?.provider !== selected.provider || current?.model !== selected.model || current?.digest !== selected.digest) {
                throw new StudioError('The selected specialist model changed or is unavailable. Check the role’s model setting.', 409);
              }
            } else {
              const agents = await runner.listAgents().catch(() => []);
              if (!Array.isArray(agents) || !agents.some(agent => agent?.id === specialistConsultant.id)) {
                throw new StudioError('The local specialist model is unavailable. Check the installed model and its settings.', 409);
              }
            }
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
            const { id } = conversations.ask(projectId, roleId, { ...fields, scopeId: scope.id, expectedModel: selected ?? null });
            return redirect(response, `${back}#message-${id}`);
          }
        }
        const missionTarget = path.match(missionsRoute);
        if (missionTarget) {
          const [, projectId, resource, missionId, operation, taskId, taskAction] = missionTarget;
          const project = store.project(projectId);
          const index = `/studio/projects/${projectId}/missions`;
          const missions = store.missions;
          back = missionId ? `${index}/${missionId}` : index;
          if (method === 'GET' && !resource) {
            let discovered = null;
            if (url.searchParams.get('agents') === '1') {
              const agents = await runner.listAgents().catch(() => null);
              discovered = Array.isArray(agents) ? agents.filter(agent =>
                typeof agent?.id === 'string' && typeof agent.name === 'string') : [];
            }
            const briefId = url.searchParams.get('brief');
            const brief = briefId ? store.projectBrief(projectId, briefId) : null;
            const scope = missions.scope(projectId);
            return page(response, missionIndex(project, missions.list(projectId), scope, discovered, brief,
              { canBuildAndroid: runner.canBuildAndroid, canBuildGodotWeb: runner.canBuildGodotWeb, godotConfigured: runner.godotConfigured,
                godotDesktopPlatform: runner.godotDesktopPlatform, canCheckAndroid: runner.canCheckAndroid,
                stagedEditors: runner.stagedEditors,
                portableEngineConfigured: runner.portableEngineConfigured, canBuildUnity: runner.canBuildUnity, canBuildUnreal: runner.canBuildUnreal,
                browserQaConfigured: runner.browserQaConfigured, desktopStartupPlatform: runner.desktopStartupPlatform,
                networkBuildOptions: runner.networkBuildOptions?.(scope?.workspace, scope?.agents) }));
          }
          if (method === 'GET' && missionId && !operation) {
            if (url.searchParams.has('previewProgress')) {
              const status = missions.previewStatus(projectId, missionId);
              if (!status) throw new StudioError('Preview mission not found.', 404);
              return canvasReply(response, status);
            }
            const details = missions.details(projectId, missionId);
            details.production = productionReview(store, details, missionDispatch, Boolean(reviewMedia));
            if (url.searchParams.has('productionProgress')) {
              if (!details.production) throw new StudioError('Open this mission to check the current work.', 404);
              return canvasReply(response, details.production);
            }
            const idea = store.studioIdea(projectId);
            const fromPlan = id => id && (id === missionId || details.proposal?.mission_id === id);
            const firstInput = JSON.parse(details.tasks[0]?.input ?? 'null');
            const source = firstInput?.specialistWork?.canvasSource;
            const parentMeeting = source?.kind === 'handoff' && source.missionId;
            if (idea) {
              const linked = id => id && (fromPlan(id) || parentMeeting === id);
              details.projectTeam = linked(idea.intro_mission) ? 'leads' : linked(idea.plan_mission) ? idea.direction :
                linked(idea.other_mission) ? idea.other : null;
            }
            const reviewId = parentMeeting || details.proposal?.mission_id ||
              ((firstInput?.leadReview || firstInput?.canvasQuestion?.teamPlan) && missionId);
            if (!details.projectTeam && reviewId && missions.briefMeeting(projectId, reviewId)) {
              details.projectTeam = 'brief.' + reviewId;
            }
            details.ideaView = fromPlan(idea?.other_mission) ? idea.other : undefined;
            details.fromIdea = idea && (idea.intro_mission === missionId || fromPlan(idea.plan_mission) || details.ideaView ||
              (details.prototype?.firstMove && store.ideaPlans(projectId).some(plan => plan.id === details.prototype.firstMove.id)));
            const filmTasks = details.tasks.filter(task => task.input && JSON.parse(task.input).blenderShot?.film);
            if (url.searchParams.has('filmProgress')) {
              const task = filmTasks.find(t => t.id === url.searchParams.get('filmProgress'));
              if (!task) throw new StudioError('Film render not found.', 404);
              const total = JSON.parse(task.input).blenderShot.endFrame;
              return canvasReply(response, { state: task.run_state, total,
                completed: task.run_state === 'completed' ? total : task.film_frames ?? 0 });
            }
            if (details.complete && details.engineStudy?.roleId === 'godot-specialist' &&
                details.engineStudy.handoff?.roleId === 'controls-designer') {
              try { details.controlOffer = { ...missions.controlChecks.offer(projectId, missionId), connected: runner.canCheckControls }; }
              catch { details.controlOffer = { unavailable: true }; }
            }
            if (details.engineStudy || details.researchTrial || details.tasks.some(t => t.run_state === 'completed' && ['build', 'test', 'render'].includes(t.action))) {
              details.research = missions.researchOptions(projectId, missionId);
              if (details.research?.repeat) details.research.repeat.connected = Boolean(runner.canMeasurePerformance);
            }
            const framing = details.research?.review?.run.kind === 'Camera render' || details.research?.trial?.original.kind === 'Camera render' ||
              details.research?.records?.some(run => run.kind === 'Camera render');
            if (filmTasks.length || details.previewStatus?.live || details.production || framing) response.setHeader('Content-Security-Policy',
              response.getHeader('Content-Security-Policy') + "; script-src 'self'; connect-src 'self'");
            if (details.production || framing) response.setHeader('Content-Security-Policy',
              response.getHeader('Content-Security-Policy') + "; media-src 'self'");
            if (details.prototypeRepair || details.tasks.some(task => task.player_trace)) response.setHeader('Content-Security-Policy',
              response.getHeader('Content-Security-Policy') + "; img-src 'self'");
            if(details.meetingRoom)details.crewRetry=missions.retries.view(projectId,missionId,{
              defaultModel:runner.configuredLocalModel,required:runner.needsRoleModel
            });
            if (details.canvasQuestion && (details.canvasQuestion.catchUp ||
                details.tasks.some(t => ['failed','interrupted'].includes(t.run_state)))) {
              const panel = missions.catchUp.view(projectId,missionId);
              if (panel) details.catchUp = { ...panel,defaultModel:runner.configuredLocalModel,required:runner.needsRoleModel };
            }
            if (details.canvasQuestion?.source.comparisonId) details.directions = await savedEdits(project, details.id, false);
            return page(response, missionPage(project, details, missions.scope(projectId), departments, {
              scene: details.canvasQuestion && store.storyLab.missionTake(projectId,missionId),
              experiment: details.releaseObservation && store.releaseExperiment(projectId, details.releaseObservation.briefId),
              canContinueRepair: Boolean(details.prototypeRepair && runner.browserQaConfigured && runner.modelTrialOptions?.length &&
                canRepairPrototype(missions.scope(projectId), modelTrialSpecialist.id)),
              canSaveDocuments: Boolean(libraryFiles),
              previewTools: previewTools(),
              canRetestProposal: runner.browserBuildConfigured && runner.browserQaConfigured,
              canRetestMappedGodot: runner.browserQaConfigured && Boolean(details.mappedGodotCandidate) &&
                runner.networkBuildOptions?.(missions.scope(projectId)?.workspace, [details.mappedGodotCandidate])
                  .some(worker => worker.id === details.mappedGodotCandidate),
              canRetestGodotRepair: runner.canBuildGodotWeb && runner.browserQaConfigured,
              godotDesktopRepairPlatform: runner.sourceReviewConfigured && runner.godotDesktopPlatform,
              canRepairAndroid: runner.sourceReviewConfigured && runner.canCheckAndroid,
              editorRepairEngines: runner.sourceReviewConfigured ? runner.stagedEditors : [],
              testedBuildEngines: runner.testedBuildEngines,
              documents: libraryFiles ? store.library.handoffDocuments(projectId) : [],
              references: libraryFiles && details.state === 'draft' ? store.library.references(projectId) : []
            }));
          }
          if (missionId && operation === 'screening' && !taskId) {
            if (method !== 'POST') throw new StudioError('Save the screening from the finished mission.', 405);
            const { renderId, sha256, label } = await formData(request, 4096, ['renderId', 'sha256', 'label']);
            const render = finishedCut(store, missions.details(projectId, missionId));
            if (!reviewMedia || !render || render.id !== renderId || render.preview.sha256 !== sha256) {
              throw new StudioError('Open the finished cut and check the exact preview before saving.', 409);
            }
            await reviewMedia.verify(render.preview);
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again to save the screening.', 401);
            // A second tab may have saved the same preview while the host checked its bytes.
            const saved = store.content.render(projectId, renderId);
            const revisionId = saved.revision_id ?? store.addRevision(projectId, {
              missionId, label, destination: 'watch', notes: 'Private screening of ' + render.title + '.'
            }, null, render.preview, null, null, { hostVideo: true, captionTrack: render.captions });
            return redirect(response, `/studio/projects/${projectId}/canvas?revision=${revisionId}`);
          }
          if (missionId && operation === 'release-candidate' && !taskId) {
            back += '/release-candidate';
            const review = store.candidateReview(projectId, missionId);
            if (method === 'POST') {
              for (const { browser, run } of review.artifacts) {
                if (browser) {
                  if (!webBuilds) throw new StudioError('The saved browser package is unavailable on this host.', 409);
                  await webBuilds.verify(browser.build);
                } else await verifyPortableResult(run);
              }
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) {
                throw new StudioError('Sign in again before preparing candidate revisions.', 401);
              }
              store.prepareCandidateRevisions(projectId, missionId, review.artifacts.map(artifact => artifact.deliveryId));
              return redirect(response, back);
            }
            if (method === 'GET' && url.searchParams.has('primary')) {
              const revisionId = url.searchParams.get('primary');
              const selected = publicationTargetSelection(Object.fromEntries(url.searchParams)) ?? [];
              const revisions = review.artifacts.flatMap(artifact => artifact.revisions);
              if (!revisions.some(revision => revision.primary && revision.id === revisionId) ||
                  selected.some(id => !revisions.some(revision => revision.additional && revision.id === id))) {
                throw new StudioError('Choose a listing revision and accepted destinations from this release candidate.', 409);
              }
              store.listingPreview(projectId, revisionId, selected);
              const params = new URLSearchParams({ packageSelection: 'yes' });
              for (const id of selected) params.set('package-' + id, 'yes');
              return redirect(response, `/studio/projects/${projectId}/revisions/${revisionId}/listing-preview?${params}`);
            }
            if (method === 'GET') return page(response, candidateReviewPage(project, review));
          }
          if (missionId && ['catch-up','retry-crew'].includes(operation) && !taskId && method === 'POST') {
            const { key } = await formData(request, 2048, ['key']);
            if (!runner.validateTask || (runner.specialistTextConfigured ?? runner.localTextConfigured) === false)
              throw new StudioError('Check the text providers before asking again.', 409);
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
            if(operation==='retry-crew'){
              missions.retries.retry(projectId,missionId,key,{defaultModel:runner.configuredLocalModel,
                required:runner.needsRoleModel},(task,input)=>runner.validateTask(task,input));
              return redirect(response,index+'/'+missionId+'#crew-retry');
            }
            const id = missions.catchUp.draft(projectId,missionId,key,(task,input) => runner.validateTask(task,input),runner.needsRoleModel);
            return redirect(response, index + '/' + id);
          }
          if (missionId && operation === 'control-kit' && !taskId && method === 'POST') {
            const { key } = await formData(request, 2048, ['key']);
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
            if (missions.controlChecks.offer(projectId, missionId).key !== key) throw new StudioError('Reopen the original investigation.', 409);
            response.setHeader('Content-Type', 'application/zip');
            response.setHeader('Content-Disposition', 'attachment; filename="godot-input-sample.zip"');
            return await writeProjectZip(response, Object.fromEntries(Object.entries(controlFiles).map(([name, text]) => [name, Buffer.from(text)])));
          }
          if (missionId && operation === 'check-controls' && !taskId && method === 'POST') {
            const fields = await formData(request, 2048, ['scopeId', 'requestId', 'key']);
            if (!runner.canCheckControls || !runner.validateTask || !await runner.localTextReady?.()) {
              throw new StudioError('Check the local text model and Godot worker first.', 409);
            }
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
            const id = missions.controlChecks.draft(projectId, missionId, fields, (task, input) => runner.validateTask(task, input));
            return redirect(response, index + '/' + id);
          }
          if (missionId && operation === 'repeat-import' && !taskId && method === 'POST') {
            const fields = await formData(request, 2048, ['scopeId', 'requestId', 'key']);
            if (!runner.canMeasurePerformance || !runner.validateTask || !await runner.localTextReady?.()) {
              throw new StudioError('Check the local text model and Godot worker first.', 409);
            }
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
            const id = missions.syncReviews.repeat(projectId, missionId, fields, (task, input) => runner.validateTask(task, input));
            return redirect(response, index + '/' + id);
          }
          if (missionId && operation === 'trial' && !taskId && method === 'POST') {
            const fields = await formData(request, 2048, ['scopeId', 'requestId', 'key', 'action']);
            if (!runner.validateTask) throw new StudioError('Connect the production worker first.', 409);
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
            const id = missions.draftResearchTrial(projectId, missionId, fields, (task, input) => runner.validateTask(task, input));
            return redirect(response, index + '/' + id);
          }
          if (missionId && operation === 'delivery-report' && !taskId && method === 'POST') {
            const fields = await formData(request, 12 * 1024,
              ['scopeId', 'requestId', 'stamp', 'route', 'original', 'trial', 'impression', 'control'], ['second']);
            if (!runner.validateTask || !await runner.localTextReady?.()) {
              throw new StudioError('Check the local text model before asking the team.', 409);
            }
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
            const id = missions.draftDeliveryReport(projectId, missionId, fields, (task,input) => runner.validateTask(task,input));
            return redirect(response, index + '/' + id);
          }
          if (missionId && operation === 'evidence' && !taskId && method === 'POST') {
            const fields = await formData(request, 16 * 1024, ['scopeId', 'requestId', 'run', 'before', 'observation', 'problem', 'frame']);
            if (!runner.validateTask || !await runner.localTextReady?.()) {
              throw new StudioError('Check the local text model before asking the team.', 409);
            }
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
            const id = missions.draftEvidenceReview(projectId, missionId, fields, (task, input) => runner.validateTask(task, input));
            return redirect(response, index + '/' + id);
          }
          if (missionId && operation === 'debrief' && !taskId) {
            back += '/debrief';
            const scope = missions.scope(projectId);
            if (method === 'GET') return page(response, productionDebriefPage(project, missions.debriefSource(projectId, missionId), scope));
            if (method === 'POST') {
              const { requestId, reviewed, question, scopeId } = await formData(request);
              if (!canConveneLeads(scope, true) || scope.id !== scopeId) {
                throw new StudioError('Reopen the debrief under the current project scope. ' + leadScopeMessage(true), 409);
              }
              const agents = await availableLeads(runner, true);
              const assignments = await scopedAssignments(runner, agents, scope);
              const id = missions.draftLeadReview(projectId, { scopeId, assignments, roundtable: true,
                debrief: { missionId, requestId, reviewed, question } });
              return redirect(response, `${index}/${id}`);
            }
          }
          if (method === 'POST' && !resource) {
            const id = missions.create(projectId, await formData(request));
            return redirect(response, `${index}/${id}`);
          }
          if (method === 'POST' && resource === 'scope') {
            const fields = await formData(request);
            const workspace = await resolveWorkspace(fields.workspace);
            missions.saveScope(projectId, { workspace, mode: fields.mode, agentIds: (fields.agents ?? '').split(/[\s,]+/u).filter(Boolean),
              actions: productionActions.filter(action => fields[`allow-${action}`] === 'yes'), automaticCouncil: fields.automaticCouncil === 'yes',
              automaticToolSearch: fields.automaticToolSearch === 'yes' });
            return redirect(response, index);
          }
          if (method === 'POST' && resource === 'godot-android') {
            if (!runner.canBuildAndroid) throw new StudioError('Configure the Android SDK and dedicated emulator on the local Godot worker.', 409);
            const draft = missions.draftAndroidBuild(projectId, await formData(request), (task, input) => runner.validateTask(task, input));
            return redirect(response, `${index}/${draft}`);
          }
          if (method === 'POST' && resource === 'godot-web') {
            if (!runner.canBuildGodotWeb) throw new StudioError('Enable the local Godot worker to draft a Web build.', 409);
            const scope = missions.scope(projectId);
            if (!scope?.agents.includes(godotSpecialist.id) || !scope.actions.includes('build')) {
              throw new StudioError('Allow Build for the local Godot worker in the current project scope.', 409);
            }
            const plan = await draftGodotWeb(scope.workspace, await formData(request));
            return redirect(response, `${index}/${missions.draftGodotWeb(projectId, scope.id, plan)}`);
          }
          if (method === 'POST' && ['godot-desktop-check', 'godot-android-check'].includes(resource)) {
            const platform = resource === 'godot-android-check' ? runner.canCheckAndroid && 'android' : runner.godotDesktopPlatform;
            if (!platform) throw new StudioError('Enable the staged Godot check for this platform.', 409);
            const scope = missions.scope(projectId);
            if (!scope?.agents.includes(godotSpecialist.id) || !['build', 'test'].every(action => scope.actions.includes(action))) {
              throw new StudioError('Allow Build and Test for Godot in the current project scope.', 409);
            }
            const plan = await draftGodotPackageCheck(scope.workspace, platform, await formData(request));
            return redirect(response, `${index}/${missions.draftGodotPackageCheck(projectId, scope.id, plan)}`);
          }
          if (method === 'POST' && resource === 'editor-check') {
            const { engine } = await formData(request);
            const scope = missions.scope(projectId);
            if (!['unity', 'unreal'].includes(engine) || !runner.stagedEditors?.includes(engine) ||
                !scope?.agents.includes(editorSpecialists[engine].id) || !scope.actions.includes('test')) {
              throw new StudioError('Allow the configured editor Test worker in the current project scope.', 409);
            }
            const plan = await runner.draftEditorCheck(engine, scope.workspace);
            return redirect(response, `${index}/${missions.draftEditorCheck(projectId, scope.id, plan)}`);
          }
          if (method === 'POST' && resource === 'godot-scene') {
            if (!runner.godotConfigured) throw new StudioError('Enable the local Godot worker to draft scene placements.', 409);
            const scope = missions.scope(projectId);
            if (!scope?.agents.includes(godotSpecialist.id) || !scope.actions.includes('improve')) {
              throw new StudioError('Allow Improve for the local Godot worker in the current project scope.', 409);
            }
            const edit = await draftGodotScenePlacement(scope.workspace, await formData(request));
            const id = missions.draftScenePlacement(projectId, scope.id, edit, (task, input) => runner.validateTask(task, input));
            return redirect(response, index + '/' + id);
          }
          if (method === 'POST' && ['unity-desktop', 'unreal-desktop'].includes(resource)) {
            const unrealBuild = resource === 'unreal-desktop';
            const specialist = unrealBuild ? unrealBuildSpecialist : unityBuildSpecialist;
            const configured = unrealBuild ? runner.canBuildUnreal : runner.canBuildUnity;
            if (!configured) throw new StudioError('Configure the editor on a Linux or Windows Studio host.', 409);
            const scope = missions.scope(projectId);
            if (!scope?.agents.includes(specialist.id) || !scope.actions.includes('build')) {
              throw new StudioError('Allow Build for the ' + specialist.name + ' in this project.', 409);
            }
            const input = await (unrealBuild ? runner.draftUnreal(scope.workspace) : runner.draftUnity(scope.workspace));
            const id = missions.draftPortableEngine(projectId, scope.id, input, (task, metadata) => runner.validateTask(task, metadata));
            return redirect(response, index + '/' + id);
          }
          if (method === 'POST' && resource === 'network-build') {
            const { worker, plan = 'build' } = await formData(request);
            if (!Object.hasOwn(portablePlans, plan)) throw new StudioError('Choose which pipeline actions to draft.');
            const actions = portablePlans[plan];
            const scope = missions.scope(projectId);
            if (!scope?.agents.includes(worker) || !actions.every(action => scope.actions.includes(action)) || !runner.draftNetworkBuild) {
              throw new StudioError('Allow the selected pipeline actions for the mapped worker in this project.', 409);
            }
            const input = await runner.draftNetworkBuild(worker, scope.workspace, undefined, actions);
            const id = missions.draftNetworkBuild(projectId, scope.id, input, (task, metadata) => runner.validateTask(task, metadata));
            return redirect(response, index + '/' + id);
          }
          if (method === 'POST' && resource === 'network-matrix') {
            const input = await formData(request);
            const startupMarker = input.startupLog?.trim() ? desktopStartupMarker(input.startupLog) : undefined;
            const fields = { requestId: input.requestId, scopeId: input.scopeId, workers: selectedMatrixWorkers(input),
              ...(startupMarker && { startupMarker }) };
            const candidate = missions.networkMatrixRequest(projectId, fields);
            if (candidate.id) return redirect(response, index + '/' + candidate.id);
            const plans = await frozenMatrix(runner, candidate.current, fields.workers);
            const id = missions.draftNetworkMatrix(projectId, fields, plans, (task, metadata) => runner.validateTask(task, metadata));
            return redirect(response, index + '/' + id);
          }
          if (method === 'POST' && resource === 'portable-engine') {
            if (!runner.portableEngineConfigured) throw new StudioError('Register this engine’s native tools on the Studio host.', 409);
            const { plan, playtestSteps, profile, startupLog } = await formData(request);
            if (!Object.hasOwn(portablePlans, plan ?? '')) throw new StudioError('Choose which pipeline actions to draft.');
            const actions = portablePlans[plan];
            const scope = missions.scope(projectId);
            if (!scope?.agents.includes(portableSpecialist.id) || !actions.every(action => scope.actions.includes(action))) {
              throw new StudioError('Allow the selected actions for the portable engine worker in this project.', 409);
            }
            const playtest = playtestSteps?.trim() ? browserQaPlan({ plan: playtestSteps, profile }) : undefined;
            const startupMarker = startupLog?.trim() ? desktopStartupMarker(startupLog) : undefined;
            if (playtest && startupMarker) throw new StudioError('Choose one package check for this pipeline.');
            if ((playtest || startupMarker) && !actions.includes('build')) {
              throw new StudioError('Include Build to check the package from this pipeline.', 409);
            }
            if (playtest && (!runner.browserQaConfigured || !canRunBrowserQa(scope))) {
              throw new StudioError('Configure Chromium and allow Test for the Browser Playtest Specialist.', 409);
            }
            if (startupMarker && (!runner.desktopStartupPlatform || !canRunDesktopStartup(scope))) {
              throw new StudioError('Allow Test for the desktop startup specialist on this desktop Studio host.', 409);
            }
            const input = await runner.draftPortableEngine(scope.workspace, actions);
            const id = missions.draftPortableEngine(projectId, scope.id, input, (task, metadata) => runner.validateTask(task, metadata),
              { playtest, startupMarker, desktopPlatform: runner.desktopStartupPlatform });
            return redirect(response, index + '/' + id);
          }
          if (resource === 'model-trial') {
            const models = runner.modelTrialOptions ?? [];
            const scope = missions.scope(projectId);
            const permitted = scope?.agents.includes(modelTrialSpecialist.id) && scope.actions.includes('build');
            const fields = method === 'POST' ? await formData(request)
              : { briefId: url.searchParams.get('brief'), sliceMissionId: url.searchParams.get('slice') };
            if (fields.briefId && fields.sliceMissionId) throw new StudioError('Choose a Canvas brief or a completed slice plan.');
            const slice = fields.sliceMissionId ? missions.sliceTrialSource(projectId, fields.sliceMissionId) : null;
            const brief = slice ? slice.brief : store.projectBrief(projectId, fields.briefId ?? '');
            if (method === 'GET') return page(response, modelTrialPage(project, { brief, slice, models, permitted }));
            back = `${index}/model-trial?${slice ? `slice=${slice.missionId}` : `brief=${brief.id}`}`;
            if (!permitted || models.length < 2) {
              throw new StudioError('Configure two local models and allow Build for the local model prototype trial.', 409);
            }
            const refs = await runner.draftModelTrial(fields.baseline, fields.candidate);
            const id = missions.draftModelTrial(projectId, { scopeId: scope.id, briefId: brief?.id, sliceMissionId: slice?.missionId, refs });
            return redirect(response, index + '/' + id);
          }
          if (resource === 'browser-assets') {
            back = `${index}/browser-assets`;
            if (method === 'GET') {
              response.setHeader('Content-Security-Policy', `${response.getHeader('Content-Security-Policy')}; script-src 'self'`);
              const assets = store.library.browserAssets(projectId);
              const selected = url.searchParams.get('asset');
              if (selected && !assets.some(asset => asset.version_id === selected)) throw new StudioError('This build asset is unavailable in the project.', 404);
              const surface = url.searchParams.get('surface') === 'station'
                ? stationMaterial(store.library.materialMaps(projectId, { focus: selected, companions: true }), selected) : undefined;
              return page(response, browserAssetsPage(project, assets, missions.scope(projectId), selected, surface, url.searchParams.get('control')));
            }
            if (!libraryFiles || !runner.validateTask) throw new StudioError('Configure the Library and local Vite worker on this host.', 409);
            runner.validateTask({ agentId: browserBuildSpecialist.id, action: 'build' });
            const id = missions.draftBrowserAssetBuild(projectId, await formData(request));
            return redirect(response, `${index}/${id}`);
          }
          if (method === 'POST' && resource === 'lead-review') {
            const entries = await formFields(request);
            if (entries.size !== new Set(entries.keys()).size) throw new StudioError('Send each review field once.');
            const fields = Object.fromEntries(entries);
            const { briefId, group, expectedScopeId, requestId, godotPreset, plan, profile, repairFile, attempts, minutes, startupLog,
              godotDesktopPreset, androidLog, godotAndroidPreset, filmCutId } = fields;
            if (group !== undefined && !['roundtable', 'invited', 'production-roundtable', 'release-candidate-roundtable'].includes(group)) {
              throw new StudioError('Choose a studio review group.');
            }
            const roundtable = group !== undefined;
            const automatic = group === 'production-roundtable';
            if ((group === 'invited') !== Object.hasOwn(fields,'reviewHeads')) {
              throw new StudioError('Use the department picker to invite a smaller review team.');
            }
            const focus = ['reviewGoal','reviewGuard','reviewHistory','reviewHeads'].some(key => Object.hasOwn(fields,key))
              ? { goal: fields.reviewGoal, guard: fields.reviewGuard, history: fields.reviewHistory,
                departments: fields.reviewHeads?.split(',') } : undefined;
            if (focus && (!expectedScopeId || automatic || group === 'release-candidate-roundtable')) {
              throw new StudioError('Open the current Canvas and focus a planning review on a posted brief.');
            }
            store.projectBrief(projectId, briefId ?? '');
            const scope = missions.scope(projectId);
            if (!canConveneLeads(scope, roundtable)) {
              throw new StudioError(leadScopeMessage(roundtable), 409);
            }
            if (!automatic && expectedScopeId && expectedScopeId !== scope.id) {
              throw new StudioError('The scope changed. Refresh the Canvas before asking the leads.', 409);
            }
            if (group === 'release-candidate-roundtable') {
              if (scope.id !== expectedScopeId || project.media !== 'game') {
                throw new StudioError('Reopen the game brief under the current execution scope to plan a release candidate.', 409);
              }
              const workers = selectedMatrixWorkers(fields);
              const startupMarker = startupLog?.trim() ? desktopStartupMarker(startupLog) : undefined;
              const matrix = { workers, startupMarker };
              const matrixRequest = { requestId, scopeId: scope.id, ...matrix };
              const existing = missions.productionRoundtable(projectId, { requestId, briefId, scopeId: scope.id, matrix });
              if (existing) return redirect(response, `${index}/${existing}`);
              missions.networkMatrixRequest(projectId, matrixRequest);
              await availableLeads(runner, true);
              const plans = await frozenMatrix(runner, scope, workers);
              missions.checkNetworkMatrix(projectId, matrixRequest, plans, (task, input) => runner.validateTask(task, input));
              const agentId = workers[0];
              const actions = ['build'];
              const id = missions.draftLeadReview(projectId, { briefId, scopeId: scope.id, requestId, roundtable: true,
                assignments: [{ number: 1, agentId, name: 'Multiplatform release candidate', actions }],
                recipes: [{ agentId, actions, input: { workspace: scope.workspace, releaseCandidate: { ...matrix, scopeId: scope.id, plans } } }] });
              return redirect(response, `${index}/${id}`);
            }
            if (automatic && (scope.mode !== 'yolo' || scope.id !== expectedScopeId)) {
              throw new StudioError('Review the current Scoped YOLO settings before starting a production roundtable.', 409);
            }
            const playtest = automatic && plan?.trim() ? browserQaPlan({ plan, profile }) : undefined;
            const startupMarker = automatic && startupLog?.trim() ? desktopStartupMarker(startupLog) : undefined;
            const desktopPreset = startupMarker && godotDesktopPreset?.trim() ? required(godotDesktopPreset, 'Godot desktop preset', 100) : undefined;
            const androidCheck = automatic && androidLog?.trim() ? {
              preset: required(godotAndroidPreset?.trim() || 'Android', 'Godot Android preset', 100),
              expectedLog: godotPackageLogLine(androidLog, 'Expected Android startup line')
            } : undefined;
            const filmCut = automatic && filmCutId?.trim() || undefined;
            if ([startupMarker, playtest, androidCheck, filmCut].filter(Boolean).length > 1) {
              throw new StudioError('Choose one production workflow for this roundtable.');
            }
            if (androidCheck && (!runner.canCheckAndroid || !canRunGodotPackagedCheck(scope))) {
              throw new StudioError('Configure the Godot Android emulator and allow Godot Build and Test in this project.', 409);
            }
            if (startupMarker && !canConveneDesktopStartup(runner, scope)) {
              throw new StudioError('Allow Build and Test for a mapped desktop worker or allow a local build and its desktop startup tester.', 409);
            }
            if (playtest && (!runner.browserQaConfigured || !canRunBrowserQa(scope))) {
              throw new StudioError('Configure Chromium and allow Test for the Browser Playtest Specialist to run this playtest.', 409);
            }
            const repairSettings = automatic && repairFile?.trim() ? {
              file: required(repairFile, 'Browser repair source file', 300),
              attempts: Number(choice(attempts, repairAttempts, 'attempt count')), minutes: Number(choice(minutes, repairMinutes, 'time limit'))
            } : undefined;
            if (repairSettings && (!playtest || !runner.sourceReviewConfigured || !scope.agents.includes(sourceSpecialist.id))) {
              throw new StudioError('Save a browser playtest and allow Plan for the Project Source Review Specialist to start a staged repair.', 409);
            }
            if (automatic) {
              const existing = missions.productionRoundtable(projectId, { briefId, scopeId: scope.id, requestId, playtest, repairSettings,
                startupMarker, desktopPreset, androidCheck, filmCut });
              if (existing) return redirect(response, `${index}/${existing}`);
            }
            const agents = await availableLeads(runner, roundtable);
            if (playtest && !agents.some(agent => agent.id === browserQaSpecialist.id)) {
              throw new StudioError('The Browser Playtest Specialist is unavailable. Check the configured Chromium executable.', 409);
            }
            if (repairSettings && !agents.some(agent => agent.id === sourceSpecialist.id)) {
              throw new StudioError('The Project Source Review Specialist is unavailable. Check the configured local runner.', 409);
            }
            if (filmCut && (!reviewMedia || !canRenderCut(scope) || !agents.some(agent => agent.id === ffmpegSpecialist.id))) {
              throw new StudioError('Configure FFmpeg and allow Render for the Local FFmpeg worker in this project.', 409);
            }
            const filmRecipe = filmCut ? store.content.recipe(projectId, filmCut) : undefined;
            const target = filmCut ? 'film' : androidCheck ? 'android' : startupMarker ? 'desktop' : playtest ? 'browser' : undefined;
            let assignments = await scopedAssignments(runner, agents, scope, automatic, target, filmRecipe);
            if (startupMarker) assignments = assignments.filter(({ agentId, actions }) => actions.includes('build') &&
              runner.roundtableDesktopPipelineAgent?.({ agentId, action: 'build' }, scope.workspace))
              .map(assignment => ({ ...assignment, actions: ['build'] }));
            let recipes;
            if (automatic) {
              const candidates = await Promise.allSettled(assignments.map(async assignment => {
                const recipe = await runner.freezeRoundtablePipeline(assignment, scope.workspace, {
                  godotPreset, desktopPreset, target, androidCheck, filmRecipe
                });
                if (startupMarker) {
                  const startup = desktopRecipeStartupAssignment(scope, recipe.input, runner.desktopStartupPlatform);
                  if (!startup) throw new StudioError('Configure a desktop build with a reviewed startup target and Test assignment.', 409);
                  recipe.input.desktopStartupAssignment = startup;
                }
                if (repairSettings) {
                  if (recipe.input.portable?.webExport) {
                    throw new StudioError('Staged source repair requires a Vite or Godot Web recipe. Remove the repair file to playtest this portable export.', 409);
                  }
                  if (recipe.input.godotWeb) godotRepairFile(repairSettings.file, recipe.input.godotWeb.script);
                  else browserRepairFile(repairSettings.file, { tool: 'vite' });
                }
                return recipe;
              }));
              recipes = [];
              const eligible = [];
              const unavailable = [];
              for (const [index, result] of candidates.entries()) {
                if (result.status === 'fulfilled') {
                  recipes.push(result.value);
                  const assignment = assignments[index];
                  const name = result.value.input.godotWeb ? 'Godot Web Build Specialist' : androidCheck ? 'Godot Android Build and Test Specialist'
                    : result.value.input.godotPackage ? 'Godot Desktop Build Specialist' : assignment.name;
                  eligible.push({ ...assignment, name, number: eligible.length + 1 });
                } else if (result.reason instanceof StudioError) unavailable.push(result.reason.message);
                else throw result.reason;
              }
              const missingPipeline = filmCut ? 'Configure a scoped FFmpeg worker for the selected cut.'
                : androidCheck ? 'Configure a scoped Godot Android build and emulator to run the startup check.'
                : playtest ? 'Configure a scoped browser export pipeline to run the playtest.'
                : startupMarker ? 'Configure a scoped desktop build with a startup target.'
                  : 'Configure a scoped build or test pipeline for the production roundtable.';
              if (!recipes.length) throw new StudioError(unavailable[0] ?? missingPipeline, 409);
              assignments = eligible;
            }
            let roundtableRepair;
            if (repairSettings) {
              const review = await runner.draftSourceReview(scope.workspace, { paths: repairSettings.file, proposeChange: 'yes',
                question: 'Fix the recorded playtest failure while preserving the rest of the experience.' });
              roundtableRepair = { settings: repairSettings, scopeId: scope.id, review };
            }
            const checkModels = automatic ? undefined : (team, routing) => {
              checkLeadModels(projectId,routing,runner,team,reviewedTeam(fields));
              return {assignments:leadAssignments(assignments,scope,routing),
                unavailable:unavailableNominees(team,routing,runner)};
            };
            const id = missions.draftLeadReview(projectId, { briefId, scopeId: scope.id, assignments, roundtable, focus, recipes, requestId, playtest, checkModels,
              roundtableRepair, startupMarker, desktopPreset, androidCheck, filmCut });
            if (!automatic && request.headers.accept === 'application/json') return canvasReply(response, { id, mode: scope.mode }, 201);
            return redirect(response, `${index}/${id}`);
          }
          if (method === 'POST' && missionId && operation) {
            if (operation === 'tasks' && taskAction === 'desktop-finding') {
              const finding = store.workbench.addDesktopFinding(projectId, missionId, taskId);
              return redirect(response, `/studio/projects/${projectId}/workbench/${finding}`);
            }
            if (operation === 'tasks' && taskAction === 'tuning') {
              const draftId = missions.draftTuning(projectId, missionId, taskId);
              return redirect(response, `${index}/${draftId}`);
            }
            if (operation === 'tasks' && taskAction === 'source-change') {
              const draftId = missions.draftSourceChange(projectId, missionId, taskId);
              return redirect(response, `${index}/${draftId}`);
            }
            if (operation === 'tasks' && taskAction === 'undo-source') {
              if (!runner.sourceReviewConfigured) throw new StudioError('Enable the local Source Review worker on this host.', 409);
              const draftId = missions.draftSourceRestore(projectId, missionId, taskId, await formData(request));
              return redirect(response, `${index}/${draftId}`);
            }
            if (operation === 'tasks' && taskAction === 'apply-preview') {
              if (!runner.browserQaConfigured || !runner.sourceReviewConfigured) throw new StudioError('Enable Source Review and browser playtesting on this host.', 409);
              const draftId = missions.draftApplyPreview(projectId, missionId, taskId, (task, input) => runner.validateTask(task, input));
              return redirect(response, `${index}/${draftId}`);
            }
            if (operation === 'tasks' && taskAction === 'apply-browser-repair') {
              if (!runner.browserQaConfigured || !runner.sourceReviewConfigured) throw new StudioError('Enable Source Review and browser playtesting on this host.', 409);
              const draftId = missions.draftSourceChange(projectId, missionId, taskId, { verifyBrowser: true,
                validateTask: (task, input) => runner.validateTask(task, input) });
              return redirect(response, `${index}/${draftId}`);
            }
            if (operation === 'tasks' && taskAction === 'browser-build') {
              runner.validateTask?.({ agentId: browserBuildSpecialist.id, action: 'build' });
              const draftId = missions.draftBrowserBuild(projectId, missionId, taskId);
              return redirect(response, `${index}/${draftId}`);
            }
            if (operation === 'tasks' && taskAction === 'source-preview') {
              const fields = await formData(request);
              const repair = fields.repairExit && repairContext(originalExit(store.browserQaJobs, projectId, fields.repairExit));
              const settings = previewSettings(fields, repair);
              const { current, existing, change } = missions.sourcePreviewContext(projectId, missionId, taskId, settings);
              if (existing) return redirect(response, `${index}/${existing}`);
              const workspace = await resolveWorkspace(current.workspace);
              if (workspace !== current.workspace) {
                throw new StudioError('Verify the workspace and enable the selected browser build worker.', 409);
              }
              const edits = change.changes ?? [change];
              const selected = await readSelected(workspace, edits.map(edit => edit.file.path), true, Boolean(change.changes));
              if (selected.some(({ file }, i) => !isDeepStrictEqual(file, edits[i].file))) {
                throw new StudioError('The proposed file changed. Review its current source before previewing.', 409);
              }
              const recipe = await previewRecipe(workspace, settings);
              const draftId = missions.draftSourcePreview(projectId, missionId, taskId, settings, recipe,
                (task, metadata) => runner.validateTask(task, metadata));
              return redirect(response, `${index}/${draftId}`);
            }
            if (operation === 'tasks' && taskAction === 'browser-candidate') {
              if (!runner.browserQaConfigured) throw new StudioError('Enable browser playtesting on this host to retest a proposal.', 409);
              const { workspace, scopeId, mapped } = missions.prepareBrowserCandidate(projectId, missionId, taskId);
              if (!mapped && !runner.browserBuildConfigured) throw new StudioError('Enable Vite on this host to retest a local proposal.', 409);
              const input = mapped && await runner.draftNetworkBuild(mapped.agentId, workspace, mapped.networkBuild);
              const draftId = missions.draftBrowserCandidate(projectId, missionId, taskId,
                { scopeId, input: input || undefined, validateTask: (task, metadata) => runner.validateTask(task, metadata) });
              return redirect(response, `${index}/${draftId}`);
            }
            if (operation === 'tasks' && ['desktop-repair', 'android-repair'].includes(taskAction)) {
              const platform = taskAction === 'android-repair' ? runner.canCheckAndroid && 'android' : runner.godotDesktopPlatform;
              if (!platform || !runner.sourceReviewConfigured) {
                throw new StudioError('Enable the original Godot package worker and Source Review on this host.', 409);
              }
              const { current, godotPackage } = missions.packageRepairSource(projectId, missionId, taskId);
              const { requestId, scopeId, file, question, attempts, minutes } = await formData(request);
              if (current.id !== scopeId || godotPackage.platform !== platform) {
                throw new StudioError('Reopen the packaged check on its original platform and project scope.', 409);
              }
              const source = godotRepairFile(required(file, 'Godot gameplay source file', 300), godotPackage.script);
              const review = await runner.draftSourceReview(current.workspace, { paths: source, question, proposeChange: 'yes' });
              const draft = missions.draftGodotPackageRepair(projectId, missionId, taskId, { scopeId, review, attempts, minutes, requestId });
              return redirect(response, `${index}/${draft}`);
            }
            if (operation === 'tasks' && taskAction === 'editor-repair') {
              const { current, editorCheck } = missions.editorRepairSource(projectId, missionId, taskId);
              if (!runner.stagedEditors?.includes(editorCheck.engine) || !runner.sourceReviewConfigured) {
                throw new StudioError('Enable the original editor and Source Review on this host.', 409);
              }
              const { requestId, scopeId, file, question, attempts, minutes } = await formData(request);
              if (current.id !== scopeId) throw new StudioError('Reopen the check under the current project scope.', 409);
              const source = editorRepairFile(required(file, 'Gameplay source file', 300), editorCheck.engine);
              const review = await runner.draftSourceReview(current.workspace, { paths: source, question, proposeChange: 'yes' });
              const draft = missions.draftEditorRepair(projectId, missionId, taskId, { scopeId, review, attempts, minutes, requestId });
              return redirect(response, `${index}/${draft}`);
            }
            if (operation === 'tasks' && taskAction === 'editor-build') {
              const tested = store.editorTests.buildSource(projectId, missionId, taskId);
              const { engine } = tested.reference;
              const scope = missions.scope(projectId);
              const worker = engine === 'unity' ? unityBuildSpecialist : unrealBuildSpecialist;
              if (!runner.testedBuildEngines?.includes(engine) || scope?.workspace !== tested.workspace ||
                !scope.agents.includes(worker.id) || !scope.actions.includes('build')) {
                throw new StudioError('Allow the original editor’s desktop Build worker in this workspace.', 409);
              }
              const plan = await runner.draftTestedEditor(scope.workspace, tested);
              const id = missions.draftPortableEngine(projectId, scope.id, plan, (task, input) => runner.validateTask(task, input));
              return redirect(response, `${index}/${id}`);
            }
            if (operation === 'tasks' && taskAction === 'qa-playtest') {
              if (!runner.browserQaConfigured) throw new StudioError('Browser playtesting is unavailable on this host.', 409);
              const draftId = missions.acceptBrowserQaPlan(projectId, missionId, taskId);
              return redirect(response, `${index}/${draftId}`);
            }
            if (operation === 'tasks' && taskAction === 'proposal') {
              const { option, fromIdea } = await formData(request);
              const idea = fromIdea && store.studioIdea(projectId, fromIdea);
              if (fromIdea && idea?.plan_mission !== missionId) throw new StudioError('Reopen this team’s recommendation.', 409);
              const destination = id => idea ? ideaPath(`/studio/projects/${projectId}`, idea) + '#plan-' + id : `${index}/${id}`;
              const { existing, selected, current, frozenInputs } = missions.proposalSelection(projectId, missionId, taskId, option);
              const inline = request.headers.accept === 'application/json';
              if (existing && inline) return canvasReply(response, { id: existing, existing: true });
              if (existing) return redirect(response, destination(existing));
              const inputs = frozenInputs ?? await Promise.all(selected.tasks.map(task =>
                runner.prepareProposalTask?.(task, current.workspace) ?? { workspace: current.workspace }));
              const draftId = missions.draftProposal(projectId, missionId, taskId, option, (task, input) => runner.validateTask?.(task, input),
                { scopeId: current.id, inputs });
              if (inline) return canvasReply(response, { id: draftId }, 201);
              return redirect(response, destination(draftId));
            }
            if (operation === 'tasks' && taskAction === 'library') {
              if (!libraryFiles) throw new StudioError('The Library is unavailable on this host.', 409);
              const handoff = missions.handoffDocument(projectId, missionId, taskId);
              const fields = await formData(request);
              const existing = store.library.savedHandoff(taskId);
              if (existing) {
                await libraryFiles.verify(store.library.version(existing.assetId, existing.versionId));
                store.library.pin(projectId, existing.assetId, existing.versionId);
                return redirect(response, `/studio/library/assets/${existing.assetId}#version-${existing.versionId}`);
              }
              const saved = await libraryFiles.retainHandoff(handoff.answer, snapshot => store.library.saveHandoff(projectId, handoff, fields, snapshot));
              return redirect(response, `/studio/library/assets/${saved.assetId}#version-${saved.versionId}`);
            }
            if (operation === 'tasks' && taskAction === 'remove') missions.removeTask(projectId, missionId, taskId);
            else if (operation === 'tasks' && taskAction === 'close') missions.closeUnconfirmed(projectId, missionId, taskId);
            else if (operation === 'tasks' && taskAction === 'handoff') {
              const { report } = await formData(request);
              missions.resolveHandoff(projectId, missionId, taskId, report);
            }
            else if (operation === 'tasks') {
              const fields = await formData(request);
              if (fields.referenceId && !libraryFiles) throw new StudioError('Library references are unavailable on this host.', 409);
              missions.addTask(projectId, missionId, fields, (task, input) => runner.validateTask?.(task, input));
            }
            else if (taskId) throw new StudioError('Page not found.', 404);
            else if (operation === 'authorize') {
              const { mode, reviewed, providerCredits } = await formData(request);
              missions.authorize(projectId, missionId, mode, reviewed, providerCredits);
            } else missions.setPaused(projectId, missionId, operation === 'pause');
            return redirect(response, back);
          }
        }
        if (gameDesignTarget) {
          const [, projectId, number, action] = gameDesignTarget;
          const projectUrl = `/studio/projects/${projectId}`;
          back = projectUrl + '/game-design';
          const project = store.project(projectId);
          const design = store.gameDesign.page(projectId, number === undefined ? undefined : Number(number));
          if (method === 'GET' && !action) {
            return page(response, gameDesignPage(project, design, {
              editing: number === undefined, canPlan: canConsultSpecialists(store.missions.scope(projectId))
            }));
          }
          if ((method === 'GET' || method === 'HEAD') && action === 'download') {
            const body = gameDesignMarkdown(project, design.selected);
            response.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8', 'Content-Length': Buffer.byteLength(body),
              'Content-Disposition': `attachment; filename="gdd-v${design.selected.version}.md"` });
            return response.end(method === 'HEAD' ? undefined : body);
          }
          if (method === 'POST' && number === undefined) {
            const saved = store.gameDesign.save(projectId, await formData(request));
            return redirect(response, `${back}/${saved}`);
          }
          if (method === 'POST' && action === 'plan') {
            back += `/${number}`;
            if (typeof runner.validateTask !== 'function') throw new StudioError('Configure a local specialist model before drafting a slice plan.', 409);
            const id = store.missions.draftGameSlice(projectId, Number(number), (task, input) => runner.validateTask(task, input));
            return redirect(response, `${projectUrl}/missions/${id}`);
          }
        }
        const replyPlan = path.match(canvasReplyPlanRoute);
        if (replyPlan) {
          const [, projectId, postId] = replyPlan;
          back = path;
          const project = store.project(projectId);
          const scope = store.missions.scope(projectId);
          const source = store.missions.canvasQuestionSource(projectId, 'handoff', postId);
          const group = store.missions.canvasTeamSource(projectId, source.missionId, postId);
          if (method === 'GET') {
            const models = clientAssignments(projectId, store.missions.consultations.routing(projectId));
            return page(response, canvasReplyPlanPage(project, source, canPlanCanvasReply(scope) ? scope : null, group, models));
          }
          if (method === 'POST') {
            const fields = await formData(request);
            const { scopeId, requestId, focus, teamPlan, compareAction } = fields;
            const roles = teamPlan === 'yes' && group ? group.team.replies.map(reply => reply.roleId) : [source.roleId];
            const assignments = await canvasPlanAssignments(runner, scope, scopeId, roles, store, projectId);
            if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
            try {
              const id = store.missions.draftCanvasReplyPlan(projectId, { postId, scopeId, requestId, focus, assignments,
                teamReceipt: reviewedTeam(fields), compareAction, teamPlan: teamPlan === 'yes' },
                (task, input) => runner.validateTask(task, input));
              return redirect(response, `/studio/projects/${projectId}/missions/${id}`);
            } catch (error) {
              const { clients, review } = reviewPlanningDraft(error, request, store.missions.consultations, projectId, fields);
              return page(response, canvasReplyPlanPage(project, source, scope, group, clients, review), error.status);
            }
          }
        }
        const canvasQuestion = path.match(canvasQuestionRoute);
        if (canvasQuestion) {
          const [, projectId, kind, postId] = canvasQuestion;
          back = path;
          const project = store.project(projectId);
          const scope = store.missions.scope(projectId);
          if (method === 'GET') {
            const source = store.missions.canvasQuestionSource(projectId, kind, postId);
            const guide = url.searchParams.get('guide');
            if (guide !== null && (kind !== 'brief' || !Object.hasOwn(creativeGuides, guide))) {
              throw new StudioError('Choose a guide for a project brief.');
            }
            const clients = clientAssignments(projectId, store.missions.consultations.routing(projectId));
            return page(response, canvasQuestionPage(project, source, canConsultSpecialists(scope) ? scope : null,
              guide, (runner.specialistTextConfigured ?? runner.localTextConfigured) !== false && typeof runner.validateTask === 'function', clients));
          }
          if (method === 'POST') {
            const fields = await formData(request);
            let question;
            try {
              question = await askCanvas(runner, store, projectId, fields, { kind, postId, requestId: fields.requestId,
                question: fields.question, teamReceipt: reviewedTeam(fields),
                checkSession() {
                  if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again.', 401);
                } });
            } catch (error) {
              const { clients, review } = reviewPlanningDraft(error, request, store.missions.consultations, projectId, fields);
              const source = store.missions.canvasQuestionSource(projectId, kind, postId);
              const guide = kind === 'brief' && Object.hasOwn(creativeGuides, fields.guide) ? fields.guide : null;
              return page(response, canvasQuestionPage(project, source, scope, guide, true, clients, review), error.status);
            }
            if (request.headers.accept === 'application/json') return canvasReply(response, { ...question, nextId: randomUUID() }, 201);
            return redirect(response, `/studio/projects/${projectId}/missions/${question.id}`);
          }
        }
        const checkIn = path.match(releaseCheckInRoute);
        if (checkIn && method === 'POST') {
          const projectId = checkIn[1];
          back = `/studio/projects/${projectId}#conversation`;
          if (!runner.localTextConfigured || typeof runner.validateTask !== 'function') {
            throw new StudioError('Configure local specialist conversations before starting a release check-in.', 409);
          }
          const id = store.missions.draftReleaseCheckIn(projectId, await formData(request), (task, input) => runner.validateTask(task, input));
          return redirect(response, `/studio/projects/${projectId}/missions/${id}`);
        }
        const mailbox=path.match(crewInboxRoute);
        if(mailbox){
          const [,p,id]=mailbox,query=url.searchParams;
          back='/studio/projects/'+p+'/inbox';
          if(id&&query.size)throw new StudioError('Choose one conversation.');
          if(method==='GET'){
            if(id){
              const view=store.crewInbox.open(p,id);
              view.combine=view.rows.length>1&&chatAllowed(store.missions.scope(p),runner)&&!!store.crewInbox.combination(p,id);
              return page(response,crewInboxPage(view));
            }
            const number=query.get('page')??'1',filed=query.get('filed');
            if(!/^[1-9]\d*$/u.test(number)||(filed!==null&&filed!=='1')||
                query.size!==Number(query.has('page'))+Number(query.has('filed')))
              throw new StudioError('Choose an inbox folder and page.');
            return page(response,crewInboxPage(store.crewInbox.list(p,{filed:!!filed,page:Number(number)})));
          }
          if(method==='POST'&&id){
            const {action,stamp}=await formData(request,512,['action','stamp']);
            if(sessions.find(origin,request.headers.cookie)?.id!==session.id)throw new StudioError('Sign in again to organize replies.',401);
            store.crewInbox.change(p,id,action,stamp);
            return redirect(response,back+'/'+id);
          }
          throw new StudioError('Open a conversation to file replies.',405);
        }
        const guestReview = path.match(guestReviewRoute);
        if (guestReview && method === 'POST') {
          const projectId = guestReview[1];
          const base = `/studio/projects/${projectId}`;
          back = base + '#guest-review';
          const fields = await formData(request, 1024, ['guest', 'action']);
          if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again to manage guest feedback.', 401);
          store.guestReview.setAside(projectId, fields);
          const next = fields.action === 'reopen' ? 'guest=' + encodeURIComponent(fields.guest) : 'guestFolder=open';
          return redirect(response, `${base}?${next}#guest-review`);
        }
        const target = path.match(studioRoute);
        if (target) {
          const [, projectId, resource, revisionId, operation] = target;
          if (method === 'GET' && resource === 'revisions' && operation === 'listing-preview') {
            back = `/studio/projects/${projectId}#revision-${revisionId}`;
            const draft = store.listingDraft(projectId, revisionId);
            const fromDraft = url.searchParams.get('savedDraft') === 'yes';
            if (fromDraft && !draft) throw new StudioError('This release draft is no longer saved.', 404);
            const selected = fromDraft ? draft.targets : publicationTargetSelection(Object.fromEntries(url.searchParams));
            const listing = store.listingPreview(projectId, revisionId, selected);
            const choices = libraryFiles && !listing.published ? store.releaseCovers.choices(projectId) : [];
            response.setHeader('Content-Security-Policy', `${response.getHeader('Content-Security-Policy')}; img-src 'self'`);
            return page(response, listingPreviewPage(projectId, revisionId, listing, choices, { draft, fromDraft,
              clueReport: store.missions.clueReport(projectId, revisionId),
              writingReport: store.missions.clueReport(projectId, revisionId, null, 'writing') }));
          }
          back = `/studio/projects/${projectId}`;
          if (resource==='bible' && !revisionId) {
            back+='/bible';
            if (method==='GET') {
              const allowed=new Set(['v','focus','decision','edit']);
              const query=Object.fromEntries(url.searchParams);
              if (Object.keys(query).length!==url.searchParams.size || Object.keys(query).some(key=>!allowed.has(key))) {
                throw new StudioError('Check the story bible link.');
              }
              const model=store.storyBible.page(projectId,query);
              response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'");
              return page(response,storyBiblePage({...model,scenes:store.storyLab.related(projectId)}));
            }
            if (method==='POST') {
              const fields=await formData(request,4096,['action','requestId','version','entry'],['decision','topic','medium','where','name']);
              const version=store.storyBible.save(projectId,fields);
              const target=fields.action==='retire'?'changes':'fact-'+(fields.entry||fields.requestId);
              return redirect(response,`${back}?v=${version}#${target}`);
            }
            throw new StudioError('Open the story bible to edit a fact.',405);
          }
          if (resource === 'decisions' && !revisionId) {
            back += '/decisions';
            const reply = url.searchParams.get('reply');
            const review = url.searchParams.get('review');
            const shot = url.searchParams.get('shot');
            if (shot !== null && url.searchParams.size !== 1) throw new StudioError('Open one shot note.');
            if (method === 'GET' && shot !== null) {
              const model = { project: store.project(projectId), shot: store.projectDecisions.fromShot(projectId, shot) };
              response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; script-src 'self'");
              return page(response, projectDecisionsPage(model));
            }
            if (review !== null && url.searchParams.size !== 1) throw new StudioError('Open one recording review.');
            if (method === 'GET' && review !== null) {
              const model = { project: store.project(projectId), review: store.projectDecisions.fromReview(projectId, review) };
              response.setHeader('Content-Security-Policy',
                response.getHeader('Content-Security-Policy') + "; media-src 'self'; script-src 'self'");
              return page(response, projectDecisionsPage(model));
            }
            if (method === 'GET') {
              const model = reply !== null ? { project: store.project(projectId), reply: store.projectDecisions.fromReply(projectId, reply) }
                : store.projectDecisions.history(projectId, Number(url.searchParams.get('page') ?? 1),url.searchParams.get('saved'));
              if (model.reply) response.setHeader('Content-Security-Policy',
                response.getHeader('Content-Security-Policy') + "; script-src 'self'");
              return page(response, projectDecisionsPage(model));
            }
            if (method === 'POST') {
              const fields = review !== null || shot !== null
                ? await formData(request, 8192, ['id', 'title', 'outcome', 'direction', 'rationale', 'digest'])
                : await formData(request);
              if (fields.review !== undefined || fields.reply !== undefined || fields.shot !== undefined ||
                  (reply === null && review === null && shot === null && fields.digest !== undefined)) {
                throw new StudioError('Reopen the source to record a decision.');
              }
              const source = shot !== null ? { shot } : review !== null ? { review } : reply !== null ? { reply } : {};
              const id = store.projectDecisions.record(projectId, { ...fields, ...source });
              return redirect(response, `${back}#decision-${id}`);
            }
          }
          if (resource === 'release-history' && !revisionId) {
            back += '/release-history';
            if (method === 'GET') return page(response, releaseHistoryPage(store.releaseHistory(projectId, Number(url.searchParams.get('page')))));
            if (method === 'POST') {
              const input = await formData(request);
              const plan = store.restoreReleasePlan(projectId, input);
              const checks = new Map();
              for (const entry of plan.releases) checks.set(entry.id, await verifyPublication(projectId, entry.revisionId, entry));
              store.restoreRelease(projectId, input, checks);
              return redirect(response, back);
            }
          }
          if (method === 'GET' && !resource) {
            const details = store.projectDetails(projectId);
            const conversation = store.conversation(projectId, Number(url.searchParams.get('chat') ?? 1));
            const crewNote = url.searchParams.get('crewNote');
            conversation.rehearsal = rehearsalThread(projectId, store.missions.rehearsalDiscussion(projectId, crewNote), crewNote !== null);
            conversation.guestReview = guestReviewPanel(store, projectId, url.searchParams);
            const scope = store.missions.scope(projectId);
            const guideScope = runner.localTextConfigured && canConsultSpecialists(scope) && typeof runner.validateTask === 'function' ? scope : null;
            const discussion = projectDiscussion(store, projectId, url.searchParams.get('team'));
            conversation.team = projectTeam(store, projectId, discussion, { dispatch: missionDispatch, scope: guideScope });
            if (conversation.team && !dictate) {
              response.setHeader('Content-Security-Policy', response.getHeader('Content-Security-Policy') + "; script-src 'self'; connect-src 'self'");
            }
            conversation.releaseStep = releaseStep(`/studio/projects/${projectId}`,
              store.releaseGuide(projectId, store.canvasVersions.state(projectId)?.current.id, guideScope?.id), guideScope);
            const canConveneAndroid = runner.canCheckAndroid && canRunGodotPackagedCheck(scope);
            const roundtableCuts = reviewMedia && runner.filmRenderConfigured && canRenderCut(scope) ? store.content.renderableCuts(projectId) : [];
            const candidateWorkers = details.project.media === 'game' && canConveneLeads(scope, true) &&
              ['test', 'build'].every(action => scope.actions.includes(action))
              ? runner.networkBuildOptions?.(scope.workspace, scope.agents) ?? [] : [];
            const homeArt=store.homeArt.current(projectId);
            if(homeArt.version&&libraryFiles)response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; img-src 'self'");
            return page(response, projectPage(details, store.missions.list(projectId), conversation, {
              homeArt:libraryFiles||homeArt.version?{...homeArt,connected:!!libraryFiles}:null,
              pieceSaves:details.productionPlan&&store.production.work.atStart(projectId,details.productionPlan.id),
              activity:store.projectActivity(projectId), dispatch:missionDispatch, play:Boolean(webBuilds), watch:Boolean(reviewMedia),
              voice: enableDictation(response),
              canImportPreview: reviewMedia?.canImport, canImportWeb: webBuilds?.canImport, canUploadWeb: Boolean(webBuilds),
              canImportAndroidApk: androidApks?.canImport, canImportAndroidBundle: androidBundles?.canImport,
              canCheckApple: Boolean(appleDistribution), canCheckIPA: appleDistribution?.canCheckIPA, canCheckPlay: Boolean(googlePlay),
              canCheckPlayTesting: Boolean(googlePlay?.checkTesting && androidBundles),
              godotBuilds: store.godotJobs.builds(projectId), selectedNativeBuild: url.searchParams.get('nativeBuild'), editorTests: store.editorTests.list(projectId),
              selectedEditorTest: url.searchParams.get('editorTest'),
              portableResults: store.portableEngines.list(projectId), selectedPortableResult: url.searchParams.get('portableResult'),
              npcCards: npcPreview ? store.npcCards.list(projectId) : [],
              publicDialogueConfigured: Boolean(audienceDialogue) && details.project.media === 'game',
              browserBuilds: webBuilds ? store.browserBuildJobs.list(projectId) : [], selectedBrowserBuild: url.searchParams.get('browserBuild'),
              libraryAssets: store.library.projectAssets(projectId), filmRenders: store.content.renders(projectId),
              referenceUses: store.references.uses(projectId),
              hasFilmScreeningDraft: runner.filmScreeningConfigured && Boolean(store.playableFilms.draft(projectId)),
              toolSuggestionScopeId: canConsultSpecialists(scope) && typeof runner.validateTask === 'function' ? scope.id : undefined,
              leadReviewConfigured: canConveneLeads(scope),
              reviewModels:canConveneLeads(scope)&&{scopeId:scope.id,mode:scope.mode,choices:leadModels(projectId,store.missions.consultations.routing(projectId),runner)},
              roundtableConfigured: canConveneLeads(scope, true),
              releaseRoundtable: candidateWorkers.length >= 2 ? { scopeId: scope.id, mode: scope.mode, workers: candidateWorkers } : undefined,
              productionScopeId: scope?.mode === 'yolo' && canConveneLeads(scope, true) && (canConveneAndroid || roundtableCuts.length || scope.agents.some(agentId =>
                scope.actions.some(action => runner.roundtablePipelineAgent?.({ agentId, action }, scope.workspace))) ||
                canConveneDesktopStartup(runner, scope))
                ? scope.id : undefined,
              canConveneAndroid,
              roundtableCuts,
              canConveneGodotWeb: scope?.agents.includes(godotSpecialist.id) && scope.actions.includes('build') &&
                runner.roundtablePipelineAgent?.({ agentId: godotSpecialist.id, action: 'build' }, scope.workspace),
              canConveneBrowserPlaytest: runner.browserQaConfigured && canRunBrowserQa(scope) && scope.actions.includes('build') &&
                scope.agents.some(agentId => runner.roundtablePipelineAgent?.({ agentId, action: 'build' }, scope.workspace, 'browser')),
              canConveneBrowserRepair: runner.sourceReviewConfigured && scope?.agents.includes(sourceSpecialist.id) &&
                [browserBuildSpecialist.id, godotSpecialist.id].some(agentId => scope.agents.includes(agentId) &&
                  runner.roundtablePipelineAgent?.({ agentId, action: 'build' }, scope.workspace, 'browser')),
              modelTrialConfigured: (runner.modelTrialOptions?.length ?? 0) >= 2,
              gameplayConfigured: Boolean(gameplay),
              desktopStartupPlatform: runner.desktopStartupPlatform,
              canRunDesktopStartup: canRunDesktopStartup(scope),
              androidStartupConfigured: Boolean(runner.draftAndroidStartup),
              androidBundleStartupAvailable: runner.androidBundleStartupAvailable,
              canRunAndroidStartup: canRunAndroidStartup(scope),
              networkStartupWorkers: mappedStartupWorkers(store, runner, projectId, details.revisions, scope),
              canConveneGodotDesktop: scope?.agents.includes(godotSpecialist.id) &&
                runner.roundtableDesktopPipelineAgent?.({ agentId: godotSpecialist.id, action: 'build' }, scope.workspace),
              canConveneDesktopStartup: canConveneDesktopStartup(runner, scope)
            }));
          }
          if (method === 'POST' && resource === 'conversation' && !revisionId) {
            const id = store.postBrief(projectId, await formData(request));
            return redirect(response, `${back}#brief-${id}`);
          }
          if (method === 'POST' && resource === 'withdraw' && !revisionId) {
            const { releaseId = '', expectedRestoreId } = await formData(request);
            store.withdraw(projectId, releaseId, expectedRestoreId);
            return redirect(response, back);
          }
          if (method === 'POST' && resource === 'assets' && !revisionId) {
            const { versionId = '' } = await formData(request);
            store.library.unpin(projectId, versionId);
            return redirect(response, `${back}#project-assets`);
          }
          if (method === 'POST' && resource === 'web-import' && !revisionId) {
            if (!webBuilds) throw new StudioError('Web build import is unavailable on this host.', 409);
            store.project(projectId);
            back += '#revisions';
            const id = await webBuilds.upload(request, (fields, build) => {
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) {
                throw new StudioError('Sign in again before uploading a build.', 401);
              }
              return store.addRevision(projectId, fields, null, null, build);
            });
            return redirect(response, `/studio/projects/${projectId}#revision-${id}`);
          }
          if (method === 'POST' && resource === 'revisions') {
            if (!revisionId) {
              const fields = await formData(request);
              const portable = fields.portableResultId ? store.portableEngines.get(projectId, fields.portableResultId) : null;
              const mappedAndroid = portable?.evidence.godotAndroid;
              const mappedBundle = mappedAndroid && Boolean(mappedAndroid.bundle);
              const wantsAndroidBundle = Boolean(fields.androidBundleFile?.trim() || fields.androidBundleReceiptFile?.trim());
              const wantsAndroidApk = Boolean(fields.androidApkFile?.trim() || fields.androidApkReceiptFile?.trim());
              if (fields.apkSteamObbFiles?.trim() && !wantsAndroidApk) {
                throw new StudioError('Attach a signed release APK with the Steam OBB files.');
              }
              const wantsPlayCheck = fields.verifyGooglePlay === 'yes';
              if (wantsPlayCheck && !wantsAndroidBundle && !mappedBundle) {
                throw new StudioError('Attach a signed Android App Bundle to check Google Play production.');
              }
              if (wantsPlayCheck && !googlePlay) {
                throw new StudioError('Google Play checks are unavailable on this host.', 409);
              }
              const wantsApple = [fields.iosChannel, fields.iosBundleId, fields.iosVersion, fields.iosBuildNumber,
                fields.iosIPAFile].some(value => value?.trim());
              if (wantsAndroidApk) {
                if (!androidApks?.canImport) throw new StudioError('Android release APK import is unavailable on this host.', 409);
                if (fields.destination !== 'download' || fields.url?.trim() || wantsAndroidBundle || wantsApple ||
                    fields.browserBuildId || fields.webBuildFolder?.trim() || fields.nativeBuildId ||
                    fields.portableResultId || fields.buildDirectory?.trim() || fields.hostVideo === 'yes' || fields.hostedPackage === 'yes') {
                  throw new StudioError('Choose Download, leave the destination URL empty and attach the APK as the only build.');
                }
              }
              if (wantsApple) {
                if (!appleDistribution) throw new StudioError('App Store Connect checks are unavailable on this host.', 409);
                if (fields.destination !== 'store' || wantsAndroidBundle || fields.browserBuildId || fields.webBuildFolder?.trim() ||
                    fields.nativeBuildId || fields.portableResultId || fields.buildDirectory?.trim() || fields.hostVideo === 'yes') {
                  throw new StudioError('Choose View storefront and attach the App Store Connect record as the only build.');
                }
              }
              if (wantsAndroidBundle) {
                if (!androidBundles?.canImport) throw new StudioError('Android App Bundle import is unavailable on this host.', 409);
                if (fields.destination !== 'store' || fields.browserBuildId || fields.webBuildFolder?.trim() ||
                    fields.nativeBuildId || fields.portableResultId || fields.buildDirectory?.trim()) {
                  throw new StudioError('Choose View storefront and attach the Android App Bundle as the only build.');
                }
              }
              if (mappedAndroid) {
                if (wantsAndroidApk || wantsAndroidBundle || wantsApple || fields.browserBuildId || fields.webBuildFolder?.trim() ||
                    fields.nativeBuildId || fields.buildDirectory?.trim() || fields.hostVideo === 'yes' || fields.hostedPackage === 'yes' ||
                    fields.destination !== (mappedBundle ? 'store' : 'download') || (!mappedBundle && fields.url?.trim())) {
                  throw new StudioError(mappedBundle ? 'Choose View storefront and attach the mapped Android App Bundle as the only build.'
                    : 'Choose Download, leave the destination URL empty and attach the mapped APK as the only build.', 409);
                }
              }
              const selectedCharacters = npcSelection(fields);
              if (selectedCharacters.length && (!npcPreview || !(fields.browserBuildId || fields.webBuildFolder?.trim()))) {
                throw new StudioError('Enable live characters and select a browser build to preview them.', 409);
              }
              const liveCharacters = selectedCharacters.length ? { selected: selectedCharacters, modelRef: await npcPreview.modelRef() } : null;
              const browserBuild = fields.browserBuildId ? store.browserBuildJobs.get(projectId, fields.browserBuildId) : null;
              if (browserBuild) {
                if (!webBuilds) throw new StudioError('The saved browser build is unavailable on this host.', 409);
                if (fields.webBuildFolder?.trim() || (fields.missionId && fields.missionId !== browserBuild.mission_id)) {
                  throw new StudioError('Select the browser build and its own mission as revision evidence.');
                }
                await webBuilds.verify(browserBuild.build);
                fields.missionId = browserBuild.mission_id;
              }
              const nativeBuild = fields.nativeBuildId ? store.godotJobs.build(projectId, fields.nativeBuildId) : null;
              const hostedPackage = fields.hostedPackage === 'yes';
              if (hostedPackage && isPrivateIOSPackage(portable?.evidence)) {
                throw new StudioError('The iOS package can only be downloaded from a private revision.', 409);
              }
              if (portable) {
                if (fields.buildDirectory?.trim() || nativeBuild || (fields.missionId && fields.missionId !== portable.mission_id)) {
                  throw new StudioError('Select one build result and its own mission as revision evidence.');
                }
                await verifyPortableResult(portable);
                fields.missionId = portable.mission_id;
              }
              if (nativeBuild) {
                if (fields.buildDirectory?.trim() || (fields.missionId && fields.missionId !== nativeBuild.mission_id)) {
                  throw new StudioError('Select the Godot mission build as the revision’s build evidence.');
                }
                fields.missionId = nativeBuild.mission_id;
              }
              const buildDirectory = nativeBuild?.output_directory ?? fields.buildDirectory?.trim();
              const evidence = mappedAndroid ? { ...mappedAndroidRevision(portable), ...(wantsPlayCheck && { googlePlay: true }) }
                : portable ? { ...portable.evidence, jobId: portable.id }
                : buildDirectory ? await verifyRevisionBuild(buildDirectory, nativeBuild?.manifest_hash) : null;
              if (evidence && nativeBuild) evidence.jobId = nativeBuild.id;
              if (hostedPackage) {
                if (!hasRevisionPackage(evidence)) throw new StudioError('Choose a completed portable build or Godot desktop build to host a package.');
                evidence.hostedPackage = true;
              }
              const testedEditor = portable?.evidence.testedEditor;
              if (testedEditor && fields.editorTestId && fields.editorTestId !== testedEditor.id) {
                throw new StudioError('Use the editor report recorded by the selected build.', 409);
              }
              const editorTestId = testedEditor?.id ?? fields.editorTestId;
              const editorTest = editorTestId ? store.editorTests.get(projectId, editorTestId) : null;
              if (editorTest) {
                await verifyEditorReport(editorTest.output_directory, editorTest.evidence);
                fields.missionId ||= editorTest.mission_id;
              }
              for (const member of portable?.evidence.testedEditorBatch ?? []) {
                const check = member.id === editorTest?.id ? editorTest : store.editorTests.get(projectId, member.id);
                if (!isDeepStrictEqual(member, editorTestReference(check)) || member.candidateSha256 !== portable.evidence.inputs.sha256) {
                  throw new StudioError('The editor batch no longer matches the verified package.', 409);
                }
                if (check !== editorTest) await verifyEditorReport(check.output_directory, check.evidence);
              }
              const filmRender = fields.filmRenderId ? store.content.render(projectId, fields.filmRenderId) : null;
              const hostVideo = fields.hostVideo === 'yes';
              if (hostVideo && !filmRender) throw new StudioError('Choose a finished video render to host on Discover.');
              if (filmRender) {
                if (!reviewMedia || fields.previewFile?.trim()) throw new StudioError('Select one private video preview.');
                await reviewMedia.verify(filmRender.preview);
                fields.missionId ||= filmRender.mission_id;
              }
              const attachRevision = (build, buildEvidence = evidence) => {
                const save = media => store.addRevision(projectId, fields, buildEvidence, media, build, editorTest,
                  { hostVideo, captionTrack: filmRender?.captions, liveCharacters });
                if (filmRender) return save(filmRender.preview);
                if (!fields.previewFile?.trim()) return save(null);
                if (!reviewMedia) throw new StudioError('Local preview import is unavailable on this host.');
                return reviewMedia.attach(fields.previewFile, save);
              };
              if (wantsAndroidApk) await androidApks.attach(fields, apk => attachRevision(null, apk));
              else if (wantsAndroidBundle) await androidBundles.attach(fields, bundle =>
                attachRevision(null, { ...bundle, ...(wantsPlayCheck && { googlePlay: true }) }));
              else if (wantsApple) await attachRevision(null, await appleDistribution.attach(fields));
              else if (browserBuild) await attachRevision(browserBuild.build);
              else if (fields.webBuildFolder?.trim()) {
                if (!webBuilds) throw new StudioError('Web build import is unavailable on this host.');
                await webBuilds.attach(fields.webBuildFolder, attachRevision);
              } else await attachRevision(null);
            }
            else if (operation === 'google-play-test') {
              back += `#revision-${revisionId}`;
              if (!googlePlay?.checkTesting || !androidBundles) throw new StudioError('Google Play testing checks are unavailable on this host.', 409);
              const evidence = store.revisionBuildEvidence(projectId, revisionId);
              if (evidence?.kind !== 'android-bundle') throw new StudioError('Attach a signed Android App Bundle to check Google Play testing.', 409);
              const fields = await formData(request);
              await androidBundles.verify(evidence);
              const check = await googlePlay.checkTesting(evidence, fields);
              await androidBundles.verify(evidence);
              store.recordGooglePlayTest(projectId, revisionId, check);
              return redirect(response, back);
            }
            else if (operation === 'android-startup') {
              back += `#revision-${revisionId}`;
              const scope = store.missions.scope(projectId);
              if (!runner.draftAndroidStartup || !canRunAndroidStartup(scope)) {
                throw new StudioError('Configure a dedicated emulator and allow Test for the Android Startup Specialist.', 409);
              }
              const plan = await runner.draftAndroidStartup(revisionId, store.revisionBuildEvidence(projectId, revisionId));
              const id = store.missions.draftAndroidStartup(projectId, scope.id, plan);
              return redirect(response, `/studio/projects/${projectId}/missions/${id}`);
            }
            else if (operation === 'desktop-startup') {
              back += `#revision-${revisionId}`;
              const scope = store.missions.scope(projectId);
              const { expectedLog, location } = await formData(request);
              if (location === 'worker') {
                const evidence = store.revisionBuildEvidence(projectId, revisionId);
                const source = evidence?.networkBuild && store.portableEngines.networkSource(projectId, evidence.jobId);
                if (!source || source.workspace !== scope?.workspace || !scope.agents.includes(source.mapping.agentId) ||
                    !scope.actions.includes('test') || !runner.validateTask) {
                  throw new StudioError('Allow Test for the original mapped worker in this project workspace.', 409);
                }
                const plan = await desktopStartupPlan(store, projectId, revisionId, expectedLog, evidence.platform);
                runner.validateTask({ agentId: source.mapping.agentId, action: 'test' },
                  { workspace: scope.workspace, desktopStartup: plan, networkBuild: source.mapping });
                const mission = store.missions.draftDesktopStartup(projectId, scope.id, plan, undefined, source.mapping);
                return redirect(response, `/studio/projects/${projectId}/missions/${mission}`);
              }
              if (!runner.desktopStartupPlatform || !scope?.agents.includes(desktopStartupSpecialist.id) || !scope.actions.includes('test')) {
                throw new StudioError('Allow Test for the local desktop startup tester in this project.', 409);
              }
              const plan = await desktopStartupPlan(store, projectId, revisionId, expectedLog);
              const mission = store.missions.draftDesktopStartup(projectId, scope.id, plan);
              return redirect(response, `/studio/projects/${projectId}/missions/${mission}`);
            }
            else if (operation === 'review') {
              const fields = await formData(request);
              if (fields.comparisonId !== undefined) {
                store.comparisons.checkPreference(projectId, fields.comparisonId, revisionId);
                back += `/comparisons/${fields.comparisonId}#next-revision`;
              }
              const source = store.review(projectId, revisionId, fields);
              if (source) back = retestReleasePath(`/studio/projects/${projectId}`, source) + '#next-revision';
            }
            else if (operation === 'destination') store.setReleaseDestination(projectId, revisionId, await formData(request));
            else if (operation === 'release-details') {
              back += `#revision-${revisionId}`;
              store.saveReleaseDetails(projectId, revisionId, await formData(request));
            }
            else if (operation === 'release-draft') {
              back += `#revision-${revisionId}`;
              const fields = await formData(request);
              store.saveListingDraft(projectId, revisionId, publicationTargetSelection(fields), fields);
              return redirect(response, `/studio/projects/${projectId}/revisions/${revisionId}/listing-preview?savedDraft=yes`);
            }
            else if (operation === 'discard-release-draft') {
              back += `#revision-${revisionId}`;
              const { expectedDraftId } = await formData(request);
              store.discardListingDraft(projectId, revisionId, expectedDraftId);
            }
            else if (operation === 'release-cover') {
              const fields = await formData(request);
              const selections = publicationTargetSelection(fields);
              const params = new URLSearchParams();
              if (fields.savedDraft === 'yes') params.set('savedDraft', 'yes');
              else if (selections) {
                params.set('packageSelection', 'yes');
                for (const id of selections) params.set(`package-${id}`, 'yes');
              }
              back = `${back}/revisions/${revisionId}/listing-preview${params.size ? '?' + params : ''}`;
              let image;
              if (fields.versionId) {
                if (!libraryFiles) throw new StudioError('Cover storage is unavailable on this host.', 409);
                image = store.releaseCovers.approvedImage(projectId, fields.versionId);
                await libraryFiles.readImage(image);
              }
              if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before saving cover art.', 401);
              store.releaseCovers.save(projectId, revisionId, { ...fields, checkedDecisionId: image?.decision_id });
              return redirect(response, back);
            }
            else if (operation === 'web-download') {
              const { visibility } = await formData(request);
              if (visibility !== 'public' && visibility !== 'private') throw new StudioError('Choose a browser ZIP visibility.');
              if (visibility === 'public') {
                store.publication(projectId, revisionId);
                const { build } = store.revisionWebBuild(projectId, revisionId);
                if (!webBuilds) throw new StudioError('The saved browser build is unavailable on this host.', 409);
                await webBuilds.verify(build);
              }
              store.setWebDownload(projectId, revisionId, visibility === 'public');
              return redirect(response, `${back}#revision-${revisionId}`);
            }
            else if (operation === 'public-dialogue') {
              const { visibility } = await formData(request);
              if (visibility !== 'public' && visibility !== 'private') throw new StudioError('Choose a live dialogue visibility.');
              if (visibility === 'public') {
                if (!audienceDialogue) throw new StudioError('Enable public live characters on this Studio host first.', 409);
                store.publication(projectId, revisionId);
                const { build } = store.revisionWebBuild(projectId, revisionId);
                const pinned = store.npcCards.revision(revisionId);
                const model = await npcPreview.modelRef();
                if (!pinned || ['provider', 'model', 'digest'].some(field => pinned[field] !== model[field])) {
                  throw new StudioError('Use a revision that pins the configured local dialogue model.', 409);
                }
                await webBuilds.verify(build);
                if (sessions.find(origin, request.headers.cookie)?.id !== session.id) throw new StudioError('Sign in again before enabling live dialogue.', 401);
              }
              store.setPublicDialogue(projectId, revisionId, visibility === 'public');
              if (visibility === 'private') audienceDialogue?.revokeRevision(revisionId);
              return redirect(response, `${back}#revision-${revisionId}`);
            }
            else if (operation === 'publish') {
              const publication = store.publication(projectId, revisionId);
              const fields = request.headers['content-type'] ? await formData(request) : {};
              if (fields.listingDraftId !== undefined) back += `/revisions/${revisionId}/listing-preview?savedDraft=yes`;
              const targetRevisionIds = publicationTargetSelection(fields);
              const targets = store.publicationTargets(projectId, revisionId, publication, targetRevisionIds ?? []);
              const targetChecks = new Map();
              for (const target of targets) targetChecks.set(target.revisionId, await verifyPublication(projectId, target.revisionId, target));
              const primaryChecks = await verifyPublication(projectId, revisionId, publication);
              store.publish(projectId, revisionId, { ...primaryChecks, targetRevisionIds, targetChecks,
                expectedReleaseId: fields.expectedReleaseId ?? (targetRevisionIds ? '' : undefined), expectedRestoreId: fields.expectedRestoreId,
                listingReviewKey: fields.listingReviewKey, listingDraftId: fields.listingDraftId });
              if (fields.listingDraftId !== undefined) return redirect(response, `/studio/projects/${projectId}#revision-${revisionId}`);
            }
            return redirect(response, back);
          }
        }
      }
      throw new StudioError('Page not found.', 404);
    } catch (error) {
      if (response.destroyed || response.headersSent) return response.destroy();
      if (playerHost) {
        const status = error instanceof StudioError ? error.status : 500;
        if (status === 500) console.error(error);
        response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
        return response.end(status === 500 ? 'Player asset unavailable.' : error.message);
      }
      if (error instanceof StudioError) {
        if (error.status === 413) request.resume();
        if (request.headers.accept === 'application/json' && (request.url.startsWith('/studio/projects/') || request.url === '/studio/voice-draft')) {
          return canvasReply(response, { error: error.message,
            ...(error instanceof ReviewModelsChanged && { reviewModels:error.reviewModels }),
            ...(error instanceof TeamModelsChanged && { teamModels: error.models }) }, error.status);
        }
        return page(response, errorPage(error.message, back), error.status);
      }
      console.error(error);
      return page(response, errorPage('GameBrain encountered an unexpected error.', back), 500);
    }
  });
  if (audienceDialogue) server.once('close', () => audienceDialogue.close());
  return server;
}

function openingClip(fields) {
  return choice(fields.storyClip ?? 'opening', { opening: true, full: true }, 'recording length') === 'opening';
}

export async function startStudio({ tour = false, tourBlender, tourRenderBrowser, open = false, openPage = openLocalStudio, subscriptionArgs } = {}) {
  const subscriptions = subscriptionRegistry(tour ? [] : subscriptionArgs ? launchClients(subscriptionArgs) : undefined);
  const { GAMEBRAIN_OMARCHY_MODEL: omarchyModel, GAMEBRAIN_OLLAMA_MODEL: ollamaModel, GAMEBRAIN_LM_STUDIO_MODEL: lmStudioModel,
    GAMEBRAIN_LOCAL_TEXT_TRANSPORT: localTransport = 'direct', GAMEBRAIN_MISSION_DISPATCH: dispatch } = process.env;
  const configuredModels = [omarchyModel, ollamaModel, lmStudioModel].filter(Boolean);
  if (configuredModels.length > 1) throw new Error('Configure one Omarchy, Ollama or LM Studio text model for Studio.');
  if (dispatch !== undefined && dispatch !== '0' && dispatch !== '1') throw new Error('Set GAMEBRAIN_MISSION_DISPATCH to 0 or 1.');
  if (!['direct', 'codex'].includes(localTransport)) throw new Error('Set GAMEBRAIN_LOCAL_TEXT_TRANSPORT to direct or codex.');
  if (localTransport === 'codex' && !configuredModels.length) {
    throw new Error('Configure an Omarchy, Ollama or LM Studio text model for the Codex transport.');
  }
  const configuredDirectory = resolve(process.env.GAMEBRAIN_DATA_DIR ?? process.env.STATE_DIRECTORY ?? '.gamebrain');
  const port = Number(process.env.GAMEBRAIN_PORT ?? 4390);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Set a valid GAMEBRAIN_PORT.');
  const keyFile = process.env.GAMEBRAIN_STUDIO_KEY_FILE;
  if (keyFile !== undefined && !keyFile) throw new Error('Set GAMEBRAIN_STUDIO_KEY_FILE to a readable key file.');
  const suppliedKey = keyFile ? (await readFile(keyFile, 'utf8')).replace(/\r?\n$/u, '') : process.env.GAMEBRAIN_STUDIO_KEY;
  const accessKey = suppliedKey ?? randomBytes(24).toString('base64url');
  await mkdir(configuredDirectory, { recursive: true, mode: 0o700 });
  const directory = await realpath(configuredDirectory);
  const recovery = await readFile(join(directory, recoveryRecord), 'utf8').then(JSON.parse, error => {
    if (error.code !== 'ENOENT') throw error;
    return undefined;
  });
  if (recovery !== undefined && recovery?.complete !== true) {
    throw new Error('This Studio restore is incomplete. Restore the backup to a new directory before starting Studio.');
  }
  const missionDispatch = dispatch === '1' || (dispatch === undefined && recovery === undefined);
  const store = openStudio(join(directory, 'studio.sqlite'), { stateDirectory: directory });
  const libraryFiles = createLibraryFiles({ sourceDirectory: process.env.GAMEBRAIN_LIBRARY_SOURCE_DIR, storageDirectory: join(directory, 'library') });
  const loadReference = libraryReferenceLoader(store.library, libraryFiles);
  const workbenchFiles = createWorkbenchFiles(join(directory, 'workbench'));
  const lmStudioTokenFile = process.env.GAMEBRAIN_LM_STUDIO_TOKEN_FILE;
  const lmStudioOptions = { address: process.env.GAMEBRAIN_LM_STUDIO_ORIGIN,
    key: lmStudioTokenFile ? (await readFile(lmStudioTokenFile, 'utf8')).trim() : undefined };
  const modelBackend = omarchyModel ? createOmarchyModel({ model: omarchyModel })
    : ollamaModel ? createOllamaBackend({ model: ollamaModel, address: process.env.GAMEBRAIN_OLLAMA_ORIGIN })
    : lmStudioModel ? createLmStudioModel({ model: lmStudioModel, ...lmStudioOptions }) : undefined;
  if (process.env.GAMEBRAIN_LIVE_NPCS === '1' && !modelBackend) throw new Error('Configure a local text model for live characters.');
  const npcPreview = process.env.GAMEBRAIN_LIVE_NPCS === '1' ? createNpcPreview(modelBackend) : undefined;
  const publicNpcs = process.env.GAMEBRAIN_PUBLIC_NPCS === '1';
  if (publicNpcs && !npcPreview) throw new Error('Enable GAMEBRAIN_LIVE_NPCS before enabling public live characters.');
  const visionBackend = process.env.GAMEBRAIN_OLLAMA_VISION_MODEL ? createOllamaBackend({ vision: true,
    model: process.env.GAMEBRAIN_OLLAMA_VISION_MODEL, address: process.env.GAMEBRAIN_OLLAMA_ORIGIN }) : undefined;
  const textBackend = modelBackend || visionBackend;
  if (subscriptions.enabled) await subscriptions.refresh();
  const trialConfig = process.env.GAMEBRAIN_TRIAL_MODELS;
  const trialBackends = trialConfig ? readTrialModels(trialConfig, process.env.GAMEBRAIN_OLLAMA_ORIGIN, lmStudioOptions) : new Map();
  const roleConfig = process.env.GAMEBRAIN_ROLE_MODELS;
  if (roleConfig && !textBackend) throw new Error('Configure a default Studio text model before setting GAMEBRAIN_ROLE_MODELS.');
  const availableRoleBackends = roleConfig ? readLocalModelOptions(roleConfig, process.env.GAMEBRAIN_OLLAMA_ORIGIN, lmStudioOptions,
    { variable: 'GAMEBRAIN_ROLE_MODELS', minimum: 1, maximum: 8 }) : trialBackends;
  const textTransport = backend => localTransport === 'codex' ? createOpenBotTextBackend({ backend, scratchRoot: join(directory, 'codex-work') }) : backend;
  const webBuilds = createWebBuilds({ sourceDirectory: process.env.GAMEBRAIN_WEB_SOURCE_DIR, storageDirectory: join(directory, 'web-builds') });
  const localText = textBackend || subscriptions.enabled ? createLocalTextRunner({ jobs: store.ollamaJobs, loadReference, visionBackend, webBuilds,
    loadArtImage: libraryImageLoader(store.artDirection, libraryFiles),
    loadQaFrame: workbenchFiles.readImage, backend: textBackend && textTransport(textBackend), subscriptions,
    roleBackends: new Map([...availableRoleBackends].map(([id, backend]) => [id, textTransport(backend)])) }) : undefined;
  const outputRoot = join(directory, 'editor-tests');
  const unity = process.env.GAMEBRAIN_UNITY_EDITOR ? createEditorTestRunner({ engine: 'unity', jobs: store.unityJobs,
    executable: process.env.GAMEBRAIN_UNITY_EDITOR, outputRoot, studioState: directory }) : undefined;
  const unreal = process.env.GAMEBRAIN_UNREAL_EDITOR ? createEditorTestRunner({ engine: 'unreal', jobs: store.unrealJobs,
    executable: process.env.GAMEBRAIN_UNREAL_EDITOR, outputRoot, studioState: directory }) : undefined;
  const reviewMedia = createReviewMedia({ sourceDirectory: process.env.GAMEBRAIN_REVIEW_SOURCE_DIR,
    storageDirectory: join(directory, 'review-media') });
  const godot = process.env.GAMEBRAIN_LOCAL_GODOT === '1'
    ? createGodotRunner({ jobs: store.godotJobs, outputRoot: join(directory, 'godot-builds'),
      desktopChecks: { studioState: directory, scratchRoot: join(directory, 'godot-desktop-work') },
      playerGames: { store, webBuilds, libraryFiles },
      web: { webBuilds, studioState: directory, scratchRoot: join(directory, 'godot-web-work') } }) : undefined;
  const prototypeBackends = trialConfig ? trialBackends : modelBackend && new Map([['studio', modelBackend]]);
  const modelTrial = prototypeBackends && createModelTrial({ jobs: store.modelTrialJobs, webBuilds, backends: prototypeBackends });
  const androidBundles = createAndroidBundles({ sourceDirectory: process.env.GAMEBRAIN_ANDROID_BUNDLE_SOURCE_DIR,
    storageDirectory: join(directory, 'android-bundles'), bundletool: process.env.GAMEBRAIN_BUNDLETOOL_JAR,
    workerPackageDirectory: join(directory, 'portable-packages'),
    java: process.env.GAMEBRAIN_ANDROID_JAVA });
  const androidApks = createAndroidApks({ sourceDirectory: process.env.GAMEBRAIN_ANDROID_APK_SOURCE_DIR,
    storageDirectory: join(directory, 'android-apks'), aapt2: process.env.GAMEBRAIN_ANDROID_AAPT2,
    workerPackageDirectory: join(directory, 'portable-packages'),
    apksignerJar: process.env.GAMEBRAIN_ANDROID_APKSIGNER_JAR, java: process.env.GAMEBRAIN_ANDROID_JAVA });
  const { GAMEBRAIN_APP_STORE_ISSUER_ID: issuerId, GAMEBRAIN_APP_STORE_KEY_ID: keyId,
    GAMEBRAIN_APP_STORE_KEY_FILE: appleKey, GAMEBRAIN_IOS_IPA_SOURCE_DIR: ipaDirectory } = process.env;
  const appleDistribution = issuerId || keyId || appleKey || ipaDirectory
    ? createAppleDistribution({ issuerId, keyId, keyFile: appleKey, ipaDirectory }) : undefined;
  const playKey = process.env.GAMEBRAIN_GOOGLE_PLAY_KEY_FILE;
  const googlePlay = playKey ? createGooglePlayDistribution({ keyFile: playKey }) : undefined;
  const steamInstall = process.env.GAMEBRAIN_STEAMAPPS_DIR
    ? createSteamInstallCheck({ steamapps: process.env.GAMEBRAIN_STEAMAPPS_DIR }) : undefined;
  const flow = createFlowIntake({ scratchRoot: join(directory, 'flow-work') });
  const genie = createGenieIntake({ scratchRoot: join(directory, 'genie-work') });
  const blenderSequence = process.env.GAMEBRAIN_BLENDER ? createBlenderSequenceIntake({
    executable: process.env.GAMEBRAIN_BLENDER, scratchRoot: join(directory, 'render-work'), libraryFiles }) : undefined;
  const earth = process.env.GAMEBRAIN_BLENDER ? createEarthIntake({ executable: process.env.GAMEBRAIN_BLENDER,
    scratchRoot: join(directory, 'render-work') }) : undefined;
  const terrain = process.env.GAMEBRAIN_BLENDER && process.env.GAMEBRAIN_TERRAIN_PYTHON ? createTerrainIntake({
    python: process.env.GAMEBRAIN_TERRAIN_PYTHON, blender: process.env.GAMEBRAIN_BLENDER, libraryFiles,
    scratchRoot: join(directory, 'render-work'), loadCamera: store.library.pinnedEarthCamera }) : undefined;
  const cityPython = process.env.GAMEBRAIN_CITY_PYTHON ?? process.env.GAMEBRAIN_TERRAIN_PYTHON;
  const city = process.env.GAMEBRAIN_BLENDER && cityPython ? createCityIntake({
    python: cityPython, blender: process.env.GAMEBRAIN_BLENDER, libraryFiles,
    scratchRoot: join(directory, 'render-work'), loadTerrain: store.library.pinnedTerrain, loadTerrainKit: store.library.version }) : undefined;
  const nedo = process.env.GAMEBRAIN_BLENDER ? createNedoIntake({ blender: process.env.GAMEBRAIN_BLENDER,
    scratchRoot: join(directory, 'render-work') }) : undefined;
  const motion = process.env.GAMEBRAIN_BLENDER ? createSomaIntake({ executable: process.env.GAMEBRAIN_BLENDER,
    scratchRoot: join(directory, 'render-work') }) : undefined;
  const gameplay = process.env.GAMEBRAIN_LOCAL_FFMPEG === '1' ? createGameplayIntake({
    scratchRoot: join(directory, 'gameplay-work'), libraryFiles
  }) : undefined;
  const ffmpeg = process.env.GAMEBRAIN_LOCAL_FFMPEG === '1' ? createFilmRunner({
    jobs: store.ffmpegJobs, scratchRoot: join(directory, 'render-work'), libraryFiles, reviewMedia, workbenchFiles, webBuilds,
    getWebRevision: store.revisionWebBuild, getRevisionPreview: store.revisionPreview
  }) : undefined;
  const blender = process.env.GAMEBRAIN_BLENDER ? createBlenderRunner({ jobs: store.blenderJobs,
    executable: process.env.GAMEBRAIN_BLENDER, scratchRoot: join(directory, 'render-work'), libraryFiles, reviewMedia }) : undefined;
  const blenderModel = process.env.GAMEBRAIN_BLENDER ? createBlenderModelRunner({ jobs: store.blenderModelJobs,
    executable: process.env.GAMEBRAIN_BLENDER, scratchRoot: join(directory, 'render-work'), libraryFiles,
    loadSource: store.content.blenderSource, loadMotion: store.library.pinnedSomaMotion }) : undefined;
  const kimodo = process.env.GAMEBRAIN_KIMODO && process.env.GAMEBRAIN_BLENDER ? createKimodoRunner({ jobs: store.kimodoJobs,
    executable: process.env.GAMEBRAIN_KIMODO, blender: process.env.GAMEBRAIN_BLENDER, libraryFiles,
    scratchRoot: join(directory, 'render-work') }) : undefined;
  const motionbricks = process.env.GAMEBRAIN_MOTIONBRICKS_PYTHON && process.env.GAMEBRAIN_BLENDER ? createMotionBricksRunner({
    jobs: store.motionbricksJobs, python: process.env.GAMEBRAIN_MOTIONBRICKS_PYTHON, blender: process.env.GAMEBRAIN_BLENDER,
    libraryFiles, scratchRoot: join(directory, 'render-work'), cache: join(directory, 'motionbricks-cache'),
    loadClip: store.library.pinnedSomaBvh }) : undefined;
  const { GAMEBRAIN_ESPEAK: espeak, GAMEBRAIN_ELEVENLABS_KEY_FILE: keyFileForVoice, GAMEBRAIN_ELEVENLABS_VOICES: allowedVoices } = process.env;
  const { GAMEBRAIN_KOKORO_PYTHON: kokoroPython, GAMEBRAIN_KOKORO_MODEL_DIR: kokoroModelDir } = process.env;
  const voice = espeak || kokoroPython || kokoroModelDir || keyFileForVoice || allowedVoices
    ? createVoiceRunner({ jobs: store.voiceJobs, scratchRoot: join(directory, 'render-work'),
      reviewMedia, loadReference, espeak, kokoroPython, kokoroModelDir, keyFile: keyFileForVoice, allowedVoices }) : undefined;
  const sound = process.env.GAMEBRAIN_EARSHOT ? createEarshotRunner({ jobs: store.soundJobs, scratchRoot: join(directory, 'render-work'),
    reviewMedia, executable: process.env.GAMEBRAIN_EARSHOT }) : undefined;
  const music = process.env.GAMEBRAIN_LYRIA_KEY_FILE ? createLyriaRunner({ jobs: store.musicJobs, scratchRoot: join(directory, 'render-work'),
    reviewMedia, keyFile: process.env.GAMEBRAIN_LYRIA_KEY_FILE }) : undefined;
  const tripo = process.env.GAMEBRAIN_TRIPO_KEY_FILE ? createTripoRunner({ jobs: store.tripoJobs, scratchRoot: join(directory, 'render-work'),
    libraryFiles, keyFile: process.env.GAMEBRAIN_TRIPO_KEY_FILE }) : undefined;
  const sorceress = process.env.GAMEBRAIN_SORCERESS_KEY_FILE ? createSorceressRunner({ jobs: store.sorceressJobs, libraryFiles,
    keyFile: process.env.GAMEBRAIN_SORCERESS_KEY_FILE, mediaOrigin: process.env.GAMEBRAIN_SORCERESS_MEDIA_ORIGIN }) : undefined;
  const googleImage = process.env.GAMEBRAIN_GOOGLE_IMAGE_KEY_FILE ? createGoogleImageRunner({ jobs: store.googleImageJobs, libraryFiles,
    keyFile: process.env.GAMEBRAIN_GOOGLE_IMAGE_KEY_FILE }) : undefined;
  const genieWorld = process.env.GAMEBRAIN_GENIE_KEY_FILE ? createGenieRunner({ jobs: store.genieJobs, reviewMedia,
    scratchRoot: join(directory, 'render-work'), keyFile: process.env.GAMEBRAIN_GENIE_KEY_FILE }) : undefined;
  const higgsfield = process.env.GAMEBRAIN_HIGGSFIELD_KEY_FILE ? createHiggsfieldRunner({ jobs: store.higgsfieldJobs,
    scratchRoot: join(directory, 'render-work'), reviewMedia, keyFile: process.env.GAMEBRAIN_HIGGSFIELD_KEY_FILE,
    mediaOrigin: process.env.GAMEBRAIN_HIGGSFIELD_MEDIA_ORIGIN }) : undefined;
  const sourceReview = process.env.GAMEBRAIN_CODEX_REVIEW_MODEL ? createSourceReviewRunner({ jobs: store.sourceReviewJobs,
    scratchRoot: join(directory, 'review-work'), studioState: directory, model: process.env.GAMEBRAIN_CODEX_REVIEW_MODEL,
    address: process.env.GAMEBRAIN_OLLAMA_ORIGIN }) : undefined;
  const browserBuild = process.env.GAMEBRAIN_LOCAL_VITE === '1' ? createBrowserBuildRunner({ jobs: store.browserBuildJobs,
    scratchRoot: join(directory, 'browser-work'), studioState: directory, webBuilds, libraryFiles,
    loadAsset: store.library.browserAsset }) : undefined;
  const browserQa = process.env.GAMEBRAIN_BROWSER_EXECUTABLE ? createBrowserQaRunner({ jobs: store.browserQaJobs,
    backends: prototypeBackends, visionBackend,
    footage: gameplay && createPlaytestFootage({ scratchRoot: join(directory, 'gameplay-work'), reviewMedia }),
    executable: process.env.GAMEBRAIN_BROWSER_EXECUTABLE, getRevision: store.revisionWebBuild,
    getCandidate: store.browserBuildJobs.candidate, webBuilds, workbenchFiles }) : undefined;
  const filmAssembly = createFilmAssemblyRunner({ jobs: store.filmAssemblyJobs, webBuilds, reviewMedia,
    dialogueWave: ffmpeg?.dialogueWave });
  const portableTools = process.env.GAMEBRAIN_PORTABLE_TOOLS && readPortableTools(process.env.GAMEBRAIN_PORTABLE_TOOLS);
  const unityEditor = process.env.GAMEBRAIN_UNITY_EDITOR;
  const unrealEditor = process.env.GAMEBRAIN_UNREAL_EDITOR;
  const portableEngine = portableTools || unityEditor || unrealEditor ? createPortableEngineRunner({ jobs: store.portableEngines,
    outputRoot: join(directory, 'portable-packages'), studioState: directory, webBuilds,
    tools: portableTools || undefined, unityEditor,
    unrealEditor }) : undefined;
  const workerConfig = process.env.GAMEBRAIN_BUILD_WORKERS;
  const networkBuild = workerConfig ? createNetworkBuildRunner({ workers: readBuildWorkers(workerConfig), jobs: store.networkBuildJobs,
    outputRoot: join(directory, 'portable-packages'), webBuilds }) : undefined;
  const desktopStartup = createDesktopStartupRunner({ jobs: store.desktopStartupJobs, studioState: directory, tools: portableTools || undefined });
  const androidEmulator = { adbPath: process.env.GAMEBRAIN_ANDROID_ADB, serial: process.env.GAMEBRAIN_ANDROID_EMULATOR };
  const bundleTest = createAndroidBundleTestTools({ ...androidEmulator, bundletool: process.env.GAMEBRAIN_BUNDLETOOL_JAR,
    java: process.env.GAMEBRAIN_ANDROID_JAVA });
  const androidStartup = createAndroidStartupRunner({ jobs: store.androidStartupJobs, studioState: directory, apks: androidApks,
    bundles: androidBundles, bundleTest, ...androidEmulator });
  const { GAMEBRAIN_NEDO_PYTHON: nedoPython, GAMEBRAIN_NEDO_SOURCE: nedoSource,
    GAMEBRAIN_NEDO_WEIGHTS: nedoWeights, GAMEBRAIN_NEDO_RECIPES: nedoRecipes } = process.env;
  const nedoRunner = nedo && nedoPython && nedoSource && nedoWeights ? createNedoRunner({
    jobs: store.nedoJobs, libraryFiles, library: store.library, intake: nedo, blender: process.env.GAMEBRAIN_BLENDER,
    python: nedoPython, sourceRoot: nedoSource,
    weights: nedoWeights, recipesRoot: nedoRecipes, scratchRoot: join(directory, 'render-work')
  }) : undefined;
  const runner = createProductionRunner({ openBot: createOpenBotClient(), godot, localText, unity, unreal, ffmpeg, filmAssembly, blender, blenderModel, kimodo, motionbricks, nedoRunner, desktopStartup, androidStartup,
    voice, sound, music, tripo, higgsfield, sorceress, googleImage, genieWorld, sourceReview, browserBuild, browserQa, portableEngine, networkBuild, modelTrial });
  const worker = createMissionWorker({ missions: store.missions, runner,
    advanceLineup: () => store.producer.advance(runner),
    reviewNewRevision: createAutomaticRevisionReview({ store, runner, reviewMedia, webBuilds, androidApks, androidBundles }) });
  // An explicit renderer in the tour is for film jobs only. Keep provider
  // and playtest configuration separate, including on a shared machine.
  const browser=ffmpeg&&filmBrowser(tour?(tourRenderBrowser??null):undefined);
  if(tour&&ffmpeg&&!browser)console.log('No film browser found. For movie files, install the optional Playwright dependency and use --media --render-browser=<absolute path to Chromium>. The tour can still play and rehearse.');
  const filmPrinter=createFilmPrinter({enabled:!!ffmpeg,browser,scratchRoot:join(directory,'render-work')});
  const server = createStudioServer({ store, accessKey, runner, reviewMedia, webBuilds, libraryFiles, tour, photoWorker:createPhotoWorker(),
    reconstructionWorker:createReconstructionWorker(),
    trailerPrinter: ffmpeg && createTrailerPrinter({ libraryFiles, scratchRoot: join(directory, 'render-work') }),
    ...ffmpeg&&motionTools({executable:process.env.GAMEBRAIN_BLOODSHOT,
      distro:process.env.GAMEBRAIN_BLOODSHOT_WSL,user:process.env.GAMEBRAIN_BLOODSHOT_WSL_USER,
      libraryFiles,scratchRoot:join(directory,'render-work')}),
    recordingEditor:createRecordingEditor({libraryFiles,encode:!!ffmpeg,speech:localSpeechModel(),labelPrinter:filmPrinter.labels,scratchRoot:join(directory,'render-work')}),
    filmPrinter,
    sheetWorker:createSheetWorker({libraryFiles,encode:!!ffmpeg,scratchRoot:join(directory,'render-work')}),
    layoutExporter:createLayoutExporter({libraryFiles,executable:tour?tourBlender:process.env.GAMEBRAIN_BLENDER,scratchRoot:join(directory,'render-work')}),
    performanceExporter:createPerformanceExporter({executable:tour?tourBlender:process.env.GAMEBRAIN_BLENDER,scratchRoot:join(directory,'render-work')}),
    landscapeExporter:createLandscapeExporter({executable:tour?tourBlender:process.env.GAMEBRAIN_BLENDER,scratchRoot:join(directory,'render-work')}),
    streetExporter:createStreetExporter({libraryFiles,executable:process.env.GAMEBRAIN_BLENDER,scratchRoot:join(directory,'render-work')}),
    moveExporter:createMoveExporter({executable:process.env.GAMEBRAIN_BLENDER,encode:!!ffmpeg,
      scratchRoot:join(directory,'render-work'),libraryFiles}),
    dictationModel: localSpeechModel(),
    workbenchFiles, npcPreview, publicNpcs, androidApks, androidBundles, appleDistribution, googlePlay, steamInstall, flow, earth, terrain, city, nedo, nedoRunner, genie, motion, gameplay, blenderSequence,
    environmentScratchRoot: join(directory, 'render-work'),
    prototypeWorkspace: join(directory, 'prototype-work'),
    privateOrigin: process.env.GAMEBRAIN_PRIVATE_ORIGIN, publicPlayerOrigin: process.env.GAMEBRAIN_PUBLIC_PLAYER_ORIGIN,
    missionDispatch });
  server.once('close', () => void worker.stop().then(() => runner.stop())
    .catch(error => console.error('GameBrain mission worker:', error.message)).finally(store.close));
  server.listen(port, '127.0.0.1', () => {
    const listeningPort = server.address().port;
    const desktopRuntime = process.env.GAMEBRAIN_DESKTOP_RUNTIME;
    if (desktopRuntime) {
      try {
        const marker = join(desktopRuntime, 'studio.ready');
        const pending = `${marker}.${process.pid}`;
        writeFileSync(pending, `${process.pid} ${listeningPort}\n`, { mode: 0o600 });
        renameSync(pending, marker);
      } catch (error) {
        console.error('GameBrain could not record desktop readiness:', error.message);
        process.exitCode = 1;
        server.close();
        return;
      }
    }
    if (missionDispatch) worker.start();
    else console.log('GameBrain mission dispatch is held for this session.');
    console.log(`GameBrain is running at http://127.0.0.1:${listeningPort}`);
    if (suppliedKey === undefined) console.log(`Studio access key: ${accessKey}`);
    if (open) void openPage(listeningPort);
  });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) await startStudio(studioOptions(process.argv.slice(2)));
