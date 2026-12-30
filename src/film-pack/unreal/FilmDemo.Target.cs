using UnrealBuildTool;

public class FilmDemoTarget : TargetRules
{
    public FilmDemoTarget(TargetInfo target) : base(target)
    {
        Type = TargetType.Game;
        DefaultBuildSettings = BuildSettingsVersion.Latest;
        IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
        ExtraModuleNames.Add("FilmDemo");
    }
}
