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
const FName CatchBox(TEXT("GBFilmCatch"));
const FName ExitBox(TEXT("GBFilmExit"));
}

bool UGameBrainCinema::FilmClick(FName BoxName)
{
    if (!Session.Playing()) return false;
    if (BoxName == PauseBox) TogglePause();
    else if (BoxName == SoundBox) SetMuted(!bMuted);
    else if (BoxName == CaptionBox) ShowCaptions(!bCaptions);
    else if (BoxName == SkipBox) Skip();
    else if (BoxName == CatchBox) CatchDetail();
    else if (BoxName == ExitBox) CancelChoice();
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
        const bool bMovie = Session.Interactive();
        const FGBFilmChoice& Movie = Catalog.Choice;
        if (bMovie) Lines.Add(Session.Opening() ? Movie.Copy.Prompt :
            Session.Current() == 1 ? Movie.Copy.Found : Movie.Copy.Missed);
        const bool bPrinted = Session.Opening() && HasPrint();
        const float Top = bPrinted ? 118 * Unit : bMovie ? 65 * Unit : 0;
        InkSize = FVector2D::ZeroVector;
        const float Bottom = bMovie ? FMath::Min(Height * .30f, 135 * Unit) : 0;
        const float Area = FMath::Max(1.f, Height - Top - Bottom);
        const float W = Picture->GetSurfaceWidth(), H = Picture->GetSurfaceHeight();
        if (W > 0 && H > 0)
        {
            const float Fit = FMath::Min(Width / W, Area / H);
            const float Left = (Width - W * Fit) / 2, Y = Top + (Area - H * Fit) / 2;
            Surface->DrawTexture(Picture, Left, Y,
                W * Fit, H * Fit, 0, 0, 1, 1, FLinearColor::White, BLEND_Opaque, 1, false, 0, FVector2D::ZeroVector);
            if (bPrinted)
            {
                InkOrigin = FVector2D(Left, Y);
                InkSize = FVector2D(W * Fit, H * Fit);
                const float Span = FMath::Min(Width - Edge * 2, 480 * Unit);
                const float X = (Width - Span) / 2;
                const bool bLive = TargetVisible();
                Line(bLive ? Movie.Copy.Action : FString(TEXT("Wait for the print")), X, 65 * Unit, Span, 44 * Unit);
                if (bLive) Surface->AddHitBox(FVector2D(X, 65 * Unit), FVector2D(Span, 44 * Unit), CatchBox, true, 90);
            }
            else if (const FGBFilmPoint* Point = TargetPoint())
            {
                const float CX = Left + Point->X / Movie.Width * W * Fit;
                const float CY = Y + Point->Y / Movie.Height * H * Fit;
                const float Size = FMath::Max(22.f, 25.f * Unit);
                const float Radius = Size * .68f;
                for (int32 Pass = 0; Pass < 2; ++Pass)
                {
                    const FLinearColor Color = Pass == 0 ? FLinearColor::Black : FLinearColor(1.f, .66f, .21f);
                    for (int32 I = 0; I < 40; ++I)
                    {
                        const float A = UE_TWO_PI * I / 40, B = UE_TWO_PI * (I + 1) / 40;
                        Surface->DrawLine(CX + Radius * FMath::Cos(A), CY + Radius * FMath::Sin(A),
                            CX + Radius * FMath::Cos(B), CY + Radius * FMath::Sin(B), Color, (Pass == 0 ? 7.f : 4.f) * Unit);
                    }
                }
                Surface->AddHitBox(FVector2D(CX - Size, CY - Size), FVector2D(Size * 2, Size * 2), CatchBox, true, 90);
            }
        }
        else Line(TEXT("Opening scene..."), Width * .2f, Height * .44f, Width * .6f, 44 * Unit);
        const FGBFilmEvent& Event = Catalog.Events[Session.Current()];
        const bool bShowCC = !Event.Lines.IsEmpty();
        const int32 Count = 3 + (bMovie ? 1 : 0) + (bShowCC ? 1 : 0);
        const float Cell = FMath::Min(116 * Unit, (Width - Edge * 2) / Count);
        auto Button = [&](FName Box, int32 Slot, const FString& Text)
        {
            const float X = Width - Edge - Cell * (Count - Slot);
            Line(Text, X, Edge, Cell - 2, 44 * Unit);
            Surface->AddHitBox(FVector2D(X, Edge), FVector2D(Cell - 2, 44 * Unit), Box, true, 100);
        };
        Button(PauseBox, 0, bPaused ? TEXT("Resume") : TEXT("Pause"));
        Button(SoundBox, 1, bMuted ? TEXT("Unmute") : TEXT("Mute"));
        if (bShowCC) Button(CaptionBox, 2, bCaptions ? TEXT("CC on") : TEXT("CC off"));
        Button(SkipBox, bShowCC ? 3 : 2, !bMovie ? TEXT("Skip") : Session.Opening() ? TEXT("Let it pass") : TEXT("Skip ending"));
        if (bMovie) Button(ExitBox, Count - 1, TEXT("Exit movie"));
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
        const int32 Limit = Player ? 78 : 30;
        while (Rest.Len() > Limit && Wrapped.Num() < 20)
        {
            const int32 Space = Rest.Left(Limit).Find(TEXT(" "), ESearchCase::CaseSensitive, ESearchDir::FromEnd);
            if (Space <= 0) break;
            Wrapped.Add(Rest.Left(Space));
            Rest = Rest.Mid(Space + 1);
        }
        Wrapped.Add(Rest);
    }
    const float Row = FMath::Min(34 * Unit, Height * .7f / Wrapped.Num());
    const float Total = Row * Wrapped.Num();
    float Y = Anchor.StartsWith(TEXT("top-")) ? Edge :
        Anchor.StartsWith(TEXT("middle-")) ? (Height - Total) / 2 : Height - Edge - Total;
    for (const FString& Text : Wrapped)
    {
        Line(Text, X, Y, W, Row);
        Y += Row;
    }
}
