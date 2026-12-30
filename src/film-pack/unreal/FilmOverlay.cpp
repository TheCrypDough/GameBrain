#include "GameBrainCinema.h"
#include "Engine/Engine.h"
#include "Engine/Font.h"
#include "GameFramework/HUD.h"
#include "MediaPlayer.h"
#include "MediaTexture.h"

namespace
{
const FName PauseBox(TEXT("GBFilmPause"));
const FName SoundBox(TEXT("GBFilmSound"));
const FName CaptionBox(TEXT("GBFilmCC"));
const FName SkipBox(TEXT("GBFilmSkip"));
}

bool UGameBrainCinema::FilmClick(FName BoxName)
{
    if (!Session.Playing()) return false;
    if (BoxName == PauseBox) TogglePause();
    else if (BoxName == SoundBox) SetMuted(!bMuted);
    else if (BoxName == CaptionBox) ShowCaptions(!bCaptions);
    else if (BoxName == SkipBox) Skip();
    else return false;
    return true;
}

void UGameBrainCinema::DrawFilm(AHUD* Surface, float Width, float Height)
{
    if (!Surface || !GEngine || Width < 1 || Height < 1 || (!Player && Hint.Label.IsEmpty())) return;
    const float Unit = FMath::Clamp(FMath::Min(Width / 960, Height / 540), .52f, 2.f);
    const float Edge = 14 * Unit;
    UFont* Font = GEngine->GetMediumFont();
    const FLinearColor Panel(.012f, .024f, .038f, .96f);
    const FLinearColor Ink(.96f, .97f, 1.f);
    auto Line = [&](const FString& Text, float X, float Y, float W, float H)
    {
        float TW = 0, TH = 0;
        Surface->GetTextSize(Text, TW, TH, Font, 1);
        const float Scale = FMath::Min3(Unit * 1.2f, W * .94f / FMath::Max(1.f, TW), H * .87f / FMath::Max(1.f, TH));
        Surface->DrawRect(Panel, X, Y, W, H);
        Surface->DrawText(Text, Ink, X + (W - TW * Scale) / 2, Y + (H - TH * Scale) / 2, Font, Scale, false);
    };

    TArray<FString> Lines;
    FString Anchor = TEXT("bottom-center");
    if (Player)
    {
        Surface->DrawRect(FLinearColor::Black, 0, 0, Width, Height);
        const float W = Picture->GetSurfaceWidth(), H = Picture->GetSurfaceHeight();
        if (W > 0 && H > 0)
        {
            const float Fit = FMath::Min(Width / W, Height / H);
            Surface->DrawTexture(Picture, (Width - W * Fit) / 2, (Height - H * Fit) / 2,
                W * Fit, H * Fit, 0, 0, 1, 1, FLinearColor::White, BLEND_Opaque, 1, false, 0, FVector2D::ZeroVector);
        }
        else Line(TEXT("Opening scene..."), Width * .2f, Height * .44f, Width * .6f, 44 * Unit);
        const FGBFilmEvent& Event = Catalog.Events[Session.Current()];
        const float Cell = FMath::Min(116 * Unit, (Width - Edge * 2) / 4);
        auto Button = [&](FName Box, int32 Slot, const FString& Text)
        {
            const float X = Width - Edge - Cell * (4 - Slot);
            Line(Text, X, Edge, Cell - 2, 44 * Unit);
            Surface->AddHitBox(FVector2D(X, Edge), FVector2D(Cell - 2, 44 * Unit), Box, true, 100);
        };
        Button(PauseBox, 0, bPaused ? TEXT("Resume") : TEXT("Pause"));
        Button(SoundBox, 1, bMuted ? TEXT("Unmute") : TEXT("Mute"));
        if (!Event.Lines.IsEmpty()) Button(CaptionBox, 2, bCaptions ? TEXT("CC on") : TEXT("CC off"));
        Button(SkipBox, 3, TEXT("Skip"));
        if (bCaptions && Player->IsReady())
        {
            const double Time = Player->GetTime().GetTotalSeconds();
            for (const FGBFilmLine& Caption : Event.Lines)
                if (GameBrainFilm::Session::Visible(Caption.StartMs, Caption.EndMs, Time))
                {
                    TArray<FString> Parts;
                    Caption.Text.ParseIntoArrayLines(Parts, true);
                    Lines.Append(Parts);
                }
        }
    }
    else
    {
        Anchor = Hint.Anchor;
        Lines.Add(Hint.Label);
    }
    if (Lines.IsEmpty()) return;
    const float W = FMath::Min(Width - Edge * 2, Unit * (Player ? 790.f : 370.f));
    const float X = Anchor.EndsWith(TEXT("-left")) ? Edge :
        Anchor.EndsWith(TEXT("-right")) ? Width - Edge - W : (Width - W) / 2;
    TArray<FString> Wrapped;
    for (const FString& Text : Lines)
    {
        FString Rest = Text;
        const int32 Limit = Player ? 62 : 30;
        while (Rest.Len() > Limit && Wrapped.Num() < 20)
        {
            const int32 Space = Rest.Left(Limit).Find(TEXT(" "), ESearchCase::CaseSensitive, ESearchDir::FromEnd);
            if (Space <= 0) break;
            Wrapped.Add(Rest.Left(Space));
            Rest = Rest.Mid(Space + 1);
        }
        Wrapped.Add(Rest);
    }
    const float Row = FMath::Min(38 * Unit, Height * .7f / Wrapped.Num());
    const float Total = Row * Wrapped.Num();
    float Y = Anchor.StartsWith(TEXT("top-")) ? Edge :
        Anchor.StartsWith(TEXT("middle-")) ? (Height - Total) / 2 : Height - Edge - Total;
    for (const FString& Text : Wrapped)
    {
        Line(Text, X, Y, W, Row);
        Y += Row;
    }
}
