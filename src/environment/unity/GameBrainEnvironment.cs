using System;
using GameBrain.FittingKit;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace GameBrain.EnvironmentKit
{
    public sealed partial class GameBrainEnvironment : MonoBehaviour
    {
        public TextAsset timeline, sceneDescription, coastalWaves, regionalWater, terrainCredits;
        public Shader waterShader, stormShader, effectsShader;
        public Material hullMaterial;
        public Camera view;
        public Light sun;
        public Transform[] tiles;
        public GameObject[] overviewTiles;

        private EnvironmentProfile profile;
        private SceneData layout;
        private CoastalField coastal;
        private RegionalField region;
        private Wave[] waves;
        private readonly double[] bed = new double[7];
        private readonly Dictionary<long, Strike?> strikes = new Dictionary<long, Strike?>();
        private readonly HashSet<long> played = new HashSet<long>();
        private readonly List<AudioSource> voices = new List<AudioSource>();
        private AudioClip thunder;
        private Transform buoy;
        private Material water;
        private Mesh waterMesh;
        private Texture2D coastalPhase, coastalGain, regionalDepth;
        private ParticleSystem rain;
        private Material rainMaterial, boltMaterial;
        private EnvironmentStormCamera stormCamera;
        private LineRenderer bolt;
        private Vector2 velocity, touch;
        private Vector3 flyingPosition;
        private WeatherState state;
        private float touchUntil, tileUpdate;
        private double start;
        private long ordinal = -1;
        public LiveGarment fittedOperator;
        private GarmentMountMotion wearMotion;
        private bool fly, showCredits, inspectGarment;
        private Vector2 creditScroll;

        public void ReadSource()
        {
            profile = JsonUtility.FromJson<EnvironmentProfile>(timeline.text);
            layout = JsonUtility.FromJson<SceneData>(sceneDescription.text);
            if (profile.schema != 1 || profile.keyframes == null || profile.keyframes.Length < 2 ||
                layout.tiles == null || (layout.storm && profile.storm == null))
                throw new InvalidOperationException("The environment source is missing or malformed.");
        }

        private void Start()
        {
            ReadSource();
            if (tiles.Length != layout.tiles.Length) throw new InvalidOperationException("Assemble the pinned terrain and district tiles before playing.");
            BuildTraffic();
            waves = EnvironmentModel.Waves(profile.seed, layout.east, layout.north);
            if (layout.coastalSamples > 0) coastal = new CoastalField(coastalWaves.bytes, layout.coastalSamples, layout.coastalSpan);
            if (layout.regionalColumns != 0 || layout.regionalRows != 0)
                region = new RegionalField(regionalWater != null ? regionalWater.bytes : null, layout);
            rescue = JsonUtility.FromJson<RescueScene>(sceneDescription.text).rescue;
            if (rescue?.rafts == null || rescue.rafts.Length == 0) rescue = null;
            BuildWater();
            BuildBuoy();
            BuildRain();
            if (layout.storm)
            {
                stormCamera = view.gameObject.AddComponent<EnvironmentStormCamera>();
                stormCamera.Configure(view, stormShader);
                if (profile.storm.thunder) BuildLightning();
            }
            view.clearFlags = CameraClearFlags.SolidColor;
            view.farClipPlane = 6500;
            view.fieldOfView = layout.storm ? 60 : 50;
            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.Linear;
            RenderSettings.ambientMode = AmbientMode.Flat;
            RenderSettings.ambientLight = new Color(.58f, .66f, .72f);
            Restart();
            SetupFlight();
            if (rescue != null) SetupRescue();
            Debug.Log("GameBrain environment stage ready.");
        }

        private void BuildWater()
        {
            float step = coastal == null ? .57f : .30f;
            int columns = Mathf.Clamp(Mathf.CeilToInt((float)layout.waterWidth / step), 48, 512);
            int rows = Mathf.Clamp(Mathf.CeilToInt((float)layout.waterLength / step), 48, 512);
            if (region != null) columns = rows = 320;
            float width = region == null ? (float)layout.waterWidth : 2;
            float length = region == null ? (float)layout.waterLength : 2;
            bool ocean = rescue != null && region == null;
            if (ocean) { columns = rows = 256; width = length = 1024; }
            float Axis(float t) => ocean ? t * (.055f + 3.78f * t * t) : t;
            int stride = columns + 1;
            var vertices = new Vector3[stride * (rows + 1)];
            var indices = new int[columns * rows * 6];
            int triangle = 0;
            for (int y = 0; y <= rows; y++)
            {
                for (int x = 0; x <= columns; x++)
                {
                    int a = y * stride + x;
                    vertices[a] = new Vector3(Axis(x / (float)columns - .5f) * width, 0, Axis(y / (float)rows - .5f) * length);
                    if (x == columns || y == rows) continue;
                    indices[triangle++] = a;
                    indices[triangle++] = a + stride;
                    indices[triangle++] = a + 1;
                    indices[triangle++] = a + 1;
                    indices[triangle++] = a + stride;
                    indices[triangle++] = a + stride + 1;
                }
            }
            waterMesh = new Mesh { name = "Environment waves", indexFormat = IndexFormat.UInt32 };
            waterMesh.SetVertices(vertices);
            waterMesh.SetTriangles(indices, 0);
            waterMesh.bounds = new Bounds(Vector3.zero, new Vector3((float)layout.waterWidth, 12, (float)layout.waterLength));
            var surface = new GameObject("Water", typeof(MeshFilter), typeof(MeshRenderer));
            if (ocean)
            {
                seaSurface = surface.transform;
                waterMesh.bounds = new Bounds(Vector3.zero, new Vector3(width, 16, length));
            }
            surface.transform.SetParent(transform);
            surface.transform.position = new Vector3(0, (float)profile.waterLevel, 0);
            surface.GetComponent<MeshFilter>().sharedMesh = waterMesh;
            water = new Material(waterShader);
            surface.GetComponent<MeshRenderer>().sharedMaterial = water;
            water.SetVector("_BandA", WaterBand(waves[0]));
            water.SetVector("_BandB", WaterBand(waves[1]));
            water.SetVector("_BandC", WaterBand(waves[2]));
            water.SetVector("_WavePhase", new Vector4((float)waves[0].Phase, (float)waves[1].Phase, (float)waves[2].Phase, 0));
            water.SetVector("_Share", new Vector4((float)waves[0].Share, (float)waves[1].Share, (float)waves[2].Share, 0));
            if (region != null)
            {
                var rect = new Vector4((float)region.West, (float)region.South,
                    (float)(region.East - region.West), (float)(region.North - region.South));
                waterMesh.bounds = new Bounds(new Vector3(rect.x + rect.z / 2, 0, rect.y + rect.w / 2), new Vector3(rect.z, 12, rect.w));
                regionalDepth = new Texture2D(region.Columns, region.Rows, TextureFormat.RFloat, false, true) {
                    wrapMode = TextureWrapMode.Clamp, filterMode = FilterMode.Point
                };
                regionalDepth.SetPixelData(region.Depths, 0);
                regionalDepth.Apply(false, true);
                water.SetVector("_Region", rect);
                water.SetVector("_Grid", new Vector4(region.Columns, region.Rows, 0, 0));
                water.SetTexture("_RegionalDepth", regionalDepth);
            }
            if (coastal == null) return;
            coastalPhase = WaterTexture(coastal.Phase);
            coastalGain = WaterTexture(coastal.Gain);
            water.SetFloat("_Coastal", 1);
            water.SetFloat("_CoastalWidth", coastal.Samples);
            water.SetFloat("_CoastalSpan", (float)coastal.Span);
            water.SetTexture("_CoastalPhase", coastalPhase);
            water.SetTexture("_CoastalGain", coastalGain);
        }

        private static Vector4 WaterBand(Wave wave) =>
            new Vector4((float)wave.East, (float)wave.North, (float)wave.Number, (float)wave.Speed);

        private Texture2D WaterTexture(float[] data)
        {
            var texture = new Texture2D(coastal.Samples, coastal.Samples, TextureFormat.RGBAFloat, false, true) {
                wrapMode = TextureWrapMode.Clamp, filterMode = FilterMode.Point
            };
            texture.SetPixelData(data, 0);
            texture.Apply(false, true);
            return texture;
        }

        private void BuildBuoy()
        {
            buoy = new GameObject("Buoy").transform;
            buoy.SetParent(transform);
            if (rescue != null && !layout.fittedOperator) return;
            var hull = GameObject.CreatePrimitive(PrimitiveType.Cube);
            hull.transform.SetParent(buoy, false);
            hull.transform.localScale = layout.fittedOperator ? new Vector3(1.30f, .595f, 1.80f) : new Vector3(1.04f, .47f, 1.52f);
            hull.GetComponent<Collider>().enabled = false;
            hull.GetComponent<MeshRenderer>().sharedMaterial = hullMaterial;
            if (layout.fittedOperator)
            {
                hull.transform.localPosition = Vector3.up * .0575f;
                if (fittedOperator != null) fittedOperator.transform.SetParent(buoy, false);
                return;
            }
            var mast = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            mast.transform.SetParent(buoy, false);
            mast.transform.localPosition = Vector3.up * .76f;
            mast.transform.localScale = new Vector3(.09f, .63f, .09f);
            mast.GetComponent<Collider>().enabled = false;
        }

        private void BuildRain()
        {
            var drops = new GameObject("Weather precipitation");
            drops.transform.SetParent(transform);
            drops.transform.rotation = Quaternion.Euler(90, 0, 0);
            rain = drops.AddComponent<ParticleSystem>();
            var main = rain.main;
            main.startSpeed = 14;
            main.startLifetime = .85f;
            main.startSize = .034f;
            main.maxParticles = 360;
            main.simulationSpace = ParticleSystemSimulationSpace.World;
            main.startColor = new Color(.68f, .80f, .86f, .7f);
            var shape = rain.shape;
            shape.shapeType = ParticleSystemShapeType.Box;
            shape.scale = new Vector3(28, 28, .05f);
            var renderer = drops.GetComponent<ParticleSystemRenderer>();
            renderer.renderMode = ParticleSystemRenderMode.Stretch;
            renderer.lengthScale = 11;
            if (effectsShader != null)
            {
                rainMaterial = new Material(effectsShader);
                renderer.sharedMaterial = rainMaterial;
            }
            rain.Play();
        }

        private void BuildLightning()
        {
            bolt = new GameObject("Cloud lightning").AddComponent<LineRenderer>();
            bolt.transform.SetParent(transform);
            bolt.startWidth = 2;
            bolt.endWidth = .55f;
            if (effectsShader != null)
            {
                boltMaterial = new Material(effectsShader);
                bolt.sharedMaterial = boltMaterial;
            }
            bolt.enabled = false;
            const int rate = 22050;
            var samples = new float[Mathf.RoundToInt(rate * 2.65f)];
            var random = new System.Random(profile.seed);
            double rumble = 0, crack = 0;
            for (int i = 0; i < samples.Length; i++)
            {
                double t = (double)i / rate, noise = random.NextDouble() * 2 - 1;
                rumble += (noise - rumble) * .055;
                crack += (noise - crack) * .34;
                double roll = Math.Sin(Math.PI * t / 2.65) * Math.Exp(-1.1 * t);
                double snap = (Math.Exp(-14 * t) + Math.Exp(-11 * Math.Abs(t - .25)) * .43) * Math.Min(1, 85 * t);
                samples[i] = (float)EnvironmentModel.Clamp(rumble * roll * 3.3 + crack * snap * .6, -.95, .95);
            }
            thunder = AudioClip.Create("Distance-delayed thunder", samples.Length, 1, rate, false);
            thunder.SetData(samples, 0);
        }

        private Vector3 StrikePosition(Strike strike) =>
            new Vector3((float)strike.East, (float)(strike.Up + profile.waterLevel), (float)strike.North);

        private float UpdateLightning()
        {
            if (bolt == null) return 0;
            long index = (long)(state.Time / EnvironmentModel.StrikePeriod);
            if (index != ordinal)
            {
                ordinal = index;
                for (long i = Math.Max(0, index - 4); i <= index; i++)
                    if (!strikes.ContainsKey(i)) strikes.Add(i, EnvironmentModel.Lightning(profile, i));
                foreach (long old in new List<long>(strikes.Keys))
                    if (old < index - 4) strikes.Remove(old);
                played.RemoveWhere(old => old < index - 4);
                if (strikes[index].HasValue)
                {
                    Strike strike = strikes[index].Value;
                    var random = new System.Random(profile.seed + (int)(index % 65521) * 31);
                    var direction = new Vector3((float)Math.Cos(strike.Tilt), -.28f, (float)Math.Sin(strike.Tilt));
                    var points = new Vector3[13];
                    for (int i = 0; i < points.Length; i++)
                        points[i] = StrikePosition(strike) + direction * (i * 27 - 160)
                            + new Vector3((float)random.NextDouble() * 28 - 14, (float)random.NextDouble() * 36 - 18, (float)random.NextDouble() * 28 - 14);
                    bolt.positionCount = points.Length;
                    bolt.SetPositions(points);
                    stormCamera.Bolt = StrikePosition(strike);
                }
            }
            float pulse = (float)EnvironmentModel.Flash(strikes[index], state.Time);
            bolt.enabled = pulse > .065f;
            bolt.startColor = bolt.endColor = new Color(.64f, .75f, 1, Mathf.Clamp01(pulse * 2));
            foreach (var pair in strikes)
            {
                if (!pair.Value.HasValue || played.Contains(pair.Key)) continue;
                Strike strike = pair.Value.Value;
                Vector3 point = StrikePosition(strike);
                float distance = Vector3.Distance(view.transform.position, point);
                double after = state.Time - strike.Time - distance / 343;
                if (distance >= 9000 || after < 0 || after > .18) continue;
                played.Add(pair.Key);
                var voice = new GameObject("Thunder arrival").AddComponent<AudioSource>();
                voice.transform.SetParent(transform);
                voice.transform.position = point;
                voice.spatialBlend = 1;
                voice.minDistance = 550;
                voice.maxDistance = 9000;
                voice.clip = thunder;
                voice.volume = (float)strike.Strength * .82f;
                voices.Add(voice);
                voice.Play();
            }
            for (int i = voices.Count - 1; i >= 0; i--)
            {
                if (voices[i].isPlaying) continue;
                Destroy(voices[i].gameObject);
                voices.RemoveAt(i);
            }
            return pulse;
        }

        private void Restart()
        {
            start = Time.unscaledTimeAsDouble;
            fly = false;
            inspectGarment = false;
            wearMotion = default;
            if (fittedOperator != null) fittedOperator.ResetFitting();
            velocity = Vector2.zero;
            buoy.position = new Vector3(layout.mapped ? 0 : -7, (float)profile.waterLevel + .13f, layout.mapped ? 0 : -4);
            buoy.rotation = Quaternion.identity;
            ordinal = -1;
            strikes.Clear();
            played.Clear();
            foreach (var voice in voices) { voice.Stop(); Destroy(voice.gameObject); }
            voices.Clear();
        }

        private void SwitchMode()
        {
            fly = !fly;
            inspectGarment = false;
            if (fly) flyingPosition = buoy.position + Vector3.up * 90;
            velocity = Vector2.zero;
        }

        private void InspectGarment()
        {
            if (fittedOperator == null || !fittedOperator.Ready) return;
            inspectGarment = !inspectGarment;
            fly = false;
        }

        private void UpdateGarment(float delta)
        {
            if (fittedOperator == null || !fittedOperator.Ready) return;
            Vector3 point = buoy.TransformPoint(Vector3.up * fittedOperator.WearHeight);
            wearMotion.Sample(new System.Numerics.Vector3(point.x, point.y, point.z), delta);
            Vector3 velocity = new Vector3(wearMotion.Velocity.X, wearMotion.Velocity.Y, wearMotion.Velocity.Z);
            Vector3 acceleration = new Vector3(wearMotion.Acceleration.X, wearMotion.Acceleration.Y, wearMotion.Acceleration.Z);
            var gust = EnvironmentModel.LocalWind(profile.seed, state, layout.east + buoy.position.x, layout.north + buoy.position.z);
            fittedOperator.Advance(delta, new Vector3((float)gust.East, 0, (float)gust.North) - velocity,
                Vector3.down * 9.81f - acceleration, (float)state.Rain);
        }

        private float Ground(float east, float north)
        {
            float height = Mathf.Max((float)layout.highest, (float)profile.waterLevel) + 25;
            return Physics.Raycast(new Vector3(east, height, north), Vector3.down, out RaycastHit hit, 20000,
                Physics.DefaultRaycastLayers, QueryTriggerInteraction.Ignore) ? hit.point.y : float.NegativeInfinity;
        }

        private double WaveAt(float east, float north) => EnvironmentModel.Water(profile.waterLevel, waves, state, east, north, coastal, bed, region);

        private void Update()
        {
            if (rescue != null) { UpdateRescue(); return; }
            if (course != null && Input.GetKeyDown(KeyCode.T)) SetFlight(!racing);
            if (racing) { UpdateFlight(); return; }
            if (Input.GetKeyDown(KeyCode.R)) Restart();
            if (Input.GetKeyDown(KeyCode.F)) SwitchMode();
            if (Input.GetKeyDown(KeyCode.C)) InspectGarment();
            float delta = Mathf.Min(.05f, Time.unscaledDeltaTime);
            state = EnvironmentModel.Sample(profile, Time.unscaledTimeAsDouble - start);
            bool Held(KeyCode primary, KeyCode alternate) => Input.GetKey(primary) || Input.GetKey(alternate);
            var direction = new Vector2((Held(KeyCode.D, KeyCode.RightArrow) ? 1 : 0) - (Held(KeyCode.A, KeyCode.LeftArrow) ? 1 : 0),
                (Held(KeyCode.W, KeyCode.UpArrow) ? 1 : 0) - (Held(KeyCode.S, KeyCode.DownArrow) ? 1 : 0));
            if (Time.unscaledTime < touchUntil) direction += touch;
            direction = Vector2.ClampMagnitude(direction, 1);
            if (fly)
            {
                float east = Mathf.Clamp(flyingPosition.x + direction.x * 145 * delta, (float)layout.west, (float)layout.right);
                float north = Mathf.Clamp(flyingPosition.z + direction.y * 145 * delta, (float)layout.south, (float)layout.top);
                float ground = Mathf.Max((float)profile.waterLevel, Ground(east, north));
                flyingPosition = new Vector3(east, Mathf.Max(ground + 20, Mathf.Lerp(flyingPosition.y, ground + 92, delta * 3)), north);
                view.transform.SetPositionAndRotation(flyingPosition, Quaternion.LookRotation(new Vector3(0, -.5f, 1)));
            }
            else
            {
                Vector3 position = buoy.position;
                var current = new Vector2((float)state.CurrentEast, (float)state.CurrentNorth);
                velocity = Vector2.Lerp(velocity, direction * 5 + current * .62f, 1 - Mathf.Exp(-4.5f * delta));
                var next = new Vector2(position.x, position.z) + velocity * delta;
                if (region == null)
                {
                    next.x = Mathf.Clamp(next.x, -(float)layout.waterWidth / 2 + .7f, (float)layout.waterWidth / 2 - .7f);
                    next.y = Mathf.Clamp(next.y, -(float)layout.waterLength / 2 + .7f, (float)layout.waterLength / 2 - .7f);
                }
                float ground = Ground(next.x, next.y);
                if (region == null ? ground < profile.waterLevel - .19 : region.CanEnter(next.x, next.y, ground, profile.waterLevel))
                { position.x = next.x; position.z = next.y; }
                else velocity = Vector2.zero;
                position.y = Mathf.Lerp(position.y, (float)WaveAt(position.x, position.z) + .13f, delta * 12);
                buoy.position = position;
                float pitch = (float)(WaveAt(position.x, position.z - .55f) - WaveAt(position.x, position.z + .55f)) * 34;
                float roll = (float)(WaveAt(position.x + .44f, position.z) - WaveAt(position.x - .44f, position.z)) * 43;
                buoy.rotation = Quaternion.Euler(Mathf.Clamp(pitch, -24, 24), 0, Mathf.Clamp(roll, -24, 24));
                if (inspectGarment)
                {
                    view.transform.position = position + new Vector3(1.92f, 1.42f, -3.02f);
                    view.transform.LookAt(position + Vector3.up * fittedOperator.WearHeight);
                }
                else
                {
                    var offset = region == null ? new Vector3(16, 16, -25) : new Vector3(6, 7, -11);
                    view.transform.position = new Vector3(position.x, (float)profile.waterLevel, position.z) + offset;
                    view.transform.LookAt(new Vector3(position.x, layout.storm ? (float)profile.waterLevel + offset.y * .425f : position.y, position.z));
                }
            }
            UpdateGarment(delta);
            UpdateNearbyTiles();
            UpdateWeather();
        }

        private void UpdateNearbyTiles()
        {
            if (Time.unscaledTime < tileUpdate) return;
            tileUpdate = Time.unscaledTime + .2f;
            Vector3 focus = fly ? flyingPosition : buoy.position;
            for (int i = 0; i < tiles.Length; i++)
            {
                var tile = layout.tiles[i];
                float east = Mathf.Clamp(focus.x, tile.west, tile.east) - focus.x;
                float north = Mathf.Clamp(focus.z, tile.south, tile.north) - focus.z;
                float reach = tiles[i].gameObject.activeSelf ? 770 : 580;
                bool visible = tile.keep || east * east + north * north < reach * reach;
                if (region != null && fly && buoy.position.x >= tile.west - 8 && buoy.position.x <= tile.east + 8 &&
                    buoy.position.z >= tile.south - 8 && buoy.position.z <= tile.north + 8) visible = true;
                if (tiles[i].gameObject.activeSelf != visible) tiles[i].gameObject.SetActive(visible);
                if (overviewTiles != null && i < overviewTiles.Length && overviewTiles[i] != null && overviewTiles[i].activeSelf == visible)
                    overviewTiles[i].SetActive(!visible);
            }
        }

        private void UpdateWeather()
        {
            UpdateTraffic();
            float wet = Mathf.Clamp01((float)(state.Rain / 46));
            var sky = Color.Lerp(new Color(.66f, .75f, .77f), new Color(.29f, .40f, .43f), wet);
            view.backgroundColor = sky;
            RenderSettings.fogColor = sky;
            RenderSettings.fogStartDistance = (float)state.Visibility * .13f;
            RenderSettings.fogEndDistance = (float)state.Visibility * 1.6f;
            sun.intensity = Mathf.Lerp(1.4f, .53f, wet) + UpdateLightning() * 1.8f;
            water.SetVector("_WaveState", new Vector4((float)state.Time, (float)state.WaveHeight, (float)state.WindChop, (float)state.Rain));
            water.SetVector("_Drift", new Vector4((float)state.DriftEast, (float)state.DriftNorth, 0, 0));
            if (region != null || rescue != null)
            {
                var focus = fly ? flyingPosition : buoy.position;
                water.SetVector("_WaterFocus", new Vector4(focus.x, focus.z, 0, 0));
                water.SetVector("_Hull", new Vector4(buoy.position.x, buoy.position.z,
                    velocity.x - (float)state.CurrentEast, velocity.y - (float)state.CurrentNorth));
            }
            Vector3 wind = new Vector3((float)state.WindEast, 0, (float)state.WindNorth);
            rain.transform.position = view.transform.position + Vector3.up * 8 + view.transform.forward * 10;
            rain.transform.rotation = Quaternion.LookRotation(Vector3.down * 14 + wind * .32f);
            var emission = rain.emission;
            emission.rateOverTime = wet * 210;
            double x = layout.east - state.WindDriftEast, y = layout.north - state.WindDriftNorth;
            double phase = profile.seed % 997 / 997.0 * EnvironmentModel.Tau;
            Shader.SetGlobalVector("_GBGroveWind", new Vector4((float)state.BaseWindEast, (float)state.BaseWindNorth, (float)state.Gust, 0));
            Shader.SetGlobalVector("_GBGrovePhase", new Vector4(
                (float)((EnvironmentModel.Tau * (.85 * x + .53 * y) / 43 + phase) % EnvironmentModel.Tau),
                (float)((EnvironmentModel.Tau * (-.39 * x + .92 * y) / 16 - phase) % EnvironmentModel.Tau), 0, 0));
            if (stormCamera != null)
                stormCamera.SetWeather(profile, (float)x, (float)y, state, sky, (float)EnvironmentModel.Flash(strikes.TryGetValue(ordinal, out var strike) ? strike : null, state.Time));
        }

        private void OnGUI()
        {
            if (layout == null) return;
            if (rescue != null)
            {
                if (rescuePaused) DrawCredits();
                if (!showCredits) DrawRescue();
                return;
            }
            if (racing) { DrawFlight(); return; }
            if (course != null && !showCredits && GUI.Button(new Rect(12, 92, 148, 40), "Flight time trial · T")) SetFlight(true);
            GUI.Label(new Rect(12, 12, Screen.width - 106, 20), layout.title + $"   {state.Time:F1}s   Rain {state.Rain:F1} mm/h");
            GUI.Label(new Rect(12, 34, Screen.width - 24, 20), $"Wind {Math.Sqrt(state.WindEast * state.WindEast + state.WindNorth * state.WindNorth):F1} m/s   WASD · F flyover · R reset");
            if (layout.fittedOperator)
            {
                bool ready = fittedOperator != null && fittedOperator.Ready;
                GUI.Label(new Rect(12, 56, Screen.width - 24, 20), ready
                    ? $"Garment wetness {fittedOperator.Wetness:P0}   C inspect"
                    : "The fitted garment could not be opened. See the Unity log.");
                if (ready && GUI.Button(new Rect(Screen.width - 142, Screen.height - 108, 130, 42),
                    inspectGarment ? "Return to wide view" : "Inspect garment")) InspectGarment();
            }
            DrawCredits();
            DrawExplorationControls();
        }

        private void DrawCredits()
        {
            if (terrainCredits != null || !string.IsNullOrEmpty(layout.credit) || !string.IsNullOrEmpty(layout.rights) ||
                !string.IsNullOrEmpty(fittedOperator?.Credits))
            {
                if (GUI.Button(new Rect(Screen.width - 86, 12, 74, 31), showCredits ? "Close" : "Credits")) showCredits = !showCredits;
                if (showCredits)
                {
                    string credit = (layout.credit + "\n" + layout.rights + "\n" + terrainCredits?.text + "\n" + fittedOperator?.Credits).Trim();
                    float width = Mathf.Min(450, Screen.width - 24), height = Mathf.Min(190, Screen.height - 100);
                    var panel = new Rect(Screen.width - width - 12, 53, width, height);
                    GUI.Box(panel, "");
                    var style = new GUIStyle(GUI.skin.label) { wordWrap = true };
                    var content = new GUIContent(credit);
                    float textHeight = style.CalcHeight(content, width - 32);
                    creditScroll = GUI.BeginScrollView(panel, creditScroll, new Rect(0, 0, width - 20, textHeight + 12));
                    GUI.Label(new Rect(7, 6, width - 32, textHeight), content, style);
                    GUI.EndScrollView();
                }
            }
        }

        private void DrawExplorationControls()
        {
            if (GUI.Button(new Rect(Screen.width - 184, Screen.height - 60, 108, 44), fly ? "Return to buoy" : "Fly over")) SwitchMode();
            if (GUI.Button(new Rect(Screen.width - 69, Screen.height - 60, 57, 44), "Reset")) Restart();
            float bottom = Screen.height - 54;
            if (GUI.RepeatButton(new Rect(58, bottom - 46, 44, 44), "↑")) Touch(Vector2.up);
            if (GUI.RepeatButton(new Rect(12, bottom, 44, 44), "←")) Touch(Vector2.left);
            if (GUI.RepeatButton(new Rect(58, bottom, 44, 44), "↓")) Touch(Vector2.down);
            if (GUI.RepeatButton(new Rect(104, bottom, 44, 44), "→")) Touch(Vector2.right);
        }

        private void Touch(Vector2 command)
        {
            touch = command;
            touchUntil = Time.unscaledTime + .15f;
        }

        private void OnDestroy()
        {
            foreach (var paint in flightPaint) if (paint != null) Destroy(paint);
            foreach (var resource in new UnityEngine.Object[] { water, waterMesh, coastalPhase, coastalGain, regionalDepth, rainMaterial, boltMaterial, thunder })
                if (resource != null) Destroy(resource);
        }
    }
}
