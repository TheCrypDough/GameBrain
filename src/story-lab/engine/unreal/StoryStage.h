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

USTRUCT()
struct FGameBrainStoryRoom
{
    GENERATED_BODY()

    UPROPERTY(EditAnywhere, Category="Story")
    TArray<TObjectPtr<AActor>> Members;

    UPROPERTY(EditAnywhere, Category="Story")
    FRotator SunAngle = FRotator::ZeroRotator;

    UPROPERTY(EditAnywhere, Category="Story")
    FLinearColor SunColor = FLinearColor::White;

    UPROPERTY(EditAnywhere, Category="Story")
    float Intensity = 0;
};

USTRUCT(BlueprintType)
struct FGameBrainChoice
{
    GENERATED_BODY()

    UPROPERTY(BlueprintReadOnly, Category="Story")
    int32 Room = 0;

    UPROPERTY(BlueprintReadOnly, Category="Story")
    int32 Destination = -1;

    UPROPERTY(BlueprintReadOnly, Category="Story")
    bool bSkipped = false;

    UPROPERTY(BlueprintReadOnly, Category="Story")
    FString Branch;

    UPROPERTY(BlueprintReadOnly, Category="Story")
    FString Action;

    UPROPERTY(BlueprintReadOnly, Category="Story")
    FString Value;

    UPROPERTY(BlueprintReadOnly, Category="Story")
    FString Later;
};

DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FGameBrainPlay, const TArray<FGameBrainChoice>&, Choices);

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

    UPROPERTY(BlueprintAssignable, Category="Story")
    FGameBrainPlay Completed;

    UFUNCTION(BlueprintCallable, Category="Story")
    bool AddStoryRoom(int32 Index, const TArray<AActor*>& Members, FRotator SunAngle, FLinearColor SunColor, float Intensity);

    UFUNCTION(BlueprintCallable, Category="Story")
    bool PrepareStage(UStaticMesh* Ferry, UStaticMesh* School, UStaticMesh* Cylinder, UMaterialInterface* Brass,
        float Yaw, FVector Axes, AActor* Sun);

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

    UPROPERTY(EditInstanceOnly, Category="Story")
    TArray<FGameBrainStoryRoom> Rooms;

    UPROPERTY()
    TObjectPtr<AActor> KeyLight;

    TArray<GameBrainStory::Take> Scripts;
    GameBrainStory::Session Story;
    TWeakObjectPtr<APlayerController> OwnerPC;
    double Remainder = 0;
    FVector Walker = FVector::ZeroVector;
    FRotator Gaze = FRotator::ZeroRotator;
    bool bReady = false, bSaved = false;
    int32 VisibleRoom = -1, Sent = 0;

    void ShowRoom();
    void SendChoices();
    void DrawVessel(int32 First, const GameBrainStory::BoatPose& Pose);
    void Start(bool Play);
    void Action(FName Button);
    void ShowFrame();
    void ReturnToMark();
    void Walk(APlayerController& PC, float Delta);
    void Move(FVector Delta);
};
