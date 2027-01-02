import { blenderSpecialist } from './blender-runner.mjs';
import { blenderModelSpecialist } from './blender-model-runner.mjs';
import { kimodoSpecialist } from './kimodo-runner.mjs';
import { motionbricksSpecialist } from './motionbricks-runner.mjs';
import { nedoSpecialist } from './nedo-runner.mjs';
import { browserBuildSpecialist } from './browser-build-runner.mjs';
import { browserQaSpecialist } from './browser-qa-plan.mjs';
import { storyRuns } from './story-playtest.mjs';
import { courierRuns } from './sky-courier.mjs';
import { godotSpecialist } from './godot-runner.mjs';
import { editorSpecialists } from './editor-tests.mjs';
import { desktopStartupSpecialist } from './desktop-startup.mjs';
import { androidStartupSpecialist } from './android-startup.mjs';
import { ffmpegSpecialist } from './film-runner.mjs';
import { filmAssemblySpecialist } from './playable-film.mjs';
import { leadReviewTeam, roundtableSeat, studioLead } from './lead-review.mjs';
import { validateShortlist } from './source-coordinator.mjs';
import { localTextSpecialists } from './local-text-runner.mjs';
import { isSubscription, ProviderError } from './subscriptions/host.mjs';
import { councilSeats, councilSpecialist } from './review-council.mjs';
import { sourceSpecialist } from './source-review.mjs';
import { findSpecialist, specialistConsultant } from './specialist-roster.mjs';
import { StudioError } from './studio-fields.mjs';
import { voiceSpecialist } from './voice-runner.mjs';
import { soundSpecialist } from './earshot-runner.mjs';
import { musicSpecialist } from './lyria-runner.mjs';
import { tripoSpecialist } from './tripo-runner.mjs';
import { sorceressSpecialist } from './sorceress-runner.mjs';
import { googleImageSpecialist } from './google-image-runner.mjs';
import { genieSpecialist } from './genie-runner.mjs';
import { higgsfieldSpecialist } from './higgsfield-runner.mjs';
import { portableSpecialist } from './portable-engine.mjs';
import { unityBuildSpecialist } from './unity-desktop.mjs';
import { unrealBuildSpecialist } from './unreal-desktop.mjs';
import { buildWorkerPrefix } from './build-network.mjs';
import { modelTrialSpecialist } from './model-trial.mjs';

export function createProductionRunner({ openBot, godot, localText, unity, unreal, ffmpeg, filmAssembly, blender, blenderModel, kimodo, motionbricks, nedoRunner, voice, sound, music, tripo, higgsfield, sorceress, googleImage, genieWorld,
  sourceReview, browserBuild, browserQa, portableEngine, networkBuild, modelTrial, desktopStartup, androidStartup }) {
  const local = new Map([
    [godotSpecialist.id, { specialist: godotSpecialist, runner: godot }],
    [editorSpecialists.unity.id, { specialist: editorSpecialists.unity, runner: unity }],
    [editorSpecialists.unreal.id, { specialist: editorSpecialists.unreal, runner: unreal }],
    [ffmpegSpecialist.id, { specialist: ffmpegSpecialist, runner: ffmpeg }],
    [filmAssemblySpecialist.id, { specialist: filmAssemblySpecialist, runner: filmAssembly }],
    [blenderSpecialist.id, { specialist: blenderSpecialist, runner: blender }],
    [blenderModelSpecialist.id, { specialist: blenderModelSpecialist, runner: blenderModel }],
    [kimodoSpecialist.id, { specialist: kimodoSpecialist, runner: kimodo }],
    [motionbricksSpecialist.id, { specialist: motionbricksSpecialist, runner: motionbricks }],
    [nedoSpecialist.id, { specialist: nedoSpecialist, runner: nedoRunner }],
    [voiceSpecialist.id, { specialist: voiceSpecialist, runner: voice }],
    [soundSpecialist.id, { specialist: soundSpecialist, runner: sound }],
    [musicSpecialist.id, { specialist: musicSpecialist, runner: music }],
    [tripoSpecialist.id, { specialist: tripoSpecialist, runner: tripo }],
    [sorceressSpecialist.id, { specialist: sorceressSpecialist, runner: sorceress }],
    [googleImageSpecialist.id, { specialist: googleImageSpecialist, runner: googleImage }],
    [genieSpecialist.id, { specialist: genieSpecialist, runner: genieWorld }],
    [higgsfieldSpecialist.id, { specialist: higgsfieldSpecialist, runner: higgsfield }],
    [sourceSpecialist.id, { specialist: sourceSpecialist, runner: sourceReview }],
    [browserBuildSpecialist.id, { specialist: browserBuildSpecialist, runner: browserBuild }],
    [modelTrialSpecialist.id, { specialist: modelTrialSpecialist, runner: modelTrial }],
    [browserQaSpecialist.id, { specialist: browserQaSpecialist, runner: browserQa }],
    [desktopStartupSpecialist.id, { specialist: desktopStartupSpecialist, runner: desktopStartup }],
    [androidStartupSpecialist.id, { specialist: androidStartupSpecialist, runner: androidStartup }],
    [portableSpecialist.id, { specialist: portableSpecialist, runner: portableEngine?.hasPortableTools ? portableEngine : undefined }],
    [unityBuildSpecialist.id, { specialist: unityBuildSpecialist, runner: portableEngine?.canBuildUnity ? portableEngine : undefined }],
    [unrealBuildSpecialist.id, { specialist: unrealBuildSpecialist, runner: portableEngine?.canBuildUnreal ? portableEngine : undefined }],
    ...((networkBuild?.specialists ?? []).map(specialist => [specialist.id, { specialist, runner: networkBuild }])),
    ...localTextSpecialists.map(specialist => [specialist.id, { specialist, runner: localText }])
  ]);

  function proposalBuild(task, workspace) {
    const { agentId, action } = task;
    const entry = local.get(agentId);
    if (!entry?.runner || !entry.specialist.actions.includes(action)) return null;
    if (agentId === portableSpecialist.id) return async () => ({ portable: await portableEngine.draft(workspace, [action]) });
    if (agentId === unityBuildSpecialist.id) return async () => ({ portable: await portableEngine.draftUnity(workspace) });
    if (agentId === unrealBuildSpecialist.id) return async () => ({ portable: await portableEngine.draftUnreal(workspace) });
    if (networkBuild && entry.runner === networkBuild && networkBuild.options(workspace, [agentId]).length) {
      return () => networkBuild.draft(agentId, workspace, undefined, [action]);
    }
    return null;
  }

  function roundtableDesktopPipelineAgent({ agentId, action }, workspace) {
    if (agentId === godotSpecialist.id) return action === 'build' && typeof godot?.freezeDesktop === 'function';
    const entry = local.get(agentId);
    if (networkBuild && entry?.runner === networkBuild) {
      return action === 'build' && networkBuild.options(workspace, [agentId]).length > 0;
    }
    return [portableSpecialist.id, unityBuildSpecialist.id, unrealBuildSpecialist.id].includes(agentId) &&
      Boolean(entry?.runner && entry.specialist.actions.includes(action));
  }

  function roundtablePipelineAgent(task, workspace, target) {
    if (target === 'desktop') return roundtableDesktopPipelineAgent(task, workspace);
    const { agentId, action } = task;
    if (target === 'film') return agentId === ffmpegSpecialist.id && action === 'render' && Boolean(ffmpeg);
    if (target === 'android') return agentId === godotSpecialist.id && action === 'build' && typeof godot?.freezeAndroid === 'function';
    if (agentId === godotSpecialist.id) return action === 'build' && typeof godot?.freezeWeb === 'function';
    if (agentId === browserBuildSpecialist.id) return action === 'build' && typeof browserBuild?.freeze === 'function';
    if (target === 'browser') return action === 'build' && (
      (agentId === portableSpecialist.id && Boolean(portableEngine?.canBuildWeb)) ||
      (networkBuild?.canBuildWeb && networkBuild.options(workspace, [agentId]).length > 0));
    return roundtableDesktopPipelineAgent(task, workspace);
  }

  function runnerFor(agentId, action, input) {
    const entry = local.get(agentId);
    if (!entry && typeof agentId === 'string' && agentId.startsWith(buildWorkerPrefix)) {
      throw new StudioError('This build worker is no longer configured.', 409);
    }
    if (!entry) return openBot;
    if (!entry.runner) throw new StudioError(`${entry.specialist.name} is disabled on this host.`);
    if (action && !entry.specialist.actions.includes(action)) {
      throw new StudioError(`${entry.specialist.name} supports ${entry.specialist.actions.join(' and ')} tasks.`);
    }
    if (agentId === godotSpecialist.id && input?.researchTrial && (!godot.desktopPlatform ||
        action !== 'test' || input.smokeReplay?.platform !== godot.desktopPlatform)) {
      throw new StudioError('Enable staged Godot tests on the original host platform.', 409);
    }
    if (agentId === godotSpecialist.id && input?.controlTrial && (!godot.canCheckControls || action !== 'test')) {
      throw new StudioError('Enable the local Godot worker for the input sample.', 409);
    }
    if (agentId === godotSpecialist.id && (input?.syncReview || input?.performanceCheck) &&
        (!godot.canMeasure || action !== 'test' || !input.syncReview?.runtime || !input.performanceCheck)) {
      throw new StudioError('Enable the local Godot worker for a silent performance test.', 409);
    }
    if (agentId === godotSpecialist.id && action === 'improve' && !input?.tuning && !input?.scenePlacement) {
      throw new StudioError('Draft a scene placement or use a completed tuning proposal for the Godot edit.');
    }
    if (agentId === godotSpecialist.id && action === 'build' && input?.androidBuild && !godot.canBuildAndroid) {
      throw new StudioError('Configure the Android SDK and dedicated emulator on the local Godot worker.', 409);
    }
    if (input?.playerGame && (agentId !== godotSpecialist.id || action !== 'build' ||
        !(input.godotWeb ? godot?.freezePlayerWeb : input.godotPackage?.platform === 'android' ? godot?.freezePlayerAndroid : godot?.freezePlayerGame))) {
      throw new StudioError('Configure local Godot player builds on this host.', 409);
    }
    if (agentId === godotSpecialist.id && action === 'build' && input?.godotWeb && !godot.canBuildWeb) {
      throw new StudioError('Configure browser export storage on the local Godot worker.', 409);
    }
    if (agentId === ffmpegSpecialist.id && action === 'render' && !(ffmpeg.canRehearseShot && input?.shotPreview?.plan) &&
      !((ffmpeg.canStage && (input?.animatic?.shots?.length || (input?.planStage && input.stageShots?.length))) || input?.comparisonVideo?.sources?.length === 2 ||
        ((input?.cutId || input?.editScan) && input.clips?.length) || input?.editRender ||
        (ffmpeg.promoReady && input?.promo?.preview?.sha256 && input.promo.formats?.includes(input.format)) ||
        (input?.editTiming?.mode === 'captions' && input.editTiming.captions?.sha256) ||
        (input?.editTiming?.mode === 'speech' && ffmpeg.speechModel && input.editTiming.model?.digest) ||
        (ffmpeg.speechModel && input?.transcription?.preview?.sha256 && input.transcription.model?.digest) ||
        ((input?.playableTeaser?.source?.moment === 'cut' ? ffmpeg.canRenderFilmTeaser : ffmpeg.canRenderPlayableTeaser)
          && input?.playableTeaser?.source?.file))) {
      throw new StudioError('Draft the FFmpeg task from a saved cut, comparison or playable film.');
    }
    if (agentId === filmAssemblySpecialist.id && input?.characterScene?.recordings && !filmAssembly?.canSpeak) {
      throw new StudioError('Enable local FFmpeg for dialogue or choose text only for all three lines.', 409);
    }
    if (agentId === filmAssemblySpecialist.id && action === 'build' && !input?.filmScreening?.graph?.scenes?.length &&
        !(input?.radioFilm?.scene?.preview?.sha256 && input.radioFilm.story?.routes?.length === 3) &&
        !(input?.characterScene?.take && input.characterScene.story?.routes?.length === 2)) {
      throw new StudioError('Draft Film Assembly from a saved playable film or character performance.');
    }
    if (agentId === blenderSpecialist.id && action === 'render' && !input?.blenderShot?.source?.version_id) {
      throw new StudioError('Draft the Blender task from a pinned shot in Content Studio.');
    }
    if (agentId === blenderModelSpecialist.id && action === 'build' && !input?.blenderModel?.source?.version_id) {
      throw new StudioError('Draft the Blender Build Specialist’s task from a pinned model source.');
    }
    if (agentId === voiceSpecialist.id && action === 'render') voice.validate(input?.voiceTake);
    if (agentId === kimodoSpecialist.id && action === 'build') kimodo.validate(input?.kimodoMotion);
    if (agentId === motionbricksSpecialist.id && action === 'build') motionbricks.validate(input?.motionbricksTransition);
    if (agentId === nedoSpecialist.id && action === 'build') nedoRunner.validate(input?.nedoSimulation);
    if (agentId === soundSpecialist.id && action === 'render') sound.validate(input?.soundCue);
    if (agentId === musicSpecialist.id && action === 'render') music.validate(input?.musicCue);
    if (agentId === tripoSpecialist.id && action === 'build') tripo.validate(input?.tripoModel);
    if (agentId === sorceressSpecialist.id && action === 'build') sorceress.validate(input?.sorceressImage);
    if (agentId === googleImageSpecialist.id && action === 'build') googleImage.validate(input?.googleImage);
    if (agentId === genieSpecialist.id && action === 'render') genieWorld.validate(input?.geniePreview);
    if (agentId === higgsfieldSpecialist.id && action === 'render') higgsfield.validate(input?.higgsfieldShot);
    if (agentId === sourceSpecialist.id && action === 'plan') sourceReview.validate(input?.sourceReview);
    if (agentId === sourceSpecialist.id && action === 'improve') sourceReview.validateChange(input?.sourceChange);
    if (agentId === browserQaSpecialist.id && action === 'test' && !input?.browserQa?.steps?.length &&
      !(browserQa?.canPlay && input?.browserQa?.player) && !input?.browserQa?.cinematicReturn &&
      !Object.hasOwn(courierRuns, input?.browserQa?.courierRun) &&
      input?.browserQa?.inspect !== true && input?.browserQa?.film !== true && !Object.hasOwn(storyRuns, input?.browserQa?.storyRun)) {
      throw new StudioError('Draft the Browser Playtest Specialist’s task from a saved revision in Workbench.');
    }
    if (agentId === desktopStartupSpecialist.id && action && !input?.desktopStartup) {
      throw new StudioError('Draft a desktop startup check from a saved revision.');
    }
    if (agentId === androidStartupSpecialist.id && action && !input?.androidStartup) {
      throw new StudioError('Draft an Android startup check from a signed APK revision.');
    }
    if (agentId === modelTrialSpecialist.id && action && !input?.modelTrial) {
      throw new StudioError('Choose Build prototype or Compare local models on a Canvas brief.');
    }
    if (agentId === portableSpecialist.id && action && (!input?.portable?.commands?.[action] || input.portable.unityDesktop ||
      input.portable.unrealDesktop)) {
      throw new StudioError('Start the portable engine task from a configured project pipeline.');
    }
    if (agentId === unityBuildSpecialist.id && action && !input?.portable?.unityDesktop) {
      throw new StudioError('Draft the Unity desktop build from Missions.');
    }
    if (agentId === unrealBuildSpecialist.id && action && !input?.portable?.unrealDesktop) {
      throw new StudioError('Draft the Unreal desktop build from Missions.');
    }
    if (networkBuild && entry.runner === networkBuild && action) networkBuild.validate(agentId, action, input);
    if (agentId === studioLead.id && action === 'plan' && input?.sourceCoordination) {
      validateShortlist(input.sourceCoordination.files);
    } else if (agentId === studioLead.id && action === 'plan' && !input?.leadReview?.assignments?.length) {
      throw new StudioError('Start the Main Studio Agent from a lead review on the project Canvas.');
    }
    if (agentId === specialistConsultant.id && action === 'plan' && !input?.qaPlanning && !findSpecialist(input?.consultation?.roleId ?? input?.specialistWork?.roleId)
      && !(input?.leadReview?.roundtable && roundtableSeat(input.leadReview.roleId))) {
      throw new StudioError('Choose a named Studio specialist for this planning task.');
    }
    if (agentId === councilSpecialist.id && action === 'plan' && !Object.hasOwn(councilSeats, input?.council?.seat)) {
      throw new StudioError('Start review council tasks from a version in the project’s revision queue.');
    }
    return entry.runner;
  }

  // Inspect only the latest catalogue. The authenticated client verifies
  // the exact account and model again before accepting any project text.
  function roleModelAvailable(choice) {
    if (!choice) return localText?.hasDefault !== false;
    return localText?.roleModelOptions?.some(item => item.id === choice.id &&
      item.provider === choice.provider && item.model === choice.model && (!item.digest || item.digest === choice.digest)) ?? false;
  }

  return {
    canBuildAndroid: Boolean(godot?.canBuildAndroid),
    canCheckAndroid: Boolean(godot?.canCheckAndroid),
    canBuildGodotWeb: Boolean(godot?.canBuildWeb),
    godotDesktopPlatform: godot?.desktopPlatform,
    freezePlayerGame: godot?.freezePlayerGame,
    freezePlayerWeb: godot?.freezePlayerWeb,
    freezePlayerAndroid: godot?.freezePlayerAndroid,
    godotConfigured: Boolean(godot),
    canCheckControls: Boolean(godot?.canCheckControls),
    canMeasurePerformance: Boolean(godot?.canMeasure),
    prepareCameraLesson: blender?.prepareCameraLesson,
    portraitScene: blender?.portraitScene,
    rehearsalScene: blender?.rehearsalScene,
    measureVoice: ffmpeg?.measureVoice,
    portraitWave: ffmpeg?.portraitWave,
    kimodoConfigured: Boolean(kimodo),
    motionbricksReady: () => motionbricks?.ready() ?? false,
    async listAgents() {
      const [remote, localModel, unityReady, unrealReady, ffmpegReady, blenderReady, modelReady, voices, soundReady, musicReady, tripoReady, higgsfieldReady,
        sourceReady, browserQaReady, sorceressReady, googleImageReady, kimodoReady, genieReady, motionbricksReady] = await Promise.all([
        openBot.listAgents().catch(() => []), localText?.ready().catch(() => false),
        unity?.ready().catch(() => false), unreal?.ready().catch(() => false), ffmpeg?.ready().catch(() => false),
        blender?.ready().catch(() => false), blenderModel?.ready().catch(() => false), voice?.options(), sound?.ready(), music?.ready(), tripo?.ready(),
        higgsfield?.ready(), sourceReview?.ready().catch(() => false), browserQa?.ready().catch(() => false), sorceress?.ready(), googleImage?.ready(),
        kimodo?.ready().catch(() => false), genieWorld?.ready(), motionbricks?.ready()
      ]);
      const agents = Array.isArray(remote) ? remote.filter(item => !local.has(item?.id) && !item?.id?.startsWith?.(buildWorkerPrefix)) : [];
      return [...(godot ? [godotSpecialist] : []), ...(portableEngine?.hasPortableTools ? [portableSpecialist] : []),
        ...(unityReady ? [editorSpecialists.unity] : []), ...(portableEngine?.canBuildUnity ? [unityBuildSpecialist] : []),
        ...(portableEngine?.canBuildUnreal ? [unrealBuildSpecialist] : []),
        ...(unrealReady ? [editorSpecialists.unreal] : []), ...(ffmpegReady ? [ffmpegSpecialist] : []),
        ...(blenderReady ? [blenderSpecialist] : []), ...(modelReady ? [blenderModelSpecialist] : []),
        ...(soundReady ? [soundSpecialist] : []),
        ...(voices?.length ? [voiceSpecialist] : []), ...(musicReady ? [musicSpecialist] : []), ...(tripoReady ? [tripoSpecialist] : []),
        ...(higgsfieldReady ? [higgsfieldSpecialist] : []), ...(sourceReady ? [sourceSpecialist] : []),
        ...(sorceressReady ? [sorceressSpecialist] : []),
        ...(googleImageReady ? [googleImageSpecialist] : []),
        ...(kimodoReady ? [kimodoSpecialist] : []),
        ...(motionbricksReady ? [motionbricksSpecialist] : []),
        ...(nedoRunner ? [nedoSpecialist] : []),
        ...(genieReady ? [genieSpecialist] : []),
        ...(localModel ? localTextSpecialists : localText?.subscriptions?.options().length
          ? localTextSpecialists.filter(s=>s.id===specialistConsultant.id || leadReviewTeam.some(r=>r.id===s.id)) : []),
        ...(browserBuild ? [browserBuildSpecialist] : []), ...(browserQaReady ? [browserQaSpecialist] : []),
        ...(modelTrial ? [modelTrialSpecialist] : []),
        ...(filmAssembly ? [filmAssemblySpecialist] : []),
        ...(desktopStartup ? [desktopStartupSpecialist] : []),
        ...(androidStartup ? [androidStartupSpecialist] : []),
        ...(networkBuild?.specialists ?? []), ...agents];
    },
    sourceReviewConfigured: Boolean(sourceReview),
    stagedEditors: [...(unity?.canStage ? ['unity'] : []), ...(unreal?.canStage ? ['unreal'] : [])],
    draftEditorCheck(engine, workspace, options) {
      const editor = engine === 'unity' ? unity : engine === 'unreal' ? unreal : undefined;
      if (!editor?.canStage) throw new StudioError('Configure the selected editor on the Studio host.', 409);
      return editor.draft(workspace, options);
    },
    browserBuildConfigured: Boolean(browserBuild),
    localTextConfigured: Boolean(localText && localText.hasDefault!==false),
    configuredLocalModel: localText?.configuredDefault??null,
    get specialistTextConfigured() {
      return Boolean(localText && (localText.hasDefault!==false || localText.roleModelOptions?.length));
    },
    browserQaConfigured: Boolean(browserQa),
    playerConfigured: Boolean(browserQa?.canPlay && modelTrial),
    visionPlayer: localText?.canPlanCanvas && browserQa?.visionPlayer,
    playtestFootageConfigured: Boolean(browserQa?.canRecord),
    desktopStartupPlatform: desktopStartup?.platform,
    draftAndroidStartup: androidStartup?.draft,
    androidBundleStartupAvailable: Boolean(androidStartup?.canCheckBundles),
    canPlanCanvas: Boolean(localText?.canPlanCanvas),
    async canvasQaModel() { return localText.canvasModel(); },
    canInspectArt: Boolean(localText?.canInspectArt),
    canInspectShots: Boolean(localText?.canPlanCanvas && ffmpeg?.canSampleFrames),
    async shotVisionModel() { return localText.canvasModel(); },
    async artVisionModel() { return localText.artVisionModel(); },
    portableEngineConfigured: Boolean(portableEngine?.hasPortableTools),
    canBuildUnity: Boolean(portableEngine?.canBuildUnity),
    canBuildUnreal: Boolean(portableEngine?.canBuildUnreal),
    testedBuildEngines: portableEngine?.canBuildTestedEditor
      ? [...(portableEngine.canBuildUnity ? ['unity'] : []), ...(portableEngine.canBuildUnreal ? ['unreal'] : [])] : [],
    filmRenderConfigured: Boolean(ffmpeg),
    stageConfigured: Boolean(ffmpeg?.canStage),
    speechModel: ffmpeg?.speechModel,
    playableTeaserConfigured: Boolean(ffmpeg?.canRenderPlayableTeaser),
    filmTeaserConfigured: Boolean(ffmpeg?.canRenderFilmTeaser),
    filmScreeningConfigured: Boolean(filmAssembly && browserQa),
    filmAssemblyConfigured: Boolean(filmAssembly),
    sceneVoicesConfigured: Boolean(filmAssembly?.canSpeak),
    shotPreviewConfigured: Boolean(ffmpeg?.canRehearseShot),
    comparisonVideoConfigured: Boolean(ffmpeg?.comparisonReady),
    async promoReady() { return await ffmpeg?.promoReady?.() ?? false; },
    async comparisonVideoReady() { return await ffmpeg?.comparisonReady?.() ?? false; },
    modelTrialOptions: modelTrial?.options ?? [],
    draftPrototype: modelTrial?.draftOne,
    draftModelTrial(baseline, candidate) {
      if (!modelTrial) throw new StudioError('Configure two local models for trials on the Studio host.', 409);
      return modelTrial.draft(baseline, candidate);
    },
    networkBuildOptions(workspace, agents) { return networkBuild?.options(workspace, agents) ?? []; },
    async canPrepareProposalTask(task, workspace) {
      const prepare = proposalBuild(task, workspace);
      if (!prepare) return false;
      const selected = local.get(task.agentId).runner;
      if (selected === portableEngine) {
        await portableEngine.checkProposal(task.agentId, workspace, task.action);
      } else if (selected === networkBuild && task.action === 'test') {
        await prepare();
      }
      return true;
    },
    async prepareProposalTask(task, workspace) {
      const prepare = proposalBuild(task, workspace);
      return prepare ? { workspace, ...await prepare() } : { workspace };
    },
    roundtablePipelineAgent,
    roundtableDesktopPipelineAgent,
    async freezeRoundtablePipeline({ agentId, actions }, workspace, { godotPreset, target, desktopPreset, androidCheck, filmRecipe } = {}) {
      const task = { agentId, action: actions[0] };
      if (!actions.length || !actions.every(action => roundtablePipelineAgent({ agentId, action }, workspace, target))) {
        throw new StudioError('Choose a configured build or test pipeline for the roundtable.', 409);
      }
      let input;
      if (target === 'film') input = { workspace, ...filmRecipe };
      else if (target === 'android') input = { workspace, godotPackage: await godot.freezeAndroid(workspace, androidCheck) };
      else if (agentId === godotSpecialist.id && target === 'desktop') input = { workspace, godotPackage: await godot.freezeDesktop(workspace, desktopPreset) };
      else if (agentId === godotSpecialist.id) input = { workspace, godotWeb: await godot.freezeWeb(workspace, godotPreset) };
      else if (agentId === browserBuildSpecialist.id) input = { workspace, viteBuild: await browserBuild.freeze(workspace) };
      else input = { workspace, ...(agentId === portableSpecialist.id ? { portable: await portableEngine.draft(workspace, actions) }
        : await proposalBuild(task, workspace)()) };
      if (target === 'browser' && input.portable && !input.portable.webExport) {
        throw new StudioError('Set webExport to true on the portable pipeline’s host build profile.', 409);
      }
      for (const action of actions) runnerFor(agentId, action, input);
      return { agentId, actions, input };
    },
    draftNetworkBuild(worker, workspace, expectedMapping, actions, options) {
      if (!networkBuild) throw new StudioError('Configure a network build worker on the Studio host.', 409);
      return networkBuild.draft(worker, workspace, expectedMapping, actions, options);
    },
    draftPortableEngine(workspace, actions) {
      if (!portableEngine?.hasPortableTools) throw new StudioError('Register the project’s native tools on this Studio host.', 409);
      return portableEngine.draft(workspace, actions);
    },
    draftUnity(workspace) {
      if (!portableEngine?.canBuildUnity) throw new StudioError('Configure Unity on a Linux or Windows Studio host.', 409);
      return portableEngine.draftUnity(workspace);
    },
    draftUnreal(workspace) {
      if (!portableEngine?.canBuildUnreal) throw new StudioError('Configure Unreal on a Linux or Windows Studio host.', 409);
      return portableEngine.draftUnreal(workspace);
    },
    draftTestedEditor(workspace, tested) {
      return portableEngine.draftTestedEditor(workspace, tested);
    },
    draftSourceReview(workspace, input) {
      if (!sourceReview) throw new StudioError('Local source review is unavailable on this host.', 409);
      return sourceReview.draft(workspace, input);
    },
    voiceOptions() { return voice?.options() ?? []; },
    listeningCopy: voice?.listeningCopy,
    async localTextReady() { return await localText?.ready().catch(() => false) ?? false; },
    canReviewClues: Boolean(localText?.canReviewClues),
    async defaultReader() {
      try { return await localText.defaultModel(); }
      catch { throw new StudioError('Start the local reader before drafting the clue review.', 409); }
    },
    specialistModelOptions() { return localText?.roleModelOptions ?? []; },
    subscriptionClients() { return localText?.subscriptions?.status() ?? []; },
    async subscriptionLimits(provider,choice) {
      if (!isSubscription(provider) || !localText?.subscriptions) throw new StudioError('Choose an enabled client on the Studio host.');
      try { return await localText.subscriptions.limits(provider,choice); }
      catch (error) {
        if (error instanceof ProviderError && ['changed','missing','account','login','busy','limits'].includes(error.code))
          throw new StudioError(error.message,409);
        return {kind:provider,windows:[]};
      }
    },
    async refreshSubscription(provider) {
      if (!isSubscription(provider) || !localText?.subscriptions) throw new StudioError('Choose an enabled client on the Studio host.');
      try { await localText.subscriptions.refresh(provider); }
      catch (error) { throw new StudioError(error instanceof ProviderError ? error.message : 'Check the client on this host.',409); }
    },
    needsRoleModel: localText?.hasDefault===false,
    async specialistModel(id) {
      if (!localText?.roleModelOptions?.some(option => option.id === id)) throw new StudioError('Choose a configured model for this specialist.');
      try { return await localText.roleModel(id); }
      catch (error) { throw new StudioError(error instanceof ProviderError ? error.message : 'Start the selected local model before saving this role setting.',409); }
    },
    draftVoice(input, scriptSource) {
      if (!voice) throw new StudioError('Voice rendering is unavailable on this host.', 409);
      return voice.draft(input, scriptSource);
    },
    draftLocalNarrator(input) {
      if (!voice) throw new StudioError('Voice rendering is unavailable on this host.', 409);
      return voice.draftLocalNarrator(input);
    },
    soundReady() { return sound?.ready() ?? false; },
    async draftSound(input) {
      if (!await sound?.ready()) throw new StudioError('Check the local Earshot installation on this host.', 409);
      return sound.draft(input);
    },
    musicReady() { return music?.ready() ?? false; },
    async draftMusic(input) {
      if (!await music?.ready()) throw new StudioError('Music generation is unavailable on this host.', 409);
      return music.draft(input);
    },
    tripoReady() { return tripo?.ready() ?? false; },
    sorceressReady() { return sorceress?.ready() ?? false; },
    googleImageReady() { return googleImage?.ready() ?? false; },
    genieWorldReady() { return genieWorld?.ready() ?? false; },
    async draftSorceress(input) {
      if (!await sorceress?.ready()) throw new StudioError('Sorceress generation is unavailable on this host.', 409);
      return sorceress.draft(input);
    },
    async draftGoogleImage(input) {
      if (!await googleImage?.ready()) throw new StudioError('Google image generation is unavailable on this host.', 409);
      return googleImage.draft(input);
    },
    async draftTripo(input) {
      if (!await tripo?.ready()) throw new StudioError('Tripo generation is unavailable on this host.', 409);
      return tripo.draft(input);
    },
    higgsfieldReady() { return higgsfield?.ready() ?? false; },
    async draftHiggsfield(input) {
      if (!await higgsfield?.ready()) throw new StudioError('Higgsfield footage is unavailable on this host.', 409);
      return higgsfield.draft(input);
    },
    roleModelAvailable,
    validateTask(fields, input) {
      runnerFor(fields.agentId, fields.action, input);
      const named = fields.roleId && fields.roleId === input?.specialistWork?.roleId;
      if ((named || input?.canvasQuestion || input?.canvasReplyRequest) && !roleModelAvailable(input.specialistModel)) {
        throw new StudioError('Check the model for the ' + fields.specialist + ' in Studio team. Refresh the account or choose an available model.', 409);
      }
    },
    queue(request) { return runnerFor(request.agentId, request.action, request.input).queue(request); },
    async delivery(agentId, deliveryId) {
      return local.has(agentId) || agentId?.startsWith(buildWorkerPrefix)
        ? runnerFor(agentId).delivery(deliveryId) : openBot.delivery(agentId, deliveryId);
    },
    async pending(agentId) {
      return local.has(agentId) ? { prompts: [], approvals: [], browserTakeovers: [] } : openBot.pending(agentId);
    },
    async stop() {
      await Promise.all([godot?.stop(), localText?.stop(), unity?.stop(), unreal?.stop(), ffmpeg?.stop(), filmAssembly?.stop(), blender?.stop(), blenderModel?.stop(), voice?.stop(), sound?.stop(), music?.stop(), tripo?.stop(),
        higgsfield?.stop(), sorceress?.stop(), googleImage?.stop(), sourceReview?.stop(), browserBuild?.stop(), browserQa?.stop(), portableEngine?.stop(), networkBuild?.stop(),
        modelTrial?.stop(), desktopStartup?.stop(), androidStartup?.stop(), kimodo?.stop(), motionbricks?.stop(), nedoRunner?.stop(), genieWorld?.stop()]);
    }
  };
}
