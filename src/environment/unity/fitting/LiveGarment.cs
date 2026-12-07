using System;
using System.Collections.Generic;
using UnityEngine;
using FitVector = System.Numerics.Vector3;

namespace GameBrain.FittingKit
{
    public sealed class LiveGarment : MonoBehaviour
    {
        [SerializeField] private TextAsset fitting, motion, receipt;
        [SerializeField] private Transform garment;
        [SerializeField] private Camera view;
        [SerializeField] private MeshFilter proxy;
        [SerializeField] private bool driveFromControls = true;

        private FittingModel model;
        private FittingData data;
        private readonly List<Surface> surfaces = new List<Surface>();
        private Mesh proxyMesh;
        private Vector3[] bodyVertices, bodyNormals;
        private FitVector[] bodyAccumulated;
        private Vector3 centre;
        private float radius, wind, rain, orbit = 32;
        private bool showProxy = true, showCredits;
        private Receipt source;

        public bool Ready => model != null;
        public float Wetness => model?.Wetness ?? 0;
        public float WearHeight => data?.mount?.centreHeight ?? 0;
        public string Credits { get; private set; }

        [Serializable] private struct Credit { public string role, title, credit, rights; }
        [Serializable] private struct Receipt { public string title; public Credit[] credits; }

        public void Configure(TextAsset input, TextAsset samples, TextAsset attribution, Transform art, Camera camera, MeshFilter body)
        {
            fitting = input;
            motion = samples;
            receipt = attribution;
            garment = art;
            view = camera;
            proxy = body;
            driveFromControls = camera != null;
        }

        public static void CheckPlacement(Transform garment, Transform fittingFrame, FittingData data)
        {
            var grid = new VertexGrid(data.positions);
            int vertices = 0;
            foreach (var filter in garment.GetComponentsInChildren<MeshFilter>(true))
            {
                var mesh = filter.sharedMesh;
                if (mesh == null) continue;
                var positions = mesh.vertices;
                grid.Map(positions, fittingFrame.worldToLocalMatrix * filter.transform.localToWorldMatrix);
                vertices += positions.Length;
            }
            if (vertices == 0) throw new InvalidOperationException("Unity could not find any authored garment vertices.");
        }

        private void Awake()
        {
            try
            {
                data = JsonUtility.FromJson<FittingData>(fitting.text);
                source = JsonUtility.FromJson<Receipt>(receipt.text);
                if (source.credits != null)
                    Credits = string.Join("\n", Array.ConvertAll(source.credits, credit => $"{credit.title} · {credit.credit} · {credit.rights}"));
                model = new FittingModel(data, motion.bytes);
                var grid = new VertexGrid(data.positions);
                foreach (var filter in garment.GetComponentsInChildren<MeshFilter>(true))
                    if (filter.sharedMesh != null) surfaces.Add(new Surface(filter, transform, grid));
                if (surfaces.Count == 0) throw new InvalidOperationException("Unity could not find any authored garment surfaces.");
                if (proxy != null) SetUpProxy();
                FrameView();
                Paint();
                Debug.Log("GameBrain Unity live garment ready.", this);
            }
            catch (Exception error)
            {
                model = null;
                Debug.LogError("Live garment fitting: " + error.Message, this);
            }
        }

        private void Update()
        {
            if (!driveFromControls || model == null) return;
            Advance(Time.deltaTime, transform.TransformDirection(new Vector3(wind, 0, wind * .18f)), Vector3.down * 9.81f, rain);
        }

        public void Advance(float delta, Vector3 worldWind, Vector3 worldGravity, float rainRate)
        {
            if (model == null) return;
            if (model.Advance(delta, FromUnity(transform.InverseTransformDirection(worldWind)),
                FromUnity(transform.InverseTransformDirection(worldGravity)), rainRate)) Paint();
        }

        public void ResetFitting(float rainRate = 0)
        {
            if (model == null) return;
            model.Reset(rainRate);
            Paint();
        }

        private void SetUpProxy()
        {
            bodyVertices = new Vector3[model.BodyPoints.Length];
            bodyNormals = new Vector3[bodyVertices.Length];
            bodyAccumulated = new FitVector[bodyVertices.Length];
            var indices = (int[])data.body.triangles.Clone();
            for (int i = 0; i < indices.Length; i += 3)
                (indices[i + 1], indices[i + 2]) = (indices[i + 2], indices[i + 1]);
            proxyMesh = new Mesh { name = "Sampled fitting body" };
            proxyMesh.MarkDynamic();
            proxyMesh.vertices = bodyVertices;
            proxyMesh.triangles = indices;
            proxy.sharedMesh = proxyMesh;
        }

        private void Paint()
        {
            var normals = model.SurfaceNormals();
            foreach (var surface in surfaces) surface.Paint(model.Points, normals);
            if (proxyMesh == null || !showProxy) return;
            var points = model.BodyPoints;
            FittingModel.AccumulateNormals(points, data.body.triangles, bodyAccumulated);
            for (int i = 0; i < points.Length; i++)
            {
                bodyVertices[i] = ToUnity(points[i]);
                bodyNormals[i] = ToUnity(bodyAccumulated[i]).normalized;
            }
            proxyMesh.vertices = bodyVertices;
            proxyMesh.normals = bodyNormals;
            proxyMesh.RecalculateBounds();
        }

        private void FrameView()
        {
            var bounds = new Bounds(ToUnity(model.Points[0]), Vector3.zero);
            foreach (var point in model.Points) bounds.Encapsulate(ToUnity(point));
            foreach (var point in model.BodyPoints) bounds.Encapsulate(ToUnity(point));
            centre = bounds.center;
            radius = Mathf.Max(.1f, bounds.extents.magnitude);
            PositionView();
        }

        private void PositionView()
        {
            if (view == null) return;
            float angle = orbit * Mathf.Deg2Rad;
            float distance = radius * 3.6f / Mathf.Max(.2f, Mathf.Min(view.aspect, 1));
            view.nearClipPlane = radius / 150;
            view.farClipPlane = Mathf.Max(radius * 18, distance + radius * 4);
            view.transform.position = transform.TransformPoint(centre + new Vector3(Mathf.Sin(angle), .24f, Mathf.Cos(angle)) * distance);
            view.transform.LookAt(transform.TransformPoint(centre), transform.up);
        }

        private void OnGUI()
        {
            if (!driveFromControls) return;
            GUILayout.BeginArea(new Rect(16, 16, Mathf.Min(Screen.width - 32, 305), Screen.height - 32));
            GUILayout.BeginVertical(GUI.skin.box);
            GUILayout.Label(string.IsNullOrEmpty(source.title) ? "Live garment fitting" : source.title);
            if (model == null) GUILayout.Label("The saved fitting could not open. See the Unity log.");
            else
            {
                GUILayout.Label($"{data.anchors.Length} attachments · Live cloth");
                GUILayout.Label($"Wind {wind:F0} m/s");
                wind = GUILayout.HorizontalSlider(wind, 0, 18);
                GUILayout.Label($"Rain {rain:F0} mm/h");
                rain = GUILayout.HorizontalSlider(rain, 0, 62);
                GUILayout.Label("View angle");
                float angle = GUILayout.HorizontalSlider(orbit, 0, 360);
                if (angle != orbit) { orbit = angle; PositionView(); }
                model.BodyMoving = GUILayout.Toggle(model.BodyMoving, "Body motion");
                if (proxy != null)
                {
                    bool visible = GUILayout.Toggle(showProxy, "Show proxy");
                    if (visible != showProxy) { showProxy = visible; proxy.gameObject.SetActive(visible); Paint(); }
                }
                if (GUILayout.Button("Reset fitting")) ResetFitting(rain);
                showCredits = GUILayout.Toggle(showCredits, "Source credits");
                if (showCredits && source.credits != null)
                    foreach (var credit in source.credits) GUILayout.Label($"{credit.role} · {credit.title} · {credit.credit} · {credit.rights}");
            }
            GUILayout.EndVertical();
            GUILayout.EndArea();
        }

        private void OnDestroy()
        {
            foreach (var surface in surfaces) Destroy(surface.Mesh);
            if (proxyMesh != null) Destroy(proxyMesh);
        }

        // glTFast mirrors X at import. Keep simulation and source receipts in the original fitting frame.
        private static Vector3 ToUnity(FitVector value) => new Vector3(-value.X, value.Y, value.Z);
        private static FitVector FromUnity(Vector3 value) => new FitVector(-value.x, value.y, value.z);

        private sealed class Surface
        {
            public Mesh Mesh { get; }
            private readonly Matrix4x4 toMesh, normalToMesh;
            private readonly int[] map;
            private readonly Vector3[] positions, normals, originalNormals;
            private readonly bool tangents;

            public Surface(MeshFilter filter, Transform frame, VertexGrid grid)
            {
                var source = filter.sharedMesh;
                if (!source.isReadable) throw new InvalidOperationException("Use the fitted mesh asset created by GameBrain's assembly menu.");
                var meshToFit = frame.worldToLocalMatrix * filter.transform.localToWorldMatrix;
                toMesh = meshToFit.inverse;
                normalToMesh = meshToFit.transpose;
                positions = source.vertices;
                originalNormals = source.normals;
                tangents = source.tangents.Length == positions.Length && source.uv.Length == positions.Length;
                normals = new Vector3[positions.Length];
                map = grid.Map(positions, meshToFit);
                Mesh = UnityEngine.Object.Instantiate(source);
                Mesh.MarkDynamic();
                filter.sharedMesh = Mesh;
            }

            public void Paint(FitVector[] points, FitVector[] directions)
            {
                for (int i = 0; i < map.Length; i++)
                {
                    int index = map[i];
                    positions[i] = toMesh.MultiplyPoint3x4(ToUnity(points[index]));
                    var normal = normalToMesh.MultiplyVector(ToUnity(directions[index])).normalized;
                    normals[i] = normal == Vector3.zero && originalNormals.Length == positions.Length ? originalNormals[i] : normal;
                }
                Mesh.vertices = positions;
                Mesh.normals = normals;
                if (tangents) Mesh.RecalculateTangents();
                Mesh.RecalculateBounds();
            }
        }

        private sealed class VertexGrid
        {
            private const float Tolerance = .00001f;
            private readonly Dictionary<Vector3Int, List<int>> cells = new Dictionary<Vector3Int, List<int>>();
            private readonly Vector3[] rest;

            public VertexGrid(float[] coordinates)
            {
                rest = new Vector3[coordinates.Length / 3];
                for (int i = 0; i < rest.Length; i++)
                {
                    rest[i] = ToUnity(FittingModel.Triple(coordinates, i * 3));
                    var cell = Cell(rest[i]);
                    if (!cells.TryGetValue(cell, out var indices)) cells[cell] = indices = new List<int>();
                    indices.Add(i);
                }
            }

            public int[] Map(Vector3[] positions, Matrix4x4 toFit)
            {
                var indices = new int[positions.Length];
                for (int i = 0; i < positions.Length; i++) indices[i] = Match(toFit.MultiplyPoint3x4(positions[i]));
                return indices;
            }

            private int Match(Vector3 position)
            {
                var cell = Cell(position);
                int nearest = -1;
                float distance = Tolerance * Tolerance;
                for (int x = -1; x <= 1; x++)
                    for (int y = -1; y <= 1; y++)
                        for (int z = -1; z <= 1; z++)
                            if (cells.TryGetValue(cell + new Vector3Int(x, y, z), out var indices))
                                foreach (int index in indices)
                                {
                                    float gap = (rest[index] - position).sqrMagnitude;
                                    if (gap < distance) { distance = gap; nearest = index; }
                                }
                if (nearest < 0) throw new InvalidOperationException("An imported garment vertex did not match the prepared fitting.");
                return nearest;
            }

            private static Vector3Int Cell(Vector3 point) => Vector3Int.FloorToInt(point / Tolerance);
        }
    }
}
