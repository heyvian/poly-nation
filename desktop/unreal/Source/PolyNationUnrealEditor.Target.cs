using UnrealBuildTool;

public class PolyNationUnrealEditorTarget : TargetRules
{
    public PolyNationUnrealEditorTarget(TargetInfo Target) : base(Target)
    {
        Type = TargetType.Editor;
        DefaultBuildSettings = BuildSettingsVersion.V5;
        IncludeOrderVersion = EngineIncludeOrderVersion.Unreal5_6;
        ExtraModuleNames.Add("PolyNationUnreal");
    }
}
