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
            priorLock = Cursor.lockState;
            priorVisible = Cursor.visible;
            try
            {
                ClearCue();
                paused = false;
                Cursor.lockState = CursorLockMode.None;
                Cursor.visible = true;
                VideoClip clip = Resources.Load<VideoClip>(Folder + "clip-" + session.Current.clip);
                if (clip == null) throw new InvalidOperationException("Check the film import in Resources.");
                GameObject player = new GameObject("Playing " + eventName);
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
            return status;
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

        void Resolve(FilmExit result)
        {
            if (!Playing) return;
            releasedFrame = Time.frameCount;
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
            Cursor.lockState = priorLock;
            Cursor.visible = priorVisible;
            ReturnCue cue = session.Current.cue;
            if (result != FilmExit.Error && cue != null && !String.IsNullOrEmpty(cue.label))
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
                case KeyCode.Escape: Skip(); break;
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
                if (video.texture != null)
                    GUI.DrawTexture(screen, video.texture, ScaleMode.ScaleToFit, false);
                else Label("Opening scene…", "middle-center");
                bool ready = video.isPrepared;
                float cell = Mathf.Min(132, (Screen.width - 16) / 4f);
                float left = Screen.width - 8 - 4 * cell;
                if (ready && GUI.Button(new Rect(left, 8, cell - 4, 42), paused ? "Resume" : "Pause")) TogglePause();
                if (GUI.Button(new Rect(left + cell, 8, cell - 4, 42), Muted ? "Unmute" : "Mute")) SetMute(!Muted);
                if (session.Current.lines != null && session.Current.lines.Length > 0 &&
                    GUI.Button(new Rect(left + 2 * cell, 8, cell - 4, 42), ShowCaptions ? "CC on" : "CC off"))
                    ShowCaptions = !ShowCaptions;
                if (GUI.Button(new Rect(left + 3 * cell, 8, cell - 4, 42), "Skip")) { Skip(); return; }
                if (ready && ShowCaptions) Label(session.Current.CaptionAt(video.time), "bottom-center");
            }
            finally { GUI.depth = prior; }
        }
    }
}
