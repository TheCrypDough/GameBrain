using NUnit.Framework;
using UnityEditor;
using UnityEngine;

namespace GameBrain.Story.Tests
{
    public sealed class StoryChecks
    {
        private const string Data = "Assets/GameBrain/SceneData/";

        private static StoryClock Open()
        {
            var story = AssetDatabase.LoadAssetAtPath<TextAsset>(Data + "story.json");
            Assert.IsNotNull(story);
            return new StoryClock(JsonUtility.FromJson<StoryData>(story.text));
        }

        [Test]
        public void ImportedMeshesAndFilm()
        {
            StoryClock clock = Open();
            foreach (string name in new[] { "layout", "collision" })
            {
                var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(Data + name + ".glb");
                Assert.IsNotNull(prefab, name);
                Assert.IsNotEmpty(prefab.GetComponentsInChildren<MeshFilter>(true));
            }
            clock.Begin(false);
            int calls = 0;
            clock.Decided += result => calls++;
            for (int i = 0; i < clock.Duration; i++)
            {
                Assert.AreEqual(i, clock.Frame);
                Assert.AreEqual(3, clock.View.camera.eye.Length);
                Assert.AreEqual(3, clock.View.camera.forward.Length);
                Assert.IsFalse(clock.Waiting);
                clock.Tick(1);
            }
            Assert.AreEqual(1, calls);
            Assert.AreEqual(clock.Data.scene.film, clock.Result.Branch);
            Assert.AreEqual(clock.Result.Later, clock.Caption);
            Assert.IsTrue(clock.Ended);
        }

        [TestCase("left", false)]
        [TestCase("right", false)]
        [TestCase("left", true)]
        [TestCase("right", true)]
        public void BothPaths(string branch, bool skip)
        {
            StoryClock clock = Open();
            Lines words = clock.Data.scene;
            clock.Begin(true);
            if (skip) clock.Skip();
            clock.Tick(int.MaxValue);
            Assert.AreEqual(words.handoff, clock.Frame);
            Assert.AreSame(clock.Data.control, clock.View);
            Assert.AreEqual(skip ? words.reminder : words.line, clock.Caption);
            Assert.AreEqual(words.clue, clock.Clue);
            Assert.IsTrue(clock.Choose(branch));
            Assert.IsFalse(clock.Choose(branch));
            Assert.AreEqual(skip, clock.Result.Skipped);
            Assert.AreEqual(branch == "left" ? words.leftReply : words.rightReply, clock.Caption);
            clock.Next();
            Assert.AreEqual(branch == "left" ? words.leftLater : words.rightLater, clock.Caption);
            clock.Next();
            Assert.IsTrue(clock.Ended);
        }
    }
}
