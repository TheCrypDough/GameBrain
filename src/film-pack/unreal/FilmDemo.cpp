#include "FilmDemo.h"
#include "Engine/Canvas.h"
#include "Engine/Engine.h"
#include "Engine/Font.h"
#include "GameFramework/PlayerController.h"
#include "InputCoreTypes.h"
#include "Modules/ModuleManager.h"

IMPLEMENT_PRIMARY_GAME_MODULE(FDefaultGameModuleImpl, FilmDemo, "FilmDemo");

AFilmDemoMode::AFilmDemoMode()
{
    DefaultPawnClass = nullptr;
    HUDClass = AFilmDemoHUD::StaticClass();
}

AFilmDemoHUD::AFilmDemoHUD()
{
    PrimaryActorTick.bCanEverTick = true;
    Cinema = CreateDefaultSubobject<UGameBrainCinema>(TEXT("Cinema"));
}

void AFilmDemoHUD::BeginPlay()
{
    Super::BeginPlay();
    Cinema->OnFilmReturned.AddDynamic(this, &AFilmDemoHUD::Returned);
    Cinema->OnChoiceReturned.AddDynamic(this, &AFilmDemoHUD::ChoiceReturned);
    if (APlayerController* OwnerPC = GetOwningPlayerController())
    {
        OwnerPC->SetShowMouseCursor(true);
        OwnerPC->bEnableClickEvents = true;
        FInputModeGameAndUI Input;
        Input.SetHideCursorDuringCapture(false);
        OwnerPC->SetInputMode(Input);
    }
    Report = Cinema->FilmNames().IsEmpty() ? TEXT("Check the film plugin and events.json.") :
        TEXT("Pick a scene, then take a step. Repeat with Skip.");
    if (Cinema->HasChoice()) Report = Cinema->HasPrint() ?
        TEXT("Play the movie. Touch the ink when the action appears, or let it pass.") :
        TEXT("Play the movie. Catch the moving ring, or let it pass.");
}

void AFilmDemoHUD::Returned(FString EventName, EGBFilmExit Result)
{
    const FString ExitText = Result == EGBFilmExit::Ended ? TEXT("Ended") :
        Result == EGBFilmExit::Skipped ? TEXT("Skipped") : TEXT("Playback error");
    Report = EventName + TEXT("   /   ") + ExitText + TEXT("   /   Control returned");
    bCanStep = true;
}

void AFilmDemoHUD::ChoiceReturned(FString Choice, FString EventName, EGBFilmExit Result)
{
    if (Result == EGBFilmExit::Ended || Result == EGBFilmExit::Skipped)
    {
        Path = Choice;
        Steps = 0;
        bCanStep = true;
        Report = EventName + (Result == EGBFilmExit::Ended ? TEXT("   /   Watched") : TEXT("   /   Skipped ending")) +
            TEXT("   /   Take a step on this path.");
    }
    else
    {
        Report = Result == EGBFilmExit::Cancelled ? TEXT("Exited. Your position is unchanged.") :
            TEXT("Check the three movie files and WebM playback.");
    }
}

static FName FilmButton(int32 Index)
{
    return FName(*FString::Printf(TEXT("FilmDemo%d"), Index));
}

void AFilmDemoHUD::NotifyHitBoxClick(FName BoxName)
{
    Super::NotifyHitBoxClick(BoxName);
    if (Cinema->FilmClick(BoxName) || Cinema->BlocksInput()) return;
    if (BoxName == TEXT("StartChoice"))
    {
        if (Cinema->TryPlayChoice() != EGBFilmStart::Accepted) Report = TEXT("Check the movie clips and the plugin.");
        return;
    }
    if (BoxName == TEXT("TakeStep") && bCanStep)
    {
        Cinema->ClearCue();
        ++Steps;
        Report = Path.IsEmpty() ? FString::Printf(TEXT("Step %d accepted. Compare a full watch with Skip."), Steps) :
            FString::Printf(TEXT("Step %d on the %s path. Try the other choice."), Steps, *Path);
        return;
    }
    const TArray<FString> Names = Cinema->FilmNames();
    for (int32 Index = 0; Index < Names.Num(); ++Index)
    {
        if (BoxName != FilmButton(Index)) continue;
        const bool bPrior = bCanStep;
        bCanStep = false;
        if (Cinema->TryPlay(Names[Index]) != EGBFilmStart::Accepted)
        {
            Report = TEXT("Check the film resources and try again.");
            bCanStep = bPrior;
        }
        break;
    }
}

void AFilmDemoHUD::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    const APlayerController* PC = GetOwningPlayerController();
    if (!PC || !Cinema || !Cinema->HasChoice()) return;
    bool bTouch = false;
    float X = 0, Y = 0;
    PC->GetInputTouchState(ETouchIndex::Touch1, X, Y, bTouch);
    const bool bTap = bTouch && !bWasTouching;
    bWasTouching = bTouch;
    if (Cinema->IsFilmPlaying())
    {
        if (Cinema->HasPrint() && (bTap || (!bTouch && PC->WasInputKeyJustPressed(EKeys::LeftMouseButton) &&
            PC->GetMousePosition(X, Y))) && Cinema->CatchPrintAt(FVector2D(X, Y))) return;
        if (PC->WasInputKeyJustPressed(EKeys::X)) Cinema->CancelChoice();
        else if (PC->WasInputKeyJustPressed(EKeys::P)) Cinema->TogglePause();
        else if (PC->WasInputKeyJustPressed(EKeys::F)) Cinema->CatchDetail();
        else if (PC->WasInputKeyJustPressed(EKeys::S)) Cinema->Skip();
    }
    else if (!Cinema->BlocksInput())
    {
        if (PC->WasInputKeyJustPressed(EKeys::SpaceBar)) NotifyHitBoxClick(TEXT("StartChoice"));
        else if (PC->WasInputKeyJustPressed(EKeys::Right)) NotifyHitBoxClick(TEXT("TakeStep"));
    }
}

void AFilmDemoHUD::DrawHUD()
{
    Super::DrawHUD();
    if (!Canvas || !GEngine) return;
    const float W = Canvas->ClipX, H = Canvas->ClipY;
    if (!Cinema->IsFilmPlaying())
    {
        const FLinearColor Paper(.95f, .97f, 1.f), Mint(.47f, .90f, .79f), Panel(.038f, .10f, .16f);
        DrawRect(FLinearColor(.008f, .022f, .039f), 0, 0, W, H);
        UFont* Font = GEngine->GetMediumFont();
        const float Unit = FMath::Min(W / 860, H / 620);
        const float Left = (W - 760 * Unit) * .5f, Top = (H - 544 * Unit) * .5f;
        auto Row = [&](FName Name, const FString& Text, float X, float Y, float Width, bool bEnabled)
        {
            const float Height = 46 * Unit;
            DrawRect(Panel, X, Y, Width, Height);
            float TW = 0, TH = 0;
            GetTextSize(Text, TW, TH, Font, 1);
            const float Scale = FMath::Min(Unit * 1.13f, Width * .94f / FMath::Max(1.f, TW));
            DrawText(Text, bEnabled ? Mint : Paper, X + (Width - TW * Scale) / 2, Y + (Height - TH * Scale) / 2, Font, Scale);
            if (bEnabled) AddHitBox(FVector2D(X, Y), FVector2D(Width, Height), Name, true);
        };
        DrawText(TEXT("GameBrain   /   Return to play"), Paper, Left, Top, Font, Unit * 1.3f);
        Row(NAME_None, Report, Left, Top + 42 * Unit, 760 * Unit, false);
        if (Cinema->HasChoice())
        {
            Row(NAME_None, TEXT("Space   Play    /    F   Catch    /    S   Pass or skip    /    P   Pause    /    X   Exit    /    Right   Step"),
                Left, Top + 506 * Unit, 760 * Unit, false);
            Row(TEXT("StartChoice"), TEXT("Play movie"), Left, Top + 110 * Unit, 366 * Unit, true);
            Row(TEXT("TakeStep"), FString::Printf(TEXT("Take a step   /   %d"), Steps),
                Left + 394 * Unit, Top + 110 * Unit, 366 * Unit, bCanStep);
            const FLinearColor Gold(1.f, .66f, .21f);
            for (int32 I = 0; I < 2; ++I)
            {
                const float Direction = I == 0 ? -1.f : 1.f;
                const bool bActive = Path == (I == 0 ? TEXT("found") : TEXT("missed"));
                const FLinearColor Color = I == 0 ? Mint : Gold;
                const float Y = Top + 355 * Unit;
                DrawLine(Left, Y, Left + 563 * Unit, Y + Direction * 99 * Unit, bActive ? Color : Panel, 4 * Unit);
                Row(NAME_None, I == 0 ? TEXT("Found") : TEXT("Passed by"), Left + 586 * Unit,
                    Y + (Direction * 99 - 23) * Unit, 174 * Unit, false);
                if (bActive || Path.IsEmpty())
                {
                    const float Position = (Steps % 8) / 7.f;
                    DrawRect(Path.IsEmpty() ? Paper : Color, Left + (563 * Position - 11) * Unit,
                        Y + (Direction * 99 * Position - 11) * Unit, 22 * Unit, 22 * Unit);
                }
            }
            return;
        }
        DrawRect(Panel, Left, Top + 99 * Unit, 760 * Unit, 18 * Unit);
        DrawRect(Mint, Left + (Steps % 9) * 92 * Unit, Top + 99 * Unit, 24 * Unit, 18 * Unit);
        Row(TEXT("TakeStep"), FString::Printf(TEXT("Take a step   /   %d"), Steps),
            Left, Top + 130 * Unit, 760 * Unit, bCanStep);
        const TArray<FString> Names = Cinema->FilmNames();
        for (int32 Index = 0; Index < Names.Num(); ++Index)
        {
            Row(FilmButton(Index), TEXT("Play   /   ") + Names[Index], Left + (Index % 2) * 386 * Unit,
                Top + (200 + (Index / 2) * 56) * Unit, 374 * Unit, true);
        }
    }
    Cinema->DrawFilm(this, W, H);
}
