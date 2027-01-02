import { createHash, randomUUID } from 'node:crypto';
import {createStoryMovies} from './story-lab/movie.mjs';
import { DatabaseSync } from 'node:sqlite';
import {standaloneBrief} from './canvas-brief.mjs';
import { rehearsalLibrarySchema } from './cast/rehearsal-library.mjs';
import { directionNote, directionNoteSchema, ideaDirectionNote, pairedIdeaSchema, readIdea } from './idea-paths.mjs';
import { isDeepStrictEqual } from 'node:util';
import { keptDecisions } from './kept-decisions.mjs';
import { matchesPreviewCheck } from './browser-qa-plan.mjs';
import { iosDestination } from './apple-distribution.mjs';
import { googlePlayDestination, googlePlayOptInUrl, googlePlayTestingTrack, isGooglePlayOptInUrl } from './google-play-distribution.mjs';
import { audioCueSchema, captionDeliverySchema, contentSchema, createContentStore, narrationSchema } from './content-store.mjs';
import { verifyCaptions } from './captions.mjs';
import { createBrowserBuildStore } from './browser-build-store.mjs';
import { createBrowserQaStore } from './browser-qa-store.mjs';
import { webBuildFingerprint } from './web-build.mjs';
import { audienceSchema, createAudienceStore, destinationActivitySchema, experienceActivitySchema } from './audience-store.mjs';
import { createSteamCampaignStore, steamCampaignSchema } from './steam-campaign.mjs';
import { artDirectionSchema, artReplacementSchema, createArtDirectionStore } from './art-direction-store.mjs';
import { createGameDesignStore, gameDesignSchema } from './game-design-store.mjs';
import { createStoryEdits, storyEditSchema } from './story-edits.mjs';
import { createStoryBible, storyBibleSchema } from './story-bible.mjs';
import { moveSchema, cameraDiscussionSchema, attachCamera } from './moves/store.mjs';
import { createReferences, referenceSchema } from './references/store.mjs';
import { attachReference } from './references/review.mjs';
import { attachEdit } from './edits/review.mjs';
import { attachStudioWork } from './creative-review.mjs';
import { recordingEditSchema } from './edits/store.mjs';
import { createMotionStudio,motionSchema } from './motion/store.mjs';
import { shotReviewSchema } from './shot-review/store.mjs';
import { auditions,auditionSchema } from './auditions/store.mjs';
import { beatSchema,beatFilmSchema,createStoryLab } from './story-lab/store.mjs';
import { continuationSchema } from './story-lab/continuation.mjs';
import { createRouteFilms,routeFilmSchema } from './story-lab/route-film.mjs';
import { createFirstReaders,firstReaderSchema } from './story-lab/first-reader.mjs';
import { createReadingChanges,readingChangeSchema } from './story-lab/reading-changes.mjs';
import { guestSchema,guestChoice,pitchGuest } from './idea-specialist.mjs';
import { createStoryPaths } from './story-lab/paths.mjs';
import { locationSchema } from './story-lab/location.mjs';
import {choiceFilmSchema} from './story-lab/film-choice.mjs';
import {bookEditionSchema} from './manuscript/book-editions.mjs';
import {outlineSchema,outlineReadingSchema} from './manuscript/outline-store.mjs';
import {screenplayPlaySchema} from './screenplay/play.mjs';
import {editRehearsalSchema} from './joins/review.mjs';
import {voiceExcerptSchema} from './sound-edit/voice-excerpt.mjs';
import {productionCastSchema} from './production/casting.mjs';
import {pieceWorkSchema,upgradePieceWork} from './production/work.mjs';
import {pitchSchema} from './production/audience-review.mjs';
import {productionAudienceSchema} from './production/audience-store.mjs';
import {writingDirectionSchema} from './manuscript/direction-credit.mjs';
import {joinSchema} from './joins/store.mjs';
import {sequenceSchema} from './screenplay/sequence.mjs';
import {screenplayShotsSchema} from './screenplay/shots.mjs';
import {createScreenplays,screenplaySchema} from './screenplay/store.mjs';
import {continuitySchema,linkedReviewSchema} from './manuscript/continuity.mjs';
import { createDirectorMovies } from './director/movie-store.mjs';
import { directorCues,directorCueSchema } from './director/story-store.mjs';
import { directorTiming } from './director/store.mjs';
import { createManuscript,manuscriptSchema,draftComparisonSchema } from './manuscript/store.mjs';
import { createChapterFilms,chapterFilmSchema,shortBoardSchema } from './manuscript/film-store.mjs';
import { createChapterReels,reelSchema,shortReelSchema } from './manuscript/reel-store.mjs';
import { createReelCamera,reelCameraSchema } from './manuscript/reel-camera.mjs';
import { scoutFilms,scoutFilmSchema } from './scout/films.mjs';
import { splatFilms,splatFilmSchema } from './splats/films.mjs';
import { reconstructionSchema } from './reconstruction/store.mjs';
import { changeSchema } from './rooms/changes.mjs';
import { viewCheckBook,viewCheckSchema } from './reconstruction/view-store.mjs';
import { spanBook,spanSchema } from './survey/span-store.mjs';
import { angleBook,angleSchema } from './survey/angle-store.mjs';
import {feedbackSchema} from './covers/feedback-store.mjs';
import {coverTrialSchema,coverTrials} from './covers/store.mjs';
import {stillSchema} from './frame-notes/stills.mjs';
import { frameNotebook,frameNoteSchema } from './frame-notes/store.mjs';
import { movieStore,movieSchema } from './rooms/film-store.mjs';
import { blockStore,blockSchema } from './blocks/store.mjs';
import { markSchema } from './rooms/mark-store.mjs';
import { layoutSchema } from './rooms/store.mjs';
import { placeSchema } from './places/store.mjs';
import { photoSchema } from './splats/photo-store.mjs';
import { captures,splatSchema } from './splats/store.mjs';
import { scouts,scoutSchema } from './scout/store.mjs';
import { streetMovies,streetFilmSchema } from './street/movie-store.mjs';
import { streetKitSchema } from './street/library.mjs';
import { streetSchema,streetSets } from './street/store.mjs';
import { harborSchema,harborWorlds } from './harbor/store.mjs';
import { productions, productionSchema, workingTitleSchema } from './production/store.mjs';
import { frameSchema,actorAtlasSchema } from './frames/store.mjs';
import { creativeReviewSchema } from './creative-review.mjs';
import { roomForMission } from './workspace/conversation.mjs';
import { createProjectDecisions, projectDecisionSchema, decisionSourceSchema, decisionReviewSchema } from './project-decisions.mjs';
import { readStudioOverview } from './studio-overview.mjs';
import { gameCopies,gameCopySchema } from './review-rounds/game-copies.mjs';
import { playtestTrailers, trailerSchema } from './playtest-trailers/store.mjs';
import { methodSchema } from './review-rounds/methods.mjs';
import { rounds,roundSchema } from './review-rounds/store.mjs';
import { reviewPracticeSchema } from './crew-review/store.mjs';
import { leadBriefSchema } from './responsibilities/leads.mjs';
import { responsibilitySchema } from './responsibilities/store.mjs';
import { projectActivity, studioFloor } from './floor/store.mjs';
import { automaticToolSearchSchema, createToolSearchStore, toolSearchSchema } from './tool-search.mjs';
import { createStoryboardStore, storyboardSchema } from './storyboard-store.mjs';
import { createReleaseCoverStore, releaseCoverSchema } from './release-cover-store.mjs';
import { communitySchema, createCommunityStore, releaseRatingSchema } from './community-store.mjs';
import { createFeedbackFollowupStore, feedbackFollowupSchema, feedbackResultSchema } from './feedback-followup-store.mjs';
import { createCreatorStore, creatorSchema, ensureCreatorProfile } from './creator-store.mjs';
import { parseReleaseDetails, releaseDetailsSchema, releasePlatforms, withReleaseDetails } from './release-details.mjs';
import { currentRelease, releaseDownloadSchema, releaseRestoreSchema, releaseTarget, releaseTargetSchema } from './release-targets.mjs';
import { listAndroidStartupChecks } from './android-startup.mjs';
import { hasRevisionPackage, isPrivateIOSPackage } from './revision-package.mjs';
import {reviewLookup} from './review-copy/lookup.mjs';
import { completedCheckIn, createReleaseGuide } from './release-guide.mjs';
import { mappedAndroidRevision } from './godot-android-receipt.mjs';
import { leadReviewSchema } from './lead-review.mjs';
import { automaticCouncilSchema, reviewCouncilSchema } from './review-council.mjs';
import { confirmedReplyServiceSql, specialistConversationSchema, specialistGuideSchema, specialistModelSchema } from './specialist-conversations.mjs';
import { createWorkbenchStore, feedbackDetailSchema, findingLimits, workbenchBrowserSchema, workbenchDesktopSchema, workbenchSchema } from './workbench-store.mjs';
import { createEditorTestStore } from './editor-test-store.mjs';
import { listDesktopStartupChecks } from './desktop-startup.mjs';
import { editorTestReference } from './editor-tests.mjs';
import { cameraSequenceSchema, citySchema, createLibraryStore, earthCameraSchema, environmentSchema, geographicEnvironmentSchema, gameplayFootageSchema, geniePlaythroughSchema, libraryFlowSchema, libraryHandoffSchema, librarySchema, libraryShotSchema, nedoRuntimeSchema, nedoSchema, somaMotionSchema, terrainSchema } from './library-store.mjs';
import { canvasNoteSchema, canvasVersionSchema, createCanvasReader, createCanvasVersions, noteLimit } from './live-canvas.mjs';
import { createTeamRetests, teamRetestSchema } from './team-retest.mjs';
import { editablePrototype } from './prototype-edit.mjs';
import { createGodotBuildStore, godotJobSchema } from './godot-jobs.mjs';
import { additionalLocalProviderSchema, createLocalJobStore, editorTestSchema, localJobSchema, localResultSchema } from './local-jobs.mjs';
import { createMarketingStore, marketingSchema, pressMediaSchema } from './marketing-store.mjs';
import { createLaunchPlanStore, launchPlanSchema, placementPressSchema, teaserPlacementSchema } from './launch-plan-store.mjs';
import { announcementCampaignSchema, createProjectAnnouncementStore, followingFilter, projectAnnouncementSchema } from './project-announcement-store.mjs';
import { createMissionStore, missionSchema } from './mission-store.mjs';
import { activeHold, createModerationStore, moderationSchema } from './moderation-store.mjs';
import { createSpotlightStore, spotlightSchema } from './spotlight-store.mjs';
import { createPlayableFilmStore, playableFilmSchema, playableOriginSchema } from './playable-film.mjs';
import { creatorChoiceSchema } from './creator-choice.mjs';
import { choiceResponseSchema, createChoiceResponses } from './choice-responses.mjs';
import { filmOutcomeSchema } from './film-outcomes.mjs';
import { checkFilmTime, filmFeedbackSchema, filmPreview } from './film-feedback.mjs';
import { createPortableResultStore } from './portable-engine.mjs';
import { createNpcStore, npcPreviewSchema } from './npc-preview.mjs';
import { createSteamInstallStore, steamInstallSchema } from './steam-install-store.mjs';
import { steamReviewBook,steamReviewSchema } from './steam-review/store.mjs';
import { comparisonSchema, createComparisonStore } from './revision-comparison.mjs';
import { firstPlaySchema } from './first-play.mjs';
import { createReturnFeedback, returnFeedbackSchema } from './return-feedback.mjs';
import { createGuestReview, guestReviewSchema } from './guest-review.mjs';
import { invitationResponseSchema } from './invitation-responses.mjs';
import { createRehearsalSaves, rehearsalSaveSchema } from './rehearsal-saves.mjs';
import { createCrewComparisons, crewComparisonSchema } from './crew-comparison.mjs';
import { characterDesigns, characterDesignSchema } from './cast/designs.mjs';
import { invitationSchema } from './launch-invitation.mjs';
import { crewDirectionSchema, crewTestSchema } from './crew-tests.mjs';
import { createScreeningStore, firstScreeningSchema } from './first-screening.mjs';
import { impressionSchema } from './first-impressions.mjs';
import { retestSchema } from './impression-retests.mjs';
import { createTeaserKits, teaserKitSchema } from './teaser-kits.mjs';
import { createTeaserResponses, teaserResponseSchema } from './teaser-responses.mjs';
import { impressionEditSchema } from './impression-edits.mjs';
import { comparisonDirectionSchema, experimentContributionSchema, experimentEditSchema, releaseExperiment, releaseExperimentSchema, reviewDirections } from './release-experiment.mjs';
import { choice, required, StudioError } from './studio-fields.mjs';

export { StudioError } from './studio-fields.mjs';

export const mediaTypes = { game: 'Game', film: 'Film', content: 'Other content' };
export const destinations = { browser: 'Play in browser', watch: 'Watch', store: 'View storefront', download: 'Download', external: 'Visit release' };

function destinationUrl(value) {
  try {
    const url = new URL(required(value, 'Destination URL', 2048));
    const local = url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
    if ((!local && url.protocol !== 'https:') || url.username || url.password) throw new Error();
    return url.href;
  } catch {
    throw new StudioError('Use an HTTPS destination or a local HTTP preview URL without credentials.');
  }
}

const schema = `
  CREATE TABLE project (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    media TEXT NOT NULL CHECK (media IN ('game', 'film', 'content')),
    creator TEXT NOT NULL,
    description TEXT NOT NULL,
    created_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE revision (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    label TEXT NOT NULL,
    destination TEXT NOT NULL CHECK (destination IN ('browser', 'watch', 'store', 'download', 'external')),
    url TEXT NOT NULL,
    notes TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE (project_id, label),
    UNIQUE (project_id, id)
  ) STRICT;
  CREATE TABLE review (
    revision_id TEXT PRIMARY KEY REFERENCES revision(id),
    decision TEXT NOT NULL CHECK (decision IN ('accepted', 'changes')),
    reviewer TEXT NOT NULL,
    evidence TEXT NOT NULL,
    created_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE release (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    revision_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    withdrawn_at TEXT,
    FOREIGN KEY (project_id, revision_id) REFERENCES revision(project_id, id),
    UNIQUE (project_id, id)
  ) STRICT;
  CREATE TABLE listing (
    project_id TEXT PRIMARY KEY,
    release_id TEXT NOT NULL,
    FOREIGN KEY (project_id, release_id) REFERENCES release(project_id, id)
  ) STRICT;
  CREATE TABLE feedback (
    id TEXT PRIMARY KEY,
    release_id TEXT NOT NULL REFERENCES release(id),
    note TEXT NOT NULL,
    created_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX release_project ON release(project_id);
  CREATE INDEX feedback_release ON feedback(release_id);
  PRAGMA user_version = 1;
`;

const readRelease = `
  SELECT r.id, r.project_id, r.revision_id, r.created_at, p.title, p.creator, cp.id AS creator_id, p.media,
    p.description, v.label AS revision, v.destination, v.url, v.release_details, cover.alt_text AS coverAlt,
    ${currentRelease} AS current,
    EXISTS(SELECT 1 FROM revision_web_build b WHERE b.revision_id = v.id) AS hasWebBuild,
    v.web_download AS hasWebDownload,
    (SELECT json_extract(b.build, '$.provenance.offlineHtml') FROM revision_web_build b WHERE b.revision_id = v.id) AS offlineHtml,
    EXISTS(SELECT 1 FROM revision_preview b WHERE b.revision_id = v.id AND b.hosted = 1) AS hasHostedVideo,
    (json_extract(v.build_evidence, '$.hostedPackage') = 1) AS hasHostedPackage,
    CASE WHEN json_extract(v.build_evidence, '$.kind') = 'apple-distribution'
      THEN json_extract(v.build_evidence, '$.channel') END AS ios_channel,
    (SELECT c.checked_at FROM release_apple_check c WHERE c.release_id = r.id) AS ios_checked_at,
    (SELECT c.checked_at FROM release_play_check c WHERE c.release_id = r.id) AS play_checked_at,
    (SELECT json_extract(c.track, '$.language') FROM revision_caption c WHERE c.revision_id = v.id) AS caption_language
  FROM release r
  JOIN listing l ON l.project_id = r.project_id
  JOIN project p ON p.id = r.project_id
  JOIN creator_profile cp ON cp.name = p.creator
  JOIN revision v ON v.id = r.revision_id
  LEFT JOIN revision_cover cover ON cover.revision_id = v.id
`;
const catalogReleases = `${readRelease} WHERE r.id = l.release_id AND r.withdrawn_at IS NULL AND ${activeHold('v.id')} IS NULL`;
const currentActivityWeek = "date('now', '-6 days')";

const buildEvidenceSchema = `
  ALTER TABLE revision ADD COLUMN build_evidence TEXT CHECK (json_valid(build_evidence) OR build_evidence IS NULL);
  PRAGMA user_version = 3;
`;

const applePublicationSchema = `
  CREATE TABLE release_apple_check (
    release_id TEXT PRIMARY KEY REFERENCES release(id),
    checked_at TEXT NOT NULL,
    distribution_id TEXT NOT NULL,
    distribution_state TEXT NOT NULL
  ) STRICT;
  PRAGMA user_version = 32;
`;

const playPublicationSchema = `
  CREATE TABLE release_play_check (
    release_id TEXT PRIMARY KEY REFERENCES release(id),
    checked_at TEXT NOT NULL,
    track TEXT NOT NULL CHECK (track = 'production'),
    version_code INTEGER NOT NULL CHECK (version_code > 0),
    upload_sha256 TEXT NOT NULL CHECK (length(upload_sha256) = 64)
  ) STRICT;
  PRAGMA user_version = 34;
`;

const playTestingSchema = `
  CREATE TABLE revision_play_test (
    revision_id TEXT NOT NULL REFERENCES revision(id),
    track TEXT NOT NULL,
    checked_at TEXT NOT NULL,
    version_code INTEGER NOT NULL CHECK (version_code > 0),
    upload_sha256 TEXT NOT NULL CHECK (length(upload_sha256) = 64),
    opt_in_url TEXT,
    PRIMARY KEY (revision_id, track)
  ) STRICT;
  PRAGMA user_version = 63;
`;

function checkedDestination(url, evidence) {
  if (evidence?.kind === 'apple-distribution') return iosDestination(url, evidence.channel, evidence.appId);
  if (evidence?.kind === 'android-bundle') {
    if (isGooglePlayOptInUrl(url)) throw new StudioError('Save Google Play opt-in links in the private testing panel.');
    if (evidence.googlePlay) return googlePlayDestination(url, evidence.applicationId);
  }
  return destinationUrl(url);
}

const canvasSchema = `
  CREATE TABLE project_brief (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX project_brief_timeline ON project_brief(project_id, created_at);
  ALTER TABLE mission ADD COLUMN brief_id TEXT REFERENCES project_brief(id);
  PRAGMA user_version = 4;
`;

const reviewMediaSchema = `
  CREATE TABLE revision_preview (
    revision_id TEXT PRIMARY KEY REFERENCES revision(id),
    id TEXT NOT NULL UNIQUE,
    type TEXT NOT NULL CHECK (type IN ('video/mp4', 'video/webm')),
    size INTEGER NOT NULL CHECK (size > 0),
    sha256 TEXT NOT NULL
  ) STRICT;
  PRAGMA user_version = 5;
`;

const webBuildSchema = `
  CREATE TABLE revision_web_build (
    revision_id TEXT PRIMARY KEY REFERENCES revision(id),
    build TEXT NOT NULL CHECK (json_valid(build))
  ) STRICT;
  PRAGMA user_version = 7;
`;

const webDownloadSchema = `
  ALTER TABLE revision ADD COLUMN web_download INTEGER NOT NULL DEFAULT 0 CHECK (web_download IN (0, 1));
  PRAGMA user_version = 37;
`;

const listingDraftSchema = `
  CREATE TABLE listing_draft (
    revision_id TEXT PRIMARY KEY REFERENCES revision(id),
    id TEXT NOT NULL,
    targets TEXT NOT NULL CHECK (json_valid(targets)),
    review_key TEXT NOT NULL,
    updated_at TEXT NOT NULL
  ) STRICT;
  PRAGMA user_version = 61;
`;

export const feedbackKinds = { general: 'General note', friction: 'Problem or friction', positive: 'What worked well', suggestion: 'Suggestion' };
export const feedbackLimits = { note: 1600, steps: 800, expected: findingLimits.expected };

function optionalFeedback(value, label, max) {
  return value === undefined || (typeof value === 'string' && !value.trim()) ? '' : required(value, label, max);
}

export const briefLimit = 1800;
const conversationPageSize = 30;
const briefId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const now = () => new Date().toISOString();

import {lookSchema,lookAssignmentSchema,projectLooks} from './look/store.mjs';
import {workspaceSchema,projectWorkflows} from './workspace/store.mjs';

import {workSchema,workflowOutputs} from './workspace/output-store.mjs';

import {critiqueSchema} from './workspace/critique-store.mjs';

import {playthroughSchema,playthroughMovies} from './systems/reel-movie.mjs';
import {reelSchema as systemReelSchema,systemReels} from './systems/reel-store.mjs';
import {systemSchema,projectSystems} from './systems/store.mjs';
import {celSchema,projectCels} from './cels/store.mjs';
import {planeSchema,projectPlanes} from './multiplane/store.mjs';
import {drawingNoteSchema,projectDrawingNotes} from './workspace/drawing-notes.mjs';
import {ruleSchema} from './rule-lab/store.mjs';
import {ruleGameSchema} from './rule-lab/game-store.mjs';
import {playReviewSchema} from './rule-lab/review-store.mjs';
import {exposureSchema} from './exposure/store.mjs';
import {gameSchema as planeGameSchema} from './multiplane/game-store.mjs';

import {movieSchema as celMovieSchema,celMovies} from './cels/movie-store.mjs';

import {lineupSchema,responseSchema} from './workspace/lineup-store.mjs';
import {castRehearsals} from './workspace/rehearsal.mjs';
import {producerSchema,producerDesk} from './workspace/producer-store.mjs';
import {figureSchema,actorCreditSchema,actorStudio} from './figure/store.mjs';
import {transferSchema} from './workspace/transfers.mjs';
import {rehearsalSchema} from './figure/inside-rehearsal.mjs';
import {stageBoardSchema} from './figure/stage-board.mjs';
import {stageCrewSchema,stageDirection,migrateStageTeams,migrateVoiceTeam,migrateEffectsTeam,migrateScoutTeam} from './figure/stage-crew-store.mjs';
import {stageSchema,filmStage} from './figure/stage-store.mjs';
import {actorFilmSchema,actorShots} from './figure/shot-store.mjs';
import {highlightSchema,highlights} from './encounter/clip-store.mjs';
import {replaySchema,playtestReplays} from './encounter/replay-store.mjs';
import {encounterSchema,encounterStudio} from './encounter/store.mjs';
import {landscapeMovieSchema,landscapeMovies} from './landscape/movie-store.mjs';
import {readingSchema} from './worlds/reading.mjs';
import {clipSourceSchema} from './assembly/clip-source.mjs';
import {createWorlds,worldSchema} from './worlds/store.mjs';
import {landscapeSchema,landscapeBuildSchema,landscapeOpeningSchema,landscapeRaceSchema,landscapeStudio} from './landscape/store.mjs';
import {visitSchema,characterVisits} from './figure/visit-store.mjs';
import {runRehearsals} from './levels/team-play-store.mjs';
import {playerSets,playerSchema} from './levels/player-store.mjs';
import {crewWorkSchema} from './workspace/crew-work.mjs';
import {staffingSchema,crewOptionSchema} from './workspace/staff-store.mjs';
import {studyComparisonSchema} from './workspace/study-comparisons.mjs';
import {studyEditSchema} from './workspace/study-edits.mjs';
import {studyChoiceSchema} from './workspace/study-choice.mjs';
import {fieldCheckSchema} from './workspace/field-checks.mjs';
import {workPatternSchema} from './workspace/work-patterns.mjs';
import {directionSchema} from './workspace/lineup-store.mjs';
import {handoffReviewSchema} from './workspace/transfer-review.mjs';
import {motionShots,motionShotSchema} from './exposure/shot-store.mjs';
import {lightTakes,lightSchema} from './light-table/store.mjs';
import {designSheets,designSchema} from './sheets/store.mjs';
import {levelSchema,levelStudio} from './levels/store.mjs';
import {partySchema,partySetupSchema,questParties} from './quest/party-store.mjs';
import {scenerySchema} from './levels/scenery-store.mjs';
import {framingSchema} from './bloodshot/take-store.mjs';
import {homeArtSchema,projectArt} from './floor/art-store.mjs';
import {titleMoviesSchema,titleMovies} from './titles/movies.mjs';
import {titlesSchema,openingTitles} from './titles/store.mjs';
import {detailSchema,detailWindowSchema} from './bloodshot/detail-store.mjs';
import {knowledgeSchema} from './manuscript/knowledge-store.mjs';
import {inheritSceneLinks,sceneGameSchema} from './film-pack/transfers.mjs';
import {sceneSetSchema,sceneSets} from './film-pack/store.mjs';
import {workflowRetrySchema} from './workspace/retries.mjs';
import {assetRegister,registerSchema} from './register/store.mjs';
import {previewSchema,storyPreviews} from './worlds/previews.mjs';
import {takeSchema,takeFinishSchema,takeStore} from './register/takes.mjs';
import {shotDecisionSchema} from './register/directions.mjs';
import {checkSchema,createNoteChecks} from './review-copy/checks.mjs';
import {connectedPlaceSchema,locationBook} from './rooms/location-store.mjs';
import {pinReviewSchema,pinReviewStore} from './review-copy/pinned.mjs';
import {locationFilmSchema,locationFilmStore} from './rooms/location-film.mjs';
import {routeSchema as locationRouteSchema,routeBook} from './rooms/location-routes.mjs';
import {matchSchema,matchStore,viewSchema} from './register/matches.mjs';
export const studioSchemaVersion = 284;

export function openStudio(filename, { spotlightClock = Date.now, stateDirectory } = {}) {
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA busy_timeout = 3000');

  function write(operation) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = operation();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  try {
    write(() => {
      const { user_version: version } = db.prepare('PRAGMA user_version').get();
      if (version > studioSchemaVersion) throw new Error(`Unsupported Studio database version ${version}.`);
      if (version === 0) db.exec(schema);
      if (version <= 1) db.exec(missionSchema);
      if (version <= 2) db.exec(buildEvidenceSchema);
      if (version <= 3) db.exec(canvasSchema);
      if (version <= 4) db.exec(reviewMediaSchema);
      if (version <= 5) db.exec(marketingSchema);
      if (version <= 6) db.exec(webBuildSchema);
      if (version <= 7) db.exec(godotJobSchema);
      if (version <= 8) db.exec(localJobSchema);
      if (version <= 9) db.exec(localResultSchema);
      if (version <= 10) db.exec(editorTestSchema);
      if (version <= 11) db.exec(librarySchema);
      if (version <= 12) db.exec(additionalLocalProviderSchema + contentSchema);
      if (version <= 13) db.exec(leadReviewSchema);
      if (version <= 14) db.exec(specialistConversationSchema);
      if (version <= 15) db.exec(reviewCouncilSchema);
      if (version <= 16) db.exec(workbenchSchema);
      if (version <= 17) db.exec(libraryShotSchema);
      if (version <= 18) db.exec('ALTER TABLE library_shot RENAME TO library_render;' + narrationSchema);
      if (version <= 19) db.exec(libraryHandoffSchema);
      if (version <= 20) db.exec(captionDeliverySchema);
      if (version <= 21) db.exec(pressMediaSchema);
      if (version <= 22) db.exec(audienceSchema);
      if (version <= 23) db.exec(communitySchema);
      if (version <= 24) db.exec(moderationSchema);
      if (version <= 25) db.exec(spotlightSchema);
      if (version <= 26) db.exec(playableFilmSchema);
      if (version <= 27) db.exec(npcPreviewSchema);
      if (version <= 28) db.exec(audioCueSchema);
      if (version <= 29) db.exec(libraryFlowSchema);
      if (version <= 30) db.exec(workbenchBrowserSchema);
      if (version <= 31) db.exec(applePublicationSchema);
      if (version <= 32) db.exec(steamInstallSchema);
      if (version <= 33) db.exec(playPublicationSchema);
      if (version <= 34) db.exec(comparisonSchema);
      if (version <= 35) db.exec(gameplayFootageSchema);
      if (version <= 36) db.exec(webDownloadSchema);
      if (version <= 37) db.exec(feedbackDetailSchema);
      if (version <= 38) {
        db.exec(creatorSchema);
        for (const { creator } of db.prepare('SELECT DISTINCT creator FROM project').all()) ensureCreatorProfile(db, creator);
      }
      if (version <= 39) db.exec(releaseDetailsSchema);
      if (version <= 40) db.exec(specialistGuideSchema);
      if (version <= 41) db.exec(workbenchDesktopSchema);
      if (version <= 42) db.exec(releaseDownloadSchema);
      if (version <= 43) db.exec(releaseTargetSchema);
      if (version <= 44) db.exec(destinationActivitySchema);
      if (version <= 45) db.exec(releaseRestoreSchema);
      if (version <= 46) db.exec(launchPlanSchema);
      if (version <= 47) db.exec(projectAnnouncementSchema);
      if (version <= 48) db.exec(feedbackFollowupSchema);
      if (version <= 49) db.exec(releaseRatingSchema);
      if (version <= 50) db.exec(artDirectionSchema);
      if (version <= 51) db.exec(artReplacementSchema);
      if (version <= 52) db.exec(releaseCoverSchema);
      if (version <= 53) db.exec(gameDesignSchema);
      if (version <= 54) db.exec(storyboardSchema);
      if (version <= 55) db.exec(automaticCouncilSchema);
      if (version <= 56) db.exec(specialistModelSchema);
      if (version <= 57) db.exec(toolSearchSchema);
      if (version <= 58) db.exec(automaticToolSearchSchema);
      if (version <= 59) db.exec(projectDecisionSchema);
      if (version <= 60) db.exec(listingDraftSchema);
      if (version <= 61) db.exec(announcementCampaignSchema);
      if (version <= 62) db.exec(playTestingSchema);
      if (version <= 63) db.exec(placementPressSchema);
      if (version <= 64) db.exec(experienceActivitySchema);
      if (version <= 65) db.exec(steamCampaignSchema);
      if (version <= 66) db.exec(earthCameraSchema);
      if (version <= 67) db.exec(geniePlaythroughSchema);
      if (version <= 68) db.exec(somaMotionSchema);
      if (version <= 69) db.exec(terrainSchema);
      if (version <= 70) db.exec(citySchema);
      if (version <= 71) db.exec(nedoSchema);
      if (version <= 72) db.exec(environmentSchema);
      if (version <= 73) db.exec(geographicEnvironmentSchema);
      if (version <= 74) db.exec(nedoRuntimeSchema);
      if (version <= 75) db.exec(canvasNoteSchema);
      if (version <= 76) db.exec(canvasVersionSchema);
      if (version <= 77) db.exec(cameraSequenceSchema);
      if (version <= 78) db.exec(filmOutcomeSchema);
      if (version <= 79) db.exec(filmFeedbackSchema);
      if (version <= 80) db.exec(feedbackResultSchema);
      if (version <= 81) db.exec(teamRetestSchema);
      if (version <= 82) db.exec(releaseExperimentSchema);
      if (version <= 83) db.exec(experimentEditSchema);
      if (version <= 84) db.exec(experimentContributionSchema);
      if (version <= 85) db.exec(comparisonDirectionSchema);
      if (version <= 86) db.exec(`
        CREATE TABLE IF NOT EXISTS studio_idea (
          project_id TEXT PRIMARY KEY REFERENCES project(id),
          brief_id TEXT NOT NULL UNIQUE REFERENCES project_brief(id),
          intro_id TEXT NOT NULL UNIQUE,
          plan_id TEXT NOT NULL UNIQUE,
          direction TEXT CHECK (direction IN ('game', 'film', 'interactive', 'content')),
          intro_mission TEXT REFERENCES mission(id),
          plan_mission TEXT REFERENCES mission(id)
        ) STRICT;
        PRAGMA user_version = 87;
      `);
      if (version <= 87) db.exec(playableOriginSchema);
      if (version <= 88) db.exec(firstPlaySchema);
      if (version <= 89) db.exec(firstScreeningSchema);
      if (version <= 90) db.exec(impressionSchema);
      if (version <= 91) db.exec(retestSchema);
      if (version <= 92) db.exec(impressionEditSchema);
      if (version <= 93) db.exec(teaserResponseSchema);
      if (version <= 94) db.exec(teaserKitSchema);
      if (version <= 95) db.exec(creatorChoiceSchema);
      if (version <= 96) db.exec(choiceResponseSchema);
      if (version <= 97) db.exec(teaserPlacementSchema);
      if (version <= 98) db.exec(pairedIdeaSchema);
      if (version <= 99) db.exec(returnFeedbackSchema);
      if (version <= 100) db.exec(guestReviewSchema);
      if (version <= 101) db.exec(crewTestSchema);
      if (version <= 102) db.exec(crewDirectionSchema);
      if (version <= 103) db.exec(invitationSchema);
      if (version <= 104) db.exec(invitationResponseSchema);
      if (version <= 105) db.exec(rehearsalSaveSchema);
      if (version <= 106) db.exec(crewComparisonSchema);
      if (version <= 107) db.exec(characterDesignSchema);
      if (version <= 108) db.exec(decisionSourceSchema);
      if (version <= 109) db.exec(rehearsalLibrarySchema);
      if (version <= 110) db.exec(storyBibleSchema);
      if (version <= 111) db.exec(storyEditSchema);
      if (version <= 112) db.exec(moveSchema);
      if (version <= 113) db.exec(cameraDiscussionSchema);
      if (version <= 114) db.exec(referenceSchema);
      if (version <= 115) db.exec(recordingEditSchema);
      if (version <= 116) db.exec(creativeReviewSchema + frameSchema);
      if (version <= 117) db.exec(productionSchema);
      if (version <= 118) db.exec(harborSchema);
      if (version <= 119) db.exec(beatSchema);
      if (version <= 120) db.exec(beatFilmSchema);
      if (version <= 121) db.exec(auditionSchema);
      if (version <= 122) db.exec(shotReviewSchema);
      if (version <= 123) db.exec(motionSchema);
      if (version <= 124) db.exec(responsibilitySchema);
      if (version <= 125) db.exec(leadBriefSchema);
      if (version <= 126) db.exec(reviewPracticeSchema);
      if (version <= 127) db.exec(roundSchema);
      if (version <= 128) db.exec(gameCopySchema);
      if (version <= 129) db.exec(methodSchema);
      if (version <= 130) db.exec(trailerSchema);
      if (version <= 131) db.exec(streetSchema);
      if (version <= 132) db.exec(streetKitSchema);
      if (version <= 133) db.exec(streetFilmSchema);
      if (version <= 134) db.exec(scoutSchema);
      if (version <= 135) db.exec(scoutFilmSchema);
      if (version <= 136) db.exec(splatSchema);
      if (version <= 137) db.exec(splatFilmSchema);
      if (version <= 138) db.exec(photoSchema);
      if (version <= 139) db.exec(placeSchema);
      if (version <= 140) db.exec(layoutSchema);
      if (version <= 141) db.exec(changeSchema);
      if (version <= 142) db.exec(reconstructionSchema);
      if (version <= 143) db.exec(markSchema);
      if (version <= 144) db.exec(blockSchema);
      if (version <= 145) db.exec(steamReviewSchema);
      // Older layout readers would silently drop the second photo source.
      if (version <= 146) db.exec('PRAGMA user_version = 147;');
      if (version <= 147) db.exec(movieSchema);
      if (version <= 148) db.exec(angleSchema);
      if (version <= 149) db.exec(spanSchema);
      // Width-only readers cannot reopen the new placement comparison records.
      if (version <= 150) db.exec('PRAGMA user_version = 151;');
      if (version <= 151) db.exec(viewCheckSchema);
      if (version <= 152) db.exec(frameNoteSchema);
      if (version <= 153) db.exec(coverTrialSchema);
      if (version <= 154) db.exec(stillSchema);
      if (version <= 155) db.exec(feedbackSchema);
      // Older feedback readers would lose the origin of a locally written review.
      if (version <= 156) db.exec('PRAGMA user_version = 157;');
      if (version <= 157) db.exec(decisionReviewSchema);
      if (version <= 158) db.exec(manuscriptSchema);
      if (version <= 159) db.exec(directionNoteSchema);
      if (version <= 160) db.exec(locationSchema);
      if (version <= 161) db.exec(chapterFilmSchema);
      if (version <= 162) db.exec(reelSchema);
      if (version <= 163) db.exec(reelCameraSchema);
      if (version <= 164) db.exec(continuationSchema);
      if (version <= 165) db.exec(routeFilmSchema);
      if (version <= 166) db.exec(firstReaderSchema);
      if (version <= 167) db.exec(readingChangeSchema);
      if (version <= 168) db.exec(guestSchema);
      if (version <= 169) db.exec(shortBoardSchema+shortReelSchema);
      if (version <= 170) db.exec(`
        CREATE TABLE IF NOT EXISTS idea_decisions (
          brief_id TEXT PRIMARY KEY REFERENCES project_brief(id),
          decisions TEXT NOT NULL CHECK(json_valid(decisions) AND json_array_length(decisions) = 3)
        ) STRICT;
        PRAGMA user_version = 171;
      `);
      if (version <= 171) db.exec(lookSchema);
      if (version <= 172) db.exec(workspaceSchema);
      if (version <= 173) db.exec(workSchema);
      if (version <= 174) db.exec(critiqueSchema);
      if (version <= 175) db.exec(celSchema);
      if (version <= 176) db.exec(celMovieSchema);
      if (version <= 179) db.exec(systemSchema);
      if (version <= 180) db.exec(systemReelSchema);
      if (version <= 181) db.exec(playthroughSchema);
      if (version <= 182) db.exec(lineupSchema);
      if (version <= 183) db.exec(producerSchema);
      if (version <= 184) db.exec(figureSchema);
      if (version <= 185) db.exec(actorCreditSchema);
      if (version <= 186) db.exec(actorFilmSchema);
      if (version <= 187) db.exec(encounterSchema);
      if (version <= 188) db.exec(actorAtlasSchema);
      if (version <= 189) db.exec(replaySchema);
      if (version <= 190) db.exec(highlightSchema);
      if (version <= 191) db.exec(stageSchema);
      if (version <= 192) db.exec(stageCrewSchema);
      if (version <= 193) db.exec(transferSchema);
      if (version <= 194) db.exec(levelSchema);
      if (version <= 195) migrateStageTeams(db);
      if (version <= 196) db.exec(scenerySchema);
      if (version <= 197) migrateVoiceTeam(db);
      if (version <= 198) db.exec(partySchema);
      if (version <= 199) db.exec(partySetupSchema);
      if (version <= 200) migrateEffectsTeam(db);
      if (version <= 201) db.exec(visitSchema);
      if (version <= 202) db.exec(landscapeSchema);
      if (version <= 203) db.exec(landscapeBuildSchema);
      if (version <= 204) db.exec(landscapeMovieSchema);
      if (version <= 205) db.exec(lookAssignmentSchema);
      if (version <= 206) migrateScoutTeam(db);
      if (version <= 207) db.exec(playerSchema);
      if (version <= 208) db.exec(lightSchema);
      if (version <= 209) db.exec(staffingSchema);
      if (version <= 210) db.exec(crewWorkSchema);
      if (version <= 211) db.exec(designSchema);
      // Older readers reject pose keys in figure_take.settings. Keep
      // existing takes byte-identical and keep older writers out.
      if (version <= 212) db.exec('PRAGMA user_version=213;');
      // A transfer can now reference several upstream missions in outputs.
      // Older workers must not mistake every field for the first source.
      if (version <= 213) db.exec('PRAGMA user_version=214;');
      if (version <= 214) db.exec(planeSchema);
      if (version <= 215) db.exec(planeGameSchema);
      if (version <= 216) db.exec(drawingNoteSchema);
      // Camera layers may now reference an exact, pinned Library image.
      if (version <= 217) db.exec('PRAGMA user_version=218;');
      if (version <= 218) db.exec(ruleSchema);
      if (version <= 219) db.exec(ruleGameSchema);
      if (version <= 220) db.exec(playReviewSchema);
      if (version <= 221) db.exec(exposureSchema);
      if (version <= 222) db.exec(crewOptionSchema);
      if (version <= 223) db.exec(studyComparisonSchema);
      if (version <= 224) db.exec(studyEditSchema);
      if (version <= 225) db.exec(studyChoiceSchema);
      if (version <= 226) db.exec(fieldCheckSchema);
      if (version <= 227) db.exec(workPatternSchema);
      if (version <= 228) db.exec(directionSchema);
      if (version <= 229) db.exec(handoffReviewSchema);
      if (version <= 230) db.exec(motionShotSchema);
      if (version <= 231) db.exec(responseSchema);
      if (version <= 232) db.exec(draftComparisonSchema);
      if (version <= 233) db.exec(directorCueSchema);
      if (version <= 234) db.exec(continuitySchema);
      if (version <= 235) db.exec(outlineSchema);
      if (version <= 236) db.exec(choiceFilmSchema);
      if (version <= 237) db.exec(linkedReviewSchema);
      if (version <= 238) db.exec(screenplaySchema);
      if (version <= 239) db.exec(screenplayShotsSchema);
      if (version <= 240) db.exec(screenplayPlaySchema);
      if (version <= 241) db.exec(stageBoardSchema);
      if (version <= 242) db.exec(rehearsalSchema);
      if (version <= 243) db.exec(workingTitleSchema);
      if (version <= 244) db.exec(sequenceSchema);
      if (version <= 245) db.exec(joinSchema);
      if (version <= 246) db.exec(editRehearsalSchema);
      if (version <= 247) db.exec(writingDirectionSchema);
      if (version <= 248) db.exec(productionAudienceSchema);
      if (version <= 249) db.exec(pitchSchema);
      if (version <= 250) db.exec(pieceWorkSchema);
      if (version <= 251) db.exec(productionCastSchema);
      if (version <= 252) db.exec(voiceExcerptSchema);
      if (version <= 253) db.exec(outlineReadingSchema);
      if (version <= 254) db.exec(bookEditionSchema);
      if (version <= 255) db.exec(sceneSetSchema);
      if (version <= 256) db.exec(sceneGameSchema);
      if (version <= 257) db.exec(knowledgeSchema);
      if (version <= 258) db.exec(detailSchema);
      if (version <= 259) db.exec(detailWindowSchema);
      if (version <= 260) db.exec(framingSchema);
      if (version <= 261) db.exec(homeArtSchema);
      if (version <= 262) db.exec(titlesSchema);
      if (version <= 263) db.exec(titleMoviesSchema);
      if (version <= 264) db.exec(workflowRetrySchema);
      if (version <= 265) db.exec(registerSchema);
      if (version <= 266) db.exec(takeSchema);
      if (version <= 267) db.exec(matchSchema);
      if (version <= 268) db.exec(shotDecisionSchema);
      if (version <= 269) db.exec(checkSchema);
      if (version <= 270) db.exec(connectedPlaceSchema);
      if (version <= 271) db.exec(locationRouteSchema);
      if (version <= 272) db.exec(locationFilmSchema);
      if (version <= 273) db.exec(pinReviewSchema);
      if (version <= 274) db.exec(takeFinishSchema);
      if (version <= 275) db.exec(landscapeOpeningSchema);
      if (version <= 277) db.exec(viewSchema);
      if (version <= 278) upgradePieceWork(db);
      if (version <= 279) db.exec(landscapeRaceSchema);
      if (version <= 280) db.exec(worldSchema);
      if (version <= 281) db.exec(readingSchema);
      if (version <= 282) db.exec(previewSchema);
      if (version <= 283) db.exec(clipSourceSchema);
    });
  } catch (error) {
    db.close();
    throw error;
  }

  function project(id) {
    const value = db.prepare('SELECT * FROM project WHERE id = ?').get(id);
    if (!value) throw new StudioError('Project not found.', 404);
    return value;
  }

  function studioIdea(projectId, view) {
    return readIdea(db, projectId, view);
  }

  function connectIdea(projectId, briefId, direction = null) {
    db.prepare('INSERT INTO studio_idea (project_id, brief_id, intro_id, plan_id, direction) VALUES (?, ?, ?, ?, ?)')
      .run(projectId, briefId, randomUUID(), randomUUID(), direction);
  }

  function release(id) {
    const entry = db.prepare(`${readRelease} WHERE r.id = ? AND r.withdrawn_at IS NULL
      AND ${activeHold('v.id')} IS NULL`).get(id);
    if (!entry) throw new StudioError('This release is unavailable.', 404);
    return withReleaseDetails(entry);
  }

  function releaseTargets(id) {
    return db.prepare(`SELECT r.id, v.label AS revision, v.destination, v.url, v.build_evidence,
      (SELECT checked_at FROM release_apple_check WHERE release_id = r.id) AS apple_checked_at,
      (SELECT checked_at FROM release_play_check WHERE release_id = r.id) AS play_checked_at
      FROM release_target d JOIN release r ON r.id = d.target_release_id JOIN revision v ON v.id = r.revision_id
      WHERE d.release_id = ? AND r.withdrawn_at IS NULL AND ${activeHold('v.id')} IS NULL`).all(id)
      .flatMap(({ id: targetId, revision: label, build_evidence, destination, url, apple_checked_at, play_checked_at }) => {
        const target = releaseTarget({ evidence: JSON.parse(build_evidence), destination, url });
        return target ? [{ id: targetId, revision: label, ...target,
          checkedAt: apple_checked_at ?? play_checked_at }] : [];
      })
      .sort((a, b) => a.label.localeCompare(b.label));
  }

  function releaseParent(id) {
    const parent = db.prepare(`SELECT r.id FROM release_target d JOIN release r ON r.id = d.release_id
      WHERE d.target_release_id = ? AND r.withdrawn_at IS NULL AND ${activeHold('r.revision_id')} IS NULL`).get(id);
    return parent?.id ?? null;
  }

  function revision(projectId, revisionId) {
    const value = db.prepare('SELECT * FROM revision WHERE project_id = ? AND id = ?').get(projectId, revisionId);
    if (!value) throw new StudioError('Revision not found in this project.', 404);
    return value;
  }

  function webBuild(revisionId) {
    const row = db.prepare('SELECT build FROM revision_web_build WHERE revision_id = ?').get(revisionId);
    return row ? JSON.parse(row.build) : null;
  }

  function captions(revisionId) {
    const entry = db.prepare('SELECT track FROM revision_caption WHERE revision_id = ?').get(revisionId);
    return entry ? JSON.parse(entry.track) : null;
  }

  function hostedVideo(revisionId) {
    return db.prepare('SELECT id, type, size, sha256 FROM revision_preview WHERE revision_id = ? AND hosted = 1').get(revisionId);
  }

  function filmScreeningStatus(projectId, revisionId, build) {
    const screening = build?.playableFilm?.screening;
    if (!screening) return null;
    const findingId = screening.baselineReport && db.prepare('SELECT finding_id FROM workbench_browser_finding WHERE report_id = ?')
      .get(screening.baselineReport)?.finding_id;
    return { version: screening.draftVersion, retest: Boolean(screening.baselineReport),
      ...(findingId && { findingId }),
      passed: browserQa.passedFilm(projectId, revisionId, webBuildFingerprint(build), screening.baselineReport) };
  }

  function publication(projectId, revisionId) {
    const saved = revision(projectId, revisionId);
    if (db.prepare(`SELECT ${activeHold('?')} AS id`).get(revisionId).id) {
      throw new StudioError('Restore this revision in Moderation before publishing.', 409);
    }
    if (db.prepare('SELECT decision FROM review WHERE revision_id = ?').get(revisionId)?.decision !== 'accepted') {
      throw new StudioError('Record acceptance of this revision before publishing.', 409);
    }
    const evidence = saved.build_evidence && JSON.parse(saved.build_evidence);
    const build = webBuild(revisionId);
    const screening = filmScreeningStatus(projectId, revisionId, build);
    if (screening && !screening.passed) {
      throw new StudioError(screening.retest ? 'Pass the original film retest on this revision before publishing.'
        : 'Complete a passing film screening on this revision before publishing.', 409);
    }
    if (isPrivateIOSPackage(evidence)) throw new StudioError('Add a separate App Store Connect revision for distribution.', 409);
    if (evidence?.kind === 'android-bundle' && saved.url) checkedDestination(saved.url, evidence);
    if (!saved.url && !build && !hostedVideo(revisionId) && !evidence?.hostedPackage) {
      throw new StudioError('Add a release destination before publishing.', 409);
    }
    return { url: saved.url, evidence, destination: saved.destination };
  }

  function publicationTargets(projectId, primaryId, primaryPublication, targetRevisionIds) {
    const primary = releaseTarget(primaryPublication);
    const selected = new Set(primary ? [primary.label] : []);
    return targetRevisionIds.map(revisionId => {
      if (revisionId === primaryId) throw new StudioError('The main revision already has its own release action.', 409);
      const value = publication(projectId, revisionId);
      const target = releaseTarget(value);
      if (!target) throw new StudioError('Choose an accepted hosted package or supported storefront revision.', 409);
      if (selected.has(target.label)) throw new StudioError('Choose one revision for each download target or storefront channel.', 409);
      selected.add(target.label);
      return { revisionId, ...value, target };
    });
  }

  function listingPreview(projectId, revisionId, targetRevisionIds) {
    const saved = revision(projectId, revisionId);
    const { title, creator, media, description } = project(projectId);
    const evidence = JSON.parse(saved.build_evidence);
    const current = db.prepare(`SELECT l.release_id, r.revision_id FROM listing l JOIN release r ON r.id = l.release_id
      WHERE l.project_id = ?`).get(projectId);
    const isCurrent = current?.revision_id === revisionId;
    const selected = targetRevisionIds ?? (isCurrent ? db.prepare(`
      SELECT child.revision_id FROM release_target d JOIN release child ON child.id = d.target_release_id
      WHERE d.release_id = ? AND child.withdrawn_at IS NULL AND ${activeHold('child.revision_id')} IS NULL
    `).all(current.release_id).map(row => row.revision_id) : []);
    const delivery = { url: saved.url, evidence, destination: saved.destination };
    const targets = publicationTargets(projectId, revisionId, delivery, selected).map(item => ({
      ...item.target, revisionId: item.revisionId, revision: revision(projectId, item.revisionId).label,
      coverKey: releaseCovers.get(item.revisionId)?.reviewKey
    })).sort((a, b) => a.label.localeCompare(b.label));
    const { webId, videoId, decision, held, offlineHtml } = db.prepare(`SELECT
      (SELECT json_extract(b.build, '$.id') FROM revision_web_build b WHERE b.revision_id = v.id) AS webId,
      (SELECT json_extract(b.build, '$.provenance.offlineHtml') FROM revision_web_build b WHERE b.revision_id = v.id) AS offlineHtml,
      (SELECT p.id FROM revision_preview p WHERE p.revision_id = v.id AND p.hosted = 1) AS videoId,
      (SELECT r.decision FROM review r WHERE r.revision_id = v.id) AS decision, ${activeHold('v.id')} IS NOT NULL AS held
      FROM revision v WHERE v.id = ?`).get(revisionId);
    const entry = {
      title, creator, media, description, revision: saved.label, destination: saved.destination, url: saved.url,
      releaseDetails: JSON.parse(saved.release_details), hasWebBuild: Boolean(webId),
      ...(offlineHtml && { offlineHtml: true }),
      hasWebDownload: Boolean(saved.web_download), hasHostedVideo: Boolean(videoId), hasHostedPackage: Boolean(evidence?.hostedPackage)
    };
    const expectedReleaseId = current?.release_id ?? '';
    const expectedRestoreId = lastRestoreId(projectId);
    const cover = releaseCovers.get(revisionId);
    const published = Boolean(cover?.published || db.prepare('SELECT 1 FROM release WHERE revision_id = ?').get(revisionId));
    const reviewKey = createHash('sha256').update(JSON.stringify([
      projectId, revisionId, entry, webId, videoId, evidence, targets, decision, held, expectedReleaseId, expectedRestoreId, cover?.reviewKey
    ])).digest('hex');
    const screening = webId && filmScreeningStatus(projectId, revisionId, webBuild(revisionId));
    const canPublish = !held && decision === 'accepted' && (!screening || screening.passed) &&
      !isPrivateIOSPackage(evidence) && (!cover || cover.ready) && Boolean(entry.url || webId || videoId || entry.hasHostedPackage);
    return { entry, target: releaseTarget(delivery), targets, canPublish, held, decision, isCurrent, published, cover, screening,
      expectedReleaseId, expectedRestoreId, reviewKey };
  }

  function listingDraft(projectId, revisionId) {
    revision(projectId, revisionId);
    const row = db.prepare('SELECT id, targets, review_key FROM listing_draft WHERE revision_id = ?').get(revisionId);
    return row && { id: row.id, targets: JSON.parse(row.targets), reviewKey: row.review_key };
  }

  function launchDestinations(projectId, revisionId, publicationId) {
    const names = targets => targets.map(({ platform, architecture, kind, label, channel }) =>
      ({ platform, kind, label, ...(architecture && { architecture }), ...(channel && { channel }) }));
    if (publicationId) {
      const saved = release(publicationId);
      if (saved.project_id !== projectId || saved.revision_id !== revisionId) {
        throw new StudioError('Choose a publication of this revision.', 404);
      }
      const published = names(releaseTargets(saved.id));
      return published.length ? { published } : {};
    }
    const current = db.prepare(`SELECT r.id FROM listing l JOIN release r ON r.id = l.release_id
      WHERE l.project_id = ? AND r.revision_id = ? AND r.withdrawn_at IS NULL AND ${activeHold('r.revision_id')} IS NULL`)
      .get(projectId, revisionId);
    const published = current ? names(releaseTargets(current.id)) : [];
    const draft = listingDraft(projectId, revisionId);
    let planned = [];
    if (draft) {
      try {
        const preview = listingPreview(projectId, revisionId, draft.targets);
        if (!preview.held && draft.reviewKey === preview.reviewKey) planned = names(preview.targets);
      } catch (error) {
        if (!(error instanceof StudioError)) throw error;
      }
    }
    return { ...(published.length && { published }), ...(planned.length && { planned }) };
  }

  function checkListingDraft(projectId, revisionId, expectedId) {
    const draft = listingDraft(projectId, revisionId);
    if ((draft?.id ?? '') !== expectedId) {
      throw new StudioError('The release draft changed. Reopen it from the revision.', 409);
    }
    return draft;
  }

  function removeListingDraft(revisionId) {
    db.prepare('DELETE FROM listing_draft WHERE revision_id = ?').run(revisionId);
  }

  function checkedPublication({ url, evidence }, { appleCheck, playCheck } = {}) {
    const apple = evidence?.kind === 'apple-distribution';
    if (apple && (appleCheck?.url !== url || appleCheck.channel !== evidence.channel ||
        appleCheck.appId !== evidence.appId || appleCheck.buildId !== evidence.buildId || !appleCheck.distributionId ||
        !appleCheck.state || !Number.isFinite(Date.parse(appleCheck.checkedAt)) ||
        (evidence.ipa && !isDeepStrictEqual(appleCheck.ipa, evidence.ipa)))) {
      throw new StudioError('Recheck the reviewed iOS build with App Store Connect before publishing.', 409);
    }
    const play = evidence?.kind === 'android-bundle' && evidence.googlePlay;
    if (play && (playCheck?.url !== url || playCheck.applicationId !== evidence.applicationId ||
        playCheck.versionCode !== evidence.versionCode || playCheck.sha256 !== evidence.bundle.sha256 || playCheck.track !== 'production' ||
        !Number.isFinite(Date.parse(playCheck.checkedAt)))) {
      throw new StudioError('Confirm the reviewed bundle on the Google Play production track before publishing.', 409);
    }
    return { apple: apple ? appleCheck : null, play: play ? playCheck : null };
  }

  function checkCover(revisionId, key) {
    if (releaseCovers.forPublication(revisionId)?.reviewKey !== key) {
      throw new StudioError('The selected cover changed. Review the current listing before publishing.', 409);
    }
  }

  const mainRelease = 'NOT EXISTS(SELECT 1 FROM release_target t WHERE t.target_release_id = r.id)';

  function lastRestoreId(projectId) {
    return db.prepare('SELECT id FROM release_restore WHERE project_id = ? ORDER BY rowid DESC LIMIT 1').get(projectId)?.id ?? '';
  }

  function originalTargets(id) {
    return db.prepare(`SELECT r.id, r.revision_id, v.label, t.platform, r.withdrawn_at, ${activeHold('v.id')} IS NOT NULL AS held
      FROM release_target t JOIN release r ON r.id = t.target_release_id JOIN revision v ON v.id = r.revision_id
      WHERE t.release_id = ? ORDER BY t.platform, v.label, r.id`).all(id);
  }

  function restoreReleasePlan(projectId, { releaseId, expectedReleaseId, expectedRestoreId, reason }) {
    project(projectId);
    const current = db.prepare('SELECT release_id FROM listing WHERE project_id = ?').get(projectId);
    if (!current) throw new StudioError('Publish a current release before restoring a previous one.', 409);
    if (current.release_id !== expectedReleaseId || lastRestoreId(projectId) !== expectedRestoreId) {
      throw new StudioError('The current listing changed. Reopen Release history before restoring it.', 409);
    }
    const saved = db.prepare(`SELECT r.id, r.revision_id, r.withdrawn_at FROM release r
      WHERE r.project_id = ? AND r.id = ? AND ${mainRelease}`).get(projectId, releaseId || '');
    if (!saved) throw new StudioError('Main release not found in this project.', 404);
    if (saved.id === current.release_id) throw new StudioError('This release is already current.', 409);
    const note = required(reason, 'Restoration reason', 1000);
    const releases = [saved, ...originalTargets(saved.id)].map(item => {
      if (item.withdrawn_at) throw new StudioError('This publication includes a withdrawn release.', 409);
      const details = publication(projectId, item.revision_id);
      if (item.platform && releaseTarget(details)?.platform !== item.platform) {
        throw new StudioError('An original release destination is unavailable.', 409);
      }
      return { id: item.id, revisionId: item.revision_id, ...details };
    });
    return { currentId: current.release_id, reason: note, releases };
  }

  const canvas = createCanvasReader(db, revision);
  const canvasVersions = createCanvasVersions(db, write, revision);
  // The private controls stay separate from the brief sent to other tools.
  function ideaDecisions(projectId, briefId) {
    const row = db.prepare(`SELECT d.decisions FROM idea_decisions d JOIN project_brief b ON d.brief_id=b.id
      WHERE b.project_id=? AND b.id=?`).get(projectId,briefId);
    return row && JSON.parse(row.decisions);
  }

  function projectBrief(projectId, id) {
    const brief = db.prepare('SELECT * FROM project_brief WHERE project_id = ? AND id = ?').get(projectId, id);
    if (!brief) throw new StudioError('Brief not found in this project.', 404);
    return brief;
  }

  const browserQa = createBrowserQaStore(db);
  const browserBuilds = createBrowserBuildStore(db);
  const comparisons = createComparisonStore(db, write, project, revision, insertRevision);
  const workbench = createWorkbenchStore(db, write, project, revision, browserQa, canvas);
  const artDirection = createArtDirectionStore(db, write, project);
  const releaseCovers = createReleaseCoverStore(db, write, revision);
  const gameDesign = createGameDesignStore(db, write, project);
  const storyBible = createStoryBible(db,write,project);
  const toolSearch = createToolSearchStore(db, write, project);
  const rehearsalSaves = createRehearsalSaves(db, (...args) => missions.rehearsalReview(...args));
  const storyboards = createStoryboardStore(db, write, project, projectBrief, rehearsalSaves);
  const library = createLibraryStore(db, write, project, revision, artDirection);
  const walks=captures(db,write,project);
  const connectedPlaces=locationBook(db,write,project,library.places,walks);
  const locationWalks=routeBook(db,write,connectedPlaces,library.places.rooms,insertRevision);
  const references=createReferences(db,write,project,storyboards,library.moves);
  const takes=takeStore(db,write,{storyboards,library,refs:references});
  const register=assetRegister(db,write,project,references);
  const projectDecisions = createProjectDecisions(db, write, project,
    (projectId, taskId) => missions.canvasQuestionSource(projectId, 'handoff', taskId), library.edits.review,
    (p, id) => roomForMission(db, p, id));
  const roomMovies=movieStore(db,write,library);
  const locationFilms=locationFilmStore(db,write,library,locationWalks);
  const reviewRounds=rounds(db,write,{project,workbench,comparisons,library});
  const streets=streetSets(db,write,project,insertRevision);
  const locations=scouts(db,write,project,library);
  const manuscript=createManuscript(db,write,project,insertProject);
  const storyLab=createStoryLab(db,write,project,storyBible,storyboards,library,manuscript);
  const storyPaths=createStoryPaths(db,write,storyLab,insertRevision);
  const chapterFilms=createChapterFilms(db,write,manuscript,storyboards,storyLab);
  const motion=createMotionStudio(db,write,project,library,storyLab);
  const portableResults = createPortableResultStore(db, stateDirectory);
  const editorTests = createEditorTestStore(db, stateDirectory);
  const godotBuilds = createGodotBuildStore(db, stateDirectory);

  const screenplays=createScreenplays(db,write,manuscript);
  const content = createContentStore(db, write, project, storyboards, library, canvas,screenplays,roomMovies);
  const linkedCues=directorCues(db,write,storyboards,storyLab);
  const directorMovies=createDirectorMovies(db,write,linkedCues,library,motion.images,insertRevision);
  const chapterReels=createChapterReels(db,write,storyboards,chapterFilms,library,motion.images,content.filmScores);
  const teaserKits = createTeaserKits(db, write, content);
  const marketing = createMarketingStore(db, write, project, revision, browserQa, releaseCovers, launchDestinations, workbench, teaserKits);
  const steamCampaigns = createSteamCampaignStore(db, write);
  const steamInstalls = createSteamInstallStore(db, write, project);
  const audience = createAudienceStore(db, write, project, release, steamCampaigns);
  const launchPlan = createLaunchPlanStore(db, write, project, release,
    (projectId, revisionId) => marketing.kitVersions(projectId, revisionId, releaseCovers.get(revisionId)), audience);
  const announcements = createProjectAnnouncementStore(db, write, project, library, content);
  const playableFilms = createPlayableFilmStore(db, write, project, content, studioIdea);
  const choiceResponses = createChoiceResponses(db, write, webBuild);
  const releaseGuide = createReleaseGuide(db, listingPreview, listingDraft, workbench, teaserKits);
  const npcCards = createNpcStore(db, write, project);
  const workflows=projectWorkflows(db,write,project,revision,insertRevision);
  const outputs=workflowOutputs(db,write,{project,workflows,storyboards,manuscript,npcCards,gameDesign});
  const looks=projectLooks(db,write,project,workflows);
  const cels=projectCels(db,write,project,workflows);
  const pictures=lightTakes(db,write,project,library,workflows);
  const drawingSheets=designSheets(db,write,project,library,looks,workflows);
  const actors=actorStudio(db,write,project,workflows);
  const production = productions(db,write,{project,studioIdea,insertProject,activeHold,actors});
  const levels=levelStudio(db,write,project,workflows,insertRevision,cels,pictures,storyLab,actors,looks);
  const players=playerSets(db,write,project,workflows);
  // Each stage direction refers to the exact saved scene that prompted the brief.
  const scenes=filmStage(db,write,actors,library,looks,motion.images,content.voiceArticulation,storyLab);
  const visits=characterVisits(db,write,{outputs,actors,stage:scenes,workflows,insertRevision});
  const landscapes=landscapeStudio(db,write,project,workflows,insertRevision,looks,actors,visits);
  const worldFilms=landscapeMovies(db,write,landscapes,library);
  const encounters=encounterStudio(db,write,project,workflows,actors,insertRevision);
  const replays=playtestReplays(db,write,project,encounters,workflows);
  const systems=projectSystems(db,write,project,workflows,insertRevision);
  const systemFilms=systemReels(db,write,systems);
  const firstReaders=createFirstReaders(db,write,storyPaths,webBuild,npcCards,storyLab);
  const designs = characterDesigns(db, write, { library, npcCards, content });
  const missions = createMissionStore(db, write, project, projectBrief, workbench, library, browserBuilds, comparisons, portableResults, godotBuilds,
    marketing, artDirection, gameDesign, storyboards, toolSearch, editorTests, projectDecisions, announcements, launchPlan, browserQa, canvasVersions, content, canvas, playableFilms, releaseGuide, rehearsalSaves, npcCards, designs, storyBible, manuscript, {storyLab, firstReaders, chapterReels, workflows});
  const teamRetests = createTeamRetests(db, write, missions.teamChecks);
  const feedbackFollowups = createFeedbackFollowupStore(db, write, workbench, insertFeedback);

  function insertFeedback(releaseId, feedback, accountId) {
    const fields = typeof feedback === 'string' ? { note: feedback } : feedback ?? {};
    if (fields.updates && fields.updates !== 'yes') throw new StudioError('Choose whether to receive private feedback updates.');
    if (fields.updates === 'yes' && !accountId) throw new StudioError('Sign in to Community to receive private updates.', 401);
    const entry = release(releaseId);
    const id = randomUUID();
    const kind = choice(fields.kind ?? 'general', feedbackKinds, 'feedback type');
    const steps = optionalFeedback(fields.steps, 'Steps or location', feedbackLimits.steps);
    const expected = optionalFeedback(fields.expected, 'Expected outcome', feedbackLimits.expected);
    db.prepare('INSERT INTO feedback VALUES (?, ?, ?, ?)')
      .run(id, releaseId, required(fields.note, 'Feedback', feedbackLimits.note), now());
    if (fields.positionMs !== undefined) {
      if (!entry.hasHostedVideo) throw new StudioError('Choose a moment in a hosted video.', 409);
      const preview = filmPreview(db, entry.project_id, entry.revision_id);
      const ms = checkFilmTime(preview, fields.positionMs);
      db.prepare('INSERT INTO film_feedback_time VALUES (?, ?)').run(id, ms);
    }
    if (kind !== 'general' || steps || expected) {
      db.prepare('INSERT INTO feedback_detail (feedback_id, kind, steps, expected) VALUES (?, ?, ?, ?)')
        .run(id, kind, steps, expected);
    }
    if (fields.updates === 'yes') feedbackFollowups.enroll(id, accountId);
    return id;
  }

  function candidateReview(projectId, missionId) {
    const mission = missions.details(projectId, missionId);
    if (!mission.networkMatrix || !mission.complete) throw new StudioError('Choose a completed multiplatform release candidate.', 409);
    const existing = db.prepare(`SELECT v.id, v.label, v.destination, v.url, v.build_evidence, w.build,
      (SELECT decision FROM review WHERE revision_id = v.id) AS decision, ${activeHold('v.id')} IS NOT NULL AS held
      FROM revision v LEFT JOIN revision_web_build w ON w.revision_id = v.id
      WHERE v.project_id = ? AND v.mission_id = ? ORDER BY v.rowid`).all(projectId, missionId).map(({ build_evidence, build, ...row }) => ({
        ...row, evidence: JSON.parse(build_evidence), build: JSON.parse(build)
      }));
    const artifacts = mission.tasks.filter(task => task.action === 'build').map(task => {
      const input = JSON.parse(task.input);
      if (!input.networkMatrix || task.run_state !== 'completed' || !task.delivery_id) {
        throw new StudioError('The candidate is missing a completed build receipt.', 409);
      }
      const browser = input.portable.webExport && browserBuilds.get(projectId, task.delivery_id);
      const run = !browser && portableResults.get(projectId, task.delivery_id);
      if ((browser || run).mission_id !== missionId) throw new StudioError('The build belongs to a different candidate.', 409);
      let evidence = run && (run.evidence.godotAndroid ? mappedAndroidRevision(run) : { ...run.evidence, jobId: run.id });
      if (evidence && releaseTarget({ evidence: { ...evidence, hostedPackage: true }, destination: 'download' })?.kind === 'download') {
        evidence = { ...evidence, hostedPackage: true };
      }
      const label = browser ? 'Browser build' : evidence.kind === 'android-apk' ? 'Android APK'
        : evidence.kind === 'android-bundle' ? 'Android App Bundle' : isPrivateIOSPackage(evidence) ? 'iOS archive'
        : releaseTarget({ evidence, destination: 'download' })?.label ?? releasePlatforms[evidence.platform] ?? evidence.platform;
      const destination = browser ? 'browser' : evidence.kind === 'android-bundle' ? 'store' : 'download';
      const revisions = existing.filter(saved => {
        if (browser) return saved.build?.id === browser.build.id;
        if (saved.evidence?.kind !== evidence.kind) return false;
        const file = evidence.apk ?? evidence.bundle;
        const attached = saved.evidence.apk ?? saved.evidence.bundle;
        return file ? file.id === attached?.id && file.sha256 === attached.sha256 : saved.evidence.jobId === run.id;
      }).map(saved => {
        const target = releaseTarget(saved);
        return { id: saved.id, label: saved.label, held: Boolean(saved.held), decision: saved.decision,
          primary: !saved.held && !isPrivateIOSPackage(saved.evidence) && Boolean(saved.build || saved.url || saved.evidence?.hostedPackage),
          additional: !saved.held && saved.decision === 'accepted' && target?.label };
      });
      return { deliveryId: task.delivery_id, label, destination, browser, run, evidence, revisions };
    });
    if (artifacts.length !== mission.networkMatrix.workers.length) {
      throw new StudioError('The candidate is missing build output for a selected worker.', 409);
    }
    return { id: missionId, title: mission.title, artifacts };
  }

  function prepareCandidateRevisions(projectId, missionId, verifiedDeliveries) {
    return write(() => {
      const { artifacts } = candidateReview(projectId, missionId);
      if (!isDeepStrictEqual(artifacts.map(artifact => artifact.deliveryId), verifiedDeliveries)) {
        throw new StudioError('The release candidate changed. Reopen it and verify the builds again.', 409);
      }
      for (const { revisions, label, deliveryId, destination, browser, evidence } of artifacts) {
        if (revisions.length) continue;
        const title = `Candidate ${missionId.slice(0, 8)} · ${label}`;
        const used = db.prepare('SELECT 1 FROM revision WHERE project_id = ? AND label = ?').get(projectId, title);
        insertRevision(projectId, { label: used ? `${title} · ${deliveryId.slice(0, 8)}` : title,
          notes: 'Verified build from this release candidate.', destination, missionId }, evidence || null, null, browser?.build);
      }
    });
  }

  function insertRevision(projectId, input, buildEvidence = null, preview = null, hostedBuild = null, editorTest = null,
    { hostVideo = false, captionTrack = null, filmDraftVersion, liveCharacters, sceneParent } = {}) {
    const label = required(input.label, 'Revision label', 80);
    const testedEditor = buildEvidence?.testedEditor;
    if (testedEditor && (!editorTest || !isDeepStrictEqual(testedEditor, editorTestReference(editorTest)) ||
        testedEditor.candidateSha256 !== buildEvidence.inputs?.sha256)) {
      throw new StudioError('The editor report no longer matches the selected build.', 409);
    }
    const url = typeof input.url === 'string' ? input.url.trim() : '';
    if (!url && !preview && !hostedBuild && !buildEvidence) throw new StudioError('Add a destination URL, a preview, or verified build files.');
    if (hostedBuild && (url || input.destination !== 'browser')) {
      throw new StudioError('Choose Play in browser with an empty destination URL when attaching a web build.');
    }
    if (liveCharacters && (!hostedBuild || !liveCharacters.selected.length)) {
      throw new StudioError('Attach a browser build to use live characters in its private preview.');
    }
    if (buildEvidence?.kind === 'android-bundle' && (input.destination !== 'store' || hostedBuild || hostVideo)) {
      throw new StudioError('Choose View storefront for a private Android App Bundle.');
    }
    const ios = buildEvidence?.kind === 'apple-distribution' ? buildEvidence : null;
    if (isPrivateIOSPackage(buildEvidence) && (url || hostedBuild || hostVideo || buildEvidence.hostedPackage || input.destination !== 'download')) {
      throw new StudioError('Choose Download and keep the iOS package as a private revision.', 409);
    }
    if (ios && (input.destination !== 'store' || hostedBuild || hostVideo)) {
      throw new StudioError('Choose View storefront for App Store Connect build evidence.');
    }
    const destination = url && checkedDestination(url, buildEvidence);
    if (hostVideo && (preview?.type !== 'video/mp4' || hostedBuild || url || input.destination !== 'watch')) {
      throw new StudioError('Choose Watch and leave the destination URL empty to host the finished video.');
    }
    if (buildEvidence?.hostedPackage && (!(buildEvidence.kind === 'android-apk' || hasRevisionPackage(buildEvidence))
        || url || hostedBuild || hostVideo || input.destination !== 'download')) {
      throw new StudioError('Choose Download, leave the destination URL empty and select one completed package.');
    }
    if (captionTrack) {
      if (!preview) throw new StudioError('Attach the video with its caption track.');
      verifyCaptions(captionTrack);
    }
    project(projectId);
    const filmSource = filmDraftVersion !== undefined && playableFilms.confirm(projectId, filmDraftVersion);
    const mission = input.missionId ? missions.details(projectId, input.missionId) : null;
    if (mission && !mission.complete) throw new StudioError('Link a completed mission as revision evidence.', 409);
    if (db.prepare('SELECT id FROM revision WHERE project_id = ? AND label = ?').get(projectId, label)) {
      throw new StudioError('That revision label already exists in this project.', 409);
    }
    const id = randomUUID();
    db.prepare(`
      INSERT INTO revision (id, project_id, label, destination, url, notes, created_at, mission_id, build_evidence)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, projectId, label,
      choice(input.destination, destinations, 'destination type'), destination,
      required(input.notes, 'Revision notes', 2400), now(), mission?.id ?? null, buildEvidence && JSON.stringify(buildEvidence));
    if (preview) {
      if (db.prepare('SELECT revision_id FROM revision_preview WHERE id = ?').get(preview.id)) {
        throw new StudioError('This preview is already attached to a revision.', 409);
      }
      db.prepare('INSERT INTO revision_preview (revision_id, id, type, size, sha256, hosted) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, preview.id, preview.type, preview.size, preview.sha256, Number(hostVideo));
    }
    if (captionTrack) db.prepare('INSERT INTO revision_caption VALUES (?, ?)').run(id, JSON.stringify(captionTrack));
    if (hostedBuild) db.prepare('INSERT INTO revision_web_build VALUES (?, ?)').run(id, JSON.stringify(hostedBuild));
    if (sceneParent) inheritSceneLinks(db,projectId,id,sceneParent,hostedBuild);
    if (filmSource && hostedBuild?.playableFilm) {
      playableFilms.attachPlan(id, { graph: JSON.parse(filmSource.graph), version: filmSource.version });
    }
    if (liveCharacters) npcCards.attach(projectId, id, liveCharacters);
    if (editorTest) db.prepare('INSERT INTO revision_editor_test VALUES (?, ?, ?)')
      .run(id, editorTest.id, JSON.stringify({ ...editorTest.evidence, missionId: editorTest.mission_id }));
    return id;
  }

  function saveBrowserCandidate(input, data) {
    const plan = input.browserQa;
    if (!plan?.candidate) return;
    const { projectId, revisionId, revisionLabel, buildId, manifestSha256, missionId = revisionId } = plan;
    const candidate = browserBuilds.candidate(projectId, revisionId);
    if (plan.source === 'player-web' && (candidate?.mission_id !== missionId || !matchesPreviewCheck(plan, data?.browserQa))) {
      throw new StudioError('The game needs a complete browser check on this mission’s Godot Web export.', 409);
    }
    if (plan.source === 'direction-build' && (candidate?.mission_id !== missionId || !matchesPreviewCheck(plan, data?.browserQa))) {
      throw new StudioError('The direction needs a complete playtest of this mission’s export.', 409);
    }
    if (plan.source === 'applied-preview') {
      const original = browserQa.get(projectId, plan.previewReportId);
      if (!matchesPreviewCheck(plan, data?.browserQa) || candidate?.mission_id !== missionId ||
          candidate.build.provenance.from?.candidateRevisionId !== plan.previewRevisionId ||
          original.revisionId !== plan.previewRevisionId || original.outcome !== 'passed' ||
          original.profile !== plan.profile || !isDeepStrictEqual(original.steps, plan.steps)) {
        throw new StudioError('The rebuilt game needs a complete replay of the passing preview checks.', 409);
      }
    }
    if (!candidate || candidate.build.id !== buildId || webBuildFingerprint(candidate.build) !== manifestSha256 ||
        data?.browserQa?.revisionId !== revisionId || data.browserQa.manifestSha256 !== manifestSha256 ||
        !['passed', 'failed'].includes(data.browserQa.outcome)) {
      throw new StudioError('The completed candidate differs from the browser retest.', 409);
    }
    const heading = { 'player-web': 'Private Godot Web export of the saved game.', roundtable: 'Production roundtable browser build.', 'applied-repair': 'Rebuilt browser export after applying the reviewed repair.',
      'applied-preview': 'Rebuilt the working project after applying a passing preview and repeated the preview checks.',
      'portable-pipeline': 'Built with the reviewed portable pipeline and played the exact browser export.',
      'direction-build': 'Built the prepared source for a saved direction and repeated the original browser check.',
      'portable-retest': 'Rebuilt the portable browser export and replayed the original failed test.' }[plan.source];
    const notes = heading ? `${heading} QA ${data.browserQa.outcome} (${data.browserQa.passed} of ${data.browserQa.total} steps). Review the report before accepting this revision.`
      : 'Staged source proposal and replay of the original failed browser test. Review the result before accepting this revision.';
    db.prepare(`INSERT INTO revision (id, project_id, label, destination, url, notes, created_at, mission_id)
      VALUES (?, ?, ?, 'browser', '', ?, ?, ?)`).run(revisionId, projectId, revisionLabel, notes, now(), missionId);
    db.prepare('INSERT INTO revision_web_build VALUES (?, ?)').run(revisionId, JSON.stringify(candidate.build));
  }
  function insertProject(input) {
    const id = randomUUID();
    const credit = required(input.creator, 'Creator name', 100);
    db.prepare('INSERT INTO project VALUES (?, ?, ?, ?, ?, ?)').run(id,
      required(input.title, 'Title', 120), choice(input.media, mediaTypes, 'format'),
      credit, required(input.description, 'Description', 1600), now());
    ensureCreatorProfile(db, credit);
    return id;
  }

  function plansForMeeting(projectId, { direction, briefId, meetingId, openings = false }) {
    const plans = db.prepare(`SELECT m.id, m.title, m.state, t.specialist, r.state AS delivery,
      lead.input ->> '$.canvasTeamReview.ideaTextPlan' AS comparison
      FROM mission_task lead JOIN mission_proposal_draft d ON d.source_task_id = lead.id
      JOIN mission m ON m.id = d.mission_id JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
      LEFT JOIN mission_run r ON r.task_id = t.id
      WHERE lead.mission_id = ? AND m.project_id = ? AND m.brief_id = ?
      ORDER BY d.option_index`).all(meetingId, projectId, briefId);
    if (openings && direction === 'interactive') {
      plans.unshift(...playableFilms.choices.list(projectId).map(item => ({ ...item, creatorChoice: true })));
    }
    for (const plan of plans) {
      const textOnly=plan.comparison===1;
      delete plan.comparison;
      if(textOnly){plan.textOnly=true;continue}
      if (direction === 'interactive') plan.film = playableFilms.progress(projectId, plan.id);
      if (plan.delivery !== 'completed') continue;
      if (direction === 'game') {
        plan.build = db.prepare(`SELECT m.id, v.id AS revision FROM mission m
          JOIN mission_task t ON t.mission_id = m.id AND t.action = 'build'
          LEFT JOIN revision v ON v.mission_id = m.id AND v.project_id = m.project_id
            AND v.id = t.input ->> '$.prototype.revisionId'
          WHERE m.project_id = ? AND m.brief_id = ? AND t.input ->> '$.prototype.firstMove.id' = ?
          ORDER BY m.rowid DESC, t.position DESC LIMIT 1`).get(projectId, briefId, plan.id);
      } else if (direction === 'film') {
        const board = db.prepare(`SELECT b.id, v.version FROM storyboard b
          JOIN storyboard_version v ON v.storyboard_id = b.id
          WHERE b.project_id = ? AND v.content ->> '$.sourcePlanId' = ?
          ORDER BY v.saved_at DESC, b.rowid DESC, v.version DESC LIMIT 1`).get(projectId, plan.id);
        if (!board) continue;
        plan.board = board;
        plan.cut = db.prepare(`SELECT c.id, s.version FROM storyboard_cut s JOIN content_cut c ON c.id = s.cut_id
          WHERE c.project_id = ? AND s.storyboard_id = ? ORDER BY s.version DESC LIMIT 1`).get(projectId, board.id);
        if (plan.cut) {
          const latest = content.renders(projectId, plan.cut.id)[0];
          if (latest?.preview) plan.preview = { id: latest.id, revision: latest.revision_id };
        }
      }
    }
    return plans;
  }

  const creators = createCreatorStore(db, write, `SELECT 1 WHERE EXISTS (${catalogReleases} AND cp.id = profile.id)
    OR EXISTS (SELECT 1 FROM project_announcement a JOIN project p ON p.id = a.project_id
      WHERE p.creator = profile.name AND a.published IS NOT NULL)`);
  return {
    missions,
    keptTrial: rehearsalSaves.get,
    crewComparisons: createCrewComparisons(db, write, { missions, comparisons, content, storyboards, browserQa,
      webBuild: (projectId, id) => webBuild(revision(projectId, id).id), insertRevision }),
    publication,
    publicationTargets,
    listingPreview,
    listingDraft,
    releaseGuide,
    completedCheckIn: (projectId, taskId) => completedCheckIn(db, projectId, taskId),
    candidateReview,
    prepareCandidateRevisions,
    saveListingDraft(projectId, revisionId, ids, { draftReviewKey, expectedDraftId }) {
      write(() => {
        checkListingDraft(projectId, revisionId, expectedDraftId);
        const preview = listingPreview(projectId, revisionId, ids);
        if (preview.reviewKey !== draftReviewKey) {
          throw new StudioError('The listing preview changed. Reopen it before saving a release draft.', 409);
        }
        db.prepare(`INSERT INTO listing_draft (revision_id, id, targets, review_key, updated_at) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(revision_id) DO UPDATE SET id = excluded.id, targets = excluded.targets,
            review_key = excluded.review_key, updated_at = excluded.updated_at`)
          .run(revisionId, randomUUID(), JSON.stringify(preview.targets.map(target => target.revisionId)), preview.reviewKey, now());
      });
    },
    discardListingDraft(projectId, revisionId, expectedId) {
      write(() => {
        checkListingDraft(projectId, revisionId, expectedId);
        removeListingDraft(revisionId);
      });
    },
    releaseTargets,
    releaseDownloads: id => releaseTargets(id).filter(item => item.kind === 'download'),
    releaseParent,
    creators,
    worlds: createWorlds(db,write,creators,catalogReleases,manuscript),
    audience,
    steamCampaigns,
    launchPlan,
    announcements,
    steamInstalls,
    steamReviews: steamReviewBook(db,write,project,steamInstalls),
    community: createCommunityStore(db, write, release),
    feedbackFollowups,
    moderation: createModerationStore(db, write, release),
    spotlight: createSpotlightStore(db, write, release, spotlightClock),
    workbench,
    trailers: playtestTrailers(db, write, { project, content, library }),
    rounds:reviewRounds,
    gameCopies:gameCopies(db,write,{rounds:reviewRounds,library,insertRevision,webBuild,npcCards}),
    teamRetests,
    godotJobs: { ...createLocalJobStore(db, write, 'godot'), ...godotBuilds },
    ollamaJobs: createLocalJobStore(db, write, 'ollama'),
    unityJobs: createLocalJobStore(db, write, 'unity'),
    unrealJobs: createLocalJobStore(db, write, 'unreal'),
    ffmpegJobs: createLocalJobStore(db, write, 'ffmpeg'),
    blenderJobs: createLocalJobStore(db, write, 'blender', { resumePending: true }),
    blenderModelJobs: createLocalJobStore(db, write, 'blender-model'),
    kimodoJobs: createLocalJobStore(db, write, 'kimodo'),
    motionbricksJobs: createLocalJobStore(db, write, 'motionbricks'),
    nedoJobs: createLocalJobStore(db, write, 'nedo'),
    voiceJobs: createLocalJobStore(db, write, 'voice'),
    soundJobs: createLocalJobStore(db, write, 'earshot'),
    musicJobs: createLocalJobStore(db, write, 'lyria'),
    tripoJobs: createLocalJobStore(db, write, 'tripo', { resumePending: true }),
    sorceressJobs: createLocalJobStore(db, write, 'sorceress', { resumePending: true }),
    googleImageJobs: createLocalJobStore(db, write, 'google-image'),
    genieJobs: createLocalJobStore(db, write, 'genie', { resumePending: true }),
    higgsfieldJobs: createLocalJobStore(db, write, 'higgsfield', { resumePending: true }),
    sourceReviewJobs: createLocalJobStore(db, write, 'codex-source'),
    browserBuildJobs: { ...createLocalJobStore(db, write, 'vite'), ...browserBuilds },
    filmAssemblyJobs: createLocalJobStore(db, write, 'playable-film'),
    modelTrialJobs: createLocalJobStore(db, write, 'model-trial'),
    browserQaJobs: { ...createLocalJobStore(db, write, 'browser-qa', { onCompleted: saveBrowserCandidate }), ...browserQa },
    content,
    teaserKits,
    teaserResponses: createTeaserResponses(db, write, content),
    playableFilms,
    npcCards,
    auditions:auditions(db,write,project,npcCards,content),
    designs,
    portableEngines: { ...createLocalJobStore(db, write, 'portable-engine'), ...portableResults },
    desktopStartupJobs: createLocalJobStore(db, write, 'desktop-startup'),
    androidStartupJobs: createLocalJobStore(db, write, 'android-startup'),
    networkBuildJobs: createLocalJobStore(db, write, 'network-build', { retryExpired: true }),
    editorTests,
    library,
    artDirection,
    releaseCovers,
    gameDesign,
    storyBible,
    storyLab,
    screenplays,
    storyMovies:createStoryMovies(db,write,storyLab,insertRevision,chapterReels,directorMovies),
    storyPaths,
    firstReaders,
    readingChanges:createReadingChanges(db,storyLab,firstReaders,storyPaths),
    routeFilms:createRouteFilms(db,write,storyLab,library,storyboards),
    manuscript,
    chapterFilms,
    chapterReels,
    reelCamera:createReelCamera(db,write,chapterFilms,storyLab,library),
    motion,
    storyEdits: createStoryEdits({db,write,missions,storyboards,webBuild,insertRevision}),
    projectDecisions,
    toolSearch,
    storyboards,
    directorCues:linkedCues,
    directorMovies,
    directorTiming:(projectId,board)=>directorTiming(db,projectId,board),
    references,
    assetRegister:register,
    matches:matchStore(db,write,{storyboards,register,refs:references}),
    takes,
    storyPreviews:storyPreviews(db,write,takes,storyLab,library),
    marketing,
    project,
    revision,
    projectBrief,
    ideaDecisions,
    latestStandaloneBrief(projectId) { return standaloneBrief(db,projectId); },
    recentBriefs(projectId) {
      return db.prepare('SELECT id, body FROM project_brief WHERE project_id = ? ORDER BY rowid DESC LIMIT 12').all(projectId);
    },
    comparisons,
    firstScreenings: createScreeningStore(db, write),
    returnFeedback: createReturnFeedback(db, write, browserQa),
    guestReview: createGuestReview(db, write),
    choiceResponses,
    releaseExperiment(projectId, noteId) {
      return releaseExperiment(db, projectId, noteId);
    },
    reviewDirections(projectId, missionId, limit = -1, crewResult) {
      return reviewDirections(db, projectId, missionId, limit, crewResult);
    },
    findReviewCopy:reviewLookup(db),
    comparisonRevisions(projectId) {
      return db.prepare('SELECT id, label FROM revision WHERE project_id = ? ORDER BY created_at DESC, rowid DESC').all(projectId);
    },
    comparisonVariant(projectId, revisionId) {
      const saved = revision(projectId, revisionId);
      const media = db.prepare('SELECT id, type, size, sha256 FROM revision_preview WHERE revision_id = ?').get(revisionId);
      const mission = saved.mission_id ? missions.details(projectId, saved.mission_id) : null;
      const models = mission?.tasks.filter(task => task.run_state === 'completed' && task.local_model && task.model_digest)
        .map(({ specialist, model_provider, local_model, model_digest }) =>
          ({ specialist, provider: model_provider, name: local_model, digest: model_digest })) ?? [];
      return { id: saved.id, label: saved.label, notes: saved.notes, url: saved.url,
        mission: mission && { id: mission.id, title: mission.title }, models, media,
        captions: captions(revisionId), build: webBuild(revisionId), nativeBuild: JSON.parse(saved.build_evidence) };
    },
    councilSource(projectId, revisionId) {
      const saved = revision(projectId, revisionId);
      const version = { id: saved.id, label: saved.label, media: project(projectId).media };
      const media = db.prepare('SELECT id, type, size, sha256 FROM revision_preview WHERE revision_id = ?').get(revisionId);
      const test = db.prepare('SELECT evidence FROM revision_editor_test WHERE revision_id = ?').get(revisionId);
      const nativeBuild = JSON.parse(saved.build_evidence);
      const audienceNotes = db.prepare(`
        SELECT f.note FROM feedback f JOIN release r ON r.id = f.release_id
        WHERE r.revision_id = ? AND NOT EXISTS (SELECT 1 FROM film_feedback_time t WHERE t.feedback_id = f.id)
          AND NOT EXISTS (SELECT 1 FROM feedback_result response WHERE response.report_id = f.id)
        ORDER BY f.created_at DESC, f.rowid DESC LIMIT 6
      `).all(revisionId).map(({ note }) => note.slice(0, 300));
      return { version, revisionNotes: saved.notes, media, build: webBuild(revisionId), nativeBuild,
        editorTest: test && JSON.parse(test.evidence), captions: captions(revisionId), browserTests: browserQa.list(projectId, revisionId).slice(0, 3),
        desktopTests: listDesktopStartupChecks(db, projectId, revisionId, nativeBuild).slice(0, 3),
        androidTests: listAndroidStartupChecks(db, projectId, revisionId, nativeBuild).slice(0, 3),
        audienceNotes, findings: workbench.recentForCouncil(revisionId), comparisons: comparisons.forCouncil(projectId, revisionId) };
    },
    revisionWebBuild(projectId, revisionId, { optional = false } = {}) {
      const { label } = revision(projectId, revisionId);
      const build = webBuild(revisionId);
      if (!build) {
        if (optional) return null;
        throw new StudioError('This revision has no web build.', 404);
      }
      return { label, build };
    },
    revisionBuildEvidence(projectId, revisionId) {
      const { build_evidence: evidence } = revision(projectId, revisionId);
      return evidence && JSON.parse(evidence);
    },
    recordGooglePlayTest(projectId, revisionId, check) {
      write(() => {
        const evidence = JSON.parse(revision(projectId, revisionId).build_evidence);
        if (evidence?.kind !== 'android-bundle' || check.applicationId !== evidence.applicationId ||
            check.versionCode !== evidence.versionCode || check.sha256 !== evidence.bundle.sha256 ||
            !Number.isFinite(Date.parse(check.checkedAt))) {
          throw new StudioError('Verify this exact Android App Bundle on Google Play before recording a testing check.', 409);
        }
        const track = googlePlayTestingTrack(check.track);
        const optInUrl = googlePlayOptInUrl(check.optInUrl, check.applicationId);
        db.prepare(`INSERT INTO revision_play_test VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(revision_id, track) DO UPDATE SET checked_at = excluded.checked_at,
            opt_in_url = coalesce(excluded.opt_in_url, revision_play_test.opt_in_url)
          WHERE excluded.checked_at >= revision_play_test.checked_at`)
          .run(revisionId, track, check.checkedAt, check.versionCode, check.sha256, optInUrl);
      });
    },
    steamRevisions(projectId) {
      project(projectId);
      return db.prepare(`SELECT v.id, v.label, v.build_evidence,
          json_extract(v.build_evidence, '$.platform') AS platform
        FROM revision v JOIN review w ON w.revision_id = v.id
        WHERE v.project_id = ? AND w.decision = 'accepted' AND ${activeHold('v.id')} IS NULL
          AND ((json_extract(v.build_evidence, '$.platform') IN ('windows', 'linux', 'macos')
            AND ((json_extract(v.build_evidence, '$.engine') = 'godot' AND json_extract(v.build_evidence, '$.kind') IS NULL)
              OR (json_extract(v.build_evidence, '$.kind') = 'portable-engine'
              AND json_extract(v.build_evidence, '$.action') = 'build'
              AND json_extract(v.build_evidence, '$.jobId') IS NOT NULL
              AND COALESCE(json_extract(v.build_evidence, '$.desktopLauncher.path'),
                json_extract(v.build_evidence, '$.unityDesktop.launcher')) IS NOT NULL)))
            OR (json_extract(v.build_evidence, '$.platform') = 'android' AND json_extract(v.build_evidence, '$.kind') = 'android-apk'))
        ORDER BY v.rowid DESC`)
        .all(projectId).map(({ id, label, platform, build_evidence }) => ({ id, label, platform, evidence: JSON.parse(build_evidence) }));
    },
    cinematicGames(preferredProject) {
      return db.prepare(`SELECT p.id AS projectId, p.title, v.id, v.label,
          json_type(b.build, '$.cinematic') = 'object' AS hasScenes
        FROM revision v JOIN project p ON p.id = v.project_id JOIN revision_web_build b ON b.revision_id = v.id
        WHERE p.media = 'game' AND json_extract(b.build, '$.playableFilm') IS NULL
          AND NOT EXISTS (SELECT 1 FROM revision_characters c WHERE c.revision_id IN
            (v.id, json_extract(b.build, '$.cinematic.revisionId')))
        ORDER BY p.id = ? DESC, p.title, p.id, v.rowid DESC`).all(preferredProject);
    },
    browserQaRevisions(projectId, finding, filmOnly = false, illustrated = null) {
      project(projectId);
      return db.prepare(`SELECT v.id, v.label, json_extract(b.build, '$.playableFilm') IS NOT NULL AS playable_film
        FROM revision v JOIN revision_web_build b ON b.revision_id = v.id
        WHERE v.project_id = ? AND (? IS NULL OR v.rowid > (SELECT rowid FROM revision WHERE id = ?))
          AND (NOT ? OR json_extract(b.build, '$.playableFilm') IS NOT NULL)
          AND (? IS NULL OR ? = (coalesce(json_extract(b.build, '$.modelTrial.storyVersion'),
            json_extract(b.build, '$.storyEdit.storyVersion'), '') <> '')) ORDER BY v.rowid DESC`)
        .all(projectId, finding?.revision_id ?? null, finding?.revision_id ?? null, filmOnly ? 1 : 0,
          illustrated == null ? null : Number(illustrated), Number(illustrated));
    },
    revisionPreview(projectId, revisionId) {
      const revisionData = revision(projectId, revisionId);
      const media = db.prepare('SELECT id, type, size, sha256 FROM revision_preview WHERE revision_id = ?').get(revisionId);
      if (!media) throw new StudioError('This revision has no private preview.', 404);
      return { label: revisionData.label, media, captions: captions(revisionId) };
    },
    hostedPreview(projectId, revisionId) {
      revision(projectId, revisionId);
      const media = hostedVideo(revisionId);
      return media && { media, captions: captions(revisionId) };
    },
    close: () => db.close(),
    floor: (level, room) => studioFloor(db, level, room),
    projectActivity(id) { project(id); return projectActivity(db,id,{storyboards,storyLab}); },
    studioOverview: filters => readStudioOverview(db, filters, { mediaTypes, activeHold }),
    createProject(input) {
      return write(() => insertProject(input));
    },
    studioIdea,
    ideaDirectionNote: (projectId, planId) => ideaDirectionNote(db, projectId, planId),
    production,
    streets,
    captures:walks,
    splatFilms:splatFilms(db,write,walks,library),
    scouts:locations,
    scoutFilms:scoutFilms(db,write,locations,library),
    blocks:blockStore(db,write,library),
    roomMovies,
    looks,
    cels,celMovies:celMovies(db,write,cels,library),
    drawingNotes:projectDrawingNotes(db,write,workflows),
    planes:projectPlanes(db,write,project,cels,library,insertRevision,motion.images),
    lightTakes:pictures,
    motionShots:motionShots(db,write,workflows,library),
    designSheets:drawingSheets,
    actors,actorShots:actorShots(db,write,actors,library),filmStage:scenes,
    stageDirection:stageDirection(db,write,scenes,workflows,project),
    landscapes,landscapeMovies:worldFilms,
    players,runRehearsals:runRehearsals(db,write,{workflows,levels,players}),
    levels,parties:questParties(db,write,levels,workflows),
    sceneSets:sceneSets(db,write,project,content,library,insertRevision),
    encounters,replays,highlights:highlights(db,write,replays,actors,library),
    systems,systemReels:systemFilms,systemMovies:playthroughMovies(db,write,systemFilms,library),
    workflows,
    producer:producerDesk(db,write,project,workflows,missions),
    castRehearsals:castRehearsals(db,write,{workflows,outputs,visits,stage:scenes}),
    workflowOutputs:outputs,
    visits,
    homeArt:projectArt(db,write,artDirection),
    titleMovies:titleMovies(db,write,library),
    titles:openingTitles(db,write,project,library,levels,artDirection),
    coverTrials:coverTrials(db,write,artDirection),
    pinReviews:pinReviewStore(db,write,library,insertRevision),
    frameNotes:frameNotebook(db,write,library,roomMovies,locationFilms,worldFilms),
    angles:angleBook(db,write,library.places.rooms),
    spans:spanBook(db,write,library.places),
    viewChecks:viewCheckBook(db,write,library.places),
    streetMovies:streetMovies(db,write,streets,storyboards,library),
    harbor:harborWorlds(db,write,project,insertRevision),
    pairIdea(projectId, { briefId, direction }) {
      return write(() => {
        const idea = studioIdea(projectId);
        if (!idea?.other || idea.brief_id !== briefId || direction !== idea.other || project(projectId).media !== 'film') {
          throw new StudioError('Reopen your film idea to try a second version.', 409);
        }
        if (!idea.paired) db.prepare('INSERT INTO paired_idea (project_id, plan_id) VALUES (?, ?)').run(projectId, randomUUID());
        return idea.other;
      });
    },
    // Creator-authored openings belong to the original idea, never to a
    // separate team discussion opened on another brief.
    ideaStory(projectId, briefId, label = null) {
      return db.prepare(`SELECT v.id, v.label, b.build ->> '$.files[0].sha256' AS sha256
        FROM revision v JOIN revision_web_build b ON b.revision_id = v.id
        WHERE v.project_id = ? AND b.build ->> '$.storyEdit.briefId' = ? AND (? IS NULL OR v.label = ?)
        ORDER BY v.rowid DESC LIMIT 1`).get(projectId, briefId, label, label);
    },
    ideaPlans(projectId, view) {
      const idea = studioIdea(projectId, view);
      return idea ? plansForMeeting(projectId, { direction: idea.direction, briefId: idea.brief_id,
        meetingId: idea.plan_mission, openings: true }) : [];
    },
    briefPlans(projectId, review) {
      return review.direction ? plansForMeeting(projectId, { direction: review.direction,
        briefId: review.brief_id, meetingId: review.id }) : [];
    },
    exploreIdea({ requestId, brief, guest }, manuscriptSource) {
      if (!briefId.test(requestId ?? '')) throw new StudioError('Reopen the idea form.');
      const specialist=pitchGuest(guest);
      // HTML form posts use CRLF. Count and compare the same text as the browser's textarea.
      const body = required(brief?.replace(/\r\n?/gu, '\n'), 'Your idea', 1600);
      return write(() => {
        // A chapter link identifies the existing project. Its title, body
        // and adaptation decision never supply text for the team's pitch.
        if (manuscriptSource) manuscript.open(manuscriptSource.projectId, manuscriptSource.revision);
        const saved = db.prepare('SELECT project_id FROM project_brief WHERE id = ?').get(requestId);
        if (saved) {
          const idea = studioIdea(saved.project_id);
          if ((!manuscriptSource || saved.project_id === manuscriptSource.projectId) &&
              idea?.brief_id === requestId && idea.body === body &&
              idea.guest_id === (specialist?.id ?? null)) return saved.project_id;
          throw new StudioError('That form was already used. Start a new idea in Studio.', 409);
        }
        if (manuscriptSource && studioIdea(manuscriptSource.projectId))
          throw new StudioError('A pitch is already saved. Open the team discussion from Manuscript.', 409);
        // Only the private brief contains the creator's words. A listing needs its own copy.
        const id = manuscriptSource?.projectId ?? insertProject({ title: 'Untitled idea · ' + requestId.slice(0, 8), media: 'content',
          creator: 'Studio', description: 'A project in development.' });
        db.prepare('INSERT INTO project_brief VALUES (?, ?, ?, ?)').run(requestId, id, body, now());
        connectIdea(id, requestId);
        if (specialist) guestChoice(db,id,specialist);
        return id;
      });
    },
    chooseIdeaGuest(projectId, { requestId, guest }) {
      if (typeof guest!=='string') throw new StudioError('Choose a specialist or the six leads alone.');
      const specialist=pitchGuest(guest);
      return write(() => {
        const idea=studioIdea(projectId);
        if (!idea || idea.intro_mission || idea.direction || idea.intro_id!==requestId)
          throw new StudioError('The first invitation changed. Reopen the discussion before continuing.',409);
        if (idea.guest_id===(specialist?.id??null)) return;
        guestChoice(db,projectId,specialist);
        // Also invalidates an invitation already open in another tab and
        // one awaiting a model or workspace check outside this transaction.
        db.prepare('UPDATE studio_idea SET intro_id=? WHERE project_id=?').run(randomUUID(),projectId);
      });
    },
    chooseIdea(projectId, input) {
      const direction = choice(input.direction, { game: 1, film: 1, interactive: 1, content: 1 }, 'direction');
      const note = directionNote(input.directionNote);
      const title = required(input.title, 'Title', 120);
      const creator = required(input.creator, 'Creator name', 100);
      const description = required(input.description?.replace(/\r\n?/gu, '\n'), 'Description', 1600);
      return write(() => {
        const idea = studioIdea(projectId);
        if (!idea || idea.brief_id !== input.briefId) throw new StudioError('Reopen the original idea.', 409);
        if (idea.direction) {
          const current = project(projectId);
          if (idea.direction === direction && title === current.title && creator === current.creator &&
              description === current.description && note === ideaDirectionNote(db, projectId, idea.plan_id)) return;
          throw new StudioError('This project already has a direction. Reopen the idea to continue.', 409);
        }
        if (idea.has_revision) throw new StudioError('This project already has a revision. Continue in Canvas.', 409);
        if (idea.announced) throw new StudioError('Withdraw the public announcement before changing the project details.', 409);
        // A preview of an unpublished announcement still shows the old title, format and credit.
        db.prepare('UPDATE project_announcement SET version = version + 1 WHERE project_id = ?').run(projectId);
        ensureCreatorProfile(db, creator);
        db.prepare('UPDATE project SET media = ?, title = ?, creator = ?, description = ? WHERE id = ?')
          .run(direction === 'interactive' ? 'film' : direction, title, creator, description, projectId);
        db.prepare('UPDATE studio_idea SET direction = ? WHERE project_id = ?').run(direction, projectId);
        if (note) db.prepare('INSERT INTO idea_direction_note (plan_id, body) VALUES (?, ?)').run(idea.plan_id, note);
      });
    },
    startIdea({ requestId, title, creator, description, brief, media = 'game', action, ...fields }, build, validateTask) {
      const decisions = build ? build.decisions : media === 'game' && fields.style === 'story' ? keptDecisions(fields) : undefined;
      if (!briefId.test(requestId ?? '')) throw new StudioError('Reopen the idea form.');
      if (media !== 'game' && (media !== 'film' || build)) throw new StudioError('Choose a valid project format for this idea.');
      const body = required(brief, media === 'film' ? 'Video brief' : 'Game idea', briefLimit);
      return write(() => {
        const saved = db.prepare('SELECT project_id, body FROM project_brief WHERE id = ?').get(requestId);
        if (saved) {
          const current = project(saved.project_id);
          if (!isDeepStrictEqual(ideaDecisions(current.id, requestId), decisions) ||
              current.media !== media || saved.body !== body || current.title !== title?.trim() || current.creator !== creator?.trim() ||
              current.description !== description?.trim() || Boolean(build) !== Boolean(missions.prototypeRequest(current.id, requestId))) {
            throw new StudioError('This idea was already saved. Start another idea to change it.', 409);
          }
        }
        const projectId = saved?.project_id ?? insertProject({ title, creator, description, media });
        if (!saved) {
          db.prepare('INSERT INTO project_brief VALUES (?, ?, ?, ?)').run(requestId, projectId, body, now());
          if (decisions) db.prepare('INSERT INTO idea_decisions VALUES (?, ?)').run(requestId, JSON.stringify(decisions));
        }
        if (decisions || (!build && action === 'rehearse')) {
          if (!saved) connectIdea(projectId, requestId, media);
          else if (studioIdea(projectId)?.direction !== media) throw new StudioError('Reopen the saved project on Canvas.', 409);
        }
        const missionId = build && missions.preparePrototype(projectId, requestId, { ...build, requestId }, validateTask);
        return { projectId, missionId };
      });
    },
    projects() {
      return db.prepare(`
        SELECT p.*, l.release_id, ${activeHold('r.revision_id')} IS NOT NULL AS held
        FROM project p LEFT JOIN listing l ON l.project_id = p.id LEFT JOIN release r ON r.id = l.release_id
        ORDER BY p.created_at DESC, p.id
      `).all();
    },
    canvasNote: canvas.note,
    canvasNotes: canvas.notes,
    noteChecks:createNoteChecks(db,write,canvas,revision,workbench),
    connectedPlaces,locationWalks,locationFilms,
    filmOutcomeNotes: canvas.outcomes,
    canvasQuestionView: canvas.question,
    canvasSources: canvas.sources,
    productionDirection: canvas.productionDirection,
    canvasVersions,
    latestRevision: canvasVersions.latest,
    postBrief(projectId, { id, brief }, view, filmOutcome, { teamCheck, directionMission, contributorTask, comparisonOption, viewerNote, choiceResponse, crewDirection, camera, referenceSet, recordingEdit, studioWork } = {}) {
      const text = required(brief, 'Project brief', view ? noteLimit : briefLimit);
      if (typeof id !== 'string' || !briefId.test(id)) throw new StudioError('Refresh the Canvas before posting.');
      return write(() => {
        project(projectId);
        const binding = view && canvas.bind(projectId, view);
        if (teamCheck && filmOutcome) throw new StudioError('Choose one source for this change.');
        if (filmOutcome) {
          const build = binding?.source === 'web' && webBuild(binding.revisionId);
          if (!build?.playableFilm || webBuildFingerprint(build) !== filmOutcome.manifest) {
            throw new StudioError('Choose a path on the reviewed film.', 409);
          }
        }
        if (missions.directQuestion(projectId, id)) throw new StudioError('Already asked the team. Start a new post.', 409);
        const body = (binding?.prefix ?? '') + text;
        const result = db.prepare(`
          INSERT INTO project_brief VALUES (?, ?, ?, ?) ON CONFLICT(id) DO NOTHING
        `).run(id, projectId, body, now());
        if (!result.changes && projectBrief(projectId, id).body !== body) {
          throw new StudioError('That post was already saved. Start a new post to send different text.', 409);
        }
        if ((camera || referenceSet || recordingEdit || studioWork) && ([camera, referenceSet, recordingEdit, studioWork].filter(Boolean).length > 1 || binding || filmOutcome || teamCheck || directionMission || comparisonOption || viewerNote || choiceResponse || crewDirection))
          throw new StudioError('Choose one source for your note.');
        attachCamera(db, projectId, camera, { brief:id }, result.changes);
        attachReference(db, projectId, referenceSet, { brief:id }, result.changes);
        attachEdit(db, projectId, recordingEdit, { brief:id }, result.changes);
        attachStudioWork(db,projectId,studioWork,{brief:id,storyLab,firstReaders,chapterReels,content},result.changes);
        canvas.attach(projectId, id, binding, result.changes, filmOutcome);
        if (crewDirection) {
          if (teamCheck || directionMission || comparisonOption || viewerNote || choiceResponse) {
            throw new StudioError('Choose one source for this direction.', 409);
          }
          missions.crewTests.attach(projectId, id, crewDirection, binding, filmOutcome, result.changes);
        } else if (!result.changes && db.prepare('SELECT 1 FROM crew_test_direction WHERE brief_id = ?').get(id)) {
          throw new StudioError('Return to the saved attempt before retrying.', 409);
        }
        if (choiceResponse) choiceResponses.attach(projectId, binding?.revisionId, choiceResponse, id, filmOutcome, result.changes);
        else if (!result.changes && db.prepare('SELECT 1 FROM choice_response WHERE brief_id = ?').get(id)) {
          throw new StudioError('Reopen the saved viewer response before retrying.', 409);
        }
        if (contributorTask !== undefined && !directionMission) {
          throw new StudioError('Choose a specialist from the original discussion.', 409);
        }
        if (directionMission && result.changes) {
          const { reference, outcome, contribution } = missions.experimentRecheck(projectId, directionMission);
          const { revisionId, source, clipId, ms } = binding;
          if (teamCheck || reference.revisionId !== revisionId || !isDeepStrictEqual(reference.view, { source, clipId, ms }) ||
              !isDeepStrictEqual(outcome ?? undefined, filmOutcome)) {
            throw new StudioError('Return to the version selected for this discussion.', 409);
          }
          db.prepare('INSERT INTO experiment_direction VALUES (?, ?)').run(id, directionMission);
          if (contributorTask !== undefined) {
            if (!contribution || contributorTask !== contribution.postId) {
              throw new StudioError('Choose a specialist from the original discussion.', 409);
            }
            db.prepare('INSERT INTO experiment_contribution VALUES (?, ?)').run(id, contributorTask);
          }
        } else if (!result.changes &&
            (db.prepare('SELECT mission_id FROM experiment_direction WHERE brief_id = ?').get(id)?.mission_id !== directionMission ||
             db.prepare('SELECT task_id FROM experiment_contribution WHERE brief_id = ?').get(id)?.task_id !== contributorTask)) {
          throw new StudioError('Start a separate direction for a different discussion.', 409);
        }
        if (comparisonOption && result.changes) {
          const { fromMission, option, canvasReplyPlan: { source, team } } = missions.canvasOption(projectId, comparisonOption);
          const ref = source.canvasReference;
          if (!source.comparisonId || source.experimentNoteId || team?.missionId !== fromMission ||
              directionMission || teamCheck || !binding || ref?.revisionId !== binding.revisionId ||
              !isDeepStrictEqual(ref.view, { source: binding.source, clipId: binding.clipId, ms: binding.ms })) {
            throw new StudioError('Choose an option from this comparison and version.', 409);
          }
          if (source.pathNoteId || filmOutcome) {
            const pair = comparisons.filmPair(projectId, source.comparisonId);
            const saved = comparisons.get(projectId, source.comparisonId);
            const expected = pair && (binding.revisionId === saved.baseline_id
              ? canvas.note(projectId, pair.noteId)?.filmOutcome
              : binding.revisionId === saved.candidate_id && pair.candidate);
            if (!expected || source.pathNoteId !== pair.noteId || !isDeepStrictEqual(expected, filmOutcome)) {
              throw new StudioError('Return to the exact choice discussed with the team.', 409);
            }
          }
          db.prepare('INSERT INTO comparison_option_note VALUES (?, ?, ?)').run(id, fromMission, option);
        } else if (!result.changes) {
          const prior = db.prepare('SELECT mission_id, option_index FROM comparison_option_note WHERE brief_id = ?').get(id);
          if (prior?.mission_id !== comparisonOption?.fromMission || (prior && String(prior.option_index) !== comparisonOption.option)) {
            throw new StudioError('Start a separate direction for another option.', 409);
          }
        }
        if (teamCheck) teamRetests.attach(id, projectId, teamCheck.id, teamCheck.observation, binding, result.changes);
        else if (!result.changes && db.prepare('SELECT 1 FROM team_check_note WHERE brief_id = ?').get(id)) {
          throw new StudioError('Start a separate note for a different check.', 409);
        }
        if (result.changes && !filmOutcome && !teamCheck && !viewerNote && !crewDirection && !camera && !referenceSet && !recordingEdit && !studioWork) missions.prepareToolSearchForNewBrief(projectId, id);
        return id;
      });
    },
    conversation(projectId, page = 1) {
      const offset = (page - 1) * conversationPageSize;
      if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(offset)) {
        throw new StudioError('Choose a valid conversation page.');
      }
      const posts = db.prepare(`
        SELECT posts.*, n.revision_id AS note_revision, n.position_ms AS note_ms, n.source AS note_source,
          saved.id AS camera_move, saved.version AS camera_version, discussion.frame AS camera_frame,
          refs.id AS reference_set,refs.version AS reference_version,
          rec.id AS recording_edit, rec.version AS recording_version,
          item.subject AS studio_work, item.label AS work_label, item.version AS work_version,
          CASE WHEN item.subject GLOB 'improve.*' THEN (
            SELECT '/production/'||pl.id||'/'||o.id FROM production_observation n
            JOIN production_output o ON o.id=n.output_id JOIN production_plan pl ON pl.id=o.plan_id
            WHERE pl.project_id=item.project_id AND pl.version=item.version AND n.id=substr(item.subject,9)
          ) END AS improvement_path,
          CASE WHEN item.subject GLOB 'pitch.*' THEN (
            SELECT '/production/'||pl.id||'/'||o.id||'/audience?draft='||a.id FROM audience_study a
            JOIN production_output o ON o.id=a.output_id JOIN production_plan pl ON pl.id=o.plan_id
            WHERE pl.project_id=item.project_id AND a.version=item.version AND a.id=substr(item.subject,7)
          ) END AS pitch_path,
          first.input ->> '$.canvasQuestion.catchUp.root' AS catch_root,
          CASE WHEN posts.kind='question' AND (json_type(first.input,'$.canvasQuestion.delegate') IS NULL OR
            posts.mission_title IN ('Crew handoff','Guided team discussion')) AND
            json_array_length(first.input,'$.canvasQuestion.recipients')>=2 THEN EXISTS(
              SELECT 1 FROM mission_task mt JOIN mission_run mr ON mt.id=mr.task_id
              WHERE mt.mission_id=posts.mission_id AND mr.state IN ('failed','interrupted')
            ) END AS question_interrupted,
          CASE WHEN posts.kind = 'question' AND first.input ->> '$.canvasQuestion.delegate' = 'custom'
            THEN json_object('lead', first.input ->> '$.specialistWork.roleId',
              'people', json_extract(first.input, '$.specialistWork.crew'),
              'split', json_type(first.input, '$.canvasQuestion.watchPlay') IS NOT NULL) END AS canvas_crew,
          linked.id AS launch_revision, linked.label AS launch_label,
          json_extract(first.input, '$.releaseCheckIn.key') AS release_key,
          json_extract(first.input, '$.releaseCheckIn.kitPath') AS kit_path,
          json_extract(first.input, '$.releaseCheckIn.rehearsal') AS rehearsal_path,
          CASE WHEN json_type(first.input, '$.releaseCheckIn.lastPosition') IS NOT NULL THEN posts.kit_lead
            WHEN first.id <> posts.id THEN json_extract(first.input, '$.specialistWork.releaseBriefing.lead') END AS check_lead,
          json_extract(first.input, '$.releaseObservation.briefId') AS observation_note,
          json_extract(first.input, '$.specialistWork.releaseObservation.stage') AS observation_stage,
          json_extract(first.input, '$.releaseObservation.missionId') AS original_check,
          first.mission_id AS discussion_id,
          first.input ->> '$.leadReview.intentReview' AS can_rehearse_option,
          first.input ->> '$.invitationReviewRequest.assetId' AS reader_asset,
          a.id AS review_copy,
          (SELECT id FROM marketing_asset WHERE source_task_id = posts.id AND revision_id = linked.id
            AND project_id = linked.project_id AND retired_at IS NULL LIMIT 1) AS launch_copy,
          v.label AS note_label, game.build AS note_build, f.brief_id AS film_note FROM (
        SELECT id, body, created_at, 'brief' AS kind, 'You' AS author, NULL AS mission_id, NULL AS mission_title,
          NULL AS lead_proposal, NULL AS role_id, NULL AS message_id, NULL AS proposal_missions, NULL AS handoff_hold,
          (SELECT mission_id FROM brief_tool_search_plan WHERE brief_id = project_brief.id) AS automatic_tool_search_mission,
          NULL AS canvas_recipients, NULL AS canvas_question_mission, NULL AS canvas_reference, NULL AS canvas_option,
          NULL AS question_source, NULL AS reply_role, NULL AS reply_goal, NULL AS delegation, NULL AS comparison_id, NULL AS kit_lead, NULL AS suggested_crew, NULL AS reply_service
        FROM project_brief WHERE project_id = ?
        UNION ALL
        SELECT m.id, m.goal, m.created_at, 'question', 'You', m.id, m.title,
          NULL, NULL, NULL, NULL, NULL, NULL, json_extract(t.input, '$.canvasQuestion.recipients'), m.id, NULL, NULL,
          CASE WHEN json_extract(t.input, '$.canvasQuestion.direct') = 1 THEN json_extract(t.input, '$.specialistWork.canvasSource') END, NULL, NULL, NULL, NULL, NULL, NULL, NULL
        FROM mission m JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
        WHERE m.project_id = ? AND json_type(t.input, '$.canvasQuestion.recipients') = 'array'
        UNION ALL
        SELECT t.id, r.answer, strftime('%Y-%m-%dT%H:%M:%fZ', coalesce(c.shared_at, r.updated_at) / 1000.0, 'unixepoch'),
          'handoff', t.specialist, m.id, m.title, json_extract(j.result, '$.leadProposal'), c.role_id, c.id,
          (SELECT json_group_object(d.option_index, d.mission_id) FROM mission_proposal_draft d WHERE d.source_task_id = t.id),
          CASE WHEN json_extract(t.input, '$.roundtableRequestId') IS NOT NULL THEN r.last_error END, NULL, NULL,
          CASE WHEN json_type(t.input, '$.canvasQuestion') = 'object' THEN m.id END,
          coalesce(json_extract(t.input, '$.specialistWork.canvasSource.canvasReference'), json_extract(t.input, '$.leadReview.canvasReference'),
            json_extract(t.input, '$.canvasReplyPlan.source.canvasReference')),
          json_type(j.input, '$.canvasReplyPlan') = 'object' AND json_type(t.input, '$.leadReview') = 'object',
          NULL, coalesce(c.role_id, json_extract(t.input, '$.specialistWork.roleId'), json_extract(t.input, '$.leadReview.roleId')),
          CASE WHEN json_type(t.input, '$.canvasQuestion') = 'object' THEN m.goal END,
          CASE WHEN json_extract(t.input, '$.canvasQuestion.leadTask') IS NOT NULL THEN json_object(
            'lead', json_extract(j.input, '$.specialistWork.delegatedTask.lead'),
            'assignment', json_extract(j.input, '$.specialistWork.delegatedTask.assignment'),
            'previous', json_extract(j.input, '$.specialistWork.delegatedTask.previous.author'),
            'previousId', json_extract(t.input, '$.canvasQuestion.previousTask'),
            'leadId', json_extract(t.input, '$.canvasQuestion.leadTask')) END,
          json_extract(t.input, '$.canvasTeamReview.comparisonId'), coalesce(j.result ->> '$.rehearsalLead', j.result ->> '$.kitLead'),
          CASE WHEN t.input ->> '$.specialistWork.suggestCrew' = 1 AND j.status = 'completed' AND j.answer = r.answer
            THEN j.result -> '$.crewSuggestion' END,
          ${confirmedReplyServiceSql}
        FROM mission m JOIN mission_task t ON t.mission_id = m.id JOIN mission_run r ON r.task_id = t.id
        LEFT JOIN local_job j ON j.id = r.delivery_id AND j.task_id = t.id AND j.provider = 'ollama'
        LEFT JOIN specialist_message c ON c.mission_id = m.id
        WHERE m.project_id = ? AND r.state = 'completed' AND r.answer IS NOT NULL
          AND (c.id IS NULL OR c.shared_at IS NOT NULL)
        ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?
        ) posts LEFT JOIN canvas_note n ON posts.kind = 'brief' AND n.brief_id = posts.id
        LEFT JOIN camera_discussion discussion ON (posts.kind='brief' AND discussion.brief_id=posts.id)
          OR discussion.mission_id=posts.mission_id
        LEFT JOIN camera_move saved ON saved.id=discussion.move AND saved.project_id=?
        LEFT JOIN reference_discussion ref ON (posts.kind='brief' AND ref.brief_id=posts.id)
          OR ref.mission_id=posts.mission_id
        LEFT JOIN shot_reference refs ON refs.id=ref.set_id AND refs.project_id=?
        LEFT JOIN recording_discussion review ON (posts.kind='brief' AND review.brief_id=posts.id)
          OR review.mission_id=posts.mission_id
        LEFT JOIN recording_edit rec ON rec.id=review.edit_id AND rec.project_id=?
        LEFT JOIN creative_discussion item ON item.project_id=? AND ((posts.kind='brief' AND item.brief_id=posts.id)
          OR item.mission_id=posts.mission_id)
        LEFT JOIN mission_task first ON first.mission_id = coalesce(posts.mission_id,
          CASE WHEN n.brief_id IS NOT NULL THEN (
            SELECT m.id FROM mission m JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
            WHERE m.brief_id = n.brief_id AND json_extract(t.input, '$.releaseObservation.briefId') = n.brief_id
          ) END) AND first.position = 1
        LEFT JOIN marketing_asset a ON a.project_id = ? AND a.id = json_extract(first.input, '$.copyReviewRequest.assetId')
        LEFT JOIN revision linked ON linked.project_id = ? AND linked.id = coalesce(
          json_extract(first.input, '$.releaseCheckIn.revisionId'), json_extract(first.input, '$.specialistWork.launch.revision.id'), a.revision_id)
        LEFT JOIN film_outcome_note f ON f.brief_id = n.brief_id
        LEFT JOIN revision v ON v.id = n.revision_id
        LEFT JOIN revision_web_build game ON game.revision_id = v.id AND n.source IN ('web', 'clip')
        ORDER BY posts.created_at DESC, posts.id DESC
      `).all(projectId, projectId, projectId, conversationPageSize + 1, offset, projectId, projectId, projectId, projectId, projectId, projectId);
      const durations = new Map();
      const recent = posts.slice(0, conversationPageSize).reverse().map(({ note_build, ...post }) => {
        if (post.observation_note && post.kind === 'handoff' && post.author === 'Main Studio Agent') {
          post.experiment = releaseExperiment(db, projectId, post.observation_note);
        }
        if (post.note_source === 'preview' && post.note_ms !== null) {
          const id = post.note_revision;
          if (!durations.has(id)) durations.set(id, content.recutDuration(projectId, id));
          if (post.note_ms < durations.get(id)) return { ...post, canRecut: true };
        }
        return note_build && editablePrototype(JSON.parse(note_build)) ? { ...post, canRevise: true } : post;
      });
      return { page, recent, hasOlder: posts.length > conversationPageSize };
    },
    projectDetails(id) {
      const saved = project(id);
      const listedTargets = db.prepare(`SELECT child.revision_id FROM listing l JOIN release_target d ON d.release_id = l.release_id
        JOIN release child ON child.id = d.target_release_id WHERE l.project_id = ?`).all(id).map(row => row.revision_id);
      return {
        project: saved,
        idea: studioIdea(id),
        productionOrigin: production.origin(id),
        productionPlan: production.latest(id),
        workingTitle: production.workingTitle(id),
        workingHistory: canvasVersions.history(id),
        creatorProfileId: creators.byName(saved.creator).id,
        revisions: db.prepare(`
          SELECT v.*, w.decision, w.reviewer, w.evidence, w.created_at AS reviewed_at, m.title AS mission_title, d.id AS listing_draft_id,
            t.evidence AS editor_test,
            (SELECT json_object('state', i.state, 'message', i.message, 'mission_id', i.mission_id, 'active', s.active)
             FROM automatic_council_intake i JOIN execution_scope s ON s.id = i.scope_id WHERE i.revision_id = v.id) AS automatic_council,
            (SELECT c.checked_at FROM release r JOIN release_apple_check c ON c.release_id = r.id
             WHERE r.revision_id = v.id ORDER BY r.created_at DESC, r.rowid DESC LIMIT 1) AS ios_checked_at,
            (SELECT c.checked_at FROM release r JOIN release_play_check c ON c.release_id = r.id
             WHERE r.revision_id = v.id ORDER BY r.created_at DESC, r.rowid DESC LIMIT 1) AS play_checked_at,
            (SELECT json_extract(b.build, '$.provenance') FROM revision_web_build b WHERE b.revision_id = v.id) AS browser_build,
            (SELECT json_extract(b.build, '$.modelTrial') FROM revision_web_build b WHERE b.revision_id = v.id) AS model_trial,
            (SELECT w.source||'/direct/'||w.id FROM revision_web_build b JOIN location_walk w
              ON w.id=b.build->>'$.locationGame.walk' AND w.digest=b.build->>'$.locationGame.digest'
              JOIN connected_place c ON c.id=w.source AND c.project_id=v.project_id
              WHERE b.revision_id=v.id AND b.build->>'$.provenance.source'='location-game') AS walk_route,
            (SELECT w.id FROM revision_web_build b JOIN splat_walk w
              ON w.id = json_extract(b.build, '$.scanGame.walk') AND w.project_id = v.project_id
              WHERE b.revision_id = v.id) AS scan_walk,
            (SELECT o.id FROM revision_web_build b JOIN opening_title o
              ON o.id=b.build->>'$.openingGame.id' AND o.proof=b.build->>'$.openingGame.proof'
              WHERE o.project_id=v.project_id AND b.revision_id=v.id
                AND b.build->>'$.provenance.source'='title-game') AS opening_id,
            (SELECT take FROM level_build WHERE revision_id = v.id) AS level_version,
            (SELECT o.workflow||'/output/'||o.id||'/meet?version='||c.id FROM character_visit c
             JOIN workflow_output o ON o.id=c.output AND o.project_id=c.project_id
             WHERE c.revision_id=v.id AND c.project_id=v.project_id) AS visit_source,
            (SELECT take FROM encounter_build WHERE revision_id = v.id) AS encounter_version,
            (SELECT version_id FROM system_build WHERE revision_id = v.id) AS system_version,
            (SELECT json_extract(b.build, '$.playableFilm.screening.draftVersion') FROM revision_web_build b WHERE b.revision_id = v.id) AS screened_draft,
            (SELECT json_object('total', count(*), 'average', avg(a.score)) FROM release_rating a
             WHERE a.revision_id = v.id GROUP BY a.revision_id) AS public_rating,
            EXISTS(SELECT 1 FROM revision_preview s WHERE s.revision_id = v.id) AS hasPreview,
            (SELECT json_array_length(c.snapshot, '$.characters') FROM revision_characters c WHERE c.revision_id = v.id) AS npcCount,
            EXISTS(SELECT 1 FROM revision_characters c WHERE c.revision_id = v.id AND json_extract(c.snapshot, '$.publicDialogue') IS NOT NULL) AS publicDialogue,
            EXISTS(SELECT 1 FROM revision_preview s WHERE s.revision_id = v.id AND s.hosted = 1) AS hasHostedVideo,
            EXISTS(SELECT 1 FROM revision_web_build b WHERE b.revision_id = v.id) AS hasWebBuild,
            EXISTS(SELECT 1 FROM revision_web_build b WHERE b.revision_id = v.id AND json_type(b.build, '$.playableFilm') = 'object') AS hasPlayableFilm,
            EXISTS(SELECT 1 FROM release r WHERE r.revision_id = v.id) AS published,
            ${activeHold('v.id')} IS NOT NULL AS held,
            (SELECT r.revision_id FROM listing l JOIN release r ON r.id = l.release_id WHERE l.project_id = v.project_id) = v.id AS current
          FROM revision v LEFT JOIN review w ON w.revision_id = v.id LEFT JOIN mission m ON m.id = v.mission_id
          LEFT JOIN revision_editor_test t ON t.revision_id = v.id
          LEFT JOIN listing_draft d ON d.revision_id = v.id
          WHERE v.project_id = ? ORDER BY v.created_at DESC, v.rowid DESC
        `).all(id).map(({ build_evidence, editor_test, browser_build, model_trial, screened_draft, public_rating, automatic_council, ...revision }) => {
          const buildEvidence = build_evidence === null ? null : JSON.parse(build_evidence);
          return { ...withReleaseDetails(revision), buildEvidence, listedTarget: listedTargets.includes(revision.id),
            ...(public_rating && { rating: JSON.parse(public_rating) }),
            ...(buildEvidence?.kind === 'android-bundle' && { googlePlayTests: db.prepare(`SELECT track, checked_at, version_code, upload_sha256, opt_in_url
              FROM revision_play_test WHERE revision_id = ? AND version_code = ? AND upload_sha256 = ?
              ORDER BY checked_at DESC, track`).all(revision.id, buildEvidence.versionCode, buildEvidence.bundle.sha256) }),
            ...((buildEvidence?.kind === 'android-apk' || buildEvidence?.kind === 'android-bundle') &&
              { androidStartupChecks: listAndroidStartupChecks(db, id, revision.id, buildEvidence) }),
            editorTest: editor_test === null ? null : JSON.parse(editor_test),
            ...((buildEvidence?.kind === 'portable-engine' || buildEvidence?.engine === 'godot') &&
              { desktopStartupChecks: listDesktopStartupChecks(db, id, revision.id, buildEvidence) }),
            ...(browser_build !== null && { browserBuild: JSON.parse(browser_build) }),
            ...(model_trial !== null && { modelTrial: JSON.parse(model_trial) }),
            ...(screened_draft !== null && { filmScreening: filmScreeningStatus(id, revision.id, webBuild(revision.id)) }),
            ...(automatic_council && { automaticCouncil: JSON.parse(automatic_council) }) };
        }),
        listing: db.prepare(`SELECT l.release_id, ${activeHold('r.revision_id')} IS NOT NULL AS held
          FROM listing l JOIN release r ON r.id = l.release_id WHERE l.project_id = ?`).get(id),
        lastRestoreId: lastRestoreId(id),
        listedTargets,
        feedback: db.prepare(`
          SELECT f.id, f.note, f.created_at, v.label, t.position_ms, COALESCE(d.kind, 'general') AS kind,
            parent.feedback_id AS previous_report, latest.created_at AS answered_at,
            latest.report_id AS repeat_report, answer.label AS answered_revision,
            COALESCE(d.steps, '') AS steps, COALESCE(d.expected, '') AS expected, d.finding_id,
            EXISTS(SELECT 1 FROM feedback_followup s WHERE s.feedback_id = f.id) AS followed FROM feedback f
          JOIN release r ON r.id = f.release_id JOIN revision v ON v.id = r.revision_id
          LEFT JOIN feedback_detail d ON d.feedback_id = f.id
          LEFT JOIN film_feedback_time t ON t.feedback_id = f.id
          LEFT JOIN feedback_result parent ON parent.report_id = f.id
          LEFT JOIN feedback_result latest ON latest.rowid = (
            SELECT max(rowid) FROM feedback_result result WHERE result.feedback_id = f.id)
          LEFT JOIN release revised ON revised.id = latest.release_id
          LEFT JOIN revision answer ON answer.id = revised.revision_id
          WHERE r.project_id = ? ORDER BY COALESCE(latest.created_at, f.created_at) DESC, f.rowid DESC
        `).all(id)
      };
    },
    saveCutScreening(projectId,id,fields,verified){
      return write(()=>{
        if(!['private','release'].includes(fields.use))throw new StudioError('Choose where this video can be used.');
        const film=content.screeningSource(projectId,id,fields);
        if(!isDeepStrictEqual(film,verified))throw new StudioError('The render changed. Check the latest version.',409);
        return insertRevision(projectId,{label:fields.label,notes:fields.notes,missionId:film.mission_id,destination:'watch'},
          null,film.preview,null,null,{hostVideo:fields.use==='release',captionTrack:film.captions});
      });
    },
    addRevision(...args) {
      return write(() => insertRevision(...args));
    },
    saveStoryEdit(projectId, fields, build, story) {
      return write(() => {
        const parent = build.storyEdit.revisionId;
        const previous = revision(projectId, parent);
        const source = { kind: 'game', id: parent, version: webBuildFingerprint(webBuild(parent)) };
        const id = insertRevision(projectId, { label: fields.label, destination: 'browser',
          notes: `Illustrated game edited from ${previous.label}. Playtest this version separately.` }, null, null, build);
        rehearsalSaves.record(projectId, source, fields, id, story);
        return id;
      });
    },
    outcomeRevision(projectId, renderId) {
      return db.prepare(`SELECT v.id FROM screening_assembly s JOIN revision v ON v.id = s.revision_id
        WHERE s.render_id = ? AND v.project_id = ?`).get(renderId, projectId)?.id;
    },
    saveOutcomeRevision(projectId, renderId, build) {
      return write(() => {
        if (this.outcomeRevision(projectId, renderId)) throw new StudioError('Reopen the saved comparison for this render.', 409);
        const id = insertRevision(projectId, { label: 'Revised scene · ' + renderId.slice(0, 8), destination: 'browser',
          notes: 'One scene replaced in a private copy of the screened movie.' }, null, null, build);
        db.prepare('INSERT INTO screening_assembly VALUES (?, ?)').run(renderId, id);
        return id;
      });
    },
    setReleaseDestination(projectId, revisionId, input) {
      write(() => {
        const saved = revision(projectId, revisionId);
        const evidence = JSON.parse(saved.build_evidence);
        if (isPrivateIOSPackage(evidence)) throw new StudioError('Add a separate App Store Connect revision for distribution.', 409);
        if (saved.url || webBuild(revisionId) || hostedVideo(revisionId) || evidence?.hostedPackage) {
          throw new StudioError('This revision already has a release destination.', 409);
        }
        if (evidence?.kind === 'android-bundle' && input.destination !== 'store') {
          throw new StudioError('Choose View storefront for a private Android App Bundle.');
        }
        const ios = evidence?.kind === 'apple-distribution' ? evidence : null;
        if (ios && input.destination !== 'store') throw new StudioError('Choose View storefront for App Store Connect build evidence.');
        const url = checkedDestination(input.url, evidence);
        db.prepare('UPDATE revision SET destination = ?, url = ? WHERE id = ?')
          .run(choice(input.destination, destinations, 'destination type'), url, revisionId);
      });
    },
    saveReleaseDetails(projectId, revisionId, input) {
      const details = parseReleaseDetails(input);
      write(() => {
        revision(projectId, revisionId);
        if (db.prepare('SELECT 1 FROM release WHERE revision_id = ?').get(revisionId)) {
          throw new StudioError('Release details are locked after publication. Add a new revision to publish updated details.', 409);
        }
        db.prepare('UPDATE revision SET release_details = ? WHERE id = ?').run(details, revisionId);
      });
    },
    review(projectId, revisionId, input) {
      return write(() => {
        revision(projectId, revisionId);
        const retest = workbench.releaseSource(projectId, revisionId, input);
        if (db.prepare('SELECT revision_id FROM review WHERE revision_id = ?').get(revisionId)) {
          throw new StudioError('That revision has a recorded review. Submit a new revision for another decision.', 409);
        }
        db.prepare('INSERT INTO review VALUES (?, ?, ?, ?, ?)').run(revisionId,
          choice(input.decision, { accepted: true, changes: true }, 'review decision'),
          required(input.reviewer, 'Reviewer name', 100), required(input.evidence, 'Review evidence', 3000), now());
        return retest;
      });
    },
    setWebDownload(projectId, revisionId, enabled) {
      write(() => {
        revision(projectId, revisionId);
        if (!webBuild(revisionId)) throw new StudioError('This revision has no browser build to offer.', 409);
        if (enabled) publication(projectId, revisionId);
        db.prepare('UPDATE revision SET web_download = ? WHERE project_id = ? AND id = ?')
          .run(Number(enabled), projectId, revisionId);
      });
    },
    setPublicDialogue(projectId, revisionId, enabled) {
      write(() => {
        revision(projectId, revisionId);
        if (enabled) {
          publication(projectId, revisionId);
          if (project(projectId).media !== 'game' || !webBuild(revisionId)) {
            throw new StudioError('Choose an accepted browser game revision for public live dialogue.', 409);
          }
        }
        npcCards.setPublic(revisionId, enabled);
      });
    },
    releaseHistory(projectId, number) {
      const saved = project(projectId);
      const current = db.prepare('SELECT release_id FROM listing WHERE project_id = ?').get(projectId);
      const page = Number.isSafeInteger(number) && number > 0 && number <= 10000 ? number : 1;
      const limit = 20;
      const rows = db.prepare(`SELECT r.id, v.label, r.created_at, r.withdrawn_at, ${activeHold('v.id')} IS NOT NULL AS held
        FROM release r JOIN revision v ON v.id = r.revision_id WHERE r.project_id = ? AND ${mainRelease}
        ORDER BY r.rowid DESC LIMIT ? OFFSET ?`).all(projectId, limit + 1, (page - 1) * limit);
      const releases = rows.slice(0, limit).map(item => ({ ...item, targets: originalTargets(item.id) }));
      const restorations = db.prepare(`SELECT a.created_at, a.reason, a.from_release_id, a.to_release_id,
        old_revision.label AS from_label, new_revision.label AS to_label FROM release_restore a
        JOIN release old_release ON old_release.id = a.from_release_id JOIN revision old_revision ON old_revision.id = old_release.revision_id
        JOIN release new_release ON new_release.id = a.to_release_id JOIN revision new_revision ON new_revision.id = new_release.revision_id
        WHERE a.project_id = ? ORDER BY a.rowid DESC LIMIT 20`).all(projectId);
      return { project: saved, currentId: current?.release_id, lastRestoreId: lastRestoreId(projectId),
        releases, restorations, number: page, hasNext: rows.length > limit };
    },
    restoreReleasePlan,
    restoreRelease(projectId, input, checks) {
      return write(() => {
        const plan = restoreReleasePlan(projectId, input);
        const receipts = plan.releases.flatMap(item => {
          checkCover(item.revisionId, checks.get(item.id)?.coverKey);
          const checked = checkedPublication(item, checks.get(item.id));
          return checked.apple || checked.play ? [{ releaseId: item.id, ...checked }] : [];
        });
        const id = randomUUID();
        db.prepare('INSERT INTO release_restore VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run(id, projectId, plan.currentId, plan.releases[0].id, plan.reason, JSON.stringify(receipts), now());
        db.prepare('UPDATE listing SET release_id = ? WHERE project_id = ?').run(plan.releases[0].id, projectId);
        return id;
      });
    },
    publish(projectId, revisionId, { appleCheck, playCheck, coverKey, targetRevisionIds, targetChecks,
      expectedReleaseId, expectedRestoreId, listingReviewKey, listingDraftId } = {}) {
      return write(() => {
        const primary = publication(projectId, revisionId);
        if (listingDraftId !== undefined) {
          const draft = checkListingDraft(projectId, revisionId, listingDraftId);
          if (!draft || draft.reviewKey !== listingReviewKey) {
            throw new StudioError('Review and save the updated release draft before publishing.', 409);
          }
          removeListingDraft(revisionId);
        }
        if (listingReviewKey !== undefined && listingPreview(projectId, revisionId, targetRevisionIds).reviewKey !== listingReviewKey) {
          throw new StudioError('The listing preview changed. Review the current listing before publishing.', 409);
        }
        checkCover(revisionId, coverKey);
        const primaryChecks = checkedPublication(primary, { appleCheck, playCheck });
        const current = db.prepare(`
          SELECT r.id, r.revision_id FROM listing l JOIN release r ON r.id = l.release_id WHERE l.project_id = ?
        `).get(projectId);
        if (current?.revision_id === revisionId && targetRevisionIds === undefined) return current.id;
        const targets = publicationTargets(projectId, revisionId, primary, targetRevisionIds ?? []).map(item => {
          const checks = targetChecks?.get(item.revisionId);
          checkCover(item.revisionId, checks?.coverKey);
          return { ...item, checks: checkedPublication(item, checks) };
        });
        if (current?.revision_id === revisionId) {
          const saved = db.prepare(`SELECT r.revision_id FROM release_target d JOIN release r ON r.id = d.target_release_id
            WHERE d.release_id = ? ORDER BY r.revision_id`).all(current.id).map(row => row.revision_id);
          if (isDeepStrictEqual(saved, targets.map(item => item.revisionId).sort())) return current.id;
        }
        if ((expectedReleaseId !== undefined && expectedReleaseId !== (current?.id ?? '')) ||
            (expectedRestoreId !== undefined && expectedRestoreId !== lastRestoreId(projectId))) {
          throw new StudioError('The current listing changed. Reopen the revision to review its release destinations.', 409);
        }

        const createdAt = now();
        const insert = db.prepare('INSERT INTO release (id, project_id, revision_id, created_at) VALUES (?, ?, ?, ?)');
        function addRelease(revisionId, { apple, play }) {
          const id = randomUUID();
          insert.run(id, projectId, revisionId, createdAt);
          if (apple) db.prepare('INSERT INTO release_apple_check VALUES (?, ?, ?, ?)')
            .run(id, apple.checkedAt, apple.distributionId, apple.state);
          if (play) db.prepare('INSERT INTO release_play_check VALUES (?, ?, ?, ?, ?)')
            .run(id, play.checkedAt, play.track, play.versionCode, play.sha256);
          return id;
        }
        const id = addRelease(revisionId, primaryChecks);
        const link = db.prepare('INSERT INTO release_target (release_id, target_release_id, platform) VALUES (?, ?, ?)');
        for (const item of targets) link.run(id, addRelease(item.revisionId, item.checks), item.target.platform);
        db.prepare(`
          INSERT INTO listing VALUES (?, ?) ON CONFLICT (project_id) DO UPDATE SET release_id = excluded.release_id
        `).run(projectId, id);
        return id;
      });
    },
    withdraw(projectId, expectedRelease, expectedRestoreId) {
      write(() => {
        if ((expectedRestoreId !== undefined && expectedRestoreId !== lastRestoreId(projectId)) ||
            !db.prepare('DELETE FROM listing WHERE project_id = ? AND release_id = ?').run(projectId, expectedRelease).changes) {
          throw new StudioError('The listing changed. Refresh Studio before withdrawing it.', 409);
        }
        db.prepare('UPDATE release SET withdrawn_at = ? WHERE project_id = ? AND withdrawn_at IS NULL').run(now(), projectId);
      });
    },
    catalog({ filter = '', search = '', creator = '', sort = 'newest', following = '', genre = '', platform = '' } = {}) {
      const filtered = `${catalogReleases}
        AND (? = '' OR p.media = ?) AND (? = '' OR p.creator = ?)
        AND ${followingFilter}
        AND (? = '' OR json_extract(v.release_details, '$.genre') = ?)
        AND (? = '' OR EXISTS(SELECT 1 FROM json_each(v.release_details, '$.platforms') WHERE value = ?)
          OR (json_extract(v.build_evidence, '$.hostedPackage') = 1 AND json_extract(v.build_evidence, '$.platform') = ?)
          OR EXISTS(SELECT 1 FROM release_target d JOIN release child ON child.id = d.target_release_id
            JOIN revision target ON target.id = child.revision_id WHERE d.release_id = r.id AND child.withdrawn_at IS NULL
              AND ${activeHold('target.id')} IS NULL AND d.platform = ?))
        AND (? = '' OR instr(lower(p.title || ' ' || p.creator || ' ' || p.description), lower(?)) > 0)`;
      const params = [filter, filter, creator, creator, following, following, following, genre, genre,
        platform, platform, platform, platform, search, search];
      if (sort === 'trending') {
        return db.prepare(`
          WITH trends AS MATERIALIZED (
            SELECT r.id, r.created_at, r.rowid AS position, (
              SELECT sum(CASE WHEN a.day >= ${currentActivityWeek} THEN a.total ELSE -a.total END)
              FROM release_activity_daily a WHERE a.release_id = r.id AND a.kind = 'open'
                AND a.day BETWEEN date('now', '-13 days') AND date('now')
            ) AS increase
            FROM release r
            WHERE r.id IN (SELECT id FROM (${filtered}))
          )
          SELECT entry.*, t.increase FROM trends t JOIN (${readRelease}) entry ON entry.id = t.id
          WHERE t.increase > 0 ORDER BY t.increase DESC, t.created_at DESC, t.position DESC LIMIT 100
        `).all(...params).map(withReleaseDetails);
      }
      return db.prepare(`${filtered}
        ORDER BY CASE ? WHEN 'opened' THEN (SELECT COALESCE(sum(a.total), 0) FROM release_activity_daily a
          WHERE a.release_id = r.id AND a.kind = 'open' AND a.day BETWEEN ${currentActivityWeek} AND date('now'))
          WHEN 'votes' THEN (SELECT count(*) FROM community_vote c WHERE c.project_id = p.id) ELSE 0 END DESC,
          r.created_at DESC, r.rowid DESC LIMIT 100
      `).all(...params, sort).map(withReleaseDetails);
    },
    releaseRecommendations(entry, primaryTarget, additionalTargets) {
      const platforms = new Set(entry.releaseDetails?.platforms ?? []);
      if (entry.hasWebBuild) platforms.add('web');
      if (primaryTarget) platforms.add(primaryTarget.platform);
      for (const target of additionalTargets) platforms.add(target.platform);
      const creator = db.prepare(`${catalogReleases} AND p.id <> ? AND cp.id = ?
        ORDER BY r.created_at DESC, r.rowid DESC LIMIT 3`).all(entry.project_id, entry.creator_id).map(withReleaseDetails);
      const related = db.prepare(`${catalogReleases} AND p.id <> ? AND cp.id <> ? AND p.media = ?
        ORDER BY coalesce(json_extract(v.release_details, '$.genre') = ?, 0) DESC,
          EXISTS (
            SELECT 1 FROM json_each(?) source WHERE
              EXISTS (SELECT 1 FROM json_each(v.release_details, '$.platforms') declared WHERE declared.value = source.value)
              OR (source.value = 'web' AND EXISTS (SELECT 1 FROM revision_web_build b WHERE b.revision_id = v.id))
              OR (json_extract(v.build_evidence, '$.hostedPackage') = 1 AND json_extract(v.build_evidence, '$.platform') = source.value)
              OR (source.value = 'ios' AND EXISTS (SELECT 1 FROM release_apple_check a WHERE a.release_id = r.id))
              OR (source.value = 'android' AND EXISTS (SELECT 1 FROM release_play_check a WHERE a.release_id = r.id))
              OR (source.value = 'steam' AND v.destination = 'store' AND v.url LIKE 'https://store.steampowered.com/app/%')
              OR EXISTS (SELECT 1 FROM release_target d JOIN release child ON child.id = d.target_release_id
                WHERE d.release_id = r.id AND d.platform = source.value AND child.withdrawn_at IS NULL
                  AND ${activeHold('child.revision_id')} IS NULL)
          ) DESC,
          r.created_at DESC, r.rowid DESC LIMIT 4`).all(entry.project_id, entry.creator_id, entry.media,
        entry.releaseDetails?.genre ?? null, JSON.stringify([...platforms])).map(withReleaseDetails);
      return { creator, related };
    },
    creatorLeaderboard() {
      return db.prepare(`
        SELECT entry.creator_id AS id, entry.creator AS name, count(*) AS upvotes,
          rank() OVER (ORDER BY count(*) DESC) AS rank
        FROM (${catalogReleases}) entry JOIN community_vote vote ON vote.project_id = entry.project_id
        GROUP BY entry.creator_id, entry.creator
        ORDER BY rank, name COLLATE NOCASE, id LIMIT 50
      `).all();
    },
    release,
    addFeedback(releaseId, feedback, accountId) {
      return write(() => insertFeedback(releaseId, feedback, accountId));
    }
  };
}
