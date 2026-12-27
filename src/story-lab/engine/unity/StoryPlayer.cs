using System;
using UnityEngine;

namespace GameBrain.Story
{
    [Serializable] public sealed class BoatRig
    {
        public Transform ship, plate, model, arm;

        // Walkthrough assets are in east/up/south metres. Reflect the Z axis
        // when placing each rig, including its Y-X-Z rotation.
        public void Draw(Vessel pose)
        {
            ship.gameObject.SetActive(pose.size > .001f);
            if (ship.gameObject.activeSelf)
            {
                ship.position = StoryPlayer.Position(pose.position);
                ship.rotation = Quaternion.Euler(-pose.rotation[0] * Mathf.Rad2Deg,
                    -pose.rotation[1] * Mathf.Rad2Deg, pose.rotation[2] * Mathf.Rad2Deg);
                ship.localScale = Vector3.one * pose.size;
            }
            bool visible = pose.stemSize > .001f;
            plate.gameObject.SetActive(visible);
            arm.gameObject.SetActive(visible);
            if (!visible) return;
            plate.position = StoryPlayer.Position(pose.platform);
            plate.localScale = Vector3.one * pose.scale;
            model.localRotation = Quaternion.Euler(0, -pose.turn * Mathf.Rad2Deg, pose.rotation[2] * Mathf.Rad2Deg);
            var pivot = new Vector3(0, 1.49f, 8.8f);
            var delta = plate.position - pivot;
            arm.position = pivot + delta * .5f;
            arm.rotation = Quaternion.FromToRotation(Vector3.up, delta.normalized);
            arm.localScale = new Vector3(.024f * pose.stemSize, delta.magnitude * .5f, .024f * pose.stemSize);
        }
    }

    [Serializable] public sealed class StoryRoom
    {
        public GameObject root;
        public TextAsset story;
        public Camera view;
        public CharacterController walker;
        public Renderer sea;
        public BoatRig ferry, school;
    }

    public sealed class StoryPlayer : MonoBehaviour
    {
        public StoryRoom[] rooms;
        public TextAsset routes;
        private StorySession session;
        private StoryRoom active;
        private Camera view => active.view;
        private CharacterController walker => active.walker;
        public StoryClock Clock => session?.Clock;
        public event Action<Outcome> Decided;
        public event Action<Outcome[]> Completed;

        private double frames;
        private float turn, pitch;
        private bool dragging;
        private Vector3 lastMouse;
        private Vector2 pad;
        private float padTurn;
        private MaterialPropertyBlock waterProperties;

        public static Vector3 Position(float[] p) => new Vector3(p[0], p[1], -p[2]);

        public static void Aim(Camera camera, Lens lens)
        {
            camera.transform.SetPositionAndRotation(Position(lens.eye), Quaternion.LookRotation(Position(lens.forward)));
            camera.fieldOfView = Camera.HorizontalToVerticalFieldOfView(lens.horizontalFov, camera.aspect);
        }

        private void Awake()
        {
            var data = Array.ConvertAll(rooms, room => JsonUtility.FromJson<StoryData>(room.story.text));
            session = new StorySession(data, JsonUtility.FromJson<Destinations>(routes.text));
            session.Decided += result => Decided?.Invoke(result);
            session.Completed += path => Completed?.Invoke(path);
            Draw();
        }

        private void Begin(bool play)
        {
            frames = 0;
            session.Begin(play);
            Draw();
        }

        private void Revisit(bool watch)
        {
            frames = 0;
            if (watch) session.Watch();
            else session.ChangeFirst();
            Draw();
        }

        private void ShowRoom()
        {
            active = rooms[session.Index];
            foreach (StoryRoom room in rooms) room.root.SetActive(room == active);
            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Flat;
            RenderSettings.ambientLight = Color.Lerp(view.backgroundColor, Color.white, .32f) * .74f;
            dragging = false;
            waterProperties = null;
        }

        private void ReturnToMark()
        {
            Lens lens = Clock.Data.control.camera;
            Vector3 mark = Position(lens.eye);
            walker.enabled = false;
            walker.transform.position = new Vector3(mark.x, 0, mark.z);
            walker.enabled = true;
            turn = lens.heading;
            pitch = -lens.pitch;
            dragging = false;
            Look();
        }

        private void Look()
        {
            view.transform.SetPositionAndRotation(walker.transform.position + Vector3.up * 1.6f, Quaternion.Euler(pitch, turn, 0));
        }

        private void Draw()
        {
            if (active != rooms[session.Index]) ShowRoom();
            var sea = active.sea;
            Sample sample = Clock.View;
            Aim(view, sample.camera);
            if (sea != null)
            {
                if (waterProperties == null) waterProperties = new MaterialPropertyBlock();
                sea.GetPropertyBlock(waterProperties);
                waterProperties.SetFloat("_StoryTime", (float)Math.Min(Clock.Frame, Clock.Duration - 1) / Clock.Data.fps);
                sea.SetPropertyBlock(waterProperties);
            }
            if (active.ferry?.ship != null)
            {
                active.ferry.Draw(sample.boats.left);
                active.school.Draw(sample.boats.right);
            }
            if (Clock.Waiting) ReturnToMark();
            else walker.enabled = false;
            pad = Vector2.zero;
            padTurn = 0;
        }

        private float Distance(Sample[] route)
        {
            Vector3 target = Position(route[route.Length - 1].camera.eye);
            target.y = 0;
            return Vector3.Distance(walker.transform.position, target);
        }

        private void Choose(string branch)
        {
            if (!Clock.Choose(branch)) return;
            frames = 0;
            Draw();
        }

        private void Skip()
        {
            if (!Clock.CanSkip) return;
            frames = 0;
            Clock.Skip();
            Draw();
        }

        private void Next()
        {
            if (Clock.Waiting || Clock.Ended) return;
            frames = 0;
            session.Next();
            Draw();
        }

        private static int Axis(KeyCode plus, KeyCode minus)
        {
            return (Input.GetKey(plus) ? 1 : 0) - (Input.GetKey(minus) ? 1 : 0);
        }

        private void Walk()
        {
            if (Input.GetKeyDown(KeyCode.R)) ReturnToMark();
            if (Input.GetKeyDown(KeyCode.Alpha1)) { Choose("left"); return; }
            if (Input.GetKeyDown(KeyCode.Alpha2)) { Choose("right"); return; }
            if (Input.GetKeyDown(KeyCode.Return))
            {
                if (Distance(Clock.Data.shots.left) <= .65f) { Choose("left"); return; }
                if (Distance(Clock.Data.shots.right) <= .65f) { Choose("right"); return; }
            }
            Vector3 mouse = Input.mousePosition;
            if (Input.GetMouseButtonDown(0))
            {
                dragging = mouse.y > Screen.height * .42f && mouse.y < Screen.height * .84f;
                lastMouse = mouse;
            }
            if (!Input.GetMouseButton(0)) dragging = false;
            if (dragging)
            {
                Vector3 motion = (mouse - lastMouse) * (125f / Mathf.Max(Screen.width, 1));
                turn += motion.x;
                pitch = Mathf.Clamp(pitch - motion.y, -78, 78);
                lastMouse = mouse;
            }
            float dt = Mathf.Min(Time.unscaledDeltaTime, .08f);
            turn += (Axis(KeyCode.E, KeyCode.Q) + padTurn) * 95 * dt;
            var input = Vector2.ClampMagnitude(pad + new Vector2(Axis(KeyCode.D, KeyCode.A), Axis(KeyCode.W, KeyCode.S)), 1);
            Vector3 move = Quaternion.Euler(0, turn, 0) * new Vector3(input.x, 0, input.y) * (dt * 3.4f);
            if (Clock.Data.coast) move.z = Mathf.Min(move.z, 13.5f - walker.transform.position.z);
            walker.Move(move);
            pad = Vector2.zero;
            padTurn = 0;
            Look();
        }

        private void Update()
        {
            if (Input.GetKeyDown(KeyCode.F)) { Begin(false); return; }
            if (Input.GetKeyDown(KeyCode.P)) { Begin(true); return; }
            if (Input.GetKeyDown(KeyCode.K)) { Skip(); return; }
            if (session.CanChange && Input.GetKeyDown(KeyCode.C)) { Revisit(false); return; }
            if (session.CanReplay && Input.GetKeyDown(KeyCode.W)) { Revisit(true); return; }
            if (Input.GetKeyDown(KeyCode.Space)) Clock.Pause(Clock.Running);
            if (Input.GetKeyDown(KeyCode.N)) { Next(); return; }
            if (Clock.Waiting) { Walk(); return; }
            if (!Clock.Running) return;
            frames += Time.unscaledDeltaTime * Clock.Data.fps;
            int whole = (int)frames;
            if (whole < 1) return;
            frames -= whole;
            session.Tick(whole);
            Draw();
        }

        private void OnApplicationFocus(bool focused)
        {
            if (focused || Clock == null) return;
            dragging = false;
            Clock.Pause(true);
        }

        private GUIStyle button, label;
        private void OnGUI()
        {
            if (Clock == null) return;
            if (button == null)
            {
                button = new GUIStyle(GUI.skin.button) { richText = false, fontSize = 19, wordWrap = true };
                label = new GUIStyle(GUI.skin.box) { richText = false, fontSize = 21, wordWrap = true, alignment = TextAnchor.MiddleCenter };
            }
            var original = GUI.matrix;
            var safe = Screen.safeArea;
            float scale = Mathf.Max(.01f, Mathf.Min(safe.width / 990f, safe.height / 560f));
            GUI.matrix = Matrix4x4.TRS(new Vector3(safe.x, Screen.height - safe.yMax), Quaternion.identity, Vector3.one * scale);
            float width = safe.width / scale, height = safe.height / scale;
            if (GUI.Button(new Rect(12, 10, 125, 50), "Watch film", button)) Begin(false);
            if (GUI.Button(new Rect(142, 10, 125, 50), rooms.Length > 1 ? "Play story" : "Play scene", button)) Begin(true);
            if (session.CanChange && GUI.Button(new Rect(272, 10, 196, 50), Clock.Ended ? "Choose again" : "Change first choice", button)) Revisit(false);
            if (session.CanReplay && GUI.Button(new Rect(473, 10, 167, 50), "Watch my choices", button)) Revisit(true);
            if (!Clock.Waiting && !Clock.Ended)
            {
                if (GUI.Button(new Rect(272, 10, 104, 50), Clock.Running ? "Pause" : "Resume", button)) Clock.Pause(Clock.Running);
                if (GUI.Button(new Rect(381, 10, 112, 50), "Next beat", button)) Next();
            }
            if (Clock.CanSkip && GUI.Button(new Rect(498, 10, 135, 50), "Skip opening", button)) Skip();
            GUI.Box(new Rect(width - 330, 10, 318, 50), (Clock.Ended ? "End" : "Frame " + Clock.Frame) + " / " + Clock.Duration, label);
            if (Clock.Waiting)
            {
                string[] names = { "Turn L", "Left", "Forward", "Back", "Right", "Turn R" };
                for (int i = 0; i < names.Length; i++)
                {
                    if (!GUI.RepeatButton(new Rect(12 + i * 110, 69, 105, 47), names[i], button)) continue;
                    if (i == 0 || i == 5) padTurn = i == 0 ? -1 : 1;
                    else pad = i == 1 ? Vector2.left : i == 2 ? Vector2.up : i == 3 ? Vector2.down : Vector2.right;
                }
                if (GUI.Button(new Rect(672, 69, 170, 47), "Back to mark", button)) ReturnToMark();
                float half = (width - 32) / 2;
                if (GUI.Button(new Rect(12, height - 88, half, 78), "A   " + Clock.Data.scene.left, button)) Choose("left");
                if (GUI.Button(new Rect(20 + half, height - 88, half, 78), "B   " + Clock.Data.scene.right, button)) Choose("right");
            }
            string text = Clock.Caption;
            if (session.Context.Length != 0) text = session.Context + "\n" + text;
            if (!string.IsNullOrEmpty(Clock.Clue)) text += "\n" + Clock.Clue;
            if (Clock.Result != null) text += "\n" + Clock.Result.Value;
            float captionHeight = Mathf.Min(height * .57f, 16 + label.CalcHeight(new GUIContent(text), width - 40));
            GUI.Box(new Rect(12, height - (Clock.Waiting ? 96 : 10) - captionHeight, width - 24, captionHeight), text, label);
            GUI.matrix = original;
        }
    }
}
