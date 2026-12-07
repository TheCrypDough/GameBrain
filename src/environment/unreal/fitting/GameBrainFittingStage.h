#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "GameFramework/GameModeBase.h"
#include "GameFramework/HUD.h"
#include "ProceduralMeshComponent.h"
#include "FittingModel.h"
#include "GameBrainFittingStage.generated.h"

class UCameraComponent;
class UStaticMesh;

USTRUCT()
struct FGameBrainFittingSurface
{
    GENERATED_BODY()
    UPROPERTY() TArray<int32> Bindings;
    UPROPERTY() TArray<int32> Triangles;
    UPROPERTY() TArray<FVector2D> UV0;
    UPROPERTY() TArray<FVector2D> UV1;
    UPROPERTY() TArray<FVector2D> UV2;
    UPROPERTY() TArray<FVector2D> UV3;
    UPROPERTY() TArray<FLinearColor> Colors;
    UPROPERTY() TArray<FVector> Tangent;
    UPROPERTY() TArray<bool> FlipTangent;
    UPROPERTY() TObjectPtr<UMaterialInterface> Material;
};

UCLASS()
class AGameBrainFittingHUD : public AHUD
{
    GENERATED_BODY()
public:
    virtual void DrawHUD() override;
};

UCLASS()
class AGameBrainFittingMode : public AGameModeBase
{
    GENERATED_BODY()
public:
    AGameBrainFittingMode();
};

UCLASS()
class AGameBrainFittingStage : public AActor
{
    GENERATED_BODY()
public:
    AGameBrainFittingStage();
    virtual void BeginPlay() override;
    virtual void Tick(float DeltaSeconds) override;

    UFUNCTION(BlueprintCallable, Category="GameBrain|Cloth")
    bool PrepareGarment(UStaticMesh* Surface, UStaticMesh* AxisProbe);

    UFUNCTION(BlueprintCallable, Category="GameBrain|Cloth")
    bool HasPreparedGarment() const;

    UFUNCTION(BlueprintCallable, Category="GameBrain|Cloth")
    bool HasPreparedMount() const;

    UFUNCTION(BlueprintCallable, Category="GameBrain|Cloth")
    void AdvanceFitting(float Seconds, FVector WindMetersPerSecond, FVector GravityMetersPerSecondSquared, float RainMillimetersPerHour);

    UFUNCTION(BlueprintCallable, Category="GameBrain|Cloth")
    void ResetFitting();

    bool IsMounted() const { return bReady && Solver.data.mount.enabled; }
    double WearHeight() const { return Solver.data.mount.centreHeight; }
    double Wetness() const { return Solver.wetness; }
    void PlaceOnVessel(const FTransform& Vessel);

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="GameBrain|Cloth")
    bool bPreviewControls = true;

    UPROPERTY(EditAnywhere, Category="GameBrain|Cloth")
    FString SourceCredit;

    FString Status;
    bool bShowCredits = false;

private:
    UPROPERTY(VisibleAnywhere) TObjectPtr<UProceduralMeshComponent> Cloth;
    UPROPERTY(VisibleAnywhere) TObjectPtr<UProceduralMeshComponent> Proxy;
    UPROPERTY(VisibleAnywhere) TObjectPtr<UCameraComponent> View;
    UPROPERTY() TArray<FGameBrainFittingSurface> Sections;
    UPROPERTY() FString PreparedModelFingerprint;

    GameBrainFitting::Solver Solver;
    std::vector<GameBrainFitting::Vector> ClothNormals, BodyNormals;
    FVector Centre = FVector::ZeroVector;
    double Radius = 10;
    float Wind = 0, Rain = 0, Orbit = 32;
    bool bReady = false, bShowBody = true, bViewAssigned = false;

    void Paint(bool bCreate);
    void FrameView();
};
