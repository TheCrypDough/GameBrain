using UnrealBuildTool;

public class FilmDemoEditorTarget : TargetRules
{
    public FilmDemoEditorTarget(TargetInfo target) : base(target)
    {
        Type = TargetType.Editor;
        DefaultBuildSettings = BuildSettingsVersion.Latest;
        IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
        ExtraModuleNames.Add("FilmDemo");
    }
}
