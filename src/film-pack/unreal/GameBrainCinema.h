#pragma once

#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "FilmSession.h"
#include "GameBrainCinema.generated.h"

class AHUD;
class UAudioComponent;
class UMediaPlayer;
class UMediaSoundComponent;
class UMediaTexture;

USTRUCT()
struct FGBFilmLine
{
    GENERATED_BODY()
    UPROPERTY() int32 StartMs = 0;
    UPROPERTY() int32 EndMs = 0;
    UPROPERTY() FString Text;
};

USTRUCT()
struct FGBFilmHint
{
    GENERATED_BODY()
    UPROPERTY() FString Kind;
    UPROPERTY() FString Label;
    UPROPERTY() FString Anchor;
    UPROPERTY() int32 Tone = 0;
};

USTRUCT()
struct FGBFilmEvent
{
    GENERATED_BODY()
    UPROPERTY() FString Name;
    UPROPERTY() int32 Clip = 0;
    UPROPERTY() FString Language;
    UPROPERTY() TArray<FGBFilmLine> Lines;
    UPROPERTY() FGBFilmHint Cue;
};

USTRUCT()
struct FGBFilmPoint
{
    GENERATED_BODY()
    UPROPERTY() float X = -1;
    UPROPERTY() float Y = -1;
};

USTRUCT()
struct FGBFilmWords
{
    GENERATED_BODY()
    UPROPERTY() FString Prompt;
    UPROPERTY() FString Action;
    UPROPERTY() FString Found;
    UPROPERTY() FString Missed;
};

USTRUCT()
struct FGBFilmInk
{
    GENERATED_BODY()
    UPROPERTY() int32 X = -1;
    UPROPERTY() int32 Y = -1;
    UPROPERTY() int32 W = 0;
    UPROPERTY() int32 H = 0;
    UPROPERTY() FString Bits;
    TArray<uint8> Pixels;
};

USTRUCT()
struct FGBFilmChoice
{
    GENERATED_BODY()
    UPROPERTY() int32 Width = 0;
    UPROPERTY() int32 Height = 0;
    UPROPERTY() int32 Fps = 0;
    UPROPERTY() FGBFilmWords Copy;
    UPROPERTY() TArray<FGBFilmPoint> Points;
    UPROPERTY() TArray<FGBFilmInk> Ink;
};

USTRUCT()
struct FGBFilmCatalog
{
    GENERATED_BODY()
    UPROPERTY() int32 Version = 0;
    UPROPERTY() TArray<FGBFilmEvent> Events;
    UPROPERTY() FGBFilmChoice Choice;
};

UENUM(BlueprintType)
enum class EGBFilmStart : uint8 { Accepted, Busy, Unbound, Unavailable };

UENUM(BlueprintType)
enum class EGBFilmExit : uint8 { Ended, Skipped, Error, Cancelled };

DECLARE_DYNAMIC_MULTICAST_DELEGATE_ThreeParams(FGBChoiceReturn, FString, Choice, FString, EventName, EGBFilmExit, Result);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_TwoParams(FGBFilmReturn, FString, EventName, EGBFilmExit, Result);

UCLASS(ClassGroup=(Media), meta=(BlueprintSpawnableComponent))
class GAMEBRAINFILM_API UGameBrainCinema : public UActorComponent
{
    GENERATED_BODY()
public:
    UGameBrainCinema();

    UPROPERTY(BlueprintAssignable, Category="GameBrain Film")
    FGBFilmReturn OnFilmReturned;
    UPROPERTY(BlueprintAssignable, Category="GameBrain Film")
    FGBChoiceReturn OnChoiceReturned;
    UFUNCTION(BlueprintPure, Category="GameBrain Film")
    bool HasChoice() const;
    UFUNCTION(BlueprintPure, Category="GameBrain Film")
    bool TargetVisible() const;
    UFUNCTION(BlueprintPure, Category="GameBrain Film")
    bool HasPrint() const;
    UFUNCTION(BlueprintCallable, Category="GameBrain Film")
    bool CatchPrintAt(FVector2D Point);
    UFUNCTION(BlueprintCallable, Category="GameBrain Film")
    EGBFilmStart TryPlayChoice();
    UFUNCTION(BlueprintCallable, Category="GameBrain Film")
    bool CatchDetail();
    UFUNCTION(BlueprintCallable, Category="GameBrain Film")
    void CancelChoice();
    UFUNCTION(BlueprintPure, Category="GameBrain Film")
    TArray<FString> FilmNames() const;
    UFUNCTION(BlueprintPure, Category="GameBrain Film")
    bool BlocksInput() const;
    UFUNCTION(BlueprintPure, Category="GameBrain Film")
    bool IsFilmPlaying() const;
    UFUNCTION(BlueprintCallable, Category="GameBrain Film")
    EGBFilmStart TryPlay(const FString& EventName);
    UFUNCTION(BlueprintCallable, Category="GameBrain Film")
    void Skip();
    UFUNCTION(BlueprintCallable, Category="GameBrain Film")
    void TogglePause();
    UFUNCTION(BlueprintCallable, Category="GameBrain Film")
    void SetMuted(bool bMute);
    UFUNCTION(BlueprintCallable, Category="GameBrain Film")
    void ShowCaptions(bool bShow);
    UFUNCTION(BlueprintCallable, Category="GameBrain Film")
    void ClearCue();
    UFUNCTION(BlueprintCallable, Category="GameBrain Film")
    void DrawFilm(AHUD* Surface, float Width, float Height);
    UFUNCTION(BlueprintCallable, Category="GameBrain Film")
    bool FilmClick(FName BoxName);

protected:
    virtual void BeginPlay() override;
    virtual void EndPlay(const EEndPlayReason::Type Reason) override;
    virtual void TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* TickFunction) override;

private:
    GameBrainFilm::Session Session;
    FGBFilmCatalog Catalog;
    FGBFilmHint Hint;
    double HintEnd = 0;
    bool bMuted = false, bPaused = false, bCaptions = true, bEnding = false;
    UPROPERTY(Transient) TObjectPtr<UMediaPlayer> Player;
    UPROPERTY(Transient) TObjectPtr<UMediaTexture> Picture;
    UPROPERTY(Transient) TObjectPtr<UMediaSoundComponent> Soundtrack;
    UPROPERTY(Transient) TObjectPtr<UAudioComponent> Effect;
    UFUNCTION() void Ended();
    UFUNCTION() void Failed(FString Url);
    FVector2D InkOrigin = FVector2D::ZeroVector;
    FVector2D InkSize = FVector2D::ZeroVector;
    const FGBFilmPoint* TargetPoint() const;
    const FGBFilmInk* TargetInk() const;
    bool Answer();
    void PlayCurrent();
    void CloseCurrent();
    void Resolve(EGBFilmExit Result);
    void ShowHint(const FGBFilmHint& Cue);
};
