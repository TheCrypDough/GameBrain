using UnrealBuildTool;

public class GameBrainEnvironmentTarget : TargetRules
{
    public GameBrainEnvironmentTarget(TargetInfo target) : base(target)
    {
        Type = TargetType.Game;
        DefaultBuildSettings = BuildSettingsVersion.Latest;
        IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
        ExtraModuleNames.Add("GameBrainEnvironment");
    }
}
