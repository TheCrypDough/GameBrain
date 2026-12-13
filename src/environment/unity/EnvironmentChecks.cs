using GameBrain.FittingKit;
using NUnit.Framework;
using UnityEditor;
using UnityEngine;

namespace GameBrain.EnvironmentKit.Tests
{
    public sealed class EnvironmentChecks
    {
        private const string Root = "Assets/GameBrain/";
        private const string Data = Root + "EnvironmentData/";

        [Test]
        public void AuthoredTimelineSamplesItsFirstAndLastKeyframes()
        {
            var source = AssetDatabase.LoadAssetAtPath<TextAsset>(Data + "environment.json");
            Assert.That(source, Is.Not.Null);
            var profile = JsonUtility.FromJson<EnvironmentProfile>(source.text);
            var first = EnvironmentModel.Sample(profile, 0);
            var last = EnvironmentModel.Sample(profile, profile.keyframes[profile.keyframes.Length - 1].at + 4);
            Assert.That(first.Rain, Is.EqualTo(profile.keyframes[0].rain).Within(.0001));
            Assert.That(last.WaveHeight, Is.EqualTo(profile.keyframes[profile.keyframes.Length - 1].waveHeight).Within(.0001));
            foreach (var wave in EnvironmentModel.Waves(profile.seed, 0, 0)) Assert.That(wave.Number, Is.GreaterThan(0));
        }

        [Test]
        public void ImportedFlightWaitsForInputAndScoresEachOrderedBeacon()
        {
            var layout = AssetDatabase.LoadAssetAtPath<TextAsset>(Data + "scene.json");
            var course = JsonUtility.FromJson<FlightScene>(layout.text).flight;
            if (!AssetDatabase.LoadAssetAtPath<TextAsset>(Data + "flight-course.json"))
            {
                Assert.That(course?.gates, Is.Null.Or.Empty);
                return;
            }
            Assert.That(course.gates.Length, Is.InRange(2, 16));
            Assert.That(course.seconds, Is.Positive);
            Assert.That(course.speed, Is.Positive);
            Assert.That(course.radius, Is.Positive);
            if (AssetDatabase.LoadAssetAtPath<TextAsset>(Data + "alternate-weather.json"))
                Assert.That(course.alternate.Length, Is.GreaterThanOrEqualTo(2));
            var run = new FlightRun();
            run.Advance(course, 0, 0, 8, 4, 1);
            Assert.That(run.Status, Is.EqualTo(FlightStatus.Ready));
            Assert.That(run.Elapsed, Is.Zero);
            for (int i = 0; i < course.gates.Length; i++)
            {
                var gate = course.gates[i];
                Assert.That(gate.east, Is.InRange(course.west, course.east));
                Assert.That(gate.north, Is.InRange(course.south, course.north));
                run.East = gate.east;
                run.North = gate.north;
                run.Advance(course, 1, 0, 0, 0, .00001);
                Assert.That(run.Reached, Is.EqualTo(i + 1));
            }
            Assert.That(run.Status, Is.EqualTo(FlightStatus.Finished));
        }

        [Test]
        public void RescueStartsAtRestAndCountsOnlyCompletedTransfers()
        {
            var source = AssetDatabase.LoadAssetAtPath<TextAsset>(Data + "scene.json");
            var chart = JsonUtility.FromJson<RescueScene>(source.text).rescue;
            if (chart?.rafts == null || chart.rafts.Length == 0) return;
            var layout = JsonUtility.FromJson<SceneData>(source.text);
            Assert.That(chart.moored, Is.EqualTo(layout.regionalColumns > 0));
            if (AssetDatabase.LoadAssetAtPath<TextAsset>(Data + "alternate-weather.json"))
                Assert.That(chart.alternate.Length, Is.GreaterThanOrEqualTo(2));
            var region = chart.moored ? new RegionalField(
                AssetDatabase.LoadAssetAtPath<TextAsset>(Data + "regional-water.bytes").bytes, layout) : null;
            var mask = AssetDatabase.LoadAssetAtPath<TextAsset>(Data + "rescue-buildings.bytes");
            var boat = new RescueRun(chart, 0, (x, z) => 0, region, mask?.bytes);
            Assert.That(boat.Elapsed, Is.Zero);
            Assert.That(boat.Distance, Is.GreaterThanOrEqualTo(20));
            for (int i = 0; i < chart.rafts.Length; i++)
            {
                boat.X = chart.rafts[i].x;
                boat.Z = chart.rafts[i].z;
                boat.Advance(.1, 0, 0, default);
                Assert.That(boat.Aboard, Is.EqualTo(i));
                for (int frame = 0; frame < 21 && boat.Aboard == i; frame++) boat.Advance(.1, 0, 0, default);
                Assert.That(boat.Aboard, Is.EqualTo(i + 1));
            }
            Assert.That(boat.Finished, Is.True);
        }

        [Test]
        public void PinnedTerrainAndDistrictImportAsEditableGeometry()
        {
            var source = AssetDatabase.LoadAssetAtPath<TextAsset>(Data + "scene.json");
            Assert.That(source, Is.Not.Null);
            var layout = JsonUtility.FromJson<SceneData>(source.text);
            Assert.That(layout.waterWidth, Is.GreaterThan(0));
            foreach (var tile in layout.tiles)
            {
                var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(Data + tile.model);
                Assert.That(prefab, Is.Not.Null, tile.model);
                Assert.That(prefab.GetComponentsInChildren<MeshFilter>(true), Is.Not.Empty, tile.model);
            }
            if (layout.regionalColumns != 0 || layout.regionalRows != 0)
            {
                var bytes = AssetDatabase.LoadAssetAtPath<TextAsset>(Data + "regional-water.bytes");
                Assert.That(bytes, Is.Not.Null);
                var region = new RegionalField(bytes.bytes, layout);
                Assert.That(region.Depth(0, 0), Is.GreaterThanOrEqualTo(.69999));
                Assert.That(region.Depth(layout.right + 1, 0), Is.Zero);
                Assert.That(region.CanEnter(0, 0, double.NegativeInfinity, 0), Is.False);
            }
            if (layout.coastalSamples > 0)
            {
                var waves = AssetDatabase.LoadAssetAtPath<TextAsset>(Data + "coastal-waves.bytes");
                Assert.That(waves, Is.Not.Null);
                Assert.That(waves.bytes.Length, Is.EqualTo(layout.coastalSamples * layout.coastalSamples * 32));
            }
            if (!string.IsNullOrEmpty(layout.overview?.file))
            {
                var sourceOverview = AssetDatabase.LoadAssetAtPath<GameObject>(Data + layout.overview.file);
                Assert.That(sourceOverview, Is.Not.Null);
                var meshes = sourceOverview.GetComponentsInChildren<MeshFilter>(true);
                Assert.That(meshes.Length, Is.EqualTo(layout.overview.tiles.Length));
                foreach (var tile in layout.overview.tiles)
                    Assert.That(System.Array.Exists(meshes, mesh => mesh.gameObject.name == tile.node), Is.True, tile.model);
            }
        }

        [Test]
        public void PinnedFittedOperatorImportsWithItsDeckAndBodyMotion()
        {
            var layout = JsonUtility.FromJson<SceneData>(AssetDatabase.LoadAssetAtPath<TextAsset>(Data + "scene.json").text);
            if (!layout.fittedOperator) return;
            var input = AssetDatabase.LoadAssetAtPath<TextAsset>(Data + "fitting-unity.json");
            var motion = AssetDatabase.LoadAssetAtPath<TextAsset>(Data + "body-motion.bytes");
            var receipt = AssetDatabase.LoadAssetAtPath<TextAsset>(Data + "fitting-build.json");
            var art = AssetDatabase.LoadAssetAtPath<GameObject>(Data + "garment.glb");
            Assert.That(input && motion && receipt && art, Is.True);
            var data = JsonUtility.FromJson<FittingData>(input.text);
            Assert.That(data.IsMounted, Is.True);
            var model = new FittingModel(data, motion.bytes);
            var instance = new GameObject("Fitting import probe");
            try
            {
                var garment = (GameObject)PrefabUtility.InstantiatePrefab(art, instance.transform);
                LiveGarment.CheckPlacement(garment.transform, instance.transform, data);
            }
            finally { Object.DestroyImmediate(instance); }
            Assert.That(data.mount.origin[1] + data.mount.deck[4] * data.mount.scale, Is.EqualTo(.355f).Within(.0001));
            Assert.That(model.Advance(1.0 / 30, new System.Numerics.Vector3(4, 0, 3),
                new System.Numerics.Vector3(0, -9.81f, 0), 42), Is.True);
            Assert.That(model.Wetness, Is.GreaterThan(0));
        }

        [TestCase("Water")]
        [TestCase("Foliage")]
        [TestCase("Storm")]
        public void EnvironmentShadersImportWithoutErrors(string name)
        {
            var shader = AssetDatabase.LoadAssetAtPath<Shader>(Root + "Shaders/" + name + ".shader");
            Assert.That(shader, Is.Not.Null);
            Assert.That(ShaderUtil.ShaderHasError(shader), Is.False, name);
        }
    }
}
