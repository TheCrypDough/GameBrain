#include "GameBrainCinema.h"
#include "Components/AudioComponent.h"
#include "Engine/World.h"
#include "EngineGlobals.h"
#include "GameFramework/Actor.h"
#include "JsonObjectConverter.h"
#include "Kismet/GameplayStatics.h"
#include "MediaPlayer.h"
#include "MediaSoundComponent.h"
#include "MediaTexture.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "Modules/ModuleManager.h"
#include "Sound/SoundWaveProcedural.h"

IMPLEMENT_MODULE(FDefaultModuleImpl, GameBrainFilm)

namespace
{
FString FilmFile(const FString& Name)
{
    return FPaths::ConvertRelativePathToFull(FPaths::Combine(FPaths::ProjectPluginsDir(),
        TEXT("GameBrainFilm/Resources/Scenes"), Name));
}
}

UGameBrainCinema::UGameBrainCinema()
{
    PrimaryComponentTick.bCanEverTick = true;
    PrimaryComponentTick.bTickEvenWhenPaused = true;
}

void UGameBrainCinema::BeginPlay()
{
    Super::BeginPlay();
    bEnding = false;
    FString Document;
    if (!FFileHelper::LoadFileToString(Document, *FilmFile(TEXT("events.json"))) ||
        !FJsonObjectConverter::JsonObjectStringToUStruct(Document, &Catalog, 0, 0) ||
        Catalog.Version != 1 || Catalog.Events.IsEmpty() || Catalog.Events.Num() > 12)
    {
        Catalog = FGBFilmCatalog();
        UE_LOG(LogTemp, Warning, TEXT("Check GameBrainFilm/Resources/Scenes/events.json"));
    }
}

TArray<FString> UGameBrainCinema::FilmNames() const
{
    TArray<FString> Names;
    for (const FGBFilmEvent& Event : Catalog.Events) Names.Add(Event.Name);
    return Names;
}

bool UGameBrainCinema::BlocksInput() const { return Session.Blocks(GFrameCounter); }
bool UGameBrainCinema::IsFilmPlaying() const { return Session.Playing(); }

EGBFilmStart UGameBrainCinema::TryPlay(const FString& EventName)
{
    if (bEnding || !HasBegunPlay() || !IsComponentTickEnabled() || Catalog.Events.IsEmpty() ||
        GetWorld()->GetNetMode() == NM_DedicatedServer) return EGBFilmStart::Unavailable;
    if (BlocksInput()) return EGBFilmStart::Busy;
    const int32 Index = Catalog.Events.IndexOfByPredicate([&](const FGBFilmEvent& Entry) {
        return Entry.Name.Equals(EventName, ESearchCase::CaseSensitive);
    });
    if (Index == INDEX_NONE) return EGBFilmStart::Unbound;
    const int32 Clip = Catalog.Events[Index].Clip;
    if (Clip < 1 || Clip > 12) return EGBFilmStart::Unavailable;
    if (!Session.Begin(Index, GFrameCounter, FPlatformTime::Seconds())) return EGBFilmStart::Busy;
    ClearCue();
    bPaused = false;
    Player = NewObject<UMediaPlayer>(this);
    Player->PlayOnOpen = true;
    Player->SetLooping(false);
    Player->OnEndReached.AddDynamic(this, &UGameBrainCinema::Ended);
    Player->OnMediaOpenFailed.AddDynamic(this, &UGameBrainCinema::Failed);
    Picture = NewObject<UMediaTexture>(this);
    Picture->NewStyleOutput = true;
    Picture->SetMediaPlayer(Player);
    Picture->UpdateResource();
    Soundtrack = NewObject<UMediaSoundComponent>(GetOwner());
    Soundtrack->bAllowSpatialization = false;
    Soundtrack->SetMediaPlayer(Player);
    Soundtrack->RegisterComponent();
    Soundtrack->SetVolumeMultiplier(bMuted ? 0.f : 1.f);
    Soundtrack->Start();
    if (!Player->OpenFile(FilmFile(FString::Printf(TEXT("clip-%d.webm"), Clip))))
        Resolve(EGBFilmExit::Error);
    return EGBFilmStart::Accepted;
}

void UGameBrainCinema::TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* TickFunction)
{
    Super::TickComponent(DeltaTime, TickType, TickFunction);
    const double Now = FPlatformTime::Seconds();
    if (Session.Playing() && (!Player || Player->HasError() ||
        Session.Stalled(Now, Player->GetTime().GetTotalSeconds(), bPaused)))
        Resolve(EGBFilmExit::Error);
    if (!Hint.Label.IsEmpty() && Now >= HintEnd) ClearCue();
}

void UGameBrainCinema::TogglePause()
{
    if (!Player) return;
    if (bPaused)
    {
        if (Player->Play()) bPaused = false;
        else Resolve(EGBFilmExit::Error);
    }
    else if (Player->IsPlaying() && Player->Pause()) bPaused = true;
}

void UGameBrainCinema::SetMuted(bool bMute)
{
    bMuted = bMute;
    if (Soundtrack) Soundtrack->SetVolumeMultiplier(bMuted ? 0.f : 1.f);
    if (bMuted && IsValid(Effect)) Effect->Stop();
}

void UGameBrainCinema::ShowCaptions(bool bShow) { bCaptions = bShow; }
void UGameBrainCinema::Skip() { Resolve(EGBFilmExit::Skipped); }
void UGameBrainCinema::Ended() { Resolve(EGBFilmExit::Ended); }
void UGameBrainCinema::Failed(FString Url) { Resolve(EGBFilmExit::Error); }

void UGameBrainCinema::Resolve(EGBFilmExit Result)
{
    const int32 Index = Session.Finish(GFrameCounter);
    if (Index < 0) return;
    if (Soundtrack)
    {
        Soundtrack->Stop();
        Soundtrack->SetMediaPlayer(nullptr);
        Soundtrack->DestroyComponent();
        Soundtrack = nullptr;
    }
    if (Picture)
    {
        Picture->SetMediaPlayer(nullptr);
        Picture = nullptr;
    }
    if (Player)
    {
        Player->OnEndReached.RemoveDynamic(this, &UGameBrainCinema::Ended);
        Player->OnMediaOpenFailed.RemoveDynamic(this, &UGameBrainCinema::Failed);
        Player->Close();
        Player = nullptr;
    }
    const FGBFilmEvent& Event = Catalog.Events[Index];
    if (Result != EGBFilmExit::Error && !Event.Cue.Label.IsEmpty()) ShowHint(Event.Cue);
    OnFilmReturned.Broadcast(Event.Name, Result);
}

void UGameBrainCinema::ShowHint(const FGBFilmHint& Cue)
{
    Hint = Cue;
    HintEnd = FPlatformTime::Seconds() + 4;
    if (bMuted || Cue.Kind != TEXT("sound") || Cue.Tone < 1 || Cue.Tone > 12) return;
    TArray<uint8> Samples;
    if (!FFileHelper::LoadFileToArray(Samples, *FilmFile(FString::Printf(TEXT("cue-%d.pcm"), Cue.Tone))) ||
        Samples.IsEmpty() || Samples.Num() > 240000 || Samples.Num() % 2) return;
    USoundWaveProcedural* Wave = NewObject<USoundWaveProcedural>(this);
    Wave->SetSampleRate(24000);
    Wave->NumChannels = 1;
    Wave->Duration = Samples.Num() / 48000.f;
    Wave->QueueAudio(Samples.GetData(), Samples.Num());
    Effect = UGameplayStatics::SpawnSound2D(this, Wave);
}

void UGameBrainCinema::ClearCue()
{
    if (IsValid(Effect)) Effect->Stop();
    Effect = nullptr;
    Hint = FGBFilmHint();
}

void UGameBrainCinema::EndPlay(const EEndPlayReason::Type Reason)
{
    bEnding = true;
    Resolve(EGBFilmExit::Error);
    ClearCue();
    Super::EndPlay(Reason);
}
