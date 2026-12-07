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
            if (layout.coastalSamples > 0)
            {
                var waves = AssetDatabase.LoadAssetAtPath<TextAsset>(Data + "coastal-waves.bytes");
                Assert.That(waves, Is.Not.Null);
                Assert.That(waves.bytes.Length, Is.EqualTo(layout.coastalSamples * layout.coastalSamples * 32));
            }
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
