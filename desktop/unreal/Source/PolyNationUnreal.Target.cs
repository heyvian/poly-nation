using UnrealBuildTool;

public class PolyNationUnrealTarget : TargetRules
{
    public PolyNationUnrealTarget(TargetInfo Target) : base(Target)
    {
        Type = TargetType.Game;
        DefaultBuildSettings = BuildSettingsVersion.V5;
        IncludeOrderVersion = EngineIncludeOrderVersion.Unreal5_6;
        ExtraModuleNames.Add("PolyNationUnreal");
    }
}
