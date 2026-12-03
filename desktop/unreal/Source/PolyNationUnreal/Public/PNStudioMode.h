#pragma once
#include "CoreMinimal.h"
#include "GameFramework/Character.h"
#include "GameFramework/GameModeBase.h"
#include "Async/Future.h"
#include "HAL/PlatformProcess.h"
#include "PNStudioMode.generated.h"

class ADirectionalLight;
class ASkyLight;
class UCameraComponent;
class UMaterialInstanceDynamic;
class UProceduralMeshComponent;
class USpotLightComponent;
class SWebBrowser;
class SWidget;
struct FJsonObject;
struct FPNScene;

UCLASS()
class APNStudioMode : public AGameModeBase
{
    GENERATED_BODY()
public:
    APNStudioMode();
    virtual AActor* ChoosePlayerStart_Implementation(AController* Player) override;
};

UCLASS()
class APNStudioPawn : public ACharacter
{
    GENERATED_BODY()
public:
    APNStudioPawn();
    virtual void BeginPlay() override;
    virtual void EndPlay(const EEndPlayReason::Type Reason) override;
    virtual void Tick(float Delta) override;
private:
    void CreateWorkspace();
    bool CheckForUpdate();
    void SetView(const FString& NewView);
    void OpenProject();
    void SaveProject();
    void StartBake(const FString& Path, bool bKeepView = false);
    void InstallBatch();
    void FinishScene();
    void UpdateLighting();
    void PlaceLocalLights(const FVector& At);
    void SetSeason(const FString& Season);
    void EnterOrTravel();
    void CycleLiftFloor();
    void TickLift(float Delta);
    void MoveCab(double Z);
    void OpenLift(const TSharedPtr<FJsonObject>& Stop, double Width);
    void MoveBinding(const FString& Binding, const FTransform& Transform);
    void TickModuleDoors();
    void TickSwing(float Delta, bool bRefresh = false);
    FString ActionLabel() const;
    void UpdateExploreInput(float Delta);
    FString FindBaker() const;
    void SetDLSS(bool Enabled);
    bool HasDLSS() const;
    FString SelectedSeason() const;

    UPROPERTY() TObjectPtr<UCameraComponent> Camera;
    UPROPERTY() TObjectPtr<ADirectionalLight> Sun;
    UPROPERTY() TObjectPtr<ASkyLight> Sky;
    UPROPERTY() TObjectPtr<AActor> SceneActor;
    UPROPERTY() TObjectPtr<AActor> BuildingActor;
    UPROPERTY() TMap<FString,TObjectPtr<UProceduralMeshComponent>> Sections;
    UPROPERTY() TMap<int32,TObjectPtr<UMaterialInstanceDynamic>> Materials;
    UPROPERTY() TArray<TObjectPtr<USpotLightComponent>> LocalLights;
    TMap<FString,UProceduralMeshComponent*> BuildingSections;
    TSharedPtr<SWidget> Workspace;
    TSharedPtr<SWebBrowser> Browser;
    TSharedPtr<FPNScene> Building;
    TSharedPtr<FJsonObject> Scene;
    TSharedPtr<FJsonObject> Project;
    TSharedPtr<FJsonObject> NearLift;
    TSharedPtr<FJsonObject> LiftFrom;
    TSharedPtr<FJsonObject> LiftTo;
    TMap<int32,double> CabHeights;
    TFuture<TSharedPtr<FPNScene>> PendingScene;
    FProcHandle HostProcess;
    FProcHandle BakerProcess;
    FString Baker;
    FString Session;
    FString BrowserURL;
    FString Cache;
    FString SourceFile;
    FString CurrentView = TEXT("Project tools");
    FText Status = FText::FromString(TEXT("Open a Poly Nation project"));
    FVector Entry = FVector::ZeroVector;
    FVector Focus = FVector::ZeroVector;
    FVector LiftStart = FVector::ZeroVector;
    double OrbitDistance = 9000;
    double OrbitHeading = 35;
    double OrbitPitch = 38;
    double WalkYaw = 0;
    double WalkPitch = 0;
    double Minute = 720;
    double LastSunUp = 1;
    FVector LastLampPosition = FVector(1.e9);
    FDateTime Date = FDateTime(2026,7,21);
    double LiftTime = 0;
    double LiftCall = 0;
    double LiftInitial = 0;
    int32 RequestedFloor = 0;
    int32 BuildAt = 0;
    bool bPointerCaptured = false;
    bool bPreserveView = false;
    bool bWaitingBake = false;
    bool bSeasonBuild = false;
    bool bUseDLSS = false;
    int32 SwingSeat = -1;
    double SwingTime = 0;
    double SwingTurn = 0;
    bool bSwingActive = false;
    bool bExitSwing = false;
    FVector SwingEye = FVector::ZeroVector;
    double SwingYaw = 0;
    FVector SwingAnchor = FVector::ZeroVector;
};
