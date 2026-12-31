using System;
using UnityEngine;
using UnityEngine.Video;

namespace GameBrain.Film
{
    public sealed class GameBrainCinema : MonoBehaviour
    {
        const string Folder = "GameBrainFilm/";
        public FilmCatalog Catalog { get; private set; }
        public bool Playing { get { return session != null && session.Current != null; } }
        public bool BlocksInput { get { return Playing || Time.frameCount == releasedFrame; } }
        public bool Muted { get; private set; }
        public bool ShowCaptions { get; set; } = true;

        FilmSession session;
        VideoPlayer video;
        AudioSource soundtrack, effect;
        Texture2D ring;
        int releasedFrame = -1;
        bool paused;
        CursorLockMode priorLock;
        bool priorVisible;
        ReturnCue marker;
        double markerEnd;
        static double Now { get { return Time.realtimeSinceStartupAsDouble; } }

        void Awake()
        {
            TextAsset file = Resources.Load<TextAsset>(Folder + "events");
            try { if (file != null) Catalog = JsonUtility.FromJson<FilmCatalog>(file.text); }
            catch (ArgumentException error) { Debug.LogWarning(error.Message, this); }
            session = new FilmSession(Catalog);
            effect = AddAudio(gameObject);
        }

        static AudioSource AddAudio(GameObject parent)
        {
            AudioSource audio = parent.AddComponent<AudioSource>();
            audio.playOnAwake = false;
            audio.spatialBlend = 0;
            return audio;
        }

        // Returns immediately. A failed start does not acquire input or invoke onReturn.
        public FilmStart TryPlay(string eventName, Action<FilmExit> onReturn)
        {
            if (!isActiveAndEnabled || session == null) return FilmStart.Unavailable;
            if (BlocksInput) return FilmStart.Busy;
            FilmStart status = session.TryBegin(eventName, onReturn, Now);
            if (status != FilmStart.Accepted) return status;
            StartMovie();
            return status;
        }

        public FilmStart TryPlayChoice(Action<FilmChoiceResult> onReturn)
        {
            if (!isActiveAndEnabled || session == null) return FilmStart.Unavailable;
            if (BlocksInput) return FilmStart.Busy;
            FilmStart status = session.TryBeginChoice(onReturn, Now);
            if (status == FilmStart.Accepted) StartMovie();
            return status;
        }

        void StartMovie()
        {
            priorLock = Cursor.lockState;
            priorVisible = Cursor.visible;
            PlayCurrent();
        }

        void PlayCurrent()
        {
            try
            {
                ClearCue();
                paused = false;
                Cursor.lockState = CursorLockMode.None;
                Cursor.visible = true;
                VideoClip clip = Resources.Load<VideoClip>(Folder + "clip-" + session.Current.clip);
                if (clip == null) throw new InvalidOperationException("Check the film import in Resources.");
                GameObject player = new GameObject("Playing " + session.Current.name);
                player.transform.SetParent(transform, false);
                video = player.AddComponent<VideoPlayer>();
                video.playOnAwake = false;
                video.isLooping = false;
                video.renderMode = VideoRenderMode.APIOnly;
                video.timeUpdateMode = VideoTimeUpdateMode.UnscaledGameTime;
                video.source = VideoSource.VideoClip;
                video.clip = clip;
                if (clip.audioTrackCount > 0)
                {
                    soundtrack = AddAudio(player);
                    soundtrack.mute = Muted;
                    video.audioOutputMode = VideoAudioOutputMode.AudioSource;
                    video.controlledAudioTrackCount = 1;
                    video.EnableAudioTrack(0, true);
                    video.SetTargetAudioSource(0, soundtrack);
                }
                else video.audioOutputMode = VideoAudioOutputMode.None;
                video.prepareCompleted += Ready;
                video.loopPointReached += End;
                video.errorReceived += Failed;
                video.Prepare();
            }
            catch (Exception error)
            {
                Debug.LogWarning(error.Message, this);
                Resolve(FilmExit.Error);
            }
        }

        void Ready(VideoPlayer source)
        {
            if (source == video && !paused) source.Play();
        }
        void End(VideoPlayer source) { if (source == video) Resolve(FilmExit.Ended); }
        void Failed(VideoPlayer source, string error)
        {
            if (source != video) return;
            Debug.LogWarning(error, this);
            Resolve(FilmExit.Error);
        }

        void Update()
        {
            if (Playing && (video == null || session.Stalled(Now, video.time, paused)))
                Resolve(FilmExit.Error);
            if (marker != null && Now >= markerEnd) ClearCue();
        }

        public void TogglePause()
        {
            if (!Playing || video == null || !video.isPrepared) return;
            paused = !paused;
            if (paused) video.Pause();
            else video.Play();
        }

        public void SetMute(bool value)
        {
            Muted = value;
            if (soundtrack != null) soundtrack.mute = value;
            if (effect != null) effect.mute = value;
        }

        public void Skip() { Resolve(FilmExit.Skipped); }
        public void CancelChoice()
        {
            if (Playing && session.Interactive) Resolve(FilmExit.Cancelled);
        }

        public bool TargetVisible
        {
            get { return Playing && video != null && video.isPrepared && video.texture != null && session.Opening && Catalog.choice.VisibleAt(video.time); }
        }

        public bool CatchDetail()
        {
            return TargetVisible && Answer(video.time);
        }

        bool Answer(double time)
        {
            if (!session.Choose(true, time, Now)) return false;
            CloseCurrent();
            PlayCurrent();
            return true;
        }

        public void ClearCue()
        {
            marker = null;
            if (effect != null) effect.Stop();
        }

        void OnDisable()
        {
            ClearCue();
            Resolve(FilmExit.Error);
        }

        void OnDestroy()
        {
            if (ring != null) Destroy(ring);
        }

        void Resolve(FilmExit result)
        {
            if (!Playing) return;
            if (session.Opening && (result == FilmExit.Ended || result == FilmExit.Skipped))
            {
                session.Choose(false, 0, Now);
                CloseCurrent();
                PlayCurrent();
                return;
            }
            releasedFrame = Time.frameCount;
            CloseCurrent();
            ReturnControl(result);
        }

        void CloseCurrent()
        {
            if (video != null)
            {
                video.prepareCompleted -= Ready;
                video.loopPointReached -= End;
                video.errorReceived -= Failed;
                video.Stop();
                Destroy(video.gameObject);
                video = null;
                soundtrack = null;
            }
        }

        void ReturnControl(FilmExit result)
        {
            Cursor.lockState = priorLock;
            Cursor.visible = priorVisible;
            ReturnCue cue = session.Current.cue;
            if (!session.Interactive && result != FilmExit.Error && cue != null && !String.IsNullOrEmpty(cue.label))
            {
                marker = cue;
                markerEnd = Now + 4;
                if (cue.kind == "sound" && !Muted && effect != null)
                {
                    AudioClip clip = Resources.Load<AudioClip>(Folder + "return-" + cue.sound);
                    if (clip != null) effect.PlayOneShot(clip);
                }
            }
            session.Finish(result);
        }

        void Shortcuts(Event key)
        {
            if (key.type != EventType.KeyDown) return;
            switch (key.keyCode)
            {
                case KeyCode.Escape:
                    if (session.Interactive) CancelChoice();
                    else Skip();
                    break;
                case KeyCode.X: if (!session.Interactive) return; CancelChoice(); break;
                case KeyCode.F: if (!session.Interactive) return; CatchDetail(); break;
                case KeyCode.S: if (!session.Interactive) return; Skip(); break;
                case KeyCode.P: TogglePause(); break;
                case KeyCode.M: SetMute(!Muted); break;
                case KeyCode.C: ShowCaptions = !ShowCaptions; break;
                default: return;
            }
            key.Use();
        }

        static void Label(string line, string anchor)
        {
            if (String.IsNullOrEmpty(line)) return;
            GUIStyle style = new GUIStyle(GUI.skin.label) {
                alignment = TextAnchor.MiddleCenter, wordWrap = true, richText = false,
                fontSize = Mathf.Clamp(Screen.height / 26, 16, 34)
            };
            style.normal.textColor = Color.white;
            float width = Mathf.Max(1, Screen.width - 24);
            float fit = Mathf.Min(width, style.CalcSize(new GUIContent(line)).x + 36);
            float height = Mathf.Min(Screen.height - 72, style.CalcHeight(new GUIContent(line), fit - 16) + 16);
            float x = (Screen.width - fit) / 2;
            float y = Screen.height - height - 12;
            if (!String.IsNullOrEmpty(anchor))
            {
                if (anchor.StartsWith("top-")) y = 12;
                if (anchor.StartsWith("middle-")) y = (Screen.height - height) / 2;
                if (anchor.EndsWith("-left")) x = 12;
                if (anchor.EndsWith("-right")) x = Screen.width - fit - 12;
            }
            GUI.DrawTexture(new Rect(x, y, fit, height), Texture2D.blackTexture);
            GUI.Label(new Rect(x + 8, y, fit - 16, height), line, style);
        }

        bool DrawInk(Rect screen, Texture picture)
        {
            Event input = Event.current;
            if (input.type != EventType.MouseDown || input.button != 0) return false;
            float scale = Mathf.Min(screen.width / picture.width, screen.height / picture.height);
            Vector2 offset = input.mousePosition - screen.center;
            double u = .5 + offset.x / (picture.width * scale);
            double v = .5 + offset.y / (picture.height * scale);
            double time = video.time;
            if (!Catalog.choice.OnInk(time, u, v)) return false;
            input.Use();
            return Answer(time);
        }

        bool DrawTarget(Rect screen, Texture picture)
        {
            if (!TargetVisible || picture.width < 1 || picture.height < 1) return false;
            if (Catalog.choice.Printed) return DrawInk(screen, picture);
            MotionPoint point = session.Target(video.time);
            if (point == null) return false;
            FilmChoice data = Catalog.choice;
            float scale = Mathf.Min(screen.width / picture.width, screen.height / picture.height);
            float x = screen.center.x + (point.x / data.width - .5f) * picture.width * scale;
            float y = screen.center.y + (point.y / data.height - .5f) * picture.height * scale;
            float size = Mathf.Clamp(Screen.height / 13f, 46f, 84f);
            Rect area = new Rect(x - size * .5f, y - size * .5f, size, size);
            if (ring == null)
            {
                ring = new Texture2D(64, 64, TextureFormat.RGBA32, false);
                ring.hideFlags = HideFlags.HideAndDontSave;
                for (int row = 0; row < 64; row++)
                    for (int col = 0; col < 64; col++)
                    {
                        float dx = row - 31.5f, dy = col - 31.5f;
                        float distance = Mathf.Abs(Mathf.Sqrt(dx * dx + dy * dy) - 21f);
                        ring.SetPixel(col, row, distance <= 2 ? new Color(1f, .8f, .48f) :
                            distance <= 5 ? Color.black : Color.clear);
                    }
                ring.Apply(false, true);
            }
            GUI.DrawTexture(area, ring);
            Event input = Event.current;
            if (input.type != EventType.MouseDown || input.button != 0 || !area.Contains(input.mousePosition))
                return false;
            input.Use();
            return CatchDetail();
        }

        void OnGUI()
        {
            int prior = GUI.depth;
            GUI.depth = -1000;
            try
            {
                if (!Playing)
                {
                    if (marker != null) Label(marker.label, marker.anchor);
                    return;
                }
                Shortcuts(Event.current);
                if (!Playing || video == null) return;
                Rect screen = new Rect(0, 0, Screen.width, Screen.height);
                GUI.DrawTexture(screen, Texture2D.blackTexture);
                bool movie = session.Interactive;
                bool printed = session.Opening && Catalog.choice.Printed;
                if (printed)
                {
                    bool priorEnabled = GUI.enabled;
                    GUI.enabled = priorEnabled && TargetVisible;
                    var style = new GUIStyle(GUI.skin.button) { wordWrap = true, richText = false };
                    float width = Mathf.Min(424f, Screen.width - 16f);
                    bool answer = GUI.Button(new Rect((Screen.width - width) / 2, 56, width, 46), Catalog.choice.copy.action, style);
                    GUI.enabled = priorEnabled;
                    if (answer && CatchDetail()) return;
                }
                if (movie)
                {
                    float reserved = Mathf.Min(Screen.height * .32f, 180);
                    float top = printed ? 108 : 58;
                    screen = new Rect(0, top, Screen.width, Mathf.Max(1, Screen.height - top - reserved));
                }
                if (video.texture != null)
                {
                    GUI.DrawTexture(screen, video.texture, ScaleMode.ScaleToFit, false);
                    if (movie && DrawTarget(screen, video.texture)) return;
                }
                else Label("Opening scene…", "middle-center");
                bool ready = video.isPrepared;
                bool captions = session.Current.lines != null && session.Current.lines.Length > 0;
                int count = 3 + (movie ? 1 : 0) + (captions ? 1 : 0);
                float cell = Mathf.Min(132, (Screen.width - 16) / (float)count);
                float left = Screen.width - 8 - count * cell;
                if (ready && GUI.Button(new Rect(left, 8, cell - 4, 42), paused ? "Resume" : "Pause")) TogglePause();
                if (GUI.Button(new Rect(left + cell, 8, cell - 4, 42), Muted ? "Unmute" : "Mute")) SetMute(!Muted);
                if (captions &&
                    GUI.Button(new Rect(left + 2 * cell, 8, cell - 4, 42), ShowCaptions ? "CC on" : "CC off"))
                    ShowCaptions = !ShowCaptions;
                string skip = !movie ? "Skip" : session.Opening ? "Let it pass" : "Skip ending";
                float skipLeft = left + (captions ? 3 : 2) * cell;
                if (GUI.Button(new Rect(skipLeft, 8, cell - 4, 42), skip)) { Skip(); return; }
                if (movie && GUI.Button(new Rect(skipLeft + cell, 8, cell - 4, 42), "Exit movie"))
                { CancelChoice(); return; }
                string caption = ready && ShowCaptions ? session.Current.CaptionAt(video.time) : "";
                if (movie) caption = session.Line + (String.IsNullOrEmpty(caption) ? "" : "\n" + caption);
                Label(caption, "bottom-center");
            }
            finally { GUI.depth = prior; }
        }
    }
}
