using UnrealBuildTool;
using System.IO;

public class GameBrainFilm : ModuleRules
{
    public GameBrainFilm(ReadOnlyTargetRules target) : base(target)
    {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
        PublicDependencyModuleNames.AddRange(new[] { "Core", "CoreUObject", "Engine" });
        PrivateDependencyModuleNames.AddRange(new[] { "MediaAssets", "AudioMixer", "Json", "JsonUtilities" });
        // The desktop decoder opens real files. Stage only the generated resources.
        string folder = Path.Combine(PluginDirectory, "Resources", "Scenes");
        RuntimeDependencies.Add(Path.Combine(folder, "events.json"), StagedFileType.NonUFS);
        foreach (string pattern in new[] { "clip-*.webm", "cue-*.pcm" })
            foreach (string path in Directory.GetFiles(folder, pattern))
                RuntimeDependencies.Add(path, StagedFileType.NonUFS);
    }
}
