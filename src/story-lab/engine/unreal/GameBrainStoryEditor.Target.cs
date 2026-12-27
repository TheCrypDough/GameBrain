using UnrealBuildTool;

public class GameBrainStoryEditorTarget : TargetRules
{
    public GameBrainStoryEditorTarget(TargetInfo target) : base(target)
    {
        Type = TargetType.Editor;
        DefaultBuildSettings = BuildSettingsVersion.Latest;
        IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
        ExtraModuleNames.Add("GameBrainStory");
    }
}
