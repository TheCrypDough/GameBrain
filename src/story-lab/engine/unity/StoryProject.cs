using System;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace GameBrain.Story.Editor
{
    public static class StoryProject
    {
        private const string Root = "Assets/GameBrain/";
        private const string Data = Root + "SceneData/";
        private const string ScenePath = Root + "Story.unity";

        [Serializable] private class LightCue
        {
            public float[] sun;
            public float intensity;
            public string air, sky;
        }
        [Serializable] private class Layout { public LightCue light; }

        [MenuItem("GameBrain/Open Playable Scene")]
        public static void Open()
        {
            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return;
            if (AssetDatabase.LoadAssetAtPath<SceneAsset>(ScenePath) == null) Assemble();
            else EditorSceneManager.OpenScene(ScenePath);
        }

        public static void BuildDesktop()
        {
            string[] args = Environment.GetCommandLineArgs();
            int index = Array.IndexOf(args, "-gamebrainOutput");
            if (index < 0 || index + 1 >= args.Length) throw new ArgumentException("Missing desktop output.");
            BuildTarget target = EditorUserBuildSettings.activeBuildTarget;
            if (target != BuildTarget.StandaloneWindows64 && target != BuildTarget.StandaloneLinux64)
                throw new InvalidOperationException("Use the Windows or Linux x64 player.");
            if (AssetDatabase.LoadAssetAtPath<SceneAsset>(ScenePath) == null) Assemble();
            var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
                scenes = new[] { ScenePath }, target = target, locationPathName = args[index + 1], options = BuildOptions.None
            });
            if (report.summary.result != BuildResult.Succeeded)
                throw new InvalidOperationException("Unity could not build the playable scene.");
        }

        private static T Require<T>(string path) where T : UnityEngine.Object
        {
            T result = AssetDatabase.LoadAssetAtPath<T>(path);
            if (result == null) throw new InvalidOperationException("Check import of " + path + ".");
            return result;
        }

        private static Transform Child(Transform parent, string name)
        {
            var child = new GameObject(name).transform;
            child.SetParent(parent, false);
            return child;
        }

        private static void Import(Transform parent, string file, bool collision = false)
        {
            var prefab = Require<GameObject>(Data + file);
            var obj = (GameObject)PrefabUtility.InstantiatePrefab(prefab, parent);
            // glTFast reflects X. The half turn puts east on +X and north on +Z.
            obj.transform.localRotation = Quaternion.Euler(0, 180, 0);
            foreach (var camera in obj.GetComponentsInChildren<Camera>(true)) camera.enabled = false;
            foreach (var animator in obj.GetComponentsInChildren<Animator>(true)) animator.enabled = false;
            foreach (var animation in obj.GetComponentsInChildren<Animation>(true)) animation.enabled = false;
            if (!collision) return;
            foreach (var renderer in obj.GetComponentsInChildren<Renderer>(true)) renderer.enabled = false;
            int count = 0;
            foreach (var filter in obj.GetComponentsInChildren<MeshFilter>(true))
            {
                if (filter.sharedMesh == null) continue;
                filter.gameObject.AddComponent<MeshCollider>().sharedMesh = filter.sharedMesh;
                count++;
            }
            if (count == 0) throw new InvalidOperationException("The collision proxy has no meshes.");
        }

        private static Material Surface(string name, Shader shader, Color color)
        {
            string path = Root + name + ".mat";
            var existing = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (existing != null) return existing;
            if (shader == null) throw new InvalidOperationException("Use the Built-in Render Pipeline.");
            var material = new Material(shader) { color = color };
            AssetDatabase.CreateAsset(material, path);
            return material;
        }

        private static Transform Shape(Transform parent, string name, PrimitiveType type, Material surface, Vector3 scale)
        {
            GameObject item = GameObject.CreatePrimitive(type);
            item.name = name;
            UnityEngine.Object.DestroyImmediate(item.GetComponent<Collider>());
            item.transform.SetParent(parent, false);
            item.transform.localScale = scale;
            item.GetComponent<Renderer>().sharedMaterial = surface;
            return item.transform;
        }

        private static BoatRig Mount(Transform parent, string file, Material brass, Material color)
        {
            var ship = Child(parent, "At sea");
            Import(ship, file);
            var plate = Child(parent, "On the clock");
            var model = Child(plate, "Scale model");
            Import(model, file);
            model.localPosition = Vector3.up * .022f;
            model.localScale = Vector3.one * .063f;
            Shape(plate, "Rim", PrimitiveType.Cylinder, brass, new Vector3(.67f, .022f, .67f)).localPosition = Vector3.down * .03f;
            Shape(plate, "Dial", PrimitiveType.Cylinder, color, new Vector3(.62f, .008f, .62f)).localPosition = Vector3.down * .006f;
            var arm = Shape(parent, "Clock hand", PrimitiveType.Cylinder, brass, Vector3.one);
            return new BoatRig { ship = ship, plate = plate, model = model, arm = arm };
        }

        private static void Coast(Transform root, StoryRoom player, StoryData cut)
        {
            var sea = Surface("Sea", Require<Shader>(Root + "Tide.shader"), new Color(.055f, .24f, .32f));
            var harbor = Shape(root, "Harbor", PrimitiveType.Plane, sea, new Vector3(120, 1, 120));
            harbor.localPosition = new Vector3(0, -3.17f, 600);
            player.sea = harbor.GetComponent<Renderer>();
            Shader standard = Shader.Find("Standard");
            var stone = Surface("Stone", standard, new Color(.23f, .25f, .24f));
            Shape(root, "Sea wall", PrimitiveType.Cube, stone, new Vector3(90, 4.2f, 1)).localPosition = new Vector3(0, -2.1f, 14);
            if (cut.control.boats?.left?.position == null || cut.control.boats.left.position.Length != 3) return;
            var brass = Surface("Brass", standard, new Color(.85f, .58f, .22f));
            player.ferry = Mount(Child(root, "Ferry"), "ferry.glb", brass, Surface("Amber", standard, new Color(1, .87f, .34f)));
            player.school = Mount(Child(root, "School boat"), "school.glb", brass, Surface("Blue", standard, new Color(.18f, .74f, .83f)));
            player.ferry.Draw(cut.shots.opening[0].boats.left);
            player.school.Draw(cut.shots.opening[0].boats.right);
        }

        private static StoryRoom BuildRoom(Transform parent, int index)
        {
            string suffix = index == 0 ? "" : index.ToString(System.Globalization.CultureInfo.InvariantCulture);
            var story = Require<TextAsset>(Data + "story" + suffix + ".json");
            var cut = JsonUtility.FromJson<StoryData>(story.text);
            cut.Check();
            var light = JsonUtility.FromJson<Layout>(Require<TextAsset>(Data + "layout" + suffix + ".json").text).light;
            var root = Child(parent, "Room " + index);
            var player = new StoryRoom { story = story, root = root.gameObject };
            Import(Child(root, "Set"), "layout" + suffix + ".glb");
            Import(Child(root, "Collision"), "collision" + suffix + ".glb", true);
            player.view = Child(root, "Story camera").gameObject.AddComponent<Camera>();
            player.view.tag = "MainCamera";
            player.view.nearClipPlane = .025f;
            player.view.farClipPlane = 1400;
            player.view.clearFlags = CameraClearFlags.SolidColor;
            if (ColorUtility.TryParseHtmlString(light.air, out Color air))
            {
                player.view.backgroundColor = air;
                if (index == 0)
                {
                    RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Flat;
                    RenderSettings.ambientLight = Color.Lerp(air, Color.white, .32f) * .74f;
                }
            }
            StoryPlayer.Aim(player.view, cut.shots.opening[0].camera);
            var sun = Child(root, "Sun").gameObject.AddComponent<Light>();
            sun.type = LightType.Directional;
            sun.transform.rotation = Quaternion.LookRotation(-StoryPlayer.Position(light.sun));
            sun.intensity = light.intensity * .27f;
            sun.shadows = LightShadows.Soft;
            if (ColorUtility.TryParseHtmlString(light.sky, out Color sky)) sun.color = Color.Lerp(sky, Color.white, .55f);
            player.walker = Child(root, "Walker").gameObject.AddComponent<CharacterController>();
            player.walker.enabled = false;
            player.walker.height = 1.8f;
            player.walker.center = Vector3.up * .9f;
            player.walker.radius = .28f;
            player.walker.skinWidth = .012f;
            player.walker.stepOffset = 0;
            if (cut.coast) Coast(Child(root, "Waterfront"), player, cut);
            root.gameObject.SetActive(index == 0);
            return player;
        }

        private static void Assemble()
        {
            var routes = Require<TextAsset>(Data + "routes.json");
            var map = JsonUtility.FromJson<Destinations>(routes.text);
            map.Check(map.rooms);
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            var root = new GameObject("Playable scene").transform;
            var player = root.gameObject.AddComponent<StoryPlayer>();
            player.routes = routes;
            player.rooms = new StoryRoom[map.rooms];
            for (int i = 0; i < map.rooms; i++) player.rooms[i] = BuildRoom(root, i);
            if (!EditorSceneManager.SaveScene(scene, ScenePath)) throw new InvalidOperationException("Could not save the playable scene.");
            if (EditorBuildSettings.scenes.Length == 0)
                EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
            AssetDatabase.SaveAssets();
        }
    }
}
