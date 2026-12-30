using UnrealBuildTool;

public class FilmDemo : ModuleRules
{
    public FilmDemo(ReadOnlyTargetRules target) : base(target)
    {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
        PublicDependencyModuleNames.AddRange(new[] { "Core", "CoreUObject", "Engine", "InputCore", "GameBrainFilm" });
    }
}
