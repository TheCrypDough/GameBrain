using System;
using System.Collections.Generic;
using UnityEditor;
using UnityEngine;

namespace GameBrain.FittingKit.Editor
{
    internal static class FittingArt
    {
        private const string Generated = "Assets/GameBrain/FittedMeshes";

        internal static LiveGarment Assemble(Transform parent, TextAsset fitting, TextAsset motion, TextAsset receipt,
            GameObject imported, Camera camera = null, bool mounted = false)
        {
            var model = JsonUtility.FromJson<FittingData>(fitting.text);
            _ = new FittingModel(model, motion.bytes);
            if (model.IsMounted != mounted) throw new InvalidOperationException("The fitting does not match its scene mount.");
            if (!AssetDatabase.IsValidFolder(Generated)) AssetDatabase.CreateFolder("Assets/GameBrain", "FittedMeshes");
            var garment = (GameObject)PrefabUtility.InstantiatePrefab(imported, parent);
            LiveGarment.CheckPlacement(garment.transform, parent, model);
            PrepareFittedMeshes(garment);
            var runtime = parent.gameObject.AddComponent<LiveGarment>();
            runtime.Configure(fitting, motion, receipt, garment.transform, camera, AddProxy(parent));
            if (mounted)
            {
                var mount = model.mount;
                // Undo glTFast's mirrored-X orientation in the geographic east/north world.
                parent.localPosition = new Vector3(mount.origin[0], mount.origin[1], -mount.origin[2]);
                parent.localRotation = Quaternion.Euler(0, 180, 0);
                parent.localScale = Vector3.one * mount.scale;
            }
            return runtime;
        }

        private static MeshFilter AddProxy(Transform parent)
        {
            var body = new GameObject("Sampled Body Proxy", typeof(MeshFilter), typeof(MeshRenderer));
            body.transform.SetParent(parent, false);
            string materialPath = Generated + "/Proxy.mat";
            var material = AssetDatabase.LoadAssetAtPath<Material>(materialPath);
            if (material == null)
            {
                material = new Material(Shader.Find("Standard")) { color = new Color(.47f, .58f, .65f) };
                AssetDatabase.CreateAsset(material, materialPath);
            }
            body.GetComponent<MeshRenderer>().sharedMaterial = material;
            return body.GetComponent<MeshFilter>();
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

    }
}
