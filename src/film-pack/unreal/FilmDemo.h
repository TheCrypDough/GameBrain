#pragma once

#include "CoreMinimal.h"
#include "GameBrainCinema.h"
#include "GameFramework/GameModeBase.h"
#include "GameFramework/HUD.h"
#include "FilmDemo.generated.h"

UCLASS()
class AFilmDemoMode : public AGameModeBase
{
    GENERATED_BODY()
public:
    AFilmDemoMode();
};

UCLASS()
class AFilmDemoHUD : public AHUD
{
    GENERATED_BODY()
public:
    AFilmDemoHUD();
    virtual void BeginPlay() override;
    virtual void DrawHUD() override;
    virtual void Tick(float DeltaSeconds) override;
    virtual void NotifyHitBoxClick(FName BoxName) override;
private:
    UPROPERTY() TObjectPtr<UGameBrainCinema> Cinema;
    UFUNCTION() void Returned(FString EventName, EGBFilmExit Result);
    UFUNCTION() void ChoiceReturned(FString Choice, FString EventName, EGBFilmExit Result);
    FString Path;
    FString Report;
    int32 Steps = 0;
    bool bCanStep = false;
    bool bWasTouching = false;
};
