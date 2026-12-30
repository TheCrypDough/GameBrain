using System;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Video;

namespace GameBrain.Film.Editor
{
    public static class FilmProject
    {
        const string ScenePath = "Assets/Demo/FilmDemo.unity";
        const string Root = "Assets/GameBrainFilm/Resources/GameBrainFilm/";

        [MenuItem("GameBrain/Check Film Assets")]
        public static void CheckAssets()
        {
            TextAsset file = AssetDatabase.LoadAssetAtPath<TextAsset>(Root + "events.json");
            FilmCatalog data = file == null ? null : JsonUtility.FromJson<FilmCatalog>(file.text);
            if (data == null || data.version != 1 || data.events == null || data.events.Length == 0)
                throw new InvalidOperationException("Check events.json.");
            foreach (FilmEvent item in data.events)
            {
                string path = Root + "clip-" + item.clip + ".webm";
                VideoClip clip = AssetDatabase.LoadAssetAtPath<VideoClip>(path);
                if (clip == null || clip.length <= 0) throw new InvalidOperationException("Check video import at " + path);
                if (item.cue != null && item.cue.kind == "sound" &&
                    AssetDatabase.LoadAssetAtPath<AudioClip>(Root + "return-" + item.cue.sound + ".wav") == null)
                    throw new InvalidOperationException("Check the return sound for " + item.name);
            }
            Debug.Log("Imported film events: " + data.events.Length);
        }

        [MenuItem("GameBrain/Open Film Player")]
        public static void Open()
        {
            if (EditorApplication.isPlayingOrWillChangePlaymode) return;
            CheckAssets();
            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return;
            if (AssetDatabase.LoadAssetAtPath<SceneAsset>(ScenePath) != null)
            {
                EditorSceneManager.OpenScene(ScenePath);
                return;
            }
            if (System.IO.File.Exists(ScenePath)) throw new InvalidOperationException("Inspect the existing demo scene first.");
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            GameObject view = new GameObject("Film camera", typeof(Camera), typeof(AudioListener));
            Camera camera = view.GetComponent<Camera>();
            camera.clearFlags = CameraClearFlags.SolidColor;
            camera.backgroundColor = new Color(0.035f, 0.067f, 0.10f);
            new GameObject("Return to play", typeof(GameBrainCinema), typeof(FilmDemo));
            if (!EditorSceneManager.SaveScene(scene, ScenePath)) throw new InvalidOperationException("Could not save the demo scene.");
        }
    }
}
