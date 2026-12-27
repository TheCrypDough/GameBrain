#include "StoryStage.h"
#include "Engine/Canvas.h"
#include "Engine/Engine.h"
#include "Engine/Font.h"
#include "EngineUtils.h"

void AGameBrainStoryHUD::NotifyHitBoxClick(FName BoxName)
{
    Super::NotifyHitBoxClick(BoxName);
    for (TActorIterator<AGameBrainStoryStage> Stage(GetWorld()); Stage; ++Stage)
    {
        Stage->Action(BoxName);
        break;
    }
}

void AGameBrainStoryHUD::DrawHUD()
{
    Super::DrawHUD();
    if (!Canvas || !GEngine) return;
    using namespace GameBrainStory;
    UFont* Font = GEngine->GetMediumFont();
    const FLinearColor Shade(.006, .019, .026, .93), Ink(.98, .95, .85), Gold(1, .68, .26), Mint(.52, .89, .84);
    const float W = Canvas->ClipX, H = Canvas->ClipY;
    const float Unit = FMath::Clamp(FMath::Min(W / 1050, H / 620), .5f, 2.f);
    const float Edge = 16 * Unit, Gap = 6 * Unit;
    auto Label = [&](const FString& Words, float X, float Y, float Width, float Height, FLinearColor Color, float Scale = 1.f)
    {
        float TextW = 0, TextH = 0;
        GetTextSize(Words, TextW, TextH, Font, 1);
        const float Size = FMath::Min3(Scale * Unit, (Width - Gap * 2) / FMath::Max(1.f, TextW),
            (Height - Gap) / FMath::Max(1.f, TextH));
        DrawText(Words, Color, X + (Width - TextW * Size) * .5f, Y + (Height - TextH * Size) * .5f, Font, Size);
    };
    auto Button = [&](FName Name, const FString& Caption, float X, float Y, float Width, float Height)
    {
        const bool Choice = Name == TEXT("Left") || Name == TEXT("Right");
        DrawRect(Choice ? FLinearColor(.064, .19, .22, .98) : Shade, X, Y, Width, Height);
        Label(Caption, X, Y, Width, Height, Choice ? Gold : Ink, Choice ? 1.2f : 1.f);
        AddHitBox(FVector2D(X, Y), FVector2D(Width, Height), Name, true);
    };
    for (TActorIterator<AGameBrainStoryStage> Stage(GetWorld()); Stage; ++Stage)
    {
        if (!Stage->bReady)
        {
            Label(TEXT("Check GameBrainData/story.json and the saved stage."), 0, H * .5f, W, 42 * Unit, Gold);
            return;
        }
        const auto& Story = Stage->Story;
        const Clock& Player = Story.Player;
        const Take& Script = Stage->Scripts[Story.Slot];
        const float Cell = FMath::Min(146 * Unit, (W - 2 * Edge) / 6);
        auto Toolbar = [&](int32 Column, FName Key, const FString& Name)
        {
            Button(Key, Name, Edge + Column * Cell, Edge, Cell - Gap, 39 * Unit);
        };
        Toolbar(0, TEXT("Watch"), TEXT("F   Watch"));
        Toolbar(1, TEXT("Play"), TEXT("P   Play"));
        if (Story.CanChange()) Toolbar(3, TEXT("Change"), TEXT("C   Choose again"));
        if (Story.CanWatch()) Toolbar(4, TEXT("Replay"), TEXT("W   My choices"));
        if (Player.Waiting()) Toolbar(2, TEXT("Mark"), TEXT("R   Reset view"));
        else if (!Player.Ended())
        {
            Toolbar(2, TEXT("Pause"), Player.IsRunning() ? TEXT("Space   Pause") : TEXT("Space   Resume"));
            Toolbar(3, TEXT("Next"), TEXT("N   Next beat"));
            if (Player.CanSkip()) Toolbar(4, TEXT("Skip"), TEXT("K   Skip"));
        }
        const FString Status = FString::Printf(TEXT("%s   F%d"), Player.Ended() ? TEXT("End") :
            Player.IsPlay() ? TEXT("Play") : TEXT("Film"), Player.Frame());
        DrawRect(Shade, W - Edge - Cell, Edge, Cell, 39 * Unit);
        Label(Status, W - Edge - Cell, Edge, Cell, 39 * Unit, Mint);
        const auto Words = Player.View().Words;
        const FString Detail = Words == Beat::Opening ? Script.Title : Words == Beat::Later ?
            Script.Outcome(Player.Result()).Value : Words == Beat::Reaction ? Script.Echo : Script.Clue;
        const float Width = FMath::Min(W - 2 * Edge, 990 * Unit), X = (W - Width) * .5f;
        float Y = H - Edge;
        if (Player.Waiting())
        {
            const float Half = (Width - Gap) * .5f;
            Y -= 55 * Unit;
            Button(TEXT("Left"), TEXT("1   ") + Script.Left.Action, X, Y, Half, 55 * Unit);
            Button(TEXT("Right"), TEXT("2   ") + Script.Right.Action, X + Half + Gap, Y, Half, 55 * Unit);
            Y -= 35 * Unit;
            DrawRect(Shade, X, Y, Width, 35 * Unit);
            Label(TEXT("WASD   Walk      Q / E   Turn      Arrows   Look      Enter   Choose nearby      R   Reset view"),
                X, Y, Width, 35 * Unit, Mint);
        }
        auto Wrapped = [&](const FString& Text, FLinearColor Color, float Size)
        {
            TArray<FString> Lines;
            FString Rest = Text.Replace(TEXT("\n"), TEXT(" "));
            while (!Rest.IsEmpty())
            {
                int32 Count = Rest.Len();
                float LineW = 0, LineH = 0;
                for (; Count > 1; --Count)
                {
                    GetTextSize(Rest.Left(Count), LineW, LineH, Font, Size * Unit);
                    if (LineW <= Width - Edge * 2) break;
                }
                int32 Space;
                if (Count < Rest.Len() && Rest.Left(Count).FindLastChar(' ', Space) && Space > Count / 2) Count = Space;
                Lines.Add(Rest.Left(Count));
                Rest = Rest.Mid(Count).TrimStart();
            }
            const float Height = 26 * Size * Unit;
            for (int32 Index = Lines.Num() - 1; Index >= 0; --Index)
            {
                Y -= Height;
                DrawRect(Shade, X, Y, Width, Height);
                Label(Lines[Index], X, Y, Width, Height, Color, Size);
            }
        };
        Wrapped(Detail, Gold, 1);
        Wrapped(Script.Caption(Player), Ink, 1.23f);
        if (Story.Slot != 0 && Player.Result() == Route::None)
        {
            const auto& First = Stage->Scripts[0].Outcome(Story.Current.Steps[0].Branch);
            Wrapped(Player.WasSkipped() ? First.Later : First.Action + TEXT("   /   ") + First.Value, Mint, .97f);
        }
        return;
    }
}
