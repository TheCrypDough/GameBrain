using UnrealBuildTool;

public class GameBrainStoryTarget : TargetRules
{
    public GameBrainStoryTarget(TargetInfo target) : base(target)
    {
        Type = TargetType.Game;
        DefaultBuildSettings = BuildSettingsVersion.Latest;
        IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
        ExtraModuleNames.Add("GameBrainStory");
    }
}
