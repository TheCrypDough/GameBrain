export const quality={
  'test-engineer':[
    ['setup','Test setup','Name the fixture, starting version, initial state and the single behavior under test. Use synthetic data.'],
    ['steps','Steps and expected result','Provide repeatable actions with observable expected outcomes and a negative or boundary case.'],
    ['receipt','Evidence to collect','Name the minimal result, version and artifact a second person could use to reproduce a failure.']
  ],
  'playability-specialist':[
    ['attempt','First attempt','Describe a task a fresh player can try without coaching and the intended decision or discovery.'],
    ['observe','Signs of confusion','Identify the pause, repeated action or wrong turn that could signal a design problem.'],
    ['replay','Second attempt','Change one cue and say what a useful difference would look like on the next attempt.']
  ],
  'accessibility-qa-specialist':[
    ['task','Access test','Name a complete task and a concrete input, sensory or cognitive barrier to test.'],
    ['matrix','Conditions','Choose two relevant settings or assistive paths. Describe focus, announcements or feedback expected on each.'],
    ['failure','Failure evidence','Give the exact blocked step and what to record. Do not claim conformance without evidence.']
  ],
  'performance-qa-specialist':[
    ['route','Measurement route','Define a repeatable workload, starting state, device and camera or player path.'],
    ['signals','Measurements','Name relevant frame, memory, loading or thermal measurements. Distinguish desired targets from reported results.'],
    ['isolate','Controlled comparison','Change one workload variable to distinguish likely causes. Keep the route and device fixed.']
  ],
  'player-researcher':[
    ['task','Study prompt','Write a neutral participant task that reveals an expectation without teaching the answer.'],
    ['observation','Observation plan','Name a visible behavior and a follow-up question that could disprove the team’s assumption.'],
    ['limits','Interpretation limits','Separate a potential observation from its interpretation. Minimize participant data and avoid invented findings.']
  ],
  'independent-evidence-reviewer':[
    ['claim','Claim under review','Identify the exact claim, target build and evidence offered. Mark what could not be checked independently.'],
    ['counter','Counterexample','Give a case where the supplied evidence could look correct while the intended behavior still fails.'],
    ['missing','Missing proof','Specify the smallest independent observation needed to settle the question. Do not grant approval.']
  ]
};

const destinations={
  browser:['Browser build','Specify the entry document, asset paths, browser capabilities and a cold start with no cached content.',
    'Check input focus, tab resume, viewport change and loading from the actual host path.'],
  steam:['Steam delivery','Distinguish the local executable, intended depot layout, launch configuration and a private test branch.',
    'Plan an install and update check with saves preserved. Confirm partner settings in the authorized account before any upload.'],
  ios:['iOS build','Separate the app package, target device classes, signing requirements to confirm and a private test route.',
    'Check orientation, safe areas, background resume and saved state on a real iPhone or iPad.'],
  android:['Android build','Specify the intended package type, supported device profile and relevant build or signing prerequisites to verify.',
    'Check install, interruption, back behavior, resume and performance on a representative Android device.'],
  desktop:['Desktop distribution','Define how the application, runtime, assets and writable user state stay separate in a local package.',
    'Test fresh launch and update under a normal account on each intended operating system.'],
  windows:['Windows package','Identify the executable, runtime dependencies, writable paths and signing or installer evidence required.',
    'Test a path containing spaces, a standard user account, input reconnect and recovery after an update.'],
  linux:['Linux package','Specify the application, system libraries, XDG state and working paths. Include an Omarchy or other requested desktop target.',
    'Separate native Wayland and hardware checks from WSL or headless evidence. Verify display scale, audio and input.'],
  macos:['macOS package','Plan the application bundle, resource access, architecture and current signing or notarization checks to verify.',
    'Check a fresh installation, display scaling and controller reconnect on the intended Mac.'],
  console:['Console readiness','List the title behavior, build evidence and partner or device access still needed for a private console trial.',
    'Plan a user switch, loss of controller and suspend test. Keep restricted platform details private.'],
  playstation:['PlayStation readiness','Separate portable implementation work from SDK, account, device and submission checks requiring authorized access.',
    'Plan a save, pause and reconnect check on the authorized target. Leave certification status open.'],
  xbox:['Xbox readiness','Describe the intended package, active player, storage and network behavior. Name the partner documentation still needed.',
    'Check a profile change and return from suspension with the correct progress and controller.'],
  'nintendo-switch':['Nintendo Switch readiness','Separate handheld and docked presentation targets. Identify the authorized toolchain and device evidence still needed.',
    'Check a mode change and input reassignment without losing focus, progress or readable UI.']
};
export const platforms=Object.fromEntries(Object.entries(destinations).map(([id,[name,brief,trial]])=>[id+'-release-specialist',[
  ['package',name,brief],
  ['device','Device rehearsal',trial],
  ['gate','Distribution gate','Name the unverified version, rights or account step. Keep the earlier artifact recoverable. Do not claim a release or request credentials.']
]]));

export const release={
  'platform-integration-specialist':[
    ['adapter','Platform boundary','Define one portable capability and how native implementations report availability and failure.'],
    ['fallback','Fallback state','Give a usable outcome without a service, controller, sensor or network the target may lack.'],
    ['parity','Parity check','Select the same intention and expected outcome for two different target devices.']
  ],
  'film-delivery-specialist':[
    ['master','Master specification','List the intended frame size, clock, color, channels and caption assets from the brief. Flag missing destination specifications.'],
    ['derivative','Delivery variant','Describe one crop, subtitle or mix adjustment for a different screen while retaining the original master.'],
    ['qc','Playback check','Choose the exact transition, title or audio event to inspect for drift, cutoff or missing information.']
  ],
  'packaging-specialist':[
    ['manifest','Package manifest','List the entry point, required files, runtime and notices. Exclude private sources, credentials and working state.'],
    ['install','Clean install','Describe an offline or fresh-device setup, expected first launch and the location of writable state.'],
    ['upgrade','Version recovery','Explain how to retain an earlier package and user data during an update or rollback.']
  ],
  'publishing-coordinator':[
    ['candidate','Release candidate','Identify the proposed artifact, audience, credits and destinations. Keep publication pending explicit authority.'],
    ['dependencies','Outstanding checks','Separate rights, quality and account checks. Name an owner and specific evidence for any unresolved item.'],
    ['recovery','Correction plan','State how to pause, correct or withdraw the release and which approved version remains recoverable.']
  ],
  'localization-specialist':[
    ['adaptation','Localized copy','Adapt one supplied line to the requested locale and context. If no locale is selected, identify the decision and prepare the source string.'],
    ['terms','Term choices','Mark names, variables, units and tone that require consistent handling. Preserve placeholders exactly.'],
    ['fit','Fit check','Describe a subtitle, text expansion, direction or oral timing risk and the review needed by a fluent speaker.']
  ]
};

export const marketing={
  'audience-researcher':[
    ['segment','Audience hypothesis','Describe a specific audience situation, a need and what someone already does to meet it. Mark it as a hypothesis.'],
    ['signal','Evidence to seek','Name one behavior and one neutral question that could support or challenge the idea.'],
    ['bias','Blind spot','Identify who may be missing from the sample and how their preferences could change the plan.']
  ],
  'positioning-strategist':[
    ['promise','Positioning line','Write a clear promise for a specific audience that the proposed work can demonstrate.'],
    ['proof','Demonstration','Choose an actual or planned frame, interaction or passage that would substantiate the claim. State which it is.'],
    ['contrast','Alternative angle','Offer another angle for a different audience motivation without exaggerating results.']
  ],
  'launch-producer':[
    ['calendar','Launch sequence','Order a proof point, announcement, playable or watchable release and follow-up around a real readiness dependency.'],
    ['materials','Asset dependencies','Name the first two assets, owners, dimensions or placement and the rights checks still needed.'],
    ['gate','Hold point','State which missing sign-off should pause the schedule and what can still be prepared privately.']
  ],
  'trailer-and-shorts-producer':[
    ['hook','Opening seconds','Write a specific image, action and sound cue that sets a truthful expectation immediately.'],
    ['cut','Trailer beat list','Sequence a reveal, an escalation and a final invitation on a stated time budget.'],
    ['vertical','Short-form adaptation','Identify the subject to protect in vertical framing and the shortest caption that works without sound.']
  ],
  'social-media-specialist':[
    ['post','Draft post','Write an unsent post with a concrete hook, one honest proof point and a clear invitation.'],
    ['variant','Channel variant','Adapt it for another placement with a different opening. Keep the factual claim consistent.'],
    ['access','Media description','Give accurate proposed alt text or a caption plan. Flag the media still needed for final wording.']
  ],
  'store-copywriter':[
    ['headline','Store headline','Write a short honest headline around what someone can do or feel. Do not promise unconfirmed features.'],
    ['description','Store description','Write two concrete sentences about the experience, naming one distinctive choice or scene.'],
    ['details','Listing details','Identify platform, language, requirements or availability claims that need verification before posting.']
  ],
  'creator-relations-specialist':[
    ['fit','Creator fit','Describe the kind of creator and audience likely to care and a public signal to verify the fit.'],
    ['invitation','Draft invitation','Write an unsent, specific opt-in invitation. Avoid assumed relationships, undisclosed incentives or invented personalization.'],
    ['terms','Boundaries','List what can be offered, what requires authorization and how to honor a decline.']
  ],
  'community-lead':[
    ['welcome','Community message','Draft a welcome or update that names a specific change and invites one useful kind of feedback.'],
    ['response','Response plan','Give an empathetic reply to a likely question. Identify what needs escalation or a private support channel.'],
    ['loop','Report back','Describe how to collect a recurring concern and close the loop without exposing individuals.']
  ],
  'campaign-analyst':[
    ['measure','Measurement definition','Choose one audience behavior, numerator, denominator and observation window tied to the campaign’s goal.'],
    ['comparison','Comparison','Propose a baseline and a comparison that distinguishes exposure from meaningful response. Do not invent results.'],
    ['decision','Decision rule','State what would change the next creative decision and what result would be too uncertain to call.']
  ],
  'growth-strategist':[
    ['experiment','Growth experiment','Propose a small, consent-respecting path from discovery to playing, viewing or returning.'],
    ['lever','Variable to test','Change one message or distribution choice while holding the audience and offer stable.'],
    ['limit','Stop condition','Set a reason to stop, protect audience trust and distinguish learning from an unverified sales forecast.']
  ]
};
