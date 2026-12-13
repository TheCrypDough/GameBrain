using System;
using System.Collections.Generic;
using UnityEngine;

namespace GameBrain.EnvironmentKit
{
    public sealed partial class GameBrainEnvironment
    {
        private FlightCourse course;
        private FlightRun run;
        private Keyframe[] mainTake;
        private bool racing, flightMenu, secondTake;
        private readonly double[] best = { double.PositiveInfinity, double.PositiveInfinity };
        private readonly List<Material> flightPaint = new List<Material>();
        private Transform aircraft, beacon;
        private readonly Transform[] rotors = new Transform[2];
        private float flightRadius;
        private readonly float[] heldUntil = new float[4];

        private Material Paint(Color color)
        {
            var paint = new Material(effectsShader) { color = color };
            flightPaint.Add(paint);
            return paint;
        }

        private static Transform Part(Transform parent, PrimitiveType kind, Material paint, Vector3 center, Vector3 size)
        {
            var item = GameObject.CreatePrimitive(kind);
            item.transform.SetParent(parent, false);
            item.GetComponent<Collider>().enabled = false;
            item.GetComponent<Renderer>().sharedMaterial = paint;
            item.transform.localPosition = center;
            item.transform.localScale = size;
            return item.transform;
        }

        private static void Ring(Transform parent, Material paint, float radius, float thickness)
        {
            var ring = parent.gameObject.AddComponent<LineRenderer>();
            ring.sharedMaterial = paint;
            ring.loop = true;
            ring.useWorldSpace = false;
            ring.widthMultiplier = thickness;
            ring.positionCount = 48;
            for (int i = 0; i < 48; ++i)
            {
                float angle = i * Mathf.PI / 24;
                ring.SetPosition(i, new Vector3(Mathf.Cos(angle), 0, Mathf.Sin(angle)) * radius);
            }
        }

        private void SetupFlight()
        {
            var data = JsonUtility.FromJson<FlightScene>(sceneDescription.text);
            if (data.flight?.gates == null || data.flight.gates.Length < 2) return;
            course = data.flight;
            mainTake = profile.keyframes;
            flightRadius = (float)course.radius;
            aircraft = new GameObject("Flight courier").transform;
            aircraft.SetParent(transform, false);
            aircraft.localScale = Vector3.one * flightRadius * .35f;
            var cream = Paint(new Color(1, .94f, .79f));
            var dark = Paint(new Color(.04f, .17f, .21f));
            var orange = Paint(new Color(1, .36f, .15f));
            var gold = Paint(new Color(1, .78f, .18f));
            Part(aircraft, PrimitiveType.Sphere, orange, Vector3.zero, new Vector3(.58f, .46f, 1.62f));
            Part(aircraft, PrimitiveType.Sphere, dark, new Vector3(0, .12f, .27f), new Vector3(.5f, .4f, .86f));
            Part(aircraft, PrimitiveType.Cube, cream, Vector3.zero, new Vector3(1.35f, .12f, .24f));
            for (int i = 0; i < 2; ++i)
            {
                float side = i == 0 ? -1 : 1;
                var duct = new GameObject("Rotor").transform;
                duct.SetParent(aircraft, false);
                duct.localPosition = Vector3.right * side * .71f;
                Ring(duct, dark, .38f, .11f);
                rotors[i] = Part(duct, PrimitiveType.Cube, cream, Vector3.zero, new Vector3(.68f, .04f, .08f));
                Part(aircraft, PrimitiveType.Cube, orange, new Vector3(.2f * side, .17f, -.59f), new Vector3(.08f, .33f, .3f));
            }
            beacon = new GameObject("Active beacon").transform;
            beacon.SetParent(transform, false);
            Ring(beacon, gold, flightRadius, flightRadius * .1f);
            Part(beacon, PrimitiveType.Cube, gold, Vector3.zero, Vector3.one * flightRadius * .32f).localRotation = Quaternion.Euler(45, 0, 45);
            SetFlight(true);
        }

        private void SetFlight(bool active)
        {
            racing = active;
            flightMenu = true;
            showCredits = false;
            touchUntil = 0;
            Array.Clear(heldUntil, 0, 4);
            run = new FlightRun();
            profile.keyframes = secondTake ? course.alternate : mainTake;
            Restart();
            buoy.gameObject.SetActive(!active);
            aircraft.gameObject.SetActive(active);
            beacon.gameObject.SetActive(active);
            aircraft.localRotation = Quaternion.identity;
            view.fieldOfView = active ? 59 : layout.storm ? 60 : 50;
            fly = active;
            tileUpdate = 0;
        }

        private void PlayFlight()
        {
            if (run.Status == FlightStatus.Finished || run.Status == FlightStatus.Expired) SetFlight(true);
            flightMenu = false;
        }

        private void OnApplicationFocus(bool focus)
        {
            if (!focus && racing) flightMenu = true;
            if (!focus && rescue != null) rescuePaused = true;
        }

        private void OnApplicationPause(bool paused)
        {
            if (paused && racing) flightMenu = true;
            if (paused && rescue != null) rescuePaused = true;
        }

        private bool HeldFlight(int index, KeyCode key, KeyCode arrow) =>
            Input.GetKey(key) || Input.GetKey(arrow) || Time.unscaledTime < heldUntil[index];

        private float Altitude(float east, float north) =>
            Mathf.Max((float)profile.waterLevel, Ground(east, north)) + Mathf.Max(2.5f, flightRadius * 1.35f);

        private void UpdateFlight()
        {
            if (Input.GetKeyDown(KeyCode.R)) { SetFlight(true); PlayFlight(); }
            else if (Input.GetKeyDown(KeyCode.P) || Input.GetKeyDown(KeyCode.Escape))
            {
                if (!flightMenu) flightMenu = true;
                else if (run.Status == FlightStatus.Running || run.Status == FlightStatus.Ready) PlayFlight();
            }
            else if (flightMenu && (Input.GetKeyDown(KeyCode.Space) || Input.GetKeyDown(KeyCode.Return))) PlayFlight();
            if (!flightMenu)
            {
                var wind = EnvironmentModel.LocalWind(profile.seed, EnvironmentModel.Sample(profile, run.Elapsed),
                    layout.east + run.East, layout.north + run.North);
                int x = (HeldFlight(0, KeyCode.D, KeyCode.RightArrow) ? 1 : 0) - (HeldFlight(1, KeyCode.A, KeyCode.LeftArrow) ? 1 : 0);
                int y = (HeldFlight(2, KeyCode.W, KeyCode.UpArrow) ? 1 : 0) - (HeldFlight(3, KeyCode.S, KeyCode.DownArrow) ? 1 : 0);
                run.Advance(course, x, y, wind.East, wind.North, Time.unscaledDeltaTime);
                if (run.Status == FlightStatus.Finished)
                {
                    int index = secondTake ? 1 : 0;
                    best[index] = Math.Min(best[index], run.Elapsed);
                    flightMenu = true;
                }
                else if (run.Status == FlightStatus.Expired) flightMenu = true;
            }
            state = EnvironmentModel.Sample(profile, run.Elapsed);
            flyingPosition = new Vector3((float)run.East, 0, (float)run.North);
            UpdateNearbyTiles();
            flyingPosition.y = Altitude(flyingPosition.x, flyingPosition.z);
            if (run.Elapsed > 0) flyingPosition.y = Mathf.Max(flyingPosition.y, aircraft.position.y - 3 * flightRadius * Time.unscaledDeltaTime);
            aircraft.position = flyingPosition;
            var velocity = new Vector3((float)run.EastSpeed, 0, (float)run.NorthSpeed);
            if (velocity.magnitude > course.speed * .05)
                aircraft.rotation = Quaternion.Slerp(aircraft.rotation, Quaternion.LookRotation(velocity) * Quaternion.Euler(10, 0, 0), Time.unscaledDeltaTime * 9);
            rotors[0].localRotation = Quaternion.Euler(0, (float)run.Elapsed * 2400, 0);
            rotors[1].localRotation = Quaternion.Inverse(rotors[0].localRotation);
            beacon.gameObject.SetActive(run.Reached < course.gates.Length);
            if (beacon.gameObject.activeSelf)
            {
                var gate = course.gates[run.Reached];
                beacon.position = new Vector3((float)gate.east, Altitude((float)gate.east, (float)gate.north), (float)gate.north);
                beacon.rotation = Quaternion.Euler(0, (float)run.Elapsed * 180, 0);
            }
            float zoom = flightRadius * Mathf.Max(1, .72f / view.aspect);
            view.farClipPlane = Mathf.Max(6500, zoom * 10);
            view.transform.position = flyingPosition + new Vector3(0, 5, -2.7f) * zoom;
            view.transform.LookAt(flyingPosition + Vector3.forward * zoom * .6f);
            UpdateWeather();
            float offset = Vector3.Distance(flyingPosition, view.transform.position);
            RenderSettings.fogStartDistance += offset;
            RenderSettings.fogEndDistance += offset + zoom * 3;
        }

        private void DrawFlight()
        {
            float w = Mathf.Min(430, Screen.width - 16), left = (Screen.width - w) / 2;
            var text = new GUIStyle(GUI.skin.label) { alignment = TextAnchor.MiddleCenter, wordWrap = true, richText = false, fontSize = 15 };
            if (flightMenu)
            {
                float top = Mathf.Max(6, (Screen.height - 284) / 2);
                GUI.Box(new Rect(left, top, w, 276), "");
                string headline = run.Status == FlightStatus.Finished ? $"Course complete  ·  {run.Elapsed:F1} s"
                    : run.Status == FlightStatus.Expired ? "Time’s up" : run.Status == FlightStatus.Running ? "Flight paused" : course.title;
                GUI.Label(new Rect(left + 8, top + 5, w - 16, 42), headline, text);
                double record = best[secondTake ? 1 : 0];
                string take = secondTake ? "Alternate" : "Main take";
                GUI.Label(new Rect(left + 8, top + 46, w - 16, 64), $"{run.Reached}/{course.gates.Length} beacons   ·   {course.seconds - run.Elapsed:F1} s left\nWASD or arrows to steer   ·   P to pause\n" +
                    take + (double.IsInfinity(record) ? "" : $"   ·   Best {record:F1} s"), text);
                string action = run.Status == FlightStatus.Running ? "Resume" : run.Status == FlightStatus.Ready ? "Start flight" : "Fly again";
                if (GUI.Button(new Rect(left + 12, top + 116, w - 24, 44), action)) PlayFlight();
                if (GUI.Button(new Rect(left + 12, top + 166, w - 24, 44), "Restart   R")) { SetFlight(true); PlayFlight(); }
                bool compare = course.alternate != null && course.alternate.Length > 0;
                float half = (w - 30) / 2;
                if (GUI.Button(new Rect(left + 12, top + 216, compare ? half : w - 24, 44), "Explore & credits   T")) SetFlight(false);
                if (compare && GUI.Button(new Rect(left + 18 + half, top + 216, half, 44), secondTake ? "Use main" : "Use alternate"))
                { secondTake = !secondTake; SetFlight(true); }
                return;
            }
            var gate = course.gates[run.Reached];
            double x = gate.east - run.East, y = gate.north - run.North;
            int bearing = ((int)Math.Round(Math.Atan2(x, y) * 4 / Math.PI) + 8) % 8;
            var local = EnvironmentModel.LocalWind(profile.seed, state, layout.east + run.East, layout.north + run.North);
            double speed = Math.Sqrt(local.East * local.East + local.North * local.North);
            const string headings = "↑↗→↘↓↙←↖";
            GUI.Box(new Rect(left, 10, w, 68), "");
            GUI.Label(new Rect(left + 4, 11, w - 86, 64),
                $"{run.Reached}/{course.gates.Length}   ·   {course.seconds - run.Elapsed:F1} s left\n{headings[bearing]}   {Math.Ceiling(Math.Sqrt(x*x + y*y))} m   ·   Wind {speed:F1} m/s", text);
            if (GUI.Button(new Rect(left + w - 82, 21, 73, 44), "Pause")) flightMenu = true;
            float bottom = Screen.height - 58;
            void Pad(int index, float offset, float height, string key)
            {
                if (GUI.RepeatButton(new Rect(12 + offset, bottom - height, 46, 46), key)) heldUntil[index] = Time.unscaledTime + .12f;
            }
            Pad(0, 98, 0, "→");
            Pad(1, 0, 0, "←");
            Pad(2, 49, 49, "↑");
            Pad(3, 49, 0, "↓");
            float width = Mathf.Min(195, Screen.width - 176);
            float span = (float)Math.Min((width - 18) / (course.east - course.west), 93 / (course.north - course.south));
            var center = new Vector2(Screen.width - width / 2 - 10, Screen.height - 66);
            Vector2 Map(double east, double north) => center + span * new Vector2((float)(east - (course.east + course.west) / 2),
                (float)((course.north + course.south) / 2 - north));
            GUI.Box(new Rect(Screen.width - width - 10, Screen.height - 122, width, 112), "");
            Color initial = GUI.color;
            void Dot(Vector2 location, Color color, float size)
            {
                GUI.color = color;
                GUI.DrawTexture(new Rect(location.x - size / 2, location.y - size / 2, size, size), Texture2D.whiteTexture);
            }
            for (int i = 0; i < course.gates.Length; i++)
                Dot(Map(course.gates[i].east, course.gates[i].north), i == run.Reached ? Color.yellow : i < run.Reached ? Color.green : Color.white, i == run.Reached ? 10 : 6);
            Dot(Map(run.East, run.North), Color.cyan, 8);
            GUI.color = initial;
        }
    }
}
