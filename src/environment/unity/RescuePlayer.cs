using System;
using UnityEngine;

namespace GameBrain.EnvironmentKit
{
    public sealed partial class GameBrainEnvironment
    {
        public TextAsset rescueBuildings;
        private RescueChart rescue;
        private RescueRun boat;
        private Transform seaSurface, lifeRaft;
        private bool rescuePaused = true, bowView;
        private double seaClock;

        private void SetupRescue()
        {
            mainTake = profile.keyframes;
            var orange = Paint(new Color(1, .27f, .04f));
            var cream = Paint(new Color(1, .95f, .75f));
            var navy = Paint(new Color(.04f, .12f, .19f));
            var gold = Paint(new Color(1, .76f, .08f));
            buoy.name = "Rescue launch";
            Part(buoy, PrimitiveType.Sphere, navy, new Vector3(0, -.12f, .12f), new Vector3(1.96f, .82f, 4.68f));
            Part(buoy, PrimitiveType.Cube, cream, new Vector3(0, .16f, -.26f), new Vector3(1.54f, .24f, 3.44f));
            Part(buoy, PrimitiveType.Cube, navy, new Vector3(0, .55f, .91f), new Vector3(1.14f, .58f, .38f));
            Part(buoy, PrimitiveType.Cube, orange, new Vector3(0, .14f, -2.08f), new Vector3(.56f, .88f, .52f));
            for (int side = -1; side <= 1; side += 2)
            {
                Part(buoy, PrimitiveType.Sphere, orange, new Vector3(side * .81f, .16f, -.2f), new Vector3(.45f, .48f, 4.02f));
                var bow = Part(buoy, PrimitiveType.Sphere, orange, new Vector3(side * .44f, .2f, 1.82f), new Vector3(.43f, .47f, 1.46f));
                bow.localRotation = Quaternion.Euler(0, -side * 39, 0);
            }
            lifeRaft = new GameObject("Next crew").transform;
            lifeRaft.SetParent(transform, false);
            Ring(lifeRaft, gold, 1.52f, .42f);
            Part(lifeRaft, PrimitiveType.Cylinder, navy, Vector3.zero, new Vector3(2.98f, .1f, 2.98f));
            Part(lifeRaft, PrimitiveType.Cylinder, cream, Vector3.up * 1.55f, new Vector3(.06f, 1.55f, .06f));
            Part(lifeRaft, PrimitiveType.Cube, orange, new Vector3(.46f, 2.84f, 0), new Vector3(.95f, .56f, .08f));
            for (int i = -1; i <= 1; i += 2)
            {
                Part(lifeRaft, PrimitiveType.Sphere, orange, new Vector3(i * .64f, .42f, 0), new Vector3(.62f, .68f, .62f));
                Part(lifeRaft, PrimitiveType.Sphere, cream, new Vector3(i * .64f, .85f, 0), Vector3.one * .39f);
            }
            ResetRescue();
        }

        private double RescueWater(double x, double z) =>
            EnvironmentModel.Water(profile.waterLevel, waves, state, x, -z, coastal, bed, region);

        private void ResetRescue()
        {
            profile.keyframes = secondTake ? rescue.alternate : mainTake;
            Restart();
            Array.Clear(heldUntil, 0, heldUntil.Length);
            boat = new RescueRun(rescue, profile.waterLevel, RescueWater, region, rescueBuildings?.bytes);
            seaClock = 0;
            rescuePaused = true;
            tileUpdate = 0;
        }

        private Rect HelmKey(int key)
        {
            float size = Mathf.Min(78, (Screen.width - 44) / 4f);
            float x = key < 2 ? 8 + key * (size + 4) : Screen.width - 8 - size - (3 - key) * (size + 4);
            return new Rect(x, Screen.height - size - 14, size, size);
        }

        private void UpdateRescue()
        {
            if (Input.GetKeyDown(KeyCode.R)) ResetRescue();
            if (Input.GetKeyDown(KeyCode.V)) bowView = !bowView;
            if (!showCredits && (Input.GetKeyDown(KeyCode.Space) || Input.GetKeyDown(KeyCode.P)))
            {
                if (boat.Finished) ResetRescue();
                rescuePaused = !rescuePaused;
            }
            float dt = rescuePaused ? 0 : Mathf.Min(.05f, Time.unscaledDeltaTime);
            if (boat.Underway) seaClock += dt;
            state = EnvironmentModel.Sample(profile, seaClock);
            if (!boat.Underway) boat.Y = RescueWater(0, 0) + .17;
            if (dt > 0)
            {
                for (int i = 0; i < Input.touchCount; ++i)
                {
                    var finger = Input.GetTouch(i);
                    if (finger.phase == TouchPhase.Ended || finger.phase == TouchPhase.Canceled) continue;
                    var point = new Vector2(finger.position.x, Screen.height - finger.position.y);
                    for (int j = 0; j < 4; j++) if (HelmKey(j).Contains(point)) heldUntil[j] = Time.unscaledTime + .05f;
                }
                int Axis(int i, KeyCode key, KeyCode arrow) => HeldFlight(i, key, arrow) ? 1 : 0;
                int steer = Axis(1, KeyCode.D, KeyCode.RightArrow) - Axis(0, KeyCode.A, KeyCode.LeftArrow);
                int drive = Axis(3, KeyCode.W, KeyCode.UpArrow) - Axis(2, KeyCode.S, KeyCode.DownArrow);
                boat.Pilot(dt, drive, steer, state);
                if (boat.Finished) rescuePaused = true;
            }
            var position = new Vector3((float)boat.X, (float)boat.Y, -(float)boat.Z);
            var yaw = Quaternion.Euler(0, (float)boat.Heading * Mathf.Rad2Deg, 0);
            velocity = new Vector2((float)boat.Vx, -(float)boat.Vz);
            buoy.SetPositionAndRotation(position, yaw * Quaternion.Euler(-(float)boat.Pitch * Mathf.Rad2Deg, 0, (float)boat.Roll * Mathf.Rad2Deg));
            if (seaSurface != null) seaSurface.position = new Vector3(position.x, (float)profile.waterLevel, position.z);
            lifeRaft.gameObject.SetActive(!boat.Finished);
            var pointAt = boat.Target;
            lifeRaft.position = new Vector3((float)pointAt.x, (float)RescueWater(pointAt.x, pointAt.z) + .23f, -(float)pointAt.z);
            UpdateNearbyTiles();
            var eye = position + yaw * (bowView ? new Vector3(0, 1.42f, 1.28f) : new Vector3(0, 4.2f, -8.6f));
            eye.y = Mathf.Max(eye.y, (float)RescueWater(eye.x, -eye.z) + .85f);
            if (region != null) eye.y = Mathf.Max(eye.y, Ground(eye.x, eye.z) + 1.4f);
            view.transform.position = eye;
            view.transform.LookAt(position + yaw * new Vector3(0, .85f, bowView ? 16 : 4));
            if (boat.Underway && dt > 0) UpdateGarment(dt);
            UpdateWeather();
        }

        private void DrawRescue()
        {
            float w = Mathf.Min(Screen.width - 20, 448), x = (Screen.width - w) * .5f;
            var text = new GUIStyle(GUI.skin.label) { alignment = TextAnchor.MiddleCenter, fontSize = 15, wordWrap = true };
            string speed = rescue.moored ? "ground" : "water";
            string title = rescue.moored ? "Coastal rescue" : "Sea rescue";
            if (rescuePaused)
            {
                float y = Mathf.Max(0, (Screen.height - 270) * .5f);
                GUI.Box(new Rect(x, y, w, 270), "");
                GUI.Label(new Rect(x + 8, y + 4, w - 16, 38), boat.Finished ?
                    $"All {boat.Aboard} crews safe  /  {boat.Elapsed:F1} s" : title + (secondTake ? "  /  Take B" : "  /  Take A"), text);
                GUI.Label(new Rect(x + 12, y + 38, w - 24, 74),
                    $"Steer with WASD or arrows. Brake with S.\nHold within {rescue.pickupRadius} m for {rescue.alongsideSeconds} s at {rescue.pickupSpeed} m/s or less over {speed}.", text);
                if (GUI.Button(new Rect(x + 10, y + 116, w - 20, 44), boat.Finished ? "Play again" : boat.Elapsed > 0 ? "Resume" : "Take the helm"))
                {
                    if (boat.Finished) ResetRescue();
                    rescuePaused = false;
                }
                float half = (w - 24) / 2;
                if (GUI.Button(new Rect(x + 10, y + 166, half, 44), "Reset   R")) ResetRescue();
                if (GUI.Button(new Rect(x + 14 + half, y + 166, half, 44), bowView ? "Chase view" : "Bow view")) bowView = !bowView;
                if (rescue.alternate?.Length > 0 && GUI.Button(new Rect(x + 10, y + 216, w - 20, 44), secondTake ? "Use main weather" : "Use alternate weather"))
                { secondTake = !secondTake; ResetRescue(); }
                return;
            }
            GUI.Box(new Rect(x, 10, w, 90), "");
            float bearing = Mathf.DeltaAngle(0, (float)boat.Bearing * Mathf.Rad2Deg);
            string steer = Mathf.Abs(bearing) < 5 ? "Ahead" : (bearing < 0 ? "Left " : "Right ") + Mathf.RoundToInt(Mathf.Abs(bearing)) + "°";
            GUI.Label(new Rect(x, 12, w - 74, 52),
                $"{boat.Aboard}/{boat.Rafts.Length} safe    {steer}    {boat.Distance:F0} m\n{boat.Speed:F1} m/s over {speed}    {boat.Elapsed:F1} s", text);
            if (GUI.Button(new Rect(x + w - 73, 16, 66, 44), "Pause")) rescuePaused = true;
            GUI.Label(new Rect(x, 61, w, 36), boat.Grounded ? "Grounded · Reverse and turn" : boat.Alongside > 0 ?
                $"Hold alongside · {boat.Alongside / rescue.alongsideSeconds:P0}" :
                $"Within {rescue.pickupRadius} m · Slow to {rescue.pickupSpeed} m/s", text);
            for (int i = 0; i < 4; ++i)
                if (GUI.RepeatButton(HelmKey(i), i == 0 ? "Left" : i == 1 ? "Right" : i == 2 ? "Brake" : "Ahead"))
                    heldUntil[i] = Time.unscaledTime + .05f;
        }
    }
}
