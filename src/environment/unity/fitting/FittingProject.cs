using System;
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

            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            var root = new GameObject("Live Garment Fitting");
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

            FittingArt.Assemble(root.transform, fitting, motion, receipt, imported, camera);
            if (!EditorSceneManager.SaveScene(scene, ScenePath)) throw new InvalidOperationException("Could not save the editable fitting scene.");
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
            AssetDatabase.SaveAssets();
        }

        private static T Require<T>(string path) where T : UnityEngine.Object
        {
            var asset = AssetDatabase.LoadAssetAtPath<T>(path);
            if (asset == null) throw new InvalidOperationException("Unity could not import " + path + ".");
            return asset;
        }
    }
}
