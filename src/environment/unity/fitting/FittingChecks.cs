using NUnit.Framework;
using UnityEditor;
using UnityEngine;
using FitVector = System.Numerics.Vector3;

namespace GameBrain.FittingKit.Tests
{
    public sealed class FittingChecks
    {
        private const string Inputs = "Assets/GameBrain/FittingData/";

        [Test]
        public void PinnedFittingRunsAgainstTheSavedSamples()
        {
            var fitting = AssetDatabase.LoadAssetAtPath<TextAsset>(Inputs + "fitting.json");
            var motion = AssetDatabase.LoadAssetAtPath<TextAsset>(Inputs + "body-motion.bytes");
            Assert.That(fitting, Is.Not.Null);
            Assert.That(motion, Is.Not.Null);
            var data = JsonUtility.FromJson<FittingData>(fitting.text);
            var calm = new FittingModel(data, motion.bytes);
            var storm = new FittingModel(data, motion.bytes);
            int pin = data.anchors[0].point;
            var initial = calm.Points[pin];
            var gravity = new FitVector(0, -9.81f, 0);
            for (int i = 0; i < 36; i++)
            {
                calm.Advance(FittingModel.Step, FitVector.Zero, gravity, 0);
                storm.Advance(FittingModel.Step, new FitVector(17, 0, 3), gravity, 62);
            }
            Assert.That(FitVector.Distance(calm.Points[pin], storm.Points[pin]), Is.LessThan(.00001f));
            Assert.That(storm.Wetness, Is.GreaterThan(.1f));
            storm.Reset();
            Assert.That(FitVector.Distance(storm.Points[pin], initial), Is.LessThan(.00001f));
        }

        [Test]
        public void AuthoredGarmentImportsAsTriangleSurfacesWithUVs()
        {
            var asset = AssetDatabase.LoadAssetAtPath<GameObject>(Inputs + "garment.glb");
            var fitting = AssetDatabase.LoadAssetAtPath<TextAsset>(Inputs + "fitting.json");
            Assert.That(asset, Is.Not.Null);
            Assert.That(fitting, Is.Not.Null);
            var filters = asset.GetComponentsInChildren<MeshFilter>(true);
            Assert.That(filters, Is.Not.Empty);
            foreach (var filter in filters)
            {
                var mesh = filter.sharedMesh;
                Assert.That(mesh, Is.Not.Null);
                Assert.That(mesh.uv.Length, Is.EqualTo(mesh.vertexCount));
                Assert.That(filter.GetComponent<MeshRenderer>().sharedMaterials.Length, Is.EqualTo(mesh.subMeshCount));
            }
            var frame = new GameObject("Fitting on a moved scene node");
            try
            {
                frame.transform.SetPositionAndRotation(new Vector3(5, 1, -7), Quaternion.Euler(0, 22, 0));
                var garment = Object.Instantiate(asset, frame.transform, false);
                Assert.DoesNotThrow(() => LiveGarment.CheckPlacement(garment.transform, frame.transform,
                    JsonUtility.FromJson<FittingData>(fitting.text)));
            }
            finally { Object.DestroyImmediate(frame); }
        }
    }
}
