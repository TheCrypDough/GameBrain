using System;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace GameBrain.FittingKit.Editor
{
    public static class FittingProject
    {
        private const string Root = "Assets/GameBrain/";
        private const string Inputs = Root + "FittingData/";
        private const string Generated = Root + "FittedMeshes";
        private const string ScenePath = Root + "LiveGarment.unity";

        [MenuItem("GameBrain/Assemble or Open Live Garment")]
        public static void OpenFitting()
        {
            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return;
            if (AssetDatabase.LoadAssetAtPath<SceneAsset>(ScenePath) == null) Assemble();
            else EditorSceneManager.OpenScene(ScenePath);
        }

        public static void BuildDesktop()
        {
            string[] args = Environment.GetCommandLineArgs();
            int index = Array.IndexOf(args, "-gamebrainOutput");
            if (index < 0 || index + 1 >= args.Length) throw new ArgumentException("Use -gamebrainOutput with the staged launcher path.");
            BuildTarget target = EditorUserBuildSettings.activeBuildTarget;
            if (target != BuildTarget.StandaloneWindows64 && target != BuildTarget.StandaloneLinux64)
                throw new InvalidOperationException("Use the Windows x64 or Linux x64 fitting target.");
            if (AssetDatabase.LoadAssetAtPath<SceneAsset>(ScenePath) == null) Assemble();
            BuildReport report = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
                scenes = new[] { ScenePath }, locationPathName = args[index + 1], target = target, options = BuildOptions.None
            });
            if (report.summary.result != BuildResult.Succeeded)
                throw new InvalidOperationException($"Unity fitting build failed with {report.summary.totalErrors} errors.");
        }

        private static void Assemble()
        {
            var fitting = Require<TextAsset>(Inputs + "fitting.json");
            var motion = Require<TextAsset>(Inputs + "body-motion.bytes");
            var receipt = Require<TextAsset>(Inputs + "fitting-build.json");
            var imported = Require<GameObject>(Inputs + "garment.glb");
            var shader = Shader.Find("Standard");
            if (shader == null || UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline != null)
                throw new InvalidOperationException("This fitting project uses Unity's Built-in Render Pipeline.");
            var model = JsonUtility.FromJson<FittingData>(fitting.text);
            _ = new FittingModel(model, motion.bytes);
            if (!AssetDatabase.IsValidFolder(Generated)) AssetDatabase.CreateFolder(Root.TrimEnd('/'), "FittedMeshes");

            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            var root = new GameObject("Live Garment Fitting");
            var runtime = root.AddComponent<LiveGarment>();
            var garment = (GameObject)PrefabUtility.InstantiatePrefab(imported, root.transform);
            LiveGarment.CheckPlacement(garment.transform, root.transform, model);
            PrepareFittedMeshes(garment);
            var eye = new GameObject("Fitting Camera", typeof(Camera));
            eye.transform.SetParent(root.transform, false);
            var camera = eye.GetComponent<Camera>();
            camera.clearFlags = CameraClearFlags.SolidColor;
            camera.backgroundColor = new Color(.12f, .16f, .2f);
            camera.fieldOfView = 38;
            var lamp = new GameObject("Fitting Key Light", typeof(Light));
            lamp.transform.SetParent(root.transform, false);
            lamp.transform.localRotation = Quaternion.Euler(38, -35, 0);
            var light = lamp.GetComponent<Light>();
            light.type = LightType.Directional;
            light.intensity = 1.55f;
            light.color = new Color(1, .91f, .81f);
            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Flat;
            RenderSettings.ambientLight = new Color(.6f, .66f, .72f);

            var body = new GameObject("Sampled Body Proxy", typeof(MeshFilter), typeof(MeshRenderer));
            body.transform.SetParent(root.transform, false);
            const string materialPath = Generated + "/Proxy.mat";
            var material = AssetDatabase.LoadAssetAtPath<Material>(materialPath);
            if (material == null)
            {
                material = new Material(shader) { color = new Color(.47f, .58f, .65f) };
                AssetDatabase.CreateAsset(material, materialPath);
            }
            body.GetComponent<MeshRenderer>().sharedMaterial = material;
            runtime.Configure(fitting, motion, receipt, garment.transform, camera, body.GetComponent<MeshFilter>());
            if (!EditorSceneManager.SaveScene(scene, ScenePath)) throw new InvalidOperationException("Could not save the editable fitting scene.");
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
            AssetDatabase.SaveAssets();
        }

        private static void PrepareFittedMeshes(GameObject garment)
        {
            var fitted = new Dictionary<Mesh, Mesh>();
            foreach (var filter in garment.GetComponentsInChildren<MeshFilter>(true))
            {
                var source = filter.sharedMesh;
                if (source == null) continue;
                if (!fitted.TryGetValue(source, out var mesh))
                {
                    var copy = CopyReadableSurface(source);
                    string path = $"{Generated}/Garment-{fitted.Count:D2}.asset";
                    mesh = AssetDatabase.LoadAssetAtPath<Mesh>(path);
                    if (mesh == null)
                    {
                        mesh = copy;
                        AssetDatabase.CreateAsset(mesh, path);
                    }
                    else
                    {
                        EditorUtility.CopySerialized(copy, mesh);
                        UnityEngine.Object.DestroyImmediate(copy);
                    }
                    fitted.Add(source, mesh);
                }
                filter.sharedMesh = mesh;
                PrefabUtility.RecordPrefabInstancePropertyModifications(filter);
            }
            if (fitted.Count == 0) throw new InvalidOperationException("glTFast could not import any fitting surfaces.");
        }

        private static Mesh CopyReadableSurface(Mesh original)
        {
            // The imported mesh may discard CPU data in a player. Persist a readable copy during assembly.
            var copy = new Mesh { name = original.name, indexFormat = original.indexFormat, vertices = original.vertices };
            if (original.normals.Length > 0) copy.normals = original.normals;
            if (original.tangents.Length > 0) copy.tangents = original.tangents;
            if (original.colors.Length > 0) copy.colors = original.colors;
            var texture = new List<Vector2>();
            for (int channel = 0; channel < 8; channel++)
            {
                original.GetUVs(channel, texture);
                if (texture.Count > 0) copy.SetUVs(channel, texture);
            }
            copy.subMeshCount = original.subMeshCount;
            for (int index = 0; index < original.subMeshCount; index++)
            {
                if (original.GetTopology(index) != MeshTopology.Triangles)
                    throw new InvalidOperationException("The garment must use triangle surfaces.");
                copy.SetIndices(original.GetIndices(index), MeshTopology.Triangles, index, false);
            }
            copy.bounds = original.bounds;
            return copy;
        }

        private static T Require<T>(string path) where T : UnityEngine.Object
        {
            var asset = AssetDatabase.LoadAssetAtPath<T>(path);
            if (asset == null) throw new InvalidOperationException("Unity could not import " + path + ".");
            return asset;
        }
    }
}
