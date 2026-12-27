#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "GameFramework/GameModeBase.h"
#include "GameFramework/HUD.h"
#include "StoryTake.h"
#include "StoryStage.generated.h"

class UCameraComponent;
class UStaticMesh;
class UStaticMeshComponent;
class UMaterialInterface;
class APlayerController;

DECLARE_DYNAMIC_MULTICAST_DELEGATE_SixParams(FStoryDecision, bool, Interactive, bool, Skipped,
    FString, Branch, FString, Action, FString, Value, FString, Later);

UCLASS()
class AGameBrainStoryMode : public AGameModeBase
{
    GENERATED_BODY()
public:
    AGameBrainStoryMode();
};

UCLASS()
class AGameBrainStoryHUD : public AHUD
{
    GENERATED_BODY()
public:
    virtual void DrawHUD() override;
    virtual void NotifyHitBoxClick(FName BoxName) override;
};

UCLASS()
class AGameBrainStoryStage : public AActor
{
    GENERATED_BODY()
public:
    AGameBrainStoryStage();
    virtual void BeginPlay() override;
    virtual void Tick(float DeltaSeconds) override;

    UPROPERTY(BlueprintAssignable, Category="Story")
    FStoryDecision Decided;

    UFUNCTION(BlueprintCallable, Category="Story")
    bool PrepareStage(UStaticMesh* Ferry, UStaticMesh* School, UStaticMesh* Cylinder, UMaterialInterface* Brass,
        float Yaw, FVector Axes);

    UFUNCTION(BlueprintCallable, Category="Story")
    bool PreviewOpening();

private:
    friend class AGameBrainStoryHUD;

    UPROPERTY(VisibleAnywhere, Category="Story")
    TObjectPtr<UCameraComponent> View;

    UPROPERTY(VisibleAnywhere, Category="Story")
    TArray<TObjectPtr<UStaticMeshComponent>> Vessels;

    UPROPERTY()
    FVector MeshScale = FVector::OneVector;

    UPROPERTY()
    float MeshYaw = 0;

    GameBrainStory::Take Script;
    GameBrainStory::Clock Player;
    TWeakObjectPtr<APlayerController> OwnerPC;
    double Remainder = 0;
    FVector Walker = FVector::ZeroVector;
    FRotator Gaze = FRotator::ZeroRotator;
    bool bReady = false, bSent = false;

    void DrawVessel(int32 First, const GameBrainStory::BoatPose& Pose);
    void Start(bool Play);
    void Action(FName Button);
    void ShowFrame();
    void ReturnToMark();
    void Walk(APlayerController& PC, float Delta);
    void Move(FVector Delta);
};
