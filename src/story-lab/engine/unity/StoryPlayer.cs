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

    public sealed class StoryPlayer : MonoBehaviour
    {
        public TextAsset story;
        public Camera view;
        public CharacterController walker;
        public Renderer sea;
        public BoatRig ferry, school;
        public StoryClock Clock { get; private set; }
        public event Action<Outcome> Decided;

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
            Clock = new StoryClock(JsonUtility.FromJson<StoryData>(story.text));
            Clock.Decided += result => Decided?.Invoke(result);
            Begin(false);
        }

        private void Begin(bool play)
        {
            frames = 0;
            Clock.Begin(play);
            Draw();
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
            Sample sample = Clock.View;
            Aim(view, sample.camera);
            if (sea != null)
            {
                if (waterProperties == null) waterProperties = new MaterialPropertyBlock();
                sea.GetPropertyBlock(waterProperties);
                waterProperties.SetFloat("_StoryTime", (float)Math.Min(Clock.Frame, Clock.Duration - 1) / Clock.Data.fps);
                sea.SetPropertyBlock(waterProperties);
            }
            if (ferry?.ship != null)
            {
                ferry.Draw(sample.boats.left);
                school.Draw(sample.boats.right);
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
            Clock.Next();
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
            if (Input.GetKeyDown(KeyCode.Space)) Clock.Pause(Clock.Running);
            if (Input.GetKeyDown(KeyCode.N)) { Next(); return; }
            if (Clock.Waiting) { Walk(); return; }
            if (!Clock.Running) return;
            frames += Time.unscaledDeltaTime * Clock.Data.fps;
            int whole = (int)frames;
            if (whole < 1) return;
            frames -= whole;
            Clock.Tick(whole);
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
            if (GUI.Button(new Rect(142, 10, 125, 50), "Play scene", button)) Begin(true);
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
            if (!string.IsNullOrEmpty(Clock.Clue)) text += "\n" + Clock.Clue;
            if (Clock.Result != null) text += "\n" + Clock.Result.Value;
            float captionHeight = Mathf.Min(height * .53f, 16 + label.CalcHeight(new GUIContent(text), width - 40));
            GUI.Box(new Rect(12, height - (Clock.Waiting ? 96 : 10) - captionHeight, width - 24, captionHeight), text, label);
            GUI.matrix = original;
        }
    }
}
