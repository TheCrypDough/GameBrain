#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "GameFramework/GameModeBase.h"
#include "GameFramework/HUD.h"
#include "GameFramework/Pawn.h"
#include "ProceduralMeshComponent.h"
#include "EnvironmentModel.h"
#include "FlightRules.h"
#include "RescueRules.h"
#include "Traffic.h"
#include "FittingModel.h"
#include "GameBrainStage.generated.h"

class UCameraComponent;
class UDirectionalLightComponent;
class UExponentialHeightFogComponent;
class UInstancedStaticMeshComponent;
class UMaterialInterface;
class UProceduralMeshComponent;
class USoundAttenuation;
class USoundBase;
class UStaticMesh;
class UStaticMeshComponent;
class APlayerController;
class AGameBrainStage;
class AGameBrainFittingStage;

UCLASS()
class AGameBrainExplorer : public APawn
{
    GENERATED_BODY()
public:
    AGameBrainExplorer();

    UPROPERTY(VisibleAnywhere)
    TObjectPtr<UCameraComponent> View;
};

UCLASS()
class AGameBrainEnvironmentHUD : public AHUD
{
    GENERATED_BODY()
public:
    virtual void DrawHUD() override;
    bool DrawFlight(const AGameBrainStage& Stage);
    bool DrawRescue(const AGameBrainStage& Stage);
};

UCLASS()
class AGameBrainEnvironmentMode : public AGameModeBase
{
    GENERATED_BODY()
public:
    AGameBrainEnvironmentMode();
};

UCLASS()
class AGameBrainStage : public AActor
{
    GENERATED_BODY()
public:
    AGameBrainStage();
    virtual void BeginPlay() override;
    virtual void EndPlay(const EEndPlayReason::Type EndPlayReason) override;
    virtual void Tick(float DeltaSeconds) override;

    UFUNCTION(CallInEditor, BlueprintCallable, Category="GameBrain")
    void SetPlantAssets(UStaticMesh* Trunk, UStaticMesh* Crown, UMaterialInterface* Wood, UMaterialInterface* Leaves);

    UFUNCTION(CallInEditor, BlueprintCallable, Category="GameBrain")
    void AddPlant(int32 Kind, double East, double North, double HeightAtGround, double Height, double Yaw);

    UFUNCTION(CallInEditor, BlueprintCallable, Category="GameBrain")
    void SetTrafficAssets(UStaticMesh* Taxi, UStaticMesh* Van, UStaticMesh* Coupe, double ImportedYaw, FVector ImportedScale);

    UFUNCTION(CallInEditor, BlueprintCallable, Category="GameBrain")
    void SetFittedOperator(AGameBrainFittingStage* Operator, UStaticMesh* Hull, UMaterialInterface* Material);

    UFUNCTION(BlueprintCallable, Category="GameBrain")
    bool HasFittedOperator() const;

    UPROPERTY(EditAnywhere, Category="GameBrain")
    TObjectPtr<UMaterialInterface> WaterMaterial;

    UPROPERTY(EditAnywhere, Category="GameBrain")
    TObjectPtr<UMaterialInterface> RainMaterial;

    UPROPERTY(EditAnywhere, Category="GameBrain")
    TObjectPtr<UMaterialInterface> FlightMaterial;

    UPROPERTY(EditAnywhere, Category="GameBrain")
    TObjectPtr<USoundBase> ThunderAudio;

    UPROPERTY(EditAnywhere, Category="GameBrain")
    FString SourceCredit;

    UPROPERTY(EditAnywhere, Category="GameBrain")
    TObjectPtr<AGameBrainFittingStage> FittedOperator;

    FString Conditions, FittingStatus;
    bool bFlying = false;

private:
    friend class AGameBrainEnvironmentHUD;
    UPROPERTY(VisibleAnywhere)
    TObjectPtr<UProceduralMeshComponent> Aircraft;
    UPROPERTY(VisibleAnywhere)
    TObjectPtr<UProceduralMeshComponent> Beacon;
    GameBrainFlight::Course Course;
    GameBrainFlight::Run Trial;
    GameBrainRescue::Run Rescue;
    bool bBowView = false;
    void BuildRescue();
    void ResetRescue();
    void UpdateRescue(AGameBrainExplorer& Explorer, APlayerController& Controller, double Step);
    void PlaceOperator(const GameBrainWeather::State& Weather, double Step);
    std::vector<GameBrainWeather::Frame> OtherFrames;
    FString CourseTitle;
    double Best[2] = {};
    bool bTrial = false, bTrialMenu = true, bAlternate = false, bFlightInput = false;
    void BuildFlight();
    void ResetFlight();
    void PauseFlight();
    bool StageFocused(APlayerController& Controller);
    void UpdateStageWeather(const GameBrainWeather::State& Weather, const FVector& Eye);
    bool UpdateFlight(AGameBrainExplorer& Explorer, APlayerController& Controller, double Step, bool& Reset);
    double FlightAltitude(GameBrainWeather::Vector Point) const;

    UPROPERTY(VisibleAnywhere)
    TObjectPtr<UProceduralMeshComponent> WaterMesh;

    UPROPERTY(VisibleAnywhere)
    TObjectPtr<UProceduralMeshComponent> RainMesh;

    UPROPERTY(VisibleAnywhere)
    TObjectPtr<UStaticMeshComponent> Buoy;

    UPROPERTY(VisibleAnywhere)
    TObjectPtr<UInstancedStaticMeshComponent> Trunks;

    UPROPERTY(VisibleAnywhere)
    TObjectPtr<UInstancedStaticMeshComponent> Crowns;

    UPROPERTY(VisibleAnywhere)
    TArray<TObjectPtr<UInstancedStaticMeshComponent>> TrafficBatches;
    UPROPERTY()
    FVector TrafficScale = FVector::OneVector;
    UPROPERTY()
    double TrafficYaw = 0;
    int32 CarsPerRoute = 0;
    std::vector<GameBrainTraffic::Route> Routes;
    void UpdateTraffic(double Elapsed);

    UPROPERTY(VisibleAnywhere)
    TObjectPtr<UDirectionalLightComponent> Sun;

    UPROPERTY(VisibleAnywhere)
    TObjectPtr<UExponentialHeightFogComponent> Fog;

    UPROPERTY(Transient)
    TObjectPtr<USoundAttenuation> ThunderAttenuation;

    GameBrainWeather::Profile Profile;
    GameBrainWeather::Coast Coast;
    GameBrainWeather::Region Basin;
    GameBrainWeather::Vector WaterFocus{}, WakeVelocity{};
    std::array<GameBrainWeather::Wave, 3> Waves{};
    std::vector<std::array<double, 7>> WaterBed;
    GameBrainWeather::Strike Strike;
    TArray<FVector> Surface, SurfaceNormals, Drops;
    TArray<FVector2D> NoUVs, WaterUVs;
    TArray<FColor> SurfaceColors, DropColors;
    TArray<FProcMeshTangent> NoTangents;
    TArray<FTransform> CrownRest;
    TArray<int32> Bent;
    TMap<FIntPoint, TArray<int32>> PlantCells;
    int32 Rows = 0, Columns = 0;
    double Width = 0, Length = 0, Highest = 0, Seconds = 0, NextSurface = 0, Heading = 0;
    double West = 0, East = 0, South = 0, North = 0;
    double OriginEast = 0, OriginNorth = 0;
    FVector VesselPosition = FVector::ZeroVector;
    FRotator VesselRotation = FRotator::ZeroRotator;
    GameBrainFitting::MountMotion WearMotion;
    bool bExpectsFitting = false, bInspectFitting = false;
    struct ThunderArrival
    {
        FVector Position;
        double At, Strength;
    };
    TArray<ThunderArrival> ThunderQueue;
    int64 StrikeSlot = -1;
    bool LoadTimeline();
    void CreateWater();
    void CreateRain();
    void MoveExplorer(AGameBrainExplorer& Explorer, APlayerController& Controller, const GameBrainWeather::State& Weather, double Step, bool Reset);
    void PoseVessel(FVector WaterPosition, const GameBrainWeather::State& Weather, double Step);
    double WaterAt(const GameBrainWeather::State& Weather, FVector Point) const;
    bool CanNavigate(const FVector& Point) const;
    void UpdateWater(const GameBrainWeather::State& Weather);
    void UpdateRain(const GameBrainWeather::State& Weather, const FVector& Eye);
    void UpdatePlants(const GameBrainWeather::State& Weather, const FVector& Eye);
    void UpdateStorm(const GameBrainWeather::State& Weather, const FVector& Eye);
};
