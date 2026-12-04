#include "PNStudioMode.h"
#include "PNScene.h"
#include "Algo/AllOf.h"
#include "Async/Async.h"
#include "Camera/CameraComponent.h"
#include "Components/CapsuleComponent.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/SkyAtmosphereComponent.h"
#include "Components/SkyLightComponent.h"
#include "Components/SpotLightComponent.h"
#include "Engine/DirectionalLight.h"
#include "Engine/Engine.h"
#include "Engine/GameViewportClient.h"
#include "Engine/SkyLight.h"
#include "Engine/Texture2D.h"
#include "Engine/World.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/PlayerController.h"
#include "GameFramework/PlayerStart.h"
#include "HAL/FileManager.h"
#include "HAL/IConsoleManager.h"
#include "HAL/PlatformMisc.h"
#include "InputCoreTypes.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Misc/ConfigCacheIni.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "Misc/SecureHash.h"
#include "ProceduralMeshComponent.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"
#include "SWebBrowser.h"
#include "UnrealClient.h"
#include "Widgets/Input/SButton.h"
#include "Widgets/Input/SEditableTextBox.h"
#include "Widgets/Input/SSlider.h"
#include "Widgets/Layout/SBorder.h"
#include "Widgets/Layout/SBox.h"
#include "Widgets/SBoxPanel.h"
#include "Widgets/SOverlay.h"
#include "Widgets/Text/STextBlock.h"
#if PLATFORM_WINDOWS
#include "Windows/WindowsHWrapper.h"
#include "Windows/AllowWindowsPlatformTypes.h"
#include <commdlg.h>
#include "Windows/HideWindowsPlatformTypes.h"
#endif

namespace
{
FText Text(const FString& S) { return FText::FromString(S); }

FVector Point(const FJsonObject& Object, const TCHAR* Key)
{
    const TArray<TSharedPtr<FJsonValue>>* Array = nullptr;
    return Object.TryGetArrayField(Key,Array) ? PNVector(*Array) : FVector::ZeroVector;
}

TSharedPtr<FJsonObject> Object(const TSharedPtr<FJsonObject>& Root, const TCHAR* Key)
{
    const TSharedPtr<FJsonObject>* Item = nullptr;
    return Root && Root->TryGetObjectField(Key,Item) ? *Item : nullptr;
}

FString ReadText(const FString& Path)
{
    FString Value;
    FFileHelper::LoadFileToString(Value,*Path);
    return Value;
}

bool WriteJson(const FString& Path, const TSharedPtr<FJsonObject>& Json)
{
    FString Content;
    if (!Json || !FJsonSerializer::Serialize(Json.ToSharedRef(),TJsonWriterFactory<>::Create(&Content))) return false;
    return FFileHelper::SaveStringToFile(Content,*Path,FFileHelper::EEncodingOptions::ForceUTF8WithoutBOM);
}

FString ChooseProject(bool bSave)
{
#if PLATFORM_WINDOWS
    WCHAR Path[32768] = {};
    OPENFILENAMEW Options = {};
    Options.lStructSize = sizeof(Options);
    Options.hwndOwner = GetActiveWindow();
    Options.lpstrFile = Path;
    Options.nMaxFile = UE_ARRAY_COUNT(Path);
    Options.lpstrFilter = L"Poly Nation project JSON\0*.json\0\0";
    Options.lpstrDefExt = L"json";
    Options.Flags = OFN_PATHMUSTEXIST | OFN_NOCHANGEDIR | (bSave ? OFN_OVERWRITEPROMPT : OFN_FILEMUSTEXIST);
    if (bSave ? GetSaveFileNameW(&Options) : GetOpenFileNameW(&Options)) return FString(Path);
#endif
    return {};
}

double Smooth(double X)
{
    X = FMath::Clamp(X,0.0,1.0);
    return X*X*(3-2*X);
}

FVector Radial(double Angle)
{
    return FVector(FMath::Cos(Angle),FMath::Sin(Angle),0);
}

void StopProcess(FProcHandle& Handle)
{
    if (!Handle.IsValid()) return;
    if (FPlatformProcess::IsProcRunning(Handle)) FPlatformProcess::TerminateProc(Handle,true);
    FPlatformProcess::CloseProc(Handle);
    Handle.Reset();
}
}

APNStudioMode::APNStudioMode() { DefaultPawnClass = APNStudioPawn::StaticClass(); }

AActor* APNStudioMode::ChoosePlayerStart_Implementation(AController* Player)
{
    if (auto* Start = Super::ChoosePlayerStart_Implementation(Player)) return Start;
    return GetWorld()->SpawnActor<APlayerStart>();
}

APNStudioPawn::APNStudioPawn()
{
    PrimaryActorTick.bCanEverTick = true;
    GetCapsuleComponent()->InitCapsuleSize(20,84);
    Camera = CreateDefaultSubobject<UCameraComponent>(TEXT("Studio camera"));
    Camera->SetupAttachment(GetCapsuleComponent());
    Camera->bUsePawnControlRotation = false;
    Camera->SetRelativeLocation(FVector(0,0,80));
    GetCharacterMovement()->MaxWalkSpeed = 250;
    GetCharacterMovement()->MaxStepHeight = 24;
    GetCharacterMovement()->SetMovementMode(MOVE_None);
    SetActorEnableCollision(false);
}

FString APNStudioPawn::FindBaker() const
{
    FString Folder = FPlatformProcess::BaseDir();
    FPaths::NormalizeDirectoryName(Folder);
    for (int32 I = 0; I < 5; ++I)
    {
        const FString Candidate = Folder / TEXT("poly-nation-baker.exe");
        if (IFileManager::Get().FileExists(*Candidate)) return Candidate;
        Folder = FPaths::GetPath(Folder);
    }
    const FString EditorCopy = FPaths::ConvertRelativePathToFull(FPaths::ProjectDir() / TEXT("poly-nation-baker.exe"));
    if (IFileManager::Get().FileExists(*EditorCopy)) return EditorCopy;
    return {};
}

void APNStudioPawn::BeginPlay()
{
    Super::BeginPlay();
    Baker = FindBaker();
    if (CheckForUpdate()) return;
    Session = FPaths::ConvertRelativePathToFull(FPaths::ProjectSavedDir() / TEXT("Workspace") /
        FGuid::NewGuid().ToString(EGuidFormats::Digits));
    IFileManager::Get().MakeDirectory(*Session,true);
    if (!Baker.IsEmpty())
        HostProcess = FPlatformProcess::CreateProc(*Baker,*FString::Printf(TEXT("--studio-host \"%s\""),*Session),
            true,true,true,nullptr,0,nullptr,nullptr);

    Sun = GetWorld()->SpawnActor<ADirectionalLight>();
    Sun->GetLightComponent()->SetMobility(EComponentMobility::Movable);
    Sun->GetLightComponent()->SetIntensity(70000);
    Sun->FindComponentByClass<UDirectionalLightComponent>()->SetAtmosphereSunLight(true);
    Sky = GetWorld()->SpawnActor<ASkyLight>();
    Sky->GetLightComponent()->SetMobility(EComponentMobility::Movable);
    Sky->GetLightComponent()->SetIntensity(1);
    Sky->GetLightComponent()->SetRealTimeCaptureEnabled(true);
    auto* Atmosphere = NewObject<USkyAtmosphereComponent>(this);
    AddInstanceComponent(Atmosphere);
    Atmosphere->RegisterComponent();
    CreateWorkspace();
    SetView(TEXT("Project tools"));
    UpdateLighting();
    if (Baker.IsEmpty()) Status = Text(TEXT("The packaged project generator is missing."));
}

bool APNStudioPawn::CheckForUpdate()
{
#if PLATFORM_WINDOWS
    if (Baker.IsEmpty() || GIsEditor) return false;
    const FString Storage = FPaths::ConvertRelativePathToFull(FString(FPlatformProcess::UserSettingsDir()) / TEXT("Poly Nation Studio Unreal"));
    FString Installed;
    GConfig->GetString(TEXT("/Script/EngineSettings.GeneralProjectSettings"),TEXT("ProjectVersion"),Installed,GGameIni);
    if (Installed.IsEmpty()) return false;
    const FString Tag = ReadText(Storage / TEXT("next-version.txt")).TrimStartAndEnd();
    TArray<FString> NextParts, CurrentParts;
    const bool bMatchingChannel = Tag.StartsWith(TEXT("unreal-v"));
    const FString Number = bMatchingChannel ? Tag.Mid(8) : FString();
    Number.ParseIntoArray(NextParts,TEXT("."),false);
    Installed.ParseIntoArray(CurrentParts,TEXT("."),false);
    bool bNew = false;
    if (NextParts.Num() == 3 && CurrentParts.Num() == 3 &&
        Algo::AllOf(NextParts,[](const FString& Part) { return !Part.IsEmpty() && Part.IsNumeric() && Part.Len() < 7; }))
    {
        for (int32 I = 0; I < 3; ++I)
        {
            const int32 Difference = FCString::Atoi(*NextParts[I])-FCString::Atoi(*CurrentParts[I]);
            if (Difference == 0) continue;
            bNew = Difference > 0;
            break;
        }
    }
    if (bNew)
    {
        const FString Folder = Storage / TEXT("versions") / Tag;
        const FString Exe = Folder / TEXT("PolyNationUnreal.exe");
        if (IFileManager::Get().FileExists(*Exe))
        {
            FProcHandle Update = FPlatformProcess::CreateProc(*Exe,TEXT(""),true,false,false,nullptr,0,*Folder,nullptr);
            if (Update.IsValid())
            {
                FPlatformProcess::CloseProc(Update);
                FPlatformMisc::RequestExit(false);
                return true;
            }
        }
    }
    // The helper verifies the published digest and stages the update for the next launch.
    const FString Args = FString::Printf(TEXT("--update-unreal %s \"%s\""),*Installed,*Storage);
    FProcHandle Update = FPlatformProcess::CreateProc(*Baker,*Args,true,true,true,nullptr,0,nullptr,nullptr);
    if (Update.IsValid()) FPlatformProcess::CloseProc(Update);
#endif
    return false;
}

void APNStudioPawn::EndPlay(const EEndPlayReason::Type Reason)
{
    StopProcess(HostProcess);
    StopProcess(BakerProcess);
    if (Workspace && GEngine && GEngine->GameViewport)
        GEngine->GameViewport->RemoveViewportWidgetContent(Workspace.ToSharedRef());
    if (!Session.IsEmpty()) IFileManager::Get().DeleteDirectory(*Session,false,true);
    Super::EndPlay(Reason);
}

void APNStudioPawn::CreateWorkspace()
{
    // The full authoring and drawing workspaces remain available inside the same application.
    // The WebBrowser widget is hidden while Unreal renders the live 3D scene.
    const auto ViewButton = [this](const TCHAR* Name) {
        return SNew(SButton).Text(Text(Name)).OnClicked_Lambda([this,Name] {
            SetView(Name);
            return FReply::Handled();
        });
    };
    Workspace = SNew(SVerticalBox)
    + SVerticalBox::Slot().AutoHeight() [
        SNew(SBorder).Padding(9) [
            SNew(SHorizontalBox)
            + SHorizontalBox::Slot().FillWidth(1).VAlign(VAlign_Center) [
                SNew(STextBlock).Text(Text(TEXT("Poly Nation Studio")))
            ]
            + SHorizontalBox::Slot().AutoWidth().Padding(3) [
                SNew(SButton).Text(Text(TEXT("Open JSON"))).OnClicked_Lambda([this] {
                    OpenProject(); return FReply::Handled();
                })
            ]
            + SHorizontalBox::Slot().AutoWidth().Padding(3) [
                SNew(SButton).Text(Text(TEXT("Save JSON"))).OnClicked_Lambda([this] {
                    SaveProject(); return FReply::Handled();
                })
            ]
            + SHorizontalBox::Slot().AutoWidth().Padding(3) [ViewButton(TEXT("Project tools"))]
            + SHorizontalBox::Slot().AutoWidth().Padding(3) [ViewButton(TEXT("Model"))]
            + SHorizontalBox::Slot().AutoWidth().Padding(3) [ViewButton(TEXT("Plan"))]
            + SHorizontalBox::Slot().AutoWidth().Padding(3) [ViewButton(TEXT("Explore"))]
        ]
    ]
    + SVerticalBox::Slot().FillHeight(1) [
        SNew(SOverlay)
        + SOverlay::Slot() [
            SAssignNew(Browser,SWebBrowser).InitialURL(TEXT("about:blank")).ShowControls(false)
            .Visibility_Lambda([this] { return CurrentView == TEXT("Project tools") ? EVisibility::Visible : EVisibility::Collapsed; })
        ]
        + SOverlay::Slot().HAlign(HAlign_Left).VAlign(VAlign_Top).Padding(10) [
            SNew(SBox).WidthOverride(225).Visibility_Lambda([this] {
                return CurrentView == TEXT("Project tools") || !Scene ? EVisibility::Collapsed : EVisibility::Visible;
            }) [
                SNew(SBorder).Padding(10) [
                    SNew(SVerticalBox)
                    + SVerticalBox::Slot().AutoHeight().Padding(0,3)[
                        SNew(STextBlock).Text_Lambda([this] {
                            return Text(FString::Printf(TEXT("Calgary time  %02d:%02d"),int32(Minute)/60,int32(Minute)%60));
                        })
                    ]
                    + SVerticalBox::Slot().AutoHeight().Padding(0,3)[
                        SNew(SEditableTextBox).Text_Lambda([this] { return Text(Date.ToString(TEXT("%Y-%m-%d"))); })
                        .OnTextCommitted_Lambda([this](const FText& Input,ETextCommit::Type) {
                            FDateTime Parsed;
                            if (FDateTime::ParseIso8601(*(Input.ToString()+TEXT("T12:00:00Z")),Parsed))
                            {
                                Date = Parsed;
                                UpdateLighting();
                            }
                        })
                    ]
                    + SVerticalBox::Slot().AutoHeight().Padding(0,3)[
                        SNew(SSlider).Value_Lambda([this] { return float(Minute/1439); })
                        .OnValueChanged_Lambda([this](float Value) { Minute = FMath::RoundToInt(Value*1439); UpdateLighting(); })
                    ]
                    + SVerticalBox::Slot().AutoHeight().Padding(0,3)[
                        SNew(SHorizontalBox)
                        +SHorizontalBox::Slot()[SNew(SButton).Text(Text(TEXT("Day"))).OnClicked_Lambda([this]{ Minute=720; UpdateLighting(); return FReply::Handled(); })]
                        +SHorizontalBox::Slot()[SNew(SButton).Text(Text(TEXT("Night"))).OnClicked_Lambda([this]{ Minute=1410; UpdateLighting(); return FReply::Handled(); })]
                    ]
                    + SVerticalBox::Slot().AutoHeight().Padding(0,3)[
                        SNew(SHorizontalBox)
                        +SHorizontalBox::Slot()[SNew(SButton).Text(Text(TEXT("Summer"))).OnClicked_Lambda([this]{ SetSeason(TEXT("summer")); return FReply::Handled(); })]
                        +SHorizontalBox::Slot()[SNew(SButton).Text(Text(TEXT("Winter"))).OnClicked_Lambda([this]{ SetSeason(TEXT("winter")); return FReply::Handled(); })]
                    ]
                    + SVerticalBox::Slot().AutoHeight().Padding(0,3)[
                        SNew(SButton).Text_Lambda([this]{ return Text(bUseDLSS ? TEXT("DLSS · On") : TEXT("TSR")); })
                        .IsEnabled_Lambda([this]{ return HasDLSS(); })
                        .OnClicked_Lambda([this]{ SetDLSS(!bUseDLSS); return FReply::Handled(); })
                    ]
                ]
            ]
        ]
        + SOverlay::Slot().HAlign(HAlign_Center).VAlign(VAlign_Bottom).Padding(8)[
            SNew(SHorizontalBox)
            .Visibility_Lambda([this]{ return ActionLabel().IsEmpty() ? EVisibility::Collapsed : EVisibility::Visible; })
            +SHorizontalBox::Slot().AutoWidth()[
                SNew(SButton).Text_Lambda([this]{ return Text(ActionLabel()); })
                .OnClicked_Lambda([this]{ EnterOrTravel(); return FReply::Handled(); })
            ]
            +SHorizontalBox::Slot().AutoWidth().Padding(4,0)[
                SNew(SButton).Text(Text(TEXT("Choose floor · Q")))
                .Visibility_Lambda([this]{ return LiftFrom && !LiftTo && LiftTime >= LiftCall+1.5 ? EVisibility::Visible : EVisibility::Collapsed; })
                .OnClicked_Lambda([this]{ CycleLiftFloor(); return FReply::Handled(); })
            ]
        ]
    ]
    + SVerticalBox::Slot().AutoHeight() [
        SNew(SBorder).Padding(7)[SNew(STextBlock).Text_Lambda([this]{ return Status; })]
    ];
    if (GEngine && GEngine->GameViewport)
        GEngine->GameViewport->AddViewportWidgetContent(Workspace.ToSharedRef(),100);
}

void APNStudioPawn::SetView(const FString& NewView)
{
    if (NewView == CurrentView && NewView == TEXT("Explore")) return;
    CurrentView = NewView;
    bPointerCaptured = false;
    if (auto* Player = Cast<APlayerController>(Controller))
    {
        Player->bShowMouseCursor = true;
        Player->SetInputMode(FInputModeGameAndUI().SetHideCursorDuringCapture(false));
    }
    Camera->SetProjectionMode(NewView == TEXT("Plan") ? ECameraProjectionMode::Orthographic : ECameraProjectionMode::Perspective);
    if (NewView == TEXT("Explore") && Scene)
    {
        SetActorLocation(Entry + FVector(0,0,92));
        SetActorEnableCollision(true);
        GetCharacterMovement()->SetMovementMode(MOVE_Walking);
        const FVector Toward = Point(*Scene,TEXT("forward"))-Entry;
        WalkYaw = Toward.Rotation().Yaw;
        WalkPitch = 0;
        Status = Text(TEXT("Click the view to look around  ·  WASD walk  ·  E interact  ·  Esc release mouse"));
    }
    else
    {
        SetActorEnableCollision(false);
        GetCharacterMovement()->SetMovementMode(MOVE_None);
        if (LiftFrom)
        {
            if (LiftTo) OpenLift(LiftTo,0);
            OpenLift(LiftFrom,0);
            LiftFrom.Reset();
            LiftTo.Reset();
        }
        SwingSeat = -1;
    }
}

void APNStudioPawn::OpenProject()
{
    const FString File = ChooseProject(false);
    if (File.IsEmpty()) return;
    SourceFile = File;
    const FString Incoming = Session / TEXT("incoming.json");
    if (IFileManager::Get().Copy(*Incoming,*File,true,true) == COPY_OK && !BrowserURL.IsEmpty())
        Browser->LoadURL(BrowserURL+TEXT("&load=")+FGuid::NewGuid().ToString(EGuidFormats::Digits));
    StartBake(File);
}

void APNStudioPawn::SaveProject()
{
    if (!Project) return;
    const FString Path = ChooseProject(true);
    if (!Path.IsEmpty())
        Status = Text(WriteJson(Path,Project) ? TEXT("Project saved") : TEXT("The file could not be saved"));
}

void APNStudioPawn::StartBake(const FString& Path, bool bKeepView)
{
    if (Baker.IsEmpty() || bWaitingBake || PendingScene.IsValid() || Building) return;
    TArray<uint8> File;
    const int64 Size = IFileManager::Get().FileSize(*Path);
    if (Size <= 0 || Size > 384ll*1024*1024 || !FFileHelper::LoadFileToArray(File,*Path))
    {
        Status = Text(TEXT("Choose a readable Poly Nation JSON file."));
        return;
    }
    uint8 Digest[20];
    FSHA1::HashBuffer(File.GetData(),File.Num(),Digest);
    Cache = FPaths::ConvertRelativePathToFull(FPaths::ProjectSavedDir() / TEXT("Scenes") / (TEXT("UE1-")+BytesToHex(Digest,20)));
    IFileManager::Get().MakeDirectory(*Cache,true);
    bPreserveView = bKeepView;
    Status = Text(TEXT("Preparing the native Unreal scene…"));
    if (IFileManager::Get().FileExists(*(Cache / TEXT("ready"))))
    {
        PendingScene = Async(EAsyncExecution::ThreadPool,[Directory=Cache] { return FPNScene::Read(Directory); });
        return;
    }
    IFileManager::Get().Delete(*(Cache / TEXT("error.txt")),false,true,true);
    BakerProcess = FPlatformProcess::CreateProc(*Baker,*FString::Printf(TEXT("\"%s\" \"%s\""),*Path,*Cache),
        true,true,true,nullptr,0,nullptr,nullptr);
    bWaitingBake = BakerProcess.IsValid();
    if (!bWaitingBake) Status = Text(TEXT("Could not start the local project generator."));
    if (!bWaitingBake) bSeasonBuild = false;
}

void APNStudioPawn::InstallBatch()
{
    if (!BuildingActor)
    {
        BuildingActor = GetWorld()->SpawnActor<AActor>();
        auto* Root = NewObject<USceneComponent>(BuildingActor);
        BuildingActor->AddInstanceComponent(Root);
        BuildingActor->SetRootComponent(Root);
        Root->RegisterComponent();
        BuildingActor->SetActorHiddenInGame(true);
        BuildingActor->SetActorEnableCollision(false);
        BuildingSections.Reset();
    }
    for (int32 Batch = 0; Batch < 24 && BuildAt < Building->Chunks.Num(); ++Batch)
    {
        auto& Chunk = Building->Chunks[BuildAt++];
        auto* Component = NewObject<UProceduralMeshComponent>(BuildingActor);
        BuildingActor->AddInstanceComponent(Component);
        Component->SetupAttachment(BuildingActor->GetRootComponent());
        Component->bUseAsyncCooking = true;
        Component->bUseComplexAsSimpleCollision = true;
        Component->RegisterComponent();
        Component->CreateMeshSection_LinearColor(0,Chunk.Points,Chunk.Triangles,Chunk.Normals,Chunk.UVs,{},{},{},
            Chunk.Colors,{},Chunk.bCollision,false);
        Component->SetCollisionEnabled(Chunk.bCollision ? ECollisionEnabled::QueryAndPhysics : ECollisionEnabled::NoCollision);
        Component->SetCollisionResponseToAllChannels(ECR_Block);
        const int32 MaterialKey = Chunk.Finish + (Chunk.bGlass ? 100 : 0);
        if (!Materials.Contains(MaterialKey))
        {
            const TCHAR* MaterialName = Chunk.bGlass ? TEXT("/Game/Studio/M_Glazing.M_Glazing") : TEXT("/Game/Studio/M_Surface.M_Surface");
            if (auto* Material = LoadObject<UMaterialInterface>(nullptr,MaterialName))
            {
                auto* Finish = UMaterialInstanceDynamic::Create(Material,this);
                const bool bMetal = Chunk.Finish == 5 || Chunk.Finish == 12;
                Finish->SetScalarParameterValue(TEXT("Roughness"), Chunk.bGlass || Chunk.Finish == 8 ? 0.14f : bMetal ? 0.36f : 0.76f);
                Finish->SetScalarParameterValue(TEXT("Metallic"), bMetal ? 0.54f : Chunk.Finish == 8 ? 0.18f : 0);
                const FString Tile = FString::Printf(TEXT("/Game/Studio/T_Surface_%d.T_Surface_%d"),Chunk.Finish,Chunk.Finish);
                if (auto* Grain = LoadObject<UTexture2D>(nullptr,*Tile)) Finish->SetTextureParameterValue(TEXT("Surface grain"),Grain);
                Materials.Add(MaterialKey,Finish);
            }
        }
        if (const auto* Finish = Materials.Find(MaterialKey)) Component->SetMaterial(0,*Finish);
        BuildingSections.Add(Chunk.Name,Component);
        Chunk = FPNChunk{};
    }
    if (BuildAt == Building->Chunks.Num()) FinishScene();
}

void APNStudioPawn::FinishScene()
{
    if (SceneActor) SceneActor->Destroy();
    SceneActor = BuildingActor;
    BuildingActor = nullptr;
    Sections.Reset();
    for (const auto& Part : BuildingSections) Sections.Add(Part.Key,Part.Value);
    SceneActor->SetActorHiddenInGame(false);
    SceneActor->SetActorEnableCollision(true);
    Scene = Building->Metadata;
    Building.Reset();
    BuildAt = 0;
    CabHeights.Reset();
    Entry = Point(*Scene,TEXT("start"));
    Focus = Point(*Scene,TEXT("focus"));
    OrbitDistance = FMath::Max(4400.0,Scene->GetNumberField(TEXT("extent"))*155);
    TSharedPtr<FJsonObject> Loaded;
    FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(ReadText(Cache / TEXT("project.json"))),Loaded);
    if (Loaded) Project = Loaded;
    if (const auto Site = Object(Project,TEXT("site")))
    {
        if (!bPreserveView)
        {
            Minute = Site->GetNumberField(TEXT("sunTime"));
            FDateTime::ParseIso8601(*(Site->GetStringField(TEXT("sunDate"))+TEXT("T12:00:00Z")),Date);
        }
    }
    if (const auto S = Object(Scene,TEXT("swing")))
    {
        SwingAnchor = Point(*S,TEXT("anchor"));
        if (!bPreserveView)
        {
            SwingTime = SwingTurn = 0;
            bSwingActive = false;
        }
    }
    SwingSeat = -1;
    TickSwing(0.f,true);
    NearLift.Reset();
    LiftFrom.Reset();
    LiftTo.Reset();
    LastLampPosition = FVector(1.e9);
    UpdateLighting();
    if (!bPreserveView) SetView(TEXT("Model"));
    bSeasonBuild = false;
    Status = Text(TEXT("Project ready"));
}

void APNStudioPawn::Tick(float Delta)
{
    Super::Tick(Delta);
    if (BrowserURL.IsEmpty())
    {
        BrowserURL = ReadText(Session / TEXT("workspace-url.txt")).TrimStartAndEnd();
        if (!BrowserURL.IsEmpty() && Browser)
            Browser->LoadURL(BrowserURL + (IFileManager::Get().FileExists(*(Session / TEXT("incoming.json"))) ? TEXT("&load=1") : TEXT("")));
        else if (HostProcess.IsValid() && !FPlatformProcess::IsProcRunning(HostProcess))
        {
            StopProcess(HostProcess);
            Status = Text(TEXT("Could not open the project tools. ")+ReadText(Session / TEXT("host-error.txt")).Left(260));
        }
    }

    const FString Request = Session / TEXT("scene-request.json");
    if (!bWaitingBake && !PendingScene.IsValid() && !Building && IFileManager::Get().FileExists(*Request))
    {
        const FString Draft = Session / TEXT("workspace-project.json");
        if (IFileManager::Get().Move(*Draft,*Request,true)) StartBake(Draft);
    }
    if (bWaitingBake)
    {
        if (IFileManager::Get().FileExists(*(Cache / TEXT("ready"))))
        {
            StopProcess(BakerProcess);
            bWaitingBake = false;
            PendingScene = Async(EAsyncExecution::ThreadPool,[Directory=Cache] { return FPNScene::Read(Directory); });
        }
        else if (!FPlatformProcess::IsProcRunning(BakerProcess))
        {
            StopProcess(BakerProcess);
            bWaitingBake = false;
            bSeasonBuild = false;
            Status = Text(TEXT("Could not open the project. ") + ReadText(Cache / TEXT("error.txt")).Left(260));
        }
    }
    if (PendingScene.IsValid() && PendingScene.IsReady())
    {
        Building = PendingScene.Get();
        PendingScene = TFuture<TSharedPtr<FPNScene>>();
        if (!Building->Error.IsEmpty())
        {
            Status = Text(Building->Error);
            bSeasonBuild = false;
            IFileManager::Get().Delete(*(Cache / TEXT("ready")),false,true,true);
            Building.Reset();
        }
    }
    if (Building) InstallBatch();

    if (!Scene || CurrentView == TEXT("Project tools")) return;
    TickSwing(Delta);
    if (CurrentView == TEXT("Explore"))
    {
        UpdateExploreInput(Delta);
        if (LiftFrom) TickLift(Delta);
        else if (SwingSeat < 0)
        {
            NearLift.Reset();
            for (const auto& Item : Scene->GetArrayField(TEXT("lift")))
            {
                const auto Stop = Item->AsObject();
                const FVector Offset = GetActorLocation()-FVector(0,0,84)-Point(*Stop,TEXT("landing"));
                if (Offset.Size() < 168 && FMath::Abs(Offset.Z) < 75 &&
                    FVector::DotProduct(Offset,Radial(Stop->GetNumberField(TEXT("yaw")))) > -45)
                {
                    NearLift = Stop;
                    break;
                }
            }
        }
        TickModuleDoors();
        if (SwingSeat >= 0)
        {
            SetActorLocation(SwingEye-FVector(0,0,80));
            Camera->SetWorldRotation(FRotator(WalkPitch,WalkYaw+FMath::RadiansToDegrees(SwingYaw),0));
        }
        else Camera->SetWorldRotation(FRotator(WalkPitch,WalkYaw,0));
        PlaceLocalLights(Camera->GetComponentLocation());
        return;
    }
    PlaceLocalLights(Focus);
    if (auto* Player = Cast<APlayerController>(Controller))
    {
        float X=0,Y=0;
        Player->GetInputMouseDelta(X,Y);
        if (Player->IsInputKeyDown(EKeys::LeftMouseButton) && CurrentView == TEXT("Model"))
        {
            OrbitHeading -= X*.21;
            OrbitPitch = FMath::Clamp(OrbitPitch+Y*.21,4.0,87.0);
        }
        if (Player->WasInputKeyJustPressed(EKeys::MouseScrollUp)) OrbitDistance = FMath::Max(300.0,OrbitDistance*.88);
        if (Player->WasInputKeyJustPressed(EKeys::MouseScrollDown)) OrbitDistance = FMath::Min(180000.0,OrbitDistance*1.14);
    }
    if (CurrentView == TEXT("Plan"))
    {
        Camera->SetOrthoWidth(OrbitDistance*1.85);
        SetActorLocation(Focus+FVector(0,0,OrbitDistance+5000));
        Camera->SetWorldRotation(FRotator(-90,0,0));
    }
    else
    {
        SetActorLocation(Focus+FRotator(OrbitPitch,OrbitHeading,0).Vector()*OrbitDistance);
        Camera->SetWorldRotation((Focus-Camera->GetComponentLocation()).Rotation());
    }
}

void APNStudioPawn::UpdateExploreInput(float)
{
    auto* Player = Cast<APlayerController>(Controller);
    if (!Player) return;
    if (Player->WasInputKeyJustPressed(EKeys::Escape))
    {
        bPointerCaptured = false;
        Player->bShowMouseCursor = true;
        Player->SetInputMode(FInputModeGameAndUI().SetHideCursorDuringCapture(false));
    }
    if (Player->WasInputKeyJustPressed(EKeys::LeftMouseButton) && !bPointerCaptured)
    {
        bPointerCaptured = true;
        Player->bShowMouseCursor = false;
        Player->SetInputMode(FInputModeGameOnly());
    }
    if (Player->WasInputKeyJustPressed(EKeys::E)) EnterOrTravel();
    if (Player->WasInputKeyJustPressed(EKeys::Q)) CycleLiftFloor();
    if (Player->WasInputKeyJustPressed(EKeys::F12)) FScreenshotRequest::RequestScreenshot(false);
    if (!bPointerCaptured) return;
    float X=0,Y=0;
    Player->GetInputMouseDelta(X,Y);
    WalkYaw += X*.17;
    WalkPitch = FMath::Clamp(WalkPitch+Y*.17,-83.0,83.0);
    if (LiftFrom || SwingSeat >= 0) return;
    GetCharacterMovement()->MaxWalkSpeed = Player->IsInputKeyDown(EKeys::LeftShift) ? 450 : 250;
    const FVector Forward = FRotator(0,WalkYaw,0).Vector();
    AddMovementInput(Forward,float(Player->IsInputKeyDown(EKeys::W))-float(Player->IsInputKeyDown(EKeys::S)));
    AddMovementInput(FVector(-Forward.Y,Forward.X,0),
        float(Player->IsInputKeyDown(EKeys::D))-float(Player->IsInputKeyDown(EKeys::A)));
    if (GetActorLocation().Z < Entry.Z-2900) SetActorLocation(Entry+FVector(0,0,92));
}

FString APNStudioPawn::SelectedSeason() const
{
    const auto Site = Object(Project,TEXT("site"));
    return Site ? Site->GetStringField(TEXT("season")) : FString();
}

void APNStudioPawn::SetSeason(const FString& Season)
{
    if (Baker.IsEmpty() || Season == SelectedSeason() || bWaitingBake || PendingScene.IsValid() || Building || LiftFrom || SwingSeat >= 0)
        return;
    if (const auto Site = Object(Project,TEXT("site")))
    {
        const FString Before = SelectedSeason();
        Site->SetStringField(TEXT("season"),Season);
        const FString Draft = Session / TEXT("season.json");
        const bool bSaved = WriteJson(Draft,Project);
        Site->SetStringField(TEXT("season"),Before);
        if (bSaved)
        {
            bSeasonBuild = true;
            StartBake(Draft,true);
        }
    }
}

void APNStudioPawn::UpdateLighting()
{
    // Calgary solar angles use the same latitude, meridian, and civil-time offset as the solver.
    const int32 Month = Date.GetMonth();
    const int32 Day = Date.GetDay();
    const FDateTime March(Date.GetYear(),3,1), November(Date.GetYear(),11,1);
    const int32 MarchDst = 8 + (7-int32(March.GetDayOfWeek()))%7;
    const int32 NovemberDst = 1 + (7-int32(November.GetDayOfWeek()))%7;
    const bool bSummerTime = Month > 3 && Month < 11 ||
        Month == 3 && (Day > MarchDst || Day == MarchDst && Minute >= 120) ||
        Month == 11 && (Day < NovemberDst || Day == NovemberDst && Minute < 120);
    const double H = Minute/60 - (bSummerTime ? 1 : 0);
    const double Y = 2*PI/365*(Date.GetDayOfYear()-1+(H-12)/24);
    const double Declination = .006918-.399912*FMath::Cos(Y)+.070257*FMath::Sin(Y)
        -.006758*FMath::Cos(2*Y)+.000907*FMath::Sin(2*Y)-.002697*FMath::Cos(3*Y)+.00148*FMath::Sin(3*Y);
    const double Equation = 229.18*(.000075+.001868*FMath::Cos(Y)-.032077*FMath::Sin(Y)
        -.014615*FMath::Cos(2*Y)-.040849*FMath::Sin(2*Y));
    const double Angle = (H+(Equation+4*(-114.072+105))/60-12)*PI/12;
    const double Latitude = FMath::DegreesToRadians(51.045);
    const double Up = FMath::Sin(Latitude)*FMath::Sin(Declination)+FMath::Cos(Latitude)*FMath::Cos(Declination)*FMath::Cos(Angle);
    const double East = -FMath::Cos(Declination)*FMath::Sin(Angle);
    const double North = FMath::Cos(Latitude)*FMath::Sin(Declination)-FMath::Sin(Latitude)*FMath::Cos(Declination)*FMath::Cos(Angle);
    double Bearing = 0;
    if (Scene) Scene->TryGetNumberField(TEXT("sunBearing"),Bearing);
    const FVector Direction = FQuat(FVector::UpVector,-Bearing).RotateVector(FVector(-East,North,Up));
    Sun->SetActorRotation((-Direction).Rotation());
    Sun->GetLightComponent()->SetIntensity(95000*FMath::Pow(FMath::Max(0.0,Up),.48));
    Sun->GetLightComponent()->SetLightColor(FMath::Lerp(FLinearColor(1,.59f,.34f),FLinearColor::White,float(FMath::Clamp(Up*4,0.,1.))));
    Sky->GetLightComponent()->SetIntensity(float(FMath::Lerp(.10,.85,FMath::Clamp((Up+.13)/.38,0.,1.))));
    LastSunUp = Up;
    LastLampPosition = FVector(1.e9);
    if (const auto Site = Object(Project,TEXT("site")))
    {
        Site->SetNumberField(TEXT("sunTime"),Minute);
        Site->SetStringField(TEXT("sunDate"),Date.ToString(TEXT("%Y-%m-%d")));
    }
}

void APNStudioPawn::PlaceLocalLights(const FVector& At)
{
    if (FVector::DistSquared(At,LastLampPosition) < FMath::Square(300.0)) return;
    LastLampPosition = At;
    const TArray<TSharedPtr<FJsonValue>>* Fields = nullptr;
    if (!Scene->TryGetArrayField(TEXT("fields"),Fields)) return;
    struct FLamp { FVector Position; double Distance; double Reach; double Intensity; };
    TArray<FLamp> Nearby;
    for (const auto& Item : *Fields)
    {
        const auto Lamp = Item->AsObject();
        if (!Lamp) continue;
        const FVector Position = Point(*Lamp,TEXT("position"));
        const double Distance = FVector::DistSquared(Position,At);
        if (Distance < FMath::Square(4400.0))
            Nearby.Add({Position,Distance,Lamp->GetNumberField(TEXT("reach")),Lamp->GetNumberField(TEXT("intensity"))});
    }
    Nearby.Sort([](const FLamp& A,const FLamp& B) { return A.Distance < B.Distance; });
    // Pool local luminaires and aim them at the floor to preserve the project's dark-sky intent.
    const int32 Count = FMath::Min(Nearby.Num(),20);
    while (LocalLights.Num() < Count)
    {
        auto* Light = NewObject<USpotLightComponent>(this);
        AddInstanceComponent(Light);
        Light->SetMobility(EComponentMobility::Movable);
        Light->OuterConeAngle = 57;
        Light->InnerConeAngle = 38;
        Light->SetIntensityUnits(ELightUnits::Lumens);
        Light->SetLightColor(FLinearColor(1,.81f,.60f));
        Light->SetCastShadows(LocalLights.Num() < 4);
        Light->RegisterComponent();
        Light->SetWorldRotation(FRotator(-90,0,0));
        LocalLights.Add(Light);
    }
    const double LampPower = FMath::Lerp(.60,1.0,FMath::Clamp((.12-LastSunUp)/.30,0.,1.));
    for (int32 I = 0; I < LocalLights.Num(); ++I)
    {
        auto* Light = LocalLights[I].Get();
        Light->SetVisibility(I < Count);
        if (I >= Count) continue;
        Light->SetWorldLocation(Nearby[I].Position);
        Light->SetAttenuationRadius(Nearby[I].Reach*158);
        Light->SetIntensity(Nearby[I].Intensity*LampPower*1750);
    }
}

bool APNStudioPawn::HasDLSS() const
{
    UClass* Library = FindObject<UClass>(nullptr,TEXT("/Script/DLSSBlueprint.DLSSLibrary"));
    if (!Library) return false;
    UFunction* Function = Library->FindFunctionByName(TEXT("IsDLSSSupported"));
    if (!Function) return false;
    struct { bool ReturnValue = false; } Result;
    Library->GetDefaultObject()->ProcessEvent(Function,&Result);
    return Result.ReturnValue;
}

void APNStudioPawn::SetDLSS(bool Enabled)
{
    if (!HasDLSS()) return;
    auto* Gate = IConsoleManager::Get().FindConsoleVariable(TEXT("r.NGX.DLSS.Enable"));
    auto* Scale = IConsoleManager::Get().FindConsoleVariable(TEXT("r.ScreenPercentage"));
    if (!Gate || !Scale) return;
    bUseDLSS = Enabled;
    Gate->Set(Enabled ? 1 : 0,ECVF_SetByGameSetting);
    Scale->Set(Enabled ? 66.667f : 100.f,ECVF_SetByGameSetting);
}

void APNStudioPawn::MoveBinding(const FString& Binding,const FTransform& Transform)
{
    const auto Moving = Object(Scene,TEXT("moving"));
    const TArray<TSharedPtr<FJsonValue>>* Meshes = nullptr;
    if (!Moving || !Moving->TryGetArrayField(*Binding,Meshes)) return;
    for (const auto& Name : *Meshes)
        if (const auto* Component = Sections.Find(Name->AsString()))
            (*Component)->SetWorldTransform(Transform);
}

void APNStudioPawn::TickModuleDoors()
{
    const TArray<TSharedPtr<FJsonValue>>* Doors = nullptr;
    if (!Scene->TryGetArrayField(TEXT("move"),Doors)) return;
    const FVector Feet = GetActorLocation()-FVector(0,0,84);
    for (const auto& Item : *Doors)
    {
        const auto Door = Item->AsObject();
        const FVector To = Feet-Point(*Door,TEXT("sill"));
        const FVector Along = Radial(Door->GetNumberField(TEXT("yaw")));
        const FVector Across(-Along.Y,Along.X,0);
        const bool bNear = FMath::Abs(To.Z) < 65 && FMath::Abs(FVector::DotProduct(To,Along)) < 195 &&
            FMath::Abs(FVector::DotProduct(To,Across)) < 108;
        const FVector Offset = Across*74.4*Door->GetNumberField(TEXT("side"))*(bNear ? 1 : 0);
        for (const auto& Name : Door->GetArrayField(TEXT("nodes")))
            if (const auto* Component = Sections.Find(Name->AsString()))
                (*Component)->SetWorldLocation(Offset);
    }
}

FString APNStudioPawn::ActionLabel() const
{
    if (CurrentView != TEXT("Explore") || !Scene || bSeasonBuild) return {};
    if (LiftFrom)
    {
        if (!LiftTo && LiftTime >= LiftCall+1.5)
            return RequestedFloor == Scene->GetIntegerField(TEXT("floors")) ? TEXT("Travel to public roof · E") :
                RequestedFloor == 0 ? TEXT("Travel to ground floor · E") : FString::Printf(TEXT("Travel to level %d · E"),RequestedFloor+1);
        return {};
    }
    if (SwingSeat >= 0) return bExitSwing ? TEXT("Cancel exit request · E") : TEXT("Exit at the next stop · E");
    if (const auto Swing = Object(Scene,TEXT("swing")); Swing && !SwingAnchor.IsNearlyZero() &&
        FVector::DistSquared(GetActorLocation()-FVector(0,0,84),SwingAnchor) < FMath::Square(255.))
        return bSwingActive ? TEXT("Swings in motion") : TEXT("Board tower swings · E");
    return NearLift ? TEXT("Enter lift · E") : FString();
}

void APNStudioPawn::CycleLiftFloor()
{
    if (!LiftFrom || LiftTo || LiftTime < LiftCall+1.5) return;
    TArray<int32> Floors;
    for (const auto& Item : Scene->GetArrayField(TEXT("lift")))
        if (const auto Stop = Item->AsObject(); Stop->GetIntegerField(TEXT("bank")) == LiftFrom->GetIntegerField(TEXT("bank")))
            Floors.AddUnique(Stop->GetIntegerField(TEXT("f")));
    Floors.Sort();
    if (!Floors.IsEmpty()) RequestedFloor = Floors[(Floors.Find(RequestedFloor)+1)%Floors.Num()];
}

void APNStudioPawn::EnterOrTravel()
{
    if (CurrentView != TEXT("Explore") || !Scene || bSeasonBuild) return;
    if (SwingSeat >= 0)
    {
        bExitSwing = !bExitSwing;
        return;
    }
    if (LiftFrom)
    {
        if (LiftTo || LiftTime < LiftCall+1.5) return;
        for (const auto& Item : Scene->GetArrayField(TEXT("lift")))
        {
            const auto Stop = Item->AsObject();
            if (Stop->GetIntegerField(TEXT("bank")) == LiftFrom->GetIntegerField(TEXT("bank")) &&
                Stop->GetIntegerField(TEXT("f")) == RequestedFloor)
            {
                LiftTo = Stop;
                break;
            }
        }
        return;
    }
    if (const auto Swing=Object(Scene,TEXT("swing")); Swing && !SwingAnchor.IsNearlyZero() &&
        FVector::DistSquared(GetActorLocation()-FVector(0,0,84),SwingAnchor) < FMath::Square(255.))
    {
        if (!bSwingActive)
        {
            const FVector Relative = SwingAnchor-Point(*Swing,TEXT("pivot"));
            const double Angle = FMath::Atan2(Relative.Y,Relative.X)-Swing->GetNumberField(TEXT("angle"))-SwingTurn;
            int32 Gondolas = 18;
            Swing->TryGetNumberField(TEXT("gondolas"),Gondolas);
            SwingSeat = (FMath::RoundToInt(Angle*Gondolas/(2*PI))%Gondolas+Gondolas)%Gondolas;
            SwingTime = FMath::Max(0.,Swing->GetNumberField(TEXT("boarding"))-4);
            bSwingActive = true;
            bExitSwing = false;
            GetCharacterMovement()->SetMovementMode(MOVE_None);
            SetActorEnableCollision(false);
            WalkYaw = WalkPitch = 0;
            Status = Text(TEXT("On tower swings"));
        }
        return;
    }
    if (!NearLift) return;
    LiftFrom = NearLift;
    LiftStart = GetActorLocation();
    LiftTime = 0;
    LiftInitial = CabHeights.FindRef(LiftFrom->GetIntegerField(TEXT("bank")));
    if (!CabHeights.Contains(LiftFrom->GetIntegerField(TEXT("bank")))) LiftInitial = LiftFrom->GetNumberField(TEXT("base"))*100;
    LiftCall = FMath::Abs(LiftInitial-Point(*LiftFrom,TEXT("seat")).Z)/320;
    RequestedFloor = Scene->GetIntegerField(TEXT("floors"));
    GetCharacterMovement()->SetMovementMode(MOVE_None);
    SetActorEnableCollision(false);
    Status = Text(TEXT("Calling the lift"));
}

void APNStudioPawn::MoveCab(double Z)
{
    const int32 Bank = LiftFrom->GetIntegerField(TEXT("bank"));
    CabHeights.Add(Bank,Z);
    const FVector Vertical(0,0,Z-LiftFrom->GetNumberField(TEXT("base"))*100);
    MoveBinding(FString::Printf(TEXT("Assembly_Core_Lift_Cab/%d"),Bank),FTransform(Vertical));
    for (const int32 Side : {-1,1})
        MoveBinding(FString::Printf(TEXT("Assembly_Core_Lift_Cab_Door/%d/%d"),Bank,Side),FTransform(Vertical));
}

void APNStudioPawn::OpenLift(const TSharedPtr<FJsonObject>& Stop,double Width)
{
    const int32 Bank = Stop->GetIntegerField(TEXT("bank"));
    const FVector Axis = Radial(Stop->GetNumberField(TEXT("yaw"))-PI/2);
    for (const int32 Side : {-1,1})
    {
        const FVector Shift = Axis*(Width*Stop->GetNumberField(TEXT("open"))*100*Side);
        MoveBinding(FString::Printf(TEXT("Assembly_Core_Lift_Leaf/%s/%d"),*Stop->GetStringField(TEXT("name")),Side),FTransform(Shift));
        MoveBinding(FString::Printf(TEXT("Assembly_Core_Lift_Cab_Door/%d/%d"),Bank,Side),
            FTransform(Shift+FVector(0,0,CabHeights.FindRef(Bank)-Stop->GetNumberField(TEXT("base"))*100)));
    }
}

void APNStudioPawn::TickLift(float Delta)
{
    LiftTime += Delta;
    const double T = LiftTime - LiftCall;
    const FVector Offset(0,0,84);
    const FVector Start = Point(*LiftFrom,TEXT("seat"));
    if (T < 0)
    {
        MoveCab(FMath::Lerp(LiftInitial,Start.Z,Smooth(LiftTime/LiftCall)));
        return;
    }
    const auto Door = [](double Time) { return FMath::Min(Smooth(Time/.37),1-Smooth((Time-1.13)/.37)); };
    if (T < 1.5)
    {
        MoveCab(Start.Z);
        OpenLift(LiftFrom,Door(T));
        SetActorLocation(FMath::Lerp(LiftStart,Start+Offset,Smooth((T-.37)/.76)));
        return;
    }
    if (!LiftTo)
    {
        MoveCab(Start.Z);
        OpenLift(LiftFrom,0);
        SetActorLocation(Start+Offset);
        WalkYaw = FMath::RadiansToDegrees(LiftFrom->GetNumberField(TEXT("yaw")));
        LiftTime = LiftCall+1.5;
        Status = Text(TEXT("Choose a floor inside the lift"));
        return;
    }
    const FVector End = Point(*LiftTo,TEXT("seat"));
    const double Ride = FMath::Max(.90,FMath::Abs(End.Z-Start.Z)/315);
    const double U = T-1.5-Ride;
    if (U < 0)
    {
        const FVector Inside = FMath::Lerp(Start,End,Smooth((T-1.5)/Ride));
        MoveCab(Inside.Z);
        SetActorLocation(Inside+Offset);
        return;
    }
    MoveCab(End.Z);
    OpenLift(LiftTo,Door(U));
    SetActorLocation(FMath::Lerp(End,Point(*LiftTo,TEXT("landing")),Smooth((U-.37)/.76))+Offset);
    if (U >= 1.5)
    {
        const FString Destination = LiftTo->GetStringField(TEXT("label"));
        WalkYaw = FMath::RadiansToDegrees(LiftTo->GetNumberField(TEXT("yaw")));
        LiftFrom.Reset();
        LiftTo.Reset();
        SetActorEnableCollision(true);
        GetCharacterMovement()->SetMovementMode(MOVE_Walking);
        Status = Text(TEXT("Arrived at ") + Destination);
    }
}

void APNStudioPawn::TickSwing(float Delta, bool bRefresh)
{
    if (!bSwingActive && !bRefresh) return;
    const auto Ride = Object(Scene,TEXT("swing"));
    if (!Ride) return;
    const auto& Frames = Ride->GetArrayField(TEXT("frames"));
    if (Frames.Num() < 2) return;
    const double Duration = Ride->GetNumberField(TEXT("duration"));
    SwingTime = FMath::Min(SwingTime+Delta,Duration);
    const double FrameAt = FMath::Clamp(SwingTime/Ride->GetNumberField(TEXT("interval")),0.,double(Frames.Num()-1));
    const int32 Low = FMath::FloorToInt(FrameAt);
    const auto& Rest = Frames[0]->AsArray();
    const auto& From = Frames[Low]->AsArray();
    const auto& Next = Frames[FMath::Min(Low+1,Frames.Num()-1)]->AsArray();
    const auto Pose = [&](int32 I) { return FMath::Lerp(From[I]->AsNumber(),Next[I]->AsNumber(),FrameAt-Low); };
    const FVector Pivot = Point(*Ride,TEXT("pivot"));
    const double Turn = SwingTurn+Pose(3);
    const double Attach = Ride->GetNumberField(TEXT("attach"));
    double Direction = 1;
    Ride->TryGetNumberField(TEXT("direction"),Direction);
    const auto Suspension = Object(Ride,TEXT("suspension"));
    const auto Rider = Object(Ride,TEXT("rider"));
    int32 Gondolas = 18;
    Ride->TryGetNumberField(TEXT("gondolas"),Gondolas);
    const double CrownDrop = Suspension ? Suspension->GetNumberField(TEXT("crownDrop")) : .074;
    const double SeatAnchor = Suspension ? Suspension->GetNumberField(TEXT("seatAnchor")) : .31;
    const auto* Eyes = Suspension ? &Suspension->GetArrayField(TEXT("eyes")) : nullptr;
    const FQuat Spin(FVector::UpVector,Turn);
    const FVector SpinOffset = Pivot-Spin.RotateVector(Pivot);
    MoveBinding(TEXT("Desktop_Swing_Crown/crown"),FTransform(Spin,SpinOffset+FVector(0,0,(Pose(0)-Rest[0]->AsNumber())*100)));

    const double BankAngle = FMath::Atan2(Pose(1)-Attach,Pose(0)-Pose(2)-CrownDrop-SeatAnchor);
    for (int32 I = 0; I < Gondolas; ++I)
    {
        const double Azimuth = Ride->GetNumberField(TEXT("angle"))+I*2*PI/Gondolas;
        const double Heading = Azimuth+Turn;
        const FVector R = Radial(Heading);
        const FQuat Bank(Radial(Heading-PI/2),BankAngle);
        const FVector OldSeat = Pivot+Radial(Azimuth)*(Rest[1]->AsNumber()*100)+
            FVector::UpVector*((Rest[2]->AsNumber()+SeatAnchor)*100);
        const FVector Seat = Pivot+R*(Pose(1)*100)+FVector::UpVector*((Pose(2)+SeatAnchor)*100);
        const FQuat SeatRotation = Bank*Spin;
        const FTransform SeatFrame(SeatRotation,Seat-SeatRotation.RotateVector(OldSeat));
        MoveBinding(FString::Printf(TEXT("Desktop_Swing_Seat/%d"),I),SeatFrame);
        for (int32 LinkIndex = 0; LinkIndex < (Eyes ? Eyes->Num() : 2); ++LinkIndex)
        {
            const double Side = (Eyes ? (*Eyes)[LinkIndex]->AsArray()[0]->AsNumber() : (LinkIndex ? .22 : -.22))*100;
            const double Along = Eyes ? (*Eyes)[LinkIndex]->AsArray()[1]->AsNumber()*100 : 0;
            const FVector Offset = Radial(Azimuth+Direction*PI/2)*Along;
            const FVector Before = Pivot+Radial(Azimuth)*(Attach*100+Side)+Offset+
                FVector(0,0,(Rest[0]->AsNumber()-CrownDrop)*100);
            const FVector Eye = Spin.RotateVector(Before)+SpinOffset+FVector::UpVector*((Pose(0)-Rest[0]->AsNumber())*100);
            const FVector Lower = OldSeat+Radial(Azimuth)*Side+Offset;
            const FVector Chain = SeatFrame.TransformPosition(Lower)-Eye;
            const double Length = FVector::Dist(Before,Lower);
            const FQuat Tilt = FQuat::FindBetweenNormals(-FVector::UpVector,Chain.GetSafeNormal());
            FTransform Link(Tilt*Spin,FVector::ZeroVector,FVector(1,1,Chain.Size()/FMath::Max(.01,Length)));
            Link.SetTranslation(Eye-Link.TransformPosition(Before));
            const FString Key = Eyes ? FString::FromInt(LinkIndex) : (LinkIndex ? TEXT("0.22") : TEXT("-0.22"));
            MoveBinding(FString::Printf(TEXT("Desktop_Swing_Chain/%d/%s"),I,*Key),Link);
        }
        if (I == SwingSeat)
        {
            const double Across = Rider ? -Direction*FMath::Abs(Rider->GetNumberField(TEXT("across"))) : 0;
            const double Along = Rider ? Rider->GetNumberField(TEXT("along")) : 0;
            const double Height = Rider ? Rider->GetNumberField(TEXT("height")) : 1.18;
            SwingYaw = Heading+Direction*PI/2;
            SwingEye = Seat+Bank.RotateVector(R*(Across*100)+FVector::UpVector*((Height-SeatAnchor)*100))+
                Radial(SwingYaw)*(Along*100);
        }
    }
    if (SwingSeat >= 0 && (SwingTime >= Duration || bExitSwing && SwingTime >= Duration-Ride->GetNumberField(TEXT("unload"))))
    {
        SwingSeat = -1;
        SetActorLocation(SwingAnchor+FVector(0,0,92));
        SetActorEnableCollision(true);
        GetCharacterMovement()->SetMovementMode(MOVE_Walking);
        WalkYaw = (Pivot-SwingAnchor).Rotation().Yaw;
        Status = Text(TEXT("Returned to the roof"));
    }
    if (SwingTime >= Duration)
    {
        SwingTime = 0;
        SwingTurn = FMath::Fmod(Turn,2*PI);
        bSwingActive = false;
    }
}
