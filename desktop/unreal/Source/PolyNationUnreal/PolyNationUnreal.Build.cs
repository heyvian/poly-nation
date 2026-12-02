using UnrealBuildTool;

public class PolyNationUnreal : ModuleRules
{
    public PolyNationUnreal(ReadOnlyTargetRules Target) : base(Target)
    {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
        PrivateDependencyModuleNames.AddRange(new[] {
            "Core", "CoreUObject", "Engine", "InputCore", "Slate", "SlateCore",
            "Json", "ProceduralMeshComponent", "WebBrowser"
        });
        if (Target.Platform == UnrealTargetPlatform.Win64)
            PublicSystemLibraries.Add("Comdlg32.lib");
    }
}
