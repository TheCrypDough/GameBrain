#include "FilmDemo.h"
#include "Engine/Canvas.h"
#include "Engine/Engine.h"
#include "Engine/Font.h"
#include "GameFramework/PlayerController.h"
#include "Modules/ModuleManager.h"

IMPLEMENT_PRIMARY_GAME_MODULE(FDefaultGameModuleImpl, FilmDemo, "FilmDemo");

AFilmDemoMode::AFilmDemoMode()
{
    DefaultPawnClass = nullptr;
    HUDClass = AFilmDemoHUD::StaticClass();
}

AFilmDemoHUD::AFilmDemoHUD()
{
    Cinema = CreateDefaultSubobject<UGameBrainCinema>(TEXT("Cinema"));
}

void AFilmDemoHUD::BeginPlay()
{
    Super::BeginPlay();
    Cinema->OnFilmReturned.AddDynamic(this, &AFilmDemoHUD::Returned);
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
}

void AFilmDemoHUD::Returned(FString EventName, EGBFilmExit Result)
{
    const FString ExitText = Result == EGBFilmExit::Ended ? TEXT("Ended") :
        Result == EGBFilmExit::Skipped ? TEXT("Skipped") : TEXT("Playback error");
    Report = EventName + TEXT("   /   ") + ExitText + TEXT("   /   Control returned");
    bCanStep = true;
}

static FName FilmButton(int32 Index)
{
    return FName(*FString::Printf(TEXT("FilmDemo%d"), Index));
}

void AFilmDemoHUD::NotifyHitBoxClick(FName BoxName)
{
    Super::NotifyHitBoxClick(BoxName);
    if (Cinema->FilmClick(BoxName) || Cinema->BlocksInput()) return;
    if (BoxName == TEXT("TakeStep") && bCanStep)
    {
        Cinema->ClearCue();
        ++Steps;
        Report = FString::Printf(TEXT("Step %d accepted. Compare a full watch with Skip."), Steps);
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
