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
#include "Misc/Base64.h"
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

// Decode the print once at startup. A missing or covered
// frame has no mask and cannot acquire an input target.
bool LoadPrint(FGBFilmChoice& Movie)
{
    if (Movie.Ink.IsEmpty()) return true;
    if (Movie.Copy.Action.IsEmpty() || !Movie.Points.IsEmpty() || (Movie.Fps != 24 && Movie.Fps != 30) ||
        Movie.Width <= 0 || Movie.Height <= 0 || Movie.Width > 4096 || Movie.Height > 4096 ||
        Movie.Ink.Num() > Movie.Fps * 6) return false;
    int32 Budget = 16 * 1024 * 1024;
    bool bPainted = false;
    for (FGBFilmInk& Patch : Movie.Ink)
    {
        if (Patch.W == 0 && Patch.H == 0 && Patch.Bits.IsEmpty()) continue;
        if (Patch.X < 0 || Patch.Y < 0 || Patch.W <= 0 || Patch.H <= 0 ||
            Patch.X > Movie.Width - Patch.W || Patch.Y > Movie.Height - Patch.H) return false;
        const int32 Count = (Patch.W * Patch.H + 7) / 8;
        if (Patch.Bits.Len() > Budget || Patch.Bits.Len() != 4 * ((Count + 2) / 3) ||
            !FBase64::Decode(Patch.Bits, Patch.Pixels) || Patch.Pixels.Num() != Count ||
            !Patch.Pixels.ContainsByPredicate([](uint8 Byte) { return Byte != 0; })) return false;
        Budget -= Patch.Bits.Len();
        Patch.Bits.Empty();
        bPainted = true;
    }
    return bPainted;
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
        Catalog.Version != 1 || Catalog.Events.IsEmpty() || Catalog.Events.Num() > 12 || !LoadPrint(Catalog.Choice))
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

bool UGameBrainCinema::HasChoice() const
{
    const FGBFilmChoice& Data = Catalog.Choice;
    if (Catalog.Events.Num() != 3 || Data.Fps <= 0 || Data.Width <= 0 || Data.Height <= 0 ||
        Data.Copy.Prompt.IsEmpty() || Data.Copy.Found.IsEmpty() || Data.Copy.Missed.IsEmpty()) return false;
    const TCHAR* Names[] = { TEXT("Choice"), TEXT("Found"), TEXT("Passed") };
    for (int32 N = 0; N < 3; ++N)
    {
        const FGBFilmEvent& Item = Catalog.Events[N];
        if (!Item.Name.Equals(Names[N], ESearchCase::CaseSensitive) || Item.Clip < 1 || Item.Clip > 12) return false;
    }
    if (HasPrint()) return true;
    return Data.Points.ContainsByPredicate([&](const FGBFilmPoint& P) {
        return P.X >= 0 && P.Y >= 0 && P.X < Data.Width && P.Y < Data.Height;
    });
}

EGBFilmStart UGameBrainCinema::TryPlayChoice()
{
    if (bEnding || !HasBegunPlay() || !IsComponentTickEnabled() || !HasChoice() ||
        GetWorld()->GetNetMode() == NM_DedicatedServer) return EGBFilmStart::Unavailable;
    if (!Session.BeginChoice(GFrameCounter, FPlatformTime::Seconds())) return EGBFilmStart::Busy;
    PlayCurrent();
    return EGBFilmStart::Accepted;
}

const FGBFilmPoint* UGameBrainCinema::TargetPoint() const
{
    if (!Session.Opening() || !Player || !Player->IsReady() || !Picture ||
        Picture->GetSurfaceWidth() <= 0 || Picture->GetSurfaceHeight() <= 0) return nullptr;
    const FGBFilmChoice& Data = Catalog.Choice;
    const int32 Index = GameBrainFilm::Session::MotionFrame(Player->GetTime().GetTotalSeconds(), Data.Fps, Data.Points.Num());
    if (!Data.Points.IsValidIndex(Index)) return nullptr;
    const FGBFilmPoint& P = Data.Points[Index];
    return P.X >= 0 && P.Y >= 0 && P.X < Data.Width && P.Y < Data.Height ? &P : nullptr;
}

const FGBFilmInk* UGameBrainCinema::TargetInk() const
{
    if (!Session.Opening() || !Player || !Player->IsReady() || !Picture ||
        Picture->GetSurfaceWidth() <= 0 || Picture->GetSurfaceHeight() <= 0) return nullptr;
    const FGBFilmChoice& Movie = Catalog.Choice;
    const int32 Index = GameBrainFilm::Session::MotionFrame(Player->GetTime().GetTotalSeconds(), Movie.Fps, Movie.Ink.Num());
    if (!Movie.Ink.IsValidIndex(Index) || Movie.Ink[Index].Pixels.IsEmpty()) return nullptr;
    return &Movie.Ink[Index];
}

bool UGameBrainCinema::HasPrint() const { return !Catalog.Choice.Ink.IsEmpty(); }
bool UGameBrainCinema::TargetVisible() const { return HasPrint() ? TargetInk() != nullptr : TargetPoint() != nullptr; }

bool UGameBrainCinema::CatchPrintAt(FVector2D Point)
{
    const FGBFilmInk* Patch = TargetInk();
    if (!Patch || InkSize.X <= 0 || InkSize.Y <= 0) return false;
    const FVector2D UV = (Point - InkOrigin) / InkSize;
    if (!GameBrainFilm::Session::OnInk(UV.X, UV.Y, Catalog.Choice.Width, Catalog.Choice.Height,
        Patch->X, Patch->Y, Patch->W, Patch->H, Patch->Pixels.GetData(), Patch->Pixels.Num())) return false;
    return Answer();
}

bool UGameBrainCinema::CatchDetail()
{
    return TargetVisible() && Answer();
}

bool UGameBrainCinema::Answer()
{
    if (!Session.Select(true, FPlatformTime::Seconds())) return false;
    CloseCurrent();
    PlayCurrent();
    return true;
}

void UGameBrainCinema::CancelChoice()
{
    if (Session.Interactive()) Resolve(EGBFilmExit::Cancelled);
}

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
    PlayCurrent();
    return EGBFilmStart::Accepted;
}

void UGameBrainCinema::PlayCurrent()
{
    InkSize = FVector2D::ZeroVector;
    const int32 Clip = Catalog.Events[Session.Current()].Clip;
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

void UGameBrainCinema::CloseCurrent()
{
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
}

void UGameBrainCinema::Resolve(EGBFilmExit Result)
{
    if (Session.Opening() && (Result == EGBFilmExit::Ended || Result == EGBFilmExit::Skipped))
    {
        Session.Select(false, FPlatformTime::Seconds());
        CloseCurrent();
        PlayCurrent();
        return;
    }
    const bool bChoice = Session.Interactive();
    const int32 Index = Session.Finish(GFrameCounter);
    if (Index < 0) return;
    CloseCurrent();
    const FGBFilmEvent& Event = Catalog.Events[Index];
    if (bChoice)
    {
        const FString Key = Index == 1 ? TEXT("found") : Index == 2 ? TEXT("missed") : TEXT("");
        OnChoiceReturned.Broadcast(Key, Index == 0 ? FString() : Event.Name, Result);
        return;
    }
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
