using UnrealBuildTool;

public class GameBrainEnvironmentEditorTarget : TargetRules
{
    public GameBrainEnvironmentEditorTarget(TargetInfo target) : base(target)
    {
        Type = TargetType.Editor;
        DefaultBuildSettings = BuildSettingsVersion.Latest;
        IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
        ExtraModuleNames.Add("GameBrainEnvironment");
    }
}
