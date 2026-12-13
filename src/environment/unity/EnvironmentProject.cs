using System;
using System.Collections.Generic;
using GameBrain.FittingKit.Editor;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEditor.Build.Reporting;
using UnityEngine;

namespace GameBrain.EnvironmentKit.Editor
{
    public static class EnvironmentProject
    {
        private const string Root = "Assets/GameBrain/";
        private const string Inputs = Root + "EnvironmentData/";
        private const string Art = Root + "Generated/";
        private const string ScenePath = Root + "Environment.unity";

        [MenuItem("GameBrain/Assemble or Open Environment")]
        public static void OpenEnvironment()
        {
            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return;
            if (AssetDatabase.LoadAssetAtPath<SceneAsset>(ScenePath) != null) EditorSceneManager.OpenScene(ScenePath);
            else Assemble();
        }

        public static void BuildDesktop()
        {
            string[] args = Environment.GetCommandLineArgs();
            int index = Array.IndexOf(args, "-gamebrainOutput");
            if (index < 0 || index + 1 >= args.Length) throw new ArgumentException("Use -gamebrainOutput with the staged desktop launcher path.");
            BuildTarget target = EditorUserBuildSettings.activeBuildTarget;
            if (target != BuildTarget.StandaloneWindows64 && target != BuildTarget.StandaloneLinux64)
                throw new InvalidOperationException("Use the Windows x64 or Linux x64 build target.");
            if (AssetDatabase.LoadAssetAtPath<SceneAsset>(ScenePath) == null) Assemble();
            BuildReport report = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
                scenes = new[] { ScenePath }, locationPathName = args[index + 1], target = target, options = BuildOptions.None
            });
            if (report.summary.result != BuildResult.Succeeded)
                throw new InvalidOperationException($"GameBrain environment build failed with {report.summary.totalErrors} errors.");
        }

        private static T Require<T>(string path) where T : UnityEngine.Object
        {
            var item = AssetDatabase.LoadAssetAtPath<T>(path);
            if (item == null) throw new InvalidOperationException("Unity could not import " + path + ".");
            return item;
        }

        private static void Assemble()
        {
            var timeline = Require<TextAsset>(Inputs + "environment.json");
            var description = Require<TextAsset>(Inputs + "scene.json");
            var layout = JsonUtility.FromJson<SceneData>(description.text);
            var profile = JsonUtility.FromJson<EnvironmentProfile>(timeline.text);
            var imported = new GameObject[layout.tiles.Length];
            for (int i = 0; i < imported.Length; i++) imported[i] = Require<GameObject>(Inputs + layout.tiles[i].model);
            var water = Require<Shader>(Root + "Shaders/Water.shader");
            var foliage = Require<Shader>(Root + "Shaders/Foliage.shader");
            var storm = Require<Shader>(Root + "Shaders/Storm.shader");
            if (!AssetDatabase.IsValidFolder(Art.TrimEnd('/'))) AssetDatabase.CreateFolder(Root.TrimEnd('/'), "Generated");
            if (GraphicsSettingsUseScriptablePipeline())
                throw new InvalidOperationException("This Unity environment project expects the Built-in Render Pipeline.");
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            var root = new GameObject(layout.title);
            var runtime = root.AddComponent<GameBrainEnvironment>();
            runtime.timeline = timeline;
            runtime.sceneDescription = description;
            var rescue = JsonUtility.FromJson<RescueScene>(description.text).rescue;
            if (rescue?.buildings == true)
                runtime.rescueBuildings = Require<TextAsset>(Inputs + "rescue-buildings.bytes");
            runtime.coastalWaves = layout.coastalSamples > 0 ? Require<TextAsset>(Inputs + "coastal-waves.bytes") : null;
            if (layout.regionalColumns != 0 || layout.regionalRows != 0)
            {
                runtime.regionalWater = Require<TextAsset>(Inputs + "regional-water.bytes");
                _ = new RegionalField(runtime.regionalWater.bytes, layout);
            }
            runtime.terrainCredits = AssetDatabase.LoadAssetAtPath<TextAsset>(Inputs + "terrain-credits.txt");
            runtime.waterShader = water;
            runtime.stormShader = storm;
            runtime.effectsShader = Shader.Find("Sprites/Default");
            runtime.hullMaterial = MaterialAsset("Buoy", Shader.Find("Standard"), new Color(.88f, .34f, .15f), false);
            if (layout.fittedOperator)
            {
                var operatorFrame = new GameObject("Fitted Buoy Operator").transform;
                operatorFrame.SetParent(root.transform, false);
                runtime.fittedOperator = FittingArt.Assemble(operatorFrame, Require<TextAsset>(Inputs + "fitting-unity.json"),
                    Require<TextAsset>(Inputs + "body-motion.bytes"), Require<TextAsset>(Inputs + "fitting-build.json"),
                    Require<GameObject>(Inputs + "garment.glb"), mounted: true);
            }
            var camera = new GameObject("Environment Camera", typeof(Camera), typeof(AudioListener));
            camera.tag = "MainCamera";
            camera.transform.SetParent(root.transform);
            camera.transform.position = new Vector3(16, (float)profile.waterLevel + 16, -25);
            camera.transform.LookAt(new Vector3(0, (float)profile.waterLevel, 0));
            runtime.view = camera.GetComponent<Camera>();
            var sunlight = new GameObject("Sun", typeof(Light));
            sunlight.transform.SetParent(root.transform);
            sunlight.transform.rotation = Quaternion.Euler(47, -32, 0);
            runtime.sun = sunlight.GetComponent<Light>();
            runtime.sun.type = LightType.Directional;
            runtime.tiles = new Transform[layout.tiles.Length];
            if (layout.traffic?.count > 0) runtime.fleetAsset = Require<GameObject>(Inputs + "traffic.glb");
            for (int i = 0; i < imported.Length; i++)
            {
                var tile = new GameObject(layout.tiles[i].model);
                tile.transform.SetParent(root.transform, false);
                runtime.tiles[i] = tile.transform;
                var prefab = (GameObject)PrefabUtility.InstantiatePrefab(imported[i], tile.transform);
                // glTFast mirrors X on import. Rotate once so Unity +X is east and +Z is north.
                PlaceGeography(prefab.transform, layout);
                if (layout.tiles[i].visualOnly) continue;
                foreach (var filter in prefab.GetComponentsInChildren<MeshFilter>(true))
                {
                    if (filter.sharedMesh == null || filter.GetComponent<Collider>() != null) continue;
                    filter.gameObject.AddComponent<MeshCollider>().sharedMesh = filter.sharedMesh;
                }
            }
            if (!string.IsNullOrEmpty(layout.overview?.file)) AddOverview(layout, runtime);
            if (!layout.mapped && !(rescue?.rafts?.Length > 0))
            {
                var shore = GameObject.CreatePrimitive(PrimitiveType.Cube);
                shore.name = "Breakwater";
                shore.transform.SetParent(root.transform);
                shore.transform.position = new Vector3(0, (float)profile.waterLevel - .06f, 15.8f);
                shore.transform.localScale = new Vector3(55.8f, .85f, 5);
                shore.GetComponent<MeshRenderer>().sharedMaterial = MaterialAsset("Sand", Shader.Find("Standard"), new Color(.63f,.55f,.41f), false);
            }
            AddPlants(layout, runtime, foliage);
            if (!EditorSceneManager.SaveScene(scene, ScenePath))
                throw new InvalidOperationException("Could not save the editable environment scene.");
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
            AssetDatabase.SaveAssets();
        }

        private static void PlaceGeography(Transform geometry, SceneData layout)
        {
            geometry.localPosition = new Vector3((float)-layout.east, (float)-layout.up, (float)-layout.north);
            geometry.localRotation = Quaternion.Euler(0, 180, 0);
        }

        private static void AddOverview(SceneData layout, GameBrainEnvironment runtime)
        {
            var prefab = Require<GameObject>(Inputs + layout.overview.file);
            var root = (GameObject)PrefabUtility.InstantiatePrefab(prefab, runtime.transform);
            PlaceGeography(root.transform, layout);
            var named = new Dictionary<string, GameObject>();
            foreach (var mesh in root.GetComponentsInChildren<MeshFilter>(true)) named.Add(mesh.gameObject.name, mesh.gameObject);
            runtime.overviewTiles = new GameObject[layout.tiles.Length];
            foreach (var entry in layout.overview.tiles)
            {
                int index = Array.FindIndex(layout.tiles, tile => tile.model == entry.model);
                if (index < 0 || runtime.overviewTiles[index] != null || !named.Remove(entry.node, out var visual))
                    throw new InvalidOperationException("The terrain overview does not match the saved landscape.");
                runtime.overviewTiles[index] = visual;
                runtime.tiles[index].gameObject.SetActive(layout.tiles[index].keep);
                visual.SetActive(!layout.tiles[index].keep);
            }
            if (named.Count != 0) throw new InvalidOperationException("The terrain overview contains an unexpected mesh.");
        }

        private static bool GraphicsSettingsUseScriptablePipeline() =>
            UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline != null;

        private static Material MaterialAsset(string label, Shader shader, Color color, bool imprinted)
        {
            string path = Art + label + ".mat";
            var existing = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (existing != null) return existing;
            if (shader == null) throw new InvalidOperationException("Unity could not find a shader for " + label + ".");
            var material = new Material(shader);
            if (imprinted) material.SetColor("_Tint", color);
            else material.color = color;
            material.enableInstancing = imprinted;
            AssetDatabase.CreateAsset(material, path);
            return material;
        }

        private static Mesh MeshAsset(string label, PrimitiveType primitive, Vector3 scale, Vector3 position, bool cone = false)
        {
            string path = Art + label + ".asset";
            var existing = AssetDatabase.LoadAssetAtPath<Mesh>(path);
            if (existing != null) return existing;
            var temporary = GameObject.CreatePrimitive(primitive);
            var model = UnityEngine.Object.Instantiate(temporary.GetComponent<MeshFilter>().sharedMesh);
            UnityEngine.Object.DestroyImmediate(temporary);
            var vertices = model.vertices;
            for (int i = 0; i < vertices.Length; i++)
            {
                Vector3 point = vertices[i];
                if (cone)
                {
                    float taper = Mathf.Lerp(1, .04f, Mathf.InverseLerp(-1, 1, point.y));
                    point.x *= taper;
                    point.z *= taper;
                }
                vertices[i] = Vector3.Scale(point, scale) + position;
            }
            model.vertices = vertices;
            model.RecalculateBounds();
            model.RecalculateNormals();
            var displacedBounds = model.bounds;
            displacedBounds.Expand(.5f);
            model.bounds = displacedBounds;
            AssetDatabase.CreateAsset(model, path);
            return model;
        }

        private static void AddPlants(SceneData layout, GameBrainEnvironment runtime, Shader foliage)
        {
            if (layout.plants == null || layout.plants.Length == 0) return;
            var bark = MaterialAsset("Bark", foliage, new Color(.32f,.25f,.18f), true);
            var trunk = MeshAsset("Stem", PrimitiveType.Cylinder, new Vector3(.074f,.32f,.074f), Vector3.up * .32f);
            var meshes = new[] {
                MeshAsset("Evergreen", PrimitiveType.Cylinder, new Vector3(.49f,.38f,.49f), Vector3.up * .62f, true),
                MeshAsset("Broadleaf", PrimitiveType.Sphere, new Vector3(.82f,.72f,.75f), Vector3.up * .64f),
                MeshAsset("Shrub", PrimitiveType.Sphere, new Vector3(1.13f,.75f,.9f), Vector3.up * .62f),
                MeshAsset("Reed", PrimitiveType.Cube, new Vector3(.065f,1,.055f), Vector3.up * .5f)
            };
            var names = new[] { "Evergreen", "Broadleaf", "Shrub", "Reed" };
            var colors = new[] { new Color(.19f,.34f,.23f), new Color(.30f,.45f,.22f), new Color(.41f,.49f,.27f), new Color(.56f,.61f,.37f) };
            var leaves = new Material[colors.Length];
            for (int i = 0; i < leaves.Length; i++) leaves[i] = MaterialAsset(names[i], foliage, colors[i], true);
            foreach (PlantData plant in layout.plants)
            {
                var origin = new GameObject(names[plant.kind]).transform;
                origin.SetParent(plant.tile < 0 ? runtime.transform : runtime.tiles[plant.tile], false);
                origin.localPosition = new Vector3(plant.east, plant.up, plant.north);
                origin.localScale = Vector3.one * plant.height;
                origin.localRotation = Quaternion.Euler(0, (float)(-plant.yaw * Mathf.Rad2Deg), 0);
                AddMesh("Crown", origin, meshes[plant.kind], leaves[plant.kind]);
                if (plant.kind != 3) AddMesh("Stem", origin, trunk, bark);
            }
        }

        private static void AddMesh(string label, Transform parent, Mesh mesh, Material material)
        {
            var node = new GameObject(label, typeof(MeshFilter), typeof(MeshRenderer));
            node.transform.SetParent(parent, false);
            node.GetComponent<MeshFilter>().sharedMesh = mesh;
            node.GetComponent<MeshRenderer>().sharedMaterial = material;
        }
    }
}
